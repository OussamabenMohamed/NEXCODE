"""Submission schemas. Participant responses never contain test data."""

from __future__ import annotations

from datetime import datetime
from enum import Enum
from typing import Optional

from pydantic import BaseModel, Field


class SubmissionLanguage(str, Enum):
    PYTHON = "python"
    C = "c"
    CPP = "cpp"
    CSHARP = "csharp"
    JAVA = "java"
    JAVASCRIPT = "javascript"
    RUST = "rust"


class SubmissionStatus(str, Enum):
    PENDING = "PENDING"
    JUDGING = "JUDGING"
    ACCEPTED = "ACCEPTED"
    WRONG_ANSWER = "WRONG ANSWER"
    TIME_LIMIT_EXCEEDED = "TIME LIMIT EXCEEDED"
    MEMORY_LIMIT_EXCEEDED = "MEMORY LIMIT EXCEEDED"
    RUNTIME_ERROR = "RUNTIME ERROR"
    COMPILATION_ERROR = "COMPILATION ERROR"
    SYSTEM_ERROR = "SYSTEM ERROR"  # judge unreachable; never costs the participant anything


FINAL_STATUSES = {s.value for s in SubmissionStatus} - {SubmissionStatus.PENDING.value, SubmissionStatus.JUDGING.value}


class SubmissionCreate(BaseModel):
    problem_id: str = Field(min_length=1, max_length=64)
    language: SubmissionLanguage
    source_code: str = Field(min_length=1, max_length=200_000)  # byte limit enforced from settings


class SubmissionPublic(BaseModel):
    id: str
    competition_id: str
    problem_id: str
    problem_position: int
    language: SubmissionLanguage
    status: SubmissionStatus
    passed_tests: int = 0
    total_tests: int = 0
    time_ms: Optional[int] = None
    memory_kb: Optional[int] = None
    message: str = ""
    compile_output: str = ""
    points_awarded: int = 0
    submitted_at: datetime
    judged_at: Optional[datetime] = None


class SubmissionDetail(SubmissionPublic):
    source_code: str


class SubmissionList(BaseModel):
    items: list[SubmissionPublic]
    total: int


class SubmissionAdminItem(SubmissionDetail):
    user_id: str
    username: str


class SubmissionAdminList(BaseModel):
    items: list[SubmissionAdminItem]
    total: int
