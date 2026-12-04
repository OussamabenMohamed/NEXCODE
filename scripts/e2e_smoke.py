#!/usr/bin/env python3
"""End-to-end smoke test against a RUNNING NEXCODE stack (backend + judge + MongoDB).

Creates a throwaway competition, then seven participants each solve the first
problem in a different language through the real judge. Checks verdicts,
points, the live leaderboard, ordering rules, and the CSV export.

Usage (after `docker compose up -d` and creating an organizer account):
    pip install httpx
    NEXCODE_API=http://localhost:8000/api/v1 \
    NEXCODE_ORG_USER=organizer NEXCODE_ORG_PASS='...' \
    python3 scripts/e2e_smoke.py
"""

from __future__ import annotations

import os
import sys
import time
import uuid
from datetime import datetime, timedelta, timezone

import httpx

API = os.environ.get("NEXCODE_API", "http://localhost:8000/api/v1").rstrip("/")
ORG_USER = os.environ.get("NEXCODE_ORG_USER", "organizer")
ORG_PASS = os.environ.get("NEXCODE_ORG_PASS", "")

SOLUTIONS = {
    "python": "a, b = map(int, input().split())\nprint(a + b)\n",
    "c": '#include <stdio.h>\nint main(){long long a,b;scanf("%lld %lld",&a,&b);printf("%lld\\n",a+b);return 0;}\n',
    "cpp": "#include <bits/stdc++.h>\nint main(){long long a,b;std::cin>>a>>b;std::cout<<a+b<<\"\\n\";}\n",
    "csharp": "using System;class P{static void Main(){var p=Console.ReadLine().Split(' ');Console.WriteLine(long.Parse(p[0])+long.Parse(p[1]));}}\n",
    "java": "import java.util.*;public class Main{public static void main(String[] x){Scanner s=new Scanner(System.in);System.out.println(s.nextLong()+s.nextLong());}}\n",
    "javascript": "const [a,b]=require('fs').readFileSync(0,'utf8').trim().split(/\\s+/).map(BigInt);console.log((a+b).toString());\n",
    "rust": "use std::io::*;fn main(){let mut s=String::new();stdin().read_to_string(&mut s).unwrap();let v:Vec<i64>=s.split_whitespace().map(|x|x.parse().unwrap()).collect();println!(\"{}\",v[0]+v[1]);}\n",
}

client = httpx.Client(timeout=60)
failures: list[str] = []


def check(cond: bool, label: str) -> None:
    print(("  ok   " if cond else "  FAIL ") + label)
    if not cond:
        failures.append(label)


def login(identifier: str, password: str) -> dict[str, str]:
    r = client.post(f"{API}/auth/login", json={"identifier": identifier, "password": password})
    r.raise_for_status()
    return {"Authorization": f"Bearer {r.json()['access_token']}"}


def main() -> int:
    run = uuid.uuid4().hex[:6]
    print(f"NEXCODE smoke test against {API} (run {run})")
    health = client.get(f"{API}/health").json()
    check(health.get("database") == "connected", "backend healthy and MongoDB connected")

    org = login(ORG_USER, ORG_PASS)
    comp = client.post(f"{API}/admin/competitions", headers=org, json={
        "title": f"Smoke test {run}", "slug": f"smoke-{run}",
        "description": "Automated end-to-end smoke test competition.",
        "rules": "Automated smoke test. Safe to delete.",
        "start_time": (datetime.now(timezone.utc) + timedelta(minutes=1)).isoformat(),
    }).json()
    cid = comp["id"]
    for i, (a, b) in enumerate([(1, 2), (5, 7)]):
        r = client.post(f"{API}/admin/competitions/{cid}/problems", headers=org, json={
            "title": f"Sum {i + 1}", "statement": "Print the sum of two integers a and b.",
            "sample_tests": [{"input": f"{a} {b}\n", "expected_output": f"{a + b}\n"}],
            "hidden_tests": [{"input": "40 2\n", "expected_output": "42\n"}, {"input": "-9 9\n", "expected_output": "0\n"}],
            "is_published": True,
        })
        check(r.status_code == 201, f"problem {i + 1} created")
    client.post(f"{API}/admin/competitions/{cid}/start", headers=org).raise_for_status()

    users = {}
    for lang in SOLUTIONS:
        name = f"smoke_{run}_{lang}"
        client.post(f"{API}/auth/register", json={
            "full_name": f"Smoke {lang.title()}", "username": name, "email": f"{name}@example.com",
            "password": "SmokeTest123!", "university": "Smoke University", "class_name": "E2E",
        }).raise_for_status()
        h = login(name, "SmokeTest123!")
        client.post(f"{API}/competitions/{cid}/register", headers=h).raise_for_status()
        client.post(f"{API}/competitions/{cid}/start", headers=h).raise_for_status()
        users[lang] = h

    print("Judging one accepted solution per language:")
    for lang, h in users.items():
        ws = client.get(f"{API}/competitions/{cid}/workspace", headers=h).json()
        r = client.post(f"{API}/competitions/{cid}/submissions", headers=h,
                        json={"problem_id": ws["problem"]["id"], "language": lang, "source_code": SOLUTIONS[lang]})
        if r.status_code != 202:
            check(False, f"{lang}: submission accepted for judging ({r.status_code} {r.text[:120]})")
            continue
        sid = r.json()["id"]
        result = {}
        for _ in range(120):
            result = client.get(f"{API}/competitions/{cid}/submissions/{sid}", headers=h).json()
            if result["status"] not in ("PENDING", "JUDGING"):
                break
            time.sleep(0.5)
        check(result.get("status") == "ACCEPTED" and result.get("points_awarded", 0) > 0,
              f"{lang}: {result.get('status')} +{result.get('points_awarded')} ({result.get('time_ms')} ms)")

    py = users["python"]
    ws = client.get(f"{API}/competitions/{cid}/workspace", headers=py).json()
    check(ws["problem"]["position"] == 1, "next problem unlocked after acceptance")
    wrong = client.post(f"{API}/competitions/{cid}/submissions", headers=py,
                        json={"problem_id": ws["problem"]["id"], "language": "python", "source_code": "print(0)\n"}).json()
    for _ in range(60):
        wrong = client.get(f"{API}/competitions/{cid}/submissions/{wrong['id']}", headers=py).json()
        if wrong["status"] not in ("PENDING", "JUDGING"):
            break
        time.sleep(0.5)
    check(wrong["status"] == "WRONG ANSWER" and wrong["points_awarded"] == 0, "wrong answer awards nothing")
    blocked = client.post(f"{API}/competitions/{cid}/submissions", headers=py,
                          json={"problem_id": ws["problem"]["id"], "language": "python", "source_code": "print(1\u202f+ 1)\n"})
    check(blocked.status_code == 422, "AI-watermark characters refused")

    board = client.get(f"{API}/competitions/{cid}/leaderboard").json()["entries"]
    check(len(board) == len(SOLUTIONS) and all(e["total_score"] > 0 for e in board), "leaderboard lists every participant")
    check(all("email" not in e for e in board), "leaderboard exposes no private data")
    csv_resp = client.get(f"{API}/admin/competitions/{cid}/results.csv", headers=org)
    check(csv_resp.status_code == 200 and "smoke_" in csv_resp.text, "CSV export works")

    client.post(f"{API}/admin/competitions/{cid}/end", headers=org)
    print("\nRESULT:", "PASS" if not failures else f"FAIL ({len(failures)} checks)")
    return 1 if failures else 0


if __name__ == "__main__":
    sys.exit(main())
