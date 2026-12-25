"""Anti-cheat signals, AI watermark enforcement, and organizer review.

Principles:
* Browser events and similarity scores are *signals*, never proof. They never
  change a score, a registration, or an account; organizers decide.
* Copy and paste is disabled in the participant editor. Organizer and admin
  accounts keep clipboard access for testing.
* Invisible Unicode characters ("AI watermarks" such as U+202F narrow no-break
  space or U+200B zero-width space) have no legitimate use in contest code, can
  change how code compiles, and usually come from AI chat tools or web pages.
  A submission containing them is refused *before* it is stored, with the exact
  positions so the participant can fix them, and the attempt is logged.
  This policy is automatic: warning 1 of 2 refuses the submission; warning 2
  sets ``banned_at`` on the registration and blocks the workspace and further
  submissions for that competition.
"""

from __future__ import annotations

import unicodedata
from collections import Counter, defaultdict
from datetime import datetime, timedelta
from typing import Any, Optional

from bson import ObjectId
from fastapi import HTTPException, status
from pymongo import DESCENDING, ReturnDocument
from pymongo.database import Database
from pymongo.errors import DuplicateKeyError

from app.core.security import utc_now
from app.models.competition import RegistrationStatus
from app.models.integrity import (
    CLIENT_EVENT_TYPES,
    ClientEventBatch,
    EventType,
    IntegrityEvent,
    IntegritySettings,
    ParticipantRisk,
    ReviewStatus,
    ReviewUpdate,
    Severity,
)
from app.models.user import UserPublic
from app.services.audit_service import record_audit_event
from app.services.auth_service import parse_object_id
from app.services.competition_service import _ensure_utc, get_competition_doc_or_404
from app.services.similarity import fingerprint, similarity

# --------------------------------------------------------------------------- hidden characters

HIDDEN_CHARACTERS: dict[int, str] = {
    0x00A0: "no-break space",
    0x00AD: "soft hyphen",
    0x034F: "combining grapheme joiner",
    0x061C: "Arabic letter mark",
    0x115F: "Hangul choseong filler",
    0x1160: "Hangul jungseong filler",
    0x180E: "Mongolian vowel separator",
    0x2000: "en quad", 0x2001: "em quad", 0x2002: "en space", 0x2003: "em space", 0x2004: "three-per-em space",
    0x2005: "four-per-em space", 0x2006: "six-per-em space", 0x2007: "figure space", 0x2008: "punctuation space",
    0x2009: "thin space", 0x200A: "hair space",
    0x200B: "zero-width space",
    0x200C: "zero-width non-joiner",
    0x200D: "zero-width joiner",
    0x200E: "left-to-right mark",
    0x200F: "right-to-left mark",
    0x202A: "left-to-right embedding", 0x202B: "right-to-left embedding", 0x202C: "pop directional formatting",
    0x202D: "left-to-right override", 0x202E: "right-to-left override",
    0x202F: "narrow no-break space",
    0x205F: "medium mathematical space",
    0x2060: "word joiner",
    0x2061: "function application", 0x2062: "invisible times", 0x2063: "invisible separator", 0x2064: "invisible plus",
    0x2066: "left-to-right isolate", 0x2067: "right-to-left isolate", 0x2068: "first strong isolate",
    0x2069: "pop directional isolate",
    0x3000: "ideographic space",
    0x3164: "Hangul filler",
    0xFE0F: "variation selector-16",
    0xFEFF: "zero-width no-break space (BOM)",
    0xFFA0: "halfwidth Hangul filler",
}

AI_WARNING_LIMIT = 2


