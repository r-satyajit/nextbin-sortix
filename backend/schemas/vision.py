"""Pydantic schemas for AI vision classification and provider management."""

from pydantic import BaseModel, Field

from backend.models.enums import WasteCategory


class VisionClassifyResponse(BaseModel):
    """Structured waste classification output with normalized 0..1000 bounding box."""

    object_name: str
    category: WasteCategory
    confidence: float = Field(ge=0.0, le=1.0)
    bounding_box: list[int] = Field(min_length=4, max_length=4)
    estimated_value_inr: float
    provider: str
    raw_notes: str | None = None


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
