"""Pydantic schemas for bin telemetry, state transitions, and hardware ingestion."""

from datetime import datetime
from typing import Literal

from pydantic import BaseModel, ConfigDict, Field

from backend.models.enums import BinState, WasteCategory


class HardwareCommandOut(BaseModel):
    """Hardware command history record."""

    model_config = ConfigDict(from_attributes=True)

    id: int
    command_type: str
    payload_json: dict
    status: str
    created_at: datetime
    acked_at: datetime | None


class BinOut(BaseModel):
    """Smart bin telemetry and operational state representation (never exposes key hashes)."""

    model_config = ConfigDict(from_attributes=True)

    bin_code: str
    location: str
    zone: str
    state: BinState
    capacity_liters: float
    fill_biodegradable: float
    fill_non_biodegradable: float
    fill_metal: float
    fill_non_segregatable: float
    device_key_prefix: str | None = None
    last_heartbeat_at: datetime | None
    created_at: datetime
    updated_at: datetime
    recent_commands: list[HardwareCommandOut] = []


class BinPowerRequest(BaseModel):
    """Power control command payload."""

    action: Literal["on", "off"]


class ResetBagsRequest(BaseModel):
    """Compartment bag reset payload."""

    categories: list[WasteCategory] = Field(min_length=1)


class SimulateDropRequest(BaseModel):
    """Operator simulated drop payload."""

    category: WasteCategory
    fill_delta: float = Field(default=5.0, ge=0.0, le=100.0)
    object_name: str = Field(default="Simulated Item", min_length=1, max_length=120)
    confidence: float = Field(default=0.92, ge=0.0, le=1.0)
    app_user_id: int | None = None
    user_code: str | None = Field(default=None, max_length=32)
    bbox: list[int] | None = Field(default=None, min_length=4, max_length=4)
    vision_run_id: int | None = None


class SimulateDropResponse(BaseModel):
    """Response after simulated or confirmed drop."""

    disposal_log_id: int
    bin: BinOut


class HardwareHeartbeatResponse(BaseModel):
    """Acknowledgment for device heartbeat."""

    status: str = "ok"
    bin_code: str
    state: BinState
    last_heartbeat_at: datetime


class HardwareTelemetryRequest(BaseModel):
    """Device compartment fill telemetry payload."""

    fills: dict[WasteCategory, float] | None = None
    fill_biodegradable: float | None = Field(default=None, ge=0.0)
    fill_non_biodegradable: float | None = Field(default=None, ge=0.0)
    fill_metal: float | None = Field(default=None, ge=0.0)
    fill_non_segregatable: float | None = Field(default=None, ge=0.0)

    def resolved_fills(self) -> dict[WasteCategory, float]:
        """Merge explicit fills map and individual compartment fields."""
        result: dict[WasteCategory, float] = dict(self.fills or {})
        mapping = (
            (WasteCategory.BIODEGRADABLE, self.fill_biodegradable),
            (WasteCategory.NON_BIODEGRADABLE, self.fill_non_biodegradable),
            (WasteCategory.METAL, self.fill_metal),
            (WasteCategory.NON_SEGREGATABLE, self.fill_non_segregatable),
        )
        for category, val in mapping:
            if val is not None:
                result[category] = val
        return result


class HardwareDropConfirmRequest(BaseModel):
    """Device drop confirmation payload after chute rotation."""

    category: WasteCategory
    fill_delta: float = Field(default=5.0, ge=0.0, le=100.0)
    object_name: str = Field(default="Detected Item", min_length=1, max_length=120)
    confidence: float = Field(default=0.9, ge=0.0, le=1.0)
    bbox: list[int] | None = None
    app_user_id: int | None = None


class SimulateFillsRequest(BaseModel):
    """Admin simulator payload setting absolute compartment fills (0.0-100.0)."""

    fill_biodegradable: float | None = Field(default=None, ge=0.0, le=100.0)
    fill_non_biodegradable: float | None = Field(default=None, ge=0.0, le=100.0)
    fill_metal: float | None = Field(default=None, ge=0.0, le=100.0)
    fill_non_segregatable: float | None = Field(default=None, ge=0.0, le=100.0)

    def resolved_fills(self) -> dict[WasteCategory, float]:
        """Extract provided compartment fill values into a category map."""
        result: dict[WasteCategory, float] = {}
        mapping = (
            (WasteCategory.BIODEGRADABLE, self.fill_biodegradable),
            (WasteCategory.NON_BIODEGRADABLE, self.fill_non_biodegradable),
            (WasteCategory.METAL, self.fill_metal),
            (WasteCategory.NON_SEGREGATABLE, self.fill_non_segregatable),
        )
        for category, val in mapping:
            if val is not None:
                result[category] = val
        return result


class BinDropOut(BaseModel):
    """Recent disposal drop summary for a bin compartment."""

    model_config = ConfigDict(from_attributes=True)

    id: int
    object_name: str
    category: WasteCategory
    confidence: float
    user_code: str | None = None
    created_at: datetime
