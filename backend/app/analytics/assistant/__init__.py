"""
Ask Sightloom - Dataset-Aware Conversational Analytics Engine.
Deterministic analytical execution grounded strictly in Python/Pandas.
"""

from app.analytics.assistant.assistant_utils import (
    extract_compact_dataset_schema,
    resolve_column_name,
    disarm_prompt_injections,
    infer_semantic_type,
)
from app.analytics.assistant.query_planner import (
    plan_user_query,
    generate_heuristic_plan,
)
from app.analytics.assistant.query_validator import (
    validate_query_plan,
)
from app.analytics.assistant.query_executor import (
    execute_query_plan,
    apply_safe_filters,
)
from app.analytics.assistant.result_formatter import (
    explain_execution_result,
    generate_deterministic_explanation,
    build_evidence_payload,
)

__all__ = [
    "extract_compact_dataset_schema",
    "resolve_column_name",
    "disarm_prompt_injections",
    "infer_semantic_type",
    "plan_user_query",
    "generate_heuristic_plan",
    "validate_query_plan",
    "execute_query_plan",
    "apply_safe_filters",
    "explain_execution_result",
    "generate_deterministic_explanation",
    "build_evidence_payload",
]
