import hashlib
import json
import logging
import re
import time
from typing import Any, Dict, List, Optional, Set, Tuple, Type
from pydantic import BaseModel
from sqlalchemy.orm import Session

from app.core.config import settings
from app.schemas.ai_insights import (
    AIInsightsStructuredPayload,
    ExecutiveSummary,
)
from app.services.ai.base import BaseAIProvider, NormalizedAIResponse
from app.services.ai.circuit_breaker import CircuitBreaker
from app.services.ai.gemini_provider import GeminiProvider
from app.services.ai.groq_provider import GroqProvider
from app.services.ai.openrouter_provider import OpenRouterProvider

logger = logging.getLogger(__name__)

_SECRET_REDACTIONS = (
    (re.compile(r"gsk_[a-zA-Z0-9_-]+"), "[REDACTED_GROQ_KEY]"),
    (re.compile(r"sk-or-v1-[a-zA-Z0-9_-]+"), "[REDACTED_OPENROUTER_KEY]"),
    (re.compile(r"AQ\.[a-zA-Z0-9_-]+"), "[REDACTED_GEMINI_KEY]"),
    (re.compile(r"AIza[0-9A-Za-z_-]{20,}"), "[REDACTED_GOOGLE_KEY]"),
    (re.compile(r"Bearer\s+[a-zA-Z0-9_\-\.]+", re.IGNORECASE), "Bearer [REDACTED_TOKEN]"),
    (re.compile(r"(?i)(?:postgres(?:ql)?|mysql|sqlite)://[^\s\"']+"), "[REDACTED_DB_URL]"),
    (re.compile(r"(?:[A-Za-z]:\\[^\s\"':,;]+|/(?:app|usr|var|home|Users|tmp)/[^\s\"':,;]+)"), "[REDACTED_PATH]"),
)


def sanitize_provider_message(msg: Optional[str], max_length: int = 240) -> str:
    """Redacts API keys, DB credentials, and filesystem paths from provider messages."""
    if not msg:
        return ""
    cleaned = str(msg)
    for rx, repl in _SECRET_REDACTIONS:
        cleaned = rx.sub(repl, cleaned)
    return cleaned.strip()[:max_length]


