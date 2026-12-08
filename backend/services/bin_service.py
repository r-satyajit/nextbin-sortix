"""Bin telemetry, safety state machine, device authentication, and hardware orchestration."""

import hmac
from datetime import datetime, timezone

from fastapi import HTTPException, status
from sqlalchemy import select
from sqlalchemy.orm import Session

from backend.adapters.hardware import get_hardware_adapter
from backend.adapters.vision import clamp_bbox
from backend.models.bin import Bin, HardwareCommand
from backend.models.economics import AppUser, DisposalLog
from backend.models.employee import AuditLog, Employee
from backend.models.enums import BinState, WasteCategory
from backend.models.vision import VisionRun
from backend.seed import hash_device_key
from backend.services.audit_service import record_audit_log
from backend.services.economics_service import record_disposal_event

COMPARTMENT_FIELDS: tuple[tuple[WasteCategory, str], ...] = (
    (WasteCategory.BIODEGRADABLE, "fill_biodegradable"),
    (WasteCategory.NON_BIODEGRADABLE, "fill_non_biodegradable"),
    (WasteCategory.METAL, "fill_metal"),
    (WasteCategory.NON_SEGREGATABLE, "fill_non_segregatable"),
)

CATEGORY_TO_FIELD: dict[WasteCategory, str] = dict(COMPARTMENT_FIELDS)


def _utcnow() -> datetime:
    return datetime.now(timezone.utc)


def _find_full_compartment(bin_obj: Bin) -> WasteCategory | None:
    """Return the first compartment at or above 100% capacity, if any."""
    for category, field_name in COMPARTMENT_FIELDS:
        if getattr(bin_obj, field_name) >= 100.0:
            return category
    return None


def _bin_payload(bin_obj: Bin) -> dict:
    """Serialize key bin state fields for WebSocket event payloads."""
    return {
        "bin_code": bin_obj.bin_code,
        "state": bin_obj.state.value,
        "fills": {
            "BIODEGRADABLE": bin_obj.fill_biodegradable,
            "NON_BIODEGRADABLE": bin_obj.fill_non_biodegradable,
            "METAL": bin_obj.fill_metal,
            "NON_SEGREGATABLE": bin_obj.fill_non_segregatable,
        },
        "last_heartbeat_at": bin_obj.last_heartbeat_at.isoformat() if bin_obj.last_heartbeat_at else None,
    }


def _queue_hardware_command(
    db: Session,
    *,
    bin_obj: Bin,
    command_type: str,
    payload: dict,
    actor: Employee | None = None,
    dispatch_via_adapter: bool = True,
) -> HardwareCommand:
    """Persist a hardware command and dispatch through the active hardware adapter."""
    cmd_status = "PENDING"
    acked_at = None
    if dispatch_via_adapter:
        adapter = get_hardware_adapter()
        try:
            adapter_result = adapter.send_command(bin_obj.bin_code, command_type, payload)
            if adapter_result.get("status") == "ACKED":
                cmd_status = "ACKED"
                acked_at = _utcnow()
            else:
                cmd_status = "SENT"
        except RuntimeError:
            # Physical serial/MQTT adapters remain queued PENDING when offline hardware isn't attached
            cmd_status = "PENDING"

    cmd = HardwareCommand(
        bin_id=bin_obj.id,
        command_type=command_type,
        payload_json=payload,
        status=cmd_status,
        issued_by_employee_id=actor.id if actor else None,
        acked_at=acked_at,
    )
    db.add(cmd)
    db.flush()
    return cmd


def get_bin_or_404(db: Session, bin_code: str) -> Bin:
    """Fetch a bin by bin_code or raise HTTP 404."""
    bin_obj = db.scalar(select(Bin).where(Bin.bin_code == bin_code))
    if bin_obj is None:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail=f"Bin {bin_code} not found",
        )
    return bin_obj


def list_bins(db: Session) -> list[Bin]:
    """Return all bins ordered by bin_code."""
    return list(db.scalars(select(Bin).order_by(Bin.bin_code.asc())).all())


