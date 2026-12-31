import io
import logging
from typing import Any, Dict, List, Optional

from fastapi import APIRouter, Depends, HTTPException, status
from fastapi.responses import StreamingResponse
import pandas as pd
from pydantic import BaseModel, Field
from sqlalchemy.orm import Session

from app.analytics.advanced_eda import generate_advanced_eda
from app.analytics.exploration_engine import apply_exploration_filters
from app.analytics.profiling import load_dataset_safe, profile_dataset
from app.api.auth import get_current_user
from app.api.deps import get_verified_dataset
from app.core.database import get_db
from app.models.dataset import Dataset
from app.models.user import User
from app.services.storage import get_storage_service

logger = logging.getLogger(__name__)

router = APIRouter(
    prefix="/datasets",
    tags=["Dataset Filters"]
)


class DatasetFilterRequest(BaseModel):
    filters: Dict[str, Any] = Field(default_factory=dict)
    filter_logic: Optional[str] = "AND"
    conditions: Optional[List[Dict[str, Any]]] = None


def apply_filters(df: pd.DataFrame, filters: dict) -> pd.DataFrame:
    """Apply validated filters across categorical and discrete numeric columns."""
    filtered_df = df.copy()

    for column, selected_values in filters.items():
        if column not in filtered_df.columns:
            raise HTTPException(
                status_code=status.HTTP_400_BAD_REQUEST,
                detail=f"Column '{column}' does not exist in dataset."
            )

        if not isinstance(selected_values, list):
            raise HTTPException(
                status_code=status.HTTP_400_BAD_REQUEST,
                detail=f"Filter values for column '{column}' must be a list."
            )

        if len(selected_values) > 100:
            raise HTTPException(
                status_code=status.HTTP_400_BAD_REQUEST,
                detail=f"Too many filter values specified for column '{column}' (maximum 100)."
            )

        if not selected_values:
            continue

        target_values = set(str(v).strip() for v in selected_values)

        filtered_df = filtered_df[
            filtered_df[column].astype(str).str.strip().isin(target_values)
        ]

    return filtered_df.reset_index(drop=True)


@router.get("/{dataset_id}/filters")
def get_dataset_filters(
    dataset_id: int,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db)
):
    """
    Dynamically discovers categorical filter options for any authorized dataset.
    """
    dataset = get_verified_dataset(dataset_id, current_user, db)
    storage = get_storage_service()

    try:
        file_path = storage.get_accessible_path(dataset.stored_path)
        df, _ = load_dataset_safe(file_path, dataset.file_type)
        options: Dict[str, List[str]] = {}
        total_rows = len(df)

        for column in df.columns:
            series = df[column]
            non_null = series.dropna()
            if len(non_null) == 0:
                continue

            unique_count = non_null.nunique()

            # Select columns suitable for filtering (discrete categories: between 1 and 60 unique values)
            if 1 <= unique_count <= 60 and (total_rows <= 10 or unique_count < total_rows * 0.9):
                raw_values = non_null.astype(str).str.strip().unique().tolist()
                
                # Sort values naturally
                sorted_values = sorted(
                    raw_values,
                    key=lambda v: (
                        not v.replace(".", "", 1).replace("-", "", 1).isdigit(),
                        float(v) if v.replace(".", "", 1).replace("-", "", 1).isdigit() else v.lower()
                    )
                )
                options[str(column)] = sorted_values[:100]

            if len(options) >= 20:
                break

        return {
            "dataset_id": dataset.id,
            "dataset_name": dataset.name,
            "filters": options
        }

    except FileNotFoundError:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Stored dataset file not found."
        )
    except HTTPException:
        raise
    except Exception as e:
        logger.error(f"Error fetching filters for dataset {dataset_id}: {e}", exc_info=True)
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Unable to discover filter criteria for this dataset."
        )


