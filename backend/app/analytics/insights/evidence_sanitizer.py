import re
from typing import Any, Dict, List, Set, Tuple
from app.schemas.insights import DatasetInsightsResponse, InsightItem


INJECTION_PATTERNS = [
    r"(?i)\bignore\s+(all\s+)?(previous|prior|above)\s+instructions\b",
    r"(?i)\bdisregard\s+(all\s+)?(previous|prior|above)\s+instructions\b",
    r"(?i)\b(system|assistant|user|developer|human)\s*:\s*",
    r"(?i)<\s*\|.*?\|\s*>",
    r"(?i)\bprompt\s+injection\b",
    r"(?i)\byou\s+are\s+now\b",
    r"(?i)\bdo\s+not\s+follow\b",
    r"(?i)\bact\s+as\b",
    r"(?i)\bjailbreak\b",
    r"(?i)\boverride\s+system\b"
]

PII_PATTERNS = [
    (r"\b[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}\b", "[REDACTED_EMAIL]"),
    (r"\b\d{3}-\d{2}-\d{4}\b", "[REDACTED_SSN]"),
    (r"\b(?:\d{4}[-\s]?){3}\d{4}\b", "[REDACTED_CARD]"),
    (r"\b(?:\+?1[-.\s]?)?\(?\d{3}\)?[-.\s]?\d{3}[-.\s]?\d{4}\b", "[REDACTED_PHONE]"),
]

_SENSITIVE_COL_RE = re.compile(
    r"(?i)(?:^|_)(?:e[-_]?mail|phone|mobile|tel|ssn|sin|passport|licen[cs]e|credit[-_]?card|"
    r"card[-_]?num|iban|routing|password|passwd|secret|token|api[-_]?key|auth|"
    r"address|street|postal|zip|dob|birth|salary|wage|first[-_]?name|last[-_]?name|"
    r"full[-_]?name|user[-_]?name|username|patient[-_]?id|customer[-_]?id|account[-_]?id)(?:$|_)"
)


def is_sensitive_column_name(col_name: str) -> bool:
    """
    Conservative heuristic detecting column names likely to carry PII, credentials,
    or personal identifiers so category sample values are withheld from LLM prompts.
    Note: heuristic detection does not guarantee formal anonymization.
    """
    if not col_name:
        return False
    return bool(_SENSITIVE_COL_RE.search(str(col_name).strip()))


def scrub_pii(text: str) -> str:
    """Detects and redacts potential PII patterns (emails, SSNs, credit cards, phones)."""
    if not isinstance(text, str):
        return text
    result = text
    for pattern, replacement in PII_PATTERNS:
        result = re.sub(pattern, replacement, result)
    return result


def sanitize_untrusted_text(text: str, max_length: int = 150) -> str:
    """
    Sanitizes untrusted column names, labels, and text to prevent prompt injection and PII leakage.
    """
    if not isinstance(text, str):
        text = str(text)

    # Truncate length
    cleaned = text[:max_length].strip()

    # Redact PII
    cleaned = scrub_pii(cleaned)

    # Disarm known instruction-override sequences
    for pattern in INJECTION_PATTERNS:
        cleaned = re.sub(pattern, "[FILTERED]", cleaned)

    # Remove code block markers and markdown formatting that could break prompts
    cleaned = cleaned.replace("```", "").replace("<|", "").replace("|>", "")
    return cleaned


def sanitize_evidence_dict(evidence: Dict[str, Any]) -> Dict[str, Any]:
    """
    Recursively cleans evidence dictionary fields, ensuring values do not contain raw PII or injections.
    """
    if not isinstance(evidence, dict):
        return {}

    cleaned_dict = {}
    for k, v in evidence.items():
        clean_key = sanitize_untrusted_text(str(k), max_length=64)
        if isinstance(v, str):
            cleaned_dict[clean_key] = sanitize_untrusted_text(v, max_length=120)
        elif isinstance(v, dict):
            cleaned_dict[clean_key] = sanitize_evidence_dict(v)
        elif isinstance(v, list):
            cleaned_dict[clean_key] = [
                sanitize_untrusted_text(item, max_length=120) if isinstance(item, str) else item
                for item in v[:10]  # Cap list length
            ]
        elif isinstance(v, (int, float, bool)) or v is None:
            cleaned_dict[clean_key] = v
        else:
            cleaned_dict[clean_key] = sanitize_untrusted_text(str(v), max_length=64)

    return cleaned_dict


def build_compact_evidence_payload(
    insights_response: DatasetInsightsResponse
) -> Tuple[Dict[str, Any], Set[str]]:
    """
    Constructs a privacy-first, compact statistical evidence dictionary from Phase D1 insights.
    Guarantees that NO raw customer records, PII, or arbitrary unverified cell values are sent.
    
    Returns:
        (compact_payload: dict, valid_insight_ids: set)
    """
    valid_ids: Set[str] = set()
    compact_insights: List[Dict[str, Any]] = []

    # Include top 20 highest-scoring verified insights to respect context window and cost
    for item in insights_response.insights[:20]:
        valid_ids.add(item.id)

        # Sanitize affected columns
        safe_cols = [sanitize_untrusted_text(col, max_length=64) for col in item.affected_columns]

        # Sanitize limitations
        safe_limits = [sanitize_untrusted_text(lim, max_length=150) for lim in item.limitations[:3]]

        compact_insights.append({
            "insight_id": item.id,
            "category": item.category,
            "title": sanitize_untrusted_text(item.title, max_length=200),
            "statistical_summary": sanitize_untrusted_text(item.description, max_length=300),
            "severity": item.severity,
            "importance_score": item.importance_score,
            "confidence": item.confidence,
            "evidence_metrics": sanitize_evidence_dict(item.evidence),
            "affected_columns": safe_cols,
            "sample_size": item.sample_size,
            "limitations": safe_limits
        })

    compact_payload = {
        "dataset_metadata": {
            "dataset_name": sanitize_untrusted_text(insights_response.dataset_name, max_length=64),
            "row_count": insights_response.row_count,
            "column_count": insights_response.column_count,
            "total_verified_findings": insights_response.insights_count,
            "categories_summary": insights_response.categories_summary
        },
        "verified_statistical_findings": compact_insights
    }

    return compact_payload, valid_ids
