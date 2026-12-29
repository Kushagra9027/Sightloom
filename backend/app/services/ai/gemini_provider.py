import json
import logging
import re
import time
from typing import Any, Dict, Optional, Set

from pydantic import ValidationError

from app.core.config import settings
from app.schemas.ai_insights import AIInsightsStructuredPayload
from app.services.ai.base import (
    BaseAIProvider,
    NormalizedAIResponse,
    SYSTEM_PROMPT,
    build_user_prompt,
)
from app.services.ai.response_validator import filter_hallucinated_ids, validate_and_sanitize_payload

logger = logging.getLogger(__name__)


def sanitize_log_message(msg: str) -> str:
    """Redacts API keys and auth tokens from log strings."""
    if not isinstance(msg, str):
        msg = str(msg)
    msg = re.sub(r"AQ\.[a-zA-Z0-9_-]+", "[REDACTED_GEMINI_KEY]", msg)
    msg = re.sub(r"gsk_[a-zA-Z0-9_-]+", "[REDACTED_GROQ_KEY]", msg)
    msg = re.sub(r"sk-or-v1-[a-zA-Z0-9_-]+", "[REDACTED_OPENROUTER_KEY]", msg)
    msg = re.sub(r"Bearer\s+[a-zA-Z0-9_\-\.]+", "Bearer [REDACTED_TOKEN]", msg)
    return msg


