"""FastAPI application entrypoint for NEXCODE."""

from __future__ import annotations

from contextlib import asynccontextmanager

from fastapi import FastAPI, status
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import JSONResponse

from app.core.config import get_settings
from app.core.database import close_mongo_client, ensure_indexes, get_database, ping_database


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

    app.add_middleware(
        CORSMiddleware,
        allow_origins=settings.cors_origin_list,
        allow_credentials=True,
        allow_methods=["GET", "POST", "PUT", "PATCH", "DELETE", "OPTIONS"],
        allow_headers=["Authorization", "Content-Type"],
    )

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
