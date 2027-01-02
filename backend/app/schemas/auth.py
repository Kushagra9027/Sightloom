from datetime import datetime
from typing import Optional
from pydantic import BaseModel, EmailStr, ConfigDict, Field


class UserRegister(BaseModel):
    name: str = Field(min_length=2, max_length=100)
    email: EmailStr
    password: str = Field(min_length=8, max_length=128)


class UserLogin(BaseModel):
    email: EmailStr
    password: str
    remember_me: bool = False


class UserResponse(BaseModel):
    id: int
    name: str
    email: EmailStr
    is_active: bool
    created_at: datetime
    avatar_url: Optional[str] = None
    has_custom_avatar: bool = False
    onboarding_completed: bool = False
    email_verified: bool = True
    profile_meta: Optional[dict] = None

    model_config = ConfigDict(from_attributes=True)


class AvatarUpdateRequest(BaseModel):
    avatar_data_url: str = Field(min_length=1, max_length=700000)


class TokenResponse(BaseModel):
    access_token: str
    token_type: str = "bearer"
    user: Optional[UserResponse] = None


class ForgotPasswordRequest(BaseModel):
    email: EmailStr


class ResetPasswordRequest(BaseModel):
    token: str
    new_password: str = Field(min_length=8, max_length=128)


class OAuthCallbackRequest(BaseModel):
    code: Optional[str] = None
    state: Optional[str] = None
    error: Optional[str] = None
    error_description: Optional[str] = None


class WeeklyDayActivity(BaseModel):
    date: str
    day: str
    day_name: str
    active: bool
    is_today: bool


class StreakData(BaseModel):
    current_streak: int
    longest_streak: int
    weekly_activity: list[WeeklyDayActivity]
    total_active_days: int


class UserActivitySummaryResponse(BaseModel):
    streak: StreakData
    activity_calendar: dict[str, int]
    activity_breakdown: dict[str, dict[str, int]]
    total_contributions: int

