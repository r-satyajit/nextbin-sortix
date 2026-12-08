# Design

## Context

See [proposal.md](./proposal.md) for motivation and scope. Currently:
- `frontend/src/App.tsx` maps `/vision` to `ModuleScaffoldPage` with RBAC `['SUPER_ADMIN', 'FIELD_STAFF', 'AI_REVIEWER']` in `frontend/src/auth/rbac.ts`.
- `backend/routers/vision.py` and `backend/services/vision_service.py` implement `POST /api/v1/vision/classify`, `GET /api/v1/vision/provider`, and `PUT /api/v1/vision/provider` over the typed `BaseVisionProvider` ABC (`MockVisionProvider`, `GeminiVisionProvider`, `YoloVisionProvider`).
- `backend/routers/bins.py` and `backend/services/bin_service.py` already implement `POST /api/v1/bins/{bin_code}/simulate-drop` (`SUPER_ADMIN`, `FIELD_STAFF`), `GET /api/v1/economics/leaderboard` exposes seeded/live customer `user_code` targets, and `TelemetryContext` broadcasts `bin.state_changed`, `bin.telemetry_updated`, and `disposal.logged` over WebSockets.
- The workspace resides on Google DriveFS (`G:\`), so zero new npm packages should be added when native browser APIs suffice.

## Goals / Non-Goals

**Goals:**
- Deliver the complete `/vision` Live Vision Test Bench matching the 66%/34% layout hierarchy in `docs/stitch/live_vision_test_bench/code.html` while strictly enforcing `docs/ui-rules.md` and `docs/stitch/ecosort_ops_design_system.md` (dark/light theme tokens, `@phosphor-icons/react`, zero shadows/glassmorphism/banned fonts/emojis, 1–2 word Verb+Object buttons).
- Support both live browser webcam capture (`getUserMedia` + `<canvas>`) and JPEG/PNG/WebP image upload/drag-and-drop fallback.
- Synchronize `BIN-01` operational and lockout state live via `TelemetryContext`, preventing simulated drops when `BIN-01` is `FULL_SHUTDOWN`, `MANUALLY_OFF`, or `SERVICE_UNLOCKED`.
- Persist classification test runs in the backend (`vision_runs`) while keeping the `BaseVisionProvider` ABC and `bin_service.process_drop` architecture intact with zero business logic in routers.

**Non-Goals:**
- Installing third-party webcam React libraries or local YOLO ONNX weights.
- Live continuous multi-FPS streaming inference against Gemini/Mock APIs (classification runs deliberately on `Capture frame` or image upload to avoid runaway API quota and rate limits).
- Implementing `/disputes`, `/economics`, or `/employees` pages (out of scope for this vertical slice).

## Decisions

### 1. Native Browser MediaDevices + Canvas Capture (Zero New npm Packages)
- **Decision:** Use `navigator.mediaDevices.getUserMedia({ video: { facingMode: 'environment' } })`, an HTML `<video>` element with `srcObject`, and an offscreen `<canvas>` (`toBlob(..., 'image/jpeg', 0.92)`) to capture frames for `FormData` upload to `POST /api/v1/vision/classify`, paired with `FileReader` / `URL.createObjectURL` for drag-and-drop and `<input type="file" accept="image/jpeg,image/png,image/webp">`.
- **Rationale:** Avoids `npm install` on Google DriveFS (`G:`), introduces zero dependency bloat, and gives deterministic cleanup (`track.stop()` on `Stop camera` and unmount) plus explicit `NotAllowedError` / `NotFoundError` handling (`Camera blocked. Allow webcam permission in browser settings`).
- **Alternatives considered:** `react-webcam` (unnecessary wrapper over `getUserMedia` that would require staging npm packages outside `G:`).

### 2. Persistent `VisionRun` Model + Additive `VisionClassifyResponse` Fields
- **Decision:** Add a `VisionRun` SQLAlchemy model (`backend/models/vision.py`) storing `actor_employee_id`, `actor_code`, `object_name`, `category`, `confidence`, `bbox_json`, `estimated_value_inr`, `provider`, `latency_ms`, `raw_notes`, `routing_outcome` (`INSPECTED` / `DROPPED`), `bin_code`, `disposal_log_id`, and `created_at`. Update `vision_service.classify_waste_image` to measure inference `latency_ms` via `time.perf_counter()`, resolve `chute_angle_deg` from `WASTE_CATEGORY_ANGLES`, persist the `VisionRun`, and expose `GET /api/v1/vision/runs?limit=20` for `SUPER_ADMIN`, `FIELD_STAFF`, and `AI_REVIEWER`.
- **Rationale:** Ensures `Recent Classification History` persists across refreshes and shows both `Inspection` runs (which do not create `DisposalLog` rows) and `Drop mode` runs with their final bin routing outcome. Additive fields (`run_id`, `chute_angle_deg`, `latency_ms`) preserve 100% compatibility with existing `test_vision.py` assertions.
- **Alternatives considered:** Client-only React state for history (lost on reload and invisible across sessions) or reading only `GET /api/v1/bins/BIN-01/drops` (misses `Inspection` runs that are never dropped into the bin).

### 3. Reuse `POST /api/v1/bins/{bin_code}/simulate-drop` with Optional Vision Metadata
- **Decision:** Extend `SimulateDropRequest` in `backend/schemas/bins.py` with optional `user_code: str | None = None`, `bbox: list[int] | None = None`, and `vision_run_id: int | None = None`. In `bin_service.simulate_drop_for_bin` (or `process_drop` orchestration), resolve `user_code` to `AppUser.id` if provided, pass `bbox` to `record_disposal_event` so `DisposalLog.bbox_json` and `snapshot_svg_or_url` reflect the real detected box, and update the linked `VisionRun` (`routing_outcome="DROPPED"`, `bin_code`, `disposal_log_id`) before committing.
- **Rationale:** Reuses the authoritative chute rotation, wallet reward snapshot, purity/tier recalculation, 100% `FULL_SHUTDOWN` enforcement, and WebSocket broadcast (`disposal.logged`, `bin.telemetry_updated`, `bin.state_changed`, `economics.updated`) without duplicating drop logic in `vision.py`.
- **Alternatives considered:** Adding a separate `/api/v1/vision/commit-drop` endpoint (would duplicate `simulate-drop` RBAC and safety logic).

### 4. Role-Split Controls Inside `/vision`
- **Decision:** Enforce fine-grained role capabilities cleanly in the UI matching backend guards:
  - `SUPER_ADMIN`: Can classify, `Switch model` (`PUT /api/v1/vision/provider`), and `Log drop` (`POST /api/v1/bins/BIN-01/simulate-drop`).
  - `FIELD_STAFF`: Can classify and `Log drop`; `Switch model` is disabled with a clear `Requires SUPER_ADMIN or AI_REVIEWER role` note.
  - `AI_REVIEWER`: Can classify and `Switch model`; `Drop mode` / `Log drop` is disabled with a clear `Requires SUPER_ADMIN or FIELD_STAFF role` note so `AI_REVIEWER` never triggers an avoidable 403.
- **Rationale:** Matches existing backend RBAC (`_vision_admin_guard` vs `_bin_control_guard`) while keeping all three roles productive on `/vision`.

### 5. Stitch Layout & `docs/ui-rules.md` Reconciliation
- **Decision:** Adopt the exact 2-column `66fr / 34fr` top workspace (`BIN-01 Feed` 16:9 viewport + docked toolbar on left; `Vision Provider`, `Classification Result`, and `Simulated Drop Target` cards stacked on right) plus a full-width `Recent Classification History` table below. Override Stitch HTML where `docs/ui-rules.md` requires:
  - Replace Material Symbols icons with `@phosphor-icons/react` (`Camera`, `UploadSimple`, `VideoCamera`, `VideoCameraSlash`, `Warning`, `Info`, `ArrowsClockwise`).
  - Keep all buttons 1–2 words Verb+Object (`Start camera`, `Stop camera`, `Capture frame`, `Upload image`, `Switch model`, `Log drop`, `Inspection`, `Drop mode`).
  - Use flat 1px-bordered surfaces (`bg-surface-panel`, `border-border-hairline`) and opaque bounding-box badges (`bg-surface-app`), with zero `backdrop-blur`, zero `shadow-*`, zero `Inter`/`Geist`/`Space Grotesk`, and full `[data-theme="light"]` compatibility.

## Risks / Trade-offs

- **[Browser camera unavailable in headless/desktop/permission-denied environments]** → Provide first-class drag-and-drop + `Upload image` file picker for JPEG/PNG/WebP and clear `NotAllowedError` / `NotFoundError` actionable messages so testing never blocks on hardware webcam availability.
- **[SQLite dev database missing new `vision_runs` table if file already exists]** → `Base.metadata.create_all` in `backend/database.py` (`init_db()` at FastAPI lifespan startup) automatically creates any newly added table (`vision_runs`) without breaking existing tables.
- **[`Drop mode` accidentally mutating `BIN-01` fill levels on every test]** → Default the mode toggle to `Inspection` so frames can be inspected safely without DB writes, and require explicit `Log drop` (or explicit `Drop mode` selection) to commit a disposal to `BIN-01`.
