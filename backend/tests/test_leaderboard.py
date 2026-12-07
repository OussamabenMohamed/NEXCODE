"""Live leaderboard: REST snapshot, WebSocket updates, ordering, and privacy."""

from datetime import timedelta

import pytest
from starlette.websockets import WebSocketDisconnect

from app.services.competition_service import _ensure_utc
from app.services.scoring import award_accepted_submission
from tests.helpers import auth, join_and_start, live_scenario, make_user

PY_OK = "a, b = map(int, input().split())\nprint(a + b)\n"


def _open(client, s, token):
    client.get(f"/api/v1/competitions/{s['comp_id']}/workspace", headers=auth(token))


def _submit(client, s, token):
    resp = client.post(
        f"/api/v1/competitions/{s['comp_id']}/submissions",
        headers=auth(token),
        json={"problem_id": s["problem_ids"][0], "language": "python", "source_code": PY_OK},
    )
    assert resp.status_code == 202


def test_rest_snapshot_is_ranked_and_public_only(client, db):
    s = live_scenario(client, db)
    bob = make_user(client, db, "bob")
    join_and_start(client, bob, s["comp_id"])
    _open(client, s, s["alice"])
    _open(client, s, bob)
    _submit(client, s, bob)

    data = client.get(f"/api/v1/competitions/{s['comp_id']}/leaderboard").json()
    assert [(e["rank"], e["username"], e["total_score"], e["solved_count"]) for e in data["entries"]] == [
        (1, "bob", 500, 1),
        (2, "alice_cup", 0, 0),
    ]
    assert set(data["entries"][0]) == {"rank", "username", "total_score", "solved_count"}
    for private in ("email", "user_id", "full_name", "university", "ip"):
        assert private not in str(data)


def test_unpublished_competition_has_no_leaderboard(client, db):
    from app.models.user import UserRole
    from tests.helpers import create_competition

    org = make_user(client, db, "org", UserRole.ORGANIZER)
    comp_id = create_competition(client, org, slug="draft-cup")
    # New competitions are published immediately; unpublish to hide the leaderboard.
    assert (
        client.post(
            f"/api/v1/admin/competitions/{comp_id}/unpublish",
            headers=auth(org),
        ).status_code
        == 200
    )
    assert client.get(f"/api/v1/competitions/{comp_id}/leaderboard").status_code == 404
    with pytest.raises(WebSocketDisconnect):
        with client.websocket_connect(f"/ws/competitions/{comp_id}/leaderboard") as ws:
            ws.receive_json()


def test_websocket_sends_snapshot_then_live_update(client, db):
    s = live_scenario(client, db)
    _open(client, s, s["alice"])
    with client.websocket_connect(f"/ws/competitions/{s['comp_id']}/leaderboard") as ws:
        first = ws.receive_json()
        assert first["type"] == "leaderboard"
        assert first["entries"][0]["total_score"] == 0

        _submit(client, s, s["alice"])  # judged in the background -> score saved -> broadcast
        update = ws.receive_json()
        assert update["seq"] > first["seq"]
        assert update["entries"][0] == {"rank": 1, "username": "alice_cup", "total_score": 500, "solved_count": 1}


def test_ranks_recalculate_and_tie_break_by_time(client, db):
    s = live_scenario(client, db)
    bob = make_user(client, db, "bob")
    join_and_start(client, bob, s["comp_id"])
    for tok in (s["alice"], bob):
        _open(client, s, tok)
    pid = s["problem_ids"][0]
    ids = {u: str(db["users"].find_one({"username": u})["_id"]) for u in ("alice_cup", "bob")}

    def opened(uid):
        row = db["participant_progress"].find_one({"user_id": uid, "problem_id": pid})
        return _ensure_utc(row["first_opened_at"])

    with client.websocket_connect(f"/ws/competitions/{s['comp_id']}/leaderboard") as ws:
        ws.receive_json()
        award_accepted_submission(db, competition_id=s["comp_id"], user_id=ids["bob"], problem_id=pid,
                                  submitted_at=opened(ids["bob"]) + timedelta(seconds=30))
        assert ws.receive_json()["entries"][0]["username"] == "bob"
        award_accepted_submission(db, competition_id=s["comp_id"], user_id=ids["alice_cup"], problem_id=pid,
                                  submitted_at=opened(ids["alice_cup"]) + timedelta(seconds=10))
        latest = ws.receive_json()
        alice_t = opened(ids["alice_cup"]) + timedelta(seconds=10)
        bob_t = opened(ids["bob"]) + timedelta(seconds=30)
        expected_first = "alice_cup" if alice_t < bob_t else "bob"
        assert [e["total_score"] for e in latest["entries"]] == [500, 500]
        assert latest["entries"][0]["username"] == expected_first


def test_duplicate_acceptance_emits_no_extra_score(client, db):
    s = live_scenario(client, db)
    _open(client, s, s["alice"])
    uid = str(db["users"].find_one({"username": "alice_cup"})["_id"])
    from app.core.security import utc_now

    for _ in range(3):
        award_accepted_submission(db, competition_id=s["comp_id"], user_id=uid,
                                  problem_id=s["problem_ids"][0], submitted_at=utc_now())
    data = client.get(f"/api/v1/competitions/{s['comp_id']}/leaderboard").json()
    assert data["entries"][0]["total_score"] == 500
