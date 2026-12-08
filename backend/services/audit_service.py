"""Immutable audit log service."""

from sqlalchemy.orm import Session

from backend.models.employee import AuditLog, Employee


def record_audit_log(
    db: Session,
    *,
    actor: Employee | None,
    actor_code: str | None = None,
    action: str,
    target_type: str,
    target_id: str,
    details: dict | None = None,
) -> AuditLog:
    """Append an immutable audit log entry to the current database session."""
    resolved_actor_code = actor.employee_code if actor is not None else (actor_code or "SYSTEM")
    entry = AuditLog(
        actor_employee_id=actor.id if actor is not None else None,
        actor_code=resolved_actor_code,
        action=action,
        target_type=target_type,
        target_id=target_id,
        details_json=details or {},
    )
    db.add(entry)
    return entry