class ProviderRouter:
    """
    Multi-Provider AI Router and Resiliency Orchestrator.
    Manages sequential failover across Groq, OpenRouter, and Gemini with circuit breakers,
    daily free-tier quotas, and deterministic fallback guarantees.
    """

    def __init__(self):
        self.providers: Dict[str, BaseAIProvider] = {
            "groq_primary": GroqProvider(
                provider_name="groq_primary",
                model_name=settings.GROQ_PRIMARY_MODEL
            ),
            "groq_fallback": GroqProvider(
                provider_name="groq_fallback",
                model_name=settings.GROQ_FALLBACK_MODEL
            ),
            "openrouter": OpenRouterProvider(
                provider_name="openrouter",
                model_name=settings.OPENROUTER_MODEL
            ),
            "gemini": GeminiProvider(
                provider_name="gemini",
                model_name=settings.GEMINI_MODEL
            ),
        }

        # Initialize circuit breakers for each provider
        self.circuit_breakers: Dict[str, CircuitBreaker] = {
            name: CircuitBreaker(
                provider_name=name,
                failure_threshold=3,
                recovery_timeout_sec=60.0,
                daily_budget=settings.AI_DAILY_BUDGET_PER_PROVIDER
            )
            for name in self.providers.keys()
        }

    def is_globally_enabled(self) -> bool:
        """Checks whether AI processing is globally enabled."""
        return bool(settings.AI_GLOBAL_ENABLED and settings.AI_ENABLED)

    def get_provider_order(self) -> List[str]:
        """Returns the deduplicated configured provider sequence (loop-safe)."""
        order = settings.AI_PROVIDER_ORDER
        seen: Set[str] = set()
        valid_order: List[str] = []
        for p in order:
            if p in self.providers and p not in seen:
                seen.add(p)
                valid_order.append(p)
        if not valid_order:
            valid_order = ["groq_primary", "groq_fallback", "openrouter", "gemini"]
        return valid_order

    def get_ai_context_signature(self) -> str:
        """Compact fingerprint of configured provider order & active model names."""
        parts = []
        for key in self.get_provider_order():
            prov = self.providers.get(key)
            if prov:
                parts.append(f"{key}:{prov.model_name}:{int(prov.is_available())}")
        return hashlib.sha256("|".join(parts).encode("utf-8")).hexdigest()[:12]

    def _build_deterministic_empty_payload(self) -> AIInsightsStructuredPayload:
        return AIInsightsStructuredPayload(
            executive_summary=ExecutiveSummary(
                overall_condition="No anomalous or prominent statistical patterns detected.",
                headline="Dataset exhibits uniform distribution with no significant deviations.",
                key_findings=["All monitored metrics fall within expected empirical variations."],
                data_quality_assessment="No missing values, zero duplicates, and normal distribution spread.",
                operational_risks=[],
                methodological_limitations=["Analysis limited by sample size and lack of variable variance."],
                suggested_next_steps=["Upload larger observational slice or additional metric dimensions."]
            ),
            insight_explanations=[],
            anomaly_explanations=[],
            actionable_recommendations=[]
        )

    def generate_ai_intelligence(
        self,
        compact_evidence: Dict[str, Any],
        valid_insight_ids: Set[str],
        db: Optional[Session] = None
    ) -> NormalizedAIResponse:
        """
        Routes the intelligence request through configured providers with automatic failover
        and atomic quota accounting.
        """
        if not self.is_globally_enabled():
            logger.info("AI generation skipped: globally disabled in settings.")
            return NormalizedAIResponse(
                status="unavailable",
                failure_category="ai_disabled_globally",
                error_message="AI Intelligence feature is currently disabled by administrator."
            )

        if not compact_evidence.get("verified_statistical_findings"):
            return NormalizedAIResponse(
                status="success",
                payload=self._build_deterministic_empty_payload(),
                usage={"total_tokens": 0},
                provider="deterministic_engine",
                model="deterministic"
            )

        provider_order = self.get_provider_order()
        last_failure_category = None
        last_error_message = None

        for idx, provider_key in enumerate(provider_order):
            provider = self.providers.get(provider_key)
            breaker = self.circuit_breakers.get(provider_key)

            if not provider or not breaker:
                continue

            if not provider.is_available():
                logger.debug(f"Provider {provider_key} unavailable (missing key or disabled). Skipping.")
                continue

            if not breaker.can_attempt(db):
                logger.info(
                    f"Provider {provider_key} skipped: circuit state={breaker._state}, "
                    f"budget_exhausted={breaker.is_budget_exhausted(db)}."
                )
                continue

            # Atomic quota reservation
            if not breaker.reserve_attempt(db):
                logger.info(
                    f"Provider {provider_key} skipped: daily budget exceeded during atomic reservation."
                )
                continue

            logger.info(
                f"Executing AI generation via provider '{provider_key}' "
                f"(model={provider.model_name}, step {idx + 1}/{len(provider_order)})"
            )

            try:
                response = provider.generate(
                    compact_evidence=compact_evidence,
                    valid_insight_ids=valid_insight_ids
                )

                if response.status == "success" and response.payload is not None:
                    breaker.record_success(db)
                    response.fallback_used = (idx > 0)
                    logger.info(
                        f"AI generation succeeded using '{provider_key}' (fallback_used={response.fallback_used})."
                    )
                    return response

                # Non-success outcome
                fail_cat = response.failure_category or "unknown_failure"
                err_msg = sanitize_provider_message(response.error_message) or "Unknown provider failure"
                last_failure_category = fail_cat
                last_error_message = err_msg

                is_permanent = fail_cat in ("authentication_error", "unsupported_model", "rate_limit_exceeded")
                breaker.record_failure(err_msg, is_permanent=is_permanent, db=db)

                logger.warning(
                    f"Provider '{provider_key}' failed (category={fail_cat}). Initiating failover to next provider."
                )

            except Exception as exc:
                err_str = sanitize_provider_message(str(exc))
                last_failure_category = "unexpected_exception"
                last_error_message = err_str
                breaker.record_failure(err_str, is_permanent=False, db=db)
                logger.error(f"Unexpected error executing provider '{provider_key}': {err_str}")

        # If all providers fail
        logger.error(
            f"All AI providers in order {provider_order} exhausted. Last failure: {last_failure_category}"
        )
        return NormalizedAIResponse(
            status="fallback",
            failure_category=last_failure_category or "all_providers_exhausted",
            error_message=sanitize_provider_message(last_error_message) or "All configured AI providers failed or are unavailable.",
            provider="none",
            model="none",
            fallback_used=True
        )

    def generate_structured_json(
        self,
        system_prompt: str,
        user_prompt: str,
        schema_cls: Type[BaseModel],
        timeout_seconds: Optional[int] = None,
        db: Optional[Session] = None
    ) -> NormalizedAIResponse:
        """
        Executes a JSON-mode structured completion across configured providers and validates
        the parsed object strictly against `schema_cls`.
        Returns NormalizedAIResponse with `.payload` set to validated Pydantic instance on success.
        """
        resp = self.generate_chat_completion(
            system_prompt=system_prompt,
            user_prompt=user_prompt,
            json_mode=True,
            timeout_seconds=timeout_seconds or 18,
            db=db,
        )
        if resp.status != "success" or not resp.text_content:
            return resp

        raw = resp.text_content.strip()
        match = re.search(r"```(?:json)?\s*([\s\S]*?)\s*```", raw, re.IGNORECASE)
        if match:
            raw = match.group(1).strip()
        else:
            first_b = raw.find("{")
            last_b = raw.rfind("}")
            if first_b != -1 and last_b > first_b:
                raw = raw[first_b : last_b + 1].strip()

        try:
            parsed_dict = json.loads(raw)
            if not isinstance(parsed_dict, dict):
                raise ValueError("Structured output must be a JSON object.")
            validated = schema_cls.model_validate(parsed_dict)
            resp.payload = validated
            return resp
        except Exception as exc:
            logger.warning(f"Structured JSON validation failed for {schema_cls.__name__}: {exc}")
            return NormalizedAIResponse(
                status="fallback",
                failure_category="structured_validation_error",
                error_message=str(exc),
                provider=resp.provider,
                model=resp.model,
                usage=resp.usage,
                fallback_used=True,
            )

    def generate_chat_completion(
        self,
        system_prompt: str,
        user_prompt: str,
        json_mode: bool = False,
        timeout_seconds: Optional[int] = None,
        db: Optional[Session] = None
    ) -> NormalizedAIResponse:
        """
        Routes a general text or JSON chat prompt through configured providers with automatic failover,
        circuit breaker tracking, and atomic quota accounting.
        """
        if not self.is_globally_enabled():
            logger.info("AI chat completion skipped: globally disabled in settings.")
            return NormalizedAIResponse(
                status="unavailable",
                failure_category="ai_disabled_globally",
                error_message="AI Intelligence feature is currently disabled by administrator."
            )

        if db is not None:
            from app.services.ai_cache import check_global_ai_budget
            global_ok, global_reason = check_global_ai_budget(db)
            if not global_ok:
                logger.warning(f"AI chat completion blocked by global budget guard: {global_reason}")
                return NormalizedAIResponse(
                    status="fallback",
                    failure_category="global_budget_exceeded",
                    error_message=global_reason,
                    fallback_used=True,
                )

        provider_order = self.get_provider_order()
        last_failure_category = None
        last_error_message = None
        effective_timeout = timeout_seconds or 12

        for idx, provider_key in enumerate(provider_order):
            provider = self.providers.get(provider_key)
            breaker = self.circuit_breakers.get(provider_key)

            if not provider or not breaker:
                continue

            if not provider.is_available():
                logger.debug(f"Provider {provider_key} unavailable (missing key or disabled). Skipping.")
                continue

            if not breaker.can_attempt(db):
                logger.info(
                    f"Provider {provider_key} skipped for chat: circuit state={breaker._state}, "
                    f"budget_exhausted={breaker.is_budget_exhausted(db)}."
                )
                continue

            if not breaker.reserve_attempt(db):
                logger.info(
                    f"Provider {provider_key} skipped for chat: daily budget exceeded during atomic reservation."
                )
                continue

            logger.info(
                f"Executing AI chat completion via provider '{provider_key}' "
                f"(model={provider.model_name}, step {idx + 1}/{len(provider_order)})"
            )

            try:
                response = provider.generate_text(
                    system_prompt=system_prompt,
                    user_prompt=user_prompt,
                    json_mode=json_mode,
                    timeout_seconds=effective_timeout
                )

                if response.status == "success" and response.text_content:
                    breaker.record_success(db)
                    response.fallback_used = (idx > 0)
                    logger.info(
                        f"AI chat completion succeeded using '{provider_key}' (fallback_used={response.fallback_used})."
                    )
                    return response

                fail_cat = response.failure_category or "unknown_failure"
                err_msg = sanitize_provider_message(response.error_message) or "Unknown provider failure"
                last_failure_category = fail_cat
                last_error_message = err_msg

                is_permanent = fail_cat in ("authentication_error", "unsupported_model", "rate_limit_exceeded")
                breaker.record_failure(err_msg, is_permanent=is_permanent, db=db)

                logger.warning(
                    f"Provider '{provider_key}' failed chat completion (category={fail_cat}). Initiating failover."
                )

            except Exception as exc:
                err_str = sanitize_provider_message(str(exc))
                last_failure_category = "unexpected_exception"
                last_error_message = err_str
                breaker.record_failure(err_str, is_permanent=False, db=db)
                logger.error(f"Unexpected error executing provider '{provider_key}' for chat: {err_str}")

        logger.error(
            f"All AI providers in order {provider_order} exhausted for chat. Last failure: {last_failure_category}"
        )
        return NormalizedAIResponse(
            status="fallback",
            failure_category=last_failure_category or "all_providers_exhausted",
            error_message=sanitize_provider_message(last_error_message) or "All configured AI providers failed or are unavailable.",
            provider="none",
            model="none",
            fallback_used=True
        )

    @staticmethod
    def _parse_structured_payload(raw_text: str, schema_cls: Type[BaseModel]) -> BaseModel:
        raw = raw_text.strip()
        match = re.search(r"```(?:json)?\s*([\s\S]*?)\s*```", raw, re.IGNORECASE)
        if match:
            raw = match.group(1).strip()
        else:
            first_b = raw.find("{")
            last_b = raw.rfind("}")
            if first_b != -1 and last_b > first_b:
                raw = raw[first_b : last_b + 1].strip()
        parsed_dict = json.loads(raw)
        if not isinstance(parsed_dict, dict):
            raise ValueError("Structured output must be a JSON object.")
        return schema_cls.model_validate(parsed_dict)

    def generate_structured_json(
        self,
        system_prompt: str,
        user_prompt: str,
        schema_cls: Type[BaseModel],
        timeout_seconds: Optional[int] = None,
        db: Optional[Session] = None
    ) -> NormalizedAIResponse:
        """
        Executes a JSON-mode structured completion across configured providers with failover,
        circuit breaker tracking, atomic quota reservation, and strict Pydantic schema validation.
        If an earlier provider returns invalid/malformed JSON, automatically fails over to remaining providers.
        """
        if not self.is_globally_enabled():
            return NormalizedAIResponse(
                status="unavailable",
                failure_category="ai_disabled_globally",
                error_message="AI Intelligence feature is currently disabled by administrator."
            )

        provider_order = self.get_provider_order()
        last_failure_category = None
        last_error_message = None
        effective_timeout = timeout_seconds or 18

        for idx, provider_key in enumerate(provider_order):
            provider = self.providers.get(provider_key)
            breaker = self.circuit_breakers.get(provider_key)
            if not provider or not breaker or not provider.is_available():
                continue
            if not breaker.can_attempt(db):
                continue
            if not breaker.reserve_attempt(db):
                continue

            try:
                resp = provider.generate_text(
                    system_prompt=system_prompt,
                    user_prompt=user_prompt,
                    json_mode=True,
                    timeout_seconds=effective_timeout,
                )
                if resp.status == "success" and resp.text_content:
                    try:
                        resp.payload = self._parse_structured_payload(resp.text_content, schema_cls)
                        breaker.record_success(db)
                        resp.fallback_used = (idx > 0)
                        return resp
                    except Exception as val_exc:
                        err_msg = sanitize_provider_message(f"Structured validation failed ({schema_cls.__name__}): {val_exc}")
                        last_failure_category = "structured_validation_error"
                        last_error_message = err_msg
                        breaker.record_failure(err_msg, is_permanent=False, db=db)
                        logger.warning(f"Provider '{provider_key}' structured output invalid; failing over.")
                        continue

                fail_cat = resp.failure_category or "unknown_failure"
                err_msg = sanitize_provider_message(resp.error_message) or "Unknown provider failure"
                last_failure_category = fail_cat
                last_error_message = err_msg
                is_permanent = fail_cat in ("authentication_error", "unsupported_model", "rate_limit_exceeded")
                breaker.record_failure(err_msg, is_permanent=is_permanent, db=db)
                logger.warning(f"Provider '{provider_key}' failed structured completion (category={fail_cat}). Failing over.")

            except Exception as exc:
                err_str = sanitize_provider_message(str(exc))
                last_failure_category = "unexpected_exception"
                last_error_message = err_str
                breaker.record_failure(err_str, is_permanent=False, db=db)
                logger.warning(f"Provider '{provider_key}' exception in structured JSON: {err_str}")

        return NormalizedAIResponse(
            status="fallback",
            failure_category=last_failure_category or "all_providers_exhausted",
            error_message=sanitize_provider_message(last_error_message) or "All configured AI providers failed structured JSON generation.",
            provider="none",
            model="none",
            fallback_used=True,
        )

    def get_status(self, db: Optional[Session] = None) -> Dict[str, Any]:
        """Returns health, circuit state, and quota metrics across all providers."""
        providers_status = {}
        for key, provider in self.providers.items():
            breaker = self.circuit_breakers[key]
            cb_status = breaker.get_status(db)
            providers_status[key] = {
                "provider": key,
                "model": provider.model_name,
                "enabled": bool(provider.enabled),
                "has_api_key": bool(provider.api_key and provider.api_key.strip()),
                "available": provider.is_available(),
                "circuit_state": cb_status["circuit_state"],
                "consecutive_failures": cb_status["consecutive_failures"],
                "daily_requests": cb_status["daily_requests"],
                "daily_budget": cb_status["daily_budget"],
                "budget_exhausted": cb_status["budget_exhausted"],
                "last_failure_reason": cb_status["last_failure_reason"],
                "last_attempt_timestamp": cb_status["last_attempt_timestamp"]
            }

        return {
            "ai_globally_enabled": self.is_globally_enabled(),
            "provider_order": self.get_provider_order(),
            "providers": providers_status,
            "timestamp": time.time()
        }


# Singleton router instance
_provider_router_instance: Optional[ProviderRouter] = None


def get_provider_router() -> ProviderRouter:
    """Dependency provider / singleton accessor for ProviderRouter."""
    global _provider_router_instance
    if _provider_router_instance is None:
        _provider_router_instance = ProviderRouter()
    return _provider_router_instance
