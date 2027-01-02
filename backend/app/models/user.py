import json
from datetime import datetime
from typing import Optional
from sqlalchemy import String, Boolean, DateTime, Text
from sqlalchemy.orm import Mapped, mapped_column
from sqlalchemy.sql import func

from app.core.database import Base


class User(Base):
    __tablename__ = "users"

    id: Mapped[int] = mapped_column(
        primary_key=True,
        index=True
    )

    name: Mapped[str] = mapped_column(
        String(100),
        nullable=False
    )

    email: Mapped[str] = mapped_column(
        String(255),
        unique=True,
        index=True,
        nullable=False
    )

    hashed_password: Mapped[str] = mapped_column(
        String(255),
        nullable=False
    )

    is_active: Mapped[bool] = mapped_column(
        Boolean,
        default=True,
        nullable=False
    )

    created_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True),
        server_default=func.now()
    )

    preferences_json: Mapped[Optional[str]] = mapped_column(
        Text,
        nullable=True,
        default="{}"
    )

    def _parsed_preferences(self) -> dict:
        try:
            data = json.loads(self.preferences_json or "{}")
            return data if isinstance(data, dict) else {}
        except Exception:
            return {}

    @property
    def avatar_url(self) -> Optional[str]:
        prefs = self._parsed_preferences()
        return prefs.get("avatarDataUrl") or prefs.get("oauthAvatarUrl") or None

    @property
    def has_custom_avatar(self) -> bool:
        prefs = self._parsed_preferences()
        return bool(prefs.get("avatarDataUrl"))

    @property
    def onboarding_completed(self) -> bool:
        prefs = self._parsed_preferences()
        return bool(prefs.get("onboarding_completed", False))

    @property
    def email_verified(self) -> bool:
        prefs = self._parsed_preferences()
        if "email_verified" in prefs:
            return bool(prefs.get("email_verified"))
        return True

    @property
    def profile_meta(self) -> dict:
        prefs = self._parsed_preferences()
        return {
            "username": prefs.get("username") or "",
            "date_of_birth": prefs.get("date_of_birth") or "",
            "role": prefs.get("role") or "",
            "topics": prefs.get("topics") if isinstance(prefs.get("topics"), list) else [],
        }