def get_recent_commands(db: Session, bin_id: int, limit: int = 20) -> list[HardwareCommand]:
    """Return recent hardware commands for a bin ordered newest first."""
    return list(
        db.scalars(
            select(HardwareCommand)
            .where(HardwareCommand.bin_id == bin_id)
            .order_by(HardwareCommand.id.desc())
            .limit(limit)
        ).all()
    )


def verify_device_key(db: Session, bin_code: str, raw_device_key: str | None) -> Bin:
    """Verify X-Device-Key header against stored SHA-256 hash using constant-time comparison."""
    bin_obj = get_bin_or_404(db, bin_code)
    if not raw_device_key:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Invalid device API key",
        )
    candidate_hash = hash_device_key(raw_device_key.strip())
    if not hmac.compare_digest(candidate_hash, bin_obj.device_key_hash):
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Invalid device API key",
        )
    return bin_obj


def _enforce_no_overflow(bin_obj: Bin) -> None:
    """Raise HTTP 409 with canonical lockout message if full or in FULL_SHUTDOWN."""
    full_cat = _find_full_compartment(bin_obj)
    if full_cat is not None:
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail=f"{bin_obj.bin_code} locked: {full_cat.value} reached 100%. Swap bag to restore power",
        )
    if bin_obj.state == BinState.FULL_SHUTDOWN:
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail=f"{bin_obj.bin_code} locked: COMPARTMENT reached 100%. Swap bag to restore power",
        )


def power_bin(
    db: Session,
    *,
    bin_code: str,
    action: str,
    actor: Employee,
) -> tuple[Bin, list[tuple[str, dict]]]:
    """Turn bin power on or off while enforcing FULL_SHUTDOWN overflow lockouts."""
    bin_obj = get_bin_or_404(db, bin_code)
    normalized = action.strip().lower()
    events: list[tuple[str, dict]] = []

    if normalized == "on":
        _enforce_no_overflow(bin_obj)
        if bin_obj.state == BinState.SERVICE_UNLOCKED:
            raise HTTPException(
                status_code=status.HTTP_409_CONFLICT,
                detail=f"{bin_obj.bin_code} is unlocked for service. Lock bin to restore power",
            )
        previous = bin_obj.state
        bin_obj.state = BinState.ACTIVE
        _queue_hardware_command(
            db,
            bin_obj=bin_obj,
            command_type="POWER_ON",
            payload={"previous_state": previous.value},
            actor=actor,
        )
        record_audit_log(
            db,
            actor=actor,
            action="BIN_POWER_ON",
            target_type="bin",
            target_id=bin_obj.bin_code,
            details={"previous_state": previous.value, "new_state": bin_obj.state.value},
        )
        events.append(("bin.state_changed", _bin_payload(bin_obj)))
    elif normalized == "off":
        _enforce_no_overflow(bin_obj)
        previous = bin_obj.state
        bin_obj.state = BinState.MANUALLY_OFF
        _queue_hardware_command(
            db,
            bin_obj=bin_obj,
            command_type="POWER_OFF",
            payload={"previous_state": previous.value},
            actor=actor,
        )
        record_audit_log(
            db,
            actor=actor,
            action="BIN_POWER_OFF",
            target_type="bin",
            target_id=bin_obj.bin_code,
            details={"previous_state": previous.value, "new_state": bin_obj.state.value},
        )
        events.append(("bin.state_changed", _bin_payload(bin_obj)))
    else:
        raise HTTPException(
            status_code=status.HTTP_422_UNPROCESSABLE_CONTENT,
            detail="Power action must be 'on' or 'off'",
        )

    db.commit()
    db.refresh(bin_obj)
    return bin_obj, events


