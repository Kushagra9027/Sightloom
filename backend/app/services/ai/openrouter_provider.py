import json
import logging
import re
import time
from typing import Any, Dict, Optional, Set, Tuple

import httpx

from app.core.config import settings
from app.services.ai.base import (
    BaseAIProvider,
    NormalizedAIResponse,
    SYSTEM_PROMPT,
    build_user_prompt,
)
from app.services.ai.response_validator import validate_and_sanitize_payload

logger = logging.getLogger(__name__)

OPENROUTER_ENDPOINT = "https://openrouter.ai/api/v1/chat/completions"


def sanitize_log_message(msg: str) -> str:
    """Redacts API keys and auth tokens from log strings."""
    if not isinstance(msg, str):
        msg = str(msg)
    msg = re.sub(r"sk-or-v1-[a-zA-Z0-9_-]+", "[REDACTED_OPENROUTER_KEY]", msg)
    msg = re.sub(r"gsk_[a-zA-Z0-9_-]+", "[REDACTED_GROQ_KEY]", msg)
    msg = re.sub(r"AQ\.[a-zA-Z0-9_-]+", "[REDACTED_GEMINI_KEY]", msg)
    msg = re.sub(r"Bearer\s+[a-zA-Z0-9_\-\.]+", "Bearer [REDACTED_TOKEN]", msg)
    return msg


def verify_openrouter_free_response(resp_json: Dict[str, Any]) -> Tuple[bool, Optional[str]]:
    """
    Enforces strict fail-closed free-tier verification for OpenRouter API responses.
    Fails closed on missing model, non-free model, missing cost, null cost, malformed cost,
    negative cost, positive cost, or any ambiguous pricing metadata.
    Never assumes a missing cost means zero cost.
    """
    import math

    if not isinstance(resp_json, dict):
        return False, "invalid_response_format_not_dict"

    # 1. Validate resolved model metadata
    resolved_model = resp_json.get("model")
    if resolved_model is None:
        return False, "missing_resolved_model_metadata: 'model' field is missing"
    if not isinstance(resolved_model, str) or not resolved_model.strip():
        return False, f"invalid_resolved_model_type: expected non-empty string, got {type(resolved_model).__name__}"

    resolved_clean = resolved_model.strip().lower()
    # In OpenRouter's catalog, free models are explicitly identified by the ':free' suffix
    if not resolved_clean.endswith(":free"):
        return False, f"paid_or_unverified_model_routed: '{resolved_model}' lacks required ':free' designation"

    # 2. Extract and strictly validate explicit cost metadata
    # Cost metadata must be explicitly present in usage.cost, usage.total_cost, resp_json.cost, or resp_json.total_cost
    usage = resp_json.get("usage")
    cost_found = False
    cost_value = None

    if isinstance(usage, dict):
        if "cost" in usage:
            cost_found = True
            cost_value = usage["cost"]
        elif "total_cost" in usage:
            cost_found = True
            cost_value = usage["total_cost"]

    if not cost_found:
        if "cost" in resp_json:
            cost_found = True
            cost_value = resp_json["cost"]
        elif "total_cost" in resp_json:
            cost_found = True
            cost_value = resp_json["total_cost"]

    # Explicit cost metadata is mandatory; missing cost MUST fail closed
    if not cost_found:
        return False, "missing_cost_metadata: no explicit cost field found in usage or response"

    # Null cost metadata must fail closed
    if cost_value is None:
        return False, "null_cost_metadata: cost field is null"

    # Validate numeric cost
    if isinstance(cost_value, bool):
        return False, f"malformed_cost_metadata: boolean is invalid for cost ({cost_value})"

    try:
        numeric_cost = float(cost_value)
    except (ValueError, TypeError):
        return False, f"malformed_cost_metadata: non-numeric value '{cost_value}'"

    # Check for NaN / Inf
    if math.isnan(numeric_cost) or math.isinf(numeric_cost):
        return False, f"malformed_cost_metadata: invalid float value '{cost_value}'"

    # Negative cost is invalid/ambiguous
    if numeric_cost < 0.0:
        return False, f"invalid_negative_cost: cost cannot be negative ({numeric_cost})"

    # Any non-zero cost must fail closed
    if numeric_cost > 0.0:
        return False, f"non_zero_cost_reported: {numeric_cost} USD"

    # 3. Check any extra pricing / cost fields if present
    for cost_key in ("pricing", "cost_details"):
        if cost_key in resp_json and resp_json[cost_key] is not None:
            val = resp_json[cost_key]
            if isinstance(val, bool):
                return False, f"ambiguous_pricing_boolean: {cost_key}={val}"
            elif isinstance(val, (int, float)) and float(val) > 0.0:
                return False, f"top_level_cost_detected: {val} USD"
            elif isinstance(val, dict):
                for sub_k, sub_v in val.items():
                    if sub_v is not None:
                        try:
                            if float(sub_v) > 0.0:
                                return False, f"non_zero_pricing_detected: {sub_k}={sub_v}"
                        except (ValueError, TypeError):
                            return False, f"ambiguous_pricing_structure: {sub_k}={sub_v}"

    return True, None


