import uuid
from typing import Optional, List, Dict, Any
from sqlalchemy import (
    String,
    Integer,
    Float,
    Text,
    DateTime,
    ForeignKey,
    JSON
)
from sqlalchemy.orm import Mapped, mapped_column, relationship
from sqlalchemy.sql import func

from app.core.database import Base


class ChatSession(Base):
    """
    Persistent conversational session for Ask DATAVYN.
    Strictly isolated per user, per workspace, and per dataset.
    """
    __tablename__ = "chat_sessions"

    id: Mapped[str] = mapped_column(
        String(36),
        primary_key=True,
        default=lambda: str(uuid.uuid4())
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
        ForeignKey("datasets.id", ondelete="CASCADE"),
        nullable=False,
        index=True
    )

    title: Mapped[str] = mapped_column(
        String(255),
        nullable=False,
        default="New Analysis"
    )

    created_at: Mapped[DateTime] = mapped_column(
        DateTime(timezone=True),
        server_default=func.now(),
        nullable=False
    )

    updated_at: Mapped[DateTime] = mapped_column(
        DateTime(timezone=True),
        server_default=func.now(),
        onupdate=func.now(),
        nullable=False
    )

    # Relationship to conversation messages
    messages: Mapped[List["ChatMessage"]] = relationship(
        "ChatMessage",
        back_populates="session",
        cascade="all, delete-orphan",
        order_by="ChatMessage.created_at"
    )


class ChatMessage(Base):
    """
    Individual conversational interaction within an Ask DATAVYN session.
    Records natural language query, structured query plan, deterministic execution result,
    and synthesized explanation.
    """
    __tablename__ = "chat_messages"

    id: Mapped[int] = mapped_column(
        Integer,
        primary_key=True,
        autoincrement=True,
        index=True
    )

    session_id: Mapped[str] = mapped_column(
        String(36),
        ForeignKey("chat_sessions.id", ondelete="CASCADE"),
        nullable=False,
        index=True
    )

    role: Mapped[str] = mapped_column(
        String(16),
        nullable=False  # "user", "assistant", "system"
    )

    content: Mapped[str] = mapped_column(
        Text,
        nullable=False
    )

    # Deterministic analytics artifacts
    query_plan: Mapped[Optional[Dict[str, Any]]] = mapped_column(
        JSON,
        nullable=True
    )

    execution_result: Mapped[Optional[Dict[str, Any]]] = mapped_column(
        JSON,
        nullable=True
    )

    status: Mapped[str] = mapped_column(
        String(32),
        nullable=False,
        default="success"  # "success", "clarification_needed", "unsupported", "error"
    )

    provider_used: Mapped[Optional[str]] = mapped_column(
        String(32),
        nullable=True
    )

    model_used: Mapped[Optional[str]] = mapped_column(
        String(64),
        nullable=True
    )

    execution_time_ms: Mapped[Optional[float]] = mapped_column(
        Float,
        nullable=True
    )

    created_at: Mapped[DateTime] = mapped_column(
        DateTime(timezone=True),
        server_default=func.now(),
        nullable=False
    )

    session: Mapped["ChatSession"] = relationship(
        "ChatSession",
        back_populates="messages"
    )

    @property
    def conversation_id(self) -> str:
        return self.session_id


# Model aliases for terminology consistency
ChatConversation = ChatSession
