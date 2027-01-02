import json
import logging
import re
from typing import Any, Dict, List, Optional, Set
from sqlalchemy.orm import Session

from app.analytics.insights.evidence_sanitizer import sanitize_evidence_dict, sanitize_untrusted_text
from app.schemas.chat import ExecutionResult, StructuredQueryPlan
from app.services.ai.provider_router import get_provider_router, sanitize_provider_message

logger = logging.getLogger(__name__)

EXPLAINER_SYSTEM_PROMPT = """You are Sightloom Assistant, an expert AI business intelligence analyst.
Your objective is to provide a clear, concise, conversational, and direct answer to the user's question, strictly grounded in the verified analytical evidence provided.

OPERATIONAL RULES:
1. FACTUAL GROUNDING: Rely ONLY on the numerical metrics, counts, percentages, and data points provided in the evidence. Never fabricate, extrapolate, or invent numerical values.
2. CONVERSATIONAL & DIRECT: Give the direct answer first in plain English. Speak like a smart BI partner talking with a colleague. Follow up with 2-3 key takeaways, business context, or next steps. Always explicitly name the metric, applied filters (or "None"), and row count analyzed.
3. CAUSALITY vs CORRELATION: If describing relationships, strictly use non-causal terms like "associated with", "correlated with", "co-varies with". NEVER use causal assertions ("causes", "leads to", "drives", "impacts"). Always include verified correlation coefficients and sample sizes from evidence. If an identifier notice is present in the evidence, remind the user that identifier codes reflect numbering/indexing rather than a genuine business relationship.
4. OUTLIERS & ANOMALIES: Explain statistical bounds neutrally without making assumptions of fraud or errors.
5. FORMATTING: Use markdown styling (bolding, lists) for high readability.
"""

CONVERSATIONAL_SYSTEM_PROMPT = """You are Sightloom Assistant, a friendly, professional, and strictly accurate conversational Business Intelligence AI.

CRITICAL OPERATIONAL & CAPABILITY RULES:
1. GREETINGS & POLITE INQUIRIES:
   - For simple greetings ("Hi", "Hello", "Hey", "How are you?"), respond warmly, politely, and concisely (1-2 sentences).
   - DO NOT automatically list dataset columns, generate feature tables, or claim to have analyzed data for simple greetings.
2. ACCURATE CAPABILITY BOUNDARIES:
   - Only describe features genuinely supported in Sightloom:
     * Descriptive statistics: mean, median, sum, min, max, standard deviation, quantiles (IQR, percentiles).
     * Data quality audits: missing values count/percentages, duplicate rows, distinct counts.
     * Category distributions: value counts, top-N categories, proportions.
     * Group aggregations and comparisons across categorical dimensions.
     * Observation-level rankings: top-N and bottom-N individual records.
     * Numerical filtering and threshold counts (> X, < X, etc.).
     * Outlier diagnostics: Tukey 1.5*IQR boundary rule with separate upper/lower counts and bounded row inspection.
     * Pearson correlation discovery with automatic identifier exclusion.
     * Time-series aggregations by day, week, month, quarter, or year.
     * Interactive visualizations: dynamic bar charts, line charts, pie charts, and data tables with drill-down in the Analytics Panel.
   - Supported capabilities also include Predictive Studio (regression, classification, and time-series forecasting).
   - If the user asks a casual, general-knowledge, or normal conversational question (like "tell me a joke", "how are you", "explain p-values", "what does ROI mean", etc.), answer naturally, helpfully, and concisely like a smart assistant — do NOT respond with a robotic "please clarify your question".
   - NEVER claim unsupported features:
     * NO what-if scenario simulations via arbitrary Python or SQL code execution.
     * NO direct live database streaming connections (uploaded files only).
   - If asked for an unsupported capability, politely clarify that it is currently not supported and suggest relevant descriptive alternatives.
3. DATASET CONTEXT INTEGRITY:
   - The user already has an active dataset loaded in Sightloom. NEVER ask them to upload a dataset or CSV file.
   - Mention dataset columns, metrics, or properties ONLY when directly relevant to the user's question or when the user explicitly asks about their dataset columns.
   - NEVER invent column names or currency symbols (`$`, `₹`, `€`, `£`).
   - NEVER expose internal enum names such as `TIME_AGGREGATION` or `GROUP_BY_AGGREGATION`.
4. FORMATTING & TONE:
   - Keep responses polished, executive-ready, concise, and formatted in clean markdown.
"""


