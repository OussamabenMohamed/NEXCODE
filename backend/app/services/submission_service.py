"""Submission pipeline (steps follow the project spec):

 1. participant submits code            6. submission stored (PENDING)
 2. JWT user validated (dependency)     7. sent to the isolated judge (JUDGING)
 3. contest state validated             8. sample + hidden tests executed there
 4. current-problem access checked      9. verdict returned
 5. problem deadline checked           10-11. points computed + saved atomically (scoring.py)
                                        12. leaderboard notified   13. participant polls the result
"""

from __future__ import annotations

import hashlib
import logging
import time
from datetime import timedelta
from typing import Any, Optional

from bson import ObjectId
from fastapi import HTTPException, status
from pymongo import DESCENDING, ReturnDocument
from pymongo.database import Database

from app.core.config import get_settings
from app.core.security import utc_now
from app.models.problem import WorkspaceState
from app.models.submission import (
    SubmissionAdminItem,
    SubmissionCreate,
    SubmissionDetail,
    SubmissionPublic,
    SubmissionStatus,
)
from app.models.user import UserPublic
from app.services.auth_service import parse_object_id
from app.services.competition_service import _ensure_utc
from app.services.judge_client import JudgeClient, JudgeTest, JudgeUnavailable
from app.services.progress_service import _load_context, resolve_current_problem
from app.services.scoring import ScoringError, award_accepted_submission

logger = logging.getLogger(__name__)
IN_FLIGHT = [SubmissionStatus.PENDING.value, SubmissionStatus.JUDGING.value]
JUDGE_ATTEMPTS = 3


def normalize_source(source: str) -> str:
    return source.replace("\r\n", "\n").replace("\r", "\n")


def source_hash(source: str) -> str:
    return hashlib.sha256(normalize_source(source).encode("utf-8")).hexdigest()


def _serialize(doc: dict[str, Any], cls=SubmissionPublic, **extra):
    now = utc_now()
    return cls(
        id=str(doc["_id"]),
        competition_id=doc["competition_id"],
        problem_id=doc["problem_id"],
        problem_position=int(doc.get("problem_position", 0)),
        language=doc["language"],
        status=doc["status"],
        passed_tests=int(doc.get("passed_tests", 0)),
        total_tests=int(doc.get("total_tests", 0)),
        time_ms=doc.get("time_ms"),
        memory_kb=doc.get("memory_kb"),
        message=doc.get("message", ""),
        compile_output=doc.get("compile_output", ""),
        points_awarded=int(doc.get("points_awarded", 0)),
        submitted_at=_ensure_utc(doc["submitted_at"]) or now,
        judged_at=_ensure_utc(doc.get("judged_at")),
        **extra,
    )


def create_submission(
    db: Database,
    *,
    competition_id: str,
    payload: SubmissionCreate,
    user: UserPublic,
    ip_address: Optional[str] = None,
    precheck=None,
) -> dict[str, Any]:
    """Validate and store a submission. Returns the stored document (status PENDING)."""
    settings = get_settings()
    source = normalize_source(payload.source_code)
    if len(source.encode("utf-8")) > settings.max_submission_bytes:
        raise HTTPException(
            status_code=status.HTTP_413_REQUEST_ENTITY_TOO_LARGE,
            detail=f"Your code is larger than {settings.max_submission_bytes // 1024} KB.",
        )

    now = utc_now()
    comp, reg = _load_context(db, competition_id, user)
    state, reg, problem, progress, _seq = resolve_current_problem(db, comp=comp, reg=reg, user_id=user.id, now=now)
    if state != WorkspaceState.ACTIVE or problem is None or progress is None:
        messages = {
            WorkspaceState.NOT_STARTED: "Start the competition before submitting.",
            WorkspaceState.TIME_UP: "Your contest time is up.",
            WorkspaceState.CONTEST_ENDED: "This competition has ended.",
            WorkspaceState.FINISHED_ALL: "You have no open problem left.",
        }
        raise HTTPException(status_code=status.HTTP_409_CONFLICT, detail=messages.get(state, "No open problem."))
    if str(problem["_id"]) != payload.problem_id:
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail="This problem is closed. Its time ran out or it was already solved; reload to see your current problem.",
        )

    if precheck is not None:  # anti-cheat gate (e.g. AI watermark characters); may raise HTTPException
        precheck(db, competition_id=competition_id, user=user, problem_id=payload.problem_id, source=source, now=now)

    if db["submissions"].find_one(
        {"competition_id": competition_id, "user_id": user.id, "status": {"$in": IN_FLIGHT}}, {"_id": 1}
    ):
        raise HTTPException(
            status_code=status.HTTP_429_TOO_MANY_REQUESTS,
            detail="Your previous submission is still being judged. Wait for its result.",
        )

    doc = {
        "competition_id": competition_id,
        "user_id": user.id,
        "username": user.username,
        "problem_id": payload.problem_id,
        "problem_position": int(reg["current_problem_index"]),
        "language": payload.language.value,
        "source_code": source,
        "source_hash": source_hash(source),
        "source_bytes": len(source.encode("utf-8")),
        "status": SubmissionStatus.PENDING.value,
        "passed_tests": 0,
        "total_tests": 0,
        "points_awarded": 0,
        "message": "",
        "compile_output": "",
        "submitted_at": now,
        "judged_at": None,
        "ip_address": ip_address,
    }
    doc["_id"] = db["submissions"].insert_one(doc).inserted_id
    return doc


