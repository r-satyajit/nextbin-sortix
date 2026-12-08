# Design

## Context

See [proposal.md](./proposal.md) for motivation and scope. The backend (`backend/`) already exposes `/api/v1/auth/login`, `/api/v1/auth/logout`, `/api/v1/profile`, `/api/v1/dashboard/summary`, `/api/v1/bins`, and `/api/v1/ws/telemetry`. Visual structure, spacing, color tokens, and Dark/Light theme switching follow `docs/stitch/ecosort_ops_design_system.md` and the Stitch exports (`docs/stitch/sign_in/code.html`, `docs/stitch/operations_home/code.html`, `docs/stitch/employee_profile/code.html`), with `docs/ui-rules.md` strictly overriding any conflicting Stitch patterns.

## Goals / Non-Goals

**Goals:**
- Scaffold `frontend/` with Vite, React 18, strict TypeScript, React Router v6, Tailwind CSS v3, `@phosphor-icons/react`, and `IBM Plex Sans` + `IBM Plex Mono`.
- Implement centralized EcoSort Ops design tokens (`src/index.css` + `tailwind.config.js`) supporting dark default and `[data-theme="light"]` persisted in `localStorage` (`ops-theme`).
- Provide reusable primitives (`Button`, `Modal`, `Badge`, `Skeleton`) enforcing `docs/ui-rules.md` (6 button states, 1–2 word Verb+Object labels, zero drop shadows/glassmorphism/left accent stripes/emojis).
- Implement `AuthContext` + `ProtectedRoute`, `TelemetryContext` (auto-reconnecting WS client), `AppShell` (`TopBar` + `HamburgerDrawer`), `/login`, `/`, `/profile`, `/terms`, `/privacy`, and RBAC-guarded placeholder routes for upcoming feature slices.
- Extend `backend/routers/auth.py` and `backend/routers/profile.py` (with service logic in `backend/services/auth_service.py`) to provide `/api/v1/auth/me`, `/api/v1/profile/password`, and `/api/v1/profile/actions` while keeping `backend/adapters/*` and `backend/seed.py` untouched.

**Non-Goals:**
- Implementing the 3D Three.js bin canvas (`/fleet`), hardware command console (`/control`), live webcam vision workbench (`/vision`), AI dispute SVG queue (`/disputes`), economics editor (`/economics`), or employee directory table (`/employees`). Those are separate vertical slices; this slice mounts RBAC-protected placeholder pages on those routes so drawer links and alert deep-links resolve cleanly.
- Modifying physical hardware or AI vision ABC adapters.

## Decisions

### 1. Reconciling Stitch HTML Exports with `docs/ui-rules.md`
- **Icons:** Replace Stitch's Google Material Symbols and inline sun/moon SVGs with `@phosphor-icons/react` icons (`List`, `Bell`, `Sun`, `Moon`, `House`, `Cube`, `Sliders`, `VideoCamera`, `CheckSquareOffset`, `CurrencyInr`, `IdentificationBadge`, `User`, `SignOut`, `Warning`, `Lock`, `X`, `SpinnerGap`).
- **Drawer & Active State Styling:** Stitch `employee_profile/code.html` placed a `border-left: 2px solid #10B981` stripe on the active `Profile` link, which conflicts with `docs/ui-rules.md` §1 (no colored left accent stripes). Active navigation items will use `bg-surface-active text-text-primary` with a 1px `#1F2937` border or `#10B981` icon tint instead.
- **Drawer Footer:** Include `Profile`, `Terms of Service`, `Privacy Policy`, and `Sign out` in the `HamburgerDrawer` footer (satisfying both the prompt and `docs/ui-rules.md` §3 legal link requirement).
- **Login Demo Credentials:** Render the compact Local Demo Credentials box directly below the 420px Sign-In card on `/login` with the 4 seeded accounts (`admin@smartbin.io`, `field@smartbin.io`, `reviewer@smartbin.io`, `finance@smartbin.io` / `Admin@123`). Clicking a row populates email and password without auto-submitting.

