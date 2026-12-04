"""Tests for FastAPI health check and MongoDB collection indexes."""

from app.core.database import COLLECTIONS


def test_health_endpoint(client):
    """Health endpoint returns ok and reports connected MongoDB."""
    response = client.get("/api/v1/health")
    assert response.status_code == 200
    payload = response.json()
    assert payload["status"] == "ok"
    assert payload["database"] == "connected"
    assert payload["service"] == "NEXCODE"


def test_all_collection_indexes_created(db):
    """All expected collections and critical unique indexes exist."""
    expected_unique = {
        "users": {"uniq_users_email", "uniq_users_username"},
        "competitions": {"uniq_competitions_slug"},
        "problems": {"uniq_problems_comp_order"},
        "registrations": {"uniq_registrations_comp_user"},
        "participant_progress": {
            "uniq_progress_comp_user_problem",
            "uniq_progress_comp_user_order",
        },
        "leaderboard": {"uniq_leaderboard_comp_user"},
        "revoked_tokens": {"uniq_revoked_jti"},
    }

    for collection_name in COLLECTIONS:
        index_info = db[collection_name].index_information()
        assert "_id_" in index_info
        for index_name in expected_unique.get(collection_name, set()):
            assert index_name in index_info
            assert index_info[index_name].get("unique") is True
