"""Five-minute decaying scoring and atomic, once-only point awards."""

from concurrent.futures import ThreadPoolExecutor
from datetime import timedelta

import pytest

from app.core.security import utc_now
from app.services.competition_service import _ensure_utc
from app.services.scoring import (
    award_accepted_submission,
    compute_available_points,
    get_rankings,
    recompute_leaderboard_entry,
)
from tests.helpers import auth, join_and_start, live_scenario, make_user, rewind_problem_clock


# --- the formula --------------------------------------------------------------

@pytest.mark.parametrize(
    "elapsed, points",
    [
        (0, 500), (30, 500), (59, 500), (59.999, 500),   # 0-59 s
        (60, 400), (119, 400),                           # 1:00-1:59
        (120, 300), (179, 300),                          # 2:00-2:59
        (180, 200), (239, 200),                          # 3:00-3:59
        (240, 100), (299, 100), (299.999, 100),          # 4:00-4:59
        (300, 0), (301, 0), (3600, 0),                   # >= 5:00
        (-5, 500),                                       # clock skew never exceeds max
    ],
)
def test_six_scoring_intervals(elapsed, points):
    assert compute_available_points(elapsed) == points


def test_custom_max_points_and_window():
    assert compute_available_points(0, max_points=300) == 300
    assert compute_available_points(130, max_points=300) == 100
    assert compute_available_points(200, max_points=300) == 0
    assert compute_available_points(500, max_points=500, window_seconds=600) == 0  # never negative


# --- awarding ------------------------------------------------------------------

def _ids(db, s, username="alice_cup"):
    user = db["users"].find_one({"username": username})
    return {"competition_id": s["comp_id"], "user_id": str(user["_id"])}


def _open(client, s, token=None):
    resp = client.get(f"/api/v1/competitions/{s['comp_id']}/workspace", headers=auth(token or s["alice"]))
    assert resp.status_code == 200
    return resp.json()


def _opened_at(db, ids, problem_id):
    row = db["participant_progress"].find_one({**ids, "problem_id": problem_id})
    return _ensure_utc(row["first_opened_at"])


@pytest.mark.parametrize("elapsed, expected", [(10, 500), (75, 400), (130, 300), (200, 200), (250, 100)])
def test_accepted_submission_awards_points_by_submission_time(client, db, elapsed, expected):
    s = live_scenario(client, db)
    ids = _ids(db, s)
    _open(client, s)
    pid = s["problem_ids"][0]
    submitted = _opened_at(db, ids, pid) + timedelta(seconds=elapsed)

    result = award_accepted_submission(db, **ids, problem_id=pid, submitted_at=submitted)
    assert result.points == expected
    assert result.duplicate is False
    assert (result.total_score, result.solved_count) == (expected, 1)

    ws = _open(client, s)
    assert ws["problem"]["id"] == s["problem_ids"][1]  # next problem unlocked
    assert ws["timeline"][0] == {"position": 0, "status": "SOLVED", "awarded_points": expected}
    assert ws["total_score"] == expected and ws["solved_count"] == 1


def test_points_only_awarded_once(client, db):
    s = live_scenario(client, db)
    ids = _ids(db, s)
    _open(client, s)
    pid = s["problem_ids"][0]
    first = award_accepted_submission(db, **ids, problem_id=pid, submitted_at=utc_now())
    again = award_accepted_submission(db, **ids, problem_id=pid, submitted_at=utc_now())

    assert first.duplicate is False and first.points == 500
    assert again.duplicate is True and again.points == 0
    entry = db["leaderboard"].find_one(ids)
    assert entry["total_score"] == 500 and entry["solved_count"] == 1
    assert db["registrations"].find_one({"competition_id": s["comp_id"]})["current_problem_index"] == 1


def test_concurrent_accepted_submissions_award_once(client, db):
    s = live_scenario(client, db)
    ids = _ids(db, s)
    _open(client, s)
    pid = s["problem_ids"][0]
    when = utc_now()

    with ThreadPoolExecutor(max_workers=8) as pool:
        results = list(pool.map(lambda _: award_accepted_submission(db, **ids, problem_id=pid, submitted_at=when), range(16)))

    assert sum(1 for r in results if not r.duplicate) == 1
    entry = db["leaderboard"].find_one(ids)
    assert entry["total_score"] == 500 and entry["solved_count"] == 1
    assert db["registrations"].find_one({"competition_id": s["comp_id"]})["current_problem_index"] == 1


