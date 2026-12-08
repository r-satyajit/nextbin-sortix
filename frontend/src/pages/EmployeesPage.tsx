import { useCallback, useEffect, useMemo, useState } from 'react';
import { CheckCircle, MagnifyingGlass, UserPlus, Warning } from '@phosphor-icons/react';
import { ApiError, apiClient } from '../api/client';
import { AppShell } from '../components/layout/AppShell';
import { Badge, roleBadgeTone } from '../components/ui/Badge';
import { Button } from '../components/ui/Button';
import { Modal } from '../components/ui/Modal';
import { SkeletonPanel } from '../components/ui/Skeleton';
import { useAuth } from '../context/AuthContext';
import type { EmployeeOut, EmployeeRole } from '../types/api';

type RoleFilter = 'ALL' | EmployeeRole;

const ALL_ROLES: readonly EmployeeRole[] = [
  'SUPER_ADMIN',
  'FIELD_STAFF',
  'AI_REVIEWER',
  'FINANCE_MANAGER',
];

function formatDateYmd(iso: string | null | undefined): string {
  if (!iso) return '--';
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return iso;
  return date.toISOString().slice(0, 10);
}

function formatDateTime24(iso: string | null | undefined): string {
  if (!iso) return '--';
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return iso;
  return `${date.toISOString().slice(0, 10)} ${date.toTimeString().slice(0, 5)}`;
}

