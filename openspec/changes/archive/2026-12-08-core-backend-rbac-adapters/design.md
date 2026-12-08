# Design: Core Backend, RBAC & Hardware/Vision Adapters

## Context

This change establishes the greenfield `backend/` package for the Smart Waste Segregation Bin Company Operations Platform (`openspec/changes/core-backend-rbac-adapters/proposal.md`). The backend must run cleanly offline on local developer machines (SQLite, `SimulatorHardwareAdapter`, `MockVisionProvider`) while remaining immediately deployable to PostgreSQL (`DATABASE_URL`), physical bin microcontrollers (Arduino Serial / ESP32 MQTT via `X-Device-Key`), Google Gemini Vision (`google-genai`), and a future B2C Customer App without schema or router rewrites.

## Goals / Non-Goals

**Goals:**
- Strict three-layer separation: **Routers** (HTTP/WS transport & Pydantic validation only) -> **Services** (state machines, RBAC, economics math, audit logging, WebSocket broadcast) -> **Adapters** (typed ABCs for hardware and AI vision).
- Complete 11-table SQLAlchemy 2.0 relational schema compatible with both SQLite and PostgreSQL.
- Zero `passlib` usage (`bcrypt` directly + `PyJWT`) to avoid Python 3.11–3.14 compatibility issues.
- Deterministic `MockVisionProvider` and `SimulatorHardwareAdapter` defaults so local tests and frontend development work with zero external keys or hardware.
- Normalized `0..1000` `[ymin, xmin, ymax, xmax]` bounding-box contract matching Gemini structured output and SVG dispute snapshots.

**Non-Goals:**
- Frontend React/Three.js implementation (deferred to a subsequent frontend change).
- Production B2C customer OAuth/OTP registration endpoints (though `app_users`, `disposal_sessions`, `disposal_logs`, and `wallet_transactions` tables are created now).
- Live ONNX/Ultralytics model weight bundling (`YoloVisionProvider` is a typed stub).
- Full Alembic migration history (SQLAlchemy `Base.metadata.create_all` + idempotent `seed.py` suffices for this vertical slice; Alembic can be layered cleanly on `models.Base`).

## Decisions

### 1. Strict `Routers -> Services -> Adapters` Layering
- **Decision**: Place all HTTP route definitions in `backend/routers/` as thin wrappers that resolve FastAPI dependencies (`get_db`, `get_current_employee`, `require_roles(...)`, `verify_device_key`) and delegate to functions/classes in `backend/services/`, which in turn call `backend/adapters/` through typed ABCs.
- **Rationale**: Prevents business logic duplication when physical hardware endpoints (`/api/v1/hardware/...`) and operator endpoints (`/api/v1/bins/...`) both mutate bin fills and trigger `FULL_SHUTDOWN` or disposal logging.
- **Alternative Considered**: Putting SQLAlchemy queries directly in FastAPI route handlers. Rejected because it couples HTTP transport to hardware ingestion and makes unit/service testing harder.