def process_submission(db: Database, submission_id: Any, judge: JudgeClient) -> Optional[dict[str, Any]]:
    """Judge one submission and apply scoring. Safe to call twice (claims PENDING -> JUDGING)."""
    sub = db["submissions"].find_one_and_update(
        {"_id": submission_id, "status": SubmissionStatus.PENDING.value},
        {"$set": {"status": SubmissionStatus.JUDGING.value, "judging_started_at": utc_now()}},
        return_document=ReturnDocument.AFTER,
    )
    if sub is None:
        return None

    problem = db["problems"].find_one({"_id": parse_object_id(sub["problem_id"])})
    tests = []
    if problem:
        tests = [JudgeTest(t.get("input", ""), t["expected_output"]) for t in problem.get("sample_tests", [])]
        tests += [JudgeTest(t.get("input", ""), t["expected_output"]) for t in problem.get("hidden_tests", [])]

    update: dict[str, Any]
    if not tests:
        update = {"status": SubmissionStatus.SYSTEM_ERROR.value, "message": "This problem has no tests yet. Tell an organizer."}
    else:
        result = None
        for attempt in range(JUDGE_ATTEMPTS):
            try:
                result = judge.run(
                    language=sub["language"],
                    source=sub["source_code"],
                    tests=tests,
                    time_limit_ms=int(problem.get("time_limit_ms", 2000)),
                    memory_limit_kb=int(problem.get("memory_limit_kb", 262_144)),
                )
                break
            except JudgeUnavailable as exc:
                logger.warning("judge attempt %s failed for %s: %s", attempt + 1, submission_id, exc)
                time.sleep(0.5 * (attempt + 1))
        if result is None:
            update = {
                "status": SubmissionStatus.SYSTEM_ERROR.value,
                "message": "The judge is unavailable. This attempt doesn't count; please submit again.",
            }
        else:
            update = {
                "status": result.verdict,
                "passed_tests": result.passed_tests,
                "total_tests": result.total_tests,
                "time_ms": result.time_ms,
                "memory_kb": result.memory_kb,
                "message": result.message,
                "compile_output": result.compile_output if result.verdict == SubmissionStatus.COMPILATION_ERROR.value else "",
            }

    update["judged_at"] = utc_now()
    if update["status"] == SubmissionStatus.ACCEPTED.value:
        try:
            award = award_accepted_submission(
                db,
                competition_id=sub["competition_id"],
                user_id=sub["user_id"],
                problem_id=sub["problem_id"],
                submitted_at=sub["submitted_at"],
                submission_id=str(sub["_id"]),
            )
            update["points_awarded"] = award.points
            if award.duplicate:
                update["message"] = "Accepted, but this problem was already scored."
        except ScoringError as exc:
            update["message"] = f"Accepted, but scoring failed: {exc}"

    final = db["submissions"].find_one_and_update(
        {"_id": sub["_id"]}, {"$set": update}, return_document=ReturnDocument.AFTER
    )
    if final is not None and final["status"] != SubmissionStatus.SYSTEM_ERROR.value:
        try:
            from app.services.integrity_service import after_judged

            after_judged(db, final)
        except Exception:  # anti-cheat must never break judging
            logger.exception("integrity detectors failed for %s", submission_id)
    return final


def recover_stuck_submissions(db: Database, judge: JudgeClient, *, older_than_seconds: int = 60) -> int:
    """Re-queue submissions left JUDGING by a crash/restart and judge every PENDING one."""
    cutoff = utc_now() - timedelta(seconds=older_than_seconds)
    db["submissions"].update_many(
        {"status": SubmissionStatus.JUDGING.value, "judging_started_at": {"$lt": cutoff}},
        {"$set": {"status": SubmissionStatus.PENDING.value}},
    )
    count = 0
    for sub in db["submissions"].find({"status": SubmissionStatus.PENDING.value}, {"_id": 1}).sort("submitted_at", 1):
        if process_submission(db, sub["_id"], judge) is not None:
            count += 1
    return count


def list_my_submissions(
    db: Database, *, competition_id: str, user: UserPublic, problem_id: Optional[str] = None, limit: int = 100
) -> list[SubmissionPublic]:
    query: dict[str, Any] = {"competition_id": competition_id, "user_id": user.id}
    if problem_id:
        query["problem_id"] = problem_id
    docs = db["submissions"].find(query, {"source_code": 0}).sort("submitted_at", DESCENDING).limit(limit)
    return [_serialize(d) for d in docs]


def get_my_submission(db: Database, *, competition_id: str, submission_id: str, user: UserPublic) -> SubmissionDetail:
    doc = db["submissions"].find_one(
        {"_id": parse_object_id(submission_id), "competition_id": competition_id, "user_id": user.id}
    )
    if not doc:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Submission not found.")
    return _serialize(doc, SubmissionDetail, source_code=doc["source_code"])


def list_submissions_admin(
    db: Database, *, competition_id: str, user_id: Optional[str] = None, status_filter: Optional[str] = None, limit: int = 500
) -> list[SubmissionAdminItem]:
    query: dict[str, Any] = {"competition_id": competition_id}
    if user_id:
        query["user_id"] = user_id
    if status_filter:
        query["status"] = status_filter
    docs = db["submissions"].find(query).sort("submitted_at", DESCENDING).limit(limit)
    return [
        _serialize(d, SubmissionAdminItem, source_code=d["source_code"], user_id=d["user_id"], username=d.get("username", ""))
        for d in docs
    ]


def is_valid_object_id(value: str) -> bool:
    return ObjectId.is_valid(value)