export function EmployeesPage() {
  const { token, employee: currentEmployee } = useAuth();

  const [employees, setEmployees] = useState<EmployeeOut[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [feedbackMessage, setFeedbackMessage] = useState<string | null>(null);

  // Filters
  const [searchQuery, setSearchQuery] = useState('');
  const [roleFilter, setRoleFilter] = useState<RoleFilter>('ALL');

  // Draft role overrides keyed by employee_code
  const [draftRoles, setDraftRoles] = useState<Record<string, EmployeeRole>>({});
  const [savingRoleCode, setSavingRoleCode] = useState<string | null>(null);

  // Add Employee modal state
  const [isAddOpen, setIsAddOpen] = useState(false);
  const [newFullName, setNewFullName] = useState('');
  const [newEmail, setNewEmail] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [newRole, setNewRole] = useState<EmployeeRole>('FIELD_STAFF');
  const [addError, setAddError] = useState<string | null>(null);
  const [isCreating, setIsCreating] = useState(false);

  // Deactivate / Reactivate confirmation modal state
  const [statusTarget, setStatusTarget] = useState<EmployeeOut | null>(null);
  const [isTogglingStatus, setIsTogglingStatus] = useState(false);

  const loadEmployees = useCallback(async () => {
    if (!token) return;
    try {
      const data = await apiClient.getEmployees(token);
      setEmployees(data);
      const nextDrafts: Record<string, EmployeeRole> = {};
      for (const emp of data) {
        nextDrafts[emp.employee_code] = emp.role;
      }
      setDraftRoles(nextDrafts);
      setErrorMessage(null);
    } catch (err) {
      setErrorMessage(
        err instanceof ApiError
          ? err.message
          : 'Failed to load staff directory. Verify backend connectivity',
      );
    } finally {
      setIsLoading(false);
    }
  }, [token]);

  useEffect(() => {
    void loadEmployees();
  }, [loadEmployees]);

  const filteredEmployees = useMemo(() => {
    const query = searchQuery.trim().toLowerCase();
    return employees.filter((emp) => {
      if (roleFilter !== 'ALL' && emp.role !== roleFilter) {
        return false;
      }
      if (!query) return true;
      return (
        emp.full_name.toLowerCase().includes(query) ||
        emp.email.toLowerCase().includes(query) ||
        emp.employee_code.toLowerCase().includes(query)
      );
    });
  }, [employees, searchQuery, roleFilter]);

  const activeCount = useMemo(
    () => employees.filter((e) => e.is_active).length,
    [employees],
  );

  const openAddModal = () => {
    setNewFullName('');
    setNewEmail('');
    setNewPassword('');
    setNewRole('FIELD_STAFF');
    setAddError(null);
    setIsAddOpen(true);
  };

  const handleCreateEmployee = async () => {
    if (!token) return;
    setAddError(null);

    const trimmedName = newFullName.trim();
    const trimmedEmail = newEmail.trim();
    if (!trimmedName) {
      setAddError('Full name is required');
      return;
    }
    if (!trimmedEmail || !trimmedEmail.includes('@')) {
      setAddError('Enter a valid company email address');
      return;
    }
    if (newPassword.length < 6) {
      setAddError('Temporary password must be at least 6 characters');
      return;
    }

    setIsCreating(true);
    try {
      const created = await apiClient.createEmployee(token, {
        full_name: trimmedName,
        email: trimmedEmail,
        password: newPassword,
        role: newRole,
        is_active: true,
      });
      setEmployees((prev) => [...prev, created]);
      setDraftRoles((prev) => ({
        ...prev,
        [created.employee_code]: created.role,
      }));
      setIsAddOpen(false);
      setFeedbackMessage(
        `Created ${created.employee_code} (${created.full_name}) as ${created.role}.`,
      );
    } catch (err) {
      setAddError(
        err instanceof ApiError ? err.message : 'Unable to create employee account',
      );
    } finally {
      setIsCreating(false);
    }
  };

  const handleSaveRole = async (emp: EmployeeOut) => {
    if (!token) return;
    const targetRole = draftRoles[emp.employee_code] ?? emp.role;
    if (targetRole === emp.role) return;

    setSavingRoleCode(emp.employee_code);
    setErrorMessage(null);
    setFeedbackMessage(null);
    try {
      const updated = await apiClient.updateEmployee(token, emp.employee_code, {
        role: targetRole,
      });
      setEmployees((prev) =>
        prev.map((row) =>
          row.employee_code === updated.employee_code ? updated : row,
        ),
      );
      setDraftRoles((prev) => ({
        ...prev,
        [updated.employee_code]: updated.role,
      }));
      setFeedbackMessage(
        `Updated ${updated.employee_code} role to ${updated.role}.`,
      );
    } catch (err) {
      setErrorMessage(
        err instanceof ApiError ? err.message : 'Unable to update employee role',
      );
      setDraftRoles((prev) => ({
        ...prev,
        [emp.employee_code]: emp.role,
      }));
    } finally {
      setSavingRoleCode(null);
    }
  };

  const handleConfirmToggleStatus = async () => {
    if (!token || !statusTarget) return;
    const nextActive = !statusTarget.is_active;

    setIsTogglingStatus(true);
    setErrorMessage(null);
    setFeedbackMessage(null);
    try {
      const updated = await apiClient.updateEmployee(
        token,
        statusTarget.employee_code,
        { is_active: nextActive },
      );
      setEmployees((prev) =>
        prev.map((row) =>
          row.employee_code === updated.employee_code ? updated : row,
        ),
      );
      setFeedbackMessage(
        `${updated.employee_code} is now ${updated.is_active ? 'Active' : 'Inactive'}.`,
      );
      setStatusTarget(null);
    } catch (err) {
      setErrorMessage(
        err instanceof ApiError
          ? err.message
          : 'Unable to update employee account status',
      );
      setStatusTarget(null);
    } finally {
      setIsTogglingStatus(false);
    }
  };

  return (
    <AppShell title="Employees & RBAC" defaultDrawerOpen={false}>
      {/* Top Toolbar */}
      <div className="bg-surface-panel border border-border-hairline rounded px-5 py-3.5 flex flex-wrap items-center justify-between gap-4">
        <div className="flex flex-wrap items-center gap-3">
          <div className="relative">
            <MagnifyingGlass
              size={14}
              weight="bold"
              className="absolute left-3 top-1/2 -translate-y-1/2 text-text-muted pointer-events-none"
              aria-hidden="true"
            />
            <input
              type="search"
              aria-label="Search employees by name, email, or ID"
              placeholder="Search name, email, or EMP ID..."
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              className="w-64 bg-surface-chrome border border-border-hairline rounded pl-8 pr-3 py-1.5 text-xs text-text-primary placeholder-text-muted focus:outline-none focus:border-accent-emerald"
            />
          </div>

          <select
            aria-label="Filter employees by role"
            value={roleFilter}
            onChange={(e) => setRoleFilter(e.target.value as RoleFilter)}
            className="bg-surface-chrome border border-border-hairline rounded px-3 py-1.5 font-mono text-xs text-text-primary focus:outline-none focus:border-accent-emerald"
          >
            <option value="ALL">All roles</option>
            {ALL_ROLES.map((role) => (
              <option key={role} value={role}>
                {role}
              </option>
            ))}
          </select>

          <span className="font-mono text-xs text-text-muted">
            {activeCount} / {employees.length} Active
          </span>
        </div>

        <Button variant="primary" size="sm" onClick={openAddModal}>
          <UserPlus size={14} weight="bold" aria-hidden="true" />
          <span>Add employee</span>
        </Button>
      </div>

      {errorMessage && (
        <div
          role="alert"
          className="bg-red-tint border border-accent-red rounded px-4 py-2.5 flex items-center gap-2.5 text-xs text-red-text"
        >
          <Warning size={16} weight="bold" className="shrink-0" aria-hidden="true" />
          <span>{errorMessage}</span>
        </div>
      )}

      {feedbackMessage && (
        <div
          role="status"
          className="bg-emerald-tint border border-accent-emerald rounded px-4 py-2.5 flex items-center gap-2.5 text-xs text-emerald-text"
        >
          <CheckCircle size={16} weight="bold" className="shrink-0" aria-hidden="true" />
          <span>{feedbackMessage}</span>
        </div>
      )}

      {/* Staff Directory Table */}
      <section
        aria-label="Staff Directory"
        className="bg-surface-panel border border-border-hairline rounded overflow-hidden"
      >
        <header className="px-5 py-3 border-b border-border-hairline bg-surface-chrome flex items-center justify-between">
          <h2 className="text-sm font-semibold text-text-primary">
            Staff Directory
          </h2>
          <span className="font-mono text-[11px] text-text-muted">
            RBAC ROSTER · SUPER_ADMIN ACCESS
          </span>
        </header>

        {isLoading && employees.length === 0 ? (
          <div className="p-5">
            <SkeletonPanel rows={5} />
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="border-b border-border-hairline bg-surface-chrome">
                  <th
                    scope="col"
                    className="px-5 py-2.5 text-[11px] font-semibold uppercase tracking-wider text-text-muted"
                  >
                    Employee
                  </th>
                  <th
                    scope="col"
                    className="px-4 py-2.5 text-[11px] font-semibold uppercase tracking-wider text-text-muted"
                  >
                    Email
                  </th>
                  <th
                    scope="col"
                    className="px-4 py-2.5 text-[11px] font-semibold uppercase tracking-wider text-text-muted"
                  >
                    Role
                  </th>
                  <th
                    scope="col"
                    className="px-4 py-2.5 text-[11px] font-semibold uppercase tracking-wider text-text-muted"
                  >
                    Status
                  </th>
                  <th
                    scope="col"
                    className="px-4 py-2.5 text-[11px] font-semibold uppercase tracking-wider text-text-muted"
                  >
                    Created / Last Active
                  </th>
                  <th
                    scope="col"
                    className="px-5 py-2.5 text-[11px] font-semibold uppercase tracking-wider text-text-muted text-right"
                  >
                    Access Controls
                  </th>
                </tr>
              </thead>
              <tbody className="divide-y divide-border-hairline text-xs">
                {filteredEmployees.length === 0 ? (
                  <tr>
                    <td
                      colSpan={6}
                      className="px-5 py-8 text-center text-text-muted"
                    >
                      No employee accounts match the current search or role filter.
                    </td>
                  </tr>
                ) : (
                  filteredEmployees.map((emp) => {
                    const isSelf =
                      currentEmployee?.employee_code === emp.employee_code;
                    const draftRole = draftRoles[emp.employee_code] ?? emp.role;
                    const roleChanged = draftRole !== emp.role;

                    return (
                      <tr
                        key={emp.employee_code}
                        className="hover:bg-surface-active transition-colors duration-100"
                      >
                        <td className="px-5 py-3 whitespace-nowrap">
                          <div className="flex items-center gap-2">
                            <span className="font-mono font-semibold text-text-secondary">
                              {emp.employee_code}
                            </span>
                            <span className="font-medium text-text-primary">
                              {emp.full_name}
                            </span>
                            {isSelf && (
                              <span className="px-1.5 py-0.5 rounded bg-surface-app border border-border-hairline font-mono text-[10px] text-text-muted">
                                Current session
                              </span>
                            )}
                          </div>
                        </td>

                        <td className="px-4 py-3 font-mono text-text-secondary whitespace-nowrap">
                          {emp.email}
                        </td>

                        <td className="px-4 py-3 whitespace-nowrap">
                          <Badge tone={roleBadgeTone(emp.role)}>{emp.role}</Badge>
                        </td>

                        <td className="px-4 py-3 whitespace-nowrap">
                          <Badge tone={emp.is_active ? 'emerald' : 'red'}>
                            {emp.is_active ? 'Active' : 'Inactive'}
                          </Badge>
                        </td>

                        <td className="px-4 py-3 font-mono text-text-muted whitespace-nowrap">
                          <div>Joined {formatDateYmd(emp.created_at)}</div>
                          <div className="text-[11px]">
                            Active {formatDateTime24(emp.last_active_at ?? emp.updated_at)}
                          </div>
                        </td>

                        <td className="px-5 py-3 text-right whitespace-nowrap">
                          <div className="inline-flex items-center justify-end gap-2">
                            <select
                              aria-label={`Change role for ${emp.employee_code}`}
                              disabled={isSelf || savingRoleCode === emp.employee_code}
                              value={draftRole}
                              onChange={(e) =>
                                setDraftRoles((prev) => ({
                                  ...prev,
                                  [emp.employee_code]: e.target.value as EmployeeRole,
                                }))
                              }
                              className="bg-surface-chrome border border-border-hairline rounded px-2 py-1 font-mono text-[11px] text-text-primary focus:outline-none focus:border-accent-emerald disabled:opacity-50 disabled:cursor-not-allowed"
                            >
                              {ALL_ROLES.map((role) => (
                                <option key={role} value={role}>
                                  {role}
                                </option>
                              ))}
                            </select>

                            {roleChanged && !isSelf && (
                              <Button
                                variant="primary"
                                size="sm"
                                isLoading={savingRoleCode === emp.employee_code}
                                loadingText="Saving"
                                onClick={() => void handleSaveRole(emp)}
                              >
                                Save role
                              </Button>
                            )}

                            <Button
                              variant={emp.is_active ? 'destructive' : 'secondary'}
                              size="sm"
                              disabled={isSelf}
                              title={
                                isSelf
                                  ? 'Signed-in SUPER_ADMIN cannot deactivate own account'
                                  : undefined
                              }
                              onClick={() => setStatusTarget(emp)}
                            >
                              {emp.is_active ? 'Deactivate' : 'Reactivate'}
                            </Button>
                          </div>
                        </td>
                      </tr>
                    );
                  })
                )}
              </tbody>
            </table>
          </div>
        )}
      </section>

      {/* Add Employee Modal */}
      <Modal
        isOpen={isAddOpen}
        title="Add employee"
        description="Provision an authenticated company operations account with an assigned RBAC role."
        actionLabel="Create employee"
        loadingLabel="Creating"
        actionVariant="primary"
        isLoading={isCreating}
        onConfirm={() => void handleCreateEmployee()}
        onCancel={() => setIsAddOpen(false)}
      >
        <div className="flex flex-col gap-3">
          {addError && (
            <div
              role="alert"
              className="bg-red-tint border border-accent-red rounded px-3 py-2 text-xs text-red-text"
            >
              {addError}
            </div>
          )}

          <div className="flex flex-col gap-1">
            <label
              htmlFor="emp-full-name"
              className="text-xs font-medium text-text-muted"
            >
              Full name
            </label>
            <input
              id="emp-full-name"
              type="text"
              value={newFullName}
              onChange={(e) => setNewFullName(e.target.value)}
              placeholder="Neha Kapoor"
              className="w-full bg-surface-chrome border border-border-hairline rounded px-3 py-2 text-xs text-text-primary placeholder-text-muted focus:outline-none focus:border-accent-emerald"
            />
          </div>

          <div className="flex flex-col gap-1">
            <label
              htmlFor="emp-email"
              className="text-xs font-medium text-text-muted"
            >
              Email
            </label>
            <input
              id="emp-email"
              type="email"
              value={newEmail}
              onChange={(e) => setNewEmail(e.target.value)}
              placeholder="neha.kapoor@smartbin.io"
              className="w-full bg-surface-chrome border border-border-hairline rounded px-3 py-2 font-mono text-xs text-text-primary placeholder-text-muted focus:outline-none focus:border-accent-emerald"
            />
          </div>

          <div className="flex flex-col gap-1">
            <label
              htmlFor="emp-temp-password"
              className="text-xs font-medium text-text-muted"
            >
              Temporary password
            </label>
            <input
              id="emp-temp-password"
              type="password"
              value={newPassword}
              onChange={(e) => setNewPassword(e.target.value)}
              placeholder="Minimum 6 characters"
              className="w-full bg-surface-chrome border border-border-hairline rounded px-3 py-2 font-mono text-xs text-text-primary placeholder-text-muted focus:outline-none focus:border-accent-emerald"
            />
          </div>

          <div className="flex flex-col gap-1">
            <label
              htmlFor="emp-role"
              className="text-xs font-medium text-text-muted"
            >
              Role
            </label>
            <select
              id="emp-role"
              value={newRole}
              onChange={(e) => setNewRole(e.target.value as EmployeeRole)}
              className="w-full bg-surface-chrome border border-border-hairline rounded px-3 py-2 font-mono text-xs text-text-primary focus:outline-none focus:border-accent-emerald"
            >
              {ALL_ROLES.map((role) => (
                <option key={role} value={role}>
                  {role}
                </option>
              ))}
            </select>
          </div>
        </div>
      </Modal>

      {/* Deactivate / Reactivate Confirmation Modal */}
      <Modal
        isOpen={statusTarget !== null}
        title={
          statusTarget?.is_active
            ? `Deactivate ${statusTarget.employee_code}`
            : `Reactivate ${statusTarget?.employee_code ?? ''}`
        }
        description={
          statusTarget?.is_active
            ? `${statusTarget.full_name} (${statusTarget.email}) will immediately lose API and dashboard access.`
            : `${statusTarget?.full_name ?? ''} (${statusTarget?.email ?? ''}) will regain access with role ${statusTarget?.role ?? ''}.`
        }
        actionLabel={statusTarget?.is_active ? 'Deactivate' : 'Reactivate'}
        loadingLabel={statusTarget?.is_active ? 'Deactivating' : 'Reactivating'}
        actionVariant={statusTarget?.is_active ? 'destructive' : 'primary'}
        isLoading={isTogglingStatus}
        onConfirm={() => void handleConfirmToggleStatus()}
        onCancel={() => setStatusTarget(null)}
      />
    </AppShell>
  );
}