def find_hidden_characters(source: str, limit: int = 50) -> list[dict[str, Any]]:
    """Positions (1-based line/column) of invisible or look-alike space characters."""
    found: list[dict[str, Any]] = []
    for line_no, line in enumerate(source.split("\n"), start=1):
        for col, ch in enumerate(line, start=1):
            cp = ord(ch)
            name = HIDDEN_CHARACTERS.get(cp)
            if name is None and unicodedata.category(ch) == "Cf" and cp > 0x7F:
                name = unicodedata.name(ch, "invisible format character").lower()
            if name:
                found.append({"line": line_no, "column": col, "code": f"U+{cp:04X}", "name": name})
                if len(found) >= limit:
                    return found
    return found


# --------------------------------------------------------------------------- recording

def record_event(
    db: Database,
    *,
    competition_id: str,
    user_id: str,
    username: str,
    type: EventType,
    severity: Severity,
    source: str,
    problem_id: Optional[str] = None,
    details: Optional[dict[str, Any]] = None,
    now: Optional[datetime] = None,
) -> None:
    db["anti_cheat_events"].insert_one(
        {
            "competition_id": competition_id,
            "user_id": user_id,
            "username": username,
            "problem_id": problem_id,
            "type": type.value,
            "severity": severity.value,
            "source": source,
            "details": details or {},
            "review_status": ReviewStatus.OPEN.value,
            "review_notes": "",
            "reviewed_by": None,
            "created_at": now or utc_now(),
        }
    )


def _client_severity(event_type: EventType, chars: Optional[int], duration_ms: Optional[int]) -> Severity:
    if event_type == EventType.EXTERNAL_PASTE:
        return Severity.MEDIUM if (chars or 0) >= 200 else Severity.LOW
    if event_type == EventType.TAB_HIDDEN and (duration_ms or 0) >= 60_000:
        return Severity.MEDIUM
    return Severity.LOW


def record_client_events(db: Database, *, competition_id: str, user: UserPublic, batch: ClientEventBatch) -> int:
    """Store browser telemetry with SERVER timestamps. Ignored unless the participant's session is running."""
    reg = db["registrations"].find_one({"competition_id": competition_id, "user_id": user.id})
    if reg is None:
        raise HTTPException(status_code=status.HTTP_403_FORBIDDEN, detail="You are not registered for this competition.")
    if reg["status"] != RegistrationStatus.IN_PROGRESS.value:
        return 0

    now = utc_now()
    _register_device(db, competition_id=competition_id, user=user, device_id=batch.device_id, now=now)
    stored = 0
    for ev in batch.events:
        if ev.type not in CLIENT_EVENT_TYPES:
            continue
        details = {k: v for k, v in {"duration_ms": ev.duration_ms, "chars": ev.chars}.items() if v is not None}
        record_event(
            db,
            competition_id=competition_id,
            user_id=user.id,
            username=user.username,
            type=ev.type,
            severity=_client_severity(ev.type, ev.chars, ev.duration_ms),
            source="client",
            problem_id=ev.problem_id,
            details=details,
            now=now,
        )
        stored += 1
    return stored


def _register_device(db: Database, *, competition_id: str, user: UserPublic, device_id: str, now: datetime) -> None:
    """One browser used by several accounts in the same competition -> MULTI_ACCOUNT (once per pair)."""
    try:
        db["participant_devices"].insert_one(
            {"competition_id": competition_id, "device_id": device_id, "user_id": user.id, "username": user.username,
             "first_seen_at": now}
        )
    except DuplicateKeyError:
        return  # already known for this user
    others = list(
        db["participant_devices"].find(
            {"competition_id": competition_id, "device_id": device_id, "user_id": {"$ne": user.id}}
        )
    )
    for other in others:
        for uid, uname, partner in ((user.id, user.username, other["username"]), (other["user_id"], other["username"], user.username)):
            record_event(
                db, competition_id=competition_id, user_id=uid, username=uname, type=EventType.MULTI_ACCOUNT,
                severity=Severity.HIGH, source="server", details={"shared_browser_with": partner}, now=now,
            )


# --------------------------------------------------------------------------- submission hooks

