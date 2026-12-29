#!/usr/bin/env python3
"""
SIGHTLOOM — Multi-Provider AI Smoke Test Script
Executes live connectivity and response generation across configured AI providers:
- Groq Primary (openai/gpt-oss-120b)
- Groq Fallback (openai/gpt-oss-20b)
- OpenRouter Free Tier (openrouter/free)
- Google Gemini (gemini-3.5-flash-lite)

Usage:
    cd backend
    python scripts/smoke_test_providers.py
"""

import os
import sys
import time

# Ensure backend root is on sys.path
BASE_DIR = os.path.abspath(os.path.join(os.path.dirname(__file__), ".."))
if BASE_DIR not in sys.path:
    sys.path.insert(0, BASE_DIR)

from app.core.config import settings
from app.services.ai.gemini_provider import GeminiProvider
from app.services.ai.groq_provider import GroqProvider
from app.services.ai.openrouter_provider import OpenRouterProvider
from app.services.ai.provider_router import get_provider_router

SAMPLE_EVIDENCE = {
    "dataset_name": "SmokeTestSales",
    "verified_statistical_findings": [
        {
            "insight_id": "corr-ad_spend-revenue",
            "type": "bivariate_correlation",
            "feature_a": "ad_spend",
            "feature_b": "revenue",
            "metric_value": 0.88,
            "interpretation": "Strong linear co-movement between ad spend and revenue."
        },
        {
            "insight_id": "outlier-revenue-q4",
            "type": "distribution_anomaly",
            "feature": "revenue",
            "metric_value": 3.4,
            "interpretation": "Single observation exceeds 3 standard deviations from median."
        }
    ]
}
VALID_IDS = {"corr-ad_spend-revenue", "outlier-revenue-q4"}


def mask_key(key: str | None) -> str:
    if not key or len(key) < 8:
        return "[NOT SET]"
    return f"{key[:4]}...{key[-4:]}"


def test_individual_providers():
    print("=" * 70)
    print("SIGHTLOOM MULTI-PROVIDER AI SMOKE TEST")
    print("=" * 70)
    print(f"Global AI Enabled: {settings.AI_GLOBAL_ENABLED}")
    print(f"Configured Order : {settings.AI_PROVIDER_ORDER}")
    print("-" * 70)

    providers = [
        ("Groq Primary", GroqProvider("groq_primary", settings.GROQ_PRIMARY_MODEL)),
        ("Groq Fallback", GroqProvider("groq_fallback", settings.GROQ_FALLBACK_MODEL)),
        ("OpenRouter Free", OpenRouterProvider("openrouter", settings.OPENROUTER_MODEL)),
        ("Google Gemini", GeminiProvider("gemini", settings.GEMINI_MODEL)),
    ]

    for label, prov in providers:
        print(f"\n[TESTING] {label} (model: {prov.model_name})")
        print(f"  Key Configured: {mask_key(prov.api_key)}")
        print(f"  Available     : {prov.is_available()}")

        if not prov.is_available():
            print("  -> SKIPPED (provider disabled or missing API key)")
            continue

        start_time = time.perf_counter()
        res = prov.generate(compact_evidence=SAMPLE_EVIDENCE, valid_insight_ids=VALID_IDS)
        latency = round((time.perf_counter() - start_time) * 1000.0, 2)

        print(f"  Status        : {res.status}")
        print(f"  Latency       : {latency} ms")
        if res.status == "success" and res.payload:
            print(f"  Executive HL  : {res.payload.executive_summary.headline[:65]}...")
            print(f"  Explanations  : {len(res.payload.insight_explanations)}")
            print(f"  Recs Grounded : {len(res.payload.actionable_recommendations)}")
            print(f"  Token Usage   : {res.usage}")
        else:
            print(f"  Failure Cat   : {res.failure_category}")
            print(f"  Error Msg     : {res.error_message}")


def test_router_failover():
    print("\n" + "=" * 70)
    print("TESTING PROVIDER ROUTER AUTOMATIC ORCHESTRATION")
    print("=" * 70)

    router = get_provider_router()
    start_time = time.perf_counter()
    response = router.generate_ai_intelligence(SAMPLE_EVIDENCE, VALID_IDS)
    latency = round((time.perf_counter() - start_time) * 1000.0, 2)

    print(f"Router Result   : {response.status}")
    print(f"Provider Used   : {response.provider}")
    print(f"Model Used      : {response.model}")
    print(f"Fallback Used   : {response.fallback_used}")
    print(f"Total Latency   : {latency} ms")

    if response.payload:
        print(f"Executive HL    : {response.payload.executive_summary.headline[:65]}...")

    print("\nProvider Router Health Status:")
    status = router.get_status()
    for p_name, p_stat in status["providers"].items():
        print(f"  - {p_name:14}: circuit={p_stat['circuit_state']:10} daily_req={p_stat['daily_requests']}/{p_stat['daily_budget']}")

    print("=" * 70)
    print("SMOKE TEST COMPLETE")
    print("=" * 70)


if __name__ == "__main__":
    test_individual_providers()
    test_router_failover()

