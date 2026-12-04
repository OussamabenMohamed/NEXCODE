"""Reusable builders for competition / problem / participant test scenarios."""

from __future__ import annotations

from datetime import timedelta
from typing import Any

from app.core.security import hash_password, utc_now
from app.models.user import UserRole

HIDDEN_MARKER = "HIDDEN_SECRET_7f3a9c"


def auth(token: str) -> dict[str, str]:
    return {"Authorization": f"Bearer {token}"}


def make_user(client, db, username: str, role: UserRole = UserRole.PARTICIPANT) -> str:
    now = utc_now()
    db["users"].insert_one(
        {
            "full_name": f"{username} Full",
            "username": username,
            "email": f"{username}@univ.edu",
            "password_hash": hash_password("Password123!"),
            "role": role.value,
            "university": "University of Science",
            "class_name": "L2 CS",
            "is_active": True,
            "created_at": now,
            "updated_at": now,
            "last_login_at": None,
        }
    )
    return login(client, username)


def login(client, username: str) -> str:
    resp = client.post("/api/v1/auth/login", json={"identifier": username, "password": "Password123!"})
    assert resp.status_code == 200, resp.text
    return resp.json()["access_token"]


def problem_payload(n: int, **overrides: Any) -> dict[str, Any]:
    data = {
        "title": f"Problem {n}",
        "difficulty": "EASY",
        "statement": f"Read two integers and print their sum. Variant {n}.",
        "input_format": "Two integers a and b.",
        "output_format": "A single integer.",
        "constraints": "-10^9 <= a, b <= 10^9",
        "sample_tests": [{"input": "1 2\n", "expected_output": "3\n", "explanation": "1 + 2 = 3"}],
        "hidden_tests": [{"input": f"{HIDDEN_MARKER} {n}\n", "expected_output": f"{HIDDEN_MARKER}-out\n"}],
        "is_published": True,
    }
    data.update(overrides)
    return data


def create_competition(client, staff_token: str, slug: str = "cup", **overrides: Any) -> str:
    payload = {
        "title": "Freshmen Cup",
        "slug": slug,
        "description": "Beginner-friendly individual contest for first-year students.",
        "rules": "Individual. Problems unlock in order with five-minute decaying scoring.",
        "start_time": (utc_now() + timedelta(minutes=5)).isoformat(),
        "duration_minutes": 90,
        "problem_duration_seconds": 300,
    }
    payload.update(overrides)
    resp = client.post("/api/v1/admin/competitions", headers=auth(staff_token), json=payload)
    assert resp.status_code == 201, resp.text
    return resp.json()["id"]


def add_problems(client, staff_token: str, comp_id: str, count: int, **overrides: Any) -> list[str]:
    ids = []
    for n in range(count):
        resp = client.post(
            f"/api/v1/admin/competitions/{comp_id}/problems",
            headers=auth(staff_token),
            json=problem_payload(n, **overrides),
        )
        assert resp.status_code == 201, resp.text
        ids.append(resp.json()["id"])
    return ids


def go_live(client, staff_token: str, comp_id: str) -> None:
    resp = client.post(f"/api/v1/admin/competitions/{comp_id}/start", headers=auth(staff_token))
    assert resp.status_code == 200, resp.text


def join_and_start(client, token: str, comp_id: str) -> dict[str, Any]:
    assert client.post(f"/api/v1/competitions/{comp_id}/register", headers=auth(token)).status_code == 201
    resp = client.post(f"/api/v1/competitions/{comp_id}/start", headers=auth(token))
    assert resp.status_code == 200, resp.text
    return resp.json()


def live_scenario(client, db, *, problems: int = 3, slug: str = "cup") -> dict[str, Any]:
    """Organizer + LIVE competition with N published problems + one started participant."""
    org = make_user(client, db, f"org_{slug}", UserRole.ORGANIZER)
    comp_id = create_competition(client, org, slug=slug)
    problem_ids = add_problems(client, org, comp_id, problems)
    go_live(client, org, comp_id)
    alice = make_user(client, db, f"alice_{slug}")
    join_and_start(client, alice, comp_id)
    return {"org": org, "comp_id": comp_id, "problem_ids": problem_ids, "alice": alice}


def rewind_problem_clock(db, comp_id: str, username: str, problem_id: str, seconds: float) -> None:
    """Simulate time passing by shifting a stored problem timer into the past."""
    user = db["users"].find_one({"username": username})
    row = db["participant_progress"].find_one(
        {"competition_id": comp_id, "user_id": str(user["_id"]), "problem_id": problem_id}
    )
    assert row is not None, "problem was never opened"
    delta = timedelta(seconds=seconds)
    db["participant_progress"].update_one(
        {"_id": row["_id"]},
        {"$set": {"first_opened_at": row["first_opened_at"] - delta, "expires_at": row["expires_at"] - delta}},
    )