class OpenRouterProvider(BaseAIProvider):
    """
    Production-grade enterprise integration for OpenRouter API.
    Strictly configured for the free tier (openrouter/free) to guarantee zero unanticipated charges.
    Employs OpenAI-compatible JSON endpoint, custom identification headers, and client-side schema validation.
    """

    def __init__(
        self,
        provider_name: str = "openrouter",
        model_name: Optional[str] = None,
        api_key: Optional[str] = None,
        timeout_seconds: Optional[int] = None,
        max_retries: Optional[int] = None,
        enabled: Optional[bool] = None,
    ):
        model = model_name or settings.OPENROUTER_MODEL
        super().__init__(provider_name=provider_name, model_name=model)

        self.api_key = api_key if api_key is not None else settings.OPENROUTER_API_KEY
        self.timeout_seconds = timeout_seconds or settings.OPENROUTER_TIMEOUT_SECONDS
        self.max_retries = max_retries if max_retries is not None else settings.OPENROUTER_MAX_RETRIES
        self.enabled = enabled if enabled is not None else settings.OPENROUTER_ENABLED

    def is_available(self) -> bool:
        return bool(self.enabled and self.api_key and self.api_key.strip())

    def generate(
        self,
        compact_evidence: Dict[str, Any],
        valid_insight_ids: Set[str],
        timeout_seconds: Optional[int] = None
    ) -> NormalizedAIResponse:
        """
        Executes generation against OpenRouter's free router with bounded retries
        and strict free-tier verification.
        """
        if not self.is_available():
            return NormalizedAIResponse(
                provider=self.provider_name,
                model=self.model_name,
                status="unavailable",
                failure_category="api_key_missing_or_disabled",
                error_message="OpenRouter provider is disabled or missing credentials."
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

        headers = {
            "Authorization": f"Bearer {self.api_key}",
            "HTTP-Referer": "https://sightloom.ai",
            "X-Title": "Sightloom Enterprise BI",
            "Content-Type": "application/json"
        }

        req_body = {
            "model": self.model_name,
            "messages": messages,
            "temperature": 0.2,
            "max_tokens": 4096,
            "response_format": {"type": "json_object"}
        }

        total_attempts = self.max_retries + 1
        effective_timeout = timeout_seconds or self.timeout_seconds
        last_error = None
        failure_category = None

        for attempt in range(1, total_attempts + 1):
            try:
                start_time = time.perf_counter()
                logger.info(
                    f"Dispatching OpenRouter request (model={self.model_name}, attempt {attempt}/{total_attempts})"
                )

                with httpx.Client(timeout=effective_timeout) as client:
                    resp = client.post(
                        OPENROUTER_ENDPOINT,
                        headers=headers,
                        json=req_body
                    )

                latency_ms = round((time.perf_counter() - start_time) * 1000.0, 2)
                clean_resp_text = sanitize_log_message(resp.text)

                if resp.status_code == 429:
                    failure_category = "rate_limit_exceeded"
                    last_error = f"OpenRouter 429 Rate Limit: {clean_resp_text}"
                    logger.warning(last_error)
                    break  # Quota/rate limit exceeded: fail over immediately
                elif resp.status_code in (401, 403):
                    failure_category = "authentication_error"
                    last_error = f"OpenRouter Authentication Error ({resp.status_code}): {clean_resp_text}"
                    logger.error(last_error)
                    break  # Permanent failure, do not retry
                elif resp.status_code >= 500:
                    failure_category = "provider_unavailable"
                    last_error = f"OpenRouter Server Error ({resp.status_code}): {clean_resp_text}"
                    logger.warning(last_error)
                elif resp.status_code == 400 and "response_format" in resp.text:
                    # Model might not support response_format json_object; retry without it once
                    req_body.pop("response_format", None)
                    logger.info("Retrying OpenRouter without explicit response_format parameter.")
                    continue
                elif resp.status_code != 200:
                    failure_category = f"http_{resp.status_code}"
                    last_error = f"OpenRouter HTTP {resp.status_code}: {clean_resp_text}"
                    logger.warning(last_error)
                else:
                    # Successful HTTP 200
                    resp_json = resp.json()

                    # STRICT FREE-TIER VERIFICATION: Fail closed if not genuinely free
                    is_free, free_violation = verify_openrouter_free_response(resp_json)
                    if not is_free:
                        logger.error(
                            f"OpenRouter free-tier policy violation: {free_violation}. "
                            f"Rejecting response and failing closed to protect customer from charges."
                        )
                        return NormalizedAIResponse(
                            provider=self.provider_name,
                            model=resp_json.get("model", self.model_name),
                            status="fallback",
                            failure_category="paid_model_rejected",
                            error_message=f"Strict free-tier policy violation: {free_violation}"
                        )

                    resolved_model = resp_json.get("model", self.model_name)
                    choices = resp_json.get("choices", [])
                    if not choices:
                        raise ValueError("OpenRouter returned empty choices array.")

                    raw_text = choices[0].get("message", {}).get("content", "")

                    usage_meta = {"latency_ms": latency_ms}
                    if "usage" in resp_json and resp_json["usage"]:
                        u = resp_json["usage"]
                        usage_meta.update({
                            "input_tokens": u.get("prompt_tokens"),
                            "output_tokens": u.get("completion_tokens"),
                            "total_tokens": u.get("total_tokens")
                        })

                    # Validate and ground schema
                    payload, val_error = validate_and_sanitize_payload(raw_text, valid_insight_ids)
                    if val_error or payload is None:
                        logger.warning(f"OpenRouter response validation error: {val_error}")
                        return NormalizedAIResponse(
                            provider=self.provider_name,
                            model=resolved_model,
                            status="fallback",
                            failure_category="schema_validation_error",
                            error_message=val_error,
                            usage=usage_meta
                        )

                    return NormalizedAIResponse(
                        payload=payload,
                        usage=usage_meta,
                        provider=self.provider_name,
                        model=resolved_model,
                        status="success"
                    )

            except httpx.TimeoutException as te:
                failure_category = "timeout"
                last_error = f"OpenRouter timeout after {effective_timeout}s: {te}"
                logger.warning(sanitize_log_message(last_error))
            except httpx.NetworkError as ne:
                failure_category = "network_connection_error"
                last_error = f"OpenRouter network connection error: {ne}"
                logger.warning(sanitize_log_message(last_error))
            except Exception as e:
                failure_category = "api_error"
                last_error = f"OpenRouter unexpected error: {e}"
                logger.warning(sanitize_log_message(last_error))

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
            error_message=f"OpenRouter execution failed: {sanitize_log_message(str(last_error))}"
        )

    def generate_text(
        self,
        system_prompt: str,
        user_prompt: str,
        json_mode: bool = False,
        timeout_seconds: Optional[int] = None
    ) -> NormalizedAIResponse:
        """
        Dispatches general text or JSON chat completion to OpenRouter with bounded retries
        and strict fail-closed free model verification.
        """
        if not self.is_available():
            return NormalizedAIResponse(
                provider=self.provider_name,
                model=self.model_name,
                status="unavailable",
                failure_category="api_key_missing_or_disabled",
                error_message=f"OpenRouter provider {self.provider_name} is disabled or missing credentials."
            )

        messages = []
        if system_prompt:
            messages.append({"role": "system", "content": system_prompt})
        messages.append({"role": "user", "content": user_prompt})

        headers = {
            "Authorization": f"Bearer {self.api_key}",
            "HTTP-Referer": getattr(settings, "OPENROUTER_HTTP_REFERER", "https://sightloom.local"),
            "X-Title": getattr(settings, "OPENROUTER_TITLE", "Sightloom Analytics Platform"),
            "Content-Type": "application/json"
        }

        request_body: Dict[str, Any] = {
            "model": self.model_name,
            "messages": messages,
            "temperature": 0.1 if json_mode else 0.3,
        }
        if json_mode:
            request_body["response_format"] = {"type": "json_object"}

        effective_timeout = timeout_seconds or self.timeout_seconds
        total_attempts = self.max_retries + 1
        last_error = None
        failure_category = None

        for attempt in range(1, total_attempts + 1):
            try:
                start_call = time.perf_counter()
                with httpx.Client(timeout=effective_timeout) as client:
                    resp = client.post(OPENROUTER_ENDPOINT, headers=headers, json=request_body)
                    latency_ms = round((time.perf_counter() - start_call) * 1000.0, 2)

                    if resp.status_code == 429:
                        failure_category = "rate_limit_exceeded"
                        last_error = f"Rate limit 429 from OpenRouter: {resp.text}"
                        break  # Rate limit exceeded: fail over immediately

                    if resp.status_code in (401, 403):
                        failure_category = "authentication_error"
                        last_error = f"Auth error {resp.status_code} from OpenRouter: {resp.text}"
                        break

                    if resp.status_code >= 500:
                        failure_category = "provider_unavailable"
                        last_error = f"Server error {resp.status_code} from OpenRouter: {resp.text}"
                        time.sleep((2 ** attempt) * 0.25)
                        continue

                    if resp.status_code != 200:
                        failure_category = "api_error"
                        last_error = f"HTTP {resp.status_code} from OpenRouter: {resp.text}"
                        break

                    resp_json = resp.json()

                    # Strict fail-closed verification
                    is_valid_free, rejection_reason = verify_openrouter_free_response(resp_json)
                    if not is_valid_free:
                        failure_category = "cost_or_model_verification_failed"
                        last_error = f"OpenRouter response rejected by free-tier policy: {rejection_reason}"
                        logger.error(last_error)
                        break

                    choices = resp_json.get("choices", [])
                    if not choices or not isinstance(choices, list):
                        failure_category = "invalid_response_format"
                        last_error = "OpenRouter response missing choices array"
                        break

                    raw_content = choices[0].get("message", {}).get("content", "")
                    if not raw_content or not raw_content.strip():
                        failure_category = "empty_content"
                        last_error = "OpenRouter returned empty message content"
                        break

                    usage_meta = {"latency_ms": latency_ms}
                    if "usage" in resp_json and isinstance(resp_json["usage"], dict):
                        u = resp_json["usage"]
                        usage_meta.update({
                            "prompt_tokens": u.get("prompt_tokens"),
                            "completion_tokens": u.get("completion_tokens"),
                            "total_tokens": u.get("total_tokens")
                        })

                    return NormalizedAIResponse(
                        text_content=raw_content,
                        usage=usage_meta,
                        provider=self.provider_name,
                        model=resp_json.get("model", self.model_name),
                        status="success"
                    )

            except httpx.TimeoutException as te:
                failure_category = "timeout"
                last_error = f"OpenRouter timeout after {effective_timeout}s: {te}"
            except httpx.NetworkError as ne:
                failure_category = "network_connection_error"
                last_error = f"OpenRouter network connection error: {ne}"
            except Exception as e:
                failure_category = "api_error"
                last_error = f"OpenRouter unexpected error: {e}"

            if attempt < total_attempts:
                time.sleep((2 ** attempt) * 0.25)
                continue
            else:
                break

        return NormalizedAIResponse(
            provider=self.provider_name,
            model=self.model_name,
            status="fallback",
            failure_category=failure_category,
            error_message=f"OpenRouter execution failed: {sanitize_log_message(str(last_error))}"
        )

