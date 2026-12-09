# Design

## Context

See [proposal.md](./proposal.md) for motivation. The backend already provides `/api/v1/disputes`, `/api/v1/economics`, and `/api/v1/employees` routers backed by `dispute_service.py`, `economics_service.py`, and `auth_service.py`, along with seeded `AppUser`, `DisposalLog`, `Dispute`, `RateCard`, `TierRule`, `WalletTransaction`, and `Employee` fixtures. On the frontend, `AppShell`, `TopBar`, `HamburgerDrawer`, `ThemeContext`, `TelemetryContext`, `ProtectedRoute`, `Button`, `Modal`, `Badge`, and `Skeleton` are already implemented, while `/disputes`, `/economics`, and `/employees` still mount `ModuleScaffoldPage`.

## Goals / Non-Goals

**Goals:**
- Deliver production React workspaces for `/disputes`, `/economics`, and `/employees` matching the Stitch layout hierarchy (`docs/stitch/ai_audit_dispute_queue/code.html`, `docs/stitch/economics_rate_card/code.html`, `docs/stitch/employee_profile/code.html`) while strictly overriding any Stitch violations with `docs/ui-rules.md`.
- Close backend RBAC and integrity gaps: read-RBAC on `GET /api/v1/disputes` and `GET /api/v1/economics/overview`, 3-part revenue split configuration (`RevenueSplitConfig`), enriched API response fields, and `SUPER_ADMIN` self-lockout protection.
- Zero new npm packages (no chart or CSV libraries); use pure Tailwind/inline SVG bars and native browser `Blob` downloads.

**Non-Goals:**
- Changing the existing `GOLD` / `SILVER` / `STANDARD` tier calculation formula (`purity_rate * ln(total_items + 1) * 100`) or mutating historical `DisposalLog.applied_rate_inr` on rate card updates.
- Modifying physical hardware or AI vision ABC adapters (`backend/adapters/*`).

## Decisions

### 1. Preserving Existing `/api/v1/disputes` Contract with Enriched Serialization
- **Decision:** Keep `/api/v1/disputes` and `POST /api/v1/disputes/{dispute_id}/resolve` (`APPROVED` / `REJECTED`) rather than introducing a parallel `/api/v1/audit` router, and enforce `_dispute_guard` (`SUPER_ADMIN`, `AI_REVIEWER`) on `GET /api/v1/disputes`.
- **Rationale:** `HomePage.tsx` reads `pending_disputes_count` from `GET /api/v1/dashboard/summary`, so restricting `GET /api/v1/disputes` does not affect other roles, and `test_economics_and_disputes.py` already validates the `/api/v1/disputes` paths. Enriching `DisputeOut` with `bin_code`, `confidence`, `adapter_mode`, `applied_rate_inr`, `user_reward_inr`, `user_purity_rate`, and `reviewer_code` provides full Review Inspector context without breaking existing callers.
- **Mapping UI actions to `/resolve`:** `Approve classification` confirms the AI's original prediction (`decision: "REJECTED"` with optional note, leaving reward/category intact). `Override category` + `Save decision` submits `decision: "APPROVED"` with `corrected_category` and `review_notes`, triggering `dispute_service.resolve_dispute` reward/purity/wallet recalculation.
- **Alternative considered:** Creating a new `audit_verdicts` table and `/api/v1/audit` endpoints. Rejected to avoid duplicating `Dispute` state and breaking existing `dispute.updated` WebSocket consumers.

### 2. Three-Part Revenue Split Alongside Tier Rules
- **Decision:** Introduce a `RevenueSplitConfig` singleton ORM model (seeded with `user_payout_pct = 60.0`, `leaderboard_bonus_pct = 15.0`, `maintenance_reserve_pct = 25.0`) exposed in `EconomicsOverviewResponse` and editable via `PUT /api/v1/economics/splits` (validated to sum to 100% with detail `"User payout, leaderboard bonus, and maintenance shares must total 100%"`), while keeping `TierRule` (`GOLD` 70/30, `SILVER` 60/40, `STANDARD` 50/50) and `PUT /api/v1/economics/tiers` intact.
- **Rationale:** Existing `test_economics_and_disputes.py` asserts exact `70/30` GOLD `user_reward_inr` (`₹1.40`) and `maintenance_share_inr` (`₹0.60`) on `DisposalLog` and exact `422` validation text on `/economics/tiers`. Deriving `total_scrap_value_inr = sum(applied_rate_inr)`, `total_user_payout_inr = sum(user_reward_inr)`, `leaderboard_bonus_pool_inr = round(min(total_maintenance_pool_inr, total_scrap_value_inr * (leaderboard_bonus_pct / 100.0)), 4)`, and `maintenance_reserve_inr = round(total_maintenance_pool_inr - leaderboard_bonus_pool_inr, 4)` guarantees `Customer Payouts + Leaderboard Bonus Pool + Maintenance / Ops Reserve == Total Scrap Value` from real persisted disposal records without breaking `TierRule` tests.
- **Alternative considered:** Replacing `TierRule` columns directly. Rejected because it would break existing `TierRule` unit/API assertions.

