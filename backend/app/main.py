import logging
import time
import uuid

from fastapi import FastAPI, Request, Response, status
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import JSONResponse
from sqlalchemy import text, inspect as sa_inspect

from app.api.auth import router as auth_router
from app.api.billing import router as billing_router
from app.api.chat import router as chat_router
from app.api.datasets import router as dataset_router
from app.api.filters import router as filters_router
from app.api.workspaces import router as workspace_router
from app.api.ai import router as ai_router
from app.api.intelligence import router as intelligence_router
from app.api.predictions import router as predictions_router
from app.core.config import settings
from app.core.database import Base, engine

# Configure structured server logging
logging.basicConfig(
    level=logging.INFO,
    format="%(asctime)s [%(levelname)s] [%(name)s] %(message)s"
)
logger = logging.getLogger("sightloom.api")

_APP_STARTED_AT = time.time()
_SERVER_ERROR_METRICS = {"count_5xx": 0, "last_error_at": None}

# Optional Sentry error monitoring integration (activated automatically when SENTRY_DSN is set)
if getattr(settings, "SENTRY_DSN", None):
    try:
        import sentry_sdk
        sentry_sdk.init(dsn=settings.SENTRY_DSN, environment=settings.ENVIRONMENT)
        logger.info("Sentry error monitoring initialized.")
    except Exception as _sentry_err:
        logger.warning(f"Sentry initialization skipped: {_sentry_err}")

# In non-production or test mode, create tables if they don't exist
if settings.ENVIRONMENT != "production":
    Base.metadata.create_all(bind=engine)

# Safe lightweight column migration across PostgreSQL and SQLite
try:
    _insp = sa_inspect(engine)
    if _insp.has_table("users"):
        _existing_cols = {c["name"] for c in _insp.get_columns("users")}
        if "preferences_json" not in _existing_cols:
            with engine.begin() as _conn:
                _conn.execute(text("ALTER TABLE users ADD COLUMN preferences_json TEXT DEFAULT '{}'"))
except Exception as _mig_err:
    logger.warning(f"Startup preferences_json migration warning: {_mig_err}")

_is_prod = str(settings.ENVIRONMENT).lower() == "production"
app = FastAPI(
    title="SIGHTLOOM API",
    description="Commercial AI-Powered Business Intelligence Platform",
    version="1.0.0",
    debug=settings.DEBUG,
    docs_url=None if _is_prod else "/docs",
    redoc_url=None if _is_prod else "/redoc",
    openapi_url=None if _is_prod else "/openapi.json",
)

# -----------------------------------------------------------------------------
# Correlation ID & Observability Middleware
# -----------------------------------------------------------------------------
@app.middleware("http")
async def correlation_and_logging_middleware(request: Request, call_next):
    # Read client-provided correlation ID or generate a new UUID
    correlation_id = (
        request.headers.get("X-Correlation-ID")
        or request.headers.get("X-Request-ID")
        or uuid.uuid4().hex
    )
    request.state.correlation_id = correlation_id

    start_time = time.time()
    logger.info(f"[{correlation_id}] --> {request.method} {request.url.path}")

    try:
        response: Response = await call_next(request)
        process_time_ms = round((time.time() - start_time) * 1000, 2)
        response.headers["X-Correlation-ID"] = correlation_id
        logger.info(
            f"[{correlation_id}] <-- {request.method} {request.url.path} "
            f"Status: {response.status_code} ({process_time_ms}ms)"
        )
        return response
    except Exception as exc:
        process_time_ms = round((time.time() - start_time) * 1000, 2)
        _SERVER_ERROR_METRICS["count_5xx"] += 1
        _SERVER_ERROR_METRICS["last_error_at"] = time.time()
        logger.error(
            f"[{correlation_id}] <-- {request.method} {request.url.path} "
            f"FAILED with unhandled exception: {exc} ({process_time_ms}ms)",
            exc_info=True
        )
        return JSONResponse(
            status_code=status.HTTP_500_INTERNAL_SERVER_ERROR,
            content={
                "detail": f"An internal server error occurred. Please contact {settings.SUPPORT_EMAIL} with reference ID {correlation_id}.",
                "reference_id": correlation_id,
                "support_email": settings.SUPPORT_EMAIL,
            },
            headers={"X-Correlation-ID": correlation_id}
        )


# -----------------------------------------------------------------------------
# CORS Middleware
# -----------------------------------------------------------------------------
app.add_middleware(
    CORSMiddleware,
    allow_origins=settings.CORS_ORIGINS,
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
    expose_headers=["X-Correlation-ID", "Content-Disposition", "Retry-After"]
)

# -----------------------------------------------------------------------------
# Routers
# -----------------------------------------------------------------------------
app.include_router(auth_router)
app.include_router(billing_router)
app.include_router(workspace_router)
app.include_router(dataset_router)
app.include_router(filters_router)
app.include_router(ai_router)
app.include_router(chat_router)
app.include_router(intelligence_router)
app.include_router(predictions_router)


# -----------------------------------------------------------------------------
# Root & Health Probes (Liveness & Readiness)
# -----------------------------------------------------------------------------
@app.get("/")
def root():
    return {
        "message": "Welcome to SIGHTLOOM",
        "status": "running",
        "version": "1.0.0"
    }


@app.get("/health", status_code=status.HTTP_200_OK)
def liveness_probe():
    """Liveness probe: verifies basic HTTP service responsiveness."""
    return {"status": "healthy"}


@app.get("/health/ready", status_code=status.HTTP_200_OK)
def readiness_probe():
    """Readiness & uptime probe: validates database connectivity, local storage directory, and error counters."""
    import os
    try:
        with engine.connect() as conn:
            conn.execute(text("SELECT 1"))
        storage_writable = os.access(settings.STORAGE_DIR, os.W_OK)
        return {
            "status": "ready" if storage_writable else "degraded",
            "database": "connected",
            "storage_writable": storage_writable,
            "uptime_seconds": round(time.time() - _APP_STARTED_AT, 1),
            "errors_5xx": _SERVER_ERROR_METRICS["count_5xx"],
            "support_email": settings.SUPPORT_EMAIL,
        }
    except Exception as db_err:
        logger.error(f"Readiness check failed: Database connection error: {db_err}")
        return JSONResponse(
            status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
            content={
                "status": "unhealthy",
                "database": "disconnected",
                "detail": "Database connectivity check failed."
            }
        )
