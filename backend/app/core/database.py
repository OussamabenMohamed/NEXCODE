"""MongoDB connection lifecycle and index initialization."""

from __future__ import annotations

from typing import Optional

from pymongo import ASCENDING, DESCENDING, IndexModel, MongoClient
from pymongo.database import Database

from app.core.config import Settings, get_settings

COLLECTIONS = (
    "users",
    "competitions",
    "problems",
    "submissions",
    "registrations",
    "participant_progress",
    "leaderboard",
    "anti_cheat_events",
    "audit_logs",
    "revoked_tokens",
    "participant_devices",
)

_client: Optional[MongoClient] = None


def get_mongo_client(settings: Optional[Settings] = None) -> MongoClient:
    """Return a singleton PyMongo client configured with sensible timeouts."""
    global _client
    if _client is None:
        cfg = settings or get_settings()
        _client = MongoClient(
            cfg.mongodb_uri,
            serverSelectionTimeoutMS=5000,
            connectTimeoutMS=5000,
            tz_aware=True,
        )
    return _client


def close_mongo_client() -> None:
    """Close and clear the shared MongoClient instance."""
    global _client
    if _client is not None:
        _client.close()
        _client = None


def get_database(settings: Optional[Settings] = None) -> Database:
    """Return the configured MongoDB database handle."""
    cfg = settings or get_settings()
    return get_mongo_client(cfg)[cfg.mongodb_db_name]


def ping_database(db: Database) -> bool:
    """Verify MongoDB server connectivity without exposing credentials."""
    result = db.command("ping")
    return bool(result.get("ok"))


def ensure_indexes(db: Database) -> dict[str, list[str]]:
    """Create all unique and compound indexes across NEXCODE collections."""
    specs: dict[str, list[IndexModel]] = {
        "users": [
            IndexModel([("email", ASCENDING)], unique=True, name="uniq_users_email"),
            IndexModel([("username", ASCENDING)], unique=True, name="uniq_users_username"),
            IndexModel([("role", ASCENDING), ("is_active", ASCENDING)], name="idx_users_role_active"),
        ],
        "competitions": [
            IndexModel([("slug", ASCENDING)], unique=True, name="uniq_competitions_slug"),
            IndexModel([("status", ASCENDING), ("start_time", ASCENDING)], name="idx_competitions_status_start"),
        ],
        "problems": [
            IndexModel(
                [("competition_id", ASCENDING), ("order_index", ASCENDING)],
                unique=True,
                name="uniq_problems_comp_order",
            ),
            IndexModel(
                [("competition_id", ASCENDING), ("is_published", ASCENDING), ("order_index", ASCENDING)],
                name="idx_problems_comp_pub_order",
            ),
        ],
        "registrations": [
            IndexModel(
                [("competition_id", ASCENDING), ("user_id", ASCENDING)],
                unique=True,
                name="uniq_registrations_comp_user",
            ),
            IndexModel([("user_id", ASCENDING), ("status", ASCENDING)], name="idx_registrations_user_status"),
        ],
        "participant_progress": [
            IndexModel(
                [("competition_id", ASCENDING), ("user_id", ASCENDING), ("problem_id", ASCENDING)],
                unique=True,
                name="uniq_progress_comp_user_problem",
            ),
            IndexModel(
                [("competition_id", ASCENDING), ("user_id", ASCENDING), ("order_index", ASCENDING)],
                unique=True,
                name="uniq_progress_comp_user_order",
            ),
        ],
        "submissions": [
            IndexModel(
                [("competition_id", ASCENDING), ("user_id", ASCENDING), ("submitted_at", DESCENDING)],
                name="idx_submissions_comp_user_time",
            ),
            IndexModel(
                [("competition_id", ASCENDING), ("problem_id", ASCENDING), ("status", ASCENDING)],
                name="idx_submissions_comp_prob_status",
            ),
            IndexModel(
                [("source_hash", ASCENDING), ("problem_id", ASCENDING)],
                name="idx_submissions_hash_prob",
            ),
        ],
        "leaderboard": [
            IndexModel(
                [("competition_id", ASCENDING), ("user_id", ASCENDING)],
                unique=True,
                name="uniq_leaderboard_comp_user",
            ),
            IndexModel(
                [
                    ("competition_id", ASCENDING),
                    ("total_score", DESCENDING),
                    ("last_score_at", ASCENDING),
                    ("user_id", ASCENDING),
                ],
                name="idx_leaderboard_ranking",
            ),
        ],
        "anti_cheat_events": [
            IndexModel(
                [("competition_id", ASCENDING), ("user_id", ASCENDING), ("created_at", DESCENDING)],
                name="idx_anticheat_comp_user_time",
            ),
            IndexModel(
                [("competition_id", ASCENDING), ("review_status", ASCENDING), ("severity", ASCENDING)],
                name="idx_anticheat_comp_review_sev",
            ),
            IndexModel([("competition_id", ASCENDING), ("type", ASCENDING)], name="idx_anticheat_comp_type"),
        ],
        "participant_devices": [
            IndexModel(
                [("competition_id", ASCENDING), ("device_id", ASCENDING), ("user_id", ASCENDING)],
                unique=True,
                name="uniq_devices_comp_device_user",
            ),
        ],
        "audit_logs": [
            IndexModel([("created_at", DESCENDING)], name="idx_audit_created"),
            IndexModel([("actor_id", ASCENDING), ("created_at", DESCENDING)], name="idx_audit_actor_created"),
            IndexModel([("target_type", ASCENDING), ("target_id", ASCENDING)], name="idx_audit_target"),
        ],
        "revoked_tokens": [
            IndexModel([("jti", ASCENDING)], unique=True, name="uniq_revoked_jti"),
            IndexModel([("expires_at", ASCENDING)], expireAfterSeconds=0, name="ttl_revoked_expires"),
        ],
    }

    created: dict[str, list[str]] = {}
    for collection_name, indexes in specs.items():
        created[collection_name] = db[collection_name].create_indexes(indexes)
    return created
