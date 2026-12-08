"""Operational bin fleet telemetry, control, and WebSocket routes."""

from fastapi import APIRouter, Depends, Query, WebSocket, WebSocketDisconnect
from sqlalchemy.orm import Session

from backend.database import get_db
from backend.models.bin import Bin
from backend.models.employee import Employee
from backend.models.enums import EmployeeRole, WasteCategory
from backend.schemas.bins import (
    BinDropOut,
    BinOut,
    BinPowerRequest,
    HardwareCommandOut,
    ResetBagsRequest,
    SimulateDropRequest,
    SimulateDropResponse,
    SimulateFillsRequest,
)
from backend.schemas.economics import AuditLogOut
from backend.services import auth_service, bin_service
from backend.services.ws_hub import authenticate_websocket, ws_hub

router = APIRouter(tags=["bins"])

_bin_control_guard = auth_service.require_roles(
    EmployeeRole.SUPER_ADMIN,
    EmployeeRole.FIELD_STAFF,
)
_super_admin_guard = auth_service.require_roles(EmployeeRole.SUPER_ADMIN)


def _serialize_bin(db: Session, bin_obj: Bin, viewer: Employee) -> BinOut:
    commands = bin_service.get_recent_commands(db, bin_obj.id)
    out = BinOut.model_validate(bin_obj)
    if viewer.role != EmployeeRole.SUPER_ADMIN:
        out.device_key_prefix = None
    out.recent_commands = [HardwareCommandOut.model_validate(cmd) for cmd in commands]
    return out


async def _broadcast_events(events: list[tuple[str, dict]]) -> None:
    for event_name, payload in events:
        await ws_hub.broadcast(event_name, payload)


@router.get("/bins", response_model=list[BinOut])
def list_bins(
    current_employee: Employee = Depends(auth_service.get_current_employee),
    db: Session = Depends(get_db),
) -> list[BinOut]:
    """List all bins with telemetry and recent command history."""
    return [_serialize_bin(db, b, current_employee) for b in bin_service.list_bins(db)]


@router.get("/bins/{bin_code}", response_model=BinOut)
def get_bin(
    bin_code: str,
    current_employee: Employee = Depends(auth_service.get_current_employee),
    db: Session = Depends(get_db),
) -> BinOut:
    """Retrieve a single bin's telemetry, state, and recent hardware commands."""
    bin_obj = bin_service.get_bin_or_404(db, bin_code)
    return _serialize_bin(db, bin_obj, current_employee)


@router.post("/bins/{bin_code}/power", response_model=BinOut)
async def power_bin(
    bin_code: str,
    body: BinPowerRequest,
    actor: Employee = Depends(_bin_control_guard),
    db: Session = Depends(get_db),
) -> BinOut:
    """Turn bin power on or off (SUPER_ADMIN or FIELD_STAFF)."""
    bin_obj, events = bin_service.power_bin(db, bin_code=bin_code, action=body.action, actor=actor)
    await _broadcast_events(events)
    return _serialize_bin(db, bin_obj, actor)


@router.post("/bins/{bin_code}/unlock", response_model=BinOut)
async def unlock_bin(
    bin_code: str,
    actor: Employee = Depends(_bin_control_guard),
    db: Session = Depends(get_db),
) -> BinOut:
    """Unlock bin service door for maintenance (SUPER_ADMIN or FIELD_STAFF)."""
    bin_obj, events = bin_service.unlock_bin(db, bin_code=bin_code, actor=actor)
    await _broadcast_events(events)
    return _serialize_bin(db, bin_obj, actor)


@router.post("/bins/{bin_code}/reset-bags", response_model=BinOut)
async def reset_bags(
    bin_code: str,
    body: ResetBagsRequest,
    actor: Employee = Depends(_bin_control_guard),
    db: Session = Depends(get_db),
) -> BinOut:
    """Reset specified compartment fill levels to 0% while unlocked (SUPER_ADMIN or FIELD_STAFF)."""
    bin_obj, events = bin_service.reset_bags(
        db,
        bin_code=bin_code,
        categories=body.categories,
        actor=actor,
    )
    await _broadcast_events(events)
    return _serialize_bin(db, bin_obj, actor)


