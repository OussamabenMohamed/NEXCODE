"""Submission pipeline: validation, judging, scoring hookup, and data protection."""

import sys
from datetime import timedelta
from pathlib import Path

import httpx
import pytest

from app.core.security import utc_now
from app.models.user import UserRole
from app.services.judge_client import Judge0Client, JudgeTest, NexJudgeClient
from app.services.submission_service import process_submission, recover_stuck_submissions
from tests.helpers import HIDDEN_MARKER, auth, live_scenario, make_user, rewind_problem_clock

PY_OK = "a, b = map(int, input().split())\nprint(a + b)\n"


def _ws(client, s, token=None):
    return client.get(f"/api/v1/competitions/{s['comp_id']}/workspace", headers=auth(token or s["alice"])).json()


def _submit(client, s, problem_id=None, source=PY_OK, language="python", token=None):
    return client.post(
        f"/api/v1/competitions/{s['comp_id']}/submissions",
        headers=auth(token or s["alice"]),
        json={"problem_id": problem_id or s["problem_ids"][0], "language": language, "source_code": source},
    )


def _get(client, s, sid, token=None):
    return client.get(f"/api/v1/competitions/{s['comp_id']}/submissions/{sid}", headers=auth(token or s["alice"])).json()


def test_accepted_submission_scores_and_unlocks_next(client, db, fake_judge):
    s = live_scenario(client, db)
    _ws(client, s)
    resp = _submit(client, s)
    assert resp.status_code == 202
    assert resp.json()["status"] == "PENDING"

    result = _get(client, s, resp.json()["id"])  # background task already ran
    assert result["status"] == "ACCEPTED"
    assert result["points_awarded"] == 500
    assert result["passed_tests"] == result["total_tests"] == 2  # 1 sample + 1 hidden
    ws = _ws(client, s)
    assert ws["problem"]["position"] == 1
    assert ws["total_score"] == 500
    assert db["leaderboard"].find_one({"username": "alice_cup"})["total_score"] == 500


def test_judge_receives_samples_and_hidden_tests(client, db, fake_judge):
    s = live_scenario(client, db)
    _ws(client, s)
    _submit(client, s)
    tests = fake_judge.calls[0]["tests"]
    assert [t.expected_output for t in tests] == ["3\n", f"{HIDDEN_MARKER}-out\n"]


@pytest.mark.parametrize("verdict", ["WRONG ANSWER", "COMPILATION ERROR", "RUNTIME ERROR", "TIME LIMIT EXCEEDED", "MEMORY LIMIT EXCEEDED"])
def test_failed_verdicts_award_nothing_and_keep_problem_open(client, db, fake_judge, verdict):
    s = live_scenario(client, db)
    _ws(client, s)
    fake_judge.verdict = verdict
    result = _get(client, s, _submit(client, s).json()["id"])
    assert result["status"] == verdict
    assert result["points_awarded"] == 0
    assert bool(result["compile_output"]) == (verdict == "COMPILATION ERROR")
    ws = _ws(client, s)
    assert ws["problem"]["position"] == 0 and ws["total_score"] == 0

    fake_judge.verdict = "ACCEPTED"  # a later correct answer still scores
    assert _get(client, s, _submit(client, s).json()["id"])["points_awarded"] == 500


def test_points_use_submission_time(client, db, fake_judge):
    s = live_scenario(client, db)
    _ws(client, s)
    rewind_problem_clock(db, s["comp_id"], "alice_cup", s["problem_ids"][0], 125)
    assert _get(client, s, _submit(client, s).json()["id"])["points_awarded"] == 300


def test_cannot_submit_for_another_problem(client, db):
    s = live_scenario(client, db)
    _ws(client, s)
    resp = _submit(client, s, problem_id=s["problem_ids"][1])
    assert resp.status_code == 409


def test_cannot_submit_after_problem_expired(client, db):
    s = live_scenario(client, db)
    _ws(client, s)
    rewind_problem_clock(db, s["comp_id"], "alice_cup", s["problem_ids"][0], 301)
    assert _submit(client, s).status_code == 409  # problem 0 closed, problem 1 is current


def test_cannot_submit_after_contest_time(client, db):
    s = live_scenario(client, db)
    _ws(client, s)
    db["registrations"].update_many({}, {"$set": {"ends_at": utc_now() - timedelta(seconds=1)}})
    assert _submit(client, s).status_code == 409


def test_unregistered_user_cannot_submit(client, db):
    s = live_scenario(client, db)
    bob = make_user(client, db, "bob")
    assert _submit(client, s, token=bob).status_code == 403


def test_size_limit(client, db):
    s = live_scenario(client, db)
    _ws(client, s)
    assert _submit(client, s, source="x" * 70_000).status_code == 413


def test_only_one_submission_in_flight(client, db):
    s = live_scenario(client, db)
    _ws(client, s)
    user = db["users"].find_one({"username": "alice_cup"})
    db["submissions"].insert_one({"competition_id": s["comp_id"], "user_id": str(user["_id"]), "status": "JUDGING",
                                  "submitted_at": utc_now()})
    assert _submit(client, s).status_code == 429


def test_judge_outage_is_a_system_error_not_a_penalty(client, db, fake_judge, monkeypatch):
    monkeypatch.setattr("app.services.submission_service.time.sleep", lambda _s: None)
    s = live_scenario(client, db)
    _ws(client, s)
    fake_judge.fail = True
    result = _get(client, s, _submit(client, s).json()["id"])
    assert result["status"] == "SYSTEM ERROR"
    assert len(fake_judge.calls) == 3  # retried
    fake_judge.fail = False
    assert _get(client, s, _submit(client, s).json()["id"])["status"] == "ACCEPTED"


