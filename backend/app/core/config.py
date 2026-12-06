"""Application settings loaded from environment variables."""

from functools import lru_cache
from pathlib import Path
from typing import List

from pydantic import Field
from pydantic_settings import BaseSettings, SettingsConfigDict


ROOT_DIR = Path(__file__).resolve().parents[3]


class Settings(BaseSettings):
    """Runtime configuration for the NEXCODE FastAPI service."""

    app_name: str = "NEXCODE"
    app_env: str = "development"
    debug: bool = False

    backend_host: str = "0.0.0.0"
    backend_port: int = 8000
    cors_origins: str = "http://localhost:3000"

    mongodb_uri: str = "mongodb://localhost:27017"
    mongodb_db_name: str = "nexcode"

    jwt_secret_key: str = Field(default="dev-only-change-in-production-secret-key-min-32-chars")
    jwt_algorithm: str = "HS256"
    access_token_expire_minutes: int = 120
    password_min_length: int = 8

    rate_limit_enabled: bool = True
    rate_limit_auth: str = "10/minute"
    rate_limit_submit: str = "15/minute"
    max_submission_bytes: int = 65536

    judge_provider: str = "nexjudge"  # nexjudge | judge0
    judge_api_url: str = "http://localhost:8080"
    judge_auth_token: str = ""
    judge_timeout_seconds: int = 120  # whole submission (all tests)
    judge_poll_interval_ms: int = 250
    judge_recover_on_startup: bool = True

    model_config = SettingsConfigDict(
        env_file=str(ROOT_DIR / ".env"),
        env_file_encoding="utf-8",
        extra="ignore",
    )

    def production_problems(self) -> List[str]:
        """Configuration mistakes that must stop a production server from starting."""
        problems: List[str] = []
        secret = self.jwt_secret_key
        if len(secret) < 32 or "change" in secret.lower() or secret.startswith("dev-only"):
            problems.append("JWT_SECRET_KEY must be a random value of at least 32 characters.")
        if len(self.judge_auth_token) < 24 or "change" in self.judge_auth_token.lower():
            problems.append("JUDGE_AUTH_TOKEN must be a random value of at least 24 characters.")
        if "*" in self.cors_origin_list:
            problems.append("CORS_ORIGINS must list your frontend URL(s), not '*'.")
        if self.debug:
            problems.append("DEBUG must be false in production.")
        return problems

    @property
    def cors_origin_list(self) -> List[str]:
        """Return parsed, non-empty CORS origin URLs."""
        return [origin.strip() for origin in self.cors_origins.split(",") if origin.strip()]


@lru_cache(maxsize=1)
def get_settings() -> Settings:
    """Return cached Settings instance."""
    return Settings()
