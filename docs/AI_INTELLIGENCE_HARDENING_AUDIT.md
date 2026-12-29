# Sightloom — AI Intelligence Hardening & Reliability Audit

> **Phase Type:** Audit-First Production Hardening  
> **Scope:** Universal AI Analytics Intelligence Engine (`backend/app/analytics/intelligence/`, `api/intelligence.py`), Ask Sightloom Conversational Engine (`backend/app/analytics/assistant/`, `services/chat_service.py`, `api/chat.py`), Legacy D2 AI Insights (`api/datasets.py`, `services/ai_cache.py`), Multi-Provider AI Router (`services/ai/`), and Frontend AI Interfaces (`frontend/src/components/chat/`, `frontend/src/components/intelligence/`, `hooks/useDatasetIntelligence.js`).

---

## 1. Current Architecture Overview

Sightloom operates three cooperating AI-assisted analytics subsystems built on one core invariant: **LLMs plan and explain; deterministic Python computes.**

1. **Universal AI Analytics Intelligence Engine**:
   - Pipeline: `understanding.py` -> `budget.py` -> `planner.py` + `plan_validator.py` -> `executor.py` -> `overview_builder.py` -> `synthesizer.py` + `evidence_verifier.py` -> `orchestrator.py`.
   - API: `GET/POST /datasets/{id}/intelligence*`.
   - Frontend: `useDatasetIntelligence.js` + `components/intelligence/*` mounted in `ExplorationOverviewTab.jsx`.
2. **Ask Sightloom Conversational Analytics Engine**:
   - Pipeline: `api/chat.py` -> `chat_service.py` -> `intent_classifier.py` + `query_planner.py` -> `query_validator.py` -> `query_executor.py` -> `result_formatter.py`.
   - Persistence: `ChatSession`, `ChatMessage`, `AIUsageLog`.
   - Frontend: `AskDatavynWorkspace.jsx` + `ChatSidebar.jsx` + `ChatHeader.jsx` + `ChatMessagesPanel.jsx` + `AnalyticsPanel.jsx`.
3. **Dataset AI Insights (D1/D2 Pipeline)** & **Multi-Provider Router**:
   - `datasets.py` (`_get_dataset_ai_intelligence_core`) -> `evidence_sanitizer.py` -> `ProviderRouter` (`groq_primary`, `groq_fallback`, `openrouter`, `gemini`) with `CircuitBreaker` & `ProviderRuntimeState`.

---

## 2. Critical Bugs Discovered

| ID | Area | Bug / Failure Mode | Root Cause |
| :--- | :--- | :--- | :--- |
| **B1** | Ask Sightloom UI (`AskDatavynWorkspace.jsx`) | **Message Wipe & Race Condition on First Turn**: Starting a new chat by typing directly calls `setSelectedConversationId(activeConvId)` while `sendChatMessage` is in flight, triggering `useEffect([selectedConversationId])` to clear `messages` (`setMessages([])`) and overwrite with an empty `GET /conversations/{id}` fetch. | `useEffect` clears messages on *any* `selectedConversationId` transition without distinguishing user-triggered conversation selection vs. inline auto-creation, and lacks `AbortController`/request-seq guards in `loadConversations`. |
| **B2** | Ask Sightloom Backend (`chat_service.py`) | **Dataset Overrides Ignored & Stale Chat Cache**: `get_cached_dataset_and_schema` keys on `(dataset.id, dataset.stored_path, row_count)` without `workspace_id`, `overrides`, or invalidation hooks from `invalidate_dataset_cache()`, and calls `load_dataset_safe(file_path, dataset.file_type)` without `dataset_id`/`overrides`. | Chat DataFrame cache was separate from `analytics_cache.py` and omitted override/version keys. |
| **B3** | Legacy D2 AI Insights (`datasets.py`, `services/ai_cache.py`) | **Stale Cross-Replacement AI Cache**: `generate_dataset_cache_key` only hashed `(dataset_id, row_count, col_count, size_bytes, model, prompt_version)` — omitting `workspace_id`, schema, content hash, and overrides — and `invalidate_dataset_cache()` did not evict `_AI_INTELLIGENCE_CACHE`. | Missing workspace/content/override fields in key + disconnected cache eviction. |
| **B4** | Frontend Intelligence (`useDatasetIntelligence.js`, `AdaptiveIntelligenceSection.jsx`) | **Unhandled Promise Rejection on Regenerate & Stale Write**: `regenerate()` re-throws errors directly into button `onClick`, lacks stale `datasetId` abort/guard if dataset switches during regeneration, and error states have no Retry control. | Direct throw in `regenerate()` + missing active-dataset ref guard. |
| **B5** | Test Suite Isolation | **Cross-Test Dependency Contamination (previously fixed in Hardening Pass 1)**: `app.dependency_overrides.clear()` wiped shared `get_db` overrides across test modules. | Now guarded via `tests/conftest.py`, verify zero remaining singleton/cache leakage across runs. |