def unlock_bin(
    db: Session,
    *,
    bin_code: str,
    actor: Employee,
) -> tuple[Bin, list[tuple[str, dict]]]:
    """Unlock bin service door for maintenance and bag replacement."""
    bin_obj = get_bin_or_404(db, bin_code)
    previous = bin_obj.state
    bin_obj.state = BinState.SERVICE_UNLOCKED
    _queue_hardware_command(
        db,
        bin_obj=bin_obj,
        command_type="UNLOCK_SERVICE_DOOR",
        payload={"previous_state": previous.value},
        actor=actor,
    )
    record_audit_log(
        db,
        actor=actor,
        action="BIN_SERVICE_UNLOCKED",
        target_type="bin",
        target_id=bin_obj.bin_code,
        details={"previous_state": previous.value, "new_state": bin_obj.state.value},
    )
    db.commit()
    db.refresh(bin_obj)
    return bin_obj, [("bin.state_changed", _bin_payload(bin_obj))]


def reset_bags(
    db: Session,
    *,
    bin_code: str,
    categories: list[WasteCategory],
    actor: Employee,
) -> tuple[Bin, list[tuple[str, dict]]]:
    """Reset selected compartment fill percentages to 0.0% while in SERVICE_UNLOCKED."""
    bin_obj = get_bin_or_404(db, bin_code)
    if bin_obj.state != BinState.SERVICE_UNLOCKED:
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail="Bin must be unlocked for service before resetting bags",
        )

    reset_names: list[str] = []
    for category in categories:
        setattr(bin_obj, CATEGORY_TO_FIELD[category], 0.0)
        reset_names.append(category.value)

    _queue_hardware_command(
        db,
        bin_obj=bin_obj,
        command_type="RESET_BAGS",
        payload={"categories": reset_names},
        actor=actor,
    )
    record_audit_log(
        db,
        actor=actor,
        action="BIN_BAGS_RESET",
        target_type="bin",
        target_id=bin_obj.bin_code,
        details={"categories": reset_names},
    )
    db.commit()
    db.refresh(bin_obj)
    return bin_obj, [("bin.telemetry_updated", _bin_payload(bin_obj))]


def lock_bin(
    db: Session,
    *,
    bin_code: str,
    actor: Employee,
) -> tuple[Bin, list[tuple[str, dict]]]:
    """Lock service door and restore ACTIVE state only when all compartments < 100%."""
    bin_obj = get_bin_or_404(db, bin_code)
    if bin_obj.state != BinState.SERVICE_UNLOCKED:
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail=f"{bin_obj.bin_code} must be in SERVICE_UNLOCKED state to lock",
        )

    full_cat = _find_full_compartment(bin_obj)
    if full_cat is not None:
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail=f"{bin_obj.bin_code} locked: {full_cat.value} reached 100%. Swap bag to restore power",
        )

    bin_obj.state = BinState.ACTIVE
    _queue_hardware_command(
        db,
        bin_obj=bin_obj,
        command_type="LOCK_SERVICE_DOOR",
        payload={"new_state": bin_obj.state.value},
        actor=actor,
    )
    record_audit_log(
        db,
        actor=actor,
        action="BIN_LOCKED",
        target_type="bin",
        target_id=bin_obj.bin_code,
        details={"new_state": bin_obj.state.value},
    )
    db.commit()
    db.refresh(bin_obj)
    return bin_obj, [("bin.state_changed", _bin_payload(bin_obj))]


def _apply_fills_and_check_shutdown(
    db: Session,
    *,
    bin_obj: Bin,
    fills: dict[WasteCategory, float],
    actor: Employee | None,
    source: str,
) -> list[tuple[str, dict]]:
    """Apply fill updates and trigger FULL_SHUTDOWN if any compartment reaches >= 100%."""
    for category, fill_value in fills.items():
        setattr(bin_obj, CATEGORY_TO_FIELD[category], max(0.0, float(fill_value)))

    events: list[tuple[str, dict]] = []
    full_cat = _find_full_compartment(bin_obj)
    if full_cat is not None and bin_obj.state != BinState.FULL_SHUTDOWN:
        previous = bin_obj.state
        bin_obj.state = BinState.FULL_SHUTDOWN
        _queue_hardware_command(
            db,
            bin_obj=bin_obj,
            command_type="LOCK_ACTUATORS",
            payload={"reason": "COMPARTMENT_FULL", "category": full_cat.value},
            actor=actor,
        )
        record_audit_log(
            db,
            actor=actor,
            actor_code=actor.employee_code if actor else f"DEVICE:{bin_obj.bin_code}",
            action="BIN_FULL_SHUTDOWN",
            target_type="bin",
            target_id=bin_obj.bin_code,
            details={
                "previous_state": previous.value,
                "full_category": full_cat.value,
                "source": source,
            },
        )
        events.append(("bin.state_changed", _bin_payload(bin_obj)))

    events.append(("bin.telemetry_updated", _bin_payload(bin_obj)))
    return events


