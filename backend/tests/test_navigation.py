"""Ordered navigation and persistent five-minute problem timers."""

from concurrent.futures import ThreadPoolExecutor
from datetime import timedelta

import pytest

from app.core.security import utc_now
from app.models.user import UserRole
from tests.helpers import (
    add_problems,
    auth,
    create_competition,
    go_live,
    join_and_start,
    live_scenario,
    login,
    make_user,
    rewind_problem_clock,
)


def _ws(client, comp_id, token):
    resp = client.get(f"/api/v1/competitions/{comp_id}/workspace", headers=auth(token))
    assert resp.status_code == 200, resp.text
    return resp.json()


def test_registered_but_not_started_sees_no_problem(client, db):
    org = make_user(client, db, "org", UserRole.ORGANIZER)
    comp_id = create_competition(client, org)
    add_problems(client, org, comp_id, 2)
    go_live(client, org, comp_id)
    stu = make_user(client, db, "stu")
    client.post(f"/api/v1/competitions/{comp_id}/register", headers=auth(stu))

    ws = _ws(client, comp_id, stu)
    assert ws["state"] == "NOT_STARTED"
    assert ws["problem"] is None
    assert db["participant_progress"].count_documents({}) == 0  # no timer started


def test_unregistered_user_is_forbidden(client, db):
    s = live_scenario(client, db)
    bob = make_user(client, db, "bob")
    assert client.get(f"/api/v1/competitions/{s['comp_id']}/workspace", headers=auth(bob)).status_code == 403


def test_first_access_opens_problem_zero_with_full_points(client, db):
    s = live_scenario(client, db)
    ws = _ws(client, s["comp_id"], s["alice"])
    assert ws["state"] == "ACTIVE"
    assert ws["problem"]["id"] == s["problem_ids"][0]
    assert ws["problem"]["position"] == 0
    assert ws["available_points"] == 500
    assert 299 <= ws["problem_remaining_seconds"] <= 300
    assert [t["status"] for t in ws["timeline"]] == ["UNLOCKED", None, None]


def test_timer_survives_refresh_and_relogin(client, db):
    s = live_scenario(client, db)
    first = _ws(client, s["comp_id"], s["alice"])
    again = _ws(client, s["comp_id"], s["alice"])
    client.post("/api/v1/auth/logout", headers=auth(s["alice"]))
    fresh_token = login(client, "alice_cup")
    after_relogin = _ws(client, s["comp_id"], fresh_token)

    assert first["problem_opened_at"] == again["problem_opened_at"] == after_relogin["problem_opened_at"]
    assert first["problem_expires_at"] == after_relogin["problem_expires_at"]
    assert db["participant_progress"].count_documents({}) == 1


def test_cannot_skip_ahead(client, db):
    s = live_scenario(client, db)
    _ws(client, s["comp_id"], s["alice"])
    for pid in s["problem_ids"][1:]:
        resp = client.get(f"/api/v1/competitions/{s['comp_id']}/problems/{pid}", headers=auth(s["alice"]))
        assert resp.status_code == 403
    ok = client.get(f"/api/v1/competitions/{s['comp_id']}/problems/{s['problem_ids'][0]}", headers=auth(s["alice"]))
    assert ok.status_code == 200


@pytest.mark.parametrize(
    "elapsed, expected",
    [(0, 500), (59, 500), (60, 400), (119, 400), (120, 300), (180, 200), (240, 100), (299, 100)],
)
def test_available_points_follow_elapsed_time(client, db, elapsed, expected):
    s = live_scenario(client, db)
    _ws(client, s["comp_id"], s["alice"])
    rewind_problem_clock(db, s["comp_id"], "alice_cup", s["problem_ids"][0], elapsed)
    ws = _ws(client, s["comp_id"], s["alice"])
    assert ws["problem"]["id"] == s["problem_ids"][0]
    assert ws["available_points"] == expected


