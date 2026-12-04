"""Admin and organizer user management REST endpoints."""

from typing import Optional

from fastapi import APIRouter, Depends, HTTPException, Query, Request, status
from pymongo.database import Database

from app.api.deps import get_client_ip, get_db, require_roles
from app.models.user import (
    AdminUserRoleUpdate,
    AdminUserStatusUpdate,
    UserListResponse,
    UserPublic,
    UserRole,
)
from app.services.auth_service import (
    list_users,
    parse_object_id,
    serialize_user,
    set_user_active_status,
    set_user_role,
)

router = APIRouter(prefix="/api/v1/admin/users", tags=["admin-users"])


@router.get("", response_model=UserListResponse)
def admin_list_users(
    search: Optional[str] = Query(default=None, max_length=120),
    role: Optional[UserRole] = Query(default=None),
    is_active: Optional[bool] = Query(default=None),
    skip: int = Query(default=0, ge=0),
    limit: int = Query(default=50, ge=1, le=200),
    _staff: UserPublic = Depends(require_roles(UserRole.ADMIN, UserRole.ORGANIZER)),
    db: Database = Depends(get_db),
):
    """List and search registered accounts (ADMIN or ORGANIZER)."""
    items, total = list_users(
        db,
        search=search,
        role=role,
        is_active=is_active,
        skip=skip,
        limit=limit,
    )
    return UserListResponse(items=items, total=total)


@router.get("/{user_id}", response_model=UserPublic)
def admin_get_user(
    user_id: str,
    _staff: UserPublic = Depends(require_roles(UserRole.ADMIN, UserRole.ORGANIZER)),
    db: Database = Depends(get_db),
):
    """Inspect a user profile by ID (ADMIN or ORGANIZER)."""
    doc = db["users"].find_one({"_id": parse_object_id(user_id)})
    if not doc:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="User not found")
    return serialize_user(doc)


@router.patch("/{user_id}/status", response_model=UserPublic)
def admin_update_user_status(
    user_id: str,
    payload: AdminUserStatusUpdate,
    request: Request,
    admin: UserPublic = Depends(require_roles(UserRole.ADMIN)),
    db: Database = Depends(get_db),
):
    """Activate or deactivate a user account (ADMIN only)."""
    return set_user_active_status(
        db,
        target_user_id=user_id,
        is_active=payload.is_active,
        actor=admin,
        ip_address=get_client_ip(request),
    )


@router.patch("/{user_id}/role", response_model=UserPublic)
def admin_update_user_role(
    user_id: str,
    payload: AdminUserRoleUpdate,
    request: Request,
    admin: UserPublic = Depends(require_roles(UserRole.ADMIN)),
    db: Database = Depends(get_db),
):
    """Assign a role such as ORGANIZER or PARTICIPANT (ADMIN only)."""
    return set_user_role(
        db,
        target_user_id=user_id,
        new_role=payload.role,
        actor=admin,
        ip_address=get_client_ip(request),
    )
