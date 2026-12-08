"""Employee authentication, bcrypt password hashing, PyJWT tokens, and RBAC guards."""

from collections.abc import Callable
from datetime import datetime, timedelta, timezone

import bcrypt
import jwt
from fastapi import Depends, HTTPException, status
from fastapi.security import HTTPAuthorizationCredentials, HTTPBearer
from sqlalchemy import func, select
from sqlalchemy.orm import Session

from backend.config import settings
from backend.database import get_db
from backend.models.employee import AuditLog, Employee
from backend.models.enums import EmployeeRole
from backend.services.audit_service import record_audit_log

bearer_scheme = HTTPBearer(auto_error=False)


def hash_password(password: str) -> str:
    """Hash a plaintext password using bcrypt with 12 rounds."""
    salt = bcrypt.gensalt(rounds=12)
    return bcrypt.hashpw(password.encode("utf-8"), salt).decode("utf-8")


def verify_password(plain_password: str, password_hash: str) -> bool:
    """Verify a plaintext password against a stored bcrypt hash."""
    if not plain_password or not password_hash:
        return False
    try:
        return bcrypt.checkpw(plain_password.encode("utf-8"), password_hash.encode("utf-8"))
    except ValueError:
        return False


def create_access_token(employee: Employee, expires_minutes: int | None = None) -> tuple[str, int]:
    """Create a signed HS256 JWT access token and return (token, expires_in_seconds)."""
    ttl_minutes = expires_minutes if expires_minutes is not None else settings.JWT_EXPIRE_MINUTES
    now = datetime.now(timezone.utc)
    exp = now + timedelta(minutes=ttl_minutes)
    payload = {
        "sub": employee.employee_code,
        "role": employee.role.value,
        "iat": int(now.timestamp()),
        "exp": int(exp.timestamp()),
    }
    token = jwt.encode(payload, settings.JWT_SECRET_KEY, algorithm=settings.JWT_ALGORITHM)
    return token, ttl_minutes * 60


def decode_access_token(token: str) -> dict:
    """Decode and validate an HS256 JWT access token."""
    try:
        return jwt.decode(
            token,
            settings.JWT_SECRET_KEY,
            algorithms=[settings.JWT_ALGORITHM],
        )
    except jwt.PyJWTError as exc:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Not authenticated",
        ) from exc


def authenticate_employee(db: Session, email: str, password: str) -> tuple[Employee, str, int]:
    """Authenticate an employee by email and password and issue a JWT token."""
    normalized_email = email.strip().lower()
    employee = db.scalar(select(Employee).where(Employee.email == normalized_email))
    if employee is None or not verify_password(password, employee.password_hash):
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Invalid email or password",
        )
    if not employee.is_active:
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Employee account is inactive",
        )

    token, expires_in = create_access_token(employee)
    record_audit_log(
        db,
        actor=employee,
        action="EMPLOYEE_LOGIN",
        target_type="employee",
        target_id=employee.employee_code,
        details={"role": employee.role.value},
    )
    db.commit()
    return employee, token, expires_in


def logout_employee(db: Session, employee: Employee) -> None:
    """Record employee sign-out in the audit log."""
    record_audit_log(
        db,
        actor=employee,
        action="EMPLOYEE_LOGOUT",
        target_type="employee",
        target_id=employee.employee_code,
        details={"role": employee.role.value},
    )
    db.commit()


def get_current_employee(
    credentials: HTTPAuthorizationCredentials | None = Depends(bearer_scheme),
    db: Session = Depends(get_db),
) -> Employee:
    """Resolve the currently authenticated active employee from a Bearer JWT."""
    if credentials is None or credentials.scheme.lower() != "bearer" or not credentials.credentials:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Not authenticated",
        )

    payload = decode_access_token(credentials.credentials)
    employee_code = payload.get("sub")
    if not employee_code:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Not authenticated",
        )

    employee = db.scalar(select(Employee).where(Employee.employee_code == employee_code))
    if employee is None:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Not authenticated",
        )
    if not employee.is_active:
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Employee account is inactive",
        )
    return employee


def format_required_roles(allowed_roles: tuple[EmployeeRole, ...]) -> str:
    """Format allowed role names into the canonical actionable RBAC error string."""
    names = [role.value for role in allowed_roles]
    if len(names) == 1:
        return f"Access denied. Requires {names[0]} role"
    if len(names) == 2:
        return f"Access denied. Requires {names[0]} or {names[1]} role"
    return f"Access denied. Requires {', '.join(names[:-1])}, or {names[-1]} role"


def require_roles(*allowed_roles: EmployeeRole) -> Callable[[Employee], Employee]:
    """Dependency factory enforcing that the authenticated employee holds an allowed role."""
    allowed_set = set(allowed_roles)
    detail_message = format_required_roles(allowed_roles)

    def _role_guard(current_employee: Employee = Depends(get_current_employee)) -> Employee:
        if current_employee.role not in allowed_set:
            raise HTTPException(
                status_code=status.HTTP_403_FORBIDDEN,
                detail=detail_message,
            )
        return current_employee

    return _role_guard


