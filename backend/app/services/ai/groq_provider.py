import logging
import re
import time
from typing import Any, Dict, Optional, Set

from app.core.config import settings
from app.services.ai.base import (
    BaseAIProvider,
    NormalizedAIResponse,
    SYSTEM_PROMPT,
    build_user_prompt,
)
from app.services.ai.response_validator import validate_and_sanitize_payload

logger = logging.getLogger(__name__)


def sanitize_log_message(msg: str) -> str:
    """Redacts API keys and auth tokens from log strings."""
    if not isinstance(msg, str):
        msg = str(msg)
    msg = re.sub(r"gsk_[a-zA-Z0-9_-]+", "[REDACTED_GROQ_KEY]", msg)
    msg = re.sub(r"sk-or-v1-[a-zA-Z0-9_-]+", "[REDACTED_OPENROUTER_KEY]", msg)
    msg = re.sub(r"AQ\.[a-zA-Z0-9_-]+", "[REDACTED_GEMINI_KEY]", msg)
    msg = re.sub(r"Bearer\s+[a-zA-Z0-9_\-\.]+", "Bearer [REDACTED_TOKEN]", msg)
    return msg


class GroqProvider(BaseAIProvider):
    """
    Production-grade enterprise integration for Groq AI API.
    Supports primary (120b) and fallback (20b) open-source models with JSON mode
    and exponential backoff retries.
    """

    def __init__(
        self,
        provider_name: str = "groq_primary",
        model_name: Optional[str] = None,
        api_key: Optional[str] = None,
        timeout_seconds: Optional[int] = None,
        max_retries: Optional[int] = None,
        enabled: Optional[bool] = None,
    ):
        model = model_name or (
            settings.GROQ_PRIMARY_MODEL if provider_name == "groq_primary" else settings.GROQ_FALLBACK_MODEL
        )
        super().__init__(provider_name=provider_name, model_name=model)

        self.api_key = api_key if api_key is not None else settings.GROQ_API_KEY
        self.timeout_seconds = timeout_seconds or settings.GROQ_TIMEOUT_SECONDS
        self.max_retries = max_retries if max_retries is not None else settings.GROQ_MAX_RETRIES
        self.enabled = enabled if enabled is not None else settings.GROQ_ENABLED

        self._client = None
        if self.is_available():
            try:
                from groq import Groq
                self._client = Groq(api_key=self.api_key, timeout=self.timeout_seconds)
            except Exception as e:
                logger.error(f"Failed to initialize Groq client for {self.provider_name}: {e}")
                self._client = None

    def is_available(self) -> bool:
        return bool(self.enabled and self.api_key and self.api_key.strip())

    def generate(
        self,
        compact_evidence: Dict[str, Any],
        valid_insight_ids: Set[str],
        timeout_seconds: Optional[int] = None
    ) -> NormalizedAIResponse:
        """
        Dispatches request to Groq with bounded retries and JSON mode validation.
        """
        if not self.is_available():
            return NormalizedAIResponse(
                provider=self.provider_name,
                model=self.model_name,
                status="unavailable",
                failure_category="api_key_missing_or_disabled",
                error_message=f"Groq provider {self.provider_name} is disabled or missing credentials."
            )

        if not compact_evidence.get("verified_statistical_findings"):
            return NormalizedAIResponse(
                provider=self.provider_name,
                model=self.model_name,
                status="success",
                payload=None,
                usage={"total_tokens": 0}
            )

        prompt_content = build_user_prompt(compact_evidence)
        messages = [
            {"role": "system", "content": SYSTEM_PROMPT},
            {"role": "user", "content": prompt_content}
        ]

        total_attempts = self.max_retries + 1
        last_error = None
        failure_category = None

        for attempt in range(1, total_attempts + 1):
            try:
                start_time = time.perf_counter()
                logger.info(
                    f"Dispatching Groq request ({self.provider_name}, model={self.model_name}, attempt {attempt}/{total_attempts})"
                )

                chat_completion = self._client.chat.completions.create(
                    messages=messages,
                    model=self.model_name,
                    temperature=0.2,
                    max_tokens=4096,
                    response_format={"type": "json_object"}
                )

                latency_ms = round((time.perf_counter() - start_time) * 1000.0, 2)
                raw_text = chat_completion.choices[0].message.content

                # Extract token usage
                usage_meta = {"latency_ms": latency_ms}
                if hasattr(chat_completion, "usage") and chat_completion.usage:
                    usage_meta.update({
                        "input_tokens": getattr(chat_completion.usage, "prompt_tokens", None),
                        "output_tokens": getattr(chat_completion.usage, "completion_tokens", None),
                        "total_tokens": getattr(chat_completion.usage, "total_tokens", None)
                    })

                # Validate and ground schema
                payload, val_error = validate_and_sanitize_payload(raw_text, valid_insight_ids)
                if val_error or payload is None:
                    logger.warning(f"Groq response validation error: {val_error}")
                    return NormalizedAIResponse(
                        provider=self.provider_name,
                        model=self.model_name,
                        status="fallback",
                        failure_category="schema_validation_error",
                        error_message=val_error,
                        usage=usage_meta
                    )

                return NormalizedAIResponse(
                    payload=payload,
                    usage=usage_meta,
                    provider=self.provider_name,
                    model=self.model_name,
                    status="success"
                )

            except Exception as e:
                err_str = str(e).lower()
                last_error = sanitize_log_message(str(e))
                logger.warning(f"Groq API error on attempt {attempt}: {last_error}")

                if "429" in err_str or "rate limit" in err_str or "quota" in err_str:
                    failure_category = "rate_limit_exceeded"
                    break  # Rate limit/quota exceeded: do not sleep-retry, fail over immediately
                elif "401" in err_str or "403" in err_str or "invalid_api_key" in err_str:
                    failure_category = "authentication_error"
                    break  # Permanent auth error, do not retry
                elif "timeout" in err_str or "timed out" in err_str:
                    failure_category = "timeout"
                elif any(code in err_str for code in ["500", "502", "503", "504", "bad gateway", "service unavailable"]):
                    failure_category = "provider_unavailable"
                else:
                    failure_category = "api_error"

                if attempt < total_attempts:
                    sleep_s = (2 ** attempt) * 0.25
                    time.sleep(sleep_s)
                    continue
                else:
                    break

        return NormalizedAIResponse(
            provider=self.provider_name,
            model=self.model_name,
            status="fallback",
            failure_category=failure_category,
            error_message=f"Groq execution failed: {last_error}"
        )

    def generate_text(
        self,
        system_prompt: str,
        user_prompt: str,
        json_mode: bool = False,
        timeout_seconds: Optional[int] = None
    ) -> NormalizedAIResponse:
        """
        Dispatches general text or JSON chat completion to Groq with bounded retries.
        """
        if not self.is_available():
            return NormalizedAIResponse(
                provider=self.provider_name,
                model=self.model_name,
                status="unavailable",
                failure_category="api_key_missing_or_disabled",
                error_message=f"Groq provider {self.provider_name} is disabled or missing credentials."
            )

        messages = []
        if system_prompt:
            messages.append({"role": "system", "content": system_prompt})
        messages.append({"role": "user", "content": user_prompt})

        total_attempts = self.max_retries + 1
        last_error = None
        failure_category = None

        effective_timeout = timeout_seconds or 12
        kwargs: Dict[str, Any] = {
            "model": self.model_name,
            "messages": messages,
            "temperature": 0.1 if json_mode else 0.3,
            "max_tokens": 4096 if json_mode else 1024,
            "timeout": effective_timeout,
        }
        if json_mode:
            kwargs["response_format"] = {"type": "json_object"}

        for attempt in range(1, total_attempts + 1):
            try:
                start_call = time.perf_counter()
                completion = self._client.chat.completions.create(**kwargs)
                latency_ms = round((time.perf_counter() - start_call) * 1000.0, 2)

                usage_metadata = {"latency_ms": latency_ms}
                if hasattr(completion, "usage") and completion.usage:
                    usage_metadata.update({
                        "prompt_tokens": getattr(completion.usage, "prompt_tokens", None),
                        "completion_tokens": getattr(completion.usage, "completion_tokens", None),
                        "total_tokens": getattr(completion.usage, "total_tokens", None)
                    })

                raw_msg = completion.choices[0].message
                content = raw_msg.content or getattr(raw_msg, "reasoning", None) or ""
                if not content.strip():
                    raise ValueError("Received empty response from Groq.")

                return NormalizedAIResponse(
                    text_content=content,
                    usage=usage_metadata,
                    provider=self.provider_name,
                    model=self.model_name,
                    status="success"
                )

            except Exception as e:
                err_str = str(e).lower()
                last_error = sanitize_log_message(str(e))
                logger.warning(f"Groq API error on attempt {attempt}: {last_error}")

                if "429" in err_str or "rate limit" in err_str or "quota" in err_str:
                    failure_category = "rate_limit_exceeded"
                    break  # Rate limit/quota exceeded: do not sleep-retry, fail over immediately
                elif "401" in err_str or "403" in err_str or "invalid_api_key" in err_str:
                    failure_category = "authentication_error"
                    break
                elif "400" in err_str or "invalid_request_error" in err_str or "json_validate_failed" in err_str:
                    failure_category = "invalid_request_or_json_error"
                    break  # Non-transient request/schema failure: fail over immediately without retry sleeps
                elif "timeout" in err_str or "timed out" in err_str:
                    failure_category = "timeout"
                elif any(code in err_str for code in ["500", "502", "503", "504", "bad gateway", "service unavailable"]):
                    failure_category = "provider_unavailable"
                else:
                    failure_category = "api_error"

                if attempt < total_attempts:
                    sleep_s = (2 ** attempt) * 0.25
                    time.sleep(sleep_s)
                    continue
                else:
                    break

        return NormalizedAIResponse(
            provider=self.provider_name,
            model=self.model_name,
            status="fallback",
            failure_category=failure_category,
            error_message=f"Groq execution failed: {last_error}"
        )


