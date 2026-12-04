"""Staff-only problem management endpoints (ADMIN or ORGANIZER).

These are the ONLY endpoints that return hidden tests.
"""

from fastapi import APIRouter, Depends, Request, Response, status
from pymongo.database import Database

from app.api.deps import get_client_ip, get_db, require_roles
from app.models.problem import (
    ProblemAdmin,
    ProblemAdminList,
    ProblemCreate,
    ProblemReorder,
    ProblemUpdate,
)
from app.models.user import UserPublic, UserRole
from app.services import problem_service

router = APIRouter(prefix="/api/v1/admin/competitions/{competition_id}/problems", tags=["admin-problems"])
staff_only = require_roles(UserRole.ADMIN, UserRole.ORGANIZER)


@router.get("", response_model=ProblemAdminList)
def list_problems(competition_id: str, _s: UserPublic = Depends(staff_only), db: Database = Depends(get_db)):
    """List every problem (drafts included) in organizer order."""
    items = problem_service.list_problems_admin(db, competition_id=competition_id)
    return ProblemAdminList(items=items, total=len(items))


@router.post("", response_model=ProblemAdmin, status_code=status.HTTP_201_CREATED)
def create_problem(
    competition_id: str,
    payload: ProblemCreate,
    request: Request,
    staff: UserPublic = Depends(staff_only),
    db: Database = Depends(get_db),
):
    """Create a problem; appended to the end unless ``order_index`` is given."""
    return problem_service.create_problem(
        db, competition_id=competition_id, payload=payload, actor=staff, ip_address=get_client_ip(request)
    )


@router.put("/order", response_model=ProblemAdminList)
def reorder_problems(
    competition_id: str,
    payload: ProblemReorder,
    request: Request,
    staff: UserPublic = Depends(staff_only),
    db: Database = Depends(get_db),
):
    """Replace the problem order. Must list every problem id exactly once."""
    items = problem_service.reorder_problems(
        db, competition_id=competition_id, payload=payload, actor=staff, ip_address=get_client_ip(request)
    )
    return ProblemAdminList(items=items, total=len(items))


@router.get("/{problem_id}", response_model=ProblemAdmin)
def get_problem(
    competition_id: str, problem_id: str, _s: UserPublic = Depends(staff_only), db: Database = Depends(get_db)
):
    return problem_service.get_problem_admin(db, competition_id=competition_id, problem_id=problem_id)


@router.patch("/{problem_id}", response_model=ProblemAdmin)
def update_problem(
    competition_id: str,
    problem_id: str,
    payload: ProblemUpdate,
    request: Request,
    staff: UserPublic = Depends(staff_only),
    db: Database = Depends(get_db),
):
    return problem_service.update_problem(
        db,
        competition_id=competition_id,
        problem_id=problem_id,
        payload=payload,
        actor=staff,
        ip_address=get_client_ip(request),
    )


@router.delete("/{problem_id}", status_code=status.HTTP_204_NO_CONTENT, response_class=Response)
def delete_problem(
    competition_id: str,
    problem_id: str,
    request: Request,
    staff: UserPublic = Depends(staff_only),
    db: Database = Depends(get_db),
):
    problem_service.delete_problem(
        db, competition_id=competition_id, problem_id=problem_id, actor=staff, ip_address=get_client_ip(request)
    )
    return Response(status_code=status.HTTP_204_NO_CONTENT)
