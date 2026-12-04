"""Submission endpoints (participants) and submission review (staff)."""

from typing import Optional

from fastapi import APIRouter, BackgroundTasks, Depends, Query, Request, status
from pymongo.database import Database

from app.api.deps import get_client_ip, get_current_user, get_db, require_roles
from app.core.config import get_settings
from app.core.security import limiter
from app.models.submission import (
    SubmissionAdminList,
    SubmissionCreate,
    SubmissionDetail,
    SubmissionList,
    SubmissionPublic,
)
from app.models.user import UserPublic, UserRole
from app.services import submission_service
from app.services.judge_client import JudgeClient, get_judge_client

router = APIRouter(tags=["submissions"])


def get_submission_precheck():
    """Anti-cheat gate run before a submission is stored (overridden in Phase 9 wiring)."""
    from app.services.integrity_service import submission_precheck

    return submission_precheck


@router.post(
    "/api/v1/competitions/{competition_id}/submissions",
    response_model=SubmissionPublic,
    status_code=status.HTTP_202_ACCEPTED,
)
@limiter.limit(get_settings().rate_limit_submit)
def submit_code(
    competition_id: str,
    payload: SubmissionCreate,
    request: Request,
    background: BackgroundTasks,
    current_user: UserPublic = Depends(get_current_user),
    db: Database = Depends(get_db),
    judge: JudgeClient = Depends(get_judge_client),
    precheck=Depends(get_submission_precheck),
):
    """Store the submission and judge it in the background. Poll the returned id for the verdict."""
    doc = submission_service.create_submission(
        db,
        competition_id=competition_id,
        payload=payload,
        user=current_user,
        ip_address=get_client_ip(request),
        precheck=precheck,
    )
    background.add_task(submission_service.process_submission, db, doc["_id"], judge)
    return submission_service._serialize(doc)


@router.get("/api/v1/competitions/{competition_id}/submissions", response_model=SubmissionList)
def my_submissions(
    competition_id: str,
    problem_id: Optional[str] = Query(default=None, max_length=64),
    current_user: UserPublic = Depends(get_current_user),
    db: Database = Depends(get_db),
):
    items = submission_service.list_my_submissions(
        db, competition_id=competition_id, user=current_user, problem_id=problem_id
    )
    return SubmissionList(items=items, total=len(items))


@router.get("/api/v1/competitions/{competition_id}/submissions/{submission_id}", response_model=SubmissionDetail)
def my_submission(
    competition_id: str,
    submission_id: str,
    current_user: UserPublic = Depends(get_current_user),
    db: Database = Depends(get_db),
):
    return submission_service.get_my_submission(
        db, competition_id=competition_id, submission_id=submission_id, user=current_user
    )


@router.get("/api/v1/admin/competitions/{competition_id}/submissions", response_model=SubmissionAdminList)
def staff_submissions(
    competition_id: str,
    user_id: Optional[str] = Query(default=None, max_length=64),
    status_filter: Optional[str] = Query(default=None, alias="status", max_length=40),
    _staff: UserPublic = Depends(require_roles(UserRole.ADMIN, UserRole.ORGANIZER)),
    db: Database = Depends(get_db),
):
    items = submission_service.list_submissions_admin(
        db, competition_id=competition_id, user_id=user_id, status_filter=status_filter
    )
    return SubmissionAdminList(items=items, total=len(items))
