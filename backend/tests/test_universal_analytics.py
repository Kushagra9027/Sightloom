import math
import uuid
import numpy as np
import pandas as pd
import pytest

from app.analytics.assistant.assistant_utils import (
    extract_compact_dataset_schema,
    generate_suggested_questions,
    infer_semantic_type,
    is_eligible_analytical_metric,
)
from app.analytics.assistant.query_executor import execute_query_plan
from app.analytics.assistant.query_planner import generate_heuristic_plan
from app.analytics.assistant.query_validator import validate_query_plan
from app.analytics.assistant.result_formatter import generate_deterministic_explanation
from app.analytics.profiling import classify_column_semantics, profile_dataset
from app.schemas.chat import AnalyticalOperation, StructuredQueryPlan


# =============================================================================
# 1. UNIVERSAL SEMANTIC PROFILING ACROSS DIVERSE DATASET DOMAINS
# =============================================================================

def test_universal_semantic_profiling_all_types():
    """
    Verifies that the profiling engine correctly classifies all 10 canonical semantic types
    across synthetic, domain-agnostic column patterns.
    """
    n = 60
    df = pd.DataFrame({
        # 1. Numeric continuous
        "measurement_reading": [20.5 + 0.3 * (i % 17) for i in range(n)],
        # 2. Categorical discrete
        "operating_tier": [["Tier-A", "Tier-B", "Tier-C"][i % 3] for i in range(n)],
        # 3. Binary indicator
        "active_flag": [[0, 1][i % 2] for i in range(n)],
        # 4. Boolean
        "validation_passed": [[True, False][i % 2] for i in range(n)],
        # 5. Datetime
        "event_timestamp": [f"2025-01-{(i % 28) + 1:02d}T12:00:00Z" for i in range(n)],
        # 6. Temporal year
        "vintage_year": [1990 + (i % 30) for i in range(n)],
        # 7. Identifier UUID
        "session_uuid": [str(uuid.uuid4()) for _ in range(n)],
        # 8. Text free-form
        "audit_notes": [f"Audit commentary notes detailing analytical observations for cycle {i} under standard operational conditions." for i in range(n)],
        # 9. Empty
        "unused_slot": [None for _ in range(n)],
        # 10. Mixed
        "mixed_payload": [["100", "invalid", "200", "unknown"][i % 4] for i in range(n)],
    })

    assert classify_column_semantics(df["measurement_reading"])["semantic_type"] == "numeric"
    assert classify_column_semantics(df["operating_tier"])["semantic_type"] == "categorical"
    assert classify_column_semantics(df["active_flag"])["semantic_type"] == "binary"
    assert classify_column_semantics(df["validation_passed"])["semantic_type"] == "boolean"
    assert classify_column_semantics(df["event_timestamp"])["semantic_type"] == "datetime"
    assert classify_column_semantics(df["vintage_year"])["semantic_type"] == "temporal"
    assert classify_column_semantics(df["session_uuid"])["semantic_type"] == "identifier"
    assert classify_column_semantics(df["audit_notes"])["semantic_type"] == "text"
    assert classify_column_semantics(df["unused_slot"])["semantic_type"] == "empty"
    assert classify_column_semantics(df["mixed_payload"])["semantic_type"] == "mixed"


def test_numeric_measure_guard_prevents_false_identifier_classification():
    """
    Ensures continuous scientific/financial measurements with high uniqueness are NEVER
    falsely classified as identifiers.
    """
    n = 50
    # Scientific float readings where every single row is distinct
    scientific_floats = pd.Series(
        [10.1234 + i * 0.0567 for i in range(n)],
        name="sensor_voltage"
    )
    # Financial measurement with measure keyword in name
    financial_amounts = pd.Series(
        [5000 + i * 153 for i in range(n)],
        name="transaction_amount"
    )

    sem_sci = classify_column_semantics(scientific_floats)
    assert sem_sci["semantic_type"] == "numeric"

    sem_fin = classify_column_semantics(financial_amounts)
    assert sem_fin["semantic_type"] == "numeric"


