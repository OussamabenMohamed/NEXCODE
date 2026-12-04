"""User, authentication, and RBAC Pydantic schemas."""

from __future__ import annotations

import re
from datetime import datetime
from enum import Enum
from typing import Optional

from pydantic import BaseModel, EmailStr, Field, field_validator

USERNAME_PATTERN = re.compile(r"^[a-z0-9][a-z0-9_-]{1,30}[a-z0-9]$")


class UserRole(str, Enum):
    """Supported authorization roles."""

    ADMIN = "ADMIN"
    ORGANIZER = "ORGANIZER"
    PARTICIPANT = "PARTICIPANT"


class RegisterRequest(BaseModel):
    """Public registration payload for university participants."""

    full_name: str = Field(min_length=2, max_length=120)
    username: str = Field(min_length=3, max_length=32)
    email: EmailStr
    password: str = Field(min_length=8, max_length=128)
    university: str = Field(min_length=2, max_length=160)
    class_name: str = Field(min_length=1, max_length=80)

    @field_validator("full_name", "university", "class_name")
    @classmethod
    def strip_required_text(cls, value: str) -> str:
        cleaned = value.strip()
        if not cleaned:
            raise ValueError("Field cannot be empty or whitespace")
        return cleaned

    @field_validator("username")
    @classmethod
    def normalize_username(cls, value: str) -> str:
        cleaned = value.strip().lower()
        if not USERNAME_PATTERN.match(cleaned):
            raise ValueError(
                "Username must be 3-32 lowercase alphanumeric characters, underscores, or hyphens, "
                "starting and ending with an alphanumeric character."
            )
        return cleaned

    @field_validator("email")
    @classmethod
    def normalize_email(cls, value: EmailStr) -> str:
        return str(value).strip().lower()


class LoginRequest(BaseModel):
    """Login payload accepting either email or username as identifier."""

    identifier: str = Field(min_length=3, max_length=254)
    password: str = Field(min_length=1, max_length=128)

    @field_validator("identifier")
    @classmethod
    def normalize_identifier(cls, value: str) -> str:
        cleaned = value.strip().lower()
        if not cleaned:
            raise ValueError("Identifier cannot be empty")
        return cleaned


class ProfileUpdateRequest(BaseModel):
    """Fields a user may update on their own profile."""

    full_name: Optional[str] = Field(default=None, min_length=2, max_length=120)
    university: Optional[str] = Field(default=None, min_length=2, max_length=160)
    class_name: Optional[str] = Field(default=None, min_length=1, max_length=80)

    @field_validator("full_name", "university", "class_name")
    @classmethod
    def strip_optional_text(cls, value: Optional[str]) -> Optional[str]:
        if value is None:
            return None
        cleaned = value.strip()
        if not cleaned:
            raise ValueError("Field cannot be blank")
        return cleaned


class UserPublic(BaseModel):
    """Publicly safe representation of a user account (excludes password hash)."""

    id: str
    full_name: str
    username: str
    email: EmailStr
    role: UserRole
    university: str
    class_name: str
    is_active: bool
    created_at: datetime
    last_login_at: Optional[datetime] = None


class AuthResponse(BaseModel):
    """Response returned on successful registration or login."""

    access_token: str
    token_type: str = "bearer"
    expires_at: datetime
    user: UserPublic


class AdminUserStatusUpdate(BaseModel):
    """Admin request to activate or deactivate a user account."""

    is_active: bool


class AdminUserRoleUpdate(BaseModel):
    """Admin request to change a user's authorization role."""

    role: UserRole


class UserListResponse(BaseModel):
    """Paginated user directory response for admins/organizers."""

    items: list[UserPublic]
    total: int
