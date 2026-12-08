"""Tests for employee authentication, JWT validation, RBAC enforcement, and audit logging."""

from datetime import datetime, timedelta, timezone

import jwt
import pytest
from fastapi.testclient import TestClient
from sqlalchemy import select
from sqlalchemy.orm import Session

from backend.config import settings
from backend.models import AuditLog, Employee, EmployeeRole
from backend.tests.conftest import login_as


@pytest.mark.parametrize(
    ("email", "expected_code", "expected_role"),
    [
        ("admin@smartbin.io", "EMP-0001", "SUPER_ADMIN"),
        ("field@smartbin.io", "EMP-0002", "FIELD_STAFF"),
        ("reviewer@smartbin.io", "EMP-0003", "AI_REVIEWER"),
        ("finance@smartbin.io", "EMP-0004", "FINANCE_MANAGER"),
    ],
)
def test_valid_login_and_profile_for_all_roles(
    client: TestClient,
    email: str,
    expected_code: str,
    expected_role: str,
) -> None:
    """All 4 seeded demo employees sign in cleanly and retrieve their profile without password fields."""
    login_resp = client.post("/api/v1/auth/login", json={"email": email, "password": "Admin@123"})
    assert login_resp.status_code == 200
    body = login_resp.json()
    assert body["token_type"] == "bearer"
    assert body["expires_in"] > 0
    assert body["employee"]["employee_code"] == expected_code
    assert body["employee"]["role"] == expected_role
    assert "password_hash" not in body["employee"]

    profile_resp = client.get(
        "/api/v1/profile",
        headers={"Authorization": f"Bearer {body['access_token']}"},
    )
    assert profile_resp.status_code == 200
    profile = profile_resp.json()
    assert profile["employee_code"] == expected_code
    assert profile["email"] == email
    assert profile["role"] == expected_role
    assert profile["is_active"] is True
    assert "password_hash" not in profile


def test_invalid_login_credentials_rejected(client: TestClient) -> None:
    """Wrong password or unknown email returns 401 with exact detail."""
    resp_wrong_pw = client.post(
        "/api/v1/auth/login",
        json={"email": "admin@smartbin.io", "password": "WrongPassword!"},
    )
    assert resp_wrong_pw.status_code == 401
    assert resp_wrong_pw.json()["detail"] == "Invalid email or password"

    resp_unknown = client.post(
        "/api/v1/auth/login",
        json={"email": "nobody@smartbin.io", "password": "Admin@123"},
    )
    assert resp_unknown.status_code == 401
    assert resp_unknown.json()["detail"] == "Invalid email or password"


def test_inactive_employee_cannot_sign_in_or_use_token(
    client: TestClient,
    test_db_session: Session,
) -> None:
    """Deactivated employees receive 403 Employee account is inactive."""
    admin_headers = login_as(client, "admin@smartbin.io")
    field_headers = login_as(client, "field@smartbin.io")

    patch_resp = client.patch(
        "/api/v1/employees/EMP-0002",
        headers=admin_headers,
        json={"is_active": False},
    )
    assert patch_resp.status_code == 200
    assert patch_resp.json()["is_active"] is False

    relogin_resp = client.post(
        "/api/v1/auth/login",
        json={"email": "field@smartbin.io", "password": "Admin@123"},
    )
    assert relogin_resp.status_code == 403
    assert relogin_resp.json()["detail"] == "Employee account is inactive"

    profile_resp = client.get("/api/v1/profile", headers=field_headers)
    assert profile_resp.status_code == 403
    assert profile_resp.json()["detail"] == "Employee account is inactive"