def test_universal_identifier_detection_monotonic_and_tokens():
    """
    Detects surrogate keys, monotonic integer sequences, leading-zero codes,
    and cryptographic hashes without domain hardcoding.
    """
    n = 40
    # Sequential monotonic integer index (1..N) with generic name
    seq_index = pd.Series(list(range(1, n + 1)), name="entry_seq")
    assert classify_column_semantics(seq_index)["semantic_type"] == "identifier"

    # Leading-zero account codes
    leading_zero_codes = pd.Series([f"000{i:03d}" for i in range(n)], name="account_code")
    assert classify_column_semantics(leading_zero_codes)["semantic_type"] == "identifier"

    # MD5 hash string (32 hex characters)
    import hashlib
    hex_hashes = pd.Series([hashlib.md5(f"token_{i}".encode()).hexdigest() for i in range(n)], name="payload_hash")
    assert classify_column_semantics(hex_hashes)["semantic_type"] == "identifier"


# =============================================================================
# 2. UNIVERSAL IDENTIFIER EXCLUSION FROM CORRELATION DISCOVERY
# =============================================================================

def test_identifier_exclusion_from_default_correlation_discovery():
    """
    When a user asks for general/discovery correlation (e.g. 'What correlates with feature_x?'),
    identifier columns must be strictly excluded from comparison rankings.
    """
    n = 60
    np.random.seed(42)
    x = np.linspace(10, 100, n)
    y = 2.5 * x + np.random.normal(0, 5, n)  # Strongly correlated
    z = np.random.normal(50, 10, n)          # Uncorrelated

    df = pd.DataFrame({
        "patient_id": list(range(1001, 1001 + n)),           # Integer identifier
        "specimen_uuid": [str(uuid.uuid4()) for _ in range(n)], # String UUID identifier
        "feature_x": x,                                      # Primary metric
        "feature_y": y,                                      # Correlated metric
        "feature_z": z,                                      # Independent metric
    })

    schema = extract_compact_dataset_schema(df)
    assert "patient_id" in schema["identifier_columns"]
    assert "specimen_uuid" in schema["identifier_columns"]
    assert "feature_x" in schema["eligible_metrics"]
    assert "feature_y" in schema["eligible_metrics"]
    assert "feature_z" in schema["eligible_metrics"]

    # Plan a discovery query
    plan = generate_heuristic_plan("What attributes correlate most strongly with feature_x?", schema)
    assert plan.operation == AnalyticalOperation.CORRELATION
    assert plan.target_column == "feature_x"
    assert "patient_id" not in plan.comparison_columns
    assert "specimen_uuid" not in plan.comparison_columns
    assert "feature_y" in plan.comparison_columns

    # Validate plan against dataframe
    is_valid, err, resolved = validate_query_plan(plan, df)
    assert is_valid is True
    assert "patient_id" not in resolved.comparison_columns

    # Execute plan
    result = execute_query_plan(df, resolved)
    assert not result.is_empty
    data_points = result.data_points

    # Rankings should contain feature_y and feature_z ONLY
    comp_names = [dp["compared_column"] for dp in data_points]
    assert "feature_y" in comp_names
    assert "patient_id" not in comp_names
    assert "specimen_uuid" not in comp_names

    # Check sample size reporting
    top = data_points[0]
    assert top["compared_column"] == "feature_y"
    assert top["sample_size"] == n
    assert top["correlation_coefficient"] > 0.90


# =============================================================================
# 3. EXPLICIT USER-REQUESTED IDENTIFIER OVERRIDE WITH WARNING
# =============================================================================

def test_explicit_user_requested_identifier_correlation():
    """
    If the user explicitly asks to correlate an identifier column by name,
    the engine executes the exact requested calculation but attaches a clear analytical notice.
    """
    n = 50
    df = pd.DataFrame({
        "customer_id": list(range(1, n + 1)),
        "order_amount": [100.0 + 5.0 * i for i in range(n)],
        "rating": [4.0 for _ in range(n)]
    })

    schema = extract_compact_dataset_schema(df)
    plan = generate_heuristic_plan("What is the correlation between customer_id and order_amount?", schema)

    assert plan.operation == AnalyticalOperation.CORRELATION
    assert plan.target_column == "customer_id"
    assert plan.comparison_columns == ["order_amount"]

    result = execute_query_plan(df, plan)
    assert len(result.data_points) == 1
    assert result.data_points[0]["compared_column"] == "order_amount"
    assert result.data_points[0]["sample_size"] == n

    # Must contain identifier warning notice
    has_notice = any("[Notice]" in msg and "customer_id" in msg for msg in result.formatted_insights)
    assert has_notice is True


