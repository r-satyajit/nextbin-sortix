"""Authenticated employee profile route (/api/v1/profile)."""

from fastapi import APIRouter, Depends

from backend.models.employee import Employee
from backend.schemas.auth import EmployeeOut
from backend.services.auth_service import get_current_employee

router = APIRouter(tags=["profile"])


@router.get("/profile", response_model=EmployeeOut)
def get_profile(current_employee: Employee = Depends(get_current_employee)) -> EmployeeOut:
    """Return the signed-in employee's profile without password fields."""
    return EmployeeOut.model_validate(current_employee)
