"""Authenticated employee profile routes (/api/v1/profile/*)."""

from fastapi import APIRouter, Depends, Query
from sqlalchemy.orm import Session

from backend.database import get_db
from backend.models.employee import Employee
from backend.schemas.auth import ChangePasswordRequest, EmployeeOut, PasswordUpdateResponse
from backend.schemas.economics import AuditLogOut
from backend.services import auth_service
from backend.services.auth_service import get_current_employee

router = APIRouter(tags=["profile"])


@router.get("/profile", response_model=EmployeeOut)
def get_profile(current_employee: Employee = Depends(get_current_employee)) -> EmployeeOut:
    """Return the signed-in employee's profile without password fields."""
    return EmployeeOut.model_validate(current_employee)


@router.post("/profile/password", response_model=PasswordUpdateResponse)
def update_password(
    body: ChangePasswordRequest,
    current_employee: Employee = Depends(get_current_employee),
    db: Session = Depends(get_db),
) -> PasswordUpdateResponse:
    """Verify current password, enforce policy, update bcrypt hash, and log audit event."""
    auth_service.change_password(
        db,
        employee=current_employee,
        current_password=body.current_password,
        new_password=body.new_password,
    )
    return PasswordUpdateResponse()


@router.get("/profile/actions", response_model=list[AuditLogOut])
def get_my_actions(
    limit: int = Query(default=10, ge=1, le=50),
    current_employee: Employee = Depends(get_current_employee),
    db: Session = Depends(get_db),
) -> list[AuditLogOut]:
    """Return recent audit log entries performed by the authenticated employee."""
    logs = auth_service.list_employee_actions(
        db,
        employee_code=current_employee.employee_code,
        limit=limit,
    )
    return [AuditLogOut.model_validate(entry) for entry in logs]
