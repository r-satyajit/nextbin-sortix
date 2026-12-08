import { useCallback, useEffect, useState, type FormEvent } from 'react';
import { useNavigate } from 'react-router-dom';
import { ApiError, apiClient } from '../api/client';
import {
  PERMISSIONS_SNAPSHOT_ROWS,
  ROLE_OPERATIONAL_META,
  hasRoleAccess,
} from '../auth/rbac';
import { AppShell } from '../components/layout/AppShell';
import { Badge, roleBadgeTone } from '../components/ui/Badge';
import { Button } from '../components/ui/Button';
import { SkeletonPanel } from '../components/ui/Skeleton';
import { useAuth } from '../context/AuthContext';
import type { AuditLogOut } from '../types/api';

function getInitials(fullName: string): string {
  const parts = fullName.trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return 'OP';
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return `${parts[0][0]}${parts[parts.length - 1][0]}`.toUpperCase();
}

function formatDateYmd(iso: string): string {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return iso;
  return date.toISOString().slice(0, 10);
}

function formatDateTime24(iso: string): string {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return iso;
  const ymd = date.toISOString().slice(0, 10);
  const hms = date.toTimeString().slice(0, 8);
  return `${ymd} ${hms}`;
}

export function ProfilePage() {
  const { token, employee, signOut } = useAuth();
  const navigate = useNavigate();

  const [actions, setActions] = useState<AuditLogOut[]>([]);
  const [isLoadingActions, setIsLoadingActions] = useState(true);
  const [actionsError, setActionsError] = useState<string | null>(null);

  const [currentPassword, setCurrentPassword] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [pwError, setPwError] = useState<string | null>(null);
  const [pwSuccess, setPwSuccess] = useState<string | null>(null);
  const [isUpdatingPw, setIsUpdatingPw] = useState(false);

  const loadActions = useCallback(async () => {
    if (!token) return;
    setIsLoadingActions(true);
    try {
      const data = await apiClient.getMyActions(token, 10);
      setActions(data);
      setActionsError(null);
    } catch (err) {
      setActionsError(
        err instanceof ApiError
          ? err.message
          : 'Unable to load personal audit log history',
      );
    } finally {
      setIsLoadingActions(false);
    }
  }, [token]);

  useEffect(() => {
    void loadActions();
  }, [loadActions]);

  const handleSignOut = async () => {
    await signOut();
    navigate('/login', { replace: true });
  };

  const handlePasswordSubmit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setPwError(null);
    setPwSuccess(null);

    if (!currentPassword) {
      setPwError('Enter your current password');
      return;
    }
    if (newPassword.length < 12) {
      setPwError('New password must be at least 12 characters');
      return;
    }
    if (newPassword !== confirmPassword) {
      setPwError('New password and confirmation do not match');
      return;
    }
    if (!token) return;

    setIsUpdatingPw(true);
    try {
      const res = await apiClient.updatePassword(token, currentPassword, newPassword);
      setCurrentPassword('');
      setNewPassword('');
      setConfirmPassword('');
      setPwSuccess(res.detail || 'Password updated');
      void loadActions();
    } catch (err) {
      if (err instanceof ApiError) {
        setPwError(err.message);
      } else {
        setPwError('Unable to update password. Retry shortly');
      }
    } finally {
      setIsUpdatingPw(false);
    }
  };

  if (!employee) {
    return (
      <AppShell title="Employee Profile" defaultDrawerOpen={false}>
        <SkeletonPanel rows={4} />
      </AppShell>
    );
  }

  const roleMeta = ROLE_OPERATIONAL_META[employee.role];

  return (
    <AppShell title="Employee Profile" defaultDrawerOpen={false}>
      {/* TOP IDENTITY HEADER CARD */}
      <section
        aria-label="Employee Identity"
        className="bg-surface-panel border border-border-hairline rounded px-5 py-4 flex flex-wrap items-center justify-between gap-4"
      >
        <div className="flex items-center gap-4 min-w-0">
          <div className="w-12 h-12 shrink-0 rounded bg-surface-active border border-border-hairline flex items-center justify-center font-mono text-base font-semibold text-text-primary">
            {getInitials(employee.full_name)}
          </div>

          <div className="flex flex-col gap-1 min-w-0">
            <div className="flex flex-wrap items-center gap-2.5">
              <h2 className="text-base font-semibold text-text-primary whitespace-nowrap">
                {employee.full_name}
              </h2>
              <span className="font-mono text-xs text-text-secondary whitespace-nowrap">
                {employee.employee_code}
              </span>
              <Badge tone={roleBadgeTone(employee.role)}>{employee.role}</Badge>
              <Badge tone={employee.is_active ? 'emerald' : 'red'}>
                {employee.is_active ? 'ACTIVE' : 'INACTIVE'}
              </Badge>
            </div>
            <span className="text-xs text-text-muted">
              {roleMeta.department} · {roleMeta.assignedZone}
            </span>
          </div>
        </div>

        <Button variant="secondary" size="sm" onClick={() => void handleSignOut()}>
          Sign out
        </Button>
      </section>

      {/* MIDDLE 2-COLUMN GRID (50% / 50%) */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-5 items-stretch">
        {/* Left Card: Employment Details */}
        <section
          aria-label="Employment Details"
          className="bg-surface-panel border border-border-hairline rounded flex flex-col"
        >
          <header className="px-5 py-3 border-b border-border-hairline">
            <h2 className="text-sm font-semibold text-text-primary">Employment Details</h2>
          </header>

          <dl className="divide-y divide-border-hairline text-xs flex-1">
            <div className="px-5 py-2.5 flex items-center justify-between gap-4">
              <dt className="text-text-muted">Employee ID</dt>
              <dd className="font-mono font-medium text-text-primary text-right">
                {employee.employee_code}
              </dd>
            </div>
            <div className="px-5 py-2.5 flex items-center justify-between gap-4">
              <dt className="text-text-muted">Department</dt>
              <dd className="font-medium text-text-primary text-right">{roleMeta.department}</dd>
            </div>
            <div className="px-5 py-2.5 flex items-center justify-between gap-4">
              <dt className="text-text-muted">Assigned Zone</dt>
              <dd className="font-medium text-text-primary text-right">{roleMeta.assignedZone}</dd>
            </div>
            <div className="px-5 py-2.5 flex items-center justify-between gap-4">
              <dt className="text-text-muted">Work Shift</dt>
              <dd className="font-mono text-text-primary text-right">{roleMeta.workShift}</dd>
            </div>
            <div className="px-5 py-2.5 flex items-center justify-between gap-4">
              <dt className="text-text-muted">Email</dt>
              <dd className="font-mono text-text-primary text-right">{employee.email}</dd>
            </div>
            <div className="px-5 py-2.5 flex items-center justify-between gap-4">
              <dt className="text-text-muted">Reporting Manager</dt>
              <dd className="font-medium text-text-primary text-right">
                {roleMeta.reportingManager}
              </dd>
            </div>
            <div className="px-5 py-2.5 flex items-center justify-between gap-4">
              <dt className="text-text-muted">Date Joined</dt>
              <dd className="font-mono text-text-primary text-right">
                {formatDateYmd(employee.created_at)}
              </dd>
            </div>
          </dl>
        </section>

        {/* Right Card: Permissions Snapshot (plain text Allowed / Restricted) */}
        <section
          aria-label="Permissions Snapshot"
          className="bg-surface-panel border border-border-hairline rounded flex flex-col"
        >
          <header className="px-5 py-3 border-b border-border-hairline flex items-center justify-between">
            <h2 className="text-sm font-semibold text-text-primary">Permissions Snapshot</h2>
            <span className="font-mono text-[11px] text-text-muted">READ ONLY</span>
          </header>

          <table className="w-full text-left border-collapse flex-1">
            <thead>
              <tr className="border-b border-border-hairline bg-surface-chrome">
                <th
                  scope="col"
                  className="px-5 py-2 text-[11px] font-semibold uppercase tracking-wider text-text-muted"
                >
                  Module / Control
                </th>
                <th
                  scope="col"
                  className="px-5 py-2 text-[11px] font-semibold uppercase tracking-wider text-text-muted text-right"
                >
                  Access
                </th>
              </tr>
            </thead>
            <tbody className="divide-y divide-border-hairline text-xs">
              {PERMISSIONS_SNAPSHOT_ROWS.map((row) => {
                const allowed = hasRoleAccess(employee.role, row.allowedRoles);
                return (
                  <tr key={row.label}>
                    <td className="px-5 py-2 text-text-primary">{row.label}</td>
                    <td
                      className={[
                        'px-5 py-2 font-mono font-medium text-right',
                        allowed ? 'text-accent-emerald' : 'text-text-muted',
                      ].join(' ')}
                    >
                      {allowed ? 'Allowed' : 'Restricted'}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </section>
      </div>

      {/* BOTTOM 2-COLUMN GRID (65% left / 35% right) */}
      <div className="grid grid-cols-1 lg:grid-cols-[65fr_35fr] gap-5 items-stretch">
        {/* Left Card: My Recent Actions */}
        <section
          aria-label="My Recent Actions"
          className="bg-surface-panel border border-border-hairline rounded flex flex-col overflow-hidden"
        >
          <header className="px-5 py-3 border-b border-border-hairline flex items-center justify-between gap-4">
            <h2 className="text-sm font-semibold text-text-primary">My Recent Actions</h2>
            <span className="font-mono text-xs text-text-muted">
              {employee.employee_code} · Last 10
            </span>
          </header>

          {actionsError && (
            <div className="px-5 py-3 text-xs text-red-text bg-red-tint border-b border-accent-red">
              {actionsError}
            </div>
          )}

          {isLoadingActions ? (
            <div className="p-4">
              <SkeletonPanel rows={5} />
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse">
                <thead>
                  <tr className="border-b border-border-hairline bg-surface-chrome">
                    <th
                      scope="col"
                      className="px-5 py-2 text-[11px] font-semibold uppercase tracking-wider text-text-muted"
                    >
                      Timestamp
                    </th>
                    <th
                      scope="col"
                      className="px-4 py-2 text-[11px] font-semibold uppercase tracking-wider text-text-muted"
                    >
                      Action
                    </th>
                    <th
                      scope="col"
                      className="px-5 py-2 text-[11px] font-semibold uppercase tracking-wider text-text-muted text-right"
                    >
                      Target
                    </th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-border-hairline text-xs">
                  {actions.length === 0 ? (
                    <tr>
                      <td colSpan={3} className="px-5 py-6 text-text-muted text-center">
                        No audit actions recorded for {employee.employee_code} yet.
                      </td>
                    </tr>
                  ) : (
                    actions.map((entry) => (
                      <tr
                        key={entry.id}
                        className="hover:bg-surface-active transition-colors duration-100"
                      >
                        <td className="px-5 py-2 font-mono text-text-secondary whitespace-nowrap">
                          {formatDateTime24(entry.created_at)}
                        </td>
                        <td className="px-4 py-2 text-text-primary">
                          {entry.action.replace(/_/g, ' ')}
                        </td>
                        <td className="px-5 py-2 font-mono text-text-secondary text-right whitespace-nowrap">
                          {entry.target_id}
                        </td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>
          )}
        </section>

        {/* Right Card: Change Password */}
        <section
          aria-label="Change Password"
          className="bg-surface-panel border border-border-hairline rounded flex flex-col justify-between"
        >
          <form
            className="flex-1 flex flex-col justify-between"
            onSubmit={(e) => void handlePasswordSubmit(e)}
          >
            <div>
              <header className="px-5 py-3 border-b border-border-hairline">
                <h2 className="text-sm font-semibold text-text-primary">Change Password</h2>
              </header>

              <div className="p-5 flex flex-col gap-4">
                <div className="flex flex-col gap-1.5">
                  <label
                    htmlFor="current-password"
                    className="text-xs font-medium text-text-muted"
                  >
                    Current Password
                  </label>
                  <input
                    id="current-password"
                    type="password"
                    value={currentPassword}
                    onChange={(e) => setCurrentPassword(e.target.value)}
                    placeholder="••••••••••••"
                    autoComplete="current-password"
                    disabled={isUpdatingPw}
                    className="w-full bg-surface-chrome border border-border-hairline rounded px-3 py-2 text-xs text-text-primary placeholder-text-muted focus:outline-none focus:border-accent-emerald"
                  />
                </div>

                <div className="flex flex-col gap-1.5">
                  <label htmlFor="new-password" className="text-xs font-medium text-text-muted">
                    New Password
                  </label>
                  <input
                    id="new-password"
                    type="password"
                    value={newPassword}
                    onChange={(e) => setNewPassword(e.target.value)}
                    placeholder="Minimum 12 characters"
                    autoComplete="new-password"
                    disabled={isUpdatingPw}
                    className="w-full bg-surface-chrome border border-border-hairline rounded px-3 py-2 text-xs text-text-primary placeholder-text-muted focus:outline-none focus:border-accent-emerald"
                  />
                </div>

                <div className="flex flex-col gap-1.5">
                  <label
                    htmlFor="confirm-password"
                    className="text-xs font-medium text-text-muted"
                  >
                    Confirm New Password
                  </label>
                  <input
                    id="confirm-password"
                    type="password"
                    value={confirmPassword}
                    onChange={(e) => setConfirmPassword(e.target.value)}
                    placeholder="Re-enter new password"
                    autoComplete="new-password"
                    disabled={isUpdatingPw}
                    className="w-full bg-surface-chrome border border-border-hairline rounded px-3 py-2 text-xs text-text-primary placeholder-text-muted focus:outline-none focus:border-accent-emerald"
                  />
                </div>

                {pwError && (
                  <div
                    role="alert"
                    className="px-3 py-2 rounded bg-red-tint border border-accent-red text-xs text-red-text font-medium"
                  >
                    {pwError}
                  </div>
                )}

                {pwSuccess && (
                  <div
                    role="status"
                    className="px-3 py-2 rounded bg-emerald-tint border border-accent-emerald text-xs text-emerald-text font-medium"
                  >
                    {pwSuccess}
                  </div>
                )}
              </div>
            </div>

            <div className="px-5 py-4 border-t border-border-hairline">
              <Button
                type="submit"
                variant="primary"
                isLoading={isUpdatingPw}
                loadingText="Updating"
                className="w-full"
              >
                Update password
              </Button>
            </div>
          </form>
        </section>
      </div>
    </AppShell>
  );
}