def test_expiry_awards_zero_unlocks_next_and_blocks_return(client, db):
    s = live_scenario(client, db)
    _ws(client, s["comp_id"], s["alice"])
    rewind_problem_clock(db, s["comp_id"], "alice_cup", s["problem_ids"][0], 300)

    ws = _ws(client, s["comp_id"], s["alice"])
    assert ws["problem"]["id"] == s["problem_ids"][1]
    assert ws["available_points"] == 500  # new problem's own timer just started
    assert ws["timeline"][0] == {"position": 0, "status": "EXPIRED", "awarded_points": 0}
    assert ws["total_score"] == 0

    back = client.get(f"/api/v1/competitions/{s['comp_id']}/problems/{s['problem_ids'][0]}", headers=auth(s["alice"]))
    assert back.status_code == 403


def test_all_problems_expired_finishes(client, db):
    s = live_scenario(client, db, problems=2)
    for pid in s["problem_ids"]:
        _ws(client, s["comp_id"], s["alice"])
        rewind_problem_clock(db, s["comp_id"], "alice_cup", pid, 301)
    ws = _ws(client, s["comp_id"], s["alice"])
    assert ws["state"] == "FINISHED_ALL"
    assert ws["problem"] is None
    assert [t["status"] for t in ws["timeline"]] == ["EXPIRED", "EXPIRED"]


def test_global_timer_expiry_locks_workspace(client, db):
    s = live_scenario(client, db)
    _ws(client, s["comp_id"], s["alice"])
    db["registrations"].update_many({}, {"$set": {"ends_at": utc_now() - timedelta(seconds=1)}})

    ws = _ws(client, s["comp_id"], s["alice"])
    assert ws["state"] == "TIME_UP"
    assert ws["problem"] is None
    assert ws["session_remaining_seconds"] == 0
    assert db["registrations"].find_one({})["status"] == "COMPLETED"
    resp = client.get(f"/api/v1/competitions/{s['comp_id']}/problems/{s['problem_ids'][0]}", headers=auth(s["alice"]))
    assert resp.status_code == 403


def test_contest_ended_by_organizer(client, db):
    s = live_scenario(client, db)
    client.post(f"/api/v1/admin/competitions/{s['comp_id']}/end", headers=auth(s["org"]))
    assert _ws(client, s["comp_id"], s["alice"])["state"] == "CONTEST_ENDED"


def test_unpublished_problems_are_skipped_in_sequence(client, db):
    org = make_user(client, db, "org", UserRole.ORGANIZER)
    comp_id = create_competition(client, org)
    published = add_problems(client, org, comp_id, 1)
    add_problems(client, org, comp_id, 1, is_published=False, title="Draft")
    go_live(client, org, comp_id)
    stu = make_user(client, db, "stu")
    join_and_start(client, stu, comp_id)

    ws = _ws(client, comp_id, stu)
    assert ws["total_problems"] == 1
    assert ws["problem"]["id"] == published[0]


def test_participants_have_independent_timers(client, db):
    s = live_scenario(client, db)
    bob = make_user(client, db, "bob")
    join_and_start(client, bob, s["comp_id"])
    _ws(client, s["comp_id"], s["alice"])
    rewind_problem_clock(db, s["comp_id"], "alice_cup", s["problem_ids"][0], 301)

    assert _ws(client, s["comp_id"], s["alice"])["problem"]["position"] == 1
    bob_ws = _ws(client, s["comp_id"], bob)
    assert bob_ws["problem"]["position"] == 0
    assert bob_ws["available_points"] == 500


def test_concurrent_first_access_creates_single_timer(client, db):
    s = live_scenario(client, db)

    def hit(_):
        return _ws(client, s["comp_id"], s["alice"])["problem_opened_at"]

    with ThreadPoolExecutor(max_workers=8) as pool:
        opened = list(pool.map(hit, range(16)))
    assert len(set(opened)) == 1
    assert db["participant_progress"].count_documents({}) == 1



def test_stale_concurrent_advance_cannot_skip_a_problem(client, db):
    """Race replay: two requests both read index 0 and both try to advance.

    The compare-and-set must let only the first one through, so the participant
    lands on problem 1, never problem 2.
    """
    from app.services.progress_service import _advance_index

    s = live_scenario(client, db, problems=4)
    reg = db["registrations"].find_one({})
    _advance_index(db, reg["_id"], 0)  # request A
    _advance_index(db, reg["_id"], 0)  # request B with the same stale read
    assert db["registrations"].find_one({})["current_problem_index"] == 1
    assert _ws(client, s["comp_id"], s["alice"])["problem"]["position"] == 1
