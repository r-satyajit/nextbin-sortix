# frontend-operations-shell Specification

## Purpose

Defines the frontend operations shell, EcoSort Ops visual compliance, JWT authentication and 4-role RBAC navigation, real-time WebSocket telemetry client, reusable UI primitives, Operations Home, Employee Profile, and internal legal pages.

## Requirements

### Requirement: Frontend stack, environment configuration, and visual compliance
The frontend SHALL run on Vite, React 18, strict TypeScript, React Router v6, Tailwind CSS v3, and `@phosphor-icons/react` using `IBM Plex Sans` and `IBM Plex Mono`, supporting dark/light theme toggling (`[data-theme="light"]`) with zero banned UI patterns.

#### Scenario: Environment variables and font pairing load cleanly
- **WHEN** the frontend builds with `frontend/.env` (`VITE_API_BASE_URL=http://localhost:8000/api/v1`, `VITE_WS_URL=ws://localhost:8000/api/v1/ws/telemetry`)
- **THEN** `index.html` loads `IBM Plex Sans` and `IBM Plex Mono` (`tabular-nums`), and `npx tsc --noEmit && npm run build` exits with 0 errors

#### Scenario: UI rules compliance audit passes without violations
- **WHEN** the codebase is audited across `frontend/src` and `frontend/index.html`
- **THEN** zero occurrences of `Inter`, `Geist`, `Space Grotesk`, `lucide-react`, drop shadows (`shadow-`), glassmorphism (`backdrop-blur`), purple gradients, neon glows, dot grids, colored left stripes, or emojis exist

### Requirement: Reusable UI primitives with six-state buttons and actionable modals
The frontend SHALL provide reusable `Button`, `Modal`, `Badge`, and `Skeleton` primitives where every button uses a 1–2 word Verb+Object label implementing all 6 interactive states (`default`, `hover`, `active`, `focus-visible`, `loading`, `disabled`).

#### Scenario: Button renders loading and disabled states without banned labels
- **WHEN** a `Button` enters `loading` state during an async mutation
- **THEN** it displays an inline spinner alongside an active 1–2 word verb, blocks duplicate clicks, and never renders banned labels (`OK`, `Yes`, `No`, `Submit`, `Click Here`, `Continue`, `Confirm`, `Next`, `Send`, `Ask AI`, `Magic`, `AI Generate`)

#### Scenario: Confirmation modal pairs Cancel with an explicit action verb
- **WHEN** an operator opens a confirmation `Modal` for a destructive or safety-critical action
- **THEN** the modal pairs `Cancel` with the specific 1–2 word action verb (styled in semantic red for destructive actions) and dismisses cleanly on `Escape` or `Cancel`

### Requirement: JWT authentication hydration and 4-role RBAC route protection
The frontend SHALL persist JWT tokens via `AuthContext`, hydrate the active employee via `GET /api/v1/auth/me` on startup, enforce the 4-role RBAC matrix (`SUPER_ADMIN`, `FIELD_STAFF`, `AI_REVIEWER`, `FINANCE_MANAGER`), and guard routes via `ProtectedRoute`.

#### Scenario: Unauthenticated visitor is redirected to sign-in
- **WHEN** a visitor without a valid JWT navigates to `/`, `/profile`, or any protected module route
- **THEN** `ProtectedRoute` redirects the visitor to `/login`

#### Scenario: Unauthorized role receives actionable access denied notice
- **WHEN** a signed-in employee navigates directly to a module route outside their role permissions (for example `FIELD_STAFF` visiting `/economics` or `FINANCE_MANAGER` visiting `/control`)
- **THEN** the route guard blocks access and displays the exact actionable error `Access denied. Requires {Role} role` with a navigation link back to `/`

### Requirement: Sign-in page with local demo credentials and legal footer
The `/login` route SHALL present an industrial sign-in form (`Sign in`), a compact Local Demo Credentials quick-fill block for all 4 seeded roles (`admin@smartbin.io`, `field@smartbin.io`, `reviewer@smartbin.io`, `finance@smartbin.io` with password `Admin@123`), and working links to `/terms` and `/privacy`.

#### Scenario: Demo credential click populates sign-in inputs
- **WHEN** a user selects a role row in the Local Demo Credentials block on `/login`
- **THEN** the email and password fields populate with that role's seeded email and `Admin@123` without auto-submitting

#### Scenario: Invalid sign-in displays exact backend error
- **WHEN** a user submits invalid credentials on `/login` and the API returns HTTP `401` or `403`
- **THEN** the form displays the exact server detail (`Invalid email or password` or `Employee account is inactive`)

### Requirement: Persistent TopBar, Critical Alerts Bell, and role-filtered HamburgerDrawer
Authenticated pages SHALL render a persistent `TopBar` (far-left 3-line menu trigger, page title, live WebSocket status pill, theme toggle, Critical Alerts Bell dropdown, and far-right Employee Profile Chip linking to `/profile`) paired with a sliding left `HamburgerDrawer`.

