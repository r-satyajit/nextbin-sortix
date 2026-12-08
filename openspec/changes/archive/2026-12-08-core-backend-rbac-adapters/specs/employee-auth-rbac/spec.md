# Spec Delta: Employee Auth & RBAC

## Purpose

Governs employee authentication, signed bearer token verification, role-based access control across operational endpoints, employee account management, and immutable audit trail logging.

## ADDED Requirements

### Requirement: Employee sign-in and token issuance
The system SHALL authenticate employees via email and password verified against salted password hashes and issue signed JWT access tokens containing employee identity and role claims.

#### Scenario: Valid credentials return JWT and employee profile
- **WHEN** an active employee submits valid email and password (`admin@smartbin.io` / `Admin@123`) to `POST /api/v1/auth/login`
- **THEN** the system returns HTTP `200` with a bearer access token, token expiration, and employee profile (`EMP-0001`, role `SUPER_ADMIN`)

#### Scenario: Invalid credentials are rejected
- **WHEN** a client submits an unknown email or incorrect password to `POST /api/v1/auth/login`
- **THEN** the system returns HTTP `401` with detail `Invalid email or password`

#### Scenario: Inactive employee cannot sign in
- **WHEN** a deactivated employee submits valid credentials to `POST /api/v1/auth/login`
- **THEN** the system returns HTTP `403` with detail `Employee account is inactive`

### Requirement: Authenticated profile retrieval and session sign-out
The system SHALL allow authenticated employees to fetch their own profile via `GET /api/v1/profile` and acknowledge sign-out via `POST /api/v1/auth/logout`.

#### Scenario: Authenticated employee retrieves profile
- **WHEN** an authenticated employee calls `GET /api/v1/profile` with a valid bearer token
- **THEN** the system returns HTTP `200` with the caller's `employee_code`, `full_name`, `email`, `role`, and `is_active` status without password fields

#### Scenario: Unauthenticated request is rejected
- **WHEN** a client calls `GET /api/v1/profile` without a bearer token or with an invalid/expired token
- **THEN** the system returns HTTP `401` with detail `Not authenticated`

### Requirement: Role-based access control enforcement
The system SHALL enforce role permissions on every protected endpoint and return HTTP `403` with the exact actionable message `Access denied. Requires {Role} role` whenever the caller lacks an allowed role.

#### Scenario: Unauthorized role attempts bin control action
- **WHEN** an employee with role `AI_REVIEWER` or `FINANCE_MANAGER` calls `POST /api/v1/bins/BIN-01/power`
- **THEN** the system returns HTTP `403` with detail `Access denied. Requires SUPER_ADMIN or FIELD_STAFF role`

#### Scenario: Unauthorized role attempts economics rate update
- **WHEN** an employee with role `FIELD_STAFF` calls `PUT /api/v1/economics/rates`
- **THEN** the system returns HTTP `403` with detail `Access denied. Requires SUPER_ADMIN or FINANCE_MANAGER role`

#### Scenario: Unauthorized role attempts dispute resolution
- **WHEN** an employee with role `FIELD_STAFF` calls `POST /api/v1/disputes/{dispute_id}/resolve`
- **THEN** the system returns HTTP `403` with detail `Access denied. Requires SUPER_ADMIN or AI_REVIEWER role`

#### Scenario: Unauthorized role attempts employee roster mutation
- **WHEN** an employee without `SUPER_ADMIN` role calls `POST /api/v1/employees` or `PATCH /api/v1/employees/{employee_code}`
- **THEN** the system returns HTTP `403` with detail `Access denied. Requires SUPER_ADMIN role`

### Requirement: Employee directory management and audit trail
The system SHALL allow `SUPER_ADMIN` to list, create, update role, and toggle active status for employees via `/api/v1/employees`, recording an immutable `audit_logs` entry for every security or operational state mutation.

#### Scenario: Super Admin creates a new employee
- **WHEN** a `SUPER_ADMIN` posts valid employee details to `POST /api/v1/employees`
- **THEN** the system returns HTTP `201` with a generated `EMP-XXXX` code, hashes the initial password, and appends an `audit_logs` record attributed to the acting `SUPER_ADMIN`

#### Scenario: Duplicate employee email is rejected
- **WHEN** a `SUPER_ADMIN` submits an email already registered in `employees`
- **THEN** the system returns HTTP `409` with detail `Employee email already exists`