### 2. SQLAlchemy 2.0 Declarative Models & Portable Types
- **Decision**: Define 11 models under `backend/models/` using SQLAlchemy 2.0 `Mapped` / `mapped_column` annotations and Python `str, Enum` enums (`WasteCategory`, `BinState`, `EmployeeRole`) stored as `SAEnum(..., native_enum=False)` (VARCHAR-backed) and JSON columns via SQLAlchemy `JSON`.
- **Rationale**: `native_enum=False` and standard `JSON` work identically on SQLite (`sqlite:///./smartbin.db`) and PostgreSQL (`DATABASE_URL=postgresql+psycopg://...`) without requiring `ALTER TYPE` migrations when enum values evolve.
- **Schema Overview (11 Tables)**:
  1. `employees`: `id`, `employee_code` (`EMP-0001`), `full_name`, `email` (unique), `password_hash`, `role` (`EmployeeRole`), `is_active`, `created_at`, `updated_at`.
  2. `bins`: `id`, `bin_code` (`BIN-01`, unique), `location`, `zone`, `state` (`BinState`), `capacity_liters`, `fill_biodegradable`, `fill_non_biodegradable`, `fill_metal`, `fill_non_segregatable`, `device_key_hash`, `device_key_prefix`, `last_heartbeat_at`, `created_at`, `updated_at`.
  3. `hardware_commands`: `id`, `bin_id` (FK), `command_type`, `payload_json`, `status` (`PENDING`, `SENT`, `ACKED`, `FAILED`), `issued_by_employee_id` (FK nullable), `created_at`, `acked_at`.
  4. `app_users`: `id`, `user_code`, `full_name`, `email` (unique), `wallet_balance_inr`, `total_items`, `non_seg_count`, `purity_rate`, `leaderboard_score`, `tier_name`, `created_at`, `updated_at`.
  5. `disposal_sessions`: `id`, `session_code`, `bin_id` (FK), `app_user_id` (FK nullable), `status` (`OPEN`, `COMPLETED`, `CANCELLED`), `started_at`, `ended_at`.
  6. `disposal_logs`: `id`, `session_id` (FK nullable), `bin_id` (FK), `app_user_id` (FK nullable), `object_name`, `category` (`WasteCategory`), `confidence`, `bbox_json` (`[ymin, xmin, ymax, xmax]`), `snapshot_svg_or_url`, `applied_rate_inr`, `applied_tier_name`, `user_share_pct`, `maintenance_share_pct`, `user_reward_inr`, `maintenance_share_inr`, `created_at`.
  7. `wallet_transactions`: `id`, `app_user_id` (FK), `disposal_log_id` (FK nullable), `dispute_id` (FK nullable), `tx_type` (`DISPOSAL_REWARD`, `DISPUTE_ADJUSTMENT`, `PAYOUT`), `amount_inr`, `balance_after_inr`, `description`, `created_at`.
  8. `disputes`: `id`, `dispute_code`, `disposal_log_id` (FK), `app_user_id` (FK), `original_category`, `claimed_category`, `status` (`PENDING`, `APPROVED`, `REJECTED`), `snapshot_svg`, `bbox_json`, `reason`, `reviewer_employee_id` (FK nullable), `review_notes`, `resolved_at`, `created_at`.
  9. `rate_cards`: `id`, `category` (`WasteCategory`, unique), `rate_per_item_inr`, `updated_by_employee_id` (FK nullable), `updated_at`.
  10. `tier_rules`: `id`, `tier_name` (`GOLD`, `SILVER`, `STANDARD`, unique), `rank_percentile_max`, `min_items`, `user_share_pct`, `maintenance_share_pct`, `updated_by_employee_id` (FK nullable), `updated_at`.
  11. `audit_logs`: `id`, `actor_employee_id` (FK nullable), `actor_code`, `action`, `target_type`, `target_id`, `details_json`, `created_at`.

### 3. Direct `bcrypt` + `PyJWT` Authentication & `require_roles` RBAC
- **Decision**: Hash and verify passwords directly with `bcrypt.hashpw` / `bcrypt.checkpw` (12 rounds) and sign HS256 JWTs with `PyJWT` (`sub` = `employee_code`, `role`, `exp`). Implement `require_roles(*allowed_roles: EmployeeRole)` as a FastAPI dependency factory returning HTTP `403` with `Access denied. Requires {RoleList} role` (e.g., `Access denied. Requires SUPER_ADMIN or FIELD_STAFF role`, `Access denied. Requires SUPER_ADMIN role`).
- **Rationale**: `passlib` is unmaintained and breaks on modern `bcrypt` >= 4.1; using `bcrypt` directly eliminates runtime deprecation/import failures on Python 3.11–3.14.
- **Device Key Storage**: Store SHA-256 hash of `device_api_key` on `bins.device_key_hash` (with seeded plaintext key for `BIN-01` logged/configured deterministically for dev/test via `DEFAULT_BIN_01_DEVICE_KEY` or returned once on creation) and verify `X-Device-Key` via constant-time `hmac.compare_digest`.

