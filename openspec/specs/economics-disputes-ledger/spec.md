# economics-disputes-ledger Specification

## Purpose

Governs customer app user purity and leaderboard scoring, waste scrap rate cards, dynamic reward tier split rules, immutable disposal reward snapshots, wallet transaction ledgers, AI dispute resolution, and operational dashboard aggregation.

## Requirements

### Requirement: Purity rate and leaderboard scoring engine
The system SHALL compute each customer app user's `purity_rate = (total_items - non_seg_count) / total_items` (0.0 when `total_items == 0`) and `leaderboard_score = purity_rate * ln(total_items + 1) * 100`, requiring at least 5 items (`total_items >= 5`) for `GOLD` or `SILVER` tier eligibility.

#### Scenario: User below minimum item threshold remains STANDARD
- **WHEN** an `app_user` has `total_items = 4` and `non_seg_count = 0` (`purity_rate = 1.0`)
- **THEN** the tier engine assigns `STANDARD` (50/50 split) regardless of percentile rank until `total_items >= 5`

#### Scenario: Eligible users rank into GOLD, SILVER, and STANDARD tiers
- **WHEN** eligible `app_users` (`total_items >= 5`) are ranked descending by `leaderboard_score`
- **THEN** the top 10% receive `GOLD` (70% user / 30% maintenance), the next 20% (top 30% cumulative) receive `SILVER` (60% user / 40% maintenance), and remaining users receive `STANDARD` (50% user / 50% maintenance)

### Requirement: Rate card and tier rule validation
The system SHALL enforce non-negative scrap rates (`rate_per_item_inr >= 0`) and exact 100% revenue split totals (`user_share_pct + maintenance_share_pct == 100`) on all rate card and tier rule updates.

#### Scenario: Negative scrap rate is rejected
- **WHEN** `FINANCE_MANAGER` or `SUPER_ADMIN` sends `PUT /api/v1/economics/rates` with a negative rate (e.g. `-0.50`)
- **THEN** the system returns HTTP `422` with detail `Scrap rate must be ₹0.00 or higher`

#### Scenario: Tier shares not totaling 100% are rejected
- **WHEN** `FINANCE_MANAGER` or `SUPER_ADMIN` sends `PUT /api/v1/economics/tiers` with `user_share_pct = 70` and `maintenance_share_pct = 20`
- **THEN** the system returns HTTP `422` with detail `User and maintenance shares must total 100%`

#### Scenario: Unauthorized role attempts rate or tier update
- **WHEN** `FIELD_STAFF` or `AI_REVIEWER` calls `PUT /api/v1/economics/rates` or `PUT /api/v1/economics/tiers`
- **THEN** the system returns HTTP `403` with detail `Access denied. Requires SUPER_ADMIN or FINANCE_MANAGER role`

### Requirement: Immutable disposal snapshots and wallet ledger
The system SHALL record an immutable rate, tier, and split snapshot on every `disposal_logs` row and credit the computed `user_reward_inr` to `app_users.wallet_balance_inr` via an append-only `wallet_transactions` ledger entry, broadcasting `disposal.logged` and `economics.updated`.

#### Scenario: Disposal logs immutable financial snapshot and credits wallet
- **WHEN** a disposal is logged for an `app_user` with category `METAL` (rate ₹2.00) while the user holds `GOLD` tier (70/30 split)
- **THEN** `disposal_logs` stores `applied_rate_inr = 2.00`, `user_share_pct = 70`, `user_reward_inr = 1.40`, `maintenance_share_inr = 0.60`, `wallet_transactions` appends a `+1.40` credit row, and later rate card edits do not alter that historical log

### Requirement: AI dispute review and approval recalculation
The system SHALL enforce `SUPER_ADMIN` or `AI_REVIEWER` access on `GET /api/v1/disputes` and `POST /api/v1/disputes/{dispute_id}/resolve`, returning enriched dispute records (`bin_code`, `confidence`, `adapter_mode`, `applied_rate_inr`, `user_reward_inr`, `user_purity_rate`, `reviewer_code`) and recalculating user purity, reward delta, and `wallet_transactions` adjustment when a dispute is approved with a corrected category.