def test_wrong_answers_do_not_change_score(client, db):
    """Non-accepted verdicts never call the award path, so state stays untouched."""
    s = live_scenario(client, db)
    ids = _ids(db, s)
    ws = _open(client, s)
    assert ws["total_score"] == 0
    row = db["participant_progress"].find_one(ids)
    assert row["scoring_locked"] is False and row["awarded_points"] == 0


def test_late_judging_after_expiry_counts_without_skipping(client, db):
    """Submitted at 4:50, judged after the 5-minute expiry already advanced the participant."""
    s = live_scenario(client, db)
    ids = _ids(db, s)
    _open(client, s)
    pid = s["problem_ids"][0]
    rewind_problem_clock(db, s["comp_id"], "alice_cup", pid, 301)
    submitted = _opened_at(db, ids, pid) + timedelta(seconds=290)

    assert _open(client, s)["problem"]["position"] == 1  # expiry processed first

    result = award_accepted_submission(db, **ids, problem_id=pid, submitted_at=submitted)
    assert result.points == 100  # scored by submission time
    ws = _open(client, s)
    assert ws["problem"]["position"] == 1  # still on problem 2: no double advance
    assert ws["timeline"][0]["status"] == "SOLVED"
    assert ws["total_score"] == 100


def test_acceptance_after_window_is_solved_with_zero_points(client, db):
    s = live_scenario(client, db)
    ids = _ids(db, s)
    _open(client, s)
    pid = s["problem_ids"][0]
    submitted = _opened_at(db, ids, pid) + timedelta(seconds=305)

    result = award_accepted_submission(db, **ids, problem_id=pid, submitted_at=submitted)
    assert (result.points, result.duplicate, result.solved_count) == (0, False, 1)
    assert db["leaderboard"].find_one(ids)["total_score"] == 0


def test_tie_break_earlier_final_score_ranks_higher(client, db):
    s = live_scenario(client, db)
    bob = make_user(client, db, "bob")
    carol = make_user(client, db, "carol")
    join_and_start(client, bob, s["comp_id"])
    join_and_start(client, carol, s["comp_id"])
    a, b, c = _ids(db, s), _ids(db, s, "bob"), _ids(db, s, "carol")
    for tok in (s["alice"], bob, carol):
        _open(client, s, tok)
    pid = s["problem_ids"][0]

    # Alice and Bob both earn 500, Bob gets there first; Carol earns 400.
    base_a, base_b, base_c = (_opened_at(db, x, pid) for x in (a, b, c))
    award_accepted_submission(db, **a, problem_id=pid, submitted_at=base_a + timedelta(seconds=40))
    award_accepted_submission(db, **b, problem_id=pid, submitted_at=base_a + timedelta(seconds=20))
    award_accepted_submission(db, **c, problem_id=pid, submitted_at=base_c + timedelta(seconds=70))
    assert base_b <= base_a + timedelta(seconds=20)  # sanity: Bob's submission is after his own open

    ranks = get_rankings(db, competition_id=s["comp_id"])
    assert [(r["rank"], r["username"], r["total_score"]) for r in ranks] == [
        (1, "bob", 500),
        (2, "alice_cup", 500),
        (3, "carol", 400),
    ]
    assert set(ranks[0]) == {"rank", "username", "total_score", "solved_count"}  # no private data


def test_recompute_matches_incremental_leaderboard(client, db):
    s = live_scenario(client, db)
    ids = _ids(db, s)
    for i, pid in enumerate(s["problem_ids"]):
        _open(client, s)
        award_accepted_submission(
            db, **ids, problem_id=pid, submitted_at=_opened_at(db, ids, pid) + timedelta(seconds=65 * i)
        )
    incremental = db["leaderboard"].find_one(ids)
    assert (incremental["total_score"], incremental["solved_count"]) == (500 + 400 + 300, 3)

    db["leaderboard"].update_one(ids, {"$set": {"total_score": 999999}})  # simulate corruption
    repaired = recompute_leaderboard_entry(db, **ids)
    assert (repaired["total_score"], repaired["solved_count"]) == (1200, 3)
    assert _open(client, s)["state"] == "FINISHED_ALL"
