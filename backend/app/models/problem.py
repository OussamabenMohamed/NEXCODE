"""Problem, test-case, and participant workspace Pydantic schemas.

Security boundary: ``ProblemAdmin`` carries hidden tests and is only returned by
staff endpoints. Participant-facing responses use ``ProblemParticipantView``,
which has *no field* for hidden tests, so they cannot leak through serialization.
"""

from __future__ import annotations

from datetime import datetime
from enum import Enum
from typing import Optional

from pydantic import BaseModel, Field, field_validator, model_validator

MAX_TEST_IO_CHARS = 1_000_000  # 1 MB per stdin/stdout field
MAX_HIDDEN_TESTS = 100
MAX_SAMPLE_TESTS = 10


class Difficulty(str, Enum):
    EASY = "EASY"
    MEDIUM = "MEDIUM"
    HARD = "HARD"


class ProgressStatus(str, Enum):
    """Per-participant, per-problem state stored in ``participant_progress``."""

    UNLOCKED = "UNLOCKED"
    SOLVED = "SOLVED"
    EXPIRED = "EXPIRED"


class SampleTest(BaseModel):
    input: str = Field(default="", max_length=10_000)
    expected_output: str = Field(max_length=10_000)
    explanation: str = Field(default="", max_length=2_000)


class HiddenTest(BaseModel):
    input: str = Field(default="", max_length=MAX_TEST_IO_CHARS)
    expected_output: str = Field(max_length=MAX_TEST_IO_CHARS)


class _ProblemFields(BaseModel):
    title: str = Field(min_length=2, max_length=160)
    difficulty: Difficulty = Difficulty.EASY
    statement: str = Field(min_length=10, max_length=20_000)
    input_format: str = Field(default="", max_length=5_000)
    output_format: str = Field(default="", max_length=5_000)
    constraints: str = Field(default="", max_length=5_000)
    sample_tests: list[SampleTest] = Field(default_factory=list, max_length=MAX_SAMPLE_TESTS)
    hidden_tests: list[HiddenTest] = Field(default_factory=list, max_length=MAX_HIDDEN_TESTS)
    time_limit_ms: int = Field(default=2000, ge=100, le=10_000)
    memory_limit_kb: int = Field(default=262_144, ge=16_384, le=1_048_576)
    max_points: int = Field(default=500, ge=0, le=500)

    @field_validator("title", "statement")
    @classmethod
    def _strip_required(cls, value: str) -> str:
        cleaned = value.strip()
        if not cleaned:
            raise ValueError("Field cannot be empty")
        return cleaned


class ProblemCreate(_ProblemFields):
    """Create payload. ``order_index`` omitted -> appended at the end."""

    order_index: Optional[int] = Field(default=None, ge=0, le=999)
    is_published: bool = False


class ProblemUpdate(BaseModel):
    """Partial update payload. Order is changed via the dedicated reorder endpoint."""

    title: Optional[str] = Field(default=None, min_length=2, max_length=160)
    difficulty: Optional[Difficulty] = None
    statement: Optional[str] = Field(default=None, min_length=10, max_length=20_000)
    input_format: Optional[str] = Field(default=None, max_length=5_000)
    output_format: Optional[str] = Field(default=None, max_length=5_000)
    constraints: Optional[str] = Field(default=None, max_length=5_000)
    sample_tests: Optional[list[SampleTest]] = Field(default=None, max_length=MAX_SAMPLE_TESTS)
    hidden_tests: Optional[list[HiddenTest]] = Field(default=None, max_length=MAX_HIDDEN_TESTS)
    time_limit_ms: Optional[int] = Field(default=None, ge=100, le=10_000)
    memory_limit_kb: Optional[int] = Field(default=None, ge=16_384, le=1_048_576)
    max_points: Optional[int] = Field(default=None, ge=0, le=500)
    is_published: Optional[bool] = None


class ProblemReorder(BaseModel):
    """Full ordered list of every problem id in the competition."""

    problem_ids: list[str] = Field(min_length=1, max_length=200)

    @model_validator(mode="after")
    def _unique(self) -> "ProblemReorder":
        if len(set(self.problem_ids)) != len(self.problem_ids):
            raise ValueError("problem_ids must not contain duplicates")
        return self


class ProblemAdmin(_ProblemFields):
    """Full staff view including hidden tests."""

    id: str
    competition_id: str
    order_index: int
    is_published: bool
    library_id: Optional[str] = None
    created_at: datetime
    updated_at: datetime


class ProblemAdminList(BaseModel):
    items: list[ProblemAdmin]
    total: int


class ProblemLibraryItem(BaseModel):
    """A ready-to-use classic problem offered by the staff problem library."""

    id: str
    title: str
    difficulty: Difficulty
    topic: str
    summary: str
    already_added: bool = False


class ProblemLibraryList(BaseModel):
    items: list[ProblemLibraryItem]
    total: int


class ProblemLibraryAdd(BaseModel):
    """Request to copy one library problem into a competition."""

    library_id: str = Field(min_length=1, max_length=80)


class ProblemParticipantView(BaseModel):
    """Participant view of a problem. Deliberately has no hidden-test field."""

    id: str
    position: int  # 0-based position in the participant's sequence
    title: str
    difficulty: Difficulty
    statement: str
    input_format: str
    output_format: str
    constraints: str
    sample_tests: list[SampleTest]
    time_limit_ms: int
    memory_limit_kb: int
    max_points: int


class WorkspaceState(str, Enum):
    NOT_STARTED = "NOT_STARTED"  # registered but 90-minute session not started
    ACTIVE = "ACTIVE"  # a problem is currently open
    FINISHED_ALL = "FINISHED_ALL"  # every problem solved or expired
    TIME_UP = "TIME_UP"  # global session timer reached zero
    CONTEST_ENDED = "CONTEST_ENDED"  # organizer ended the competition


class ProgressSummaryItem(BaseModel):
    position: int
    status: Optional[ProgressStatus] = None  # None -> still locked
    awarded_points: int = 0


class WorkspaceResponse(BaseModel):
    """Everything the competition workspace needs, computed on the server."""

    state: WorkspaceState
    server_time: datetime
    competition_id: str
    total_problems: int
    solved_count: int
    total_score: int
    session_ends_at: Optional[datetime] = None
    session_remaining_seconds: Optional[int] = None
    problem: Optional[ProblemParticipantView] = None
    problem_opened_at: Optional[datetime] = None
    problem_expires_at: Optional[datetime] = None
    problem_remaining_seconds: Optional[int] = None
    available_points: Optional[int] = None
    timeline: list[ProgressSummaryItem] = Field(default_factory=list)
