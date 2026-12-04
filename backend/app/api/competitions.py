"""Participant-facing competition and registration REST endpoints."""

from fastapi import APIRouter, Depends, Request, status
from pymongo.database import Database

from app.api.deps import get_client_ip, get_current_user, get_db, get_optional_user
from app.models.competition import (
    CompetitionListResponse,
    CompetitionPublic,
    RegistrationPublic,
)
from app.models.user import UserPublic
from app.services.competition_service import (
    get_competition_detail,
    list_competitions,
    register_for_competition,
    start_participant_session,
)

router = APIRouter(prefix="/api/v1/competitions", tags=["competitions"])


@router.get("", response_model=CompetitionListResponse)
def get_published_competitions(
    current_user: UserPublic | None = Depends(get_optional_user),
    db: Database = Depends(get_db),
):
    """List published, live, and ended competitions."""
    items = list_competitions(
        db,
        published_only=True,
        user_id=current_user.id if current_user else None,
    )
    return CompetitionListResponse(items=items, total=len(items))


@router.get("/{competition_id}", response_model=CompetitionPublic)
def get_competition(
    competition_id: str,
    current_user: UserPublic | None = Depends(get_optional_user),
    db: Database = Depends(get_db),
):
    """Fetch a published competition and current participant registration if signed in."""
    return get_competition_detail(
        db,
        competition_id=competition_id,
        user_id=current_user.id if current_user else None,
        require_published=True,
    )


@router.post("/{competition_id}/register", response_model=RegistrationPublic, status_code=status.HTTP_201_CREATED)
def register_competition(
    competition_id: str,
    request: Request,
    current_user: UserPublic = Depends(get_current_user),
    db: Database = Depends(get_db),
):
    """Register the authenticated user for a published competition."""
    return register_for_competition(
        db,
        competition_id=competition_id,
        user=current_user,
        ip_address=get_client_ip(request),
    )


@router.post("/{competition_id}/start", response_model=RegistrationPublic)
def start_competition_session(
    competition_id: str,
    request: Request,
    current_user: UserPublic = Depends(get_current_user),
    db: Database = Depends(get_db),
):
    """Start or resume the authenticated participant's 90-minute competition timer."""
    return start_participant_session(
        db,
        competition_id=competition_id,
        user=current_user,
        ip_address=get_client_ip(request),
    )
