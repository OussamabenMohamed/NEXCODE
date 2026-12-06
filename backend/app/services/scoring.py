"""Server-side scoring rules.

    score = max(0, max_points - 100 * floor(elapsed_seconds / 60))   while elapsed < window
    score = 0                                                         once elapsed >= window

With the defaults (500 points, 300-second window):
    0:00-0:59 -> 500 | 1:00-1:59 -> 400 | 2:00-2:59 -> 300
    3:00-3:59 -> 200 | 4:00-4:59 -> 100 | >= 5:00 -> 0
"""

from __future__ import annotations

import math
from dataclasses import dataclass
from datetime import datetime
from typing import Any, Optional

from bson import ObjectId
from pymongo import ASCENDING, DESCENDING, ReturnDocument
from pymongo.database import Database

from app.core.events import publish_score_change
from app.core.security import utc_now
from app.models.problem import ProgressStatus
from app.services.auth_service import parse_object_id
from app.services.competition_service import _ensure_utc

POINTS_PER_MINUTE_LOST = 100
SECONDS_PER_STEP = 60
DEFAULT_MAX_POINTS = 500
DEFAULT_WINDOW_SECONDS = 300


def compute_available_points(
    elapsed_seconds: float,
    *,
    max_points: int = DEFAULT_MAX_POINTS,
    window_seconds: int = DEFAULT_WINDOW_SECONDS,
) -> int:
    """Points a participant earns for an accepted solution after ``elapsed_seconds``."""
    if elapsed_seconds is None or math.isnan(elapsed_seconds):
        return 0
    elapsed = max(0.0, float(elapsed_seconds))
    if elapsed >= window_seconds:
        return 0
    completed_minutes = math.floor(elapsed / SECONDS_PER_STEP)
    return max(0, int(max_points) - POINTS_PER_MINUTE_LOST * completed_minutes)


# ---------------------------------------------------------------------------
# Awarding points (called by the judge pipeline for ACCEPTED verdicts only)
# ---------------------------------------------------------------------------

@dataclass(frozen=True)
class AwardResult:
    """Outcome of applying an ACCEPTED verdict."""

    points: int
    duplicate: bool  # True -> problem was already scored; nothing changed
    total_score: int
    solved_count: int


class ScoringError(Exception):
    """Raised when an acceptance cannot be scored (no progress row, unknown competition)."""


def _utc(dt: datetime) -> datetime:
    result = _ensure_utc(dt)
    assert result is not None
    return result