class GeminiProvider(BaseAIProvider):
    """
    Production-grade enterprise integration for Google Gemini API via official google-genai SDK.
    Supports native JSON schema enforcement, bounded exponential retries, and token accounting.
    """

    def __init__(
        self,
        provider_name: str = "gemini",
        model_name: Optional[str] = None,
        api_key: Optional[str] = None,
        timeout_seconds: Optional[int] = None,
        max_output_tokens: Optional[int] = None,
        max_retries: Optional[int] = None,
        enabled: Optional[bool] = None,
    ):
        model = model_name or settings.GEMINI_MODEL
        super().__init__(provider_name=provider_name, model_name=model)

        self.api_key = api_key if api_key is not None else settings.GEMINI_API_KEY
        self.timeout_seconds = timeout_seconds or settings.GEMINI_TIMEOUT_SECONDS
        self.max_output_tokens = max_output_tokens or settings.GEMINI_MAX_OUTPUT_TOKENS
        self.max_retries = max_retries if max_retries is not None else settings.GEMINI_MAX_RETRIES
        self.enabled = enabled if enabled is not None else settings.GEMINI_ENABLED

        self._client = None
        if self.is_available():
            try:
                from google import genai
                self._client = genai.Client(api_key=self.api_key)
            except Exception as e:
                logger.error(f"Failed to initialize google-genai Client: {e}")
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
        Invokes Gemini with bounded retries and structured output schemas.
        """
        if not self.is_available():
            return NormalizedAIResponse(
                provider=self.provider_name,
                model=self.model_name,
                status="unavailable",
                failure_category="api_key_missing_or_disabled",
                error_message="Gemini provider is disabled or missing credentials."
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

        try:
            from google.genai import types
            config = types.GenerateContentConfig(
                system_instruction=SYSTEM_PROMPT,
                temperature=0.2,
                max_output_tokens=self.max_output_tokens,
                response_mime_type="application/json",
                response_schema=AIInsightsStructuredPayload
            )
        except Exception as e:
            logger.error(f"Failed to configure Gemini GenerateContentConfig: {e}")
            config = None

        total_attempts = self.max_retries + 1
        last_error = None
        failure_category = None

        for attempt in range(1, total_attempts + 1):
            try:
                start_call = time.perf_counter()
                logger.info(
                    f"Dispatching Gemini request (model={self.model_name}, attempt {attempt}/{total_attempts})"
                )

                response = self._client.models.generate_content(
                    model=self.model_name,
                    contents=prompt_content,
                    config=config
                )

                latency_ms = round((time.perf_counter() - start_call) * 1000.0, 2)

                # Extract token usage metadata
                usage_metadata = {"latency_ms": latency_ms}
                if hasattr(response, "usage_metadata") and response.usage_metadata:
                    usage_metadata.update({
                        "input_tokens": getattr(response.usage_metadata, "prompt_token_count", None),
                        "output_tokens": getattr(response.usage_metadata, "candidates_token_count", None),
                        "total_tokens": getattr(response.usage_metadata, "total_token_count", None)
                    })

                raw_text = response.text
                if not raw_text or not raw_text.strip():
                    raise ValueError("Received empty response payload from Gemini.")

                # Try strict model validation first
                try:
                    payload = AIInsightsStructuredPayload.model_validate_json(raw_text)
                    clean_payload = filter_hallucinated_ids(payload, valid_insight_ids)
                except ValidationError:
                    # Fallback to robust sanitizer
                    clean_payload, val_err = validate_and_sanitize_payload(raw_text, valid_insight_ids)
                    if val_err or clean_payload is None:
                        raise ValueError(f"Schema validation failed: {val_err}")

                return NormalizedAIResponse(
                    payload=clean_payload,
                    usage=usage_metadata,
                    provider=self.provider_name,
                    model=self.model_name,
                    status="success"
                )

            except Exception as e:
                err_str = str(e).lower()
                last_error = sanitize_log_message(str(e))
                logger.warning(f"Gemini API error on attempt {attempt}: {last_error}")

                if "429" in err_str or "quota" in err_str or "resource_exhausted" in err_str:
                    failure_category = "rate_limit_exceeded"
                    break  # Quota/rate limit exhausted: fail over immediately
                elif "401" in err_str or "403" in err_str or "invalid_api_key" in err_str:
                    failure_category = "authentication_error"
                    break
                elif "timeout" in err_str or "timed out" in err_str or "503" in err_str or "unavailable" in err_str:
                    failure_category = "provider_unavailable_or_timeout"
                elif "schema" in err_str or "validation" in err_str:
                    failure_category = "schema_validation_error"
                    break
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
            error_message=f"Gemini execution failed: {last_error}"
        )

    def generate_text(
        self,
        system_prompt: str,
        user_prompt: str,
        json_mode: bool = False,
        timeout_seconds: Optional[int] = None
    ) -> NormalizedAIResponse:
        """
        Dispatches general text or JSON chat completion to Google Gemini with bounded retries.
        """
        if not self.is_available():
            return NormalizedAIResponse(
                provider=self.provider_name,
                model=self.model_name,
                status="unavailable",
                failure_category="api_key_missing_or_disabled",
                error_message="Gemini provider is disabled or missing credentials."
            )

        try:
            from google.genai import types
            config = types.GenerateContentConfig(
                system_instruction=system_prompt if system_prompt else None,
                temperature=0.1 if json_mode else 0.3,
                max_output_tokens=self.max_output_tokens,
                response_mime_type="application/json" if json_mode else "text/plain"
            )
        except Exception as e:
            logger.error(f"Failed to configure Gemini GenerateContentConfig: {e}")
            config = None

        total_attempts = self.max_retries + 1
        last_error = None
        failure_category = None

        for attempt in range(1, total_attempts + 1):
            try:
                start_call = time.perf_counter()
                response = self._client.models.generate_content(
                    model=self.model_name,
                    contents=user_prompt,
                    config=config
                )
                latency_ms = round((time.perf_counter() - start_call) * 1000.0, 2)

                usage_metadata = {"latency_ms": latency_ms}
                if hasattr(response, "usage_metadata") and response.usage_metadata:
                    usage_metadata.update({
                        "input_tokens": getattr(response.usage_metadata, "prompt_token_count", None),
                        "output_tokens": getattr(response.usage_metadata, "candidates_token_count", None),
                        "total_tokens": getattr(response.usage_metadata, "total_token_count", None)
                    })

                raw_text = response.text
                if not raw_text or not raw_text.strip():
                    raise ValueError("Received empty response payload from Gemini.")

                return NormalizedAIResponse(
                    text_content=raw_text,
                    usage=usage_metadata,
                    provider=self.provider_name,
                    model=self.model_name,
                    status="success"
                )

            except Exception as e:
                err_str = str(e).lower()
                last_error = sanitize_log_message(str(e))
                logger.warning(f"Gemini API error on attempt {attempt}: {last_error}")

                if "429" in err_str or "quota" in err_str or "resource_exhausted" in err_str:
                    failure_category = "rate_limit_exceeded"
                    break  # Quota/rate limit exhausted: fail over immediately
                elif "401" in err_str or "403" in err_str or "invalid_api_key" in err_str:
                    failure_category = "authentication_error"
                    break
                elif "timeout" in err_str or "timed out" in err_str or "503" in err_str or "unavailable" in err_str:
                    failure_category = "provider_unavailable_or_timeout"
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
            error_message=f"Gemini execution failed: {last_error}"
        )