def record_heartbeat(db: Session, *, bin_obj: Bin) -> Bin:
    """Update last_heartbeat_at for an authenticated device."""
    bin_obj.last_heartbeat_at = _utcnow()
    db.commit()
    db.refresh(bin_obj)
    return bin_obj


def ingest_telemetry(
    db: Session,
    *,
    bin_obj: Bin,
    fills: dict[WasteCategory, float],
) -> tuple[Bin, list[tuple[str, dict]]]:
    """Ingest compartment fills from physical/simulated hardware and enforce 100% shutdown."""
    bin_obj.last_heartbeat_at = _utcnow()
    events = _apply_fills_and_check_shutdown(
        db,
        bin_obj=bin_obj,
        fills=fills,
        actor=None,
        source="HARDWARE_TELEMETRY",
    )
    db.commit()
    db.refresh(bin_obj)
    return bin_obj, events


def process_drop(
    db: Session,
    *,
    bin_obj: Bin,
    category: WasteCategory,
    fill_delta: float = 5.0,
    object_name: str = "Simulated Item",
    confidence: float = 0.92,
    bbox: list[int] | None = None,
    app_user_id: int | None = None,
    user_code: str | None = None,
    vision_run_id: int | None = None,
    actor: Employee | None = None,
    source: str = "SIMULATE_DROP",
) -> tuple[Bin, int, list[tuple[str, dict]]]:
    """Rotate chute, increment compartment fill, record disposal snapshot, and check overflow."""
    if bin_obj.state != BinState.ACTIVE:
        _enforce_no_overflow(bin_obj)
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail=f"{bin_obj.bin_code} is {bin_obj.state.value} and cannot accept disposals",
        )

    resolved_app_user_id = app_user_id
    if resolved_app_user_id is None and user_code:
        normalized_code = user_code.strip().upper()
        matched_user = db.scalar(select(AppUser).where(AppUser.user_code == normalized_code))
        if matched_user is None:
            raise HTTPException(
                status_code=status.HTTP_404_NOT_FOUND,
                detail=f"App user {normalized_code} not found",
            )
        resolved_app_user_id = matched_user.id

    normalized_bbox = clamp_bbox(bbox) if bbox is not None else None

    adapter = get_hardware_adapter()
    try:
        adapter_res = adapter.rotate_chute(bin_obj.bin_code, category)
        cmd_status = "ACKED" if adapter_res.get("status") == "ACKED" else "SENT"
        acked_at = _utcnow() if cmd_status == "ACKED" else None
    except RuntimeError:
        cmd_status = "PENDING"
        acked_at = None

    db.add(
        HardwareCommand(
            bin_id=bin_obj.id,
            command_type="ROTATE_CHUTE",
            payload_json={"category": category.value, "fill_delta": fill_delta},
            status=cmd_status,
            issued_by_employee_id=actor.id if actor else None,
            acked_at=acked_at,
        )
    )

    if source == "HARDWARE_DROP_CONFIRM":
        bin_obj.last_heartbeat_at = _utcnow()

    field_name = CATEGORY_TO_FIELD[category]
    new_fill = round(getattr(bin_obj, field_name) + max(0.0, fill_delta), 2)

    disposal_log, disposal_events = record_disposal_event(
        db,
        bin_obj=bin_obj,
        category=category,
        object_name=object_name,
        confidence=confidence,
        bbox=normalized_bbox,
        app_user_id=resolved_app_user_id,
    )

    if vision_run_id is not None:
        vision_run = db.scalar(select(VisionRun).where(VisionRun.id == vision_run_id))
        if vision_run is not None:
            vision_run.routing_outcome = "DROPPED"
            vision_run.bin_code = bin_obj.bin_code
            vision_run.disposal_log_id = disposal_log.id

    fill_events = _apply_fills_and_check_shutdown(
        db,
        bin_obj=bin_obj,
        fills={category: new_fill},
        actor=actor,
        source=source,
    )

    record_audit_log(
        db,
        actor=actor,
        actor_code=actor.employee_code if actor else f"DEVICE:{bin_obj.bin_code}",
        action="DISPOSAL_DROP_CONFIRMED",
        target_type="bin",
        target_id=bin_obj.bin_code,
        details={
            "disposal_log_id": disposal_log.id,
            "category": category.value,
            "new_fill": getattr(bin_obj, field_name),
            "source": source,
        },
    )

    db.commit()
    db.refresh(bin_obj)
    return bin_obj, disposal_log.id, disposal_events + fill_events


