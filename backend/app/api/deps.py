from fastapi import HTTPException, status
from sqlalchemy.orm import Session

from app.core.config import settings
from app.models.dataset import Dataset
from app.models.user import User
from app.models.workspace import Workspace


def require_verified_email(current_user: User) -> None:
    """Blocks upload and AI endpoints when a registered password account has not verified its email."""
    if not getattr(settings, "REQUIRE_EMAIL_VERIFICATION", True):
        return
    prefs = current_user._parsed_preferences() if hasattr(current_user, "_parsed_preferences") else {}
    if prefs.get("email_verified") is False:
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail={
                "code": "EMAIL_VERIFICATION_REQUIRED",
                "message": "Please verify your email address before uploading datasets or running AI analysis.",
            },
        )


def get_verified_workspace(
    workspace_id: int,
    current_user: User,
    db: Session
) -> Workspace:
    """
    Validates that the workspace exists and the authenticated user has access.
    Prepared for multi-tenant team memberships in future SaaS tiers.
    """
    workspace = db.query(Workspace).filter(
        Workspace.id == workspace_id,
        Workspace.owner_id == current_user.id
    ).first()

    if not workspace:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Workspace not found or access denied."
        )

    return workspace


def get_verified_dataset(
    dataset_id: int,
    current_user: User,
    db: Session
) -> Dataset:
    """
    Enforces multi-tenant isolation across all dataset routes.
    Guarantees:
    - Dataset exists.
    - Dataset owner matches current authenticated user.
    - Associated workspace is owned by or accessible to current user.
    """
    dataset = db.query(Dataset).filter(
        Dataset.id == dataset_id,
        Dataset.owner_id == current_user.id
    ).first()

    if not dataset:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Dataset not found or access denied."
        )

    # Double check workspace ownership consistency
    workspace = db.query(Workspace).filter(
        Workspace.id == dataset.workspace_id,
        Workspace.owner_id == current_user.id
    ).first()

    if not workspace:
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Access to the workspace containing this dataset is forbidden."
        )

    return dataset