# =============================================================================
# 4. EXACT COLUMN REQUESTS PREVENT UNRELATED METRICS INCLUSION
# =============================================================================

def test_exact_two_column_correlation_prevents_unrelated_metric_injection():
    """
    When user asks for correlation between exactly two metrics, the result must contain
    EXACTLY those two metrics and NEVER inject other numerical columns into the response.
    """
    n = 40
    df = pd.DataFrame({
        "revenue": [1000 + i * 50 for i in range(n)],
        "marketing_spend": [200 + i * 10 for i in range(n)],
        "unrelated_metric_1": [i * 3 for i in range(n)],
        "unrelated_metric_2": [100 - i for i in range(n)],
        "unrelated_metric_3": [i % 7 for i in range(n)]
    })

    schema = extract_compact_dataset_schema(df)
    plan = generate_heuristic_plan("Calculate correlation between revenue and marketing_spend", schema)

    assert plan.target_column == "revenue"
    assert plan.comparison_columns == ["marketing_spend"]

    result = execute_query_plan(df, plan)
    assert len(result.data_points) == 1
    assert result.data_points[0]["target_column"] == "revenue"
    assert result.data_points[0]["compared_column"] == "marketing_spend"

    # Verified evidence consistency: columns_used matches exactly
    assert result.columns_used == ["revenue", "marketing_spend"]


# =============================================================================
# 5. HANDLING NULLS, CONSTANT COLUMNS, AND INSUFFICIENT DATA
# =============================================================================

def test_constant_columns_handling():
    """
    Constant columns have zero variance; Pearson correlation is mathematically undefined.
    The engine must safely report zero variance rather than crashing or emitting NaNs.
    """
    n = 30
    df = pd.DataFrame({
        "regular_metric": [10.0 + i for i in range(n)],
        "constant_metric": [42.0 for _ in range(n)]
    })

    plan = StructuredQueryPlan(
        operation=AnalyticalOperation.CORRELATION,
        target_column="regular_metric",
        comparison_columns=["constant_metric"]
    )

    result = execute_query_plan(df, plan)
    # Constant column should not be included as a valid correlation data point
    assert len(result.data_points) == 0
    # Must report zero variance warning
    assert any("zero variance" in msg.lower() or "constant" in msg.lower() for msg in result.formatted_insights)


def test_insufficient_overlapping_observations():
    """
    When fewer than 3 overlapping non-null pairs exist, Pearson correlation cannot be reliably evaluated.
    """
    df = pd.DataFrame({
        "col_a": [1.0, 2.0, np.nan, np.nan, np.nan],
        "col_b": [np.nan, 2.0, 3.0, 4.0, 5.0]  # Only 1 overlapping row: index 1
    })

    plan = StructuredQueryPlan(
        operation=AnalyticalOperation.CORRELATION,
        target_column="col_a",
        comparison_columns=["col_b"]
    )

    result = execute_query_plan(df, plan)
    assert len(result.data_points) == 0
    assert any("insufficient" in msg.lower() for msg in result.formatted_insights)


# =============================================================================
# 6. UNIVERSAL EVIDENCE CONSISTENCY & NON-CAUSAL LANGUAGE
# =============================================================================

def test_non_causal_phrasing_and_sample_size_reporting():
    """
    Correlation insights must report verified sample sizes and strictly avoid causal assertions.
    """
    n = 50
    df = pd.DataFrame({
        "speed": [20 + i for i in range(n)],
        "stopping_distance": [5 + i * 2 for i in range(n)]
    })

    plan = StructuredQueryPlan(
        operation=AnalyticalOperation.CORRELATION,
        target_column="speed",
        comparison_columns=["stopping_distance"]
    )

    result = execute_query_plan(df, plan)
    assert len(result.data_points) == 1
    dp = result.data_points[0]
    assert dp["sample_size"] == n

    # Check insights
    insights_text = " ".join(result.formatted_insights).lower()
    # Must not assert causation
    assert "cause" in insights_text or "causation" in insights_text
    assert "does not imply causation" in insights_text
    assert "drives" not in insights_text
    assert "leads to" not in insights_text

    # Check deterministic explanation formatter
    explanation = generate_deterministic_explanation("correlation between speed and stopping_distance", plan, result)
    assert f"n = {n:,}" in explanation
    assert "does not imply causation" in explanation.lower()


