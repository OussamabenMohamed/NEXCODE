"""Competition lifecycle, registration, and 90-minute timer service."""

from __future__ import annotations

from datetime import datetime, timedelta, timezone
from typing import Any, Optional

from bson import ObjectId
from fastapi import HTTPException, status
from pymongo import ASCENDING, DESCENDING, ReturnDocument
from pymongo.database import Database
from pymongo.errors import DuplicateKeyError

from app.core.security import utc_now
from app.models.competition import (
    CompetitionCreate,
    CompetitionPublic,
    CompetitionStatus,
    CompetitionUpdate,
    RegistrationAdminItem,
    RegistrationPublic,
    RegistrationStatus,
)
from app.models.user import UserPublic
from app.services.audit_service import record_audit_event
from app.services.auth_service import parse_object_id


def _ensure_utc(dt: Optional[datetime]) -> Optional[datetime]:
    if dt is None:
        return None
    if dt.tzinfo is None:
        return dt.replace(tzinfo=timezone.utc)
    return dt.astimezone(timezone.utc)


def compute_remaining_seconds(
    registration_doc: dict[str, Any],
    *,
    now: Optional[datetime] = None,
) -> Optional[int]:
    """Calculate remaining seconds from server-stored ends_at."""
    ends_at = _ensure_utc(registration_doc.get("ends_at"))
    if ends_at is None:
        return None
    current = now or utc_now()
    return max(0, int((ends_at - current).total_seconds()))


def serialize_registration(
    doc: dict[str, Any],
    *,
    now: Optional[datetime] = None,
) -> RegistrationPublic:
    """Map a registration document into RegistrationPublic with live remaining time."""
    current = now or utc_now()
    remaining = compute_remaining_seconds(doc, now=current)
    reg_status = RegistrationStatus(doc["status"])
    if reg_status == RegistrationStatus.IN_PROGRESS and remaining == 0:
        reg_status = RegistrationStatus.COMPLETED

    return RegistrationPublic(
        id=str(doc["_id"]),
        competition_id=doc["competition_id"],
        user_id=doc["user_id"],
        status=reg_status,
        started_at=_ensure_utc(doc.get("started_at")),
        ends_at=_ensure_utc(doc.get("ends_at")),
        remaining_seconds=remaining,
        current_problem_index=int(doc.get("current_problem_index", 0)),
        ai_warnings=int(doc.get("ai_warnings", 0)),
        is_banned=bool(doc.get("banned_at")),
        banned_at=_ensure_utc(doc.get("banned_at")),
        ban_reason=str(doc.get("ban_reason", "")),
        registered_at=_ensure_utc(doc["registered_at"]) or current,
    )


def serialize_competition(
    doc: dict[str, Any],
    *,
    registration_count: int = 0,
    my_registration: Optional[RegistrationPublic] = None,
) -> CompetitionPublic:
    """Map a competition MongoDB document into CompetitionPublic."""
    return CompetitionPublic(
        id=str(doc["_id"]),
        title=doc["title"],
        slug=doc["slug"],
        description=doc["description"],
        rules=doc["rules"],
        start_time=_ensure_utc(doc["start_time"]) or utc_now(),
        duration_minutes=int(doc["duration_minutes"]),
        problem_duration_seconds=int(doc["problem_duration_seconds"]),
        status=CompetitionStatus(doc["status"]),
        is_published=bool(doc.get("is_published", False)),
        registration_count=registration_count,
        my_registration=my_registration,
        integrity=doc.get("integrity") or {},
        created_at=_ensure_utc(doc["created_at"]) or utc_now(),
        updated_at=_ensure_utc(doc["updated_at"]) or utc_now(),
    )


def get_competition_doc_or_404(db: Database, competition_id: str) -> dict[str, Any]:
    """Fetch a competition by ID or raise HTTP 404."""
    doc = db["competitions"].find_one({"_id": parse_object_id(competition_id)})
    if not doc:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Competition not found.")
    return doc


def create_competition(
    db: Database,
    *,
    payload: CompetitionCreate,
    actor: UserPublic,
    ip_address: Optional[str] = None,
) -> CompetitionPublic:
    """Create a new competition that is immediately visible to participants."""
    now = utc_now()
    doc = {
        "title": payload.title,
        "slug": payload.slug,
        "description": payload.description,
        "rules": payload.rules,
        "start_time": _ensure_utc(payload.start_time),
        "duration_minutes": payload.duration_minutes,
        "problem_duration_seconds": payload.problem_duration_seconds,
        "status": CompetitionStatus.PUBLISHED.value,
        "is_published": True,
        "created_by": actor.id,
        "created_at": now,
        "updated_at": now,
    }
    try:
        res = db["competitions"].insert_one(doc)
    except DuplicateKeyError as exc:
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail="A competition with this slug already exists.",
        ) from exc

    doc["_id"] = res.inserted_id
    record_audit_event(
        db,
        action="COMPETITION_CREATED",
        actor_id=actor.id,
        actor_role=actor.role.value,
        target_type="competition",
        target_id=str(res.inserted_id),
        details={"slug": payload.slug, "title": payload.title},
        ip_address=ip_address,
    )
    return serialize_competition(doc, registration_count=0)