def test_participant_responses_never_contain_test_data(client, db, fake_judge):
    s = live_scenario(client, db)
    _ws(client, s)
    fake_judge.verdict = "WRONG ANSWER"
    sid = _submit(client, s).json()["id"]
    for resp in (
        client.get(f"/api/v1/competitions/{s['comp_id']}/submissions", headers=auth(s["alice"])),
        client.get(f"/api/v1/competitions/{s['comp_id']}/submissions/{sid}", headers=auth(s["alice"])),
    ):
        assert resp.status_code == 200
        assert HIDDEN_MARKER not in resp.text
        assert "ip_address" not in resp.text


def test_users_cannot_read_each_others_submissions(client, db):
    s = live_scenario(client, db)
    _ws(client, s)
    sid = _submit(client, s).json()["id"]
    bob = make_user(client, db, "bob")
    resp = client.get(f"/api/v1/competitions/{s['comp_id']}/submissions/{sid}", headers=auth(bob))
    assert resp.status_code == 404


def test_staff_submission_list_requires_role(client, db):
    s = live_scenario(client, db)
    _ws(client, s)
    _submit(client, s)
    url = f"/api/v1/admin/competitions/{s['comp_id']}/submissions"
    assert client.get(url, headers=auth(s["alice"])).status_code == 403
    items = client.get(url, headers=auth(s["org"])).json()["items"]
    assert items[0]["username"] == "alice_cup" and items[0]["source_code"] == PY_OK


def test_recovery_finishes_interrupted_submissions(client, db, fake_judge):
    s = live_scenario(client, db)
    _ws(client, s)
    user = db["users"].find_one({"username": "alice_cup"})
    sid = db["submissions"].insert_one({
        "competition_id": s["comp_id"], "user_id": str(user["_id"]), "problem_id": s["problem_ids"][0],
        "problem_position": 0, "language": "python", "source_code": PY_OK, "status": "JUDGING",
        "judging_started_at": utc_now() - timedelta(minutes=5), "submitted_at": utc_now(),
    }).inserted_id
    assert recover_stuck_submissions(db, fake_judge) == 1
    assert db["submissions"].find_one({"_id": sid})["status"] == "ACCEPTED"
    assert process_submission(db, sid, fake_judge) is None  # never judged twice


# --- real judge, end to end ------------------------------------------------------

JUDGE_DIR = Path(__file__).resolve().parents[2] / "judge"


@pytest.fixture()
def real_judge(monkeypatch):
    if not JUDGE_DIR.exists():
        pytest.skip("judge service not present")
    sys.path.insert(0, str(JUDGE_DIR))
    from fastapi.testclient import TestClient
    from nexjudge.main import app as judge_app

    monkeypatch.setenv("JUDGE_AUTH_TOKEN", "integration-token-0123456789")
    nj = NexJudgeClient("http://judge", "integration-token-0123456789", 60)
    nj._client = TestClient(judge_app, base_url="http://judge",
                            headers={"Authorization": "Bearer integration-token-0123456789"})
    return nj


def test_end_to_end_with_real_sandbox(client, db, fake_judge, real_judge):
    import shutil

    if not shutil.which("gcc"):
        pytest.skip("toolchains not installed")
    s = live_scenario(client, db)
    db["problems"].update_many({}, {"$set": {"hidden_tests": [{"input": "40 2\n", "expected_output": "42\n"}]}})
    _ws(client, s)
    client.app.dependency_overrides.clear()
    from app.services.judge_client import get_judge_client
    client.app.dependency_overrides[get_judge_client] = lambda: real_judge

    wrong = _get(client, s, _submit(client, s, source='#include <stdio.h>\nint main(){puts("0");}', language="c").json()["id"])
    assert wrong["status"] == "WRONG ANSWER" and wrong["points_awarded"] == 0
    ok = _get(client, s, _submit(client, s).json()["id"])
    assert ok["status"] == "ACCEPTED" and ok["points_awarded"] == 500


# --- Judge0 adapter (mocked HTTP) ------------------------------------------------

def _judge0(status_ids):
    seq = iter(status_ids)

    def handler(request):
        sid = next(seq)
        payload = {"status": {"id": sid, "description": "x"}, "time": "0.01", "memory": 1000}
        if sid == 6:
            import base64
            payload["compile_output"] = base64.b64encode(b"error: boom").decode()
        return httpx.Response(201, json=payload)

    return Judge0Client("http://judge0", "", 10, transport=httpx.MockTransport(handler))


@pytest.mark.parametrize(
    "statuses, verdict, passed",
    [([3, 3], "ACCEPTED", 2), ([3, 4], "WRONG ANSWER", 1), ([6], "COMPILATION ERROR", 0),
     ([5], "TIME LIMIT EXCEEDED", 0), ([11], "RUNTIME ERROR", 0)],
)
def test_judge0_status_mapping(statuses, verdict, passed):
    res = _judge0(statuses).run(language="python", source="x", tests=[JudgeTest("1", "1"), JudgeTest("2", "2")],
                                time_limit_ms=1000, memory_limit_kb=65536)
    assert (res.verdict, res.passed_tests) == (verdict, passed)
