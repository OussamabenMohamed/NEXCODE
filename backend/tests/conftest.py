"""Shared pytest fixtures for isolated MongoDB testing."""

import os

import pytest
from fastapi.testclient import TestClient

os.environ.setdefault("MONGODB_DB_NAME", "nexcode_test")
os.environ.setdefault("JWT_SECRET_KEY", "test-secret-key-not-for-production-use-64-chars-long-0123456789")
os.environ.setdefault("RATE_LIMIT_ENABLED", "false")

from app.core.config import get_settings
from app.core.database import COLLECTIONS, close_mongo_client, ensure_indexes, get_database, get_mongo_client
from app.main import create_app


@pytest.fixture(scope="session", autouse=True)
def test_db_lifecycle():
    """Ensure test database starts clean and is dropped after test session."""
    get_settings.cache_clear()
    settings = get_settings()
    client = get_mongo_client(settings)
    client.drop_database(settings.mongodb_db_name)
    db = get_database(settings)
    ensure_indexes(db)
    yield
    get_mongo_client(settings).drop_database(settings.mongodb_db_name)
    close_mongo_client()


@pytest.fixture()
def db():
    """Provide an active, clean handle to the isolated test database."""
    settings = get_settings()
    database = get_database(settings)
    for name in COLLECTIONS:
        database[name].delete_many({})
    ensure_indexes(database)
    return database


@pytest.fixture()
def client():
    """Provide a FastAPI TestClient bound to the test database."""
    app = create_app()
    with TestClient(app) as test_client:
        yield test_client
