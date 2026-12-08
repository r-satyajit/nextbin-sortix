# Smart Waste Segregation Bin — Operations Platform

Backend API and hardware/AI adapter platform for the Smart Waste Segregation Bin Company Operations Platform, designed to serve the internal Operations Dashboard today and support a future B2C Customer App and physical bin hardware (Arduino/ESP32) without schema or router rewrites.

## Architecture

- **Framework**: Python 3.11+, FastAPI (`/api/v1`), SQLAlchemy 2.0, Pydantic v2
- **Database**: SQLite (`sqlite:///./smartbin.db`) for local development; PostgreSQL-ready via `DATABASE_URL`
- **Auth & RBAC**: `bcrypt` + `PyJWT` HS256 bearer tokens (`SUPER_ADMIN`, `FIELD_STAFF`, `AI_REVIEWER`, `FINANCE_MANAGER`)
- **Layering**: Strict `Routers -> Services -> Adapters` split (`backend/routers/`, `backend/services/`, `backend/adapters/`)
- **Real-time Hub**: JWT-authenticated WebSocket at `WS /api/v1/ws/telemetry`

## Quick Start

```bash
python -m pip install -r backend/requirements.txt
uvicorn backend.main:app --reload --port 8000
```

On startup, `backend/main.py` creates all 11 relational tables and runs `backend/seed.py` idempotently.

## Environment Configuration (`backend/.env`)

Copy `backend/.env.example` to `backend/.env` and adjust as needed:

| Variable | Default | Options / Notes |
| --- | --- | --- |
| `DATABASE_URL` | `sqlite:///./smartbin.db` | Set to PostgreSQL DSN for production |
| `HARDWARE_ADAPTER` | `simulator` | `simulator` \| `serial` \| `mqtt` |
| `VISION_PROVIDER` | `mock` | `mock` \| `gemini` \| `yolo` |
| `GEMINI_API_KEY` | *(empty)* | Required only when `VISION_PROVIDER=gemini` |
| `GEMINI_MODEL` | `gemini-2.5-flash` | Gemini model ID for structured classification |
| `SEED_BIN_DEVICE_KEY` | `sb_dev_bin01_local_key_2026` | Seeded `X-Device-Key` for `BIN-01` |

## Seeded Demo Credentials

All seeded employee accounts share password `Admin@123`:

| Employee Code | Email | Role |
| --- | --- | --- |
| `EMP-0001` | `admin@smartbin.io` | `SUPER_ADMIN` |
| `EMP-0002` | `field@smartbin.io` | `FIELD_STAFF` |
| `EMP-0003` | `reviewer@smartbin.io` | `AI_REVIEWER` |
| `EMP-0004` | `finance@smartbin.io` | `FINANCE_MANAGER` |

## API & WebSocket Overview

- **Health**: `GET /api/v1/health`
- **Auth & Profile**: `POST /api/v1/auth/login`, `POST /api/v1/auth/logout`, `GET /api/v1/profile`
- **Employees (SUPER_ADMIN)**: `GET/POST /api/v1/employees`, `PATCH /api/v1/employees/{employee_code}`
- **Dashboard**: `GET /api/v1/dashboard/summary`
- **Bin Fleet & Control**: `GET /api/v1/bins`, `GET /api/v1/bins/{bin_code}`, `POST /api/v1/bins/{bin_code}/power`, `/unlock`, `/reset-bags`, `/lock`, `/simulate-drop`
- **Hardware (`X-Device-Key`)**: `POST /api/v1/hardware/bins/{bin_code}/heartbeat`, `/telemetry`, `/drop-confirm`, `GET /api/v1/hardware/bins/{bin_code}/commands`
- **Vision**: `POST /api/v1/vision/classify`, `GET/PUT /api/v1/vision/provider`
- **Economics**: `GET /api/v1/economics/overview`, `PUT /api/v1/economics/rates`, `PUT /api/v1/economics/tiers`, `GET /api/v1/economics/leaderboard`
- **Disputes**: `GET /api/v1/disputes`, `POST /api/v1/disputes/{dispute_id}/resolve`
- **WebSocket**: `WS /api/v1/ws/telemetry?token=<jwt>`

## Running Tests

```bash
python -m pytest backend/tests -v
```
