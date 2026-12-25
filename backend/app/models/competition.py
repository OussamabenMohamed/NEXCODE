"""Competition and participant registration Pydantic schemas."""

from __future__ import annotations

import re
from datetime import datetime
from enum import Enum
from typing import Optional

from pydantic import BaseModel, Field, field_validator

from app.models.integrity import IntegritySettings

SLUG_PATTERN = re.compile(r"^[a-z0-9]+(?:-[a-z0-9]+)*$")


class CompetitionStatus(str, Enum):
    """Lifecycle states of a coding competition."""

    DRAFT = "DRAFT"
    PUBLISHED = "PUBLISHED"
    LIVE = "LIVE"
    ENDED = "ENDED"


class RegistrationStatus(str, Enum):
    """Participant enrollment and session states."""

    REGISTERED = "REGISTERED"
    IN_PROGRESS = "IN_PROGRESS"
    COMPLETED = "COMPLETED"


class CompetitionCreate(BaseModel):
    """Admin/organizer request payload to create a competition."""

    title: str = Field(min_length=3, max_length=160)
    slug: str = Field(min_length=3, max_length=80)
    description: str = Field(min_length=10, max_length=5000)
    rules: str = Field(
        default=(
            "Individual competition. 90-minute timer. Problems unlock sequentially. "
            "Each problem starts at 500 points and decreases by 100 points per minute. "
            "Copy and paste is disabled in the code editor. AI-generated code and invisible "
            "AI watermark characters are not allowed: the first detection is a warning, and a "
            "second detection bans you from the competition."
        ),
        min_length=10,
        max_length=10000,
    )
    start_time: datetime
    duration_minutes: int = Field(default=90, ge=10, le=360)
    problem_duration_seconds: int = Field(default=300, ge=60, le=3600)

    @field_validator("title", "description", "rules")
    @classmethod
    def strip_text(cls, value: str) -> str:
        cleaned = value.strip()
        if not cleaned:
            raise ValueError("Field cannot be empty")
        return cleaned

    @field_validator("slug")
    @classmethod
    def validate_slug(cls, value: str) -> str:
        cleaned = value.strip().lower()
        if not SLUG_PATTERN.match(cleaned):
            raise ValueError("Slug must contain lowercase letters, numbers, and hyphens only.")
        return cleaned


class CompetitionUpdate(BaseModel):
    """Partial update payload for an existing competition."""

    title: Optional[str] = Field(default=None, min_length=3, max_length=160)
    description: Optional[str] = Field(default=None, min_length=10, max_length=5000)
    rules: Optional[str] = Field(default=None, min_length=10, max_length=10000)
    start_time: Optional[datetime] = None
    duration_minutes: Optional[int] = Field(default=None, ge=10, le=360)
    problem_duration_seconds: Optional[int] = Field(default=None, ge=60, le=3600)

    @field_validator("title", "description", "rules")
    @classmethod
    def strip_optional_text(cls, value: Optional[str]) -> Optional[str]:
        if value is None:
            return None
        cleaned = value.strip()
        if not cleaned:
            raise ValueError("Field cannot be blank")
        return cleaned


class RegistrationPublic(BaseModel):
    """Participant registration and server-authoritative timer state."""

    id: str
    competition_id: str
    user_id: str
    status: RegistrationStatus
    started_at: Optional[datetime] = None
    ends_at: Optional[datetime] = None
    remaining_seconds: Optional[int] = None
    current_problem_index: int = 0
    ai_warnings: int = 0
    is_banned: bool = False
    banned_at: Optional[datetime] = None
    ban_reason: str = ""
    registered_at: datetime


class RegistrationAdminItem(RegistrationPublic):
    """Admin view of a registration enriched with participant identity."""

    username: str
    full_name: str
    email: str
    university: str
    class_name: str


class CompetitionPublic(BaseModel):
    """Competition summary exposed to participants and staff."""

    id: str
    title: str
    slug: str
    description: str
    rules: str
    start_time: datetime
    duration_minutes: int
    problem_duration_seconds: int
    status: CompetitionStatus
    is_published: bool
    registration_count: int = 0
    my_registration: Optional[RegistrationPublic] = None
    integrity: IntegritySettings = Field(default_factory=IntegritySettings)
    created_at: datetime
    updated_at: datetime


class CompetitionListResponse(BaseModel):
    """List wrapper for competitions."""

    items: list[CompetitionPublic]
    total: int


class RegistrationListResponse(BaseModel):
    """List wrapper for competition registrations."""

    items: list[RegistrationAdminItem]
    total: int
