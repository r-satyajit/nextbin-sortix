# Tasks

## 1. Backend RBAC, Models, Schemas & Services

- [x] 1.1 Enforce `_dispute_guard` (`SUPER_ADMIN`, `AI_REVIEWER`) on `GET /api/v1/disputes` in `backend/routers/disputes.py`, enrich `DisputeOut` in `backend/schemas/disputes.py` and `backend/services/dispute_service.py` with `bin_code`, `confidence`, `adapter_mode`, `applied_rate_inr`, `user_reward_inr`, `user_purity_rate`, and `reviewer_code`, and verify with pytest that `FIELD_STAFF` and `FINANCE_MANAGER` receive HTTP `403`.
- [x] 1.2 Add `RevenueSplitConfig` ORM model in `backend/models/economics.py` (exported in `backend/models/__init__.py`) and seed default `60.0% / 15.0% / 25.0%` split idempotently in `backend/seed.py`; enforce `_finance_guard` (`SUPER_ADMIN`, `FINANCE_MANAGER`) on `GET /api/v1/economics/overview` and add `PUT /api/v1/economics/splits` in `backend/routers/economics.py` + `backend/services/economics_service.py` validating `user_payout_pct + leaderboard_bonus_pct + maintenance_reserve_pct == 100` (HTTP `422` otherwise).
- [x] 1.3 Extend `EconomicsOverviewResponse` in `backend/schemas/economics.py` and `get_economics_overview` in `backend/services/economics_service.py` to return `total_scrap_value_inr`, `leaderboard_bonus_pool_inr`, `maintenance_reserve_inr`, `revenue_split`, `category_breakdown` (4 categories with item count and gross INR), and `disposal_ledger` rows joined with `bin_code`, `user_code`, and dispute status; verify totals satisfy `customer_payouts + bonus_pool + maintenance_reserve == total_scrap_value`.
- [x] 1.4 Add `SUPER_ADMIN` self-lockout protection in `backend/services/auth_service.py` (`update_employee`) rejecting self-deactivation (`422` `Cannot deactivate your own SUPER_ADMIN account`) and self-demotion (`422` `Cannot demote your own SUPER_ADMIN account`), enrich `EmployeeOut` with `last_active_at` in `backend/schemas/auth.py` and `backend/routers/employees.py`, and add pytest coverage in `backend/tests/test_auth_rbac.py` and `backend/tests/test_economics_and_disputes.py`.
- [x] 1.5 Run `python -m pytest backend/tests -v` and confirm all existing and new backend tests pass with 0 failures.

## 2. Frontend API Client & TypeScript Contracts

- [x] 2.1 Add `DisputeOut`, `DisputeResolvePayload`, `DisputeResolveResponse`, `RateCardOut`, `TierRuleOut`, `RevenueSplitOut`, `CategoryBreakdownOut`, `DisposalLedgerItemOut`, `EconomicsOverviewResponse`, `EmployeeCreatePayload`, and `EmployeeUpdatePayload` interfaces to `frontend/src/types/api.ts`, and add `getDisputes`, `resolveDispute`, `getEconomicsOverview`, `updateRates`, `updateTiers`, `updateRevenueSplits`, `getEmployees`, `createEmployee`, and `updateEmployee` methods to `frontend/src/api/client.ts`; verify `npx tsc --noEmit` passes.

## 3. AI Audit & Dispute Queue Page (`/disputes`)

- [x] 3.1 Create `frontend/src/pages/DisputesPage.tsx` replacing the `/disputes` `ModuleScaffoldPage` route in `frontend/src/App.tsx`: implement the `38fr / 62fr` split-pane layout matching `docs/stitch/ai_audit_dispute_queue/code.html` (without Stitch accent stripes or external URLs), `Pending` / `Reviewed` / `Disputed` / `All` tabs with live counts, semantic category badges (`#10B981`, `#3B82F6`, `#F59E0B`, `#EF4444`), confidence %, customer ID, bin ID, timestamp, and structural `SkeletonPanel` loading states.
- [x] 3.2 Implement the Review Inspector panel in `DisputesPage.tsx` rendering the sanitized SVG bounding-box snapshot (`snapshot_svg` + `bbox_json` overlay), original prediction, adapter mode, confidence, dispute reason, purity/reward impact, and reviewer controls (`Approve classification` and `Override category` dropdown + note + `Save decision`) wired to `TelemetryContext` (`dispute.updated`, `disposal.logged`), `ThemeContext`, and `ProtectedRoute` (`SUPER_ADMIN`, `AI_REVIEWER`); verify `npx tsc --noEmit && npm run build` and UI rules grep audit pass.

## 4. Economics & Rate Card Page (`/economics`)

- [x] 4.1 Create `frontend/src/pages/EconomicsPage.tsx` replacing the `/economics` `ModuleScaffoldPage` route in `frontend/src/App.tsx`: render the 4-card INR (`₹`) KPI strip (Total Scrap Value, Customer Payouts, Leaderboard Bonus Pool, Maintenance / Ops Reserve), editable Scrap Rate Card (`Save rates`), editable 3-part Revenue Split (`User Payout %`, `Leaderboard Bonus %`, `Maintenance Reserve %` totaling 100%, `Update splits`) and Tier Splits table (`GOLD`, `SILVER`, `STANDARD`) with inline validation errors.
- [x] 4.2 Add the pure CSS/inline SVG Category Breakdown bar chart (flat 1px borders, no charting packages) and the tabbed Purity Leaderboard & Customer Payout / Scrap Ledger panel with category/status filters and native `Blob` `Export CSV` download, wired to `TelemetryContext` (`economics.updated`, `disposal.logged`, `dispute.updated`) and `ProtectedRoute` (`SUPER_ADMIN`, `FINANCE_MANAGER`); verify `npx tsc --noEmit && npm run build` and UI rules grep audit pass.

## 5. Employees & RBAC Management Page (`/employees`)

- [x] 5.1 Create `frontend/src/pages/EmployeesPage.tsx` replacing the `/employees` `ModuleScaffoldPage` route in `frontend/src/App.tsx`: implement the Staff Directory table (Name, Employee ID, Email, Role badge, `Active` / `Inactive` status badge, Created / Last Active date) with search and role filter controls following `docs/stitch/employee_profile/code.html` and `docs/ui-rules.md`.
- [x] 5.2 Add the `Add employee` modal (`Full name`, `Email`, `Temporary password`, `Role`, `Cancel` + `Create employee`), row role selector (`Save role`), and `Deactivate` / `Reactivate` confirmation `Modal` (`Cancel` + destructive/primary action verb) with `Current session` UI self-lockout protection and `ProtectedRoute` (`SUPER_ADMIN` only); verify `npx tsc --noEmit && npm run build` and UI rules grep audit pass.

## 6. End-to-End Verification & UI Rules Audit

- [x] 6.1 Run `python -m pytest backend/tests -v` across the full test suite and confirm 100% pass rate.
- [x] 6.2 Run `npx tsc --noEmit && npm run build` in `frontend/` confirming 0 TypeScript or build errors and confirm `package.json` contains zero newly added npm dependencies.
- [x] 6.3 Run static grep audit across `frontend/src` and `frontend/index.html` confirming 0 occurrences of banned fonts (`Inter`, `Geist`, `Space Grotesk`), `lucide-react`, `shadow-`, `backdrop-blur`, `border-l-2`/`border-l-4`, or emojis, and verify every button label obeys 1–2 word Verb + Object rules.
