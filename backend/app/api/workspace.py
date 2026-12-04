"""Participant competition workspace endpoints.

There is intentionally no "list problems" or "open problem N" endpoint for
participants: the server decides which single problem is visible.
"""

from fastapi import APIRouter, Depends
from pymongo.database import Database

from app.api.deps import get_current_user, get_db
from app.models.problem import ProblemParticipantView, WorkspaceResponse
from app.models.user import UserPublic
from app.services.progress_service import get_problem_for_participant, get_workspace

router = APIRouter(prefix="/api/v1/competitions/{competition_id}", tags=["workspace"])


@router.get("/workspace", response_model=WorkspaceResponse)
def read_workspace(
    competition_id: str,
    current_user: UserPublic = Depends(get_current_user),
    db: Database = Depends(get_db),
):
    """Return the participant's current problem, timers, and available points.

    The first call for a problem starts its five-minute timer; later calls
    (refresh, re-login, reconnect) return the same stored timestamps.
    """
    return get_workspace(db, competition_id=competition_id, user=current_user)


@router.get("/problems/{problem_id}", response_model=ProblemParticipantView)
def read_current_problem(
    competition_id: str,
    problem_id: str,
    current_user: UserPublic = Depends(get_current_user),
    db: Database = Depends(get_db),
):
    """Fetch a problem by id. Returns 403 for anything except the current problem."""
    return get_problem_for_participant(db, competition_id=competition_id, problem_id=problem_id, user=current_user)
