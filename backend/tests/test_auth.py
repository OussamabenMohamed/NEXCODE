"""Automated tests for authentication, JWT revocation, RBAC, and user management."""

from app.core.config import get_settings
from app.core.security import hash_password, limiter, utc_now
from app.models.user import UserRole


def _register_payload(**overrides):
    data = {
        "full_name": "Amina Benali",
        "username": "amina_cs",
        "email": "amina@univ.edu",
        "password": "StrongPassword123!",
        "university": "University of Science",
        "class_name": "L2 Computer Science",
    }
    data.update(overrides)
    return data


def _create_staff_user(db, *, username: str, email: str, role: UserRole) -> str:
    now = utc_now()
    result = db["users"].insert_one(
        {
            "full_name": f"{role.value} User",
            "username": username,
            "email": email,
            "password_hash": hash_password("StaffPassword123!"),
            "role": role.value,
            "university": "University of Science",
            "class_name": "Staff",
            "is_active": True,
            "created_at": now,
            "updated_at": now,
            "last_login_at": None,
        }
    )
    return str(result.inserted_id)


def _login(client, identifier: str, password: str) -> str:
    resp = client.post("/api/v1/auth/login", json={"identifier": identifier, "password": password})
    assert resp.status_code == 200
    return resp.json()["access_token"]


def test_register_and_duplicate_prevention(client, db):
    """Registration creates PARTICIPANT account, omits password_hash, and blocks duplicates."""
    resp = client.post("/api/v1/auth/register", json=_register_payload())
    assert resp.status_code == 201
    body = resp.json()
    assert body["token_type"] == "bearer"
    assert body["user"]["role"] == "PARTICIPANT"
    assert body["user"]["username"] == "amina_cs"
    assert "password_hash" not in body["user"]

    # Duplicate email (even uppercase) returns 409
    dup_email = client.post(
        "/api/v1/auth/register",
        json=_register_payload(username="amina_2", email="AMINA@UNIV.EDU"),
    )
    assert dup_email.status_code == 409

    # Duplicate username returns 409
    dup_user = client.post(
        "/api/v1/auth/register",
        json=_register_payload(username="Amina_CS", email="other@univ.edu"),
    )
    assert dup_user.status_code == 409

    # Audit event recorded
    assert db["audit_logs"].count_documents({"action": "AUTH_REGISTER"}) == 1


def test_login_invalid_credentials_and_profile_update(client, db):
    """Login works via email or username, rejects bad password, and /me updates safe fields."""
    client.post("/api/v1/auth/register", json=_register_payload())

    bad_pw = client.post(
        "/api/v1/auth/login",
        json={"identifier": "amina@univ.edu", "password": "WrongPassword!"},
    )
    assert bad_pw.status_code == 401
    assert db["audit_logs"].count_documents({"action": "AUTH_LOGIN_FAILED"}) == 1

    token = _login(client, "amina_cs", "StrongPassword123!")
    me_resp = client.get("/api/v1/auth/me", headers={"Authorization": f"Bearer {token}"})
    assert me_resp.status_code == 200
    assert me_resp.json()["email"] == "amina@univ.edu"

    patch_resp = client.patch(
        "/api/v1/auth/me",
        headers={"Authorization": f"Bearer {token}"},
        json={"class_name": "L3 Software Engineering"},
    )
    assert patch_resp.status_code == 200
    assert patch_resp.json()["class_name"] == "L3 Software Engineering"
    assert patch_resp.json()["role"] == "PARTICIPANT"


def test_logout_revokes_token(client, db):
    """Logged-out JWTs are rejected on subsequent authenticated calls."""
    reg = client.post("/api/v1/auth/register", json=_register_payload())
    token = reg.json()["access_token"]

    logout_resp = client.post("/api/v1/auth/logout", headers={"Authorization": f"Bearer {token}"})
    assert logout_resp.status_code == 200

    me_after = client.get("/api/v1/auth/me", headers={"Authorization": f"Bearer {token}"})
    assert me_after.status_code == 401
    assert db["audit_logs"].count_documents({"action": "AUTH_LOGOUT"}) == 1


def test_rbac_and_admin_user_management(client, db):
    """Enforces PARTICIPANT, ORGANIZER, and ADMIN permissions accurately."""
    reg = client.post("/api/v1/auth/register", json=_register_payload())
    participant_id = reg.json()["user"]["id"]
    participant_token = reg.json()["access_token"]

    _create_staff_user(db, username="org_one", email="org@univ.edu", role=UserRole.ORGANIZER)
    _create_staff_user(db, username="admin_one", email="admin@univ.edu", role=UserRole.ADMIN)

    org_token = _login(client, "org_one", "StaffPassword123!")
    admin_token = _login(client, "admin_one", "StaffPassword123!")

    # Participant cannot access admin user directory
    assert (
        client.get("/api/v1/admin/users", headers={"Authorization": f"Bearer {participant_token}"}).status_code
        == 403
    )

    # Organizer can list and search users, but cannot promote roles or deactivate accounts
    org_list = client.get(
        "/api/v1/admin/users?search=amina",
        headers={"Authorization": f"Bearer {org_token}"},
    )
    assert org_list.status_code == 200
    assert org_list.json()["total"] == 1

    assert (
        client.patch(
            f"/api/v1/admin/users/{participant_id}/role",
            headers={"Authorization": f"Bearer {org_token}"},
            json={"role": "ORGANIZER"},
        ).status_code
        == 403
    )

    # Admin can promote participant to ORGANIZER and deactivate/reactivate accounts
    promote_resp = client.patch(
        f"/api/v1/admin/users/{participant_id}/role",
        headers={"Authorization": f"Bearer {admin_token}"},
        json={"role": "ORGANIZER"},
    )
    assert promote_resp.status_code == 200
    assert promote_resp.json()["role"] == "ORGANIZER"

    deactivate_resp = client.patch(
        f"/api/v1/admin/users/{participant_id}/status",
        headers={"Authorization": f"Bearer {admin_token}"},
        json={"is_active": False},
    )
    assert deactivate_resp.status_code == 200
    assert deactivate_resp.json()["is_active"] is False

    # Deactivated account cannot access /me or log in
    assert (
        client.get("/api/v1/auth/me", headers={"Authorization": f"Bearer {participant_token}"}).status_code
        == 403
    )
    assert (
        client.post(
            "/api/v1/auth/login",
            json={"identifier": "amina_cs", "password": "StrongPassword123!"},
        ).status_code
        == 403
    )


def test_auth_rate_limiting_enforced(client, db):
    """Rate limiter blocks excessive login attempts when enabled."""
    limiter.enabled = True
    limiter.reset()
    try:
        statuses = []
        for _ in range(12):
            resp = client.post(
                "/api/v1/auth/login",
                json={"identifier": "nobody", "password": "WrongPassword123!"},
            )
            statuses.append(resp.status_code)
        assert 429 in statuses
    finally:
        limiter.reset()
        limiter.enabled = get_settings().rate_limit_enabled
