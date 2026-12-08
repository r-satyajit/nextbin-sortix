"""Runtime vision provider registry, classification orchestration, and rate-card enrichment."""

import time

from fastapi import HTTPException, status
from sqlalchemy import select
from sqlalchemy.orm import Session

from backend.adapters.vision import (
    BaseVisionProvider,
    GeminiVisionProvider,
    MockVisionProvider,
    YoloVisionProvider,
)
from backend.config import settings
from backend.models.economics import RateCard
from backend.models.employee import Employee
from backend.models.enums import WASTE_CATEGORY_ANGLES
from backend.models.vision import VisionRun
from backend.services.audit_service import record_audit_log

SUPPORTED_VISION_PROVIDERS: tuple[str, ...] = ("mock", "gemini", "yolo")


class VisionRegistry:
    """In-memory runtime registry for active AI vision provider selection."""

    def __init__(self) -> None:
        self._providers: dict[str, BaseVisionProvider] = {
            "mock": MockVisionProvider(),
            "gemini": GeminiVisionProvider(),
            "yolo": YoloVisionProvider(),
        }
        initial = settings.VISION_PROVIDER.strip().lower()
        self._active_name: str = initial if initial in self._providers else "mock"

    @property
    def active_provider_name(self) -> str:
        """Return currently selected provider name."""
        return self._active_name

    def reset(self) -> None:
        """Reset active provider back to configured settings default."""
        initial = settings.VISION_PROVIDER.strip().lower()
        self._active_name = initial if initial in self._providers else "mock"

    def get_active_provider(self) -> BaseVisionProvider:
        """Return the currently active BaseVisionProvider instance."""
        return self._providers[self._active_name]

    def describe_providers(self) -> dict:
        """Return active provider and metadata for all supported providers."""
        active = self.get_active_provider()
        return {
            "active_provider": active.provider_name,
            "is_configured": active.is_configured(),
            "available_providers": [
                {
                    "name": name,
                    "is_configured": provider.is_configured(),
                }
                for name, provider in self._providers.items()
            ],
        }

    def set_active_provider(self, provider_name: str) -> BaseVisionProvider:
        """Switch the active vision provider or raise HTTP 422 if unsupported."""
        normalized = provider_name.strip().lower()
        if normalized not in self._providers:
            raise HTTPException(
                status_code=status.HTTP_422_UNPROCESSABLE_CONTENT,
                detail=(
                    f"Unsupported vision provider '{provider_name}'. "
                    f"Supported providers: {', '.join(SUPPORTED_VISION_PROVIDERS)}"
                ),
            )
        self._active_name = normalized
        return self._providers[normalized]


vision_registry = VisionRegistry()


def get_provider_status() -> dict:
    """Return active vision provider and configuration status."""
    return vision_registry.describe_providers()


def switch_vision_provider(db: Session, *, provider_name: str, actor: Employee) -> dict:
    """Switch active vision provider and record an immutable audit log entry."""
    previous = vision_registry.active_provider_name
    provider = vision_registry.set_active_provider(provider_name)
    record_audit_log(
        db,
        actor=actor,
        action="VISION_PROVIDER_SWITCHED",
        target_type="vision_provider",
        target_id=provider.provider_name,
        details={"previous_provider": previous, "new_provider": provider.provider_name},
    )
    db.commit()
    return vision_registry.describe_providers()


def classify_waste_image(
    db: Session,
    *,
    image_bytes: bytes,
    mime_type: str,
    filename: str | None = None,
    actor: Employee | None = None,
) -> dict:
    """Classify an uploaded image using the active vision provider, persist run, and enrich rates."""
    if not image_bytes:
        raise HTTPException(
            status_code=status.HTTP_422_UNPROCESSABLE_CONTENT,
            detail="Uploaded image file is empty",
        )

    provider = vision_registry.get_active_provider()
    started = time.perf_counter()
    result = provider.classify_image(
        image_bytes=image_bytes,
        mime_type=mime_type or "image/jpeg",
        filename=filename,
    )
    latency_ms = max(0, int(round((time.perf_counter() - started) * 1000)))
    rate_card = db.scalar(select(RateCard).where(RateCard.category == result.category))
    estimated_value_inr = rate_card.rate_per_item_inr if rate_card else 0.0
    chute_angle_deg = WASTE_CATEGORY_ANGLES[result.category]

    run = VisionRun(
        actor_employee_id=actor.id if actor else None,
        actor_code=actor.employee_code if actor else "SYSTEM",
        object_name=result.object_name,
        category=result.category,
        chute_angle_deg=chute_angle_deg,
        confidence=result.confidence,
        bounding_box=result.bounding_box,
        estimated_value_inr=estimated_value_inr,
        provider=result.provider,
        latency_ms=latency_ms,
        raw_notes=result.raw_notes,
        routing_outcome="INSPECTED",
    )
    db.add(run)
    db.commit()
    db.refresh(run)

    return {
        "run_id": run.id,
        "object_name": result.object_name,
        "category": result.category,
        "chute_angle_deg": chute_angle_deg,
        "confidence": result.confidence,
        "bounding_box": result.bounding_box,
        "estimated_value_inr": estimated_value_inr,
        "provider": result.provider,
        "latency_ms": latency_ms,
        "raw_notes": result.raw_notes,
    }


def list_vision_runs(db: Session, *, limit: int = 20) -> list[VisionRun]:
    """Return recent persisted vision classification runs ordered newest first."""
    return list(
        db.scalars(
            select(VisionRun)
            .order_by(VisionRun.id.desc())
            .limit(limit)
        ).all()
    )
