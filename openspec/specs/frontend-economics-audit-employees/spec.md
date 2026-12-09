# frontend-economics-audit-employees Specification

## Purpose

Governs the three final company operations UI modules—AI Audit & Dispute Queue (`/disputes`), Economics & Rate Card (`/economics`), and Employees & RBAC Management (`/employees`)—including role-restricted access, live WebSocket synchronization, INR formatting, native CSV export, and UI rules compliance.

## Requirements

### Requirement: AI Audit & Dispute Queue workspace
The `/disputes` route SHALL be accessible only to `SUPER_ADMIN` and `AI_REVIEWER`, providing a split-pane queue with `Pending`, `Reviewed`, `Disputed`, and `All` filter tabs, semantic category indicators, and a Review Inspector with bounding-box snapshot, `Approve classification`, and `Override category` (`Save decision`) actions.

#### Scenario: Queue displays classification metadata and semantic category colors
- **WHEN** `AI_REVIEWER` or `SUPER_ADMIN` opens `/disputes`
- **THEN** each queue row renders the item thumbnail/snapshot, predicted category badge (`BIODEGRADABLE` `#10B981`, `NON_BIODEGRADABLE` `#3B82F6`, `METAL` `#F59E0B`, `NON_SEGREGATABLE` `#EF4444`), confidence %, customer ID, bin ID, and timestamp, and the Review Inspector displays original prediction, adapter mode, confidence breakdown, and dispute reason

#### Scenario: Unauthorized role is blocked from /disputes
- **WHEN** an employee with role `FIELD_STAFF` or `FINANCE_MANAGER` navigates to `/disputes`
- **THEN** `ProtectedRoute` blocks access and displays the access-denied fallback without fetching dispute data

#### Scenario: Reviewer approves original classification or overrides category
- **WHEN** `AI_REVIEWER` or `SUPER_ADMIN` selects a pending dispute in `/disputes` and clicks `Approve classification` or picks a category and clicks `Save decision`
- **THEN** the frontend persists the decision via `POST /api/v1/disputes/{dispute_code}/resolve`, updates queue tab counts and inspector status immediately, and refreshes on `dispute.updated` WebSocket events

### Requirement: Economics & Rate Card workspace
The `/economics` route SHALL be accessible only to `SUPER_ADMIN` and `FINANCE_MANAGER`, presenting INR (`₹`) KPIs, editable Scrap Rate Cards (`Save rates`), Revenue Split (`Update splits`) and Tier Split controls, a Category Breakdown bar chart, Purity Leaderboard, and a filterable disposal ledger with native `Export CSV`.

#### Scenario: Top KPI strip and Category Breakdown reflect persisted disposal logs
- **WHEN** `FINANCE_MANAGER` or `SUPER_ADMIN` opens `/economics`
- **THEN** the top KPI strip displays Total Scrap Value (`₹`), Customer Payouts (`₹`), Leaderboard Bonus Pool (`₹`), and Maintenance / Ops Reserve (`₹`) computed from persisted disposal logs alongside a pure CSS/inline SVG Category Breakdown bar chart

#### Scenario: Unauthorized role is blocked from /economics
- **WHEN** an employee with role `FIELD_STAFF` or `AI_REVIEWER` navigates to `/economics`
- **THEN** `ProtectedRoute` blocks access and displays the access-denied fallback

#### Scenario: Finance Manager saves rates and validates 100% revenue split
- **WHEN** `FINANCE_MANAGER` or `SUPER_ADMIN` enters a negative scrap rate or a revenue split not totaling 100%
- **THEN** the UI displays the exact actionable error (`Scrap rate must be ₹0.00 or higher` or `User payout, leaderboard bonus, and maintenance shares must total 100%`) inline without clearing valid edits

#### Scenario: Finance Manager filters ledger and exports CSV
- **WHEN** `FINANCE_MANAGER` or `SUPER_ADMIN` selects a category/status filter on the ledger and clicks `Export CSV`
- **THEN** the browser downloads a `.csv` file of the filtered ledger rows via a native `Blob` URL without requiring third-party chart or CSV npm packages

### Requirement: Employees & RBAC Management workspace
The `/employees` route SHALL be accessible strictly to `SUPER_ADMIN`, rendering a searchable, role-filterable Staff Directory table (Name, Email, Role badge, `Active`/`Inactive` status, Created/Last Active timestamp), an `Add employee` modal (`Full name`, `Email`, `Temporary password`, `Role`, `Cancel` + `Create employee`), row role editing (`Save role`), and `Deactivate` / `Reactivate` confirmation modals with self-lockout protection.

#### Scenario: Non-Super-Admin role is blocked from /employees
- **WHEN** an employee with role `FIELD_STAFF`, `AI_REVIEWER`, or `FINANCE_MANAGER` navigates to `/employees`
- **THEN** `ProtectedRoute` blocks access and displays the access-denied fallback

#### Scenario: Super Admin creates a new employee via modal
- **WHEN** `SUPER_ADMIN` opens `Add employee`, enters valid details, and clicks `Create employee`
- **THEN** the frontend calls `POST /api/v1/employees`, closes the modal, and appends the newly created `EMP-XXXX` employee to the Staff Directory table

#### Scenario: Signed-in Super Admin cannot deactivate or demote own account
- **WHEN** `SUPER_ADMIN` views their own row in the Staff Directory
- **THEN** the UI disables self-demotion and self-deactivation controls with an explicit `Current session` indicator

### Requirement: UI rules, theme, and bundle restraint compliance
All three modules SHALL render inside `AppShell`, respect dark/light `ThemeContext` tokens, use `IBM Plex Sans` and `IBM Plex Mono` (`tabular-nums`), use `@phosphor-icons/react` icons exclusively, provide structural skeleton loaders, keep every button label 1–2 words (Verb + Object), pair modal `Cancel` with a specific action verb, and contain zero drop shadows, glassmorphism, left accent stripes, banned fonts, `lucide-react`, emojis, or newly installed npm packages.

#### Scenario: Pre-delivery UI audit passes with zero violations
- **WHEN** `npx tsc --noEmit && npm run build` and the static grep audit run across `frontend/src` and `frontend/index.html`
- **THEN** TypeScript compilation, production Vite build, and UI rules checks all pass with 0 errors and 0 banned patterns
