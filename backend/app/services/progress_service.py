"""Participant progression engine: ordered navigation and persistent problem timers.

Invariants enforced here (never by the client):

* A participant can only see the problem at ``registrations.current_problem_index``.
* The index only moves forward, via a compare-and-set on its current value, so
  concurrent requests can never skip a problem or move backwards.
* ``participant_progress.first_opened_at`` is written once with ``$setOnInsert``.
  Refreshing, logging out, or reconnecting reads the stored value and can never
  reset the five-minute timer.
* An UNLOCKED problem whose ``expires_at`` has passed is marked EXPIRED (0 points)
  and the next problem unlocks. Expiry is evaluated lazily on every workspace read
  and before every submission, so no background scheduler is required.
"""

from __future__ import annotations

from datetime import datetime, timedelta
from typing import Any, Optional

from fastapi import HTTPException, status
from pymongo import ASCENDING, ReturnDocument
from pymongo.database import Database
from pymongo.errors import DuplicateKeyError

from app.core.security import utc_now
from app.models.competition import CompetitionStatus, RegistrationStatus
from app.models.problem import (
    ProblemParticipantView,
    ProgressStatus,
    ProgressSummaryItem,
    WorkspaceResponse,
    WorkspaceState,
)
from app.models.user import UserPublic
from app.services.competition_service import _ensure_utc, get_competition_doc_or_404
from app.services.scoring import compute_available_points

# Projection used for EVERY participant-facing problem read. Hidden tests never leave MongoDB.
PARTICIPANT_PROBLEM_PROJECTION = {"hidden_tests": 0, "created_by": 0}


def get_published_sequence(db: Database, competition_id: str) -> list[dict[str, Any]]:
    """Published problems in organizer-defined order, without hidden tests."""
    return list(
        db["problems"]
        .find({"competition_id": competition_id, "is_published": True}, PARTICIPANT_PROBLEM_PROJECTION)
        .sort("order_index", ASCENDING)
    )


def _to_participant_view(doc: dict[str, Any], position: int) -> ProblemParticipantView:
    return ProblemParticipantView(
        id=str(doc["_id"]),
        position=position,
        title=doc["title"],
        difficulty=doc.get("difficulty", "EASY"),
        statement=doc["statement"],
        input_format=doc.get("input_format", ""),
        output_format=doc.get("output_format", ""),
        constraints=doc.get("constraints", ""),
        sample_tests=doc.get("sample_tests", []),
        time_limit_ms=int(doc.get("time_limit_ms", 2000)),
        memory_limit_kb=int(doc.get("memory_limit_kb", 262_144)),
        max_points=int(doc.get("max_points", 500)),
    )


def _open_progress(
    db: Database,
    *,
    competition_id: str,
    user_id: str,
    problem: dict[str, Any],
    position: int,
    window_seconds: int,
    now: datetime,
) -> dict[str, Any]:
    """Create the progress row on first validated access, or return the existing one unchanged."""
    problem_id = str(problem["_id"])
    query = {"competition_id": competition_id, "user_id": user_id, "problem_id": problem_id}
    try:
        doc = db["participant_progress"].find_one_and_update(
            query,
            {
                "$setOnInsert": {
                    **query,
                    "order_index": position,
                    "first_opened_at": now,
                    "expires_at": now + timedelta(seconds=window_seconds),
                    "status": ProgressStatus.UNLOCKED.value,
                    "awarded_points": 0,
                    "scoring_locked": False,
                    "solved_at": None,
                    "expired_at": None,
                }
            },
            upsert=True,
            return_document=ReturnDocument.AFTER,
        )
    except DuplicateKeyError:
        # A concurrent request inserted the row first; its timestamps are authoritative.
        doc = db["participant_progress"].find_one(query)
    assert doc is not None
    return doc


def _advance_index(db: Database, registration_id: Any, from_index: int) -> dict[str, Any]:
    """Compare-and-set the participant's position from ``from_index`` to ``from_index + 1``."""
    db["registrations"].update_one(
        {"_id": registration_id, "current_problem_index": from_index},
        {"$set": {"current_problem_index": from_index + 1}},
    )
    reg = db["registrations"].find_one({"_id": registration_id})
    assert reg is not None
    return reg


def _load_context(db: Database, competition_id: str, user: UserPublic) -> tuple[dict, dict]:
    comp = get_competition_doc_or_404(db, competition_id)
    if not comp.get("is_published", False):
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Competition not found.")
    reg = db["registrations"].find_one({"competition_id": competition_id, "user_id": user.id})
    if not reg:
        raise HTTPException(status_code=status.HTTP_403_FORBIDDEN, detail="You are not registered for this competition.")
    if reg.get("banned_at"):
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="You are banned from this competition after repeated AI watermark warnings.",
        )
    return comp, reg


