"""Tests for competition management, registration, and 90-minute participant timers."""

from datetime import timedelta

from bson import ObjectId

from app.core.security import hash_password, utc_now
from app.models.user import UserRole
from tests.helpers import add_problems, auth, create_competition, go_live, live_scenario, make_user


def _create_user_and_login(client, db, *, username: str, email: str, role: UserRole) -> str:
    now = utc_now()
    db["users"].insert_one(
        {
            "full_name": f"{username} Full",
            "username": username,
            "email": email,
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
    resp = client.post("/api/v1/auth/login", json={"identifier": username, "password": "Password123!"})
    assert resp.status_code == 200
    return resp.json()["access_token"]


def _competition_payload(**overrides):
    data = {
        "title": "Spring Freshmen Coding Cup",
        "slug": "spring-freshmen-cup",
        "description": "An introductory individual programming competition for university students.",
        "rules": "90 minutes individual sprint. Problems unlock in order with 5-minute decaying scoring.",
        "start_time": (utc_now() + timedelta(minutes=10)).isoformat(),
        "duration_minutes": 90,
        "problem_duration_seconds": 300,
    }
    data.update(overrides)
    return data


def test_competition_rbac_and_lifecycle(client, db):
    """Only ADMIN/ORGANIZER can manage competitions; new competitions are visible immediately."""
    p_token = _create_user_and_login(client, db, username="student1", email="s1@univ.edu", role=UserRole.PARTICIPANT)
    o_token = _create_user_and_login(client, db, username="org1", email="org1@univ.edu", role=UserRole.ORGANIZER)

    # Participant cannot create competitions
    assert (
        client.post(
            "/api/v1/admin/competitions",
            headers={"Authorization": f"Bearer {p_token}"},
            json=_competition_payload(),
        ).status_code
        == 403
    )

    # Organizer creates a competition: it is published and joinable right away
    created = client.post(
        "/api/v1/admin/competitions",
        headers={"Authorization": f"Bearer {o_token}"},
        json=_competition_payload(),
    )
    assert created.status_code == 201
    comp = created.json()
    comp_id = comp["id"]
    assert comp["status"] == "PUBLISHED"
    assert comp["is_published"] is True

    # Duplicate slug blocked with 409
    assert (
        client.post(
            "/api/v1/admin/competitions",
            headers={"Authorization": f"Bearer {o_token}"},
            json=_competition_payload(),
        ).status_code
        == 409
    )

    # New competition is visible to participants immediately
    assert client.get("/api/v1/competitions").json()["total"] == 1
    assert client.get(f"/api/v1/competitions/{comp_id}").status_code == 200

    # Unpublish -> hidden
    unpub = client.post(
        f"/api/v1/admin/competitions/{comp_id}/unpublish",
        headers={"Authorization": f"Bearer {o_token}"},
    )
    assert unpub.status_code == 200
    assert unpub.json()["is_published"] is False
    assert client.get("/api/v1/competitions").json()["total"] == 0
    assert client.get(f"/api/v1/competitions/{comp_id}").status_code == 404

    # Publish -> visible again
    pub = client.post(
        f"/api/v1/admin/competitions/{comp_id}/publish",
        headers={"Authorization": f"Bearer {o_token}"},
    )
    assert pub.status_code == 200
    assert pub.json()["status"] == "PUBLISHED"
    assert pub.json()["is_published"] is True
    assert client.get("/api/v1/competitions").json()["total"] == 1

    # Update title
    upd = client.patch(
        f"/api/v1/admin/competitions/{comp_id}",
        headers={"Authorization": f"Bearer {o_token}"},
        json={"title": "Spring Freshmen Coding Cup v2"},
    )
    assert upd.status_code == 200
    assert upd.json()["title"] == "Spring Freshmen Coding Cup v2"

    # Start -> LIVE, cannot unpublish while LIVE
    live = client.post(
        f"/api/v1/admin/competitions/{comp_id}/start",
        headers={"Authorization": f"Bearer {o_token}"},
    )
    assert live.status_code == 200
    assert live.json()["status"] == "LIVE"
    assert (
        client.post(
            f"/api/v1/admin/competitions/{comp_id}/unpublish",
            headers={"Authorization": f"Bearer {o_token}"},
        ).status_code
        == 400
    )

    # End -> ENDED
    ended = client.post(
        f"/api/v1/admin/competitions/{comp_id}/end",
        headers={"Authorization": f"Bearer {o_token}"},
    )
    assert ended.status_code == 200
    assert ended.json()["status"] == "ENDED"


def test_registration_and_independent_90min_timer(client, db):
    """Participants get independent, persistent 90-minute timers that never reset."""
    o_token = _create_user_and_login(client, db, username="org2", email="org2@univ.edu", role=UserRole.ORGANIZER)
    p1_token = _create_user_and_login(client, db, username="alice_1", email="alice@univ.edu", role=UserRole.PARTICIPANT)
    p2_token = _create_user_and_login(client, db, username="bob_2", email="bob@univ.edu", role=UserRole.PARTICIPANT)

    comp = client.post(
        "/api/v1/admin/competitions",
        headers={"Authorization": f"Bearer {o_token}"},
        json=_competition_payload(slug="independent-timers-cup"),
    ).json()
    comp_id = comp["id"]

    client.post(f"/api/v1/admin/competitions/{comp_id}/publish", headers={"Authorization": f"Bearer {o_token}"})

    # Register both participants
    reg1 = client.post(
        f"/api/v1/competitions/{comp_id}/register",
        headers={"Authorization": f"Bearer {p1_token}"},
    )
    assert reg1.status_code == 201
    assert reg1.json()["status"] == "REGISTERED"

    reg2 = client.post(
        f"/api/v1/competitions/{comp_id}/register",
        headers={"Authorization": f"Bearer {p2_token}"},
    )
    assert reg2.status_code == 201

    # Cannot start before competition is LIVE
    assert (
        client.post(
            f"/api/v1/competitions/{comp_id}/start",
            headers={"Authorization": f"Bearer {p1_token}"},
        ).status_code
        == 400
    )

    # Start competition -> LIVE
    client.post(f"/api/v1/admin/competitions/{comp_id}/start", headers={"Authorization": f"Bearer {o_token}"})

    # Participant 1 starts their 90-minute clock
    s1 = client.post(
        f"/api/v1/competitions/{comp_id}/start",
        headers={"Authorization": f"Bearer {p1_token}"},
    )
    assert s1.status_code == 200
    s1_data = s1.json()
    assert s1_data["status"] == "IN_PROGRESS"
    assert s1_data["started_at"] is not None
    assert s1_data["ends_at"] is not None
    assert 5390 <= s1_data["remaining_seconds"] <= 5400

    # Calling /start again does NOT reset started_at / ends_at
    s1_repeat = client.post(
        f"/api/v1/competitions/{comp_id}/start",
        headers={"Authorization": f"Bearer {p1_token}"},
    ).json()
    assert s1_repeat["started_at"] == s1_data["started_at"]
    assert s1_repeat["ends_at"] == s1_data["ends_at"]

    # Participant 2 remains REGISTERED (isolated timer)
    comp_for_p2 = client.get(
        f"/api/v1/competitions/{comp_id}",
        headers={"Authorization": f"Bearer {p2_token}"},
    ).json()
    assert comp_for_p2["my_registration"]["status"] == "REGISTERED"
    assert comp_for_p2["my_registration"]["started_at"] is None

    # Admin can view enriched registrations
    regs_admin = client.get(
        f"/api/v1/admin/competitions/{comp_id}/registrations",
        headers={"Authorization": f"Bearer {o_token}"},
    )
    assert regs_admin.status_code == 200
    assert regs_admin.json()["total"] == 2
    usernames = {item["username"] for item in regs_admin.json()["items"]}
    assert usernames == {"alice_1", "bob_2"}

    # Simulate contest expiration for participant 1
    db["registrations"].update_one(
        {"_id": ObjectId(s1_data["id"])},
        {"$set": {"ends_at": utc_now() - timedelta(seconds=5)}},
    )
    expired = client.post(
        f"/api/v1/competitions/{comp_id}/start",
        headers={"Authorization": f"Bearer {p1_token}"},
    ).json()
    assert expired["status"] == "COMPLETED"
    assert expired["remaining_seconds"] == 0


def test_delete_competition_is_staff_only_and_cascades(client, db):
    org = make_user(client, db, "delete_org", UserRole.ORGANIZER)
    participant = make_user(client, db, "delete_student")
    comp_id = create_competition(client, org, slug="delete-me-cup")
    problem_ids = add_problems(client, org, comp_id, 2)

    assert client.delete(f"/api/v1/admin/competitions/{comp_id}").status_code == 401
    assert (
        client.delete(f"/api/v1/admin/competitions/{comp_id}", headers=auth(participant)).status_code
        == 403
    )

    # Register a participant and seed the remaining competition-scoped collections.
    assert (
        client.post(f"/api/v1/competitions/{comp_id}/register", headers=auth(participant)).status_code
        == 201
    )
    user = db["users"].find_one({"username": "delete_student"})
    uid = str(user["_id"])
    db["leaderboard"].insert_one(
        {"competition_id": comp_id, "user_id": uid, "username": "delete_student", "total_score": 0}
    )
    db["submissions"].insert_one(
        {"competition_id": comp_id, "user_id": uid, "problem_id": problem_ids[0], "status": "ACCEPTED"}
    )
    db["participant_progress"].insert_one(
        {"competition_id": comp_id, "user_id": uid, "problem_id": problem_ids[0], "order_index": 0}
    )
    db["anti_cheat_events"].insert_one(
        {"competition_id": comp_id, "user_id": uid, "type": "AI_WATERMARK", "severity": "HIGH"}
    )
    db["participant_devices"].insert_one(
        {"competition_id": comp_id, "user_id": uid, "device_id": "delete-device-1"}
    )

    deleted = client.delete(f"/api/v1/admin/competitions/{comp_id}", headers=auth(org))
    assert deleted.status_code == 204, deleted.text

    assert client.get(f"/api/v1/admin/competitions/{comp_id}", headers=auth(org)).status_code == 404
    for collection in (
        "competitions",
        "problems",
        "registrations",
        "submissions",
        "participant_progress",
        "leaderboard",
        "anti_cheat_events",
        "participant_devices",
    ):
        query = {"_id": ObjectId(comp_id)} if collection == "competitions" else {"competition_id": comp_id}
        assert db[collection].count_documents(query) == 0, collection

    audit = db["audit_logs"].find_one({"action": "COMPETITION_DELETED", "target_id": comp_id})
    assert audit is not None
    assert audit["details"]["removed"]["problems"] == 2


def test_live_competition_must_end_before_deletion(client, db):
    s = live_scenario(client, db, slug="delete-live-cup")
    url = f"/api/v1/admin/competitions/{s['comp_id']}"

    blocked = client.delete(url, headers=auth(s["org"]))
    assert blocked.status_code == 400
    assert "End the live competition" in blocked.json()["detail"]

    assert client.post(f"{url}/end", headers=auth(s["org"])).status_code == 200
    assert client.delete(url, headers=auth(s["org"])).status_code == 204


def test_default_rules_cover_clipboard_and_ai_policy_and_are_editable(client, db):
    org = make_user(client, db, "rules_org", UserRole.ORGANIZER)
    payload = _competition_payload()
    payload.pop("rules")
    created = client.post("/api/v1/admin/competitions", headers=auth(org), json=payload)
    assert created.status_code == 201, created.text
    comp = created.json()
    assert "Copy and paste is disabled" in comp["rules"]
    assert "first detection is a warning" in comp["rules"]
    assert "second detection bans you" in comp["rules"]

    custom = (
        "Individual competition. Copy and paste is disabled. The first AI watermark "
        "detection is a warning and the second bans you."
    )
    updated = client.patch(
        f"/api/v1/admin/competitions/{comp['id']}", headers=auth(org), json={"rules": custom}
    )
    assert updated.status_code == 200
    assert updated.json()["rules"] == custom
