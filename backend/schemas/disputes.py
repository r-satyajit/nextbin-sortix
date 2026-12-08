"""Pydantic schemas for AI dispute review and resolution."""

from datetime import datetime
from typing import Literal

from pydantic import BaseModel, ConfigDict

from backend.models.enums import WasteCategory


class DisputeOut(BaseModel):
    """AI classification dispute record with bounding-box SVG snapshot."""

    model_config = ConfigDict(from_attributes=True)

    id: int
    dispute_code: str
    disposal_log_id: int
    app_user_id: int
    user_code: str | None = None
    bin_code: str | None = None
    object_name: str | None = None
    confidence: float | None = None
    adapter_mode: str | None = None
    applied_rate_inr: float | None = None
    user_reward_inr: float | None = None
    user_purity_rate: float | None = None
    reviewer_code: str | None = None
    original_category: WasteCategory
    claimed_category: WasteCategory
    status: str
    snapshot_svg: str
    bbox_json: list[int]
    reason: str
    review_notes: str | None
    resolved_at: datetime | None
    created_at: datetime


class DisputeResolveRequest(BaseModel):
    """Payload to approve or reject a pending dispute."""

    decision: Literal["APPROVED", "REJECTED"]
    corrected_category: WasteCategory | None = None
    review_notes: str | None = None


class DisputeResolveResponse(BaseModel):
    """Resolution response including reward delta in INR."""

    dispute: DisputeOut
    reward_delta_inr: float