def list_employees(db: Session) -> list[Employee]:
    """Return all employees ordered by employee_code."""
    return list(db.scalars(select(Employee).order_by(Employee.employee_code.asc())).all())


def list_employees_last_active(db: Session) -> dict[str, datetime]:
    """Return latest audit log timestamp keyed by actor employee_code."""
    rows = db.execute(
        select(AuditLog.actor_code, func.max(AuditLog.created_at)).group_by(AuditLog.actor_code)
    ).all()
    return {str(code): ts for code, ts in rows if ts is not None}


def _next_employee_code(db: Session) -> str:
    """Generate the next sequential EMP-XXXX employee code."""
    existing_codes = list(db.scalars(select(Employee.employee_code)).all())
    max_num = 0
    for code in existing_codes:
        if code.startswith("EMP-"):
            try:
                max_num = max(max_num, int(code.split("-", 1)[1]))
            except ValueError:
                continue
    return f"EMP-{max_num + 1:04d}"


def create_employee(
    db: Session,
    *,
    actor: Employee,
    full_name: str,
    email: str,
    password: str,
    role: EmployeeRole,
    is_active: bool = True,
) -> Employee:
    """Create a new operations employee and record an audit log entry."""
    normalized_email = email.strip().lower()
    existing = db.scalar(select(Employee).where(Employee.email == normalized_email))
    if existing is not None:
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail="Employee email already exists",
        )

    employee = Employee(
        employee_code=_next_employee_code(db),
        full_name=full_name.strip(),
        email=normalized_email,
        password_hash=hash_password(password),
        role=role,
        is_active=is_active,
    )
    db.add(employee)
    db.flush()

    record_audit_log(
        db,
        actor=actor,
        action="EMPLOYEE_CREATED",
        target_type="employee",
        target_id=employee.employee_code,
        details={"email": employee.email, "role": employee.role.value, "is_active": employee.is_active},
    )
    db.commit()
    db.refresh(employee)
    return employee


def update_employee(
    db: Session,
    *,
    actor: Employee,
    employee_code: str,
    full_name: str | None = None,
    role: EmployeeRole | None = None,
    is_active: bool | None = None,
) -> Employee:
    """Update an employee's name, role, or active status and record an audit entry."""
    employee = db.scalar(select(Employee).where(Employee.employee_code == employee_code))
    if employee is None:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail=f"Employee {employee_code} not found",
        )

    if actor.employee_code == employee.employee_code:
        if is_active is False:
            raise HTTPException(
                status_code=status.HTTP_422_UNPROCESSABLE_CONTENT,
                detail="Cannot deactivate your own SUPER_ADMIN account",
            )
        if role is not None and role != EmployeeRole.SUPER_ADMIN:
            raise HTTPException(
                status_code=status.HTTP_422_UNPROCESSABLE_CONTENT,
                detail="Cannot demote your own SUPER_ADMIN account",
            )

    changes: dict = {}
    if full_name is not None:
        employee.full_name = full_name.strip()
        changes["full_name"] = employee.full_name
    if role is not None and role != employee.role:
        changes["previous_role"] = employee.role.value
        employee.role = role
        changes["role"] = role.value
    if is_active is not None and is_active != employee.is_active:
        changes["previous_is_active"] = employee.is_active
        employee.is_active = is_active
        changes["is_active"] = is_active

    record_audit_log(
        db,
        actor=actor,
        action="EMPLOYEE_UPDATED",
        target_type="employee",
        target_id=employee.employee_code,
        details=changes,
    )
    db.commit()
    db.refresh(employee)
    return employee


def change_password(
    db: Session,
    *,
    employee: Employee,
    current_password: str,
    new_password: str,
) -> None:
    """Verify current password, enforce 12-char minimum, update hash, and audit log."""
    if not verify_password(current_password, employee.password_hash):
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Current password is incorrect",
        )
    if len(new_password) < 12:
        raise HTTPException(
            status_code=status.HTTP_422_UNPROCESSABLE_CONTENT,
            detail="New password must be at least 12 characters",
        )

    employee.password_hash = hash_password(new_password)
    record_audit_log(
        db,
        actor=employee,
        action="PASSWORD_UPDATED",
        target_type="employee",
        target_id=employee.employee_code,
        details={"employee_code": employee.employee_code},
    )
    db.commit()


def list_employee_actions(db: Session, *, employee_code: str, limit: int = 10) -> list[AuditLog]:
    """Return the most recent audit log entries performed by the given employee."""
    return list(
        db.scalars(
            select(AuditLog)
            .where(AuditLog.actor_code == employee_code)
            .order_by(AuditLog.id.desc())
            .limit(limit)
        ).all()
    )
