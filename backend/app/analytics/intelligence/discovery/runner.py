"""
Fault-Isolated Discovery Runner (Phase 1 Orchestration & Phase 8 Graceful Degradation).
Executes each discovery detector independently inside try/except boundaries so
one failed method never aborts overall analytical discovery.
"""

import logging
from typing import Any, Dict, List
import pandas as pd

from app.analytics.intelligence.discovery.anomalies import discover_anomalies
from app.analytics.intelligence.discovery.caveats import discover_analytical_caveats
from app.analytics.intelligence.discovery.drift import discover_structural_drift
from app.analytics.intelligence.discovery.patterns import discover_patterns
from app.analytics.intelligence.discovery.relationships import discover_relationships
from app.analytics.intelligence.discovery.segments import discover_segments
from app.analytics.intelligence.discovery.temporal import discover_temporal_patterns
from app.schemas.intelligence import (
    CaveatItem,
    DatasetUnderstandingResult,
    EvidenceItem,
    ExecutionBudget,
    SynthesizedFinding,
)

logger = logging.getLogger(__name__)


def run_universal_discovery(
    work_df: pd.DataFrame,
    understanding: DatasetUnderstandingResult,
    budget: ExecutionBudget,
    is_sampled: bool = False,
    total_rows: int = 0,
) -> Dict[str, Any]:
    """
    Runs all applicable universal discovery modules across `work_df` within budget limits.
    Returns evidence_items, candidate findings, caveats, and summary diagnostics.
    """
    all_evidence: List[EvidenceItem] = []
    all_findings: List[SynthesizedFinding] = []
    all_caveats: List[CaveatItem] = []
    module_status: Dict[str, str] = {}

    if len(work_df) == 0 or len(work_df.columns) == 0:
        return {
            "evidence_items": [],
            "findings": [],
            "caveats": [],
            "summary": {"modules_run": [], "status": "empty"},
        }

    detectors = [
        ("relationships", lambda: discover_relationships(work_df, understanding, budget, is_sampled, total_rows)),
        ("patterns", lambda: discover_patterns(work_df, understanding, budget, is_sampled, total_rows)),
        ("anomalies", lambda: discover_anomalies(work_df, understanding, budget, is_sampled, total_rows)),
        ("temporal", lambda: discover_temporal_patterns(work_df, understanding, budget, is_sampled, total_rows)),
        ("segments", lambda: discover_segments(work_df, understanding, budget, is_sampled, total_rows)),
        ("drift", lambda: discover_structural_drift(work_df, understanding, budget, is_sampled, total_rows)),
    ]

    for mod_name, fn in detectors:
        try:
            ev_list, f_list = fn()
            all_evidence.extend(ev_list)
            all_findings.extend(f_list)
            module_status[mod_name] = f"ok:{len(f_list)}"
        except Exception as exc:
            logger.warning(f"Discovery module '{mod_name}' degraded gracefully: {type(exc).__name__}")
            module_status[mod_name] = "degraded"

    try:
        cav_ev, cav_f, cav_items = discover_analytical_caveats(work_df, understanding, budget, is_sampled, total_rows)
        all_evidence.extend(cav_ev)
        all_findings.extend(cav_f)
        all_caveats.extend(cav_items)
        module_status["caveats"] = f"ok:{len(cav_items)}"
    except Exception as exc:
        logger.warning(f"Discovery module 'caveats' degraded gracefully: {type(exc).__name__}")
        module_status["caveats"] = "degraded"

    return {
        "evidence_items": all_evidence,
        "findings": all_findings,
        "caveats": all_caveats,
        "summary": {
            "modules": module_status,
            "discovered_findings": len(all_findings),
            "caveats_flagged": len(all_caveats),
            "evidence_generated": len(all_evidence),
        },
    }