---

## 3. Data Integrity & Evidence Hallucination Risks

| ID | Risk | Location | Root Cause |
| :--- | :--- | :--- | :--- |
| **E1** | **Unverified Numbers in Ask Sightloom LLM Responses** | `result_formatter.py::explain_execution_result` | Returns `response.text_content.strip()` from `ProviderRouter.generate_chat_completion(...)` directly to the user/DB without verifying that numeric values stated in the LLM response exist in `ExecutionResult` (`summary_metric`, `data_points`, `row_count_analyzed`). |
| **E2** | **Ambiguous Query Guesswork (`confidence >= 0.8`)** | `query_planner.py::generate_heuristic_plan`, `intent_classifier.py` | Queries like `"Show me the highest value."`, `"Compare these."`, `"Analyze performance."`, `"Which one is best?"`, `"Find the trend."`, or `"Show anomalies."` either silently pick `eligible_metrics[0]` even when multiple unrelated measures exist (with inflated `0.85` confidence), misclassify `Compare these.` without checking prior context, or reject `"Analyze performance."` as non-analytical instead of offering smart disambiguation / schema-aware options. |
| **E3** | **Current Turn Echoed in `recent_messages`** | `chat_service.py` lines 250–266, 406–423 | User message is committed to `db` *before* reading `session.messages[-6:]`, duplicating the current question inside `recent_messages` passed to planner/explainer, and messages are not stripped of prompt injections. |
| **E4** | **Placeholder AIUsageLog Telemetry** | `chat_service.py` lines 325–338, 493–507 | Hardcodes `provider="multi_provider", model="router", input_tokens=50, output_tokens=100, total_tokens=150` even on fast-path deterministic responses. |

---

## 4. Security & Privacy Risks

| ID | Risk | Location | Root Cause |
| :--- | :--- | :--- | :--- |
| **P1** | **Sensitive Column Sample Leakage in Assistant Schema** | `assistant_utils.py::extract_compact_dataset_schema` | Sends up to 5 `sample_values` for any `categorical`/`boolean` column without checking `is_sensitive_column_name()` (`email`, `phone`, `ssn`, `address`, `password`, `token`, `patient_id`, `customer_id`). |
| **P2** | **Unsanitized Evidence Rows & Prompt Context in Chat** | `result_formatter.py::build_evidence_payload`, `query_planner.py::plan_user_query` | Passes raw `result.data_points[:15]`, raw `question`, and unsanitized `recent_messages` to LLMs; string values inside `data_points` or prior turns can contain PII or prompt-injection payloads. |
| **P3** | **Verbose Exception Logging** | `datasets.py`, `chat_service.py`, `result_formatter.py` | Exception messages in chat/legacy paths weren't universally routed through `sanitize_provider_message` / `disarm_prompt_injections`. |
| **P4** | **Tenant Ownership Verification Scope** | `chat.py`, `datasets.py`, `intelligence.py` | Endpoints enforce `get_current_user` + `get_verified_dataset` (`owner_id` / workspace check) and `ChatSession.user_id == user.id`. Must verify cross-dataset `session_id` isolation on `ask` & `conversations` and confirm zero cache crossover (`workspace_id` in all keys). |

---

## 5. Cache & Provider Reliability Risks

| ID | Finding | Notes |
| :--- | :--- | :--- |
| **C1** | Legacy `ai_cache.py` & Chat `_DATASET_CACHE` omitted `workspace_id`, `content_signature`, `overrides`, and invalidation hooks in `invalidate_dataset_cache`. | Must unify invalidation and strengthen `generate_dataset_cache_key`. |
| **C2** | `ProviderRouter` (`generate_structured_json`, `GroqProvider`) was hardened in Pass 1 (multi-provider JSON failover, `max_tokens=4096` for JSON mode, fast 400 failover, key/path redaction). Audit `CircuitBreaker` recovery (`HALF_OPEN -> CLOSED`/`OPEN`) and fallback error sanitization across all chat endpoints as well. | Verify timeout/rate-limit/outage/retry-exhaustion/circuit-breaker recovery tests explicitly. |