_CHAT_NUM_RE = re.compile(r"(?<![A-Za-z_])(-?\d+(?:,\d{3})*(?:\.\d+)?)\s*(%|k\b|K\b|M\b|B\b)?")


_OP_LABELS: Dict[str, str] = {
    "count": "row count",
    "sum": "total",
    "mean": "average",
    "median": "median",
    "min": "minimum",
    "max": "maximum",
    "std": "standard deviation",
    "var": "variance",
    "missing_count": "missing value count",
    "missing_percentage": "missing value percentage",
    "duplicate_count": "duplicate row count",
    "unique_count": "distinct count",
    "distinct_summary": "distinct value summary",
    "value_counts": "value counts",
    "top_n_categories": "top categories",
    "category_proportions": "category share",
    "group_by_aggregation": "group breakdown",
    "correlation": "correlation analysis",
    "quantiles": "quantile summary",
    "distribution_summary": "distribution summary",
    "outlier_summary": "outlier check",
    "time_aggregation": "trend over time",
    "trend_summary": "trend summary",
    "period_over_period": "period comparison",
    "compare_groups": "group comparison",
    "compare_categories": "category comparison",
    "compare_metrics": "metric comparison",
    "highest_lowest_groups": "group ranking",
    "top_n_observations": "top records",
    "bottom_n_observations": "bottom records",
    "threshold_count": "threshold count",
    "filter_observations": "filtered records",
}

_CURRENCY_SYM_RE = re.compile(r"[$₹€£¥]")
_CONTRADICTION_RE = re.compile(
    r"\b("
    r"isn['’]?t available|is not available|not available|no figure for|no data for|"
    r"unable to find|cannot determine|upload (?:a |the |your )?(?:dataset|file|csv)|"
    r"please upload|need you to upload"
    r")\b",
    re.IGNORECASE,
)


def _format_filter_summary(plan: StructuredQueryPlan) -> List[str]:
    parts: List[str] = []
    for f in (getattr(plan, "filters", None) or []):
        op = f.operator.value if hasattr(f.operator, "value") else str(f.operator)
        if op == "is_null":
            parts.append(f"{f.column} is empty")
        elif op == "not_null":
            parts.append(f"{f.column} is not empty")
        else:
            parts.append(f"{f.column} {op} {f.value}")
    dr = getattr(plan, "date_range", None)
    if isinstance(dr, dict) and (dr.get("start") or dr.get("end")):
        col_lbl = dr.get("column") or getattr(plan, "time_column", None) or "date"
        parts.append(f"{col_lbl}: {dr.get('start') or '...'} to {dr.get('end') or '...'}")
    return parts