@router.post("/bins/{bin_code}/lock", response_model=BinOut)
async def lock_bin(
    bin_code: str,
    actor: Employee = Depends(_bin_control_guard),
    db: Session = Depends(get_db),
) -> BinOut:
    """Lock service door and restore ACTIVE state when no compartment is full."""
    bin_obj, events = bin_service.lock_bin(db, bin_code=bin_code, actor=actor)
    await _broadcast_events(events)
    return _serialize_bin(db, bin_obj, actor)


@router.post("/bins/{bin_code}/simulate-drop", response_model=SimulateDropResponse)
async def simulate_drop(
    bin_code: str,
    body: SimulateDropRequest,
    actor: Employee = Depends(_bin_control_guard),
    db: Session = Depends(get_db),
) -> SimulateDropResponse:
    """Simulate a waste disposal drop into a bin compartment."""
    bin_obj = bin_service.get_bin_or_404(db, bin_code)
    updated_bin, disposal_log_id, events = bin_service.process_drop(
        db,
        bin_obj=bin_obj,
        category=body.category,
        fill_delta=body.fill_delta,
        object_name=body.object_name,
        confidence=body.confidence,
        bbox=body.bbox,
        app_user_id=body.app_user_id,
        user_code=body.user_code,
        vision_run_id=body.vision_run_id,
        actor=actor,
        source="SIMULATE_DROP",
    )
    await _broadcast_events(events)
    return SimulateDropResponse(
        disposal_log_id=disposal_log_id,
        bin=_serialize_bin(db, updated_bin, actor),
    )


@router.post("/bins/{bin_code}/simulate-fills", response_model=BinOut)
async def simulate_fills(
    bin_code: str,
    body: SimulateFillsRequest,
    actor: Employee = Depends(_super_admin_guard),
    db: Session = Depends(get_db),
) -> BinOut:
    """Apply simulated compartment fill percentages (SUPER_ADMIN only)."""
    updated_bin, events = bin_service.simulate_fills(
        db,
        bin_code=bin_code,
        fills=body.resolved_fills(),
        actor=actor,
    )
    await _broadcast_events(events)
    return _serialize_bin(db, updated_bin, actor)


@router.get("/bins/{bin_code}/drops", response_model=list[BinDropOut])
def list_bin_drops(
    bin_code: str,
    category: WasteCategory | None = Query(default=None),
    limit: int = Query(default=10, ge=1, le=50),
    _employee: Employee = Depends(auth_service.get_current_employee),
    db: Session = Depends(get_db),
) -> list[BinDropOut]:
    """List recent disposal drops for a bin, optionally filtered by compartment."""
    drops = bin_service.list_bin_drops(db, bin_code=bin_code, category=category, limit=limit)
    results: list[BinDropOut] = []
    for drop in drops:
        out = BinDropOut.model_validate(drop)
        out.user_code = drop.app_user.user_code if drop.app_user else None
        results.append(out)
    return results


@router.get("/bins/{bin_code}/history", response_model=list[AuditLogOut])
def list_bin_history(
    bin_code: str,
    limit: int = Query(default=25, ge=1, le=100),
    _actor: Employee = Depends(_bin_control_guard),
    db: Session = Depends(get_db),
) -> list[AuditLogOut]:
    """List recent bin-scoped service and safety state audit events."""
    logs = bin_service.list_bin_history(db, bin_code=bin_code, limit=limit)
    return [AuditLogOut.model_validate(entry) for entry in logs]


@router.websocket("/ws/telemetry")
async def websocket_telemetry(
    websocket: WebSocket,
    db: Session = Depends(get_db),
) -> None:
    """JWT-authenticated WebSocket telemetry stream."""
    employee = await authenticate_websocket(websocket, db)
    if employee is None:
        return
    await ws_hub.connect(websocket)
    try:
        while True:
            await websocket.receive_text()
    except WebSocketDisconnect:
        ws_hub.disconnect(websocket)
    except Exception:
        ws_hub.disconnect(websocket)
