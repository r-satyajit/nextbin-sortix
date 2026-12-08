# Proposal

## Why

The `/vision` route currently renders a placeholder `ModuleScaffoldPage`, leaving operators, field technicians, and AI reviewers without an interactive tool to test live webcam feeds or uploaded images against the active AI vision adapter (`MockVisionProvider`, `GeminiVisionProvider`, `YoloVisionProvider`), inspect normalized bounding-box detections, or dispatch test disposals to `BIN-01`. Replacing this placeholder with the Live Vision Test Bench unlocks end-to-end visual verification of classification accuracy, chute angle routing, and bin lockout behavior directly from the operations platform.

## What Changes

- **Frontend Live Vision Test Bench (`/vision`)**: Replace the placeholder `ModuleScaffoldPage` route with `VisionPage`, matching the layout hierarchy of `docs/stitch/live_vision_test_bench/code.html` while strictly adhering to `docs/ui-rules.md` and `docs/stitch/ecosort_ops_design_system.md` (zero banned fonts, zero `lucide-react`, zero drop shadows, zero glassmorphism, 1–2 word Verb+Object buttons, dark/light theme support, and `TelemetryContext` WebSocket sync).
- **Browser Camera & Image Upload Controls**: Add native browser webcam streaming (`navigator.mediaDevices.getUserMedia`) with `Start camera`, `Stop camera`, and `Capture frame` via HTML5 `<canvas>`, clean permission-denied/no-camera fallback states, and JPEG/PNG/WebP drag-and-drop or file-picker upload (`Upload image`) with zero new npm packages.
- **Bounding Box & Classification Inspector**: Render normalized `0..1000` `[ymin, xmin, ymax, xmax]` bounding boxes over the 16:9 viewport in semantic waste-category colors, alongside a docked inspector showing active adapter mode (`MockVisionAdapter`, `GeminiVisionAdapter`, `YoloVisionAdapter`), inference latency in ms, predicted `WasteCategory` badge, confidence bar, target carousel angle (`0°`, `90°`, `180°`, `270°`), reasoning notes, and runtime model switching (`Switch model` for `SUPER_ADMIN` / `AI_REVIEWER`).
- **Simulated Drop Dispatch & Classification History**: Support `Inspection` vs `Drop mode` workflow and `Log drop` dispatch into `BIN-01` (with `Simulated Drop Target` selector fed by `GET /api/v1/economics/leaderboard` and actionable disabled states/banners when `BIN-01` is in `FULL_SHUTDOWN`, `MANUALLY_OFF`, or `SERVICE_UNLOCKED`), plus a live-updating `Recent Classification History` table.
- **Minimal Backend Enhancements**:
  - Persist classification test runs in a lightweight `vision_runs` table, return `run_id`, `latency_ms`, and `chute_angle_deg` on `POST /api/v1/vision/classify`, and expose `GET /api/v1/vision/runs` (accessible to `SUPER_ADMIN`, `FIELD_STAFF`, `AI_REVIEWER`).
  - Extend `POST /api/v1/bins/{bin_code}/simulate-drop` (`SimulateDropRequest`) with optional `user_code`, `bbox`, and `vision_run_id` fields so vision-initiated drops credit the selected user code, store the detected bounding box, and update the corresponding `VisionRun` routing outcome.

## Capabilities

### New Capabilities
- `frontend-live-vision`: Interactive Live Vision Test Bench page (`/vision`) with native browser webcam capture, image upload/dropzone, normalized bounding-box overlay, runtime vision provider inspection/switching, classification & carousel angle readout, `BIN-01` simulated drop dispatch with lockout awareness, live classification history table, and RBAC enforcement.

### Modified Capabilities
- `vision-classification`: Add `latency_ms`, `chute_angle_deg`, and `run_id` to `POST /api/v1/vision/classify` responses, persist classification runs, and expose `GET /api/v1/vision/runs` with RBAC enforcement (`SUPER_ADMIN`, `FIELD_STAFF`, `AI_REVIEWER`).
- `bin-fleet-telemetry`: Allow `POST /api/v1/bins/{bin_code}/simulate-drop` to accept optional `user_code`, `bbox`, and `vision_run_id` fields while preserving existing `app_user_id` compatibility and `BIN-01` safety lockouts.

## Impact

- **Backend**:
  - `backend/models/` (`VisionRun` model + `models/__init__.py` export)
  - `backend/schemas/vision.py`, `backend/schemas/bins.py`
  - `backend/services/vision_service.py`, `backend/services/bin_service.py`
  - `backend/routers/vision.py`, `backend/routers/bins.py`
  - `backend/tests/test_vision.py`, `backend/tests/test_bins_and_hardware.py`
- **Frontend**:
  - `frontend/src/App.tsx` (replace `/vision` `ModuleScaffoldPage` with `VisionPage`)
  - `frontend/src/pages/VisionPage.tsx` (new page) and optional `frontend/src/components/vision/` subcomponents
  - `frontend/src/types/api.ts` and `frontend/src/api/client.ts` (vision classify, provider get/switch, vision runs, simulate-drop, and leaderboard target lookup)
- **Hardware / B2C Compatibility**: Preserves the `BaseVisionProvider` ABC adapter boundary and uses the exact `WasteCategory` angle/color/rate-card contracts shared with physical bin firmware and future B2C disposal sessions; zero new npm or Python dependencies required.
