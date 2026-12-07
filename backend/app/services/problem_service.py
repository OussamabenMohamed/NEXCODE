"""Staff-side problem management: CRUD, publication, and ordering.

Structural changes (create, delete, reorder, publish toggles) are blocked once a
competition is LIVE or ENDED, because every participant's position in the
sequence is stored as an index into the published problem list. Content fixes
(typos, a broken hidden test) stay allowed and are audit-logged.
"""

from __future__ import annotations

from typing import Any, Optional

from fastapi import HTTPException, status
from pymongo import ASCENDING, ReturnDocument
from pymongo.database import Database
from pymongo.errors import DuplicateKeyError

from app.core.security import utc_now
from app.models.competition import CompetitionStatus
from app.models.problem import (
    ProblemAdmin,
    ProblemCreate,
    ProblemLibraryItem,
    ProblemReorder,
    ProblemUpdate,
)
from app.models.user import UserPublic
from app.services.audit_service import record_audit_event
from app.services.auth_service import parse_object_id
from app.services.competition_service import _ensure_utc, get_competition_doc_or_404
from app.services.problem_library import get_library_problem, list_library

LOCKED_STATES = {CompetitionStatus.LIVE.value, CompetitionStatus.ENDED.value}


def serialize_problem_admin(doc: dict[str, Any]) -> ProblemAdmin:
    now = utc_now()
    return ProblemAdmin(
        id=str(doc["_id"]),
        competition_id=doc["competition_id"],
        order_index=int(doc["order_index"]),
        title=doc["title"],
        difficulty=doc.get("difficulty", "EASY"),
        statement=doc["statement"],
        input_format=doc.get("input_format", ""),
        output_format=doc.get("output_format", ""),
        constraints=doc.get("constraints", ""),
        sample_tests=doc.get("sample_tests", []),
        hidden_tests=doc.get("hidden_tests", []),
        time_limit_ms=int(doc.get("time_limit_ms", 2000)),
        memory_limit_kb=int(doc.get("memory_limit_kb", 262_144)),
        max_points=int(doc.get("max_points", 500)),
        is_published=bool(doc.get("is_published", False)),
        library_id=doc.get("library_id"),
        created_at=_ensure_utc(doc.get("created_at")) or now,
        updated_at=_ensure_utc(doc.get("updated_at")) or now,
    )


def _assert_structure_editable(comp: dict[str, Any]) -> None:
    if comp["status"] in LOCKED_STATES:
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail="Problem order and publication are locked once the competition is LIVE or ENDED.",
        )


def _get_problem_doc_or_404(db: Database, competition_id: str, problem_id: str) -> dict[str, Any]:
    doc = db["problems"].find_one({"_id": parse_object_id(problem_id), "competition_id": competition_id})
    if not doc:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Problem not found.")
    return doc


def list_problems_admin(db: Database, *, competition_id: str) -> list[ProblemAdmin]:
    get_competition_doc_or_404(db, competition_id)
    docs = db["problems"].find({"competition_id": competition_id}).sort("order_index", ASCENDING)
    return [serialize_problem_admin(d) for d in docs]


def list_problem_library(db: Database, *, competition_id: str) -> list[ProblemLibraryItem]:
    """List the built-in classic problems and flag the ones already added here."""
    get_competition_doc_or_404(db, competition_id)
    added = set(
        db["problems"].distinct("library_id", {"competition_id": competition_id})
    )
    return [
        ProblemLibraryItem(
            id=entry["id"],
            title=entry["problem"]["title"],
            difficulty=entry["problem"]["difficulty"],
            topic=entry["topic"],
            summary=entry["summary"],
            already_added=entry["id"] in added,
        )
        for entry in list_library()
    ]


def get_problem_admin(db: Database, *, competition_id: str, problem_id: str) -> ProblemAdmin:
    return serialize_problem_admin(_get_problem_doc_or_404(db, competition_id, problem_id))


def _next_order_index(db: Database, competition_id: str) -> int:
    last = db["problems"].find_one(
        {"competition_id": competition_id}, {"order_index": 1}, sort=[("order_index", -1)]
    )
    return int(last["order_index"]) + 1 if last else 0


def _insert_problem(
    db: Database,
    *,
    competition_id: str,
    payload: ProblemCreate,
    actor: UserPublic,
    ip_address: Optional[str],
    library_id: Optional[str] = None,
) -> ProblemAdmin:
    order_index = payload.order_index
    if order_index is None:
        order_index = _next_order_index(db, competition_id)

    now = utc_now()
    doc = payload.model_dump(mode="json", exclude={"order_index"})
    doc.update(
        {
            "competition_id": competition_id,
            "order_index": order_index,
            "created_by": actor.id,
            "created_at": now,
            "updated_at": now,
        }
    )
    if library_id is not None:
        doc["library_id"] = library_id
    try:
        res = db["problems"].insert_one(doc)
    except DuplicateKeyError as exc:
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail=f"Another problem already uses position {order_index}.",
        ) from exc
    doc["_id"] = res.inserted_id

    details = {"competition_id": competition_id, "title": payload.title, "order_index": order_index}
    if library_id is not None:
        details["library_id"] = library_id
    record_audit_event(
        db,
        action="PROBLEM_CREATED",
        actor_id=actor.id,
        actor_role=actor.role.value,
        target_type="problem",
        target_id=str(res.inserted_id),
        details=details,
        ip_address=ip_address,
    )
    return serialize_problem_admin(doc)


