# frontend-fleet-3d-control Specification

## Purpose

Defines the interactive procedural 3D 4-quarter circular waste bin visualization, the Fleet Status & 3D Inspection page (`/fleet`), and the Remote Bin Control & Service History console (`/control`) with strict RBAC and UI-rules compliance.

## Requirements

### Requirement: Procedural 3D 4-quarter circular bin visualization
The system SHALL render a procedural Three.js 4-quarter cylindrical bin model wrapped in a WebGL `ErrorBoundary`, displaying a translucent outer shell, perpendicular divider walls, 4 interpolated fill wedges (`BIODEGRADABLE` `#10B981`, `NON_BIODEGRADABLE` `#3B82F6`, `METAL` `#F59E0B`, `NON_SEGREGATABLE` `#EF4444`), 50%/80%/100% rings, and a top-rim drop-zone marker.

#### Scenario: 3D bin interpolates fill wedges and rotates carousel cleanly
- **WHEN** compartment fill percentages update or an active quadrant is selected
- **THEN** each bottom-anchored quarter wedge smoothly interpolates its vertical fill height between `0%` and `100%`, and the rotary assembly rotates smoothly to align the active quadrant under the stationary drop-zone marker

#### Scenario: WebGL failure renders accessible fallback view
- **WHEN** WebGL context initialization throws or fails inside the 3D viewport
- **THEN** the `ErrorBoundary` catches the failure and renders a flat, 1px-bordered 2D compartment fill summary fallback without crashing the page

### Requirement: 3D viewport camera presets, hover HUD, and state cues
The 3D viewport SHALL support 360-degree orbit/zoom controls, camera preset buttons (`Isometric`, `Top view`, `Reset view`), a flat 1px-bordered hover HUD card (no glassmorphism or drop shadows), click-to-select compartment synchronization, and visual bin-state cues.

#### Scenario: Hovering and clicking a quadrant inspects and selects that compartment
- **WHEN** an operator hovers over a compartment wedge and clicks it
- **THEN** a flat high-opacity HUD displays Category, Fill `%`, Liters (`X.X / 15.0 L`), and last drop time, and clicking selects that compartment in the docked side panel

#### Scenario: Bin state cues reflect operational and lockout states
- **WHEN** a bin has a compartment at `80–99%`, enters `FULL_SHUTDOWN` (`>= 100%`), enters `SERVICE_UNLOCKED`, or enters `MANUALLY_OFF`
- **THEN** the 3D model displays an amber rim accent for `80–99%`, a solid red base lock ring for `FULL_SHUTDOWN`, an elevated translucent outer shell for `SERVICE_UNLOCKED`, and desaturated slate wedges for `MANUALLY_OFF`

### Requirement: Fleet Status and Hardware Simulator page
The `/fleet` route SHALL present the dominant 3D viewport for `BIN-01` synchronized live with `TelemetryContext` WebSocket events, paired with a docked right panel displaying 4 compartment fill bars, selected compartment recent drops, and a `SUPER_ADMIN`-only Hardware Simulator (`Apply fill`).

#### Scenario: Live WebSocket telemetry updates Fleet view in real time
- **WHEN** `TelemetryContext` receives `bin.telemetry_updated`, `bin.state_changed`, or `disposal.logged` for `BIN-01`
- **THEN** the 3D bin fill wedges, compartment fill bars, readiness indicators, and recent drops list update immediately without a page reload

#### Scenario: Super Admin applies simulated fills to test 100% auto-shutdown
- **WHEN** a `SUPER_ADMIN` adjusts the 4 fill sliders (e.g. setting `METAL` to `100%`) in the Hardware Simulator (`BIN-01`) strip and clicks `Apply fill`
- **THEN** the frontend posts to `POST /api/v1/bins/BIN-01/simulate-fills` and the bin transitions to `FULL_SHUTDOWN` with red lockout indicators across the 3D bin and alerts bell

#### Scenario: Non-admin roles do not see the Hardware Simulator controls
- **WHEN** `FIELD_STAFF`, `AI_REVIEWER`, or `FINANCE_MANAGER` opens `/fleet`
- **THEN** they can inspect the live 3D bin, fill bars, and compartment drops, while the Hardware Simulator slider strip is hidden

### Requirement: Remote Bin Control console and RBAC enforcement
The `/control` route SHALL be accessible only to `SUPER_ADMIN` and `FIELD_STAFF`, displaying a synchronized 3D preview, the exact 100% lockout error banner when locked, a `SUPER_ADMIN`-only `Master Power` card (`Power off` / `Power on`), a `Bag Service & Chassis Lock` workflow (`Unlock bin`, `Reset bags`, `Lock bin`), and a `Service History` table.

#### Scenario: Unauthorized role navigating to Remote Control is blocked
- **WHEN** `AI_REVIEWER` or `FINANCE_MANAGER` navigates directly to `/control`
- **THEN** `ProtectedRoute` blocks access and displays `Access denied. Requires SUPER_ADMIN or FIELD_STAFF role`

#### Scenario: Master Power controls lock during FULL_SHUTDOWN with exact banner
- **WHEN** `BIN-01` is in `FULL_SHUTDOWN` because `METAL` reached `100%`
- **THEN** `/control` displays the banner `BIN-01 locked: METAL reached 100%. Swap bag to restore power` and disables `Power on` / `Power off` until the full compartment is reset and locked

#### Scenario: Super Admin confirms Power off via two-step modal
- **WHEN** `SUPER_ADMIN` clicks `Power off` on an `ACTIVE` bin and confirms in the modal (`Cancel` + `Power off`)
- **THEN** the system calls `POST /api/v1/bins/BIN-01/power` with `{"action": "off"}`, transitions the bin to `MANUALLY_OFF`, and appends the event to `Service History`

#### Scenario: Field Staff completes Unlock, Reset bags, and Lock workflow
- **WHEN** `FIELD_STAFF` clicks `Unlock bin`, selects compartment checkboxes (including any `100%` compartment), confirms `Reset bags` in the modal (`Cancel` + `Reset bags`), and clicks `Lock bin`
- **THEN** selected compartments reset to `0%`, the bin transitions `FULL_SHUTDOWN` -> `SERVICE_UNLOCKED` -> `ACTIVE`, and `Service History` records each timestamped action
