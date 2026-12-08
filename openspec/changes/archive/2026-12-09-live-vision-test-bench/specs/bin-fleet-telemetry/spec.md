# Spec Delta

## ADDED Requirements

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
