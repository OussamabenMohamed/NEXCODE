"""Authentication and profile REST endpoints."""

from fastapi import APIRouter, Depends, Request, status
from pymongo.database import Database

from app.api.deps import AuthContext, get_auth_context, get_client_ip, get_current_user, get_db
from app.core.config import Settings, get_settings
from app.core.security import limiter
from app.models.user import AuthResponse, LoginRequest, ProfileUpdateRequest, RegisterRequest, UserPublic
from app.services.auth_service import (
    authenticate_user,
    register_participant,
    revoke_token,
    update_own_profile,
)

router = APIRouter(prefix="/api/v1/auth", tags=["auth"])


@router.post("/register", response_model=AuthResponse, status_code=status.HTTP_201_CREATED)
@limiter.limit(get_settings().rate_limit_auth)
def register(
    request: Request,
    payload: RegisterRequest,
    db: Database = Depends(get_db),
    settings: Settings = Depends(get_settings),
):
    """Register a new university participant account."""
    user, token, expires_at = register_participant(
        db,
        payload,
        settings=settings,
        ip_address=get_client_ip(request),
    )
    return AuthResponse(access_token=token, expires_at=expires_at, user=user)


@router.post("/login", response_model=AuthResponse)
@limiter.limit(get_settings().rate_limit_auth)
def login(
    request: Request,
    payload: LoginRequest,
    db: Database = Depends(get_db),
    settings: Settings = Depends(get_settings),
):
    """Authenticate with email or username and return a JWT access token."""
    user, token, expires_at = authenticate_user(
        db,
        payload,
        settings=settings,
        ip_address=get_client_ip(request),
    )
    return AuthResponse(access_token=token, expires_at=expires_at, user=user)


@router.post("/logout", status_code=status.HTTP_200_OK)
def logout(
    request: Request,
    auth: AuthContext = Depends(get_auth_context),
    db: Database = Depends(get_db),
):
    """Revoke the current JWT access token."""
    revoke_token(
        db,
        jti=auth.jti,
        user_id=auth.user.id,
        role=auth.user.role.value,
        exp_timestamp=auth.exp,
        ip_address=get_client_ip(request),
    )
    return {"message": "Logged out successfully."}


@router.get("/me", response_model=UserPublic)
def get_me(current_user: UserPublic = Depends(get_current_user)):
    """Return the authenticated user's profile."""
    return current_user


@router.patch("/me", response_model=UserPublic)
def update_me(
    payload: ProfileUpdateRequest,
    current_user: UserPublic = Depends(get_current_user),
    db: Database = Depends(get_db),
):
    """Update safe profile fields for the authenticated user."""
    return update_own_profile(db, user_id=current_user.id, payload=payload)