def test_missing_invalid_or_expired_jwt_returns_401(client: TestClient) -> None:
    """Protected routes reject missing, malformed, or expired JWTs with 401 Not authenticated."""
    resp_missing = client.get("/api/v1/profile")
    assert resp_missing.status_code == 401
    assert resp_missing.json()["detail"] == "Not authenticated"

    resp_invalid = client.get("/api/v1/profile", headers={"Authorization": "Bearer not-a-jwt"})
    assert resp_invalid.status_code == 401
    assert resp_invalid.json()["detail"] == "Not authenticated"

    expired_payload = {
        "sub": "EMP-0001",
        "role": EmployeeRole.SUPER_ADMIN.value,
        "exp": int((datetime.now(timezone.utc) - timedelta(minutes=5)).timestamp()),
    }
    expired_token = jwt.encode(
        expired_payload,
        settings.JWT_SECRET_KEY,
        algorithm=settings.JWT_ALGORITHM,
    )
    resp_expired = client.get("/api/v1/profile", headers={"Authorization": f"Bearer {expired_token}"})
    assert resp_expired.status_code == 401
    assert resp_expired.json()["detail"] == "Not authenticated"


def test_employee_management_rbac_and_audit_trail(
    client: TestClient,
    test_db_session: Session,
) -> None:
    """Only SUPER_ADMIN can list/create/update employees; duplicate email returns 409; audit logs append."""
    for non_admin_email in ("field@smartbin.io", "reviewer@smartbin.io", "finance@smartbin.io"):
        headers = login_as(client, non_admin_email)
        assert client.get("/api/v1/employees", headers=headers).status_code == 403
        create_resp = client.post(
            "/api/v1/employees",
            headers=headers,
            json={
                "full_name": "Blocked User",
                "email": "blocked@smartbin.io",
                "password": "Password123",
                "role": "FIELD_STAFF",
            },
        )
        assert create_resp.status_code == 403
        assert create_resp.json()["detail"] == "Access denied. Requires SUPER_ADMIN role"

        patch_resp = client.patch(
            "/api/v1/employees/EMP-0002",
            headers=headers,
            json={"role": "SUPER_ADMIN"},
        )
        assert patch_resp.status_code == 403
        assert patch_resp.json()["detail"] == "Access denied. Requires SUPER_ADMIN role"

    admin_headers = login_as(client, "admin@smartbin.io")
    create_ok = client.post(
        "/api/v1/employees",
        headers=admin_headers,
        json={
            "full_name": "Neha Kapoor",
            "email": "neha.kapoor@smartbin.io",
            "password": "UserPass@123",
            "role": "FIELD_STAFF",
        },
    )
    assert create_ok.status_code == 201
    created = create_ok.json()
    assert created["employee_code"] == "EMP-0005"
    assert created["role"] == "FIELD_STAFF"

    dup_resp = client.post(
        "/api/v1/employees",
        headers=admin_headers,
        json={
            "full_name": "Duplicate",
            "email": "neha.kapoor@smartbin.io",
            "password": "UserPass@123",
            "role": "FIELD_STAFF",
        },
    )
    assert dup_resp.status_code == 409
    assert dup_resp.json()["detail"] == "Employee email already exists"

    logout_resp = client.post("/api/v1/auth/logout", headers=admin_headers)
    assert logout_resp.status_code == 200
    assert logout_resp.json()["detail"] == "Signed out"

    created_audit = test_db_session.scalar(
        select(AuditLog).where(
            AuditLog.action == "EMPLOYEE_CREATED",
            AuditLog.target_id == "EMP-0005",
        )
    )
    assert created_audit is not None
    assert created_audit.actor_code == "EMP-0001"