#### Scenario: Unauthorized role attempts to list disputes
- **WHEN** `FIELD_STAFF` or `FINANCE_MANAGER` calls `GET /api/v1/disputes`
- **THEN** the system returns HTTP `403` with detail `Access denied. Requires SUPER_ADMIN or AI_REVIEWER role`

#### Scenario: Approving a dispute from NON_SEGREGATABLE to METAL adjusts user reward and purity
- **WHEN** `AI_REVIEWER` or `SUPER_ADMIN` approves a pending dispute changing a `disposal_logs` category from `NON_SEGREGATABLE` (₹0.00) to `METAL` (₹2.00)
- **THEN** the disposal log updates to the corrected category, `app_users.non_seg_count` decrements and `purity_rate`/`leaderboard_score` recalculate, a corrective `wallet_transactions` delta entry is appended using the disposal's tier split, an `audit_logs` record is created, and `dispute.updated` and `economics.updated` events broadcast

#### Scenario: Rejecting a dispute preserves original classification
- **WHEN** `AI_REVIEWER` or `SUPER_ADMIN` rejects a pending dispute with review notes
- **THEN** the dispute status becomes `REJECTED`, the original `disposal_logs` reward and user wallet balance remain unchanged, an `audit_logs` entry is written, and `dispute.updated` broadcasts

### Requirement: Economics overview RBAC, revenue split configuration, category breakdown, and disposal ledger
The system SHALL enforce `SUPER_ADMIN` or `FINANCE_MANAGER` access on `GET /api/v1/economics/overview` and `PUT /api/v1/economics/splits`, computing Total Scrap Value (`₹`), Customer Payouts (`₹`), Leaderboard Bonus Pool (`₹`), Maintenance / Ops Reserve (`₹`), per-category scrap aggregates, and recent disposal ledger rows from persisted `disposal_logs`, while keeping `GET /api/v1/economics/leaderboard` readable by any authenticated employee.

#### Scenario: Unauthorized role attempts to read economics overview or update revenue splits
- **WHEN** `FIELD_STAFF` or `AI_REVIEWER` calls `GET /api/v1/economics/overview` or `PUT /api/v1/economics/splits`
- **THEN** the system returns HTTP `403` with detail `Access denied. Requires SUPER_ADMIN or FINANCE_MANAGER role`

#### Scenario: Finance Manager updates 3-part revenue split totaling 100%
- **WHEN** `FINANCE_MANAGER` or `SUPER_ADMIN` sends `PUT /api/v1/economics/splits` with `user_payout_pct = 60`, `leaderboard_bonus_pct = 15`, and `maintenance_reserve_pct = 25`
- **THEN** the system persists the split configuration, appends an `audit_logs` entry, broadcasts `economics.updated`, and returns updated KPI allocations in `GET /api/v1/economics/overview`

#### Scenario: Revenue split not totaling 100% is rejected
- **WHEN** `FINANCE_MANAGER` or `SUPER_ADMIN` sends `PUT /api/v1/economics/splits` where `user_payout_pct + leaderboard_bonus_pct + maintenance_reserve_pct != 100` or any percentage is negative
- **THEN** the system returns HTTP `422` with detail `User payout, leaderboard bonus, and maintenance shares must total 100%`

### Requirement: Operations dashboard summary aggregation
The system SHALL expose `GET /api/v1/dashboard/summary` returning consolidated operational KPIs across fleet status, disposal counts, average purity, total INR payouts, pending disputes count, and recent audit activity.

#### Scenario: Authenticated employee fetches dashboard summary
- **WHEN** an authenticated employee calls `GET /api/v1/dashboard/summary`
- **THEN** the system returns HTTP `200` with bin fleet counts, `BIN-01` quick status, disposal totals, pending dispute count, economics payout summary, and recent `audit_logs`