### 3. Economics Overview Enrichments & Native CSV Export
- **Decision:** Extend `EconomicsOverviewResponse` with `total_scrap_value_inr`, `leaderboard_bonus_pool_inr`, `maintenance_reserve_inr`, `revenue_split`, `category_breakdown` (4 waste categories with item count and total scrap INR), and `disposal_ledger` (persisted `DisposalLog` rows joined with `Bin.bin_code`, `AppUser.user_code`, and `Dispute.status`). Implement CSV export client-side using a `Blob` (`text/csv;charset=utf-8;`) and temporary anchor download over the currently filtered ledger rows.
- **Rationale:** Satisfies the Windows/Google Drive (`G:`) zero-new-npm-package constraint and ensures the exported CSV matches active category/status filters.

### 4. Super Admin Self-Lockout Guard & Last Active Metadata
- **Decision:** In `auth_service.update_employee`, block `actor.employee_code == employee.employee_code` when `is_active is False` (`422` `"Cannot deactivate your own SUPER_ADMIN account"`) or when `role != EmployeeRole.SUPER_ADMIN` (`422` `"Cannot demote your own SUPER_ADMIN account"`). Add `last_active_at: datetime | None` to `EmployeeOut` populated from the employee's latest `AuditLog.created_at`.
- **Rationale:** Enforces self-lockout protection in both the service layer (API security) and the `/employees` UI table (disabled row controls labeled `Current session`).

### 5. Stitch Reference Alignment vs `docs/ui-rules.md` Overrides
- **Decision:** Adopt the exact 2-column split (`38fr / 62fr`) for `/disputes`, the top KPI bar + 2-column config grid + tabbed bottom panel for `/economics`, and the industrial flat table + modal hierarchy from `docs/stitch/employee_profile/code.html` for `/employees`. Strip all Stitch violations of `docs/ui-rules.md`:
  - Replace Stitch `border-left: 2px solid #10B981` accent stripes on selected rows/nav items with full 1px border (`border-border-hairline`) and tonal `bg-surface-active`.
  - Replace external `lh3.googleusercontent.com` snapshot URL in `/disputes` with sanitized inline SVG (`snapshot_svg`) plus a crisp `2px` semantic bounding box overlay (`#10B981`, `#3B82F6`, `#F59E0B`, `#EF4444`) and flat coordinate label.
  - Keep all button labels 1–2 words (`Approve classification`, `Save decision`, `Save rates`, `Update splits`, `Export CSV`, `Add employee`, `Create employee`, `Save role`, `Deactivate`, `Reactivate`, `Cancel`) using the shared `<Button>` and `<Modal>` components.

## Risks / Trade-offs

- **[Risk] SVG snapshot XSS if rendered via raw `innerHTML`** -> Mitigation: Render `snapshot_svg` strictly via `<img src={...}>` data URI (`data:image/svg+xml;utf8,...`) or structured React `<svg>` element derived from `bbox_json` + `object_name` + `original_category` rather than `dangerouslySetInnerHTML`.
- **[Risk] Existing database `smartbin.db` missing new `revenue_split_configs` table on startup** -> Mitigation: `init_db()` calls `Base.metadata.create_all(bind=engine)` and `seed_database(db)` seeds the default `RevenueSplitConfig` idempotently if empty.
- **[Risk] Long-running `npm` commands on Google Drive (`G:`)** -> Mitigation: Zero new npm packages added; only `npx tsc --noEmit` and `npm run build` run for verification.
