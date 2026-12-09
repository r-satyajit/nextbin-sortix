# employee-auth-rbac Specification

## Purpose

Governs employee authentication, signed bearer token verification, role-based access control across operational endpoints, employee account management, and immutable audit trail logging.

## Requirements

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
The system SHALL allow authenticated employees to fetch their own profile via `GET /api/v1/profile` or `GET /api/v1/auth/me` and acknowledge sign-out via `POST /api/v1/auth/logout`.

#### Scenario: Authenticated employee retrieves profile
- **WHEN** an authenticated employee calls `GET /api/v1/profile` with a valid bearer token
- **THEN** the system returns HTTP `200` with the caller's `employee_code`, `full_name`, `email`, `role`, and `is_active` status without password fields

#### Scenario: Authenticated employee retrieves profile via auth/me
- **WHEN** an authenticated employee calls `GET /api/v1/auth/me` with a valid bearer token
- **THEN** the system returns HTTP `200` with the caller's `employee_code`, `full_name`, `email`, `role`, and `is_active` status without password fields

#### Scenario: Unauthenticated request is rejected
- **WHEN** a client calls `GET /api/v1/profile` or `GET /api/v1/auth/me` without a bearer token or with an invalid/expired token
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
The system SHALL allow `SUPER_ADMIN` to list, create, update role, and toggle active status for employees via `/api/v1/employees`, recording an immutable `audit_logs` entry for every security or operational state mutation, while preventing the currently signed-in `SUPER_ADMIN` from deactivating or demoting their own account.

#### Scenario: Super Admin creates a new employee
- **WHEN** a `SUPER_ADMIN` posts valid employee details to `POST /api/v1/employees`
- **THEN** the system returns HTTP `201` with a generated `EMP-XXXX` code, hashes the initial password, and appends an `audit_logs` record attributed to the acting `SUPER_ADMIN`

#### Scenario: Duplicate employee email is rejected
- **WHEN** a `SUPER_ADMIN` submits an email already registered in `employees`
- **THEN** the system returns HTTP `409` with detail `Employee email already exists`

#### Scenario: Super Admin cannot deactivate own account
- **WHEN** the currently signed-in `SUPER_ADMIN` calls `PATCH /api/v1/employees/{own_employee_code}` with `is_active: false`
- **THEN** the system returns HTTP `422` with detail `Cannot deactivate your own SUPER_ADMIN account` and leaves the account active

#### Scenario: Super Admin cannot demote own role
- **WHEN** the currently signed-in `SUPER_ADMIN` calls `PATCH /api/v1/employees/{own_employee_code}` with a `role` other than `SUPER_ADMIN`
- **THEN** the system returns HTTP `422` with detail `Cannot demote your own SUPER_ADMIN account` and preserves `SUPER_ADMIN`

#### Scenario: Super Admin updates another employee's role and active status
- **WHEN** a `SUPER_ADMIN` calls `PATCH /api/v1/employees/{other_employee_code}` with a new `role` or `is_active` flag
- **THEN** the system persists the change, records an `EMPLOYEE_UPDATED` entry in `audit_logs` attributed to the acting `SUPER_ADMIN`, and returns HTTP `200` with the updated employee record

### Requirement: Self-service employee password update
The system SHALL allow any active authenticated employee to change their password via `POST /api/v1/profile/password` after verifying their current password with bcrypt, enforcing a 12-character minimum, and logging `PASSWORD_UPDATED` in `audit_logs`.

#### Scenario: Authenticated employee updates password with valid current password
- **WHEN** an authenticated employee posts valid `current_password` and a `new_password` of at least 12 characters to `POST /api/v1/profile/password`
- **THEN** the system updates the stored bcrypt `password_hash`, records a `PASSWORD_UPDATED` entry in `audit_logs` attributed to the caller, and returns HTTP `200` with detail `Password updated`

#### Scenario: Incorrect current password is rejected
- **WHEN** an authenticated employee posts an incorrect `current_password` to `POST /api/v1/profile/password`
- **THEN** the system returns HTTP `401` with detail `Current password is incorrect` and leaves `password_hash` unchanged

#### Scenario: Short new password is rejected with actionable error
- **WHEN** an authenticated employee submits a `new_password` shorter than 12 characters to `POST /api/v1/profile/password`
- **THEN** the system returns HTTP `422` with detail `New password must be at least 12 characters`

### Requirement: Personal audit log history retrieval
The system SHALL expose `GET /api/v1/profile/actions` returning the authenticated employee's own recent `audit_logs` records (default limit 10, newest first).

#### Scenario: Authenticated employee fetches personal recent actions
- **WHEN** an authenticated employee (`EMP-0002`) calls `GET /api/v1/profile/actions`
- **THEN** the system returns HTTP `200` with up to 10 `audit_logs` entries where `actor_code == "EMP-0002"`, ordered newest first

#### Scenario: Unauthenticated actions request is rejected
- **WHEN** a client calls `GET /api/v1/profile/actions` without a valid bearer token
- **THEN** the system returns HTTP `401` with detail `Not authenticated`
