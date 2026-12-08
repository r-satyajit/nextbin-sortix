"""Employee directory and RBAC management routes (/api/v1/employees/*)."""

from fastapi import APIRouter, Depends, status
from sqlalchemy.orm import Session

from backend.database import get_db
from backend.models.employee import Employee
from backend.models.enums import EmployeeRole
from backend.schemas.auth import EmployeeCreateRequest, EmployeeOut, EmployeeUpdateRequest
from backend.services import auth_service

router = APIRouter(prefix="/employees", tags=["employees"])

_super_admin_guard = auth_service.require_roles(EmployeeRole.SUPER_ADMIN)


def _serialize_employee(employee: Employee, last_active_map: dict | None = None) -> EmployeeOut:
    out = EmployeeOut.model_validate(employee)
    if last_active_map is not None:
        out.last_active_at = last_active_map.get(employee.employee_code)
    return out


@router.get("", response_model=list[EmployeeOut])
def list_employees(
    _admin: Employee = Depends(_super_admin_guard),
    db: Session = Depends(get_db),
) -> list[EmployeeOut]:
    """List all operations employees (SUPER_ADMIN only)."""
    last_active_map = auth_service.list_employees_last_active(db)
    return [_serialize_employee(emp, last_active_map) for emp in auth_service.list_employees(db)]


@router.post("", response_model=EmployeeOut, status_code=status.HTTP_201_CREATED)
def create_employee(
    body: EmployeeCreateRequest,
    admin: Employee = Depends(_super_admin_guard),
    db: Session = Depends(get_db),
) -> EmployeeOut:
    """Provision a new employee account (SUPER_ADMIN only)."""
    employee = auth_service.create_employee(
        db,
        actor=admin,
        full_name=body.full_name,
        email=body.email,
        password=body.password,
        role=body.role,
        is_active=body.is_active,
    )
    return EmployeeOut.model_validate(employee)


@router.patch("/{employee_code}", response_model=EmployeeOut)
def update_employee(
    employee_code: str,
    body: EmployeeUpdateRequest,
    admin: Employee = Depends(_super_admin_guard),
    db: Session = Depends(get_db),
) -> EmployeeOut:
    """Update an employee's role, name, or active flag (SUPER_ADMIN only)."""
    employee = auth_service.update_employee(
        db,
        actor=admin,
        employee_code=employee_code,
        full_name=body.full_name,
        role=body.role,
        is_active=body.is_active,
    )
    return EmployeeOut.model_validate(employee)
