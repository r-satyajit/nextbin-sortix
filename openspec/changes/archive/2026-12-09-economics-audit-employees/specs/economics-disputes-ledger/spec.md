## MODIFIED Requirements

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

## ADDED Requirements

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
