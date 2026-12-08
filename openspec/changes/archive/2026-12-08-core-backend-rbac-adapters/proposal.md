# Proposal: Core Backend, RBAC & Hardware/Vision Adapters

## Why

The Smart Waste Segregation Bin Company Operations Platform currently has UI design references (`docs/stitch/`) and UI rules (`docs/ui-rules.md`), but no backend codebase. Building a shared, cleanly layered FastAPI backend now establishes the authoritative data models, RBAC security boundaries, bin safety state machine, waste-economics ledger, real-time WebSocket telemetry hub, and swappable hardware/AI adapters needed to power the company operations dashboard today—and to support a future B2C Customer App and physical bin hardware (Arduino/ESP32) without architectural rewrites.

## What Changes

- Initialize the Python 3.11+ FastAPI backend under `backend/` with `/api/v1` routing, SQLAlchemy 2.0 persistence (`sqlite:///./smartbin.db` default, PostgreSQL-ready via `DATABASE_URL`), Pydantic v2 schemas, `bcrypt` + `PyJWT` authentication, `google-genai` integration, and environment configuration (`backend/.env.example`, `backend/.env`, root `README.md`).
- Introduce all 11 SQLAlchemy 2.0 domain models (`employees`, `bins`, `hardware_commands`, `app_users`, `disposal_sessions`, `disposal_logs`, `wallet_transactions`, `disputes`, `rate_cards`, `tier_rules`, `audit_logs`) with strict enums (`WasteCategory`, `BinState`, `EmployeeRole`).
- Implement idempotent startup seeding (`backend/seed.py`) with 4 role-distinct demo employees, `BIN-01` telemetry, default rate cards, 3 tier rules, 6 customer app users, 12 disposal logs, 3 pending disputes with SVG bounding-box snapshots, and 8 audit log entries.
- Implement strict `Routers -> Services -> Adapters` layering:
  - Auth, profile, employee management, and `require_roles` RBAC enforcement (`403` with exact role error messages).
  - Bin state machine (`ACTIVE`, `FULL_SHUTDOWN`, `MANUALLY_OFF`, `SERVICE_UNLOCKED`), 100% compartment overflow lockouts (`409`), service unlock/bag-reset/lock workflows, and audit logging.
  - Purity, leaderboard (`purity_rate * ln(total_items + 1) * 100`), tier-split economics engine, immutable disposal snapshots, wallet transaction ledger, and dispute approval recalculation.
  - Real-time JWT-authenticated WebSocket hub (`/api/v1/ws/telemetry`) broadcasting bin, disposal, dispute, and economics events.
- Implement typed ABC adapters behind `backend/adapters/`:
  - `BaseHardwareAdapter` (`SimulatorHardwareAdapter` active by default, `SerialArduinoAdapter` and `MqttEsp32Adapter` protocol stubs) plus `X-Device-Key` authenticated hardware endpoints.
  - `BaseVisionProvider` (`MockVisionProvider` active by default, `GeminiVisionProvider` using structured JSON and normalized `0..1000` `[ymin, xmin, ymax, xmax]` boxes, `YoloVisionProvider` stub) plus runtime provider switching.
- Add API routers for `/health`, `/auth`, `/profile`, `/dashboard/summary`, `/bins`, `/vision`, `/economics`, `/disputes`, `/employees`, and `/hardware`, backed by a comprehensive `pytest` suite.

## Capabilities

### New Capabilities
- `platform-foundation`: Environment configuration, SQLAlchemy 2.0 engine/session management (SQLite dev / PostgreSQL prod), health endpoint, and idempotent startup seeding of operational and demo fixtures.
- `employee-auth-rbac`: Password authentication using `bcrypt`, `PyJWT` token issuance/verification, employee profile and roster management, `require_roles` RBAC guard (`403` actionable errors), and immutable `audit_logs` recording.
- `bin-fleet-telemetry`: Four-compartment bin telemetry, strict bin safety state machine (`ACTIVE`, `FULL_SHUTDOWN`, `MANUALLY_OFF`, `SERVICE_UNLOCKED`), `BaseHardwareAdapter` abstraction (`SimulatorHardwareAdapter`, `SerialArduinoAdapter`, `MqttEsp32Adapter`), `X-Device-Key` hardware endpoints, and JWT-authenticated WebSocket telemetry broadcasting.
- `vision-classification`: `BaseVisionProvider` abstraction (`MockVisionProvider`, `GeminiVisionProvider`, `YoloVisionProvider`), structured classification output with normalized `0..1000` `[ymin, xmin, ymax, xmax]` bounding boxes, and runtime provider selection.
- `economics-disputes-ledger`: Customer app user metrics (`app_users`), purity and leaderboard scoring, rate cards, dynamic tier rules, immutable `disposal_sessions`/`disposal_logs`, `wallet_transactions` ledger, AI dispute review/recalculation, and dashboard KPI aggregation.

### Modified Capabilities
<!-- None: greenfield backend foundation -->

## Impact

- **New Files**: `backend/` package (`main.py`, `config.py`, `database.py`, `seed.py`, `models/`, `schemas/`, `services/`, `adapters/`, `routers/`, `tests/`, `.env`, `.env.example`, `requirements.txt`) and root `README.md`.
- **Future B2C Customer App**: `app_users`, `disposal_sessions`, `disposal_logs`, `wallet_transactions`, `rate_cards`, and `tier_rules` are modeled from day one with immutable per-disposal rate/share snapshots so a future B2C mobile/web app can connect to the same database and services without schema rewrites.
- **Physical Bin Hardware**: `BaseHardwareAdapter` and `/api/v1/hardware/bins/{bin_code}/*` (`X-Device-Key`) decouple simulated telemetry from future Arduino Serial or ESP32 MQTT firmware while reusing identical bin state-machine and disposal-logging services.
