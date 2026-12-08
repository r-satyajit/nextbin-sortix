# Design

## Context

See [proposal.md](./proposal.md) for scope and motivation. The `frontend/` app shell (`AppShell`, `ThemeContext`, `AuthContext`, `TelemetryContext`, 6-state `Button`, `Modal`, `Badge`, `Skeleton`) and `backend/services/bin_service.py` are complete. Visual structure and spacing follow `docs/stitch/fleet_3d_bin/code.html` and `docs/stitch/remote_bin_control/code.html`, with `docs/ui-rules.md` overriding static canvas placeholders, Material Symbols, left accent stripes, and non-compliant labels.

## Goals / Non-Goals

**Goals:**
- Install `three@^0.169`, `@types/three@^0.169`, `@react-three/fiber@^8.17`, and `@react-three/drei@^9.114` safely into `frontend/` using the staged `$env:TEMP\nextbin-fe-deps` + `robocopy` workflow.
- Build procedural Three.js `CircularBin3D.tsx` inside a React `ErrorBoundary` with interpolated quarter wedges, carousel rotation, camera presets (`Isometric`, `Top view`, `Reset view`), flat hover HUD, click-to-select, and state cues.
- Implement `/fleet` (`FleetPage.tsx`) and `/control` (`ControlPage.tsx`) wired to `TelemetryContext` WebSocket events and bin control/simulator REST endpoints.
- Add thin backend router + service endpoints (`POST /api/v1/bins/{bin_code}/simulate-fills`, `GET /api/v1/bins/{bin_code}/drops`, `GET /api/v1/bins/{bin_code}/history`) with `pytest` coverage.

**Non-Goals:**
- Modifying `HardwareAdapter` ABCs or `backend/routers/hardware.py`.
- Implementing `/vision`, `/disputes`, `/economics`, or `/employees`.

## Decisions

### 1. Staged Google Drive (`G:`) Dependency Installation
- Running `npm install` directly on `G:\My Drive\...` triggers Google DriveFS `TAR_ENTRY_ERROR` / `EBADF` write loops. Package installation will stage `package.json` and `package-lock.json` in `$env:TEMP\nextbin-fe-deps`, run `npm install` there, copy updated manifests back to `frontend/`, sync `node_modules` with single-threaded `robocopy /E /COPY:D /DCOPY:D /XC /XN /XO /R:1 /W:1 /NP /NDL /NJH`, and delete `$env:TEMP\nextbin-fe-deps`.

### 2. Procedural 3D Circular Bin (`CircularBin3D.tsx`)
- **Geometry:** Zero external `.glb` assets. Build a translucent outer shell cylinder (`MeshStandardMaterial`, `transparent`, `opacity: 0.16`, `depthWrite: false`), base floor plate, two perpendicular internal divider walls (`BoxGeometry`), subtle horizontal reference rings at 50%, 80% (`#F59E0B`), and 100%, and a stationary top-rim drop-zone marker at the front (`0°` chute alignment).
- **Bottom-Anchored Quarter Wedges:** Each of the 4 compartments (`BIODEGRADABLE` `0°` `#10B981`, `NON_BIODEGRADABLE` `90°` `#3B82F6`, `METAL` `180°` `#F59E0B`, `NON_SEGREGATABLE` `270°` `#EF4444`) uses `CylinderGeometry(r, r, 1, 28, 1, false, thetaStart, Math.PI / 2 - 0.04)` translated up by `+0.5` so scaling `y` (`Math.max(0.02, (fillPct / 100) * binHeight)`) grows upward from the base floor plate. Inside `useFrame`, `THREE.MathUtils.lerp` smoothly interpolates wedge heights and carousel Y-rotation toward `activeQuadrant`.
- **Visual State Cues:**
  - `80–99%`: Amber `#F59E0B` rim arc highlight on that compartment.
  - `100% FULL_SHUTDOWN`: Solid `#EF4444` base lock ring (`TorusGeometry`) + overflow rim arc.
  - `SERVICE_UNLOCKED`: Outer translucent shell elevates upward (`y` lerped to `+0.55`) to indicate unlocked chassis.
  - `MANUALLY_OFF`: Wedges shift to desaturated slate `#475569`.
- **Camera, HUD & Fallback:** `OrbitControls` enables 360° rotation + zoom, paired with `Isometric`, `Top view`, and `Reset view` buttons updating camera coordinates cleanly. Hovering any wedge renders a flat opaque HUD (`bg-surface-panel border border-border-hairline rounded`, zero `backdrop-blur` or `shadow-`) showing Category, Fill `%`, Liters (`X.X / 15.0 L`), and last drop time; clicking selects that compartment. `WebGLErrorBoundary` catches WebGL errors and renders a flat 2D compartment bar fallback.

### 3. Fleet (`/fleet`) & Remote Control (`/control`) Architecture
- **Fleet (`/fleet`):** `62fr / 38fr` layout matching `docs/stitch/fleet_3d_bin/code.html`. Left panel hosts `CircularBin3D` with active quadrant angle readout and camera preset buttons. Right rail displays clickable 4-compartment fill bars (syncing `selectedCategory`), `Recent Drops` for the selected compartment (`GET /api/v1/bins/BIN-01/drops`), and a `SUPER_ADMIN`-only `Hardware Simulator (BIN-01)` card with 4 range sliders (`0–100%`) and `Apply fill` (`POST /api/v1/bins/BIN-01/simulate-fills`).
- **Remote Control (`/control`):** Protected by `ProtectedRoute` (`SUPER_ADMIN`, `FIELD_STAFF`). Top `40fr / 60fr` grid hosts compact `CircularBin3D` + exact lockout banner (`BIN-01 locked: {Category} reached 100%. Swap bag to restore power` when `FULL_SHUTDOWN`), paired with `Master Power` (`SUPER_ADMIN` only, `Power off`/`Power on` + `Modal` pairing `Cancel` + `Power off`) and `Bag Service & Chassis Lock` (`SUPER_ADMIN` and `FIELD_STAFF`, `Unlock bin` -> `SERVICE_UNLOCKED` -> 4 compartment checkboxes + `Reset bags` modal pairing `Cancel` + `Reset bags` + `Lock bin`). Bottom panel renders `Service History` (`GET /api/v1/bins/BIN-01/history`).

### 4. Backend Router -> Service Additions
- `POST /api/v1/bins/{bin_code}/simulate-fills` (`SUPER_ADMIN` guard): Delegates to `bin_service.simulate_fills`, reuses `_apply_fills_and_check_shutdown`, logs `BIN_SIMULATED_FILLS`, and broadcasts `bin.state_changed` / `bin.telemetry_updated`.
- `GET /api/v1/bins/{bin_code}/drops` (authenticated): Delegates to `bin_service.list_bin_drops` returning recent `DisposalLog` rows joined with `AppUser.user_code`.
- `GET /api/v1/bins/{bin_code}/history` (`SUPER_ADMIN` or `FIELD_STAFF` guard): Delegates to `bin_service.list_bin_history` returning `AuditLogOut` rows targeting `bin_code`.

## Risks / Trade-offs

- **[Risk] Three.js WebGL context loss or software renderer unavailability** → Mitigation: Wrap `<Canvas>` in `WebGLErrorBoundary` and handle `webglcontextlost` gracefully with a flat 2D compartment summary fallback.
- **[Risk] `robocopy` sync across `G:` takes longer if too many files are copied** → Mitigation: Use `/XC /XN /XO` flags so `robocopy` skips existing packages and copies only newly added Three.js / R3F dependencies.