def submission_precheck(db: Database, *, competition_id: str, user: UserPublic, problem_id: str, source: str, now: datetime) -> None:
    """Runs before a submission is stored. Refuses hidden characters; logs submission bursts.

    AI watermark characters follow a two-strike policy: the first detection rejects
    the submission and records a warning; the second detection bans the participant
    from the competition (workspace and further submissions are blocked).
    """
    hidden = find_hidden_characters(source)
    if hidden:
        registration = db["registrations"].find_one_and_update(
            {"competition_id": competition_id, "user_id": user.id},
            {"$inc": {"ai_warnings": 1}},
            return_document=ReturnDocument.AFTER,
        )
        warnings = int((registration or {}).get("ai_warnings", 1))
        banned = warnings >= AI_WARNING_LIMIT
        if banned and registration is not None:
            db["registrations"].update_one(
                {"_id": registration["_id"]},
                {
                    "$set": {
                        "banned_at": now,
                        "ban_reason": "AI watermark characters detected twice",
                    }
                },
            )
            registration["banned_at"] = now
            registration["ban_reason"] = "AI watermark characters detected twice"

        counts = Counter(h["name"] for h in hidden)
        record_event(
            db, competition_id=competition_id, user_id=user.id, username=user.username, type=EventType.AI_WATERMARK,
            severity=Severity.HIGH, source="server", problem_id=problem_id,
            details={
                "characters": dict(counts),
                "first": hidden[0],
                "warning_count": warnings,
                "warning_limit": AI_WARNING_LIMIT,
                "banned": banned,
            },
            now=now,
        )
        first = hidden[0]
        if banned:
            raise HTTPException(
                status_code=status.HTTP_403_FORBIDDEN,
                detail={
                    "message": (
                        "You have been banned from this competition after a second AI watermark "
                        "detection. AI-generated code and invisible watermark characters are not "
                        "allowed."
                    ),
                    "code": "AI_BANNED",
                    "warning_count": warnings,
                    "warning_limit": AI_WARNING_LIMIT,
                    "banned": True,
                    "hidden_characters": hidden,
                },
            )
        raise HTTPException(
            status_code=status.HTTP_422_UNPROCESSABLE_ENTITY,
            detail={
                "message": (
                    f"Warning {warnings} of {AI_WARNING_LIMIT}: your code contains {len(hidden)} invisible "
                    f"character{'s' if len(hidden) != 1 else ''} "
                    f"(first: {first['name']} at line {first['line']}, column {first['column']}). "
                    "These usually come from copying code out of AI chat tools or web pages. "
                    "Remove them and submit again. A second AI watermark detection bans you from "
                    "this competition."
                ),
                "code": "HIDDEN_CHARACTERS",
                "warning_count": warnings,
                "warning_limit": AI_WARNING_LIMIT,
                "banned": False,
                "hidden_characters": hidden,
            },
        )

    recent = db["submissions"].count_documents(
        {"competition_id": competition_id, "user_id": user.id, "submitted_at": {"$gte": now - timedelta(seconds=60)}}
    )
    if recent == 5:  # log once per burst, not on every further attempt
        record_event(
            db, competition_id=competition_id, user_id=user.id, username=user.username, type=EventType.BURST_SUBMIT,
            severity=Severity.LOW, source="server", problem_id=problem_id, details={"submissions_last_minute": recent + 1},
            now=now,
        )


FAST_SOLVE_SECONDS = 20
FAST_SOLVE_MIN_BYTES = 400
SIMILARITY_MEDIUM = 0.80
SIMILARITY_HIGH = 0.95