def resolve_current_problem(
    db: Database,
    *,
    comp: dict[str, Any],
    reg: dict[str, Any],
    user_id: str,
    now: datetime,
) -> tuple[WorkspaceState, dict[str, Any], Optional[dict[str, Any]], Optional[dict[str, Any]], list[dict]]:
    """Apply expiry/advancement rules and return (state, registration, problem, progress, sequence)."""
    competition_id = str(comp["_id"])
    sequence = get_published_sequence(db, competition_id)

    if reg["status"] == RegistrationStatus.REGISTERED.value:
        return WorkspaceState.NOT_STARTED, reg, None, None, sequence
    if comp["status"] == CompetitionStatus.ENDED.value:
        return WorkspaceState.CONTEST_ENDED, reg, None, None, sequence

    ends_at = _ensure_utc(reg.get("ends_at"))
    if ends_at is None or now >= ends_at:
        db["registrations"].update_one(
            {"_id": reg["_id"], "status": RegistrationStatus.IN_PROGRESS.value},
            {"$set": {"status": RegistrationStatus.COMPLETED.value}},
        )
        return WorkspaceState.TIME_UP, reg, None, None, sequence

    window = int(comp.get("problem_duration_seconds", 300))
    # Each iteration either returns or moves the index forward by one, so this is bounded.
    for _ in range(len(sequence) + 1):
        idx = int(reg.get("current_problem_index", 0))
        if idx >= len(sequence):
            return WorkspaceState.FINISHED_ALL, reg, None, None, sequence

        problem = sequence[idx]
        progress = _open_progress(
            db,
            competition_id=competition_id,
            user_id=user_id,
            problem=problem,
            position=idx,
            window_seconds=window,
            now=now,
        )
        p_status = progress["status"]
        expires_at = _ensure_utc(progress["expires_at"])

        if p_status == ProgressStatus.UNLOCKED.value and now < expires_at:
            return WorkspaceState.ACTIVE, reg, problem, progress, sequence

        if p_status == ProgressStatus.UNLOCKED.value:
            # Timer ran out without an accepted solution: zero points, unlock next.
            db["participant_progress"].update_one(
                {"_id": progress["_id"], "status": ProgressStatus.UNLOCKED.value, "scoring_locked": False},
                {"$set": {"status": ProgressStatus.EXPIRED.value, "expired_at": expires_at}},
            )
        reg = _advance_index(db, reg["_id"], idx)

    return WorkspaceState.FINISHED_ALL, reg, None, None, sequence


def get_workspace(
    db: Database,
    *,
    competition_id: str,
    user: UserPublic,
    now: Optional[datetime] = None,
) -> WorkspaceResponse:
    current = now or utc_now()
    comp, reg = _load_context(db, competition_id, user)
    state, reg, problem, progress, sequence = resolve_current_problem(
        db, comp=comp, reg=reg, user_id=user.id, now=current
    )

    progress_rows = {
        int(p["order_index"]): p
        for p in db["participant_progress"].find(
            {"competition_id": competition_id, "user_id": user.id},
            {"order_index": 1, "status": 1, "awarded_points": 1},
        )
    }
    timeline = [
        ProgressSummaryItem(
            position=i,
            status=progress_rows[i]["status"] if i in progress_rows else None,
            awarded_points=int(progress_rows.get(i, {}).get("awarded_points", 0)),
        )
        for i in range(len(sequence))
    ]
    solved = sum(1 for t in timeline if t.status == ProgressStatus.SOLVED)
    score = sum(t.awarded_points for t in timeline)

    ends_at = _ensure_utc(reg.get("ends_at"))
    session_remaining = max(0, int((ends_at - current).total_seconds())) if ends_at else None

    resp = WorkspaceResponse(
        state=state,
        server_time=current,
        competition_id=competition_id,
        total_problems=len(sequence),
        solved_count=solved,
        total_score=score,
        session_ends_at=ends_at,
        session_remaining_seconds=session_remaining,
        timeline=timeline,
    )
    if state == WorkspaceState.ACTIVE and problem is not None and progress is not None:
        opened = _ensure_utc(progress["first_opened_at"])
        expires = _ensure_utc(progress["expires_at"])
        elapsed = (current - opened).total_seconds()
        resp.problem = _to_participant_view(problem, int(reg["current_problem_index"]))
        resp.problem_opened_at = opened
        resp.problem_expires_at = expires
        resp.problem_remaining_seconds = max(0, int((expires - current).total_seconds()))
        resp.available_points = compute_available_points(
            elapsed,
            max_points=int(problem.get("max_points", 500)),
            window_seconds=int(comp.get("problem_duration_seconds", 300)),
        )
    return resp


def get_problem_for_participant(
    db: Database,
    *,
    competition_id: str,
    problem_id: str,
    user: UserPublic,
    now: Optional[datetime] = None,
) -> ProblemParticipantView:
    """Direct problem access. Allowed only for the participant's current problem."""
    current = now or utc_now()
    comp, reg = _load_context(db, competition_id, user)
    state, reg, problem, _progress, _seq = resolve_current_problem(
        db, comp=comp, reg=reg, user_id=user.id, now=current
    )
    if state != WorkspaceState.ACTIVE or problem is None or str(problem["_id"]) != problem_id:
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="This problem is not accessible. Only your current problem can be opened.",
        )
    return _to_participant_view(problem, int(reg["current_problem_index"]))
