# Proposal

## Why

Three company operations routes in `frontend/src/App.tsx` (`/disputes`, `/economics`, and `/employees`) still render `ModuleScaffoldPage` placeholders instead of functional operational consoles, and the existing backend endpoints lack strict read-RBAC on disputes/economics overview, revenue-split configuration for the leaderboard bonus pool, and self-lockout protection for `SUPER_ADMIN` accounts. Delivering these final three modules completes the end-to-end Smart Waste Segregation Bin company operations platform with full role-based security, real-time WebSocket updates, INR economics accounting, and `docs/ui-rules.md` compliance.

## What Changes

- **AI Audit & Dispute Queue (`/disputes`)**: Replace the placeholder route with a full two-column review console (`SUPER_ADMIN` and `AI_REVIEWER` only), featuring `Pending` / `Reviewed` / `Disputed` / `All` queue filters, item thumbnail SVG bounding-box snapshots, semantic category badges, confidence %, customer/bin IDs, timestamps, a Review Inspector with adapter mode and dispute reason, and `Approve classification` / `Override category` (`Save decision`) actions that persist verdicts, update queue counts, and recalculate disposal rewards and wallet ledgers.
- **Economics & Rate Card (`/economics`)**: Replace the placeholder route with a financial operations console (`SUPER_ADMIN` and `FINANCE_MANAGER` only), displaying a 4-card INR (`₹`) KPI strip (Total Scrap Value, Customer Payouts, Leaderboard Bonus Pool, Maintenance / Ops Reserve) computed from persisted disposal logs, an editable Scrap Rate Card (`Save rates`), editable Revenue Split configuration (`User Payout %`, `Leaderboard Bonus %`, `Maintenance Reserve %` totaling 100%) alongside Tier Splits (`GOLD` / `SILVER` / `STANDARD`), a pure CSS/inline SVG Category Breakdown bar chart, Purity Leaderboard tab, and a filterable Customer Payout & Scrap Ledger with native `Blob` `Export CSV`.
- **Employees & RBAC Management (`/employees`)**: Replace the placeholder route with a staff directory and access control console (`SUPER_ADMIN` only), featuring employee search and role filtering, an `Add employee` modal provisioning bcrypt-hashed accounts, inline/modal role updates, and `Deactivate` / `Reactivate` confirmation modals with backend and UI self-lockout protection.
- **Backend RBAC, Schemas & Seed Alignment**: Enforce `_dispute_guard` on `GET /api/v1/disputes` and `_finance_guard` on `GET /api/v1/economics/overview`; enrich `DisputeOut`, `EconomicsOverviewResponse`, and `EmployeeOut` schemas; add `RevenueSplitConfig` persistence and `PUT /api/v1/economics/splits`; and enforce self-deactivation/self-demotion guards in `auth_service.update_employee`.

## Capabilities

### New Capabilities
- `frontend-economics-audit-employees`: Interactive React operational consoles for AI Audit & Dispute Queue (`/disputes`), Economics & Rate Card (`/economics`), and Employees & RBAC Management (`/employees`) adhering to `docs/ui-rules.md`, `ThemeContext`, `TelemetryContext`, and strict role-based navigation without adding npm dependencies.

### Modified Capabilities
- `employee-auth-rbac`: Add self-lockout guardrails preventing the currently signed-in `SUPER_ADMIN` from deactivating or demoting their own account, and expose optional `last_active_at` metadata on employee records.
- `economics-disputes-ledger`: Enforce RBAC read guards on `GET /api/v1/disputes` (`SUPER_ADMIN`, `AI_REVIEWER`) and `GET /api/v1/economics/overview` (`SUPER_ADMIN`, `FINANCE_MANAGER`); enrich dispute records with bin code, confidence, adapter mode, and reward impact; and add persisted 3-part revenue split configuration (`User Payout %`, `Leaderboard Bonus %`, `Maintenance Reserve %` summing to 100%), category breakdown aggregates, and disposal ledger rows to economics overview.

## Impact

- **Backend**: `backend/models/economics.py`, `backend/schemas/disputes.py`, `backend/schemas/economics.py`, `backend/schemas/auth.py`, `backend/services/dispute_service.py`, `backend/services/economics_service.py`, `backend/services/auth_service.py`, `backend/routers/disputes.py`, `backend/routers/economics.py`, `backend/seed.py`, and `backend/tests/`.
- **Frontend**: `frontend/src/App.tsx`, `frontend/src/api/client.ts`, `frontend/src/types/api.ts`, and new page modules (`DisputesPage.tsx`, `EconomicsPage.tsx`, `EmployeesPage.tsx`) replacing `ModuleScaffoldPage` usage.
- **Future B2C App & Hardware Adapters**: Preserves all existing `/api/v1/disputes/{id}/resolve`, `/api/v1/economics/*`, and `DisposalLog` immutable snapshot contracts consumed by the B2C wallet/leaderboard and bin drop pipeline; adds no hardware adapter coupling.
