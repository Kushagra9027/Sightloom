import datetime
from typing import Optional
from sqlalchemy import (
    String,
    Integer,
    Float,
    Boolean,
    DateTime,
    ForeignKey
)
from sqlalchemy.orm import Mapped, mapped_column
from sqlalchemy.sql import func

from app.core.database import Base


class AIUsageLog(Base):
    """
    Audit log tracking Gemini AI calls, token metrics, cost estimates, and operational statuses
    per user and per workspace for billing and security audits.
    """
    __tablename__ = "ai_usage_logs"

    id: Mapped[int] = mapped_column(
        Integer,
        primary_key=True,
        index=True,
        autoincrement=True
    )

    user_id: Mapped[int] = mapped_column(
        Integer,
        ForeignKey("users.id", ondelete="CASCADE"),
        nullable=False,
        index=True
    )

    workspace_id: Mapped[int] = mapped_column(
        Integer,
        ForeignKey("workspaces.id", ondelete="CASCADE"),
        nullable=False,
        index=True
    )

    dataset_id: Mapped[int] = mapped_column(
        Integer,
        nullable=False,
        index=True
    )

    model: Mapped[str] = mapped_column(
        String(64),
        nullable=False
    )

    provider: Mapped[str] = mapped_column(
        String(32),
        nullable=False,
        default="gemini"
    )

    fallback_used: Mapped[bool] = mapped_column(
        Boolean,
        nullable=False,
        default=False
    )

    input_tokens: Mapped[Optional[int]] = mapped_column(
        Integer,
        nullable=True
    )

    output_tokens: Mapped[Optional[int]] = mapped_column(
        Integer,
        nullable=True
    )

    total_tokens: Mapped[Optional[int]] = mapped_column(
        Integer,
        nullable=True
    )

    estimated_cost_usd: Mapped[Optional[float]] = mapped_column(
        Float,
        nullable=True
    )

    status: Mapped[str] = mapped_column(
        String(32),
        nullable=False,
        default="success"
    )

    failure_category: Mapped[Optional[str]] = mapped_column(
        String(64),
        nullable=True
    )

    execution_time_ms: Mapped[Optional[float]] = mapped_column(
        Float,
        nullable=True
    )

    created_at: Mapped[datetime.datetime] = mapped_column(
        DateTime(timezone=True),
        server_default=func.now(),
        nullable=False,
        index=True
    )