def test_suggested_questions_exclude_identifiers():
    """
    Verifies that auto-generated follow-up inquiries never suggest statistical analysis on identifiers.
    """
    df = pd.DataFrame({
        "account_id": [1000 + i for i in range(30)],
        "customer_uuid": [str(uuid.uuid4()) for _ in range(30)],
        "department": [["Engineering", "Sales", "Ops"][i % 3] for i in range(30)],
        "monthly_budget": [50000.0 + i * 1000 for i in range(30)],
        "headcount": [10 + i for i in range(30)]
    })

    schema = extract_compact_dataset_schema(df)
    suggestions = generate_suggested_questions(schema)

    assert len(suggestions) > 0
    for s in suggestions:
        assert "account_id" not in s
        assert "customer_uuid" not in s


# =============================================================================
# 7. MULTI-DOMAIN SYNTHETIC DATASET VERIFICATIONS
# =============================================================================

def test_financial_domain_schema_agnostic_correlation():
    """
    Financial dataset pattern:
    - invoice_no (identifier)
    - client_code (identifier)
    - revenue (numeric)
    - cost (numeric)
    - operating_margin (numeric)
    """
    n = 45
    df = pd.DataFrame({
        "invoice_no": [f"INV-{1000 + i}" for i in range(n)],
        "client_code": [10000 + i for i in range(n)],
        "revenue": [20000.0 + i * 500.0 for i in range(n)],
        "cost": [12000.0 + i * 300.0 for i in range(n)],
        "operating_margin": [0.40 - 0.001 * (i % 5) for i in range(n)]
    })

    schema = extract_compact_dataset_schema(df)
    assert "invoice_no" in schema["identifier_columns"]
    assert "client_code" in schema["identifier_columns"]
    assert "revenue" in schema["eligible_metrics"]
    assert "cost" in schema["eligible_metrics"]

    plan = generate_heuristic_plan("What correlates with revenue?", schema)
    result = execute_query_plan(df, plan)

    # Identifiers must not be present in rankings
    ranked = [dp["compared_column"] for dp in result.data_points]
    assert "cost" in ranked
    assert "invoice_no" not in ranked
    assert "client_code" not in ranked
    assert result.data_points[0]["sample_size"] == n


def test_scientific_domain_schema_agnostic_correlation():
    """
    Scientific spectroscopy/biomedical dataset pattern:
    - specimen_id (identifier)
    - trial_num (identifier sequence)
    - wavelength_nm (continuous numeric float)
    - absorbance (continuous numeric float)
    - concentration_ppm (continuous numeric float)
    """
    n = 50
    df = pd.DataFrame({
        "specimen_id": [f"SPEC-{i:04d}" for i in range(n)],
        "trial_num": list(range(1, n + 1)),
        "wavelength_nm": [400.0 + i * 5.0 for i in range(n)],
        "absorbance": [0.10 + i * 0.02 for i in range(n)],
        "concentration_ppm": [5.0 + i * 1.0 for i in range(n)]
    })

    schema = extract_compact_dataset_schema(df)
    assert "specimen_id" in schema["identifier_columns"]
    assert "trial_num" in schema["identifier_columns"]
    assert "absorbance" in schema["eligible_metrics"]

    plan = generate_heuristic_plan("Which factors correlate with absorbance?", schema)
    result = execute_query_plan(df, plan)

    ranked = [dp["compared_column"] for dp in result.data_points]
    assert "specimen_id" not in ranked
    assert "trial_num" not in ranked
    assert len(ranked) >= 2


def test_time_series_sensor_dataset_agnostic():
    """
    IoT telemetry dataset pattern:
    - device_uuid (identifier)
    - recorded_at (datetime)
    - temperature_k (numeric)
    - humidity_pct (numeric)
    - static_calibration_code (constant integer)
    """
    n = 40
    df = pd.DataFrame({
        "device_uuid": [str(uuid.uuid4()) for _ in range(n)],
        "recorded_at": [f"2025-02-01T{i:02d}:00:00Z" for i in range(n)],
        "temperature_k": [290.0 + (i % 15) * 0.8 for i in range(n)],
        "humidity_pct": [60.0 - (i % 15) * 0.5 for i in range(n)],
        "static_calibration_code": [999 for _ in range(n)]
    })

    schema = extract_compact_dataset_schema(df)
    assert "device_uuid" in schema["identifier_columns"]
    assert "static_calibration_code" not in schema["eligible_metrics"]

    plan = generate_heuristic_plan("What correlates with temperature_k?", schema)
    result = execute_query_plan(df, plan)

    ranked = [dp["compared_column"] for dp in result.data_points]
    assert "humidity_pct" in ranked
    assert "device_uuid" not in ranked
    assert "static_calibration_code" not in ranked


