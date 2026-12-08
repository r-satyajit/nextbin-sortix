# bin-fleet-telemetry Specification

## Purpose

Defines bin fleet telemetry, the four-compartment safety state machine, swappable physical hardware adapters, device-authenticated hardware ingestion endpoints, and real-time WebSocket event broadcasting.

## Requirements

### Requirement: Bin fleet telemetry inspection and compartment mapping
The system SHALL track each smart bin (`bin_code`, `location`, `zone`, `state`, `capacity_liters`, `device_api_key`, `last_heartbeat_at`) and four compartment fill percentages (`BIODEGRADABLE` at 0 deg, `NON_BIODEGRADABLE` at 90 deg, `METAL` at 180 deg, `NON_SEGREGATABLE` at 270 deg).

#### Scenario: Authorized employee retrieves fleet bins
- **WHEN** any authenticated employee requests `GET /api/v1/bins` or `GET /api/v1/bins/BIN-01`
- **THEN** the system returns HTTP `200` with bin metadata, current state, all four compartment fill percentages, and recent hardware command history without exposing raw `device_api_key` hashes to non-admin roles

### Requirement: Bin safety state machine and overflow lockout
The system SHALL automatically transition a bin to `FULL_SHUTDOWN` whenever any compartment fill reaches or exceeds 100%, reject direct power-on commands while full, and support `MANUALLY_OFF` and `SERVICE_UNLOCKED` maintenance transitions.

#### Scenario: Compartment reaching 100% triggers automatic full shutdown
- **WHEN** telemetry updates any compartment of `BIN-01` (for example `METAL`) to `>= 100`
- **THEN** the bin state transitions to `FULL_SHUTDOWN`, an `audit_logs` entry is written, and `bin.state_changed` and `bin.telemetry_updated` events broadcast on the WebSocket hub

#### Scenario: Power on rejected while bin is in FULL_SHUTDOWN
- **WHEN** a `SUPER_ADMIN` or `FIELD_STAFF` calls `POST /api/v1/bins/BIN-01/power` with `{"action": "on"}` while `BIN-01` is in `FULL_SHUTDOWN` with `METAL` at 100%
- **THEN** the system returns HTTP `409` with detail `BIN-01 locked: METAL reached 100%. Swap bag to restore power`

#### Scenario: Power off transitions active bin to MANUALLY_OFF
- **WHEN** a `SUPER_ADMIN` or `FIELD_STAFF` calls `POST /api/v1/bins/BIN-01/power` with `{"action": "off"}` on an `ACTIVE` bin
- **THEN** the bin state transitions to `MANUALLY_OFF`, a hardware command is dispatched through the active hardware adapter, an audit entry is logged, and `bin.state_changed` is broadcast

### Requirement: Service unlock, bag reset, and lock restoration workflow
The system SHALL support field maintenance via `Unlock bin` (`SERVICE_UNLOCKED`), selective compartment bag reset (`Reset bags`) to 0%, and `Lock bin` restoration to `ACTIVE` only when all compartments are below 100%.

#### Scenario: Field staff unlocks bin, resets full bag, and locks bin to restore active operation
- **WHEN** `FIELD_STAFF` or `SUPER_ADMIN` calls `POST /api/v1/bins/BIN-01/unlock`, then `POST /api/v1/bins/BIN-01/reset-bags` for `["METAL"]`, and then `POST /api/v1/bins/BIN-01/lock`
- **THEN** `METAL` fill resets to `0.0%`, state transitions `FULL_SHUTDOWN` -> `SERVICE_UNLOCKED` -> `ACTIVE`, each transition writes an `audit_logs` entry, and WebSocket subscribers receive updated telemetry and state events

#### Scenario: Lock bin fails if any compartment remains at or above 100%
- **WHEN** `FIELD_STAFF` calls `POST /api/v1/bins/BIN-01/lock` while any compartment fill is still `>= 100%`
- **THEN** the system returns HTTP `409` with detail `BIN-01 locked: {Category} reached 100%. Swap bag to restore power`

