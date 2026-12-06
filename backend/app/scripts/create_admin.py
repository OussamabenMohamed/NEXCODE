"""CLI utility to create or promote an ADMIN user safely."""

from __future__ import annotations

import argparse
import getpass
import sys

from pydantic import EmailStr, TypeAdapter, ValidationError

from app.core.config import get_settings
from app.core.database import close_mongo_client, ensure_indexes, get_database
from app.core.security import hash_password, utc_now
from app.models.user import UserRole


def main() -> int:
    parser = argparse.ArgumentParser(description="Create or promote an ADMIN account in NEXCODE.")
    parser.add_argument("--email", required=True, help="Admin email address")
    parser.add_argument("--username", required=True, help="Admin username (lowercase)")
    parser.add_argument("--full-name", required=True, help="Full name")
    parser.add_argument("--university", default="Administration", help="University/department")
    parser.add_argument("--class-name", default="Staff", help="Class/group label")
    args = parser.parse_args()

    try:
        email = str(TypeAdapter(EmailStr).validate_python(args.email.strip().lower()))
    except ValidationError:
        print("Error: enter a valid email address (reserved domains such as .local are rejected).", file=sys.stderr)
        return 1

    password = getpass.getpass("Admin password (min 8 chars): ")
    if len(password) < 8:
        print("Error: password must be at least 8 characters.", file=sys.stderr)
        return 1

    settings = get_settings()
    db = get_database(settings)
    ensure_indexes(db)
    now = utc_now()
    username = args.username.strip().lower()

    db["users"].update_one(
        {"email": email},
        {
            "$set": {
                "full_name": args.full_name.strip(),
                "username": username,
                "password_hash": hash_password(password),
                "role": UserRole.ADMIN.value,
                "university": args.university.strip(),
                "class_name": args.class_name.strip(),
                "is_active": True,
                "updated_at": now,
            },
            "$setOnInsert": {
                "email": email,
                "created_at": now,
            },
        },
        upsert=True,
    )
    close_mongo_client()
    print(f"ADMIN account ensured for {username} ({email}).")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
