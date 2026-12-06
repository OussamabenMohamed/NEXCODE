"""Shared pytest fixtures for isolated MongoDB testing."""

import os

import pytest
from fastapi.testclient import TestClient

os.environ.setdefault("MONGODB_DB_NAME", "nexcode_test")
os.environ.setdefault("JWT_SECRET_KEY", "test-secret-key-not-for-production-use-64-chars-long-0123456789")
os.environ.setdefault("RATE_LIMIT_ENABLED", "false")
os.environ.setdefault("JUDGE_RECOVER_ON_STARTUP", "false")

import app.core.database as database_module
from app.core.config import get_settings
from app.core.database import COLLECTIONS, close_mongo_client, ensure_indexes, get_database, get_mongo_client
from app.main import create_app


def _real_mongo_reachable() -> bool:
    """Return True when the configured MongoDB server answers a ping quickly."""
    from pymongo import MongoClient
    from pymongo.errors import PyMongoError

    try:
        probe = MongoClient(get_settings().mongodb_uri, serverSelectionTimeoutMS=800)
        probe.admin.command("ping")
        probe.close()
        return True
    except PyMongoError:
        return False


# Backend selection:
#   NEXCODE_TEST_BACKEND=mongo     -> require a real MongoDB (CI / local Ubuntu)
#   NEXCODE_TEST_BACKEND=mongomock -> in-memory mongomock (no server needed)
#   unset                          -> real MongoDB if reachable, otherwise mongomock
_backend = os.environ.get("NEXCODE_TEST_BACKEND", "").lower()
if _backend == "mongomock" or (_backend != "mongo" and not _real_mongo_reachable()):
    import mongomock

    database_module.MongoClient = mongomock.MongoClient  # type: ignore[assignment]
    USING_MONGOMOCK = True
else:
    USING_MONGOMOCK = False


def pytest_report_header(config):  # noqa: D103 - pytest hook
    return f"NEXCODE test database backend: {'mongomock (in-memory)' if USING_MONGOMOCK else 'real MongoDB'}"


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


class FakeJudge:
    """Stand-in for the isolated judge. Set ``verdict`` (or ``fail``) per test."""

    def __init__(self):
        self.verdict = "ACCEPTED"
        self.fail = False
        self.calls = []

    def run(self, *, language, source, tests, time_limit_ms, memory_limit_kb):
        from app.services.judge_client import JudgeResult, JudgeUnavailable

        self.calls.append({"language": language, "source": source, "tests": tests})
        if self.fail:
            raise JudgeUnavailable("simulated outage")
        passed = len(tests) if self.verdict == "ACCEPTED" else 0
        return JudgeResult(
            verdict=self.verdict,
            passed_tests=passed,
            total_tests=len(tests),
            time_ms=12,
            memory_kb=9000,
            message="" if self.verdict == "ACCEPTED" else "Wrong output on test 1.",
            compile_output="main.c:1: error: expected ';'" if self.verdict == "COMPILATION ERROR" else "",
        )


@pytest.fixture()
def fake_judge():
    return FakeJudge()


@pytest.fixture()
def client(fake_judge):
    """Provide a FastAPI TestClient bound to the test database (judge replaced by a fake)."""
    from app.services.judge_client import get_judge_client

    app = create_app()
    app.dependency_overrides[get_judge_client] = lambda: fake_judge
    with TestClient(app) as test_client:
        yield test_client