def after_judged(db: Database, sub: dict[str, Any]) -> None:
    """Server-side detectors that need the judged submission. Never alters scoring."""
    fp = fingerprint(sub.get("source_code", ""))
    db["submissions"].update_one({"_id": sub["_id"]}, {"$set": {"fingerprint": fp}})
    common = {"competition_id": sub["competition_id"], "problem_id": sub["problem_id"]}
    now = utc_now()

    # Sudden rewrite after failed attempts (code replaced wholesale).
    previous = db["submissions"].find_one(
        {**common, "user_id": sub["user_id"], "submitted_at": {"$lt": sub["submitted_at"]},
         "status": {"$nin": ["ACCEPTED", "PENDING", "JUDGING", "SYSTEM ERROR"]}},
        {"fingerprint": 1, "source_code": 1},
        sort=[("submitted_at", DESCENDING)],
    )
    if previous is not None:
        prev_fp = previous.get("fingerprint") or fingerprint(previous.get("source_code", ""))
        if prev_fp and fp and similarity(prev_fp, fp) < 0.30 and sub["status"] == "ACCEPTED":
            record_event(
                db, competition_id=sub["competition_id"], user_id=sub["user_id"], username=sub.get("username", ""),
                type=EventType.LARGE_REWRITE, severity=Severity.LOW, source="server", problem_id=sub["problem_id"],
                details={"similarity_to_previous": round(similarity(prev_fp, fp), 2), "submission_id": str(sub["_id"])},
                now=now,
            )

    if sub["status"] != "ACCEPTED":
        return

    # Accepted too fast for the amount of code written.
    progress = db["participant_progress"].find_one({**common, "user_id": sub["user_id"]}, {"first_opened_at": 1})
    if progress is not None:
        elapsed = (_ensure_utc(sub["submitted_at"]) - _ensure_utc(progress["first_opened_at"])).total_seconds()
        if elapsed < FAST_SOLVE_SECONDS and int(sub.get("source_bytes", 0)) >= FAST_SOLVE_MIN_BYTES:
            record_event(
                db, competition_id=sub["competition_id"], user_id=sub["user_id"], username=sub.get("username", ""),
                type=EventType.FAST_SOLVE, severity=Severity.MEDIUM, source="server", problem_id=sub["problem_id"],
                details={"seconds": round(elapsed, 1), "bytes": int(sub.get("source_bytes", 0)), "submission_id": str(sub["_id"])},
                now=now,
            )

    # Similar to another participant's accepted solution.
    if not fp:
        return
    best: Optional[tuple[float, dict[str, Any]]] = None
    for other in db["submissions"].find(
        {**common, "status": "ACCEPTED", "user_id": {"$ne": sub["user_id"]}},
        {"fingerprint": 1, "user_id": 1, "username": 1},
    ):
        score = similarity(fp, other.get("fingerprint") or [])
        if best is None or score > best[0]:
            best = (score, other)
    if best is None or best[0] < SIMILARITY_MEDIUM:
        return
    score, other = best
    severity = Severity.HIGH if score >= SIMILARITY_HIGH else Severity.MEDIUM
    for uid, uname, partner, mine, theirs in (
        (sub["user_id"], sub.get("username", ""), other.get("username", ""), sub["_id"], other["_id"]),
        (other["user_id"], other.get("username", ""), sub.get("username", ""), other["_id"], sub["_id"]),
    ):
        record_event(
            db, competition_id=sub["competition_id"], user_id=uid, username=uname, type=EventType.CODE_SIMILARITY,
            severity=severity, source="server", problem_id=sub["problem_id"],
            details={"similarity": round(score, 2), "similar_to": partner,
                     "submission_id": str(mine), "other_submission_id": str(theirs)},
            now=now,
        )


# --------------------------------------------------------------------------- organizer review

def _serialize_event(doc: dict[str, Any]) -> IntegrityEvent:
    return IntegrityEvent(
        id=str(doc["_id"]),
        competition_id=doc["competition_id"],
        user_id=doc["user_id"],
        username=doc.get("username", ""),
        problem_id=doc.get("problem_id"),
        type=doc["type"],
        severity=doc["severity"],
        source=doc.get("source", "server"),
        details=doc.get("details", {}),
        review_status=doc.get("review_status", "OPEN"),
        review_notes=doc.get("review_notes", ""),
        reviewed_by=doc.get("reviewed_by"),
        created_at=_ensure_utc(doc["created_at"]) or utc_now(),
    )


