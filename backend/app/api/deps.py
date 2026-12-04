"""Shared FastAPI dependencies for database access, authentication, and RBAC."""

from dataclasses import dataclass
from typing import Callable

import jwt
from fastapi import Depends, HTTPException, Request, status
from fastapi.security import HTTPAuthorizationCredentials, HTTPBearer
from pymongo.database import Database

from app.core.config import Settings, get_settings
from app.core.database import get_database
from app.core.security import decode_access_token
from app.models.user import UserPublic, UserRole
from app.services.auth_service import parse_object_id, serialize_user

bearer_scheme = HTTPBearer(auto_error=False)


@dataclass
class AuthContext:
    """Authenticated user plus decoded JWT claims."""

    user: UserPublic
    jti: str
    exp: int


def get_db() -> Database:
    """FastAPI dependency returning the MongoDB database."""
    return get_database(get_settings())


def get_client_ip(request: Request) -> str:
    """Extract client IP safely for rate limiting and audit logs."""
    if request.client and request.client.host:
        return request.client.host
    return "unknown"


def get_auth_context(
    credentials: HTTPAuthorizationCredentials | None = Depends(bearer_scheme),
    db: Database = Depends(get_db),
    settings: Settings = Depends(get_settings),
) -> AuthContext:
    """Validate Bearer JWT, check revocation, and load active user."""
    if credentials is None or credentials.scheme.lower() != "bearer":
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Authentication credentials were not provided.",
            headers={"WWW-Authenticate": "Bearer"},
        )

    try:
        payload = decode_access_token(credentials.credentials, settings=settings)
    except jwt.ExpiredSignatureError as exc:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Token has expired.",
            headers={"WWW-Authenticate": "Bearer"},
        ) from exc
    except jwt.InvalidTokenError as exc:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Invalid authentication token.",
            headers={"WWW-Authenticate": "Bearer"},
        ) from exc

    jti = str(payload["jti"])
    if db["revoked_tokens"].find_one({"jti": jti}, {"_id": 1}):
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Token has been revoked.",
            headers={"WWW-Authenticate": "Bearer"},
        )

    user_oid = parse_object_id(str(payload["sub"]))
    user_doc = db["users"].find_one({"_id": user_oid})
    if not user_doc:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="User account not found.",
            headers={"WWW-Authenticate": "Bearer"},
        )

    if not user_doc.get("is_active", True):
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Account is deactivated.",
        )

    return AuthContext(
        user=serialize_user(user_doc),
        jti=jti,
        exp=int(payload["exp"]),
    )


def get_current_user(auth: AuthContext = Depends(get_auth_context)) -> UserPublic:
    """Return the authenticated UserPublic."""
    return auth.user


def get_optional_user(
    credentials: HTTPAuthorizationCredentials | None = Depends(bearer_scheme),
    db: Database = Depends(get_db),
    settings: Settings = Depends(get_settings),
) -> UserPublic | None:
    """Return the authenticated UserPublic when a valid Bearer token is present, else None."""
    if credentials is None or credentials.scheme.lower() != "bearer":
        return None
    try:
        return get_auth_context(credentials=credentials, db=db, settings=settings).user
    except HTTPException:
        return None


def require_roles(*allowed_roles: UserRole) -> Callable[[UserPublic], UserPublic]:
    """Build a dependency enforcing that the current user holds an allowed role."""
    allowed_set = set(allowed_roles)

    def _role_guard(current_user: UserPublic = Depends(get_current_user)) -> UserPublic:
        if current_user.role not in allowed_set:
            raise HTTPException(
                status_code=status.HTTP_403_FORBIDDEN,
                detail="You do not have permission to perform this action.",
            )
        return current_user

    return _role_guard