---

## 6. Performance Bottlenecks

1. Unnecessary sequential AI calls when Ask Sightloom planner falls back or when fast-path heuristics already classify ambiguous queries cleanly.
2. `_DATASET_CACHE` in `chat_service.py` limited to 10 entries globally without workspace partitioning and lacking content/mtime synchronization.
3. Duplicate conversation refreshes (`loadConversations()` on every message turn in `AskDatavynWorkspace.jsx`) causing redundant network roundtrips.

---

## 7. Existing Test Coverage Audit

- `backend/tests/test_universal_intelligence.py` (12 tests): covers understanding, validator, fallback, adaptive overview, sampling, grounding verifier, fingerprinting, privacy, failover, filters, replace/delete invalidation.
- `backend/tests/test_ask_datavyn.py` (23 tests): covers assistant utils, intent classification, heuristic planning, executor, deterministic formatting, and chat API CRUD/isolation.
- `backend/tests/test_multi_provider_ai.py`, `test_ai_intelligence.py`, `test_d4_validation_audit.py`, `test_conversational_accuracy.py`: cover provider circuit breakers, D1/D2 insights, conversational boundaries.
- **Gaps**:
  - No verification of Ask Sightloom numerical grounding on LLM `explain_execution_result` output.
  - Limited testing of ambiguous queries (`"Show me the highest value"`, `"Compare these"`, `"Analyze performance"`, `"Which one is best?"`, `"Find the trend"`, `"Show anomalies"`).
  - No test for sensitive-column sample suppression in `extract_compact_dataset_schema`.
  - No test for legacy `ai_cache.py` workspace/override/content invalidation or `chat_service.py` cache eviction on dataset replace/delete.
  - Frontend chat reliability tests (`AskDatavynWorkspace.jsx` race condition, retry button, new-chat message preservation, `useDatasetIntelligence.js` retry & dataset-switch guards) not covered in automated frontend scripts.

---

## 8. Prioritized Remediation Plan (Executing Next)

1. **Harden Assistant Evidence Grounding & Ambiguity Resolution** (`result_formatter.py`, `query_planner.py`, `intent_classifier.py`, `chat_service.py`):
   - Verify LLM explanations in `explain_execution_result` against `ExecutionResult` numeric values (reject/fallback cleanly on fabricated numbers).
   - Add context-aware ambiguity resolution for underspecified prompts (check multi-turn context, resolve safely when unambiguous, return helpful schema-aware clarification listing top candidate columns when multiple measures/dimensions compete).
   - Exclude current message echo and disarm injections across `recent_messages`.
2. **Harden Privacy & Cache Correctness** (`assistant_utils.py`, `result_formatter.py`, `ai_cache.py`, `analytics_cache.py`, `datasets.py`, `chat_service.py`):
   - Suppress sample values for sensitive/PII columns in `extract_compact_dataset_schema` and sanitize `data_points` in `build_evidence_payload`.
   - Strengthen `generate_dataset_cache_key` (backward-compatible optional `workspace_id`, `schema_sig`, `overrides_sig`, `content_sig`) and hook `clear_chat_dataset_cache` + `invalidate_ai_cache_for_dataset` into `invalidate_dataset_cache`.
   - Pass `dataset_id` + `overrides` into `load_dataset_safe` in `chat_service.py` and `datasets.py`.
3. **Harden Frontend AI Reliability** (`AskDatavynWorkspace.jsx`, `ChatMessagesPanel.jsx`, `useDatasetIntelligence.js`, `AdaptiveIntelligenceSection.jsx`):
   - Eliminate message wipe on inline conversation creation in `AskDatavynWorkspace.jsx`, add request sequence / active-dataset guards in `loadConversations` and `loadConversationDetails`, preserve failed prompt + Retry action in `ChatMessagesPanel.jsx`.
   - Fix unhandled rejection in `useDatasetIntelligence.js`, guard against stale dataset switches during `regenerate()`, and add Retry control in `AdaptiveIntelligenceSection.jsx`.
4. **Add Comprehensive Regression Tests & Verify Quality Gates**.
