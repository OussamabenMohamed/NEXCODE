"""FastAPI application entrypoint for NEXCODE."""

from __future__ import annotations

from contextlib import asynccontextmanager

from fastapi import FastAPI, status
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import JSONResponse
from slowapi import _rate_limit_exceeded_handler
from slowapi.errors import RateLimitExceeded

from app.api.admin_competitions import router as admin_competitions_router
from app.api.admin_problems import router as admin_problems_router
from app.api.admin_users import router as admin_users_router
from app.api.auth import router as auth_router
from app.api.competitions import router as competitions_router
from app.api.workspace import router as workspace_router
from app.core.config import get_settings
from app.core.database import close_mongo_client, ensure_indexes, get_database, ping_database
from app.core.security import limiter


@asynccontextmanager
async def lifespan(_app: FastAPI):
    """Initialize database indexes on startup and release client on shutdown."""
    db = get_database()
    ensure_indexes(db)
    yield
    close_mongo_client()


def create_app() -> FastAPI:
    """Create and configure the FastAPI application instance."""
    settings = get_settings()
    app = FastAPI(
        title="NEXCODE API",
        version="0.1.0",
        description="University Coding Competition Platform REST & WebSocket API",
        lifespan=lifespan,
    )

    limiter.enabled = settings.rate_limit_enabled
    app.state.limiter = limiter
    app.add_exception_handler(RateLimitExceeded, _rate_limit_exceeded_handler)

    app.add_middleware(
        CORSMiddleware,
        allow_origins=settings.cors_origin_list,
        allow_credentials=True,
        allow_methods=["GET", "POST", "PUT", "PATCH", "DELETE", "OPTIONS"],
        allow_headers=["Authorization", "Content-Type"],
    )

    app.include_router(auth_router)
    app.include_router(admin_users_router)
    app.include_router(competitions_router)
    app.include_router(admin_competitions_router)
    app.include_router(admin_problems_router)
    app.include_router(workspace_router)

    @app.get("/api/v1/health", tags=["system"])
    def health_check():
        """Report service and MongoDB connectivity status."""
        try:
            db = get_database()
            mongo_ok = ping_database(db)
        except Exception:
            return JSONResponse(
                status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
                content={"status": "degraded", "database": "unavailable"},
            )
        return {
            "status": "ok" if mongo_ok else "degraded",
            "service": settings.app_name,
            "database": "connected" if mongo_ok else "unavailable",
        }

    return app


app = create_app()
