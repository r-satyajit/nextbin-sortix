# Spec Delta

## MODIFIED Requirements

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

## ADDED Requirements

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
