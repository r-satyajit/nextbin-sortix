# Spec Delta

## ADDED Requirements

### Requirement: Admin hardware fill simulation endpoint
The system SHALL expose `POST /api/v1/bins/{bin_code}/simulate-fills` restricted strictly to `SUPER_ADMIN`, accepting 4 compartment fill percentages (`0.0–100.0`), updating the bin, enforcing `FULL_SHUTDOWN` whenever any fill reaches `100%`, logging `BIN_SIMULATED_FILLS`, and broadcasting WebSocket events.

#### Scenario: Super Admin simulates 100% compartment fill and triggers FULL_SHUTDOWN
- **WHEN** `SUPER_ADMIN` posts `{"fill_metal": 100.0}` to `POST /api/v1/bins/BIN-01/simulate-fills`
- **THEN** the system sets `fill_metal` to `100.0`, transitions `BIN-01` to `FULL_SHUTDOWN`, records `BIN_SIMULATED_FILLS` and `BIN_FULL_SHUTDOWN` in `audit_logs`, broadcasts `bin.state_changed` and `bin.telemetry_updated`, and returns HTTP `200`

#### Scenario: Non-admin employee is rejected from simulating fills
- **WHEN** `FIELD_STAFF`, `AI_REVIEWER`, or `FINANCE_MANAGER` calls `POST /api/v1/bins/BIN-01/simulate-fills`
- **THEN** the system returns HTTP `403` with detail `Access denied. Requires SUPER_ADMIN role`

#### Scenario: Out-of-range simulated fill value is rejected
- **WHEN** `SUPER_ADMIN` posts a compartment fill `< 0` or `> 100` to `POST /api/v1/bins/BIN-01/simulate-fills`
- **THEN** the system returns HTTP `422` with actionable validation detail

### Requirement: Bin compartment disposal drop history retrieval
The system SHALL expose `GET /api/v1/bins/{bin_code}/drops` for authenticated employees, returning recent `disposal_logs` rows for that bin optionally filtered by `category` (`WasteCategory`).

#### Scenario: Employee fetches recent drops filtered by compartment category
- **WHEN** an authenticated employee calls `GET /api/v1/bins/BIN-01/drops?category=METAL&limit=10`
- **THEN** the system returns HTTP `200` with newest-first `DisposalLog` records matching `BIN-01` and `METAL`, including `object_name`, `category`, `confidence`, `user_code`, and `created_at`

#### Scenario: Unauthenticated drop history request is rejected
- **WHEN** an unauthenticated client calls `GET /api/v1/bins/BIN-01/drops`
- **THEN** the system returns HTTP `401` with detail `Not authenticated`

### Requirement: Bin service and state audit history retrieval
The system SHALL expose `GET /api/v1/bins/{bin_code}/history` restricted to `SUPER_ADMIN` and `FIELD_STAFF`, returning timestamped bin control and safety lockout audit events ordered newest first.

#### Scenario: Field Staff retrieves bin service history
- **WHEN** `FIELD_STAFF` or `SUPER_ADMIN` calls `GET /api/v1/bins/BIN-01/history`
- **THEN** the system returns HTTP `200` with `AuditLogOut` records targeting `BIN-01` ordered newest first

#### Scenario: Unauthorized role attempts to fetch bin service history
- **WHEN** `AI_REVIEWER` or `FINANCE_MANAGER` calls `GET /api/v1/bins/BIN-01/history`
- **THEN** the system returns HTTP `403` with detail `Access denied. Requires SUPER_ADMIN or FIELD_STAFF role`
