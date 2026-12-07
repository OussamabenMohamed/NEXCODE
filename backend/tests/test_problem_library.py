"""Staff problem library: listing, one-click import, duplicates, and locking."""

from app.models.user import UserRole
from tests.helpers import auth, create_competition, go_live, make_user


def test_library_lists_classic_problems_with_added_flags(client, db):
    org = make_user(client, db, "lib_org", UserRole.ORGANIZER)
    stu = make_user(client, db, "lib_stu")
    comp_id = create_competition(client, org, slug="library-list-cup")
    base = f"/api/v1/admin/competitions/{comp_id}/problems"

    assert client.get(f"{base}/library", headers=auth(stu)).status_code == 403
    assert client.get(f"{base}/library").status_code == 401

    resp = client.get(f"{base}/library", headers=auth(org))
    assert resp.status_code == 200, resp.text
    payload = resp.json()
    items = payload["items"]
    assert payload["total"] == len(items)
    assert len(items) >= 10
    assert all(item["already_added"] is False for item in items)

    by_id = {item["id"]: item for item in items}
    assert by_id["pair-sum-indices"]["difficulty"] == "EASY"
    assert by_id["rainwater-trapping"]["difficulty"] == "HARD"
    assert by_id["island-count"]["topic"]
    assert by_id["longest-unique-substring"]["summary"]


def test_one_click_import_appends_published_problems(client, db):
    org = make_user(client, db, "import_org", UserRole.ORGANIZER)
    stu = make_user(client, db, "import_stu")
    comp_id = create_competition(client, org, slug="library-import-cup")
    base = f"/api/v1/admin/competitions/{comp_id}/problems"

    first = client.post(
        f"{base}/from-library",
        headers=auth(org),
        json={"library_id": "pair-sum-indices"},
    )
    assert first.status_code == 201, first.text
    body = first.json()
    assert body["title"] == "Pair Sum Indices"
    assert body["library_id"] == "pair-sum-indices"
    assert body["is_published"] is True
    assert body["order_index"] == 0
    assert body["sample_tests"]
    assert body["hidden_tests"]
    assert len(body["hidden_tests"]) >= 3

    second = client.post(
        f"{base}/from-library",
        headers=auth(org),
        json={"library_id": "balanced-brackets"},
    )
    assert second.status_code == 201, second.text
    assert second.json()["order_index"] == 1
    assert second.json()["title"] == "Balanced Brackets"

    listed = client.get(base, headers=auth(org)).json()["items"]
    assert [p["library_id"] for p in listed] == ["pair-sum-indices", "balanced-brackets"]
    assert all(p["is_published"] for p in listed)

    flags = {
        item["id"]: item["already_added"]
        for item in client.get(f"{base}/library", headers=auth(org)).json()["items"]
    }
    assert flags["pair-sum-indices"] is True
    assert flags["balanced-brackets"] is True
    assert flags["island-count"] is False

    # Adding the same library problem twice is rejected.
    duplicate = client.post(
        f"{base}/from-library",
        headers=auth(org),
        json={"library_id": "pair-sum-indices"},
    )
    assert duplicate.status_code == 409

    # Unknown library ids are 404, not a crash.
    unknown = client.post(
        f"{base}/from-library",
        headers=auth(org),
        json={"library_id": "not-a-real-problem"},
    )
    assert unknown.status_code == 404

    # Participants cannot import problems.
    forbidden = client.post(
        f"{base}/from-library",
        headers=auth(stu),
        json={"library_id": "island-count"},
    )
    assert forbidden.status_code == 403


def test_library_import_is_locked_once_competition_is_live(client, db):
    org = make_user(client, db, "live_org", UserRole.ORGANIZER)
    comp_id = create_competition(client, org, slug="library-live-cup")
    base = f"/api/v1/admin/competitions/{comp_id}/problems"
    go_live(client, org, comp_id)

    assert (
        client.post(
            f"{base}/from-library",
            headers=auth(org),
            json={"library_id": "staircase-count"},
        ).status_code
        == 409
    )
    assert client.get(f"{base}/library", headers=auth(org)).status_code == 200