def update_competition(
    db: Database,
    *,
    competition_id: str,
    payload: CompetitionUpdate,
    actor: UserPublic,
    ip_address: Optional[str] = None,
) -> CompetitionPublic:
    """Update editable fields of a competition."""
    existing = get_competition_doc_or_404(db, competition_id)
    updates: dict[str, Any] = {}
    if payload.title is not None:
        updates["title"] = payload.title
    if payload.description is not None:
        updates["description"] = payload.description
    if payload.rules is not None:
        updates["rules"] = payload.rules
    if payload.start_time is not None:
        updates["start_time"] = _ensure_utc(payload.start_time)
    if payload.duration_minutes is not None:
        if existing["status"] == CompetitionStatus.LIVE.value:
            raise HTTPException(
                status_code=status.HTTP_400_BAD_REQUEST,
                detail="Cannot change duration while competition is LIVE.",
            )
        updates["duration_minutes"] = payload.duration_minutes
    if payload.problem_duration_seconds is not None:
        updates["problem_duration_seconds"] = payload.problem_duration_seconds

    if not updates:
        reg_count = db["registrations"].count_documents({"competition_id": competition_id})
        return serialize_competition(existing, registration_count=reg_count)

    updates["updated_at"] = utc_now()
    updated = db["competitions"].find_one_and_update(
        {"_id": existing["_id"]},
        {"$set": updates},
        return_document=ReturnDocument.AFTER,
    )
    record_audit_event(
        db,
        action="COMPETITION_UPDATED",
        actor_id=actor.id,
        actor_role=actor.role.value,
        target_type="competition",
        target_id=competition_id,
        details={"fields": sorted(updates.keys())},
        ip_address=ip_address,
    )
    reg_count = db["registrations"].count_documents({"competition_id": competition_id})
    return serialize_competition(updated or existing, registration_count=reg_count)


def set_competition_publication(
    db: Database,
    *,
    competition_id: str,
    publish: bool,
    actor: UserPublic,
    ip_address: Optional[str] = None,
) -> CompetitionPublic:
    """Publish or unpublish a competition."""
    existing = get_competition_doc_or_404(db, competition_id)
    if not publish and existing["status"] == CompetitionStatus.LIVE.value:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="End the live competition before unpublishing it.",
        )

    next_status = existing["status"]
    if publish and existing["status"] == CompetitionStatus.DRAFT.value:
        next_status = CompetitionStatus.PUBLISHED.value
    elif not publish and existing["status"] == CompetitionStatus.PUBLISHED.value:
        next_status = CompetitionStatus.DRAFT.value

    updated = db["competitions"].find_one_and_update(
        {"_id": existing["_id"]},
        {
            "$set": {
                "is_published": publish,
                "status": next_status,
                "updated_at": utc_now(),
            }
        },
        return_document=ReturnDocument.AFTER,
    )
    record_audit_event(
        db,
        action="COMPETITION_PUBLISHED" if publish else "COMPETITION_UNPUBLISHED",
        actor_id=actor.id,
        actor_role=actor.role.value,
        target_type="competition",
        target_id=competition_id,
        ip_address=ip_address,
    )
    reg_count = db["registrations"].count_documents({"competition_id": competition_id})
    return serialize_competition(updated or existing, registration_count=reg_count)


def transition_competition_state(
    db: Database,
    *,
    competition_id: str,
    target_status: CompetitionStatus,
    actor: UserPublic,
    ip_address: Optional[str] = None,
) -> CompetitionPublic:
    """Start (LIVE) or end (ENDED) a competition."""
    existing = get_competition_doc_or_404(db, competition_id)
    current = CompetitionStatus(existing["status"])

    if target_status == CompetitionStatus.LIVE:
        if current == CompetitionStatus.ENDED:
            raise HTTPException(
                status_code=status.HTTP_400_BAD_REQUEST,
                detail="Ended competitions cannot be restarted.",
            )
        updates = {
            "status": CompetitionStatus.LIVE.value,
            "is_published": True,
            "updated_at": utc_now(),
        }
        action = "COMPETITION_STARTED"
    elif target_status == CompetitionStatus.ENDED:
        updates = {
            "status": CompetitionStatus.ENDED.value,
            "updated_at": utc_now(),
        }
        action = "COMPETITION_ENDED"
    else:
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail="Unsupported state transition.")

    updated = db["competitions"].find_one_and_update(
        {"_id": existing["_id"]},
        {"$set": updates},
        return_document=ReturnDocument.AFTER,
    )
    record_audit_event(
        db,
        action=action,
        actor_id=actor.id,
        actor_role=actor.role.value,
        target_type="competition",
        target_id=competition_id,
        ip_address=ip_address,
    )
    reg_count = db["registrations"].count_documents({"competition_id": competition_id})
    return serialize_competition(updated or existing, registration_count=reg_count)


