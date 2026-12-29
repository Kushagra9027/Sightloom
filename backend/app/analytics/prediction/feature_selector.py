from typing import Any, Dict, List, Optional, Set, Tuple
import pandas as pd

from app.analytics.prediction.prediction_utils import (
    get_non_null_series,
    is_constant_series,
    is_identifier_column,
)
from app.analytics.profiling import classify_column_semantics
from app.schemas.prediction import FeatureEligibilityInfo


def evaluate_feature_eligibility(
    df: pd.DataFrame,
    target_column: Optional[str] = None,
    explicit_features: Optional[List[str]] = None,
    schema_info: Optional[Dict[str, Any]] = None
) -> Tuple[List[str], List[FeatureEligibilityInfo], List[str], List[str], List[str]]:
    """
    Evaluates feature eligibility across the dataset, pruning unusable and leakage features.
    Returns:
        (eligible_feature_names, excluded_feature_info, numeric_features, categorical_features, selection_warnings)
    """
    eligible_features: List[str] = []
    excluded_features: List[FeatureEligibilityInfo] = []
    numeric_features: List[str] = []
    categorical_features: List[str] = []
    selection_warnings: List[str] = []

    explicit_set: Optional[Set[str]] = set(explicit_features) if explicit_features else None
    target_series = df[target_column] if (target_column and target_column in df.columns) else None

    # Pre-calculate target numeric series if target is numeric for leakage checking
    target_num: Optional[pd.Series] = None
    if target_series is not None and pd.api.types.is_numeric_dtype(target_series):
        target_num = pd.to_numeric(target_series, errors="coerce")

    for col in df.columns:
        # Never include target column as a feature
        if target_column and col == target_column:
            continue

        # If user explicitly specified feature list, skip columns not requested
        if explicit_set is not None and col not in explicit_set:
            continue

        series = df[col]
        non_null = get_non_null_series(series)
        unique_cnt = int(non_null.nunique()) if len(non_null) > 0 else 0
        missing_pct = round(float(series.isna().mean() * 100.0), 2)

        semantics = classify_column_semantics(series)
        sem_type = semantics.get("semantic_type", "unknown")
        is_id, id_reason = is_identifier_column(series, schema_info)

        rejection_reason = None
        is_leakage = False
        leakage_reason = None

        # 1. Empty check
        if len(non_null) == 0:
            rejection_reason = "Column is completely empty (100% missing values)."

        # 2. Constant check
        elif is_constant_series(series):
            rejection_reason = "Constant column with zero discriminative variance."

        # 3. Identifier check
        elif is_id:
            rejection_reason = id_reason or "Identified as entity index, UUID, or key."

        # 4. Excessive missingness check (> 50%)
        elif missing_pct > 50.0:
            rejection_reason = f"Excessive missingness ({missing_pct:.1f}% missing). Columns with >50% missing data are pruned by default."

        # 5. Free-form text check (unstructured text without NLP pipeline)
        elif sem_type == "text":
            avg_len = non_null.astype(str).str.len().mean() if len(non_null) > 0 else 0
            if avg_len > 40 and unique_cnt > 30:
                rejection_reason = "Unstructured free-form text with high cardinality."

        # 6. Direct Target Leakage Check
        if not rejection_reason and target_series is not None:
            # Check A: Direct identical column equivalence
            if (non_null.astype(str) == target_series.loc[non_null.index].astype(str)).all():
                is_leakage = True
                leakage_reason = "Identical values to the target column (direct duplicate)."
                rejection_reason = "Direct target duplicate (critical leakage)."

            # Check B: Perfect linear correlation (|r| >= 0.999)
            elif target_num is not None and pd.api.types.is_numeric_dtype(series):
                feat_num = pd.to_numeric(series, errors="coerce")
                valid_mask = target_num.notna() & feat_num.notna()
                if valid_mask.sum() >= 10:
                    r_val = float(feat_num[valid_mask].corr(target_num[valid_mask]))
                    if abs(r_val) >= 0.999:
                        is_leakage = True
                        leakage_reason = f"Near-perfect mathematical collinearity with target (|r| = {abs(r_val):.4f})."
                        rejection_reason = "Suspected target duplicate or mathematical alias (direct leakage risk)."

        # Decision handling: Default pruning vs Explicit inclusion override
        if rejection_reason:
            if explicit_set is not None and col in explicit_set:
                # User explicitly forced inclusion -> Include with warning
                selection_warnings.append(
                    f"Warning: Column '{col}' was explicitly requested but has quality risk: {rejection_reason}"
                )
                eligible_features.append(col)
                if pd.api.types.is_numeric_dtype(series):
                    numeric_features.append(col)
                else:
                    categorical_features.append(col)
            else:
                excluded_features.append(FeatureEligibilityInfo(
                    column_name=col,
                    semantic_type=sem_type,
                    is_eligible=False,
                    rejection_reason=rejection_reason,
                    missing_percentage=missing_pct,
                    unique_count=unique_cnt,
                    is_leakage_risk=is_leakage,
                    leakage_reason=leakage_reason
                ))
        else:
            eligible_features.append(col)
            if pd.api.types.is_numeric_dtype(series) or sem_type in ("numeric", "binary"):
                numeric_features.append(col)
            else:
                categorical_features.append(col)

    return eligible_features, excluded_features, numeric_features, categorical_features, selection_warnings