### Requirement: Hardware adapter abstraction and device-key ingestion
The system SHALL isolate bin actuation and telemetry behind a typed hardware adapter interface (`SimulatorHardwareAdapter` active by default, `SerialArduinoAdapter` and `MqttEsp32Adapter` stubs) and authenticate physical device calls using the `X-Device-Key` header.

#### Scenario: Device posts authenticated telemetry and receives pending commands
- **WHEN** a physical or simulated device sends `POST /api/v1/hardware/bins/BIN-01/heartbeat`, `POST /api/v1/hardware/bins/BIN-01/telemetry`, `POST /api/v1/hardware/bins/BIN-01/drop-confirm`, or `GET /api/v1/hardware/bins/BIN-01/commands` with a valid `X-Device-Key`
- **THEN** the system updates bin state/telemetry, records disposal drop confirmation if applicable, returns queued commands, and rejects missing or mismatched `X-Device-Key` headers with HTTP `401` (`Invalid device API key`)

### Requirement: Real-time JWT-authenticated WebSocket telemetry hub
The system SHALL provide a WebSocket endpoint at `WS /api/v1/ws/telemetry` authenticated by JWT token and broadcast real-time JSON events (`bin.telemetry_updated`, `bin.state_changed`, `disposal.logged`, `dispute.updated`, `economics.updated`).

#### Scenario: Authenticated WebSocket receives live bin state broadcast
- **WHEN** an employee connects to `WS /api/v1/ws/telemetry?token=<jwt>` and a bin telemetry or state mutation occurs
- **THEN** the connection stays open and receives a JSON payload containing `event`, `timestamp`, and `data` matching the mutated resource

#### Scenario: Unauthenticated WebSocket connection is rejected
- **WHEN** a client attempts to connect to `WS /api/v1/ws/telemetry` without a valid JWT token
- **THEN** the server closes the WebSocket connection with policy/auth violation code `1008`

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

### Requirement: Vision-linked simulated drop dispatch and routing outcome tracking
The system SHALL allow `SUPER_ADMIN` or `FIELD_STAFF` to dispatch a simulated disposal via `POST /api/v1/bins/{bin_code}/simulate-drop` with optional `user_code`, `bbox`, and `vision_run_id`, rejecting non-active bins with exact lockout errors and linking any matching `vision_runs` record to the resulting `disposal_log_id`.

#### Scenario: Simulated drop resolves user_code, records bbox, and updates linked vision run
- **WHEN** `SUPER_ADMIN` or `FIELD_STAFF` calls `POST /api/v1/bins/BIN-01/simulate-drop` with `category`, `object_name`, `confidence`, `user_code` (`USR-0001`), `bbox`, and `vision_run_id` while `BIN-01` is `ACTIVE`
- **THEN** the system resolves `USR-0001`, rotates the chute, records the `disposal_logs` row with `bbox`, updates the linked `vision_runs` row with `routing_outcome = "DROPPED"`, `bin_code = "BIN-01"`, and `disposal_log_id`, broadcasts WebSocket telemetry events, and returns HTTP `200`

#### Scenario: Simulated drop is rejected when bin is in FULL_SHUTDOWN or MANUALLY_OFF
- **WHEN** `SUPER_ADMIN` or `FIELD_STAFF` calls `POST /api/v1/bins/BIN-01/simulate-drop` while `BIN-01` is `FULL_SHUTDOWN` (`METAL` at 100%) or `MANUALLY_OFF`
- **THEN** the system returns HTTP `409` with exact detail (`BIN-01 locked: METAL reached 100%. Swap bag to restore power` or `BIN-01 is MANUALLY_OFF and cannot accept disposals`) and records no disposal

#### Scenario: Unauthorized role attempts simulated drop dispatch
- **WHEN** `AI_REVIEWER` or `FINANCE_MANAGER` calls `POST /api/v1/bins/BIN-01/simulate-drop`
- **THEN** the system returns HTTP `403` with detail `Access denied. Requires SUPER_ADMIN or FIELD_STAFF role`