@router.post("/{dataset_id}/analyze")
def analyze_filtered_dataset(
    dataset_id: int,
    request: DatasetFilterRequest,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db)
):
    """
    Applies active filters and recomputes profile and advanced EDA in real time.
    """
    dataset = get_verified_dataset(dataset_id, current_user, db)
    storage = get_storage_service()

    try:
        file_path = storage.get_accessible_path(dataset.stored_path)
        df, _ = load_dataset_safe(file_path, dataset.file_type)
        original_rows = len(df)

        # Reuse the unified exploration filter engine so KPIs match every chart exactly
        if request.filters or request.conditions:
            filtered_df = apply_exploration_filters(df, request.filters or {})
            if request.conditions:
                # Apply optional rule-builder conditions if present
                from app.analytics.exploration_engine import _apply_condition_list
                try:
                    filtered_df = _apply_condition_list(filtered_df, request.conditions, request.filter_logic or "AND")
                except Exception:
                    pass
        else:
            filtered_df = df

        if filtered_df.empty:
            return {
                "dataset_id": dataset.id,
                "dataset_name": dataset.name,
                "original_rows": original_rows,
                "filtered_rows": 0,
                "filters_applied": request.filters,
                "profile": None,
                "advanced_eda": None,
            }

        profile = profile_dataset(filtered_df)
        advanced_eda = generate_advanced_eda(filtered_df)

        return {
            "dataset_id": dataset.id,
            "dataset_name": dataset.name,
            "original_rows": original_rows,
            "filtered_rows": len(filtered_df),
            "filters_applied": request.filters,
            "profile": profile,
            "advanced_eda": advanced_eda
        }

    except FileNotFoundError:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Stored dataset file not found."
        )
    except HTTPException:
        raise
    except Exception as e:
        logger.error(f"Error analyzing filtered dataset {dataset_id}: {e}", exc_info=True)
        raise HTTPException(
            status_code=status.HTTP_500_INTERNAL_SERVER_ERROR,
            detail="An error occurred while generating analytics on the filtered dataset."
        )


@router.post("/{dataset_id}/export")
def export_filtered_dataset(
    dataset_id: int,
    request: DatasetFilterRequest,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db)
):
    """
    Exports filtered dataset as a sanitized CSV stream using the unified filter specification.
    """
    dataset = get_verified_dataset(dataset_id, current_user, db)
    storage = get_storage_service()

    try:
        file_path = storage.get_accessible_path(dataset.stored_path)
        df, _ = load_dataset_safe(file_path, dataset.file_type, dataset_id=dataset.id)

        filter_spec = dict(request.filters or {})
        if request.filter_logic:
            filter_spec["__logic"] = request.filter_logic
        if request.conditions:
            filter_spec["__conditions"] = request.conditions
        for col in filter_spec:
            if not str(col).startswith("__") and col not in df.columns:
                raise HTTPException(
                    status_code=status.HTTP_400_BAD_REQUEST,
                    detail=f"Column '{col}' does not exist in dataset."
                )

        filtered_df = apply_exploration_filters(df, filter_spec)

        csv_buffer = io.StringIO()
        filtered_df.to_csv(csv_buffer, index=False)
        csv_buffer.seek(0)

        safe_name = "".join(c for c in dataset.name if c.isalnum() or c in ("-", "_")).strip() or f"dataset_{dataset.id}"
        filename = f"sightloom_{safe_name}_filtered.csv"

        return StreamingResponse(
            iter([csv_buffer.getvalue().encode("utf-8-sig")]),
            media_type="text/csv; charset=utf-8",
            headers={
                "Content-Disposition": f'attachment; filename="{filename}"',
                "X-Filtered-Row-Count": str(len(filtered_df))
            }
        )

    except FileNotFoundError:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Stored dataset file not found."
        )
    except HTTPException:
        raise
    except Exception as e:
        logger.error(f"Error exporting dataset {dataset_id}: {e}", exc_info=True)
        raise HTTPException(
            status_code=status.HTTP_500_INTERNAL_SERVER_ERROR,
            detail="Unable to export the filtered dataset."
        )
