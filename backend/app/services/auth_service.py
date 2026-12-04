"""Authentication, registration, revocation, and user management service."""

from __future__ import annotations

import re
from datetime import datetime, timezone
from typing import Any, Optional

from bson import ObjectId
from bson.errors import InvalidId
from fastapi import HTTPException, status
from pymongo import ASCENDING, ReturnDocument
from pymongo.database import Database
from pymongo.errors import DuplicateKeyError

from app.core.config import Settings
from app.core.security import create_access_token, hash_password, utc_now, verify_password
from app.models.user import (
    LoginRequest,
    ProfileUpdateRequest,
    RegisterRequest,
    UserPublic,
    UserRole,
)
from app.services.audit_service import record_audit_event


def parse_object_id(raw_id: str) -> ObjectId:
    """Convert a string ID to ObjectId or raise HTTP 400."""
    try:
        return ObjectId(raw_id)
    except (InvalidId, TypeError) as exc:
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail="Invalid identifier format") from exc


def serialize_user(doc: dict[str, Any]) -> UserPublic:
    """Map a MongoDB user document into a safe UserPublic model."""
    return UserPublic(
        id=str(doc["_id"]),
        full_name=doc["full_name"],
        username=doc["username"],
        email=doc["email"],
        role=UserRole(doc["role"]),
        university=doc["university"],
        class_name=doc["class_name"],
        is_active=bool(doc.get("is_active", True)),
        created_at=doc["created_at"],
        last_login_at=doc.get("last_login_at"),
    )


def register_participant(
    db: Database,
    payload: RegisterRequest,
    settings: Settings,
    ip_address: Optional[str] = None,
) -> tuple[UserPublic, str, datetime]:
    """Register a new participant account and return (user, token, expires_at)."""
    if len(payload.password) < settings.password_min_length:
        raise HTTPException(
            status_code=status.HTTP_422_UNPROCESSABLE_ENTITY,
            detail=f"Password must be at least {settings.password_min_length} characters long.",
        )

    now = utc_now()
    user_doc = {
        "full_name": payload.full_name,
        "username": payload.username,
        "email": payload.email,
        "password_hash": hash_password(payload.password),
        "role": UserRole.PARTICIPANT.value,
        "university": payload.university,
        "class_name": payload.class_name,
        "is_active": True,
        "created_at": now,
        "updated_at": now,
        "last_login_at": now,
    }

    try:
        result = db["users"].insert_one(user_doc)
    except DuplicateKeyError as exc:
        message = str(exc)
        if "uniq_users_email" in message or "email" in message:
            detail = "An account with this email already exists."
        elif "uniq_users_username" in message or "username" in message:
            detail = "This username is already taken."
        else:
            detail = "Duplicate account detected."
        raise HTTPException(status_code=status.HTTP_409_CONFLICT, detail=detail) from exc

    user_doc["_id"] = result.inserted_id
    user = serialize_user(user_doc)
    token, _jti, expires_at = create_access_token(
        user_id=user.id,
        role=user.role.value,
        username=user.username,
        settings=settings,
    )

    record_audit_event(
        db,
        action="AUTH_REGISTER",
        actor_id=user.id,
        actor_role=user.role.value,
        target_type="user",
        target_id=user.id,
        details={"username": user.username},
        ip_address=ip_address,
    )
    return user, token, expires_at


def authenticate_user(
    db: Database,
    payload: LoginRequest,
    settings: Settings,
    ip_address: Optional[str] = None,
) -> tuple[UserPublic, str, datetime]:
    """Authenticate by email or username and return (user, token, expires_at)."""
    query = {"$or": [{"email": payload.identifier}, {"username": payload.identifier}]}
    user_doc = db["users"].find_one(query)

    if not user_doc or not verify_password(payload.password, user_doc["password_hash"]):
        record_audit_event(
            db,
            action="AUTH_LOGIN_FAILED",
            details={"identifier": payload.identifier},
            ip_address=ip_address,
        )
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Invalid credentials.",
            headers={"WWW-Authenticate": "Bearer"},
        )

    if not user_doc.get("is_active", True):
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Account is deactivated. Contact an administrator.",
        )

    now = utc_now()
    updated = db["users"].find_one_and_update(
        {"_id": user_doc["_id"]},
        {"$set": {"last_login_at": now, "updated_at": now}},
        return_document=ReturnDocument.AFTER,
    )
    user = serialize_user(updated or user_doc)
    token, _jti, expires_at = create_access_token(
        user_id=user.id,
        role=user.role.value,
        username=user.username,
        settings=settings,
    )

    record_audit_event(
        db,
        action="AUTH_LOGIN",
        actor_id=user.id,
        actor_role=user.role.value,
        target_type="user",
        target_id=user.id,
        ip_address=ip_address,
    )
    return user, token, expires_at


