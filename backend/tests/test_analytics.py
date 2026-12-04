"""Staff analytics: results, CSV export (with injection protection), statistics."""

import csv
import io

from app.core.security import utc_now
from tests.helpers import auth, join_and_start, live_scenario, make_user, rewind_problem_clock

PY_OK = "a, b = map(int, input().split())\nprint(a + b)\n"


def _play(client, db):
    s = live_scenario(client, db)
    bob = make_user(client, db, "bob")
    db["users"].update_one({"username": "bob"}, {"$set": {"full_name": "=HYPERLINK(\"http://evil\")"}})
    join_and_start(client, bob, s["comp_id"])
    for tok in (s["alice"], bob):
        client.get(f"/api/v1/competitions/{s['comp_id']}/workspace", headers=auth(tok))
    client.post(f"/api/v1/competitions/{s['comp_id']}/submissions", headers=auth(bob),
                json={"problem_id": s["problem_ids"][0], "language": "python", "source_code": PY_OK})
    rewind_problem_clock(db, s["comp_id"], "alice_cup", s["problem_ids"][0], 301)
    client.get(f"/api/v1/competitions/{s['comp_id']}/workspace", headers=auth(s["alice"]))  # alice's P1 expires
    return s, bob


def test_results_and_permissions(client, db):
    s, _bob = _play(client, db)
    url = f"/api/v1/admin/competitions/{s['comp_id']}/results"
    assert client.get(url, headers=auth(s["alice"])).status_code == 403
    data = client.get(url, headers=auth(s["org"])).json()
    assert [p["position"] for p in data["problems"]] == [1, 2, 3]
    assert [(r["rank"], r["username"], r["total_score"]) for r in data["rows"]] == [(1, "bob", 500), (2, "alice_cup", 0)]
    assert data["rows"][0]["problems"][0] == {"status": "SOLVED", "points": 500}
    assert data["rows"][1]["problems"][0]["status"] == "EXPIRED"


def test_csv_export_is_audited_and_safe(client, db):
    s, _bob = _play(client, db)
    resp = client.get(f"/api/v1/admin/competitions/{s['comp_id']}/results.csv", headers=auth(s["org"]))
    assert resp.status_code == 200
    assert resp.headers["content-type"].startswith("text/csv")
    rows = list(csv.reader(io.StringIO(resp.text.lstrip("﻿"))))
    assert rows[0][:3] == ["rank", "username", "full_name"]
    bob_row = rows[1]
    assert bob_row[1] == "bob" and bob_row[2].startswith("'=")  # formula neutralised
    assert rows[2][9] == "0 (time up)"
    assert db["audit_logs"].find_one({"action": "RESULTS_EXPORTED"}) is not None


def test_statistics(client, db):
    s, _bob = _play(client, db)
    stats = client.get(f"/api/v1/admin/competitions/{s['comp_id']}/stats", headers=auth(s["org"])).json()
    assert stats["participants"] == {"registered": 2, "started": 2, "finished": 0}
    assert stats["submissions"] == {"total": 1, "by_verdict": {"ACCEPTED": 1}, "by_language": {"python": 1}}
    p1 = stats["problems"][0]
    assert (p1["opened"], p1["solved"], p1["expired"], p1["average_points"]) == (2, 1, 1, 500)
