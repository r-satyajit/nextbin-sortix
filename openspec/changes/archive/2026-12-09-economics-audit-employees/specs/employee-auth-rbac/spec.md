## MODIFIED Requirements

### Requirement: Employee directory management and audit trail
The system SHALL allow `SUPER_ADMIN` to list, create, update role, and toggle active status for employees via `/api/v1/employees`, recording an immutable `audit_logs` entry for every security or operational state mutation, while preventing the currently signed-in `SUPER_ADMIN` from deactivating or demoting their own account.

#### Scenario: Super Admin creates a new employee
- **WHEN** a `SUPER_ADMIN` posts valid employee details to `POST /api/v1/employees`
- **THEN** the system returns HTTP `201` with a generated `EMP-XXXX` code, hashes the initial password, and appends an `audit_logs` record attributed to the acting `SUPER_ADMIN`

#### Scenario: Duplicate employee email is rejected
- **WHEN** a `SUPER_ADMIN` submits an email already registered in `employees`
- **THEN** the system returns HTTP `409` with detail `Employee email already exists`

#### Scenario: Super Admin cannot deactivate own account
- **WHEN** the currently signed-in `SUPER_ADMIN` calls `PATCH /api/v1/employees/{own_employee_code}` with `is_active: false`
- **THEN** the system returns HTTP `422` with detail `Cannot deactivate your own SUPER_ADMIN account` and leaves the account active

#### Scenario: Super Admin cannot demote own role
- **WHEN** the currently signed-in `SUPER_ADMIN` calls `PATCH /api/v1/employees/{own_employee_code}` with a `role` other than `SUPER_ADMIN`
- **THEN** the system returns HTTP `422` with detail `Cannot demote your own SUPER_ADMIN account` and preserves `SUPER_ADMIN`

#### Scenario: Super Admin updates another employee's role and active status
- **WHEN** a `SUPER_ADMIN` calls `PATCH /api/v1/employees/{other_employee_code}` with a new `role` or `is_active` flag
- **THEN** the system persists the change, records an `EMPLOYEE_UPDATED` entry in `audit_logs` attributed to the acting `SUPER_ADMIN`, and returns HTTP `200` with the updated employee record