def revoke_token(
    db: Database,
    *,
    jti: str,
    user_id: str,
    role: str,
    exp_timestamp: int,
    ip_address: Optional[str] = None,
) -> None:
    """Persist a JWT jti in revoked_tokens until natural expiration."""
    expires_at = datetime.fromtimestamp(exp_timestamp, tz=timezone.utc)
    db["revoked_tokens"].update_one(
        {"jti": jti},
        {
            "$setOnInsert": {
                "jti": jti,
                "user_id": user_id,
                "expires_at": expires_at,
                "revoked_at": utc_now(),
            }
        },
        upsert=True,
    )
    record_audit_event(
        db,
        action="AUTH_LOGOUT",
        actor_id=user_id,
        actor_role=role,
        target_type="user",
        target_id=user_id,
        ip_address=ip_address,
    )


def update_own_profile(
    db: Database,
    *,
    user_id: str,
    payload: ProfileUpdateRequest,
) -> UserPublic:
    """Update allowed profile fields for the authenticated user."""
    updates: dict[str, Any] = {}
    if payload.full_name is not None:
        updates["full_name"] = payload.full_name
    if payload.university is not None:
        updates["university"] = payload.university
    if payload.class_name is not None:
        updates["class_name"] = payload.class_name

    if not updates:
        existing = db["users"].find_one({"_id": parse_object_id(user_id)})
        if not existing:
            raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="User not found")
        return serialize_user(existing)

    updates["updated_at"] = utc_now()
    updated = db["users"].find_one_and_update(
        {"_id": parse_object_id(user_id)},
        {"$set": updates},
        return_document=ReturnDocument.AFTER,
    )
    if not updated:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="User not found")
    return serialize_user(updated)


def list_users(
    db: Database,
    *,
    search: Optional[str] = None,
    role: Optional[UserRole] = None,
    is_active: Optional[bool] = None,
    skip: int = 0,
    limit: int = 50,
) -> tuple[list[UserPublic], int]:
    """List and search users safely with escaped regex matching."""
    query: dict[str, Any] = {}
    if role is not None:
        query["role"] = role.value
    if is_active is not None:
        query["is_active"] = is_active
    if search and search.strip():
        escaped = re.escape(search.strip())
        regex = {"$regex": escaped, "$options": "i"}
        query["$or"] = [
            {"full_name": regex},
            {"username": regex},
            {"email": regex},
            {"university": regex},
            {"class_name": regex},
        ]

    total = db["users"].count_documents(query)
    cursor = db["users"].find(query).sort("created_at", ASCENDING).skip(skip).limit(limit)
    return [serialize_user(doc) for doc in cursor], total


def set_user_active_status(
    db: Database,
    *,
    target_user_id: str,
    is_active: bool,
    actor: UserPublic,
    ip_address: Optional[str] = None,
) -> UserPublic:
    """Activate or deactivate a user account (preventing self-deactivation)."""
    if target_user_id == actor.id and not is_active:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Administrators cannot deactivate their own account.",
        )

    updated = db["users"].find_one_and_update(
        {"_id": parse_object_id(target_user_id)},
        {"$set": {"is_active": is_active, "updated_at": utc_now()}},
        return_document=ReturnDocument.AFTER,
    )
    if not updated:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="User not found")

    record_audit_event(
        db,
        action="USER_STATUS_UPDATED",
        actor_id=actor.id,
        actor_role=actor.role.value,
        target_type="user",
        target_id=target_user_id,
        details={"is_active": is_active},
        ip_address=ip_address,
    )
    return serialize_user(updated)


def set_user_role(
    db: Database,
    *,
    target_user_id: str,
    new_role: UserRole,
    actor: UserPublic,
    ip_address: Optional[str] = None,
) -> UserPublic:
    """Assign a role to a target user (preventing self-demotion from ADMIN)."""
    if target_user_id == actor.id and new_role != UserRole.ADMIN:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Administrators cannot remove their own ADMIN role.",
        )

    updated = db["users"].find_one_and_update(
        {"_id": parse_object_id(target_user_id)},
        {"$set": {"role": new_role.value, "updated_at": utc_now()}},
        return_document=ReturnDocument.AFTER,
    )
    if not updated:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="User not found")

    record_audit_event(
        db,
        action="USER_ROLE_UPDATED",
        actor_id=actor.id,
        actor_role=actor.role.value,
        target_type="user",
        target_id=target_user_id,
        details={"role": new_role.value},
        ip_address=ip_address,
    )
    return serialize_user(updated)