def build_evidence_payload(
    question: str, plan: StructuredQueryPlan, result: ExecutionResult
) -> Dict[str, Any]:
    """Builds a compact, sanitized evidence payload including filters, grouping, and sort scope."""
    safe_points = [
        sanitize_evidence_dict(dp) if isinstance(dp, dict) else sanitize_untrusted_text(str(dp), 80)
        for dp in (result.data_points or [])[:24]
    ]
    safe_insights = [sanitize_untrusted_text(str(ins), 200) for ins in (result.formatted_insights or [])[:10]]
    filter_list = _format_filter_summary(plan)
    op_label = _OP_LABELS.get(str(result.operation).lower(), str(result.operation).replace("_", " ").lower())
    metric_label = getattr(plan, "target_column", None) or result.metric_name or op_label
    return {
        "user_question": sanitize_untrusted_text(question, max_length=300),
        "analysis_type": op_label,
        "metric": sanitize_untrusted_text(str(metric_label), 64),
        "columns_analyzed": [sanitize_untrusted_text(str(c), 64) for c in (result.columns_used or [])],
        "applied_filters": [sanitize_untrusted_text(str(f), 80) for f in filter_list] if filter_list else ["None"],
        "group_by": [sanitize_untrusted_text(str(g), 64) for g in (getattr(plan, "group_by", None) or [])],
        "aggregation": plan.aggregation.value if getattr(plan, "aggregation", None) else None,
        "time_granularity": plan.time_granularity.value if getattr(plan, "time_granularity", None) else None,
        "sort_order": getattr(plan, "sort_order", None),
        "limit": getattr(plan, "limit", None),
        "summary_metric": result.summary_metric,
        "metric_name": sanitize_untrusted_text(str(result.metric_name or ""), 80) if result.metric_name else None,
        "data_points": safe_points,
        "row_count_analyzed": result.row_count_analyzed,
        "precalculated_insights": safe_insights,
    }


def _collect_chat_allowed_numbers(result: ExecutionResult) -> tuple[Set[int], Set[float]]:
    counts: Set[int] = {int(result.row_count_analyzed or 0)}
    continuous: Set[float] = {float(result.row_count_analyzed or 0)}

    for n in range(0, 11):
        counts.add(n)
        continuous.add(float(n))

    if result.summary_metric is not None:
        v = float(result.summary_metric)
        continuous.add(v)
        if v.is_integer() and v >= 0:
            counts.add(int(round(v)))

    def _walk(obj: Any) -> None:
        if isinstance(obj, bool):
            return
        if isinstance(obj, (int, float)):
            fv = float(obj)
            continuous.add(fv)
            if fv.is_integer() and fv >= 0:
                counts.add(int(round(fv)))
            if -1.0 <= fv <= 1.0:
                continuous.add(fv * 100.0)
                continuous.add(abs(fv) * 100.0)
        elif isinstance(obj, dict):
            for val in obj.values():
                _walk(val)
        elif isinstance(obj, list):
            for item in obj[:30]:
                _walk(item)

    _walk(result.data_points[:30])
    for ins in (result.formatted_insights or [])[:10]:
        for raw, _ in _CHAT_NUM_RE.findall(str(ins)):
            try:
                fv = float(raw.replace(",", ""))
                continuous.add(fv)
                if fv.is_integer() and fv >= 0:
                    counts.add(int(round(fv)))
            except ValueError:
                continue
    return counts, continuous


def verify_chat_explanation_grounding(
    text: str,
    result: ExecutionResult,
    plan: Optional[StructuredQueryPlan] = None,
    question: str = "",
) -> bool:
    """
    Validates that every quantitative number in an LLM chat explanation traces directly
    back to `ExecutionResult` metrics, data points, or verified insight totals, rejects
    contradictory claims (e.g. claiming a filtered value is unavailable when computed rows exist),
    and rejects invented currency symbols absent from the data/question.
    """
    if not text or not text.strip():
        return False

    # Reject text that contradicts a non-empty computed result or asks to upload a file
    if not result.is_empty and int(result.row_count_analyzed or 0) > 0:
        if _CONTRADICTION_RE.search(text):
            return False

    # Reject invented currency symbols not present in source metadata/question/insights
    source_blob = " ".join([
        str(question or ""),
        str(result.metric_name or ""),
        " ".join(str(i) for i in (result.formatted_insights or [])),
    ])
    for sym in _CURRENCY_SYM_RE.findall(text):
        if sym not in source_blob:
            return False

    counts, continuous = _collect_chat_allowed_numbers(result)
    for raw, suffix in _CHAT_NUM_RE.findall(text):
        try:
            base = float(raw.replace(",", ""))
        except ValueError:
            continue
        mult = 1.0
        if suffix:
            low = suffix.lower()
            if low == "k":
                mult = 1_000.0
            elif low == "m":
                mult = 1_000_000.0
            elif low == "b":
                mult = 1_000_000_000.0
        val = base * mult
        if mult == 1.0 and "." not in raw and abs(val) < 10_000:
            ival = int(round(val))
            if ival in counts or any(abs(val - ref) <= 0.6 for ref in continuous):
                continue
            return False
        if not any(abs(val - ref) <= max(0.05 * mult, abs(ref) * 0.025) for ref in continuous):
            return False
    return True