def create_problem(
    db: Database,
    *,
    competition_id: str,
    payload: ProblemCreate,
    actor: UserPublic,
    ip_address: Optional[str] = None,
) -> ProblemAdmin:
    comp = get_competition_doc_or_404(db, competition_id)
    _assert_structure_editable(comp)
    return _insert_problem(
        db,
        competition_id=competition_id,
        payload=payload,
        actor=actor,
        ip_address=ip_address,
    )


def create_problem_from_library(
    db: Database,
    *,
    competition_id: str,
    library_id: str,
    actor: UserPublic,
    ip_address: Optional[str] = None,
) -> ProblemAdmin:
    """Copy a ready-to-use library problem into a competition as published."""
    comp = get_competition_doc_or_404(db, competition_id)
    _assert_structure_editable(comp)

    entry = get_library_problem(library_id)
    if entry is None:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Library problem not found.",
        )
    if db["problems"].find_one(
        {"competition_id": competition_id, "library_id": library_id}
    ):
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail="This library problem is already in the competition.",
        )

    payload = ProblemCreate.model_validate({**entry["problem"], "is_published": True})
    return _insert_problem(
        db,
        competition_id=competition_id,
        payload=payload,
        actor=actor,
        ip_address=ip_address,
        library_id=library_id,
    )


def update_problem(
    db: Database,
    *,
    competition_id: str,
    problem_id: str,
    payload: ProblemUpdate,
    actor: UserPublic,
    ip_address: Optional[str] = None,
) -> ProblemAdmin:
    comp = get_competition_doc_or_404(db, competition_id)
    existing = _get_problem_doc_or_404(db, competition_id, problem_id)

    updates = payload.model_dump(mode="json", exclude_unset=True, exclude_none=True)
    if "is_published" in updates and bool(updates["is_published"]) != bool(existing.get("is_published")):
        _assert_structure_editable(comp)
    for key in ("title", "statement"):
        if key in updates:
            updates[key] = str(updates[key]).strip()
            if not updates[key]:
                raise HTTPException(status_code=422, detail=f"{key} cannot be blank.")

    if not updates:
        return serialize_problem_admin(existing)

    updates["updated_at"] = utc_now()
    updated = db["problems"].find_one_and_update(
        {"_id": existing["_id"]}, {"$set": updates}, return_document=ReturnDocument.AFTER
    )
    record_audit_event(
        db,
        action="PROBLEM_UPDATED",
        actor_id=actor.id,
        actor_role=actor.role.value,
        target_type="problem",
        target_id=problem_id,
        details={
            "competition_id": competition_id,
            "fields": sorted(k for k in updates if k != "updated_at"),
            "while_live": comp["status"] == CompetitionStatus.LIVE.value,
        },
        ip_address=ip_address,
    )
    return serialize_problem_admin(updated or existing)


def delete_problem(
    db: Database,
    *,
    competition_id: str,
    problem_id: str,
    actor: UserPublic,
    ip_address: Optional[str] = None,
) -> None:
    comp = get_competition_doc_or_404(db, competition_id)
    _assert_structure_editable(comp)
    existing = _get_problem_doc_or_404(db, competition_id, problem_id)
    if db["participant_progress"].find_one({"problem_id": problem_id}, {"_id": 1}):
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail="Participants have already opened this problem; it cannot be deleted.",
        )

    db["problems"].delete_one({"_id": existing["_id"]})
    _compact_order(db, competition_id)
    record_audit_event(
        db,
        action="PROBLEM_DELETED",
        actor_id=actor.id,
        actor_role=actor.role.value,
        target_type="problem",
        target_id=problem_id,
        details={"competition_id": competition_id, "title": existing.get("title")},
        ip_address=ip_address,
    )


def _apply_order(db: Database, competition_id: str, ordered_ids: list[Any]) -> None:
    """Rewrite order_index to 0..n-1 without violating the unique (competition, order) index.

    Phase 1 moves every row to a unique negative slot, phase 2 writes final values.
    """
    for i, oid in enumerate(ordered_ids):
        db["problems"].update_one(
            {"_id": oid, "competition_id": competition_id}, {"$set": {"order_index": -(i + 1)}}
        )
    now = utc_now()
    for i, oid in enumerate(ordered_ids):
        db["problems"].update_one(
            {"_id": oid, "competition_id": competition_id},
            {"$set": {"order_index": i, "updated_at": now}},
        )


def _compact_order(db: Database, competition_id: str) -> None:
    ids = [
        d["_id"]
        for d in db["problems"].find({"competition_id": competition_id}, {"_id": 1}).sort("order_index", ASCENDING)
    ]
    _apply_order(db, competition_id, ids)


def reorder_problems(
    db: Database,
    *,
    competition_id: str,
    payload: ProblemReorder,
    actor: UserPublic,
    ip_address: Optional[str] = None,
) -> list[ProblemAdmin]:
    comp = get_competition_doc_or_404(db, competition_id)
    _assert_structure_editable(comp)

    current = {str(d["_id"]): d["_id"] for d in db["problems"].find({"competition_id": competition_id}, {"_id": 1})}
    if set(payload.problem_ids) != set(current):
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Reorder must list every problem in this competition exactly once.",
        )

    _apply_order(db, competition_id, [current[pid] for pid in payload.problem_ids])
    record_audit_event(
        db,
        action="PROBLEMS_REORDERED",
        actor_id=actor.id,
        actor_role=actor.role.value,
        target_type="competition",
        target_id=competition_id,
        details={"order": payload.problem_ids},
        ip_address=ip_address,
    )
    return list_problems_admin(db, competition_id=competition_id)
