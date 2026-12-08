"""Pydantic schemas for employee authentication, profile, and roster endpoints."""

from datetime import datetime

from pydantic import BaseModel, ConfigDict, Field

from backend.models.enums import EmployeeRole


class LoginRequest(BaseModel):
    """Employee email/password sign-in payload."""

    email: str = Field(min_length=3, max_length=255)
    password: str = Field(min_length=1, max_length=255)


class EmployeeOut(BaseModel):
    """Public employee representation without password hashes."""

    model_config = ConfigDict(from_attributes=True)

    employee_code: str
    full_name: str
    email: str
    role: EmployeeRole
    is_active: bool
    created_at: datetime
    updated_at: datetime
    last_active_at: datetime | None = None


class LoginResponse(BaseModel):
    """Bearer JWT response returned on successful login."""

    access_token: str
    token_type: str = "bearer"
    expires_in: int
    employee: EmployeeOut


class LogoutResponse(BaseModel):
    """Session sign-out acknowledgment."""

    detail: str = "Signed out"


class EmployeeCreateRequest(BaseModel):
    """Payload to provision a new employee (SUPER_ADMIN only)."""

    full_name: str = Field(min_length=1, max_length=120)
    email: str = Field(min_length=3, max_length=255)
    password: str = Field(min_length=6, max_length=255)
    role: EmployeeRole
    is_active: bool = True


class EmployeeUpdateRequest(BaseModel):
    """Payload to modify an employee's name, role, or active status."""

    full_name: str | None = Field(default=None, min_length=1, max_length=120)
    role: EmployeeRole | None = None
    is_active: bool | None = None


class ChangePasswordRequest(BaseModel):
    """Self-service password update payload."""

    current_password: str = Field(min_length=1, max_length=255)
    new_password: str = Field(min_length=1, max_length=255)


class PasswordUpdateResponse(BaseModel):
    """Password update acknowledgment."""

    detail: str = "Password updated"
