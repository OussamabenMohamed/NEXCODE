"""Anti-cheat: AI watermark warnings/ban, telemetry, similarity, and organizer review."""

from datetime import timedelta

import pytest

from app.models.user import UserRole
from app.services.integrity_service import find_hidden_characters
from app.services.similarity import fingerprint, similarity
from tests.helpers import auth, join_and_start, live_scenario, make_user

DEVICE = "device-aaaaaaaaaaaa"
PY_OK = "a, b = map(int, input().split())\nprint(a + b)\n"

LONG_SOLUTION = """
def solve(numbers):
    best = 0
    current = 1
    for index in range(1, len(numbers)):
        if numbers[index] == numbers[index - 1]:
            current += 1
        else:
            best = max(best, current)
            current = 1
    return max(best, current)

count = int(input())
values = list(map(int, input().split()))
print(solve(values))
"""

RENAMED = """
# my own solution, honestly
def f(arr):
    ans = 0
    run = 1
    for i in range(1, len(arr)):
        if arr[i] == arr[i - 1]:
            run += 1
        else:
            ans = max(ans, run)
            run = 1
    return max(ans, run)

n = int(input())
xs = list(map(int, input().split()))
print(f(xs))
"""

UNRELATED = """
import sys
data = sys.stdin.read().split()
total = 0
seen = {}
for token in data[1:]:
    seen[token] = seen.get(token, 0) + 1
    total += int(token) * 3 % 7
ordered = sorted(seen.items(), key=lambda kv: (-kv[1], kv[0]))
while ordered and total > 0:
    total -= ordered.pop()[1]
print(total if total > 0 else len(seen))
"""


def _ws(client, s, token=None):
    return client.get(f"/api/v1/competitions/{s['comp_id']}/workspace", headers=auth(token or s["alice"])).json()


def _submit(client, s, source, token=None, problem_index=0):
    return client.post(
        f"/api/v1/competitions/{s['comp_id']}/submissions",
        headers=auth(token or s["alice"]),
        json={"problem_id": s["problem_ids"][problem_index], "language": "python", "source_code": source},
    )


def _events(db, **query):
    return list(db["anti_cheat_events"].find(query))


# --- AI watermark / hidden characters -------------------------------------------

@pytest.mark.parametrize(
    "char, name",
    [(" ", "narrow no-break space"), ("​", "zero-width space"), (" ", "no-break space"),
     ("‍", "zero-width joiner"), ("﻿", "zero-width no-break space (BOM)"), ("‮", "right-to-left override"),
     ("⁠", "word joiner"), ("ㅤ", "Hangul filler")],
)
def test_detects_each_hidden_character(char, name):
    found = find_hidden_characters(f"a = 1\nprint(a{char}+ 1)\n")
    assert found == [{"line": 2, "column": 8, "code": f"U+{ord(char):04X}", "name": name}]


def test_plain_code_and_normal_unicode_text_are_fine():
    assert find_hidden_characters(PY_OK) == []
    assert find_hidden_characters('print("café — naïve résumé 你好")\n') == []


def test_watermarked_submission_is_blocked_logged_and_not_stored(client, db):
    s = live_scenario(client, db)
    _ws(client, s)
    resp = _submit(client, s, "a, b = map(int, input().split())\nprint(a + b)\n")
    assert resp.status_code == 422
    detail = resp.json()["detail"]
    assert detail["code"] == "HIDDEN_CHARACTERS"
    assert detail["warning_count"] == 1
    assert detail["warning_limit"] == 2
    assert detail["banned"] is False
    assert detail["hidden_characters"][0] == {"line": 2, "column": 8, "code": "U+202F", "name": "narrow no-break space"}
    assert "line 2, column 8" in detail["message"]
    assert db["submissions"].count_documents({}) == 0
    [event] = _events(db, type="AI_WATERMARK")
    assert event["severity"] == "HIGH" and event["details"]["characters"] == {"narrow no-break space": 2}
    assert event["details"]["warning_count"] == 1 and event["details"]["banned"] is False
    registration = db["registrations"].find_one({})
    assert registration["ai_warnings"] == 1
    assert "banned_at" not in registration

    # After removing the characters the same code is accepted normally.
    ok = _submit(client, s, PY_OK)
    assert ok.status_code == 202
    assert db["registrations"].find_one({})["ai_warnings"] == 1


