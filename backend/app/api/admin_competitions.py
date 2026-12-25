"""Admin and organizer competition management REST endpoints."""

from fastapi import APIRouter, Depends, Request, Response, status
from pymongo.database import Database

from app.api.deps import get_client_ip, get_db, require_roles
from app.models.competition import (
    CompetitionCreate,
    CompetitionListResponse,
    CompetitionPublic,
    CompetitionStatus,
    CompetitionUpdate,
    RegistrationListResponse,
)
from app.models.user import UserPublic, UserRole
from app.services.competition_service import (
    create_competition,
    delete_competition,
    get_competition_detail,
    list_competition_registrations,
    list_competitions,
    set_competition_publication,
    transition_competition_state,
    update_competition,
)

router = APIRouter(prefix="/api/v1/admin/competitions", tags=["admin-competitions"])


@router.get("", response_model=CompetitionListResponse)
def admin_list_competitions(
    _staff: UserPublic = Depends(require_roles(UserRole.ADMIN, UserRole.ORGANIZER)),
    db: Database = Depends(get_db),
):
    """List all competitions including drafts (ADMIN or ORGANIZER)."""
    items = list_competitions(db, published_only=False)
    return CompetitionListResponse(items=items, total=len(items))


@router.post("", response_model=CompetitionPublic, status_code=status.HTTP_201_CREATED)
def admin_create_competition(
    payload: CompetitionCreate,
    request: Request,
    staff: UserPublic = Depends(require_roles(UserRole.ADMIN, UserRole.ORGANIZER)),
    db: Database = Depends(get_db),
):
    """Create a new competition (ADMIN or ORGANIZER)."""
    return create_competition(
        db,
        payload=payload,
        actor=staff,
        ip_address=get_client_ip(request),
    )


@router.get("/{competition_id}", response_model=CompetitionPublic)
def admin_get_competition(
    competition_id: str,
    _staff: UserPublic = Depends(require_roles(UserRole.ADMIN, UserRole.ORGANIZER)),
    db: Database = Depends(get_db),
):
    """Fetch any competition including drafts (ADMIN or ORGANIZER)."""
    return get_competition_detail(db, competition_id=competition_id, require_published=False)


@router.patch("/{competition_id}", response_model=CompetitionPublic)
def admin_update_competition(
    competition_id: str,
    payload: CompetitionUpdate,
    request: Request,
    staff: UserPublic = Depends(require_roles(UserRole.ADMIN, UserRole.ORGANIZER)),
    db: Database = Depends(get_db),
):
    """Update competition metadata or configuration (ADMIN or ORGANIZER)."""
    return update_competition(
        db,
        competition_id=competition_id,
        payload=payload,
        actor=staff,
        ip_address=get_client_ip(request),
    )


@router.delete("/{competition_id}", status_code=status.HTTP_204_NO_CONTENT)
def admin_delete_competition(
    competition_id: str,
    request: Request,
    staff: UserPublic = Depends(require_roles(UserRole.ADMIN, UserRole.ORGANIZER)),
    db: Database = Depends(get_db),
):
    """Delete a competition and all of its problems, registrations, and results."""
    delete_competition(
        db,
        competition_id=competition_id,
        actor=staff,
        ip_address=get_client_ip(request),
    )
    return Response(status_code=status.HTTP_204_NO_CONTENT)


@router.post("/{competition_id}/publish", response_model=CompetitionPublic)
def admin_publish_competition(
    competition_id: str,
    request: Request,
    staff: UserPublic = Depends(require_roles(UserRole.ADMIN, UserRole.ORGANIZER)),
    db: Database = Depends(get_db),
):
    """Publish a competition so participants can see and register for it."""
    return set_competition_publication(
        db,
        competition_id=competition_id,
        publish=True,
        actor=staff,
        ip_address=get_client_ip(request),
    )


@router.post("/{competition_id}/unpublish", response_model=CompetitionPublic)
def admin_unpublish_competition(
    competition_id: str,
    request: Request,
    staff: UserPublic = Depends(require_roles(UserRole.ADMIN, UserRole.ORGANIZER)),
    db: Database = Depends(get_db),
):
    """Unpublish a non-live competition."""
    return set_competition_publication(
        db,
        competition_id=competition_id,
        publish=False,
        actor=staff,
        ip_address=get_client_ip(request),
    )


@router.post("/{competition_id}/start", response_model=CompetitionPublic)
def admin_start_competition(
    competition_id: str,
    request: Request,
    staff: UserPublic = Depends(require_roles(UserRole.ADMIN, UserRole.ORGANIZER)),
    db: Database = Depends(get_db),
):
    """Transition a competition to LIVE status."""
    return transition_competition_state(
        db,
        competition_id=competition_id,
        target_status=CompetitionStatus.LIVE,
        actor=staff,
        ip_address=get_client_ip(request),
    )


@router.post("/{competition_id}/end", response_model=CompetitionPublic)
def admin_end_competition(
    competition_id: str,
    request: Request,
    staff: UserPublic = Depends(require_roles(UserRole.ADMIN, UserRole.ORGANIZER)),
    db: Database = Depends(get_db),
):
    """Transition a competition to ENDED status."""
    return transition_competition_state(
        db,
        competition_id=competition_id,
        target_status=CompetitionStatus.ENDED,
        actor=staff,
        ip_address=get_client_ip(request),
    )


@router.get("/{competition_id}/registrations", response_model=RegistrationListResponse)
def admin_list_registrations(
    competition_id: str,
    _staff: UserPublic = Depends(require_roles(UserRole.ADMIN, UserRole.ORGANIZER)),
    db: Database = Depends(get_db),
):
    """View all participant registrations for a competition."""
    items = list_competition_registrations(db, competition_id=competition_id)
    return RegistrationListResponse(items=items, total=len(items))
