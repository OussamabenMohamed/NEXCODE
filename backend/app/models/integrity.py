"""Integrity (anti-cheat) schemas. Every event is a signal for human review, never a verdict."""

from __future__ import annotations

from datetime import datetime
from enum import Enum
from typing import Any, Optional

from pydantic import BaseModel, Field


class EventType(str, Enum):
    # Reported by the participant's browser
    TAB_HIDDEN = "TAB_HIDDEN"
    WINDOW_BLUR = "WINDOW_BLUR"
    FULLSCREEN_EXIT = "FULLSCREEN_EXIT"
    EXTERNAL_PASTE = "EXTERNAL_PASTE"
    EXTERNAL_PASTE_BLOCKED = "EXTERNAL_PASTE_BLOCKED"
    # Detected by the server
    AI_WATERMARK = "AI_WATERMARK"
    CODE_SIMILARITY = "CODE_SIMILARITY"
    FAST_SOLVE = "FAST_SOLVE"
    LARGE_REWRITE = "LARGE_REWRITE"
    BURST_SUBMIT = "BURST_SUBMIT"
    MULTI_ACCOUNT = "MULTI_ACCOUNT"


CLIENT_EVENT_TYPES = {
    EventType.TAB_HIDDEN,
    EventType.WINDOW_BLUR,
    EventType.FULLSCREEN_EXIT,
    EventType.EXTERNAL_PASTE,
    EventType.EXTERNAL_PASTE_BLOCKED,
}


class Severity(str, Enum):
    LOW = "LOW"
    MEDIUM = "MEDIUM"
    HIGH = "HIGH"


class ReviewStatus(str, Enum):
    OPEN = "OPEN"
    DISMISSED = "DISMISSED"
    FLAGGED = "FLAGGED"


class ClientEvent(BaseModel):
    type: EventType
    problem_id: Optional[str] = Field(default=None, max_length=64)
    duration_ms: Optional[int] = Field(default=None, ge=0, le=24 * 3600 * 1000)
    chars: Optional[int] = Field(default=None, ge=0, le=10_000_000)  # paste size only; never the pasted text


class ClientEventBatch(BaseModel):
    device_id: str = Field(min_length=8, max_length=64, pattern=r"^[A-Za-z0-9-]+$")
    events: list[ClientEvent] = Field(default_factory=list, max_length=50)


class IntegrityEvent(BaseModel):
    id: str
    competition_id: str
    user_id: str
    username: str
    problem_id: Optional[str] = None
    type: EventType
    severity: Severity
    source: str  # "client" | "server"
    details: dict[str, Any] = Field(default_factory=dict)
    review_status: ReviewStatus
    review_notes: str = ""
    reviewed_by: Optional[str] = None
    created_at: datetime


class IntegrityEventList(BaseModel):
    items: list[IntegrityEvent]
    total: int


class ParticipantRisk(BaseModel):
    user_id: str
    username: str
    full_name: str
    high: int
    medium: int
    low: int
    open: int
    flagged: int
    counts: dict[str, int]
    last_event_at: Optional[datetime] = None


class IntegritySummary(BaseModel):
    items: list[ParticipantRisk]
    total: int


class ReviewUpdate(BaseModel):
    review_status: ReviewStatus
    review_notes: str = Field(default="", max_length=2000)


class IntegritySettings(BaseModel):
    block_external_paste: bool = False
    require_fullscreen: bool = False
