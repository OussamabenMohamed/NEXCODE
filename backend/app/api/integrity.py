"""Integrity telemetry (participants) and anti-cheat review (staff)."""

from typing import Optional

from fastapi import APIRouter, Depends, Query, Request
from pymongo.database import Database

from app.api.deps import get_client_ip, get_current_user, get_db, require_roles
from app.core.security import limiter
from app.models.integrity import (
    ClientEventBatch,
    IntegrityEvent,
    IntegrityEventList,
    IntegritySettings,
    IntegritySummary,
    ReviewUpdate,
)
from app.models.submission import SubmissionAdminItem
from app.models.user import UserPublic, UserRole
from app.services import integrity_service, submission_service
from app.services.auth_service import parse_object_id
from app.services.competition_service import get_competition_doc_or_404

router = APIRouter(tags=["integrity"])
staff_only = require_roles(UserRole.ADMIN, UserRole.ORGANIZER)


@router.post("/api/v1/competitions/{competition_id}/integrity-events")
@limiter.limit("60/minute")
def report_events(
    competition_id: str,
    batch: ClientEventBatch,
    request: Request,
    current_user: UserPublic = Depends(get_current_user),
    db: Database = Depends(get_db),
):
    """Browser telemetry (tab switches, focus loss, fullscreen exits, external pastes)."""
    stored = integrity_service.record_client_events(db, competition_id=competition_id, user=current_user, batch=batch)
    return {"stored": stored}


@router.get("/api/v1/admin/competitions/{competition_id}/integrity", response_model=IntegritySummary)
def integrity_summary(competition_id: str, _s: UserPublic = Depends(staff_only), db: Database = Depends(get_db)):
    items = integrity_service.summarize(db, competition_id=competition_id)
    return IntegritySummary(items=items, total=len(items))


@router.get("/api/v1/admin/competitions/{competition_id}/integrity/events", response_model=IntegrityEventList)
def integrity_events(
    competition_id: str,
    user_id: Optional[str] = Query(default=None, max_length=64),
    _s: UserPublic = Depends(staff_only),
    db: Database = Depends(get_db),
):
    items = integrity_service.list_events(db, competition_id=competition_id, user_id=user_id)
    return IntegrityEventList(items=items, total=len(items))


@router.patch("/api/v1/admin/integrity-events/{event_id}", response_model=IntegrityEvent)
def review_event(
    event_id: str,
    payload: ReviewUpdate,
    request: Request,
    staff: UserPublic = Depends(staff_only),
    db: Database = Depends(get_db),
):
    return integrity_service.review_event(db, event_id=event_id, payload=payload, actor=staff, ip_address=get_client_ip(request))


@router.get("/api/v1/admin/competitions/{competition_id}/integrity/settings", response_model=IntegritySettings)
def read_settings(competition_id: str, _s: UserPublic = Depends(staff_only), db: Database = Depends(get_db)):
    return integrity_service.get_settings_for(get_competition_doc_or_404(db, competition_id))


@router.put("/api/v1/admin/competitions/{competition_id}/integrity/settings", response_model=IntegritySettings)
def write_settings(
    competition_id: str,
    payload: IntegritySettings,
    request: Request,
    staff: UserPublic = Depends(staff_only),
    db: Database = Depends(get_db),
):
    return integrity_service.update_settings(
        db, competition_id=competition_id, payload=payload, actor=staff, ip_address=get_client_ip(request)
    )


@router.get("/api/v1/admin/competitions/{competition_id}/submissions/{submission_id}", response_model=SubmissionAdminItem)
def staff_submission(competition_id: str, submission_id: str, _s: UserPublic = Depends(staff_only), db: Database = Depends(get_db)):
    from fastapi import HTTPException

    doc = db["submissions"].find_one({"_id": parse_object_id(submission_id), "competition_id": competition_id})
    if not doc:
        raise HTTPException(status_code=404, detail="Submission not found.")
    return submission_service._serialize(
        doc, SubmissionAdminItem, source_code=doc["source_code"], user_id=doc["user_id"], username=doc.get("username", "")
    )
