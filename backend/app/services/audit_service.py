"""Audit log recording service for security and admin traceability."""

from __future__ import annotations

from typing import Any, Optional

from pymongo.database import Database

from app.core.security import utc_now


def record_audit_event(
    db: Database,
    *,
    action: str,
    actor_id: Optional[str] = None,
    actor_role: Optional[str] = None,
    target_type: Optional[str] = None,
    target_id: Optional[str] = None,
    details: Optional[dict[str, Any]] = None,
    ip_address: Optional[str] = None,
) -> None:
    """Persist an immutable audit log entry in MongoDB."""
    db["audit_logs"].insert_one(
        {
            "actor_id": actor_id,
            "actor_role": actor_role,
            "action": action,
            "target_type": target_type,
            "target_id": target_id,
            "details": details or {},
            "ip_address": ip_address,
            "created_at": utc_now(),
        }
    )