def fetch_pending_hardware_commands(db: Session, *, bin_obj: Bin) -> list[HardwareCommand]:
    """Return pending commands for a device and mark them SENT."""
    commands = list(
        db.scalars(
            select(HardwareCommand)
            .where(
                HardwareCommand.bin_id == bin_obj.id,
                HardwareCommand.status == "PENDING",
            )
            .order_by(HardwareCommand.id.asc())
        ).all()
    )
    for cmd in commands:
        cmd.status = "SENT"
    if commands:
        db.commit()
        for cmd in commands:
            db.refresh(cmd)
    return commands


def simulate_fills(
    db: Session,
    *,
    bin_code: str,
    fills: dict[WasteCategory, float],
    actor: Employee,
) -> tuple[Bin, list[tuple[str, dict]]]:
    """Apply SUPER_ADMIN simulated compartment fills and trigger 100% shutdown if full."""
    if not fills:
        raise HTTPException(
            status_code=status.HTTP_422_UNPROCESSABLE_CONTENT,
            detail="Provide at least one compartment fill percentage",
        )
    bin_obj = get_bin_or_404(db, bin_code)
    events = _apply_fills_and_check_shutdown(
        db,
        bin_obj=bin_obj,
        fills=fills,
        actor=actor,
        source="ADMIN_SIMULATOR",
    )
    record_audit_log(
        db,
        actor=actor,
        action="BIN_SIMULATED_FILLS",
        target_type="bin",
        target_id=bin_obj.bin_code,
        details={
            "fills": {cat.value: val for cat, val in fills.items()},
            "resulting_state": bin_obj.state.value,
        },
    )
    db.commit()
    db.refresh(bin_obj)
    return bin_obj, events


def list_bin_drops(
    db: Session,
    *,
    bin_code: str,
    category: WasteCategory | None = None,
    limit: int = 10,
) -> list[DisposalLog]:
    """Return newest disposal logs for a bin, optionally filtered by compartment category."""
    bin_obj = get_bin_or_404(db, bin_code)
    stmt = select(DisposalLog).where(DisposalLog.bin_id == bin_obj.id)
    if category is not None:
        stmt = stmt.where(DisposalLog.category == category)
    return list(db.scalars(stmt.order_by(DisposalLog.id.desc()).limit(limit)).all())


def list_bin_history(
    db: Session,
    *,
    bin_code: str,
    limit: int = 25,
) -> list[AuditLog]:
    """Return newest bin-scoped service and safety state audit records."""
    bin_obj = get_bin_or_404(db, bin_code)
    return list(
        db.scalars(
            select(AuditLog)
            .where(
                AuditLog.target_type == "bin",
                AuditLog.target_id == bin_obj.bin_code,
            )
            .order_by(AuditLog.id.desc())
            .limit(limit)
        ).all()
    )