def delete_competition(
    db: Database,
    *,
    competition_id: str,
    actor: UserPublic,
    ip_address: Optional[str] = None,
) -> dict[str, int]:
    """Permanently delete a competition and every record that belongs to it.

    Live competitions must be ended first so a contest is never destroyed while
    participants are still working. Audit logs are intentionally kept.
    """
    existing = get_competition_doc_or_404(db, competition_id)
    if existing["status"] == CompetitionStatus.LIVE.value:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="End the live competition before deleting it.",
        )

    removed: dict[str, int] = {}
    for collection in (
        "problems",
        "registrations",
        "submissions",
        "participant_progress",
        "leaderboard",
        "anti_cheat_events",
        "participant_devices",
    ):
        removed[collection] = db[collection].delete_many({"competition_id": competition_id}).deleted_count

    db["competitions"].delete_one({"_id": existing["_id"]})
    record_audit_event(
        db,
        action="COMPETITION_DELETED",
        actor_id=actor.id,
        actor_role=actor.role.value,
        target_type="competition",
        target_id=competition_id,
        details={"title": existing["title"], "slug": existing["slug"], "removed": removed},
        ip_address=ip_address,
    )
    return removed


def list_competitions(
    db: Database,
    *,
    published_only: bool,
    user_id: Optional[str] = None,
) -> list[CompetitionPublic]:
    """List competitions, attaching registration counts and user registration state."""
    query: dict[str, Any] = {"is_published": True} if published_only else {}
    docs = list(db["competitions"].find(query).sort("start_time", DESCENDING))
    if not docs:
        return []

    comp_ids = [str(d["_id"]) for d in docs]
    counts_cursor = db["registrations"].aggregate(
        [
            {"$match": {"competition_id": {"$in": comp_ids}}},
            {"$group": {"_id": "$competition_id", "count": {"$sum": 1}}},
        ]
    )
    counts_map = {item["_id"]: int(item["count"]) for item in counts_cursor}

    reg_map: dict[str, RegistrationPublic] = {}
    if user_id:
        now = utc_now()
        for reg in db["registrations"].find({"competition_id": {"$in": comp_ids}, "user_id": user_id}):
            reg_map[reg["competition_id"]] = serialize_registration(reg, now=now)

    return [
        serialize_competition(
            doc,
            registration_count=counts_map.get(str(doc["_id"]), 0),
            my_registration=reg_map.get(str(doc["_id"])),
        )
        for doc in docs
    ]


def get_competition_detail(
    db: Database,
    *,
    competition_id: str,
    user_id: Optional[str] = None,
    require_published: bool = True,
) -> CompetitionPublic:
    """Return competition details, hiding unpublished drafts from participants."""
    doc = get_competition_doc_or_404(db, competition_id)
    if require_published and not doc.get("is_published", False):
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Competition not found.")

    reg_count = db["registrations"].count_documents({"competition_id": competition_id})
    my_reg: Optional[RegistrationPublic] = None
    if user_id:
        reg_doc = db["registrations"].find_one({"competition_id": competition_id, "user_id": user_id})
        if reg_doc:
            my_reg = serialize_registration(reg_doc)
    return serialize_competition(doc, registration_count=reg_count, my_registration=my_reg)


