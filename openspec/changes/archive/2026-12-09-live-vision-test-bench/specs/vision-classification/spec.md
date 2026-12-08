# Spec Delta

## MODIFIED Requirements

### Requirement: Structured waste classification with normalized bounding boxes
The system SHALL classify uploaded waste images via `POST /api/v1/vision/classify` using the active vision provider, persist a classification run record, and return structured JSON containing `run_id`, `object_name`, `category` (`WasteCategory`), `chute_angle_deg`, `confidence`, `estimated_value_inr`, `provider`, `latency_ms`, and normalized `0..1000` `[ymin, xmin, ymax, xmax]` bounding boxes.

#### Scenario: Mock vision provider classifies uploaded image without API key
- **WHEN** an authenticated employee uploads an image to `POST /api/v1/vision/classify` while the active provider is `mock`
- **THEN** the system returns HTTP `200` with deterministic valid `WasteCategory`, matching `chute_angle_deg` (`0`, `90`, `180`, `270`), `object_name`, `confidence` in `[0.0, 1.0]`, `estimated_value_inr` derived from current rate cards, non-negative `latency_ms`, persisted `run_id`, and bounding box coordinates `[ymin, xmin, ymax, xmax]` clamped within `0..1000`

#### Scenario: Gemini vision provider requires configured API key
- **WHEN** the active provider is set to `gemini` with an empty `GEMINI_API_KEY` and an employee calls `POST /api/v1/vision/classify`
- **THEN** the system returns HTTP `503` with actionable detail `GEMINI_API_KEY is not configured for gemini vision provider`

#### Scenario: YOLO vision provider stub reports unavailable runtime explicitly
- **WHEN** the active provider is set to `yolo` and an employee calls `POST /api/v1/vision/classify`
- **THEN** the system returns HTTP `501` with detail `YoloVisionProvider inference requires local ONNX/Ultralytics weights (not installed)`

## ADDED Requirements

### Requirement: Classification run history retrieval and RBAC
The system SHALL persist each successful classification from `POST /api/v1/vision/classify` and expose recent runs newest-first via `GET /api/v1/vision/runs` for `SUPER_ADMIN`, `FIELD_STAFF`, and `AI_REVIEWER`, returning `403` for `FINANCE_MANAGER`.

#### Scenario: Vision bench authorized roles list recent classification runs
- **WHEN** `SUPER_ADMIN`, `FIELD_STAFF`, or `AI_REVIEWER` calls `GET /api/v1/vision/runs?limit=20`
- **THEN** the system returns HTTP `200` with newest-first classification runs containing `id`, `actor_code`, `object_name`, `category`, `chute_angle_deg`, `confidence`, `bounding_box`, `estimated_value_inr`, `provider`, `latency_ms`, `routing_outcome`, `bin_code`, `disposal_log_id`, and `created_at`

#### Scenario: Finance Manager is denied access to vision run history
- **WHEN** `FINANCE_MANAGER` calls `GET /api/v1/vision/runs`
- **THEN** the system returns HTTP `403` with detail `Access denied. Requires SUPER_ADMIN, FIELD_STAFF, or AI_REVIEWER role`