def test_super_admin_self_lockout_protection_and_employee_updates(client: TestClient) -> None:
    """SUPER_ADMIN cannot deactivate or demote own account, but can update and reactivate others."""
    admin_headers = login_as(client, "admin@smartbin.io")

    roster = client.get("/api/v1/employees", headers=admin_headers)
    assert roster.status_code == 200
    employees = roster.json()
    assert len(employees) >= 4
    admin_row = next(e for e in employees if e["employee_code"] == "EMP-0001")
    assert admin_row["last_active_at"] is not None

    self_deactivate = client.patch(
        "/api/v1/employees/EMP-0001",
        headers=admin_headers,
        json={"is_active": False},
    )
    assert self_deactivate.status_code == 422
    assert self_deactivate.json()["detail"] == "Cannot deactivate your own SUPER_ADMIN account"

    self_demote = client.patch(
        "/api/v1/employees/EMP-0001",
        headers=admin_headers,
        json={"role": "FIELD_STAFF"},
    )
    assert self_demote.status_code == 422
    assert self_demote.json()["detail"] == "Cannot demote your own SUPER_ADMIN account"

    role_update = client.patch(
        "/api/v1/employees/EMP-0002",
        headers=admin_headers,
        json={"role": "AI_REVIEWER"},
    )
    assert role_update.status_code == 200
    assert role_update.json()["role"] == "AI_REVIEWER"

    deactivate_other = client.patch(
        "/api/v1/employees/EMP-0002",
        headers=admin_headers,
        json={"is_active": False},
    )
    assert deactivate_other.status_code == 200
    assert deactivate_other.json()["is_active"] is False

    reactivate_other = client.patch(
        "/api/v1/employees/EMP-0002",
        headers=admin_headers,
        json={"is_active": True, "role": "FIELD_STAFF"},
    )
    assert reactivate_other.status_code == 200
    assert reactivate_other.json()["is_active"] is True
    assert reactivate_other.json()["role"] == "FIELD_STAFF"


def test_auth_me_password_update_and_personal_actions(
    client: TestClient,
    test_db_session: Session,
) -> None:
    """Employees hydrate via /auth/me, update password with validation, and read own recent actions."""
    assert client.get("/api/v1/auth/me").status_code == 401
    assert client.get("/api/v1/profile/actions").status_code == 401

    field_headers = login_as(client, "field@smartbin.io")
    me_resp = client.get("/api/v1/auth/me", headers=field_headers)
    assert me_resp.status_code == 200
    assert me_resp.json()["employee_code"] == "EMP-0002"
    assert me_resp.json()["role"] == "FIELD_STAFF"

    wrong_pw = client.post(
        "/api/v1/profile/password",
        headers=field_headers,
        json={"current_password": "WrongPassword!", "new_password": "NewStrongPass@123"},
    )
    assert wrong_pw.status_code == 401
    assert wrong_pw.json()["detail"] == "Current password is incorrect"

    short_pw = client.post(
        "/api/v1/profile/password",
        headers=field_headers,
        json={"current_password": "Admin@123", "new_password": "short"},
    )
    assert short_pw.status_code == 422
    assert short_pw.json()["detail"] == "New password must be at least 12 characters"

    ok_pw = client.post(
        "/api/v1/profile/password",
        headers=field_headers,
        json={"current_password": "Admin@123", "new_password": "FieldOps@2026!"},
    )
    assert ok_pw.status_code == 200
    assert ok_pw.json()["detail"] == "Password updated"

    old_login = client.post(
        "/api/v1/auth/login",
        json={"email": "field@smartbin.io", "password": "Admin@123"},
    )
    assert old_login.status_code == 401

    new_login = client.post(
        "/api/v1/auth/login",
        json={"email": "field@smartbin.io", "password": "FieldOps@2026!"},
    )
    assert new_login.status_code == 200

    # Seeded admin audit logs should not appear in EMP-0002's personal actions
    actions_resp = client.get("/api/v1/profile/actions", headers=field_headers)
    assert actions_resp.status_code == 200
    actions = actions_resp.json()
    assert len(actions) >= 2
    assert all(entry["actor_code"] == "EMP-0002" for entry in actions)
    assert actions[0]["action"] in {"EMPLOYEE_LOGIN", "PASSWORD_UPDATED"}
    assert any(entry["action"] == "PASSWORD_UPDATED" for entry in actions)