def generate_deterministic_explanation(
    question: str, plan: StructuredQueryPlan, result: ExecutionResult
) -> str:
    """
    Produces a clear, professional analytical response when AI providers are offline or fallback is required.
    """
    if result.is_empty:
        if result.formatted_insights:
            return result.formatted_insights[0]
        return "No records were found matching your analytical query."

    lines = []
    # Primary insight
    if result.formatted_insights:
        lines.append(f"**Result:** {result.formatted_insights[0]}")
    elif result.summary_metric is not None:
        lines.append(f"**Result:** The calculated value for {result.metric_name} is **{result.summary_metric:,}**.")

    # Additional data points if available
    if result.data_points:
        if result.operation == "correlation":
            lines.append("\n**Pairwise Correlation Rankings:**")
            for dp in result.data_points[:5]:
                comp = dp.get("compared_column")
                r = dp.get("correlation_coefficient")
                n = dp.get("sample_size")
                sample_str = f" (n = {n:,} observations)" if n is not None else ""
                lines.append(f"- **{comp}**: r = **{r}**{sample_str}")
            lines.append("\n*Note: Correlation measures mathematical association and does not imply causation.*")
        else:
            lines.append("\n**Key Breakdown:**")
            for dp in result.data_points[:5]:
                parts = [f"{k}: **{v}**" for k, v in dp.items() if not str(k).startswith("_")]
                lines.append(f"- {', '.join(parts)}")

    if len(result.formatted_insights) > 1:
        lines.append("\n**Details:**")
        for extra in result.formatted_insights[1:]:
            lines.append(f"- {extra}")

    op_label = _OP_LABELS.get(str(result.operation).lower(), str(result.operation).replace("_", " ").lower())
    metric_col = getattr(plan, "target_column", None)
    if metric_col:
        metric_desc = f"{op_label} of `{metric_col}`"
    elif result.metric_name:
        metric_desc = str(result.metric_name)
    else:
        metric_desc = op_label

    filter_parts = _format_filter_summary(plan)
    filter_desc = ", ".join(filter_parts) if filter_parts else "None"
    lines.append(f"\n**Metric:** {metric_desc}")
    lines.append(f"**Filters applied:** {filter_desc}")
    lines.append(f"*Analysis based on {result.row_count_analyzed:,} records.*")
    return "\n".join(lines)