#### Scenario: Critical Alerts Bell highlights overflow shutdowns and warnings
- **WHEN** `TelemetryContext` holds bins in `FULL_SHUTDOWN` (100% compartment fill) or compartments `>= 80%` fill
- **THEN** the Critical Alerts Bell displays the active alert count badge and opens a dropdown listing each 100% shutdown and `>= 80%` warning with direct links to `/fleet` or `/control`

#### Scenario: HamburgerDrawer filters module links strictly by role
- **WHEN** an employee opens the `HamburgerDrawer`
- **THEN** `Home` appears at the top, footer links display `Profile`, `Terms of Service`, `Privacy Policy`, and `Sign out`, and middle module links match the role matrix (`SUPER_ADMIN` sees all 6 modules; `FIELD_STAFF` sees `Fleet & 3D Bin`, `Remote Control`, `Live Vision`; `AI_REVIEWER` sees `Fleet & 3D Bin`, `Live Vision`, `AI Audit`; `FINANCE_MANAGER` sees `Fleet & 3D Bin`, `Economics`)

### Requirement: Real-time WebSocket telemetry synchronization
`TelemetryContext` SHALL maintain an auto-reconnecting JWT-authenticated WebSocket connection to `VITE_WS_URL` (`WS /api/v1/ws/telemetry?token=<jwt>`) and update cached bin telemetry, alert counts, and dashboard state across active views.

#### Scenario: Live telemetry event updates TopBar indicator and cached bin state
- **WHEN** the WebSocket receives `bin.telemetry_updated`, `bin.state_changed`, `disposal.logged`, `dispute.updated`, or `economics.updated`
- **THEN** `TelemetryContext` updates the live status indicator to `Live` and refreshes subscribed views without requiring a full page reload

#### Scenario: WebSocket drops and schedules bounded exponential backoff reconnect
- **WHEN** the WebSocket disconnects unexpectedly while a valid session token exists
- **THEN** the status indicator shifts to `Reconnecting` and `TelemetryContext` attempts reconnection with bounded backoff while continuing to work over REST

### Requirement: Role-aware Operations Home page
The `/` route SHALL render an Identity & Shift header, a role-filtered 4-card KPI strip fed by `GET /api/v1/dashboard/summary`, a prioritized Needs Attention Queue with 1–2 word action buttons, `BIN-01` fill levels paired with Quick-Access Module links, and a Recent System Activity table.

#### Scenario: Home page displays structural skeletons while loading and role-scoped KPIs once loaded
- **WHEN** an authenticated employee loads `/`
- **THEN** structural `Skeleton` placeholders display during the initial fetch and then resolve into the role-filtered 4-card KPI strip, Needs Attention Queue items (e.g., `Inspect bin`, `Review disputes`, `Unlock bin`), `BIN-01` fill bars, Quick-Access links permitted for the role, and the Recent Activity feed

### Requirement: Employee Profile page with permissions snapshot, personal actions, and password update
The `/profile` route SHALL render the employee's identity header (`EMP-XXXX`, role badge, `ACTIVE` status), Employment Details, a read-only Permissions Snapshot table (`Allowed` / `Restricted`), My Recent Actions (last 10 audit logs from `GET /api/v1/profile/actions`), an `Update password` form, and `Sign out`.

#### Scenario: Employee views permissions snapshot and personal recent actions
- **WHEN** a `FIELD_STAFF` employee (`EMP-0002`) opens `/profile`
- **THEN** the Permissions Snapshot marks `Fleet & 3D Bin Telemetry`, `Remote Power & Lockout`, `Bag Service & Chassis Unlock`, and `Live Vision Test Bench` as `Allowed` and `Economics & Rate Card`, `AI Dispute Resolution`, and `Employee Access Management` as `Restricted`, and My Recent Actions renders up to 10 audit logs for `EMP-0002`

#### Scenario: Employee updates password with validation and feedback
- **WHEN** an employee submits matching `New Password` (minimum 12 characters) and `Confirm New Password` with a valid `Current Password` via `Update password`
- **THEN** the frontend calls `POST /api/v1/profile/password`, clears the password inputs on HTTP `200`, and shows confirmation without logging the user out; mismatched confirmation or short passwords display an actionable inline error before submission

### Requirement: Internal company platform legal pages
The `/terms` and `/privacy` routes SHALL render authentic internal company platform Terms of Service and Privacy Policy documents accessible both before sign-in (from `/login`) and while authenticated (from the drawer footer).

#### Scenario: Unauthenticated and authenticated users can view legal pages
- **WHEN** a user navigates to `/terms` or `/privacy` from `/login` or from the authenticated `HamburgerDrawer`
- **THEN** the application renders the full internal Terms of Service or Privacy Policy page with navigation back to `/login` or `/`