def award_accepted_submission(
    db: Database,
    *,
    competition_id: str,
    user_id: str,
    problem_id: str,
    submitted_at: datetime,
    submission_id: Optional[str] = None,
) -> AwardResult:
    """Apply the first ACCEPTED verdict for (participant, problem) exactly once.

    * Points come from the *submission* time, so slow judging never costs points.
    * The claim is one atomic ``find_one_and_update`` guarded by ``scoring_locked``;
      concurrent or replayed verdicts for the same problem get ``duplicate=True``.
    * The leaderboard changes with ``$inc`` only after a successful claim, so it can
      never be incremented twice for one problem.
    * The participant's position advances via the same compare-and-set used for
      expiry, so a late acceptance after expiry never skips the next problem.
    """
    comp = db["competitions"].find_one({"_id": _object_id(competition_id)}, {"problem_duration_seconds": 1})
    if comp is None:
        raise ScoringError("Competition not found.")
    progress = db["participant_progress"].find_one(
        {"competition_id": competition_id, "user_id": user_id, "problem_id": problem_id}
    )
    if progress is None:
        raise ScoringError("Problem was never opened by this participant.")
    problem = db["problems"].find_one({"_id": _object_id(problem_id)}, {"max_points": 1})

    submitted = _utc(submitted_at)
    elapsed = (submitted - _utc(progress["first_opened_at"])).total_seconds()
    points = compute_available_points(
        elapsed,
        max_points=int((problem or {}).get("max_points", DEFAULT_MAX_POINTS)),
        window_seconds=int(comp.get("problem_duration_seconds", DEFAULT_WINDOW_SECONDS)),
    )

    claimed = db["participant_progress"].find_one_and_update(
        {
            "_id": progress["_id"],
            "scoring_locked": False,
            "status": {"$in": [ProgressStatus.UNLOCKED.value, ProgressStatus.EXPIRED.value]},
        },
        {
            "$set": {
                "status": ProgressStatus.SOLVED.value,
                "scoring_locked": True,
                "awarded_points": points,
                "solved_at": submitted,
                "accepted_submission_id": submission_id,
            }
        },
        return_document=ReturnDocument.AFTER,
    )
    if claimed is None:
        entry = db["leaderboard"].find_one({"competition_id": competition_id, "user_id": user_id}) or {}
        return AwardResult(0, True, int(entry.get("total_score", 0)), int(entry.get("solved_count", 0)))

    now = utc_now()
    update: dict[str, Any] = {
        "$inc": {"total_score": points, "solved_count": 1},
        "$set": {"updated_at": now},
        "$setOnInsert": {"competition_id": competition_id, "user_id": user_id, "username": _username(db, user_id)},
    }
    if points > 0:
        # Tie-break timestamp: when the participant reached their current score.
        update["$max"] = {"last_score_at": submitted}
    entry = db["leaderboard"].find_one_and_update(
        {"competition_id": competition_id, "user_id": user_id},
        update,
        upsert=True,
        return_document=ReturnDocument.AFTER,
    )

    reg = db["registrations"].find_one({"competition_id": competition_id, "user_id": user_id}, {"_id": 1})
    if reg is not None:
        from app.services.progress_service import _advance_index  # local: avoids import cycle

        _advance_index(db, reg["_id"], int(progress["order_index"]))

    publish_score_change(competition_id)  # only after the score is persisted
    return AwardResult(points, False, int(entry["total_score"]), int(entry["solved_count"]))


def recompute_leaderboard_entry(db: Database, *, competition_id: str, user_id: str) -> dict[str, Any]:
    """Rebuild one leaderboard row from ``participant_progress`` (idempotent repair tool)."""
    rows = list(
        db["participant_progress"].find(
            {"competition_id": competition_id, "user_id": user_id, "status": ProgressStatus.SOLVED.value},
            {"awarded_points": 1, "solved_at": 1},
        )
    )
    total = sum(int(r.get("awarded_points", 0)) for r in rows)
    scored = [_utc(r["solved_at"]) for r in rows if int(r.get("awarded_points", 0)) > 0 and r.get("solved_at")]
    fields: dict[str, Any] = {"total_score": total, "solved_count": len(rows), "updated_at": utc_now()}
    if scored:
        fields["last_score_at"] = max(scored)
    entry = db["leaderboard"].find_one_and_update(
        {"competition_id": competition_id, "user_id": user_id},
        {"$set": fields, "$setOnInsert": {"username": _username(db, user_id)}},
        upsert=True,
        return_document=ReturnDocument.AFTER,
    )
    publish_score_change(competition_id)
    return entry


def get_rankings(db: Database, *, competition_id: str) -> list[dict[str, Any]]:
    """Deterministic standings: score desc, then who reached it first, then user id.

    Returns only public fields (rank, username, score, solved count).
    """
    cursor = (
        db["leaderboard"]
        .find(
            {"competition_id": competition_id},
            {"_id": 0, "user_id": 1, "username": 1, "total_score": 1, "solved_count": 1, "last_score_at": 1},
        )
        .sort([("total_score", DESCENDING), ("last_score_at", ASCENDING), ("user_id", ASCENDING)])
    )
    return [
        {
            "rank": i + 1,
            "username": row.get("username", "unknown"),
            "total_score": int(row.get("total_score", 0)),
            "solved_count": int(row.get("solved_count", 0)),
        }
        for i, row in enumerate(cursor)
    ]


def _object_id(value: str) -> ObjectId:
    return parse_object_id(value)


def _username(db: Database, user_id: str) -> str:
    if not ObjectId.is_valid(user_id):
        return "unknown"
    user = db["users"].find_one({"_id": ObjectId(user_id)}, {"username": 1})
    return (user or {}).get("username", "unknown")