def register_for_competition(
    db: Database,
    *,
    competition_id: str,
    user: UserPublic,
    ip_address: Optional[str] = None,
) -> RegistrationPublic:
    """Enroll a participant in a published or live competition."""
    comp = get_competition_doc_or_404(db, competition_id)
    if not comp.get("is_published", False):
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Cannot register for an unpublished competition.",
        )
    if comp["status"] == CompetitionStatus.ENDED.value:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="This competition has already ended.",
        )

    existing = db["registrations"].find_one({"competition_id": competition_id, "user_id": user.id})
    if existing:
        return serialize_registration(existing)

    now = utc_now()
    reg_doc = {
        "competition_id": competition_id,
        "user_id": user.id,
        "status": RegistrationStatus.REGISTERED.value,
        "started_at": None,
        "ends_at": None,
        "current_problem_index": 0,
        "registered_at": now,
    }
    try:
        res = db["registrations"].insert_one(reg_doc)
        reg_doc["_id"] = res.inserted_id
    except DuplicateKeyError:
        fetched = db["registrations"].find_one({"competition_id": competition_id, "user_id": user.id})
        assert fetched is not None
        return serialize_registration(fetched)

    record_audit_event(
        db,
        action="COMPETITION_REGISTERED",
        actor_id=user.id,
        actor_role=user.role.value,
        target_type="competition",
        target_id=competition_id,
        ip_address=ip_address,
    )
    return serialize_registration(reg_doc)


def start_participant_session(
    db: Database,
    *,
    competition_id: str,
    user: UserPublic,
    ip_address: Optional[str] = None,
) -> RegistrationPublic:
    """Start or resume a participant's server-authoritative 90-minute contest timer."""
    comp = get_competition_doc_or_404(db, competition_id)
    if comp["status"] != CompetitionStatus.LIVE.value:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Competition is not live yet.",
        )

    existing = db["registrations"].find_one({"competition_id": competition_id, "user_id": user.id})
    if not existing:
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Register for the competition before starting.",
        )
    if existing.get("banned_at"):
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="You are banned from this competition after repeated AI watermark warnings.",
        )

    now = utc_now()
    if existing["status"] == RegistrationStatus.REGISTERED.value:
        duration_mins = int(comp.get("duration_minutes", 90))
        ends_at = now + timedelta(minutes=duration_mins)
        updated = db["registrations"].find_one_and_update(
            {
                "_id": existing["_id"],
                "status": RegistrationStatus.REGISTERED.value,
            },
            {
                "$set": {
                    "status": RegistrationStatus.IN_PROGRESS.value,
                    "started_at": now,
                    "ends_at": ends_at,
                }
            },
            return_document=ReturnDocument.AFTER,
        )
        if updated is None:
            # Concurrent start call succeeded first; re-read authoritative timestamps
            updated = db["registrations"].find_one({"_id": existing["_id"]})
            assert updated is not None
        else:
            db["leaderboard"].update_one(
                {"competition_id": competition_id, "user_id": user.id},
                {
                    "$setOnInsert": {
                        "competition_id": competition_id,
                        "user_id": user.id,
                        "username": user.username,
                        "total_score": 0,
                        "solved_count": 0,
                        "last_score_at": now,
                        "updated_at": now,
                    }
                },
                upsert=True,
            )
            record_audit_event(
                db,
                action="COMPETITION_SESSION_STARTED",
                actor_id=user.id,
                actor_role=user.role.value,
                target_type="competition",
                target_id=competition_id,
                ip_address=ip_address,
            )
        return serialize_registration(updated, now=now)

    # Already IN_PROGRESS or COMPLETED: return server-authoritative timestamps unchanged
    remaining = compute_remaining_seconds(existing, now=now)
    if existing["status"] == RegistrationStatus.IN_PROGRESS.value and remaining == 0:
        completed = db["registrations"].find_one_and_update(
            {"_id": existing["_id"], "status": RegistrationStatus.IN_PROGRESS.value},
            {"$set": {"status": RegistrationStatus.COMPLETED.value}},
            return_document=ReturnDocument.AFTER,
        )
        return serialize_registration(completed or existing, now=now)

    return serialize_registration(existing, now=now)


def list_competition_registrations(
    db: Database,
    *,
    competition_id: str,
) -> list[RegistrationAdminItem]:
    """Return all participant registrations for a competition with user info."""
    get_competition_doc_or_404(db, competition_id)
    regs = list(
        db["registrations"]
        .find({"competition_id": competition_id})
        .sort("registered_at", ASCENDING)
    )
    if not regs:
        return []

    user_oids = [ObjectId(r["user_id"]) for r in regs if ObjectId.is_valid(r["user_id"])]
    users_by_id = {
        str(u["_id"]): u
        for u in db["users"].find({"_id": {"$in": user_oids}})
    }
    now = utc_now()
    items: list[RegistrationAdminItem] = []
    for reg in regs:
        base = serialize_registration(reg, now=now)
        u = users_by_id.get(reg["user_id"], {})
        items.append(
            RegistrationAdminItem(
                **base.model_dump(),
                username=u.get("username", "unknown"),
                full_name=u.get("full_name", "Unknown User"),
                email=u.get("email", ""),
                university=u.get("university", ""),
                class_name=u.get("class_name", ""),
            )
        )
    return items
