"""Authentication routes (/api/v1/auth/*)."""

from fastapi import APIRouter, Depends
from sqlalchemy.orm import Session

from backend.database import get_db
from backend.models.employee import Employee
from backend.schemas.auth import EmployeeOut, LoginRequest, LoginResponse, LogoutResponse
from backend.services import auth_service

router = APIRouter(prefix="/auth", tags=["auth"])


@router.post("/login", response_model=LoginResponse)
def login(body: LoginRequest, db: Session = Depends(get_db)) -> LoginResponse:
    """Authenticate an active employee and issue a signed JWT."""
    employee, token, expires_in = auth_service.authenticate_employee(db, body.email, body.password)
    return LoginResponse(
        access_token=token,
        expires_in=expires_in,
        employee=EmployeeOut.model_validate(employee),
    )


@router.post("/logout", response_model=LogoutResponse)
def logout(
    current_employee: Employee = Depends(auth_service.get_current_employee),
    db: Session = Depends(get_db),
) -> LogoutResponse:
    """Acknowledge sign-out and record an audit event."""
    auth_service.logout_employee(db, current_employee)
    return LogoutResponse()


@router.get("/me", response_model=EmployeeOut)
def get_me(current_employee: Employee = Depends(auth_service.get_current_employee)) -> EmployeeOut:
    """Return the signed-in employee's profile without password fields."""
    return EmployeeOut.model_validate(current_employee)
