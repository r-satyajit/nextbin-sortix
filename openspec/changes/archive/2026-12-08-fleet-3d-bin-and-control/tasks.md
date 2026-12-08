# Tasks

## 1. Backend Fleet Simulator, Drops & Service History Endpoints

- [x] 1.1 Add `SimulateFillsRequest` (`0.0–100.0` bounds) and `BinDropOut` schemas in `backend/schemas/bins.py`, and implement `simulate_fills` (reusing `_apply_fills_and_check_shutdown` + `BIN_SIMULATED_FILLS` audit log), `list_bin_drops`, and `list_bin_history` in `backend/services/bin_service.py`; verify zero business logic in routers.
- [x] 1.2 Expose `POST /api/v1/bins/{bin_code}/simulate-fills` (`SUPER_ADMIN` only), `GET /api/v1/bins/{bin_code}/drops` (authenticated), and `GET /api/v1/bins/{bin_code}/history` (`SUPER_ADMIN` or `FIELD_STAFF`) in `backend/routers/bins.py`, add pytest cases in `backend/tests/test_bins_and_hardware.py` for 100% auto-shutdown simulation, RBAC 403 rejections, range validation 422, drop category filtering, and history retrieval; verify `python -m pytest backend/tests -v` passes.

## 2. Frontend 3D Dependencies & Typed API Client

- [x] 2.1 Stage `frontend/package.json` and `frontend/package-lock.json` into `$env:TEMP\nextbin-fe-deps`, install `three@^0.169 @types/three@^0.169 @react-three/fiber@^8.17 @react-three/drei@^9.114` there, copy updated manifests back to `frontend/`, sync into `frontend/node_modules` with single-threaded `robocopy /E /COPY:D /DCOPY:D /XC /XN /XO /R:1 /W:1 /NP /NDL /NJH`, remove `$env:TEMP\nextbin-fe-deps`, and verify `npx tsc --noEmit` succeeds.
- [x] 2.2 Add `BinDropOut`, `SimulateFillsPayload`, and `BinPowerAction` types to `frontend/src/types/api.ts` and implement `simulateFills`, `getBinDrops`, `getBinHistory`, `powerBin`, `unlockBin`, `resetBags`, and `lockBin` in `frontend/src/api/client.ts`; verify `npx tsc --noEmit` passes.

## 3. Procedural 3D Circular Bin Component

- [x] 3.1 Create `frontend/src/components/three/WebGLErrorBoundary.tsx` providing a flat 1px-bordered 2D compartment fill fallback if WebGL initialization fails; verify `npx tsc --noEmit` passes.
- [x] 3.2 Implement procedural `frontend/src/components/three/CircularBin3D.tsx` using `@react-three/fiber`, `@react-three/drei`, and `three`: translucent outer shell, perpendicular internal dividers, 4 bottom-anchored `lerp`-interpolated quarter-cylinder wedges (`thetaLength = Math.PI / 2 - 0.04`) with semantic colors (`#10B981`, `#3B82F6`, `#F59E0B`, `#EF4444`), 50%/80%/100% rings, top-rim drop-zone marker, smooth 90° carousel rotation, `OrbitControls` with camera presets (`Isometric`, `Top view`, `Reset view`), flat opaque hover HUD (Category, Fill %, Liters `X.X / 15.0 L`, last drop time), click-to-select compartment, and visual state cues (`80–99%` amber rim, `FULL_SHUTDOWN` solid red base lock ring, `SERVICE_UNLOCKED` elevated outer shell, `MANUALLY_OFF` desaturated slate wedges); verify `npx tsc --noEmit && npm run build` passes.

## 4. Fleet Page & Remote Control Page

- [x] 4.1 Build `frontend/src/pages/FleetPage.tsx` (`/fleet`) matching `docs/stitch/fleet_3d_bin/code.html`: dominant `CircularBin3D` viewport for `BIN-01` synchronized live with `TelemetryContext` WebSocket events, docked right panel with 4 clickable compartment fill bars, selected compartment recent drops from `GET /api/v1/bins/BIN-01/drops`, and `SUPER_ADMIN`-only `Hardware Simulator (BIN-01)` strip with 4 fill sliders (`0–100%`) and `Apply fill` button; verify `npx tsc --noEmit && npm run build` passes.
- [x] 4.2 Build `frontend/src/pages/ControlPage.tsx` (`/control`, `SUPER_ADMIN` and `FIELD_STAFF`) matching `docs/stitch/remote_bin_control/code.html`: synchronized compact `CircularBin3D` preview, exact lockout banner (`BIN-01 locked: {Category} reached 100%. Swap bag to restore power`), `SUPER_ADMIN`-only `Master Power` card (`Power off` / `Power on` + `Cancel` confirmation modal), `Bag Service & Chassis Lock` workflow (`Unlock bin` -> 4 compartment checkboxes + `Reset bags` modal pairing `Cancel` + `Reset bags` -> `Lock bin`), and timestamped `Service History` table from `GET /api/v1/bins/BIN-01/history`; verify `npx tsc --noEmit && npm run build` passes.

## 5. Route Integration & Full Verification

- [x] 5.1 Wire `FleetPage` (`/fleet`) and `ControlPage` (`/control`) in `frontend/src/App.tsx` (preserving `ProtectedRoute` RBAC rules), run `python -m pytest backend/tests -v`, run `npx tsc --noEmit && npm run build`, and run a grep audit across `frontend/src` and `frontend/index.html` confirming zero banned fonts (`Inter`, `Geist`, `Space Grotesk`), `lucide-react`, drop shadows (`shadow-`), `backdrop-blur`, purple gradients, `border-l-`, or emojis.
