# Proposal

## Why

The frontend shell currently mounts placeholder scaffolds on `/fleet` and `/control`, leaving operators without a live 3D compartment visualization, hardware fill simulator, or remote power/bag-swap control console. Implementing the procedural 3D circular bin and replacing both scaffolds with production pages connected to `TelemetryContext` and the bin safety state machine enables real-time fleet inspection, 100% overflow simulation, and remote maintenance workflows.

## What Changes

- Install `three@^0.169`, `@types/three@^0.169`, `@react-three/fiber@^8.17`, and `@react-three/drei@^9.114` using the staged `$env:TEMP\nextbin-fe-deps` + single-threaded `robocopy` workflow to avoid Google Drive (`G:`) `npm` tar extraction errors.
- Build a procedural 3D circular bin component (`frontend/src/components/three/CircularBin3D.tsx`) wrapped in a React `ErrorBoundary` with a translucent outer shell, perpendicular internal dividers, 4 bottom-anchored interpolated quarter-cylinder fill wedges (`BIODEGRADABLE` `#10B981`, `NON_BIODEGRADABLE` `#3B82F6`, `METAL` `#F59E0B`, `NON_SEGREGATABLE` `#EF4444`), 50%/80%/100% reference rings, top-rim drop-zone marker, smooth 90-degree carousel rotation, `OrbitControls` with camera presets (`Isometric`, `Top view`, `Reset view`), flat 1px-bordered hover HUD card, click-to-select compartment interaction, and visual state cues (`80–99%` amber rim, `100% FULL_SHUTDOWN` solid red base lock ring, `SERVICE_UNLOCKED` elevated outer shell, `MANUALLY_OFF` desaturated slate wedges).
- Replace `/fleet` (`FleetPage.tsx`) with the dominant 3D viewport for `BIN-01` synchronized live via `TelemetryContext`, docked right telemetry panel (4 compartment fill bars, selected compartment recent drops, and `SUPER_ADMIN`-only Hardware Simulator strip with 4 fill sliders `0–100%` and `Apply fill`).
- Replace `/control` (`ControlPage.tsx`, accessible to `SUPER_ADMIN` and `FIELD_STAFF`) with a synchronized 3D preview and lockout banner (`BIN-01 locked: {Category} reached 100%. Swap bag to restore power`), `SUPER_ADMIN`-only `Master Power` card (`Power off`/`Power on` + `Cancel` confirmation modal), `Bag Service & Chassis Lock` workflow (`Unlock bin`, 4 compartment checkboxes, `Reset bags` modal pairing `Cancel` + `Reset bags`, and `Lock bin`), and a timestamped `Service History` table.
- Add minimal supporting backend endpoints (`POST /api/v1/bins/{bin_code}/simulate-fills`, `GET /api/v1/bins/{bin_code}/drops`, `GET /api/v1/bins/{bin_code}/history`) with matching service functions and `pytest` coverage while keeping hardware ABC adapters and `backend/routers/hardware.py` untouched.

## Capabilities

### New Capabilities
- `frontend-fleet-3d-control`: Defines the procedural Three.js `CircularBin3D` visualization, the `/fleet` 3D telemetry inspection & `SUPER_ADMIN` hardware fill simulator page, and the `/control` remote power, chassis unlock, bag reset, lock restoration, and service history console.

### Modified Capabilities
- `bin-fleet-telemetry`: Adds `SUPER_ADMIN`-only `POST /api/v1/bins/{bin_code}/simulate-fills` (4-compartment slider ingestion triggering 100% `FULL_SHUTDOWN`), `GET /api/v1/bins/{bin_code}/drops` (recent compartment drops), and `GET /api/v1/bins/{bin_code}/history` (bin-scoped service/state audit trail).

## Impact

- **Frontend Files:** `frontend/package.json`, `frontend/package-lock.json`, `frontend/src/types/api.ts`, `frontend/src/api/client.ts`, `frontend/src/components/three/CircularBin3D.tsx`, `frontend/src/components/three/WebGLErrorBoundary.tsx`, `frontend/src/pages/FleetPage.tsx`, `frontend/src/pages/ControlPage.tsx`, and `frontend/src/App.tsx`.
- **Backend Files:** `backend/schemas/bins.py`, `backend/services/bin_service.py`, `backend/routers/bins.py`, and `backend/tests/test_bins_and_hardware.py`.
- **Future B2C App & Hardware Adapter Impact:** `X-Device-Key` hardware endpoints (`backend/routers/hardware.py`) and `HardwareAdapter` ABCs remain untouched; `simulate-fills` reuses `bin_service._apply_fills_and_check_shutdown` so simulator testing exercises the exact same 100% safety lockout and WebSocket broadcast path as physical hardware.