# =============================================================================
# 7. DYNAMIC CONTEXTUAL SUGGESTIONS & USED QUERY DISMISSAL
# =============================================================================

def test_suggestions_dismiss_used_queries_and_never_repeat():
    """
    Verifies that when a question is asked by the user, it is immediately dismissed
    from suggested questions and never repeats, while fresh rotational alternatives
    are surfaced.
    """
    df = pd.DataFrame({
        "revenue": [100.0, 200.0, 150.0, 300.0, 250.0],
        "profit": [20.0, 45.0, 30.0, 70.0, 55.0],
        "expenses": [80.0, 155.0, 120.0, 230.0, 195.0],
        "department": ["Sales", "Engineering", "Marketing", "Sales", "Support"],
        "quarter": ["2025-01-01", "2025-04-01", "2025-07-01", "2025-10-01", "2025-12-01"]
    })
    schema = extract_compact_dataset_schema(df)

    # Initial suggestions with no prior queries
    initial_sugg = generate_suggested_questions(schema)
    assert len(initial_sugg) > 0
    first_q = initial_sugg[0]

    # User asks the first question
    asked = [first_q]
    next_sugg = generate_suggested_questions(schema, asked_questions=asked)

    # The asked question MUST NOT appear in the new suggestions
    def norm(q):
        import re
        return re.sub(r"[^a-z0-9]", "", q.lower())

    asked_norms = {norm(q) for q in asked}
    for q in next_sugg:
        assert norm(q) not in asked_norms

    # User asks multiple questions
    asked.extend([next_sugg[0], "What is the correlation between revenue and profit?"])
    third_sugg = generate_suggested_questions(schema, asked_questions=asked)

    asked_norms = {norm(q) for q in asked}
    for q in third_sugg:
        assert norm(q) not in asked_norms
    # Still provides fresh alternative suggestions
    assert len(third_sugg) > 0


def test_suggestions_dynamic_contextual_followups_adapt_to_operation():
    """
    Verifies that suggestions dynamically tailor follow-up inquiries
    to the specific analytical operation and column just performed.
    """
    df = pd.DataFrame({
        "churn_rate": [0.05, 0.12, 0.08, 0.22, 0.04, 0.09],
        "customer_tenure": [12, 4, 24, 2, 36, 18],
        "monthly_spend": [85.0, 40.0, 110.0, 35.0, 150.0, 95.0],
        "customer_segment": ["Enterprise", "SMB", "Enterprise", "Consumer", "Enterprise", "SMB"]
    })
    schema = extract_compact_dataset_schema(df)

    # 1. After an average operation on churn_rate, follow-ups should suggest drilldowns or outliers on churn_rate
    plan_mean = generate_heuristic_plan("What is the average churn_rate?", schema)
    sugg_after_mean = generate_suggested_questions(schema, plan=plan_mean, asked_questions=["What is the average churn_rate?"])

    # Should suggest category drilldown or outliers in churn_rate
    has_relevant_followup = any("churn_rate" in q for q in sugg_after_mean)
    assert has_relevant_followup
    # Should not include the question that was already asked
    assert not any("What is the average churn_rate?" in q for q in sugg_after_mean)

    # 2. After a correlation operation, follow-ups should suggest distribution or secondary metrics
    plan_corr = generate_heuristic_plan("What is the correlation between churn_rate and monthly_spend?", schema)
    sugg_after_corr = generate_suggested_questions(
        schema,
        plan=plan_corr,
        asked_questions=["What is the correlation between churn_rate and monthly_spend?"]
    )
    assert len(sugg_after_corr) > 0
    assert not any("What is the correlation between churn_rate and monthly_spend?" in q for q in sugg_after_corr)


