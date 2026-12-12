"""FastAPI entry point for ScopePilot."""

from __future__ import annotations

import logging
from contextlib import asynccontextmanager
from pathlib import Path

from fastapi import FastAPI, HTTPException, Request
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import JSONResponse
from fastapi.staticfiles import StaticFiles
from sqlalchemy import text

from app.config import get_settings
from app.database import Base, engine
from app.routers import auth, projects, samples

logging.basicConfig(
    level=logging.INFO,
    format="%(asctime)s %(levelname)s [%(name)s] %(message)s",
)
logger = logging.getLogger("scopepilot")
settings = get_settings()


@asynccontextmanager
async def lifespan(_: FastAPI):
    settings.validate_production_readiness()
    # In production, Alembic runs migrations (`alembic upgrade head`) before uvicorn starts.
    # For quick local development, initialize missing tables automatically if running in development mode.
    if settings.app_env == "development":
        Base.metadata.create_all(bind=engine)
    logger.info("ScopePilot API started (env=%s, llm_configured=%s)", settings.app_env, settings.is_llm_configured)
    yield


app = FastAPI(
    title=settings.app_name,
    version="1.0.0",
    lifespan=lifespan,
)

app.add_middleware(
    CORSMiddleware,
    allow_origins=settings.cors_origin_list,
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)


@app.exception_handler(HTTPException)
async def http_exception_handler(_: Request, exc: HTTPException) -> JSONResponse:
    return JSONResponse(
        status_code=exc.status_code,
        content={"error": {"code": exc.status_code, "message": exc.detail}},
    )


@app.exception_handler(Exception)
async def unhandled_exception_handler(_: Request, exc: Exception) -> JSONResponse:
    logger.exception("Unhandled server error: %s", exc)
    return JSONResponse(
        status_code=500,
        content={"error": {"code": 500, "message": "An unexpected server error occurred."}},
    )


@app.get("/health")
def health_check():
    try:
        with engine.connect() as conn:
            conn.execute(text("SELECT 1"))
        db_ok = True
    except Exception as exc:
        logger.error("Health check DB failure: %s", exc)
        return JSONResponse(
            status_code=503,
            content={"status": "degraded", "database": "unreachable", "llm_configured": settings.is_llm_configured},
        )
    return {
        "status": "ok",
        "database": "connected" if db_ok else "unreachable",
        "llm_configured": settings.is_llm_configured,
    }


app.include_router(auth.router)
app.include_router(samples.router)
app.include_router(projects.router)

# Optionally serve ./frontend if present on disk (handy for single-origin local dev or Render monolithic fallback)
FRONTEND_DIR = Path(__file__).resolve().parents[2] / "frontend"
if FRONTEND_DIR.exists():
    app.mount("/", StaticFiles(directory=str(FRONTEND_DIR), html=True), name="frontend")
