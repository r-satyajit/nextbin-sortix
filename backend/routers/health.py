"""Public health check router."""

from fastapi import APIRouter, Depends
from sqlalchemy import text
from sqlalchemy.orm import Session

from backend.config import settings
from backend.database import get_db

router = APIRouter(tags=["health"])


def get_active_vision_provider_name() -> str:
    """Return active vision provider identifier without circular router coupling."""
    try:
        from backend.services.vision_service import vision_registry

        return vision_registry.active_provider_name
    except ImportError:
        return settings.VISION_PROVIDER


def get_active_hardware_adapter_name() -> str:
    """Return active hardware adapter identifier."""
    try:
        from backend.adapters.hardware import get_hardware_adapter

        return get_hardware_adapter().adapter_name
    except ImportError:
        return settings.HARDWARE_ADAPTER


@router.get("/health")
def health_check(db: Session = Depends(get_db)) -> dict:
    """Return API readiness, database connectivity, and active adapter identifiers."""
    db.execute(text("SELECT 1"))
    return {
        "status": "ok",
        "database": "ok",
        "hardware_adapter": get_active_hardware_adapter_name(),
        "vision_provider": get_active_vision_provider_name(),
    }
