"""Pydantic schemas for AI vision classification and provider management."""

from datetime import datetime

from pydantic import BaseModel, ConfigDict, Field

from backend.models.enums import WasteCategory


class VisionClassifyResponse(BaseModel):
    """Structured waste classification output with normalized 0..1000 bounding box."""

    run_id: int
    object_name: str
    category: WasteCategory
    chute_angle_deg: int
    confidence: float = Field(ge=0.0, le=1.0)
    bounding_box: list[int] = Field(min_length=4, max_length=4)
    estimated_value_inr: float
    provider: str
    latency_ms: int = Field(ge=0)
    raw_notes: str | None = None


class VisionRunOut(BaseModel):
    """Persisted vision classification run summary."""

    model_config = ConfigDict(from_attributes=True)

    id: int
    actor_code: str
    object_name: str
    category: WasteCategory
    chute_angle_deg: int
    confidence: float
    bounding_box: list[int]
    estimated_value_inr: float
    provider: str
    latency_ms: int
    raw_notes: str | None = None
    routing_outcome: str
    bin_code: str | None = None
    disposal_log_id: int | None = None
    created_at: datetime


class VisionProviderInfo(BaseModel):
    """Availability status of a single vision provider backend."""

    name: str
    is_configured: bool


class VisionProviderStatusResponse(BaseModel):
    """Active provider and supported provider inventory."""

    active_provider: str
    is_configured: bool
    available_providers: list[VisionProviderInfo]


class VisionProviderSwitchRequest(BaseModel):
    """Payload to switch the active runtime vision provider."""

    provider: str = Field(min_length=1, max_length=32)