### 4. Bin State Machine Service
- **Decision**: Centralize all bin state transitions in `backend/services/bin_service.py`:
  - `any(fill >= 100.0)` during telemetry/drop-confirm immediately sets `state = BinState.FULL_SHUTDOWN`, enqueues a `LOCK_ACTUATORS` hardware command, logs an `audit_logs` row, and emits `bin.state_changed` + `bin.telemetry_updated`.
  - `power_bin(action="on")`: if `state == FULL_SHUTDOWN` or any compartment `>= 100.0`, raises HTTP `409` with `"{bin_code} locked: {Category} reached 100%. Swap bag to restore power"`. Otherwise sets `ACTIVE`.
  - `power_bin(action="off")`: allowed from `ACTIVE` or `SERVICE_UNLOCKED` -> `MANUALLY_OFF` (if `FULL_SHUTDOWN`, reject or require unlock/bag swap).
  - `unlock_bin()`: transitions `ACTIVE | FULL_SHUTDOWN | MANUALLY_OFF` -> `SERVICE_UNLOCKED`, logs audit entry, dispatches `UNLOCK_SERVICE_DOOR`.
  - `reset_bags(categories)`: requires `state == SERVICE_UNLOCKED` (else `409` `"Bin must be unlocked for service before resetting bags"`), resets selected compartments to `0.0`, logs audit entry.
  - `lock_bin()`: requires `state == SERVICE_UNLOCKED`; if any compartment still `>= 100.0`, raises HTTP `409` `"{bin_code} locked: {Category} reached 100%. Swap bag to restore power"`; otherwise transitions to `ACTIVE`, dispatches `LOCK_SERVICE_DOOR`, logs audit entry.

### 5. Typed ABC Adapters (`backend/adapters/`)
- **Hardware (`BaseHardwareAdapter`)**:
  - Methods: `adapter_name`, `send_command(bin_code, command_type, payload) -> dict`, `read_telemetry(bin_code) -> dict`, `rotate_chute(bin_code, category) -> dict` (mapping `BIODEGRADABLE -> 0`, `NON_BIODEGRADABLE -> 90`, `METAL -> 180`, `NON_SEGREGATABLE -> 270`).
  - Implementations: `SimulatorHardwareAdapter` (in-memory/DB-backed deterministic command ack), `SerialArduinoAdapter` (protocol stub formatting serial JSON/angle frames, raising explicit `RuntimeError`/`NotImplementedError` if physical port is absent), `MqttEsp32Adapter` (protocol stub for topic `smartbin/{bin_code}/commands`).
- **Vision (`BaseVisionProvider`)**:
  - Methods: `provider_name`, `is_configured() -> bool`, `classify_image(image_bytes: bytes, mime_type: str) -> VisionResult`.
  - `VisionResult` Pydantic model: `object_name: str`, `category: WasteCategory`, `confidence: float`, `bounding_box: list[int]` (`[ymin, xmin, ymax, xmax]` each `0..1000`), `provider: str`, `raw_notes: str | None`. Router/service enriches `estimated_value_inr` from the live `rate_cards` table so pricing stays authoritative.
  - Implementations:
    - `MockVisionProvider`: deterministic keyword/byte-hash classification across all 4 `WasteCategory` values with valid `0..1000` `[ymin, xmin, ymax, xmax]` coordinates.
    - `GeminiVisionProvider`: uses `google-genai` (`genai.Client(api_key=...)`) with `GEMINI_MODEL` (`gemini-2.5-flash`) and `response_schema` JSON enforcement; raises HTTP `503` if `GEMINI_API_KEY` is blank.
    - `YoloVisionProvider`: typed stub raising HTTP `501` (`YoloVisionProvider inference requires local ONNX/Ultralytics weights (not installed)`).
  - Runtime switcher (`VisionRegistry` / service singleton): `GET /api/v1/vision/provider` and `PUT /api/v1/vision/provider` update the active provider in memory cleanly and write an `audit_logs` record.

