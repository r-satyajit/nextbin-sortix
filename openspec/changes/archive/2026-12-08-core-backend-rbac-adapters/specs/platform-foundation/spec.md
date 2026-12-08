# Spec Delta: Platform Foundation

## Purpose

Defines environment configuration, relational database persistence, health status reporting, and idempotent startup seeding for the Smart Waste Segregation Bin platform.

## ADDED Requirements

### Requirement: Environment configuration and database portability
The system SHALL read runtime settings from environment variables with safe local defaults, supporting SQLite (`sqlite:///./smartbin.db`) for local development and PostgreSQL via `DATABASE_URL` for production without schema rewrites.

#### Scenario: Default local configuration loads safely
- **WHEN** the backend boots with default environment settings (`HARDWARE_ADAPTER=simulator`, `VISION_PROVIDER=mock`, empty `GEMINI_API_KEY`, `GEMINI_MODEL=gemini-2.5-flash`)
- **THEN** the service starts cleanly without external network or hardware dependencies and connects to the configured database

#### Scenario: Database URL targets PostgreSQL
- **WHEN** `DATABASE_URL` is configured with a PostgreSQL connection string
- **THEN** the persistence layer initializes all 11 relational tables (`employees`, `bins`, `hardware_commands`, `app_users`, `disposal_sessions`, `disposal_logs`, `wallet_transactions`, `disputes`, `rate_cards`, `tier_rules`, `audit_logs`) against that database

### Requirement: Health check endpoint
The system SHALL expose a public health check endpoint under `/api/v1/health` that reports service readiness and active hardware and vision adapter identifiers.

#### Scenario: Health check returns operational status
- **WHEN** a client sends `GET /api/v1/health`
- **THEN** the system returns HTTP `200` with service status `ok`, database connectivity status, active hardware adapter name, and active vision provider name

### Requirement: Idempotent startup data seeding
The system SHALL execute an idempotent startup seed process that populates demo operational fixtures only when missing, ensuring repeated restarts never duplicate records or overwrite user modifications.

#### Scenario: Initial startup seeds complete operational dataset
- **WHEN** the backend starts against an empty database
- **THEN** the seed process creates 4 demo employees (`EMP-0001` through `EMP-0004` with password `Admin@123`), `BIN-01` (`Academic Block — Main Lobby`, `Zone A`, `ACTIVE`, fills Bio 32%, Non-Bio 64%, Metal 82%, Non-Seg 18%, capacity `15.0L`, and a generated `device_api_key`), 4 default rate cards (Bio ₹0.10, Non-Bio ₹0.50, Metal ₹2.00, Non-Seg ₹0.00), 3 tier rules (`GOLD`, `SILVER`, `STANDARD`), 6 app users, 12 disposal logs, 3 pending disputes with SVG bounding-box snapshots, and 8 audit logs

#### Scenario: Repeated startup preserves existing records
- **WHEN** the backend restarts against an already seeded database
- **THEN** record counts remain unchanged and previously updated bin fills, rates, or dispute decisions are preserved
