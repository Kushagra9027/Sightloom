import json
import logging
import re
from typing import Any, Dict, List, Optional, Set, Tuple

from pydantic import ValidationError

from app.schemas.ai_insights import (
    AIInsightsStructuredPayload,
    InsightExplanation,
    AnomalyExplanation,
    ActionableRecommendation,
)

logger = logging.getLogger(__name__)


def extract_json_str(raw_text: str) -> str:
    """
    Extracts raw JSON string by stripping markdown fences or isolating outermost curly brackets.
    """
    cleaned = raw_text.strip()

    # Pattern for markdown json block
    match = re.search(r"```(?:json)?\s*([\s\S]*?)\s*```", cleaned, re.IGNORECASE)
    if match:
        return match.group(1).strip()

    # If no markdown block, locate outer brackets
    first_brace = cleaned.find("{")
    last_brace = cleaned.rfind("}")
    if first_brace != -1 and last_brace != -1 and last_brace > first_brace:
        return cleaned[first_brace:last_brace + 1].strip()

    return cleaned


def normalize_raw_dict(data: Dict[str, Any], valid_ids: Set[str]) -> Dict[str, Any]:
    """
    Normalizes dictionary keys and provides resilient defaults for varying LLM output quirks
    before Pydantic schema validation.
    """
    # 1. Executive Summary
    exec_summary = data.get("executive_summary") or {}
    if not isinstance(exec_summary, dict):
        exec_summary = {}

    norm_exec = {
        "overall_condition": str(
            exec_summary.get("overall_condition")
            or "Dataset processed with deterministic statistical evaluation."
        ),
        "headline": str(
            exec_summary.get("headline")
            or exec_summary.get("title")
            or "Statistical observations extracted from analyzed dataset."
        ),
        "key_findings": [
            str(x) for x in (exec_summary.get("key_findings") or ["Empirical patterns identified."])
        ] if isinstance(exec_summary.get("key_findings"), list) else [str(exec_summary.get("key_findings", ""))],
        "data_quality_assessment": str(
            exec_summary.get("data_quality_assessment")
            or exec_summary.get("data_quality")
            or "Dataset evaluated for completeness, distribution variance, and type consistency."
        ),
        "operational_risks": [
            str(x) for x in (exec_summary.get("operational_risks") or [])
        ] if isinstance(exec_summary.get("operational_risks"), list) else [],
        "methodological_limitations": [
            str(x) for x in (exec_summary.get("methodological_limitations") or ["Observational cross-sectional findings."])
        ] if isinstance(exec_summary.get("methodological_limitations"), list) else [],
        "suggested_next_steps": [
            str(x) for x in (exec_summary.get("suggested_next_steps") or ["Validate findings with domain stakeholders."])
        ] if isinstance(exec_summary.get("suggested_next_steps"), list) else []
    }

    # 2. Insight Explanations
    raw_explanations = data.get("insight_explanations") or []
    norm_explanations = []
    if isinstance(raw_explanations, list):
        for item in raw_explanations:
            if not isinstance(item, dict):
                continue
            ins_id = str(item.get("insight_id") or item.get("id") or "")
            norm_explanations.append({
                "insight_id": ins_id,
                "business_interpretation": str(
                    item.get("business_interpretation") or item.get("interpretation") or item.get("explanation") or "Statistical pattern detected."
                ),
                "why_it_matters": str(
                    item.get("why_it_matters") or item.get("importance") or item.get("significance") or "Reflects measurable empirical variance."
                ),
                "investigation_guidance": str(
                    item.get("investigation_guidance") or item.get("guidance") or item.get("next_steps") or "Review data generation context."
                ),
                "limitations": [
                    str(x) for x in item.get("limitations", [])
                ] if isinstance(item.get("limitations"), list) else []
            })

    # 3. Anomaly Explanations
    raw_anomalies = data.get("anomaly_explanations") or []
    norm_anomalies = []
    if isinstance(raw_anomalies, list):
        for item in raw_anomalies:
            if not isinstance(item, dict):
                continue
            ins_id = str(item.get("insight_id") or item.get("id") or "")
            norm_anomalies.append({
                "insight_id": ins_id,
                "nature_of_divergence": str(
                    item.get("nature_of_divergence") or item.get("divergence_type") or "Statistical Outlier"
                ),
                "explanation": str(
                    item.get("explanation") or item.get("description") or "Observation diverges significantly from expected distribution."
                ),
                "investigation_steps": [
                    str(x) for x in item.get("investigation_steps", [])
                ] if isinstance(item.get("investigation_steps"), list) else []
            })

    # 4. Actionable Recommendations
    raw_recs = data.get("actionable_recommendations") or []
    norm_recs = []
    if isinstance(raw_recs, list):
        for item in raw_recs:
            if not isinstance(item, dict):
                continue
            # Extract supporting IDs
            supp_ids = item.get("supporting_insight_ids")
            if not supp_ids:
                if "insight_id" in item:
                    supp_ids = [item["insight_id"]]
                elif "insight_ids" in item:
                    supp_ids = item["insight_ids"] if isinstance(item["insight_ids"], list) else [item["insight_ids"]]
                elif valid_ids:
                    supp_ids = [sorted(list(valid_ids))[0]]
                else:
                    supp_ids = []
            if not isinstance(supp_ids, list):
                supp_ids = [str(supp_ids)]
            supp_ids = [str(s) for s in supp_ids]

            priority_val = str(item.get("priority", "medium")).lower()
            if priority_val not in ("high", "medium", "low"):
                priority_val = "medium"

            conf_val = str(item.get("confidence", "high")).lower()
            if conf_val not in ("high", "medium", "low"):
                conf_val = "high"

            norm_recs.append({
                "title": str(
                    item.get("title") or item.get("name") or item.get("recommendation") or "Review Statistical Observations"
                ),
                "supporting_insight_ids": supp_ids,
                "suggested_action": str(
                    item.get("suggested_action") or item.get("action") or item.get("recommendation") or item.get("explanation") or "Validate distribution properties with subject matter experts."
                ),
                "expected_benefit": str(
                    item.get("expected_benefit") or item.get("benefit") or item.get("impact") or "Enhances dataset validity and operational clarity."
                ),
                "priority": priority_val,
                "confidence": conf_val,
                "limitations": [
                    str(x) for x in item.get("limitations", [])
                ] if isinstance(item.get("limitations"), list) else []
            })

    return {
        "executive_summary": norm_exec,
        "insight_explanations": norm_explanations,
        "anomaly_explanations": norm_anomalies,
        "actionable_recommendations": norm_recs
    }


