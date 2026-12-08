"""FastAPI application entrypoint."""

from contextlib import asynccontextmanager

from fastapi import FastAPI, Request, status
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import JSONResponse

from backend.config import settings
from backend.database import SessionLocal, init_db
from backend.routers import (
    auth,
    bins,
    dashboard,
    disputes,
    economics,
    employees,
    hardware,
    health,
    profile,
    vision,
)
from backend.seed import seed_database


@asynccontextmanager
async def lifespan(_app: FastAPI):
    """Initialize relational tables and idempotent demo fixtures on startup."""
    init_db()
    with SessionLocal() as db:
        seed_database(db)
    yield


def create_app() -> FastAPI:
    """Build and configure the FastAPI application instance."""
    application = FastAPI(
        title=settings.APP_NAME,
        version="1.0.0",
        lifespan=lifespan,
    )

    application.add_middleware(
        CORSMiddleware,
        allow_origins=settings.cors_origins_list,
        allow_credentials=True,
        allow_methods=["*"],
        allow_headers=["*"],
    )

    @application.exception_handler(ValueError)
    async def _value_error_handler(_request: Request, exc: ValueError) -> JSONResponse:
        return JSONResponse(
            status_code=status.HTTP_422_UNPROCESSABLE_CONTENT,
            content={"detail": str(exc)},
        )

    @application.exception_handler(RuntimeError)
    async def _runtime_error_handler(_request: Request, exc: RuntimeError) -> JSONResponse:
        return JSONResponse(
            status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
            content={"detail": str(exc)},
        )

    application.include_router(health.router, prefix=settings.API_V1_PREFIX)
    application.include_router(auth.router, prefix=settings.API_V1_PREFIX)
    application.include_router(profile.router, prefix=settings.API_V1_PREFIX)
    application.include_router(employees.router, prefix=settings.API_V1_PREFIX)
    application.include_router(dashboard.router, prefix=settings.API_V1_PREFIX)
    application.include_router(bins.router, prefix=settings.API_V1_PREFIX)
    application.include_router(hardware.router, prefix=settings.API_V1_PREFIX)
    application.include_router(vision.router, prefix=settings.API_V1_PREFIX)
    application.include_router(economics.router, prefix=settings.API_V1_PREFIX)
    application.include_router(disputes.router, prefix=settings.API_V1_PREFIX)
    return application


app = create_app()
