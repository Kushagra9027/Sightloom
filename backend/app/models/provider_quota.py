import datetime
from typing import Optional
from sqlalchemy import (
    String,
    Integer,
    Float,
    DateTime,
)
from sqlalchemy.orm import Mapped, mapped_column
from sqlalchemy.sql import func

from app.core.database import Base


class ProviderRuntimeState(Base):
    """
    Persistent runtime state and atomic quota ledger for AI providers.
    Tracks shared circuit breaker states and enforces persistent daily request budgets
    across multiple workers and server restarts.
    """
    __tablename__ = "provider_runtime_states"

    provider: Mapped[str] = mapped_column(
        String(32),
        primary_key=True,
        index=True
    )

    date_utc: Mapped[str] = mapped_column(
        String(10),
        nullable=False,
        default=""
    )

    daily_requests: Mapped[int] = mapped_column(
        Integer,
        nullable=False,
        default=0
    )

    daily_budget: Mapped[int] = mapped_column(
        Integer,
        nullable=False,
        default=200
    )

    circuit_state: Mapped[str] = mapped_column(
        String(16),
        nullable=False,
        default="CLOSED"
    )

    consecutive_failures: Mapped[int] = mapped_column(
        Integer,
        nullable=False,
        default=0
    )

    last_failure_reason: Mapped[Optional[str]] = mapped_column(
        String(255),
        nullable=True
    )

    last_state_change: Mapped[Optional[float]] = mapped_column(
        Float,
        nullable=True
    )

    last_attempt_time: Mapped[Optional[float]] = mapped_column(
        Float,
        nullable=True
    )

    updated_at: Mapped[datetime.datetime] = mapped_column(
        DateTime(timezone=True),
        server_default=func.now(),
        onupdate=func.now(),
        nullable=False
    )

