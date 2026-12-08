# frontend-live-vision Specification

## Purpose

Defines the interactive Live Vision Test Bench (`/vision`) for webcam and uploaded image waste classification, normalized bounding-box inspection, vision adapter switching, simulated `BIN-01` drop dispatch, and live classification history.

## Requirements

### Requirement: Live Vision Test Bench RBAC and route replacement
The `/vision` route SHALL replace the placeholder scaffold with the Live Vision Test Bench accessible only to `SUPER_ADMIN`, `FIELD_STAFF`, and `AI_REVIEWER`, blocking `FINANCE_MANAGER` with an actionable access-denied notice.

#### Scenario: Authorized roles access the Live Vision Test Bench
- **WHEN** an authenticated `SUPER_ADMIN`, `FIELD_STAFF`, or `AI_REVIEWER` navigates to `/vision`
- **THEN** the route renders the Live Vision Test Bench workspace inside `AppShell` without placeholder notices

#### Scenario: Unauthorized role navigating to Live Vision is blocked
- **WHEN** a `FINANCE_MANAGER` navigates directly to `/vision`
- **THEN** `ProtectedRoute` blocks access and displays `Access denied. Requires SUPER_ADMIN, FIELD_STAFF, or AI_REVIEWER role`

### Requirement: Browser webcam feed and image upload fallback input
The left viewport panel SHALL support native browser webcam streaming (`Start camera`, `Stop camera`, `Capture frame`) via `navigator.mediaDevices.getUserMedia` and HTML5 `<canvas>`, clean permission-denied or no-camera fallback states, and JPEG/PNG/WebP drag-and-drop or file upload (`Upload image`).

#### Scenario: Operator starts webcam and captures a frame for classification
- **WHEN** an operator clicks `Start camera` with webcam access granted and clicks `Capture frame`
- **THEN** the viewport captures a frame from the live `<video>` stream via `<canvas>` and submits it to `POST /api/v1/vision/classify`

#### Scenario: Webcam permission denied shows actionable error and upload fallback
- **WHEN** `navigator.mediaDevices.getUserMedia` fails with permission denied (`NotAllowedError`)
- **THEN** the viewport displays `Camera blocked. Allow webcam permission in browser settings` and keeps `Upload image` and drag-and-drop active

#### Scenario: Operator uploads an image without a webcam
- **WHEN** an operator drops or selects a JPEG, PNG, or WebP file via `Upload image`
- **THEN** the viewport renders the image preview inside the 16:9 industrial frame and submits the file to `POST /api/v1/vision/classify`

### Requirement: Normalized bounding box overlay and EcoSort Ops visual compliance
The Live Vision Test Bench SHALL match the 66%/34% panel hierarchy and dark/light theme tokens of EcoSort Ops while strictly following `docs/ui-rules.md`, rendering normalized `0..1000` bounding boxes over the viewport using semantic waste category colors without drop shadows or glassmorphism.

#### Scenario: Classification renders semantic bounding box and label over viewport
- **WHEN** `POST /api/v1/vision/classify` returns `category` (`METAL`), `object_name`, `confidence`, `estimated_value_inr`, and `bounding_box` `[ymin, xmin, ymax, xmax]`
- **THEN** the viewport overlays a 2px Amber Gold (`#F59E0B`) bounding box at the normalized percentage coordinates with a flat opaque `1px`-bordered label (`zero` `backdrop-blur` and `zero` drop shadows)

#### Scenario: All controls comply with button and UI rules
- **WHEN** the Live Vision page renders interactive buttons and loading states
- **THEN** every button uses a 1–2 word Verb+Object label implementing all 6 interactive states, structural `Skeleton` loaders cover async states, and zero banned fonts, `lucide-react` icons, or emojis appear

### Requirement: Vision provider switching and classification result inspector
The right inspector panel SHALL display the active vision adapter (`MockVisionAdapter`, `GeminiVisionAdapter`, `YoloVisionAdapter`), inference latency in ms, predicted `WasteCategory` badge, confidence percentage bar, target carousel angle (`0°`, `90°`, `180°`, `270°`), and reasoning notes, allowing `SUPER_ADMIN` and `AI_REVIEWER` to switch models via `Switch model`.

#### Scenario: AI Reviewer or Super Admin switches runtime vision model
- **WHEN** `AI_REVIEWER` or `SUPER_ADMIN` selects a provider (`mock`, `gemini`, or `yolo`) and clicks `Switch model`
- **THEN** the UI calls `PUT /api/v1/vision/provider`, updates the active adapter indicator and readiness badge, and surfaces any `503`/`501` provider error with its exact backend detail upon classification

#### Scenario: Field Staff sees read-only provider status
- **WHEN** `FIELD_STAFF` opens `/vision`
- **THEN** the Vision Provider card displays the active adapter and latency while disabling `Switch model` with a notice that `SUPER_ADMIN` or `AI_REVIEWER` role is required

### Requirement: Simulated drop dispatch to BIN-01 with lockout guards and live history
The Live Vision Test Bench SHALL support `Inspection` and `Drop mode` toggles, a `Simulated Drop Target` user selector, `Log drop` dispatch to `BIN-01`, actionable lockout banners synchronized with `TelemetryContext`, and a live `Recent Classification History` table.

#### Scenario: Operator logs classified item drop into active BIN-01
- **WHEN** `SUPER_ADMIN` or `FIELD_STAFF` classifies an item and clicks `Log drop` while `BIN-01` is `ACTIVE`
- **THEN** the frontend calls `POST /api/v1/bins/BIN-01/simulate-drop` with the detected `category`, `object_name`, `confidence`, `bounding_box`, and selected `user_code`, updates `Recent Classification History` with the `DROPPED · BIN-01` outcome, and refreshes `TelemetryContext` live

#### Scenario: BIN-01 lockout or off state disables Log drop with exact banner
- **WHEN** `BIN-01` is in `FULL_SHUTDOWN` (`METAL` at `100%`) or `MANUALLY_OFF` (including via live `TelemetryContext` WebSocket updates)
- **THEN** the inspector displays `BIN-01 locked: METAL reached 100%. Swap bag to restore power` (or the `MANUALLY_OFF` status notice) and disables `Log drop`

#### Scenario: Recent Classification History updates live without page reload
- **WHEN** a frame is classified in `Inspection` mode or committed via `Log drop`
- **THEN** the `Recent Classification History` table prepends or updates the run row showing 24-hour timestamp, `WasteCategory` badge, confidence `%`, adapter/mode, and bin routing outcome without a full page reload