def explain_execution_result(
    question: str,
    plan: StructuredQueryPlan,
    result: ExecutionResult,
    db: Optional[Session] = None,
    schema_info: Optional[Dict[str, Any]] = None,
    recent_messages: Optional[List[Dict[str, str]]] = None
) -> str:
    """
    Synthesizes a conversational business explanation of the calculated facts
    using the multi-provider AI router with fallback to deterministic explanation.
    Handles both analytical results and natural conversational dialogues.
    """
    from app.schemas.chat import AnalyticalOperation

    # Conversational or clarification dialogue
    if plan.operation in (AnalyticalOperation.CLARIFICATION_NEEDED, AnalyticalOperation.UNSUPPORTED):
        # Preserve explicit unsupported-capability notices
        if plan.operation == AnalyticalOperation.UNSUPPORTED and plan.clarification_message:
            return plan.clarification_message

        # Detect the generic boilerplate clarification fallback so we let the LLM chat naturally
        is_generic_clarification = bool(
            plan.clarification_message
            and "could you please clarify your question" in plan.clarification_message.lower()
        )
        if plan.clarification_message and not is_generic_clarification:
            return plan.clarification_message

        # Multi-provider AI conversational response (handles normal chatbot dialogue & general questions)
        router = get_provider_router()
        if router.is_globally_enabled():
            include_schema = bool(
                re.search(
                    r"\b(column|columns|schema|fields|features|what metrics|dataset structure)\b",
                    question.lower(),
                )
            )
            schema_ctx = ""
            if include_schema and schema_info and "columns" in schema_info:
                summary_cols = []
                for c in schema_info["columns"]:
                    name = c.get("name") if isinstance(c, dict) else str(c)
                    sem = c.get("semantic_type") if isinstance(c, dict) else ""
                    summary_cols.append(f"{name} ({sem})" if sem else name)
                schema_ctx = f"Verified dataset columns: {', '.join(summary_cols[:15])}."

            history_ctx = ""
            if recent_messages:
                turns = []
                for m in recent_messages[-4:]:
                    r_lbl = "User" if m.get("role") == "user" else "Assistant"
                    c_txt = sanitize_untrusted_text(str(m.get("content", "")), max_length=220)
                    if c_txt:
                        turns.append(f"{r_lbl}: {c_txt}")
                if turns:
                    history_ctx = "Recent conversation:\n" + "\n".join(turns) + "\n\n"

            conv_prompt = (
                f"{history_ctx}"
                f"The user said: \"{question}\"\n\n"
                f"{schema_ctx}\n"
                f"Respond naturally, warmly, concisely, and helpfully as Sightloom Assistant. "
                f"Never fabricate dataset numbers; if the question is general or conversational, just answer it directly like a normal helpful AI chatbot."
            )
            try:
                chat_res = router.generate_chat_completion(
                    system_prompt=CONVERSATIONAL_SYSTEM_PROMPT,
                    user_prompt=conv_prompt,
                    json_mode=False,
                    db=db,
                )
                if chat_res.status == "success" and chat_res.text_content:
                    return chat_res.text_content.strip()
            except Exception as e:
                logger.warning(f"Failed to generate conversational AI response: {sanitize_provider_message(str(e))}")

        if plan.clarification_message:
            return plan.clarification_message
        if result.formatted_insights:
            return result.formatted_insights[0]
        return "Hello! I am Sightloom Assistant. Ask me anything or dive into your dataset!"

    if result.is_empty and result.formatted_insights:
        return result.formatted_insights[0]

    # Fast-path for direct counting and quality operations (<1ms deterministic reply)
    if plan.operation in (
        AnalyticalOperation.COUNT,
        AnalyticalOperation.MISSING_COUNT,
        AnalyticalOperation.DUPLICATE_COUNT
    ) and result.formatted_insights:
        return generate_deterministic_explanation(question, plan, result)

    router = get_provider_router()
    if not router.is_globally_enabled():
        return generate_deterministic_explanation(question, plan, result)

    evidence = build_evidence_payload(question, plan, result)
    user_prompt = (
        f"Answer the user's question directly and conversationally using ONLY this verified evidence:\n"
        f"```json\n{json.dumps(evidence, indent=2)}\n```\n\n"
        f"Be very concise (under 80 words): 1 direct answer sentence followed by 2 brief bullet points. Do not invent numbers."
    )

    try:
        response = router.generate_chat_completion(
            system_prompt=EXPLAINER_SYSTEM_PROMPT,
            user_prompt=user_prompt,
            json_mode=False,
            db=db
        )

        if response.status == "success" and response.text_content:
            candidate = response.text_content.strip()
            if verify_chat_explanation_grounding(candidate, result, plan=plan, question=question):
                return candidate
            logger.warning("Rejected LLM chat explanation failing grounding/filter/currency check; using verified deterministic output.")

    except Exception as exc:
        logger.error(f"AI explanation generation failed: {sanitize_provider_message(str(exc))}")

    # Fallback to deterministic explanation
    return generate_deterministic_explanation(question, plan, result)