def filter_hallucinated_ids(
    payload: AIInsightsStructuredPayload,
    valid_ids: Set[str]
) -> AIInsightsStructuredPayload:
    """
    Validates every referenced insight_id against the set of verified D1 insight IDs.
    Strips or grounds any hallucinated references before exposing to consumers.
    """
    # 1. Filter InsightExplanations
    valid_explanations: List[InsightExplanation] = [
        exp for exp in payload.insight_explanations
        if exp.insight_id in valid_ids
    ]

    # 2. Filter AnomalyExplanations
    valid_anomalies: List[AnomalyExplanation] = [
        anom for anom in payload.anomaly_explanations
        if anom.insight_id in valid_ids
    ]

    # 3. Clean ActionableRecommendations: ground exclusively in valid IDs
    valid_recommendations: List[ActionableRecommendation] = []
    sorted_valid_ids = sorted(list(valid_ids))

    for rec in payload.actionable_recommendations:
        clean_supporting = [sid for sid in rec.supporting_insight_ids if sid in valid_ids]
        if clean_supporting:
            rec.supporting_insight_ids = clean_supporting
            valid_recommendations.append(rec)
        elif sorted_valid_ids:
            # If all supporting IDs were hallucinated or missing, anchor in the primary valid ID
            rec.supporting_insight_ids = [sorted_valid_ids[0]]
            valid_recommendations.append(rec)

    return AIInsightsStructuredPayload(
        executive_summary=payload.executive_summary,
        insight_explanations=valid_explanations,
        anomaly_explanations=valid_anomalies,
        actionable_recommendations=valid_recommendations
    )


def validate_and_sanitize_payload(
    raw_text: str,
    valid_insight_ids: Set[str]
) -> Tuple[Optional[AIInsightsStructuredPayload], Optional[str]]:
    """
    Parses and sanitizes LLM output text against AIInsightsStructuredPayload.
    
    Returns:
        (sanitized_payload, failure_reason)
    """
    if not raw_text or not raw_text.strip():
        return None, "empty_response_text"

    json_str = extract_json_str(raw_text)

    try:
        data = json.loads(json_str)
    except json.JSONDecodeError as jde:
        logger.warning(f"Failed to decode JSON from AI response: {jde}. Raw text preview: {raw_text[:200]}")
        return None, f"json_decode_error: {jde}"

    if not isinstance(data, dict):
        return None, "invalid_json_type_expected_object"

    # Normalize structure before Pydantic schema validation
    normalized = normalize_raw_dict(data, valid_insight_ids)

    try:
        parsed_payload = AIInsightsStructuredPayload.model_validate(normalized)
    except ValidationError as ve:
        logger.warning(f"Payload failed Pydantic schema validation: {ve}")
        return None, f"schema_validation_error: {ve}"

    # Enforce insight ID grounding
    sanitized = filter_hallucinated_ids(parsed_payload, valid_insight_ids)
    return sanitized, None
