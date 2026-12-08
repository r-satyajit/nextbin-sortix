# Proposal

## Why

The FastAPI backend for the Smart Waste Segregation Bin Company Operations Platform is complete, but operators have no web interface to authenticate, monitor live bin telemetry, or manage their own accounts. Building the `frontend/` foundation, RBAC-enforced navigation shell, sign-in flow, role-aware Operations Home (`/`), Employee Profile (`/profile`), and legal pages establishes the shared React shell and real-time WebSocket client required before individual operational modules (`/fleet`, `/control`, `/vision`, `/disputes`, `/economics`, `/employees`) are mounted.

## What Changes

- Initialize the `frontend/` workspace using Vite, React 18 (`react@^18.3.1`, `react-dom@^18.3.1`), strict TypeScript, `react-router-dom@^6`, Tailwind CSS v3, `@phosphor-icons/react` (no `lucide-react`), `IBM Plex Sans` + `IBM Plex Mono`, and `frontend/.env` / `frontend/.env.example`.
- Implement the EcoSort Ops design token layer (default dark slate `#0B0F14`/`#121820` + `[data-theme="light"]` toggle) strictly governed by `docs/ui-rules.md` (zero drop shadows, zero glassmorphism, zero purple gradients, zero banned fonts, zero emojis, 1–2 word Verb+Object buttons with all 6 interactive states).
- Build core frontend contexts and primitives:
  - `AuthContext` (JWT persistence, `/api/v1/auth/me` hydration, role helpers, `ProtectedRoute` enforcing the 4-role RBAC matrix).
  - `TelemetryContext` (auto-reconnecting JWT-authenticated WebSocket client on `/api/v1/ws/telemetry` keeping fleet/alert/home state live).
  - Reusable `Button` (all 6 states: default, hover, active, focus-visible, loading, disabled), `Modal` (pairing `Cancel` + 1–2 word action verb), semantic `Badge`, and structural `Skeleton` loaders.
- Build the persistent navigation shell and initial pages:
  - `TopBar` (3-line hamburger trigger, page title, live WebSocket status pill, dark/light theme toggle, Critical Alerts Bell dropdown showing 100% `FULL_SHUTDOWN` and `>=80%` fill warnings with deep links, and Employee Profile Chip linking to `/profile`).
  - `HamburgerDrawer` (`Home` at top, strictly role-filtered module links for `Fleet & 3D Bin`, `Remote Control`, `Live Vision`, `AI Audit`, `Economics`, `Employees`, and footer links for `Profile`, `Terms of Service`, `Privacy Policy`, and `Sign out`).
  - `/login` page with `Sign in` form, compact Local Demo Credentials quick-fill block (`admin@smartbin.io`, `field@smartbin.io`, `reviewer@smartbin.io`, `finance@smartbin.io` / `Admin@123`, matching existing `backend/seed.py` & `test_auth_rbac.py`), and footer links to `/terms` and `/privacy`.
  - `/` Operations Home page with Identity & Shift header, role-filtered 4-card KPI strip from `/api/v1/dashboard/summary`, prioritized Needs Attention Queue with 1–2 word action buttons, `BIN-01` Fill Levels & Quick-Access Module links, and Recent System Activity feed.
  - `/profile` Employee Profile page with Identity header (`EMP-XXXX`, role badge, status), Employment Details, read-only Permissions Snapshot matrix, My Recent Actions (last 10 audit logs), `Update password` form, and `Sign out`.
  - `/terms` and `/privacy` authentic internal company platform legal pages, plus graceful placeholder routes for upcoming module pages so every role-permitted drawer link resolves cleanly without 404s.
- Add minimal supporting backend endpoints under `backend/routers/auth.py` and `backend/routers/profile.py`:
  - `GET /api/v1/auth/me` (alias returning the current authenticated employee profile alongside existing `GET /api/v1/profile`).
  - `POST /api/v1/profile/password` (verifies current password with bcrypt, validates minimum new password length, updates `password_hash`, and records `PASSWORD_UPDATED` in `audit_logs`).
  - `GET /api/v1/profile/actions` (returns the caller's last 10 `audit_logs` records ordered newest first).

## Capabilities

### New Capabilities
- `frontend-operations-shell`: Defines the React/TypeScript frontend foundation, EcoSort Ops styling & UI-rules compliance, `AuthContext` & 4-role `ProtectedRoute`, `TelemetryContext` live WebSocket stream, reusable UI primitives (`Button`, `Modal`, `Badge`, `Skeleton`), persistent `TopBar` & role-filtered `HamburgerDrawer`, `/login`, `/` Operations Home, `/profile`, and `/terms` & `/privacy` legal pages.

### Modified Capabilities
- `employee-auth-rbac`: Adds `GET /api/v1/auth/me` hydration alias, `POST /api/v1/profile/password` self-service password update with audit logging, and `GET /api/v1/profile/actions` personal recent audit trail retrieval.

## Impact

- **New Directory:** `frontend/` (Vite config, TypeScript config, Tailwind config, `.env`, `.env.example`, `index.html`, `src/` contexts, API client, components, pages).
- **Modified Backend Files:** `backend/schemas/auth.py`, `backend/services/auth_service.py`, `backend/routers/auth.py`, `backend/routers/profile.py`, and `backend/tests/test_auth_rbac.py`.
- **Future B2C App & Hardware Adapter Impact:** None on device ingestion (`X-Device-Key`) or physical hardware/vision ABC adapters; all operations UI remains strictly separated under the internal company platform while preserving `/api/v1` contracts shared with future B2C clients.