def summarize(db: Database, *, competition_id: str) -> list[ParticipantRisk]:
    get_competition_doc_or_404(db, competition_id)
    per_user: dict[str, dict[str, Any]] = defaultdict(lambda: {"counts": Counter(), "sev": Counter(), "open": 0, "flagged": 0, "last": None, "username": ""})
    for ev in db["anti_cheat_events"].find({"competition_id": competition_id}):
        row = per_user[ev["user_id"]]
        row["username"] = ev.get("username", "")
        row["counts"][ev["type"]] += 1
        if ev.get("review_status") != ReviewStatus.DISMISSED.value:
            row["sev"][ev["severity"]] += 1
        row["open"] += ev.get("review_status") == ReviewStatus.OPEN.value
        row["flagged"] += ev.get("review_status") == ReviewStatus.FLAGGED.value
        created = _ensure_utc(ev["created_at"])
        row["last"] = max(row["last"], created) if row["last"] else created

    oids = [ObjectId(u) for u in per_user if ObjectId.is_valid(u)]
    names = {str(u["_id"]): u.get("full_name", "") for u in db["users"].find({"_id": {"$in": oids}}, {"full_name": 1})}
    items = [
        ParticipantRisk(
            user_id=uid, username=row["username"], full_name=names.get(uid, ""),
            high=row["sev"]["HIGH"], medium=row["sev"]["MEDIUM"], low=row["sev"]["LOW"],
            open=row["open"], flagged=row["flagged"], counts=dict(row["counts"]), last_event_at=row["last"],
        )
        for uid, row in per_user.items()
    ]
    items.sort(key=lambda r: (-r.flagged, -r.high, -r.medium, -r.low, r.username))
    return items


def list_events(db: Database, *, competition_id: str, user_id: Optional[str] = None, limit: int = 500) -> list[IntegrityEvent]:
    query: dict[str, Any] = {"competition_id": competition_id}
    if user_id:
        query["user_id"] = user_id
    return [_serialize_event(d) for d in db["anti_cheat_events"].find(query).sort("created_at", DESCENDING).limit(limit)]


def review_event(db: Database, *, event_id: str, payload: ReviewUpdate, actor: UserPublic, ip_address: Optional[str]) -> IntegrityEvent:
    doc = db["anti_cheat_events"].find_one_and_update(
        {"_id": parse_object_id(event_id)},
        {"$set": {"review_status": payload.review_status.value, "review_notes": payload.review_notes.strip(),
                  "reviewed_by": actor.username, "reviewed_at": utc_now()}},
        return_document=ReturnDocument.AFTER,
    )
    if doc is None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Event not found.")
    record_audit_event(
        db, action="INTEGRITY_EVENT_REVIEWED", actor_id=actor.id, actor_role=actor.role.value,
        target_type="anti_cheat_event", target_id=event_id,
        details={"review_status": payload.review_status.value, "user_id": doc["user_id"], "type": doc["type"]},
        ip_address=ip_address,
    )
    return _serialize_event(doc)


def get_settings_for(comp: dict[str, Any]) -> IntegritySettings:
    return IntegritySettings(**(comp.get("integrity") or {}))


def update_settings(db: Database, *, competition_id: str, payload: IntegritySettings, actor: UserPublic, ip_address: Optional[str]) -> IntegritySettings:
    comp = get_competition_doc_or_404(db, competition_id)
    db["competitions"].update_one({"_id": comp["_id"]}, {"$set": {"integrity": payload.model_dump(), "updated_at": utc_now()}})
    record_audit_event(
        db, action="INTEGRITY_SETTINGS_UPDATED", actor_id=actor.id, actor_role=actor.role.value,
        target_type="competition", target_id=competition_id, details=payload.model_dump(), ip_address=ip_address,
    )
    return payload
