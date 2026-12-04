"""Production configuration guard and HTTP security headers."""

import pytest

from app.core.config import Settings


def test_security_headers_on_api_responses(client):
    resp = client.get("/api/v1/health")
    assert resp.headers["x-content-type-options"] == "nosniff"
    assert resp.headers["x-frame-options"] == "DENY"
    assert resp.headers["referrer-policy"] == "no-referrer"
    assert resp.headers["cache-control"] == "no-store"


def test_cors_only_allows_configured_origin(client):
    ok = client.options("/api/v1/health", headers={"Origin": "http://localhost:3000", "Access-Control-Request-Method": "GET"})
    assert ok.headers.get("access-control-allow-origin") == "http://localhost:3000"
    bad = client.options("/api/v1/health", headers={"Origin": "https://evil.example", "Access-Control-Request-Method": "GET"})
    assert "access-control-allow-origin" not in bad.headers


@pytest.mark.parametrize(
    "overrides, fragment",
    [
        ({"jwt_secret_key": "CHANGE_ME_GENERATE_STRONG_RANDOM_SECRET"}, "JWT_SECRET_KEY"),
        ({"jwt_secret_key": "short"}, "JWT_SECRET_KEY"),
        ({"judge_auth_token": ""}, "JUDGE_AUTH_TOKEN"),
        ({"cors_origins": "*"}, "CORS_ORIGINS"),
        ({"debug": True}, "DEBUG"),
    ],
)
def test_production_refuses_unsafe_config(overrides, fragment):
    base = {"jwt_secret_key": "x" * 64, "judge_auth_token": "y" * 40, "cors_origins": "https://nexcode.example"}
    base.update(overrides)
    problems = Settings(_env_file=None, **base).production_problems()
    assert any(fragment in p for p in problems)


def test_production_accepts_safe_config():
    assert Settings(_env_file=None, jwt_secret_key="x" * 64, judge_auth_token="y" * 40,
                    cors_origins="https://nexcode.example").production_problems() == []


def test_app_will_not_start_in_production_with_defaults(monkeypatch):
    from app.core.config import get_settings
    from app.main import create_app

    monkeypatch.setenv("APP_ENV", "production")
    monkeypatch.setenv("JWT_SECRET_KEY", "dev-only-change-in-production-secret-key-min-32-chars")
    get_settings.cache_clear()
    try:
        with pytest.raises(RuntimeError, match="Refusing to start"):
            create_app()
    finally:
        monkeypatch.undo()
        get_settings.cache_clear()
