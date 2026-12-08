# Spec Delta: Vision Classification & Provider Switching

## Purpose

Defines the typed AI vision adapter boundary, structured waste classification output with normalized bounding boxes, and runtime vision provider switching across Mock, Gemini, and YOLO backends.

## ADDED Requirements

### Requirement: Structured waste classification with normalized bounding boxes
The system SHALL classify uploaded waste images via `POST /api/v1/vision/classify` using the active vision provider and return structured JSON containing `object_name`, `category` (`WasteCategory`), `confidence`, `estimated_value_inr`, `provider`, and normalized `0..1000` `[ymin, xmin, ymax, xmax]` bounding boxes.

#### Scenario: Mock vision provider classifies uploaded image without API key
- **WHEN** an authenticated employee uploads an image to `POST /api/v1/vision/classify` while the active provider is `mock`
- **THEN** the system returns HTTP `200` with deterministic valid `WasteCategory`, `object_name`, `confidence` in `[0.0, 1.0]`, `estimated_value_inr` derived from current rate cards, and bounding box coordinates `[ymin, xmin, ymax, xmax]` clamped within `0..1000`

#### Scenario: Gemini vision provider requires configured API key
- **WHEN** the active provider is set to `gemini` with an empty `GEMINI_API_KEY` and an employee calls `POST /api/v1/vision/classify`
- **THEN** the system returns HTTP `503` with actionable detail `GEMINI_API_KEY is not configured for gemini vision provider`

#### Scenario: YOLO vision provider stub reports unavailable runtime explicitly
- **WHEN** the active provider is set to `yolo` and an employee calls `POST /api/v1/vision/classify`
- **THEN** the system returns HTTP `501` with detail `YoloVisionProvider inference requires local ONNX/Ultralytics weights (not installed)`

### Requirement: Runtime vision provider inspection and switching
The system SHALL allow authenticated employees to inspect the active vision provider and available providers via `GET /api/v1/vision/provider` and allow `SUPER_ADMIN` or `AI_REVIEWER` to switch the runtime provider via `PUT /api/v1/vision/provider`.

#### Scenario: AI Reviewer switches active vision provider
- **WHEN** `AI_REVIEWER` or `SUPER_ADMIN` sends `PUT /api/v1/vision/provider` with `{"provider": "gemini"}`
- **THEN** the system switches the active runtime provider to `gemini`, logs an `audit_logs` entry, and returns HTTP `200` with provider metadata and configuration readiness status

#### Scenario: Unauthorized role attempts to switch vision provider
- **WHEN** `FIELD_STAFF` or `FINANCE_MANAGER` sends `PUT /api/v1/vision/provider`
- **THEN** the system returns HTTP `403` with detail `Access denied. Requires SUPER_ADMIN or AI_REVIEWER role`

#### Scenario: Unsupported vision provider name is rejected
- **WHEN** an authorized employee sends `PUT /api/v1/vision/provider` with an unknown provider identifier
- **THEN** the system returns HTTP `422` with detail listing supported providers (`mock`, `gemini`, `yolo`)