def test_second_ai_watermark_bans_participant_from_competition(client, db):
    s = live_scenario(client, db)
    _ws(client, s)
    watermarked = "a, b = map(int, input().split())\nprint(a + b)\n"

    first = _submit(client, s, watermarked)
    assert first.status_code == 422
    assert first.json()["detail"]["warning_count"] == 1

    second = _submit(client, s, watermarked)
    assert second.status_code == 403
    detail = second.json()["detail"]
    assert detail["code"] == "AI_BANNED"
    assert detail["warning_count"] == 2
    assert detail["banned"] is True
    assert "banned from this competition" in detail["message"]

    registration = db["registrations"].find_one({})
    assert registration["ai_warnings"] == 2
    assert registration["banned_at"] is not None
    assert registration["ban_reason"] == "AI watermark characters detected twice"
    assert db["submissions"].count_documents({}) == 0

    events = list(db["anti_cheat_events"].find({"type": "AI_WATERMARK"}).sort("_id", 1))
    assert [e["details"]["warning_count"] for e in events] == [1, 2]
    assert events[1]["details"]["banned"] is True

    # The workspace, resuming, and even clean submissions are now closed.
    workspace = client.get(f"/api/v1/competitions/{s['comp_id']}/workspace", headers=auth(s["alice"]))
    assert workspace.status_code == 403
    assert "banned" in workspace.json()["detail"].lower()
    resume = client.post(f"/api/v1/competitions/{s['comp_id']}/start", headers=auth(s["alice"]))
    assert resume.status_code == 403
    assert "banned" in resume.json()["detail"].lower()
    assert _submit(client, s, PY_OK).status_code == 403

    comp = client.get(f"/api/v1/competitions/{s['comp_id']}", headers=auth(s["alice"])).json()
    assert comp["my_registration"]["ai_warnings"] == 2
    assert comp["my_registration"]["is_banned"] is True
    assert comp["my_registration"]["ban_reason"]


# --- browser telemetry -------------------------------------------------------------

def test_client_events_are_stored_with_server_time_and_severity(client, db):
    s = live_scenario(client, db)
    resp = client.post(
        f"/api/v1/competitions/{s['comp_id']}/integrity-events",
        headers=auth(s["alice"]),
        json={"device_id": DEVICE, "events": [
            {"type": "TAB_HIDDEN", "duration_ms": 5000},
            {"type": "TAB_HIDDEN", "duration_ms": 90_000},
            {"type": "WINDOW_BLUR"},
            {"type": "FULLSCREEN_EXIT"},
            {"type": "EXTERNAL_PASTE", "chars": 15},
            {"type": "EXTERNAL_PASTE", "chars": 900},
        ]},
    )
    assert resp.json() == {"stored": 6}
    sev = [(e["type"], e["severity"]) for e in db["anti_cheat_events"].find().sort("_id", 1)]
    assert sev == [("TAB_HIDDEN", "LOW"), ("TAB_HIDDEN", "MEDIUM"), ("WINDOW_BLUR", "LOW"),
                   ("FULLSCREEN_EXIT", "LOW"), ("EXTERNAL_PASTE", "LOW"), ("EXTERNAL_PASTE", "MEDIUM")]
    assert all(e["source"] == "client" for e in db["anti_cheat_events"].find())


def test_clients_cannot_forge_server_side_signals(client, db):
    s = live_scenario(client, db)
    resp = client.post(
        f"/api/v1/competitions/{s['comp_id']}/integrity-events",
        headers=auth(s["alice"]),
        json={"device_id": DEVICE, "events": [{"type": "CODE_SIMILARITY"}, {"type": "AI_WATERMARK"}]},
    )
    assert resp.json() == {"stored": 0}
    assert db["anti_cheat_events"].count_documents({}) == 0


def test_telemetry_validation(client, db):
    s = live_scenario(client, db)
    url = f"/api/v1/competitions/{s['comp_id']}/integrity-events"
    assert client.post(url, headers=auth(s["alice"]), json={"device_id": DEVICE, "events": [{"type": "NOPE"}]}).status_code == 422
    assert client.post(url, headers=auth(s["alice"]), json={"device_id": "x", "events": []}).status_code == 422
    too_many = {"device_id": DEVICE, "events": [{"type": "WINDOW_BLUR"}] * 51}
    assert client.post(url, headers=auth(s["alice"]), json=too_many).status_code == 422
    bob = make_user(client, db, "bob")
    assert client.post(url, headers=auth(bob), json={"device_id": DEVICE, "events": []}).status_code == 403


def test_same_browser_for_two_accounts_flags_both(client, db):
    s = live_scenario(client, db)
    bob = make_user(client, db, "bob")
    join_and_start(client, bob, s["comp_id"])
    url = f"/api/v1/competitions/{s['comp_id']}/integrity-events"
    for tok in (s["alice"], s["alice"], bob):
        client.post(url, headers=auth(tok), json={"device_id": DEVICE, "events": []})
    flagged = sorted(e["username"] for e in _events(db, type="MULTI_ACCOUNT"))
    assert flagged == ["alice_cup", "bob"]


# --- similarity -----------------------------------------------------------------------

def test_fingerprints_survive_renaming_but_separate_different_code():
    assert similarity(fingerprint(LONG_SOLUTION), fingerprint(RENAMED)) >= 0.95
    assert similarity(fingerprint(LONG_SOLUTION), fingerprint(UNRELATED)) < 0.3
    assert fingerprint(PY_OK) == []  # too short to judge


