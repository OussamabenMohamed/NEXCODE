"""Problem management: RBAC, ordering, structural locking, and hidden-test protection."""

from app.models.user import UserRole
from tests.helpers import (
    HIDDEN_MARKER,
    add_problems,
    auth,
    create_competition,
    go_live,
    join_and_start,
    make_user,
    problem_payload,
)


def test_only_staff_can_manage_problems(client, db):
    org = make_user(client, db, "org", UserRole.ORGANIZER)
    stu = make_user(client, db, "stu")
    comp_id = create_competition(client, org)
    base = f"/api/v1/admin/competitions/{comp_id}/problems"

    assert client.get(base, headers=auth(stu)).status_code == 403
    assert client.post(base, headers=auth(stu), json=problem_payload(0)).status_code == 403
    assert client.get(base).status_code == 401

    created = client.post(base, headers=auth(org), json=problem_payload(0))
    assert created.status_code == 201
    body = created.json()
    assert body["order_index"] == 0
    assert body["hidden_tests"][0]["input"].startswith(HIDDEN_MARKER)  # staff can see hidden tests


def test_append_reorder_and_order_conflicts(client, db):
    org = make_user(client, db, "org", UserRole.ORGANIZER)
    comp_id = create_competition(client, org)
    ids = add_problems(client, org, comp_id, 3)
    base = f"/api/v1/admin/competitions/{comp_id}/problems"

    listed = client.get(base, headers=auth(org)).json()["items"]
    assert [p["id"] for p in listed] == ids
    assert [p["order_index"] for p in listed] == [0, 1, 2]

    # Explicit duplicate position -> 409
    dup = client.post(base, headers=auth(org), json=problem_payload(9, order_index=1))
    assert dup.status_code == 409

    new_order = [ids[2], ids[0], ids[1]]
    resp = client.put(f"{base}/order", headers=auth(org), json={"problem_ids": new_order})
    assert resp.status_code == 200, resp.text
    assert [p["id"] for p in resp.json()["items"]] == new_order
    assert [p["order_index"] for p in resp.json()["items"]] == [0, 1, 2]

    # Missing an id -> 400; duplicates -> 422
    assert client.put(f"{base}/order", headers=auth(org), json={"problem_ids": ids[:2]}).status_code == 400
    assert client.put(f"{base}/order", headers=auth(org), json={"problem_ids": [ids[0]] * 3}).status_code == 422

    # Delete compacts positions
    assert client.delete(f"{base}/{ids[0]}", headers=auth(org)).status_code == 204
    after = client.get(base, headers=auth(org)).json()["items"]
    assert [p["id"] for p in after] == [ids[2], ids[1]]
    assert [p["order_index"] for p in after] == [0, 1]


def test_structure_locked_while_live_but_content_fixes_allowed(client, db):
    org = make_user(client, db, "org", UserRole.ORGANIZER)
    comp_id = create_competition(client, org)
    ids = add_problems(client, org, comp_id, 2)
    go_live(client, org, comp_id)
    base = f"/api/v1/admin/competitions/{comp_id}/problems"

    assert client.post(base, headers=auth(org), json=problem_payload(5)).status_code == 409
    assert client.put(f"{base}/order", headers=auth(org), json={"problem_ids": ids[::-1]}).status_code == 409
    assert client.delete(f"{base}/{ids[0]}", headers=auth(org)).status_code == 409
    assert client.patch(f"{base}/{ids[0]}", headers=auth(org), json={"is_published": False}).status_code == 409

    fix = client.patch(f"{base}/{ids[0]}", headers=auth(org), json={"statement": "Fixed typo: print a + b."})
    assert fix.status_code == 200
    assert fix.json()["statement"] == "Fixed typo: print a + b."
    audit = db["audit_logs"].find_one({"action": "PROBLEM_UPDATED", "target_id": ids[0]})
    assert audit["details"]["while_live"] is True


def test_hidden_tests_never_reach_participants(client, db):
    org = make_user(client, db, "org", UserRole.ORGANIZER)
    comp_id = create_competition(client, org)
    ids = add_problems(client, org, comp_id, 2)
    go_live(client, org, comp_id)
    stu = make_user(client, db, "stu")
    join_and_start(client, stu, comp_id)

    responses = [
        client.get(f"/api/v1/competitions/{comp_id}/workspace", headers=auth(stu)),
        client.get(f"/api/v1/competitions/{comp_id}/problems/{ids[0]}", headers=auth(stu)),
        client.get(f"/api/v1/competitions/{comp_id}", headers=auth(stu)),
        client.get("/api/v1/competitions", headers=auth(stu)),
    ]
    for resp in responses:
        assert resp.status_code == 200, resp.text
        assert HIDDEN_MARKER not in resp.text
        assert "hidden_tests" not in resp.text
    # Samples ARE visible
    assert responses[1].json()["sample_tests"][0]["expected_output"] == "3\n"
