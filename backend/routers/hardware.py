"""Device-authenticated physical/simulated hardware ingestion endpoints."""

from fastapi import APIRouter, Depends, Header
from sqlalchemy.orm import Session

from backend.database import get_db
from backend.models.bin import Bin
from backend.schemas.bins import (
    BinOut,
    HardwareCommandOut,
    HardwareDropConfirmRequest,
    HardwareHeartbeatResponse,
    HardwareTelemetryRequest,
    SimulateDropResponse,
)
from backend.services import bin_service
from backend.services.ws_hub import ws_hub

router = APIRouter(prefix="/hardware/bins", tags=["hardware"])


def _get_authenticated_bin(
    bin_code: str,
    x_device_key: str | None = Header(default=None, alias="X-Device-Key"),
    db: Session = Depends(get_db),
) -> Bin:
    """Verify X-Device-Key header for hardware endpoints."""
    return bin_service.verify_device_key(db, bin_code, x_device_key)


def _serialize_hardware_bin(db: Session, bin_obj: Bin) -> BinOut:
    out = BinOut.model_validate(bin_obj)
    out.device_key_prefix = None
    out.recent_commands = [
        HardwareCommandOut.model_validate(cmd)
        for cmd in bin_service.get_recent_commands(db, bin_obj.id)
    ]
    return out


async def _broadcast_events(events: list[tuple[str, dict]]) -> None:
    for event_name, payload in events:
        await ws_hub.broadcast(event_name, payload)


@router.post("/{bin_code}/heartbeat", response_model=HardwareHeartbeatResponse)
def device_heartbeat(
    bin_obj: Bin = Depends(_get_authenticated_bin),
    db: Session = Depends(get_db),
) -> HardwareHeartbeatResponse:
    """Record a device heartbeat timestamp."""
    updated = bin_service.record_heartbeat(db, bin_obj=bin_obj)
    return HardwareHeartbeatResponse(
        bin_code=updated.bin_code,
        state=updated.state,
        last_heartbeat_at=updated.last_heartbeat_at,
    )


@router.post("/{bin_code}/telemetry", response_model=BinOut)
async def device_telemetry(
    body: HardwareTelemetryRequest,
    bin_obj: Bin = Depends(_get_authenticated_bin),
    db: Session = Depends(get_db),
) -> BinOut:
    """Ingest ultrasonic compartment fills from hardware and enforce 100% lockout."""
    updated, events = bin_service.ingest_telemetry(
        db,
        bin_obj=bin_obj,
        fills=body.resolved_fills(),
    )
    await _broadcast_events(events)
    return _serialize_hardware_bin(db, updated)


@router.post("/{bin_code}/drop-confirm", response_model=SimulateDropResponse)
async def device_drop_confirm(
    body: HardwareDropConfirmRequest,
    bin_obj: Bin = Depends(_get_authenticated_bin),
    db: Session = Depends(get_db),
) -> SimulateDropResponse:
    """Confirm physical disposal drop and update telemetry + disposal ledger."""
    updated, disposal_log_id, events = bin_service.process_drop(
        db,
        bin_obj=bin_obj,
        category=body.category,
        fill_delta=body.fill_delta,
        object_name=body.object_name,
        confidence=body.confidence,
        bbox=body.bbox,
        app_user_id=body.app_user_id,
        actor=None,
        source="HARDWARE_DROP_CONFIRM",
    )
    await _broadcast_events(events)
    return SimulateDropResponse(
        disposal_log_id=disposal_log_id,
        bin=_serialize_hardware_bin(db, updated),
    )


@router.get("/{bin_code}/commands", response_model=list[HardwareCommandOut])
def device_commands(
    bin_obj: Bin = Depends(_get_authenticated_bin),
    db: Session = Depends(get_db),
) -> list[HardwareCommandOut]:
    """Return pending hardware commands queued for the bin and mark them SENT."""
    commands = bin_service.fetch_pending_hardware_commands(db, bin_obj=bin_obj)
    return [HardwareCommandOut.model_validate(cmd) for cmd in commands]
