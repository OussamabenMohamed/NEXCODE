"""Staff analytics: final results, CSV export, and competition statistics."""

from __future__ import annotations

import csv
import io
from collections import Counter, defaultdict
from typing import Any

from bson import ObjectId
from pymongo import ASCENDING
from pymongo.database import Database

from app.services.competition_service import _ensure_utc, get_competition_doc_or_404
from app.services.scoring import get_rankings


def results(db: Database, *, competition_id: str) -> dict[str, Any]:
    comp = get_competition_doc_or_404(db, competition_id)
    problems = list(
        db["problems"].find({"competition_id": competition_id, "is_published": True}, {"title": 1, "order_index": 1})
        .sort("order_index", ASCENDING)
    )
    ranking = {r["username"]: r for r in get_rankings(db, competition_id=competition_id)}
    board = list(db["leaderboard"].find({"competition_id": competition_id}))
    user_ids = [b["user_id"] for b in board]
    users = {
        str(u["_id"]): u
        for u in db["users"].find({"_id": {"$in": [ObjectId(u) for u in user_ids if ObjectId.is_valid(u)]}})
    }
    progress: dict[str, dict[str, dict]] = defaultdict(dict)
    for p in db["participant_progress"].find({"competition_id": competition_id}):
        progress[p["user_id"]][p["problem_id"]] = p

    rows = []
    for b in board:
        u = users.get(b["user_id"], {})
        r = ranking.get(b.get("username"), {})
        per_problem = []
        for prob in problems:
            p = progress[b["user_id"]].get(str(prob["_id"]))
            per_problem.append({
                "status": p["status"] if p else "LOCKED",
                "points": int(p.get("awarded_points", 0)) if p else 0,
            })
        rows.append({
            "rank": r.get("rank", 0),
            "username": b.get("username", ""),
            "full_name": u.get("full_name", ""),
            "email": u.get("email", ""),
            "university": u.get("university", ""),
            "class_name": u.get("class_name", ""),
            "total_score": int(b.get("total_score", 0)),
            "solved_count": int(b.get("solved_count", 0)),
            "last_score_at": (_ensure_utc(b.get("last_score_at")).isoformat() if b.get("last_score_at") else None),
            "problems": per_problem,
        })
    rows.sort(key=lambda x: x["rank"] or 10**9)
    return {
        "competition": {"id": competition_id, "title": comp["title"]},
        "problems": [{"id": str(p["_id"]), "title": p["title"], "position": i + 1} for i, p in enumerate(problems)],
        "rows": rows,
    }


def _safe_cell(value: Any) -> Any:
    """Neutralise spreadsheet formula injection (=, +, -, @, tab, CR at cell start)."""
    if isinstance(value, str) and value[:1] in ("=", "+", "-", "@", "\t", "\r"):
        return "'" + value
    return value


def results_csv(db: Database, *, competition_id: str) -> str:
    data = results(db, competition_id=competition_id)
    buf = io.StringIO()
    writer = csv.writer(buf)
    header = ["rank", "username", "full_name", "email", "university", "class", "total_score", "solved", "score_reached_at"]
    header += [f"P{p['position']} {p['title']}" for p in data["problems"]]
    writer.writerow([_safe_cell(h) for h in header])
    for r in data["rows"]:
        row = [r["rank"], r["username"], r["full_name"], r["email"], r["university"], r["class_name"],
               r["total_score"], r["solved_count"], r["last_score_at"] or ""]
        row += [p["points"] if p["status"] == "SOLVED" else ("0 (time up)" if p["status"] == "EXPIRED" else "") for p in r["problems"]]
        writer.writerow([_safe_cell(c) for c in row])
    return "﻿" + buf.getvalue()  # BOM so Excel opens UTF-8 names correctly


def statistics(db: Database, *, competition_id: str) -> dict[str, Any]:
    get_competition_doc_or_404(db, competition_id)
    regs = Counter(r["status"] for r in db["registrations"].find({"competition_id": competition_id}, {"status": 1}))
    subs = list(db["submissions"].find(
        {"competition_id": competition_id}, {"status": 1, "language": 1, "problem_id": 1, "user_id": 1}
    ))
    verdicts = Counter(s["status"] for s in subs)
    languages = Counter(s["language"] for s in subs)
    attempts_by_problem = Counter(s["problem_id"] for s in subs)
    tried_by_problem: dict[str, set] = defaultdict(set)
    for s in subs:
        tried_by_problem[s["problem_id"]].add(s["user_id"])

    per_problem = []
    problems = list(db["problems"].find({"competition_id": competition_id, "is_published": True}).sort("order_index", ASCENDING))
    for i, prob in enumerate(problems, start=1):
        pid = str(prob["_id"])
        rows = list(db["participant_progress"].find({"competition_id": competition_id, "problem_id": pid}))
        solved = [r for r in rows if r["status"] == "SOLVED"]
        solve_secs = [
            (_ensure_utc(r["solved_at"]) - _ensure_utc(r["first_opened_at"])).total_seconds()
            for r in solved if r.get("solved_at")
        ]
        per_problem.append({
            "position": i,
            "title": prob["title"],
            "opened": len(rows),
            "attempted": len(tried_by_problem[pid]),
            "solved": len(solved),
            "expired": sum(1 for r in rows if r["status"] == "EXPIRED"),
            "submissions": attempts_by_problem[pid],
            "average_points": round(sum(int(r.get("awarded_points", 0)) for r in solved) / len(solved)) if solved else 0,
            "average_solve_seconds": round(sum(solve_secs) / len(solve_secs)) if solve_secs else None,
        })

    return {
        "participants": {
            "registered": sum(regs.values()),
            "started": regs.get("IN_PROGRESS", 0) + regs.get("COMPLETED", 0),
            "finished": regs.get("COMPLETED", 0),
        },
        "submissions": {"total": len(subs), "by_verdict": dict(verdicts), "by_language": dict(languages)},
        "problems": per_problem,
    }