### 6. Economics, Purity, Tier Assignment & Dispute Recalculation
- **Decision**:
  - Formulas:
    - `purity_rate = (total_items - non_seg_count) / total_items` if `total_items > 0` else `0.0`.
    - `leaderboard_score = purity_rate * math.log(total_items + 1) * 100.0`.
  - Tier resolution (`recalculate_user_tiers(db)`): filter users with `total_items >= tier_min_items` (default 5 for `GOLD` and `SILVER`), sort descending by `leaderboard_score` (tie-break by `total_items` desc, `id` asc), assign top `ceil(n * 0.10)` (or percentile <= 10%) to `GOLD`, next up to 30% to `SILVER`, and all others (including `< 5` items) to `STANDARD`.
  - Rate & Tier validation:
    - Any rate `< 0` -> HTTP `422` `Scrap rate must be ₹0.00 or higher`.
    - `user_share_pct + maintenance_share_pct != 100` -> HTTP `422` `User and maintenance shares must total 100%`.
  - Dispute Approval Recalculation:
    - On `APPROVED`: determine `new_category` (from request or `dispute.claimed_category`), look up current or snapshot rate for `new_category`, compute `new_user_reward_inr = round(new_rate * (log.user_share_pct / 100.0), 4)`, compute `delta_inr = round(new_user_reward_inr - log.user_reward_inr, 4)`.
    - Update `log.category`, `log.applied_rate_inr`, `log.user_reward_inr`, `log.maintenance_share_inr`.
    - Update `app_users.non_seg_count` (`-1` if moving away from `NON_SEGREGATABLE`, `+1` if moving to `NON_SEGREGATABLE`), recompute `purity_rate`, `leaderboard_score`, and fleet tiers.
    - If `delta_inr != 0`: update `app_users.wallet_balance_inr` and append a `wallet_transactions` row (`DISPUTE_ADJUSTMENT`).

### 7. Real-Time WebSocket Telemetry Hub
- **Decision**: Maintain an in-process `WebSocketHub` (`backend/services/ws_hub.py`) storing active authenticated WebSocket connections and broadcasting `{ "event": str, "timestamp": iso8601, "data": dict }`.
- **Auth**: Validate JWT from `?token=` query param (or `Authorization: Bearer ...` header) during handshake; close with `1008` if missing/invalid/inactive.
- **Note**: Sync SQLAlchemy sessions in FastAPI endpoints can schedule broadcasts via `anyio.from_thread.run` or async service methods / background broadcast helper so both sync and async tests work reliably. Using `async def` router endpoints with a lightweight broadcast call (or `await ws_hub.broadcast(...)`) is cleanest because FastAPI natively awaits `async def` route handlers while running sync DB helpers cleanly.

## Risks / Trade-offs

- **In-memory WebSocket Hub & Vision Provider State** -> Suitable for single-process deployment (uvicorn 1 worker); multi-worker scaling later would replace the in-memory set/provider variable with Redis pub/sub and DB-persisted settings. Mitigated by encapsulating both behind `ws_hub` and `vision_service`.
- **`DEVICE_API_KEY` Seeding vs. Security** -> `BIN-01` needs a reproducible dev/test key while keeping production hashes secure. Mitigated by deriving `BIN-01`'s seeded key from `SEED_BIN_DEVICE_KEY` (defaulting to a documented dev key in `.env.example` / `.env`, hashed via SHA-256 in the DB, and returning the generated key once when new bins are registered).
- **SQLite Concurrency in Tests** -> SQLite locks on concurrent writes unless `check_same_thread=False` and clean session lifecycle are configured. Mitigated by setting `connect_args={"check_same_thread": False}` only when `DATABASE_URL.startswith("sqlite")` and isolating pytest fixtures with temporary SQLite DBs.