### 2. Centralized RBAC Matrix (`src/auth/rbac.ts`)
- Define a single typed capability configuration per `EmployeeRole` (`SUPER_ADMIN`, `FIELD_STAFF`, `AI_REVIEWER`, `FINANCE_MANAGER`) used across `HamburgerDrawer`, `ProtectedRoute`, Home KPI strip, Home Quick-Access links, and `/profile` Permissions Snapshot:
  - `SUPER_ADMIN`: `/`, `/fleet`, `/control`, `/vision`, `/disputes`, `/economics`, `/employees`, `/profile`
  - `FIELD_STAFF`: `/`, `/fleet`, `/control`, `/vision`, `/profile`
  - `AI_REVIEWER`: `/`, `/fleet`, `/vision`, `/disputes`, `/profile`
  - `FINANCE_MANAGER`: `/`, `/fleet`, `/economics`, `/profile`
- When an authenticated user navigates directly to a disallowed route, `ProtectedRoute` renders an inline `AccessDeniedView` displaying `Access denied. Requires {Roles} role` (matching backend `format_required_roles` phrasing) and a `Go home` button.

### 3. Minimal Backend Extensions (`Routers -> Services`)
- `GET /api/v1/auth/me` in `backend/routers/auth.py`: Uses `Depends(auth_service.get_current_employee)` and returns `EmployeeOut`, matching `GET /api/v1/profile` so `AuthContext` can hydrate cleanly from `/auth/me`.
- `POST /api/v1/profile/password` in `backend/routers/profile.py`: Validates `ChangePasswordRequest` (`current_password`, `new_password`), delegates verification (`verify_password`), 12-char minimum check (`New password must be at least 12 characters`), bcrypt rehashing (`hash_password`), and `PASSWORD_UPDATED` `audit_logs` insertion to `auth_service.change_password`. Zero business logic in the router.
- `GET /api/v1/profile/actions` in `backend/routers/profile.py`: Delegates to `auth_service.list_employee_actions(db, employee_code, limit=10)` returning `list[AuditLogOut]` ordered by `AuditLog.id.desc()`.
- **Employment Metadata on `/profile`:** Rather than altering the existing `employees` SQLite/Postgres schema and breaking existing fixtures, `/profile` binds live `employee_code`, `full_name`, `email`, `role`, `is_active`, and `created_at` (`Date Joined`) from `/auth/me`, and maps standard operational shift metadata (`Department`, `Assigned Zone`, `Work Shift`, `Reporting Manager`) deterministically by role, clearly labeled without fabricating telemetry metrics.

### 4. Auto-Reconnecting WebSocket & REST Client
- `src/api/client.ts`: Typed `fetch` wrapper reading `import.meta.env.VITE_API_BASE_URL`, attaching `Authorization: Bearer <token>`, parsing FastAPI `{ detail }` error payloads so exact backend messages (`Invalid email or password`, `Employee account is inactive`, `Current password is incorrect`, etc.) surface in UI banners, and clearing stale sessions on `401 Not authenticated` (outside `/auth/login` and `/profile/password`).
- `TelemetryContext`: Opens `new WebSocket(`${VITE_WS_URL}?token=${token}`)` once authenticated, fetches initial `/api/v1/bins` for Critical Alerts Bell (`FULL_SHUTDOWN` or any compartment `>= 80%`), handles `bin.telemetry_updated`, `bin.state_changed`, `disposal.logged`, `dispute.updated`, and `economics.updated` events, and exposes a listener subscription + `wsStatus` (`Live` | `Reconnecting` | `Offline`) with bounded exponential backoff (`1s`, `2s`, `4s`, `8s`, `15s`).

## Risks / Trade-offs

- **[Risk] Future module routes (`/fleet`, `/control`, `/vision`, `/disputes`, `/economics`, `/employees`) are not implemented yet** → Mitigation: Mount dedicated RBAC-guarded scaffold views inside `AppShell` so drawer links, Home Quick-Access links, and Critical Alerts deep-links never 404 and can be swapped page-by-page in subsequent OpenSpec changes.
- **[Risk] Password validation mismatch between client and server** → Mitigation: Enforce `new_password.length >= 12` and matching confirmation in both the `/profile` form before submit and `auth_service.change_password` on the backend (`422 New password must be at least 12 characters`).
- **[Risk] WebSocket unavailable when backend is stopped during static build checks** → Mitigation: Guard WS initialization to active sessions, handle socket errors without throwing unhandled rejections, and keep REST polling/refresh resilient.