def test_similar_accepted_solutions_are_flagged_for_both(client, db):
    s = live_scenario(client, db)
    bob = make_user(client, db, "bob")
    join_and_start(client, bob, s["comp_id"])
    _ws(client, s)
    _ws(client, s, bob)
    assert _submit(client, s, LONG_SOLUTION).status_code == 202
    assert _submit(client, s, RENAMED, token=bob).status_code == 202
    events = _events(db, type="CODE_SIMILARITY")
    assert sorted(e["username"] for e in events) == ["alice_cup", "bob"]
    assert all(e["severity"] == "HIGH" and e["details"]["similarity"] >= 0.95 for e in events)
    assert {e["details"]["similar_to"] for e in events} == {"alice_cup", "bob"}


def test_different_solutions_are_not_flagged(client, db):
    s = live_scenario(client, db)
    bob = make_user(client, db, "bob")
    join_and_start(client, bob, s["comp_id"])
    _ws(client, s)
    _ws(client, s, bob)
    _submit(client, s, LONG_SOLUTION)
    _submit(client, s, UNRELATED, token=bob)
    assert _events(db, type="CODE_SIMILARITY") == []


def test_fast_solve_with_lots_of_code_is_flagged(client, db):
    s = live_scenario(client, db)
    _ws(client, s)
    _submit(client, s, LONG_SOLUTION + "\n# " + "x" * 200)
    [event] = _events(db, type="FAST_SOLVE")
    assert event["severity"] == "MEDIUM" and event["details"]["seconds"] < 20


def test_large_rewrite_after_failures_is_flagged(client, db, fake_judge):
    s = live_scenario(client, db)
    _ws(client, s)
    fake_judge.verdict = "WRONG ANSWER"
    _submit(client, s, UNRELATED)
    fake_judge.verdict = "ACCEPTED"
    _submit(client, s, LONG_SOLUTION)
    assert [e["type"] for e in _events(db, type="LARGE_REWRITE")] == ["LARGE_REWRITE"]


# --- review & guarantees -------------------------------------------------------------

def test_signals_never_change_scores_or_access(client, db):
    s = live_scenario(client, db)
    _ws(client, s)
    url = f"/api/v1/competitions/{s['comp_id']}/integrity-events"
    client.post(url, headers=auth(s["alice"]), json={"device_id": DEVICE, "events": [{"type": "EXTERNAL_PASTE", "chars": 5000}] * 20})
    _submit(client, s, "print(1​)\n")  # blocked attempt
    assert _submit(client, s, PY_OK).status_code == 202
    ws = _ws(client, s)
    assert ws["total_score"] == 500 and ws["state"] == "ACTIVE"
    assert db["registrations"].find_one({})["status"] == "IN_PROGRESS"


def test_staff_review_flow_is_audited_and_participants_are_kept_out(client, db):
    s = live_scenario(client, db)
    client.post(f"/api/v1/competitions/{s['comp_id']}/integrity-events", headers=auth(s["alice"]),
                json={"device_id": DEVICE, "events": [{"type": "EXTERNAL_PASTE", "chars": 800}, {"type": "WINDOW_BLUR"}]})
    base = f"/api/v1/admin/competitions/{s['comp_id']}/integrity"
    assert client.get(base, headers=auth(s["alice"])).status_code == 403

    summary = client.get(base, headers=auth(s["org"])).json()["items"]
    assert summary[0]["username"] == "alice_cup"
    assert (summary[0]["medium"], summary[0]["low"], summary[0]["open"]) == (1, 1, 2)

    events = client.get(f"{base}/events", headers=auth(s["org"])).json()["items"]
    paste = next(e for e in events if e["type"] == "EXTERNAL_PASTE")
    reviewed = client.patch(f"/api/v1/admin/integrity-events/{paste['id']}", headers=auth(s["org"]),
                            json={"review_status": "DISMISSED", "review_notes": "Pasted from own notes, allowed."})
    assert reviewed.status_code == 200 and reviewed.json()["reviewed_by"] == "org_cup"
    assert db["audit_logs"].find_one({"action": "INTEGRITY_EVENT_REVIEWED"})["target_id"] == paste["id"]
    after = client.get(base, headers=auth(s["org"])).json()["items"][0]
    assert (after["medium"], after["open"]) == (0, 1)  # dismissed signals stop counting toward risk


def test_integrity_settings_roundtrip_and_visible_to_participants(client, db):
    s = live_scenario(client, db)
    url = f"/api/v1/admin/competitions/{s['comp_id']}/integrity/settings"
    assert client.put(url, headers=auth(s["alice"]), json={"block_external_paste": True}).status_code == 403
    assert client.put(url, headers=auth(s["org"]), json={"block_external_paste": True, "require_fullscreen": True}).status_code == 200
    comp = client.get(f"/api/v1/competitions/{s['comp_id']}", headers=auth(s["alice"])).json()
    assert comp["integrity"] == {"block_external_paste": True, "require_fullscreen": True}
