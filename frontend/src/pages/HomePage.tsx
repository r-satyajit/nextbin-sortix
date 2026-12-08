import { useCallback, useEffect, useMemo, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { ArrowRight, ListChecks, Warning } from '@phosphor-icons/react';
import { ApiError, apiClient } from '../api/client';
import { MODULE_NAV_ITEMS, ROLE_OPERATIONAL_META } from '../auth/rbac';
import { AppShell } from '../components/layout/AppShell';
import { Badge, binStateTone } from '../components/ui/Badge';
import { Button } from '../components/ui/Button';
import { SkeletonKpiStrip, SkeletonPanel } from '../components/ui/Skeleton';
import { useAuth } from '../context/AuthContext';
import { useTelemetry } from '../context/TelemetryContext';
import type { AuditLogOut, DashboardSummaryResponse, EmployeeRole } from '../types/api';

interface KpiCard {
  label: string;
  value: string;
  subtext: string;
  monoValue?: boolean;
}

interface AttentionItem {
  id: string;
  severity: 'critical' | 'warning' | 'info';
  badgeText?: string;
  text: string;
  actionLabel: string;
  actionVariant: 'primary' | 'secondary' | 'destructive';
  targetPath: string;
}

function formatInr(amount: number): string {
  return `₹${amount.toLocaleString('en-IN', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  })}`;
}

function formatTime24(iso: string): string {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return iso;
  return date.toLocaleTimeString('en-GB', {
    hour12: false,
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
  });
}

function formatAuditSummary(entry: AuditLogOut): string {
  const details = entry.details_json || {};
  switch (entry.action) {
    case 'EMPLOYEE_LOGIN':
      return `Signed in (${String(details.role ?? 'STAFF')})`;
    case 'EMPLOYEE_LOGOUT':
      return 'Signed out of operations session';
    case 'PASSWORD_UPDATED':
      return 'Updated account password';
    case 'BIN_POWER_OFF':
      return 'Powered bin off manually';
    case 'BIN_POWER_ON':
      return 'Restored bin power';
    case 'BIN_SERVICE_UNLOCK':
      return 'Unlocked bin chassis for service';
    case 'BIN_BAG_RESET':
      return 'Reset compartment liner fill to 0%';
    case 'BIN_LOCK_RESTORED':
      return 'Locked chassis and restored ACTIVE';
    case 'BIN_FULL_SHUTDOWN':
      return 'Triggered 100% overflow auto-shutdown';
    case 'DISPUTE_APPROVED':
      return 'Approved AI classification dispute';
    case 'DISPUTE_REJECTED':
      return 'Rejected AI classification dispute';
    case 'RATE_CARD_UPDATED':
      return 'Updated scrap rate card values';
    case 'TIER_RULES_UPDATED':
      return 'Updated customer tier split rules';
    default:
      return entry.action.replace(/_/g, ' ').toLowerCase();
  }
}

function buildRoleKpis(
  role: EmployeeRole,
  summary: DashboardSummaryResponse,
): KpiCard[] {
  const { fleet, primary_bin } = summary;
  const purityPct = `${(summary.average_purity_rate * 100).toFixed(1)}%`;

  switch (role) {
    case 'SUPER_ADMIN':
      return [
        {
          label: 'Active Bins',
          value: `${fleet.active_bins} / ${fleet.total_bins}`,
          subtext: primary_bin ? `${primary_bin.bin_code} ${primary_bin.state}` : 'No bins registered',
          monoValue: true,
        },
        {
          label: 'Locked Bins',
          value: String(fleet.full_shutdown_bins),
          subtext:
            fleet.full_shutdown_bins > 0 ? 'Requires bag swap' : 'No safety lockouts',
          monoValue: true,
        },
        {
          label: 'Open Disputes',
          value: String(summary.pending_disputes_count),
          subtext:
            summary.pending_disputes_count > 0 ? 'Awaiting AI review' : 'Queue clear',
          monoValue: true,
        },
        {
          label: 'Maintenance Fund',
          value: formatInr(summary.total_maintenance_pool_inr),
          subtext: 'Accumulated reserve',
          monoValue: true,
        },
      ];

    case 'FIELD_STAFF':
      return [
        {
          label: 'Active Bins',
          value: `${fleet.active_bins} / ${fleet.total_bins}`,
          subtext: primary_bin ? `${primary_bin.bin_code} online` : 'Fleet standby',
          monoValue: true,
        },
        {
          label: 'Locked Bins',
          value: String(fleet.full_shutdown_bins),
          subtext:
            fleet.full_shutdown_bins > 0 ? '100% overflow shutdown' : 'No safety lockouts',
          monoValue: true,
        },
        {
          label: 'Service Unlocked',
          value: String(fleet.service_unlocked_bins),
          subtext: `${fleet.manually_off_bins} manually off`,
          monoValue: true,
        },
        {
          label: 'Total Disposals',
          value: String(summary.total_disposals),
          subtext: 'Logged across fleet',
          monoValue: true,
        },
      ];

    case 'AI_REVIEWER':
      return [
        {
          label: 'Open Disputes',
          value: String(summary.pending_disputes_count),
          subtext:
            summary.pending_disputes_count > 0 ? 'Pending QA decision' : 'All claims resolved',
          monoValue: true,
        },
        {
          label: 'Total Disposals',
          value: String(summary.total_disposals),
          subtext: 'Classified drops',
          monoValue: true,
        },
        {
          label: 'Avg Purity Rate',
          value: purityPct,
          subtext: 'Across active app users',
          monoValue: true,
        },
        {
          label: 'Active Bins',
          value: `${fleet.active_bins} / ${fleet.total_bins}`,
          subtext: primary_bin ? `${primary_bin.bin_code} telemetry live` : 'Fleet standby',
          monoValue: true,
        },
      ];

    case 'FINANCE_MANAGER':
      return [
        {
          label: 'Maintenance Fund',
          value: formatInr(summary.total_maintenance_pool_inr),
          subtext: 'Platform reserve pool',
          monoValue: true,
        },
        {
          label: 'User Payouts',
          value: formatInr(summary.total_user_payout_inr),
          subtext: 'Credited to app wallets',
          monoValue: true,
        },
        {
          label: 'Total Disposals',
          value: String(summary.total_disposals),
          subtext: 'Settled ledger events',
          monoValue: true,
        },
        {
          label: 'Avg Purity Rate',
          value: purityPct,
          subtext: 'Drives GOLD / SILVER splits',
          monoValue: true,
        },
      ];
  }
}

export function HomePage() {
  const { token, employee, hasRole } = useAuth();
  const { bins, criticalAlerts, subscribe } = useTelemetry();
  const navigate = useNavigate();

  const [summary, setSummary] = useState<DashboardSummaryResponse | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  const loadSummary = useCallback(async () => {
    if (!token) return;
    try {
      const data = await apiClient.getDashboardSummary(token);
      setSummary(data);
      setErrorMessage(null);
    } catch (err) {
      setErrorMessage(
        err instanceof ApiError
          ? err.message
          : 'Failed to load dashboard summary. Verify backend connectivity',
      );
    } finally {
      setIsLoading(false);
    }
  }, [token]);

  useEffect(() => {
    void loadSummary();
  }, [loadSummary]);

  useEffect(() => {
    return subscribe((event) => {
      if (
        event.event === 'bin.telemetry_updated' ||
        event.event === 'bin.state_changed' ||
        event.event === 'disposal.logged' ||
        event.event === 'dispute.updated' ||
        event.event === 'economics.updated'
      ) {
        void loadSummary();
      }
    });
  }, [subscribe, loadSummary]);

  const roleMeta = employee ? ROLE_OPERATIONAL_META[employee.role] : null;
  const kpiCards = useMemo(() => {
    if (!employee || !summary) return [];
    return buildRoleKpis(employee.role, summary);
  }, [employee, summary]);

  const livePrimaryBin = useMemo(() => {
    const fromWs = bins.find((b) => b.bin_code === 'BIN-01') ?? bins[0];
    if (fromWs) return fromWs;
    return summary?.primary_bin ?? null;
  }, [bins, summary]);

  const canControl = hasRole(['SUPER_ADMIN', 'FIELD_STAFF']);
  const canReviewDisputes = hasRole(['SUPER_ADMIN', 'AI_REVIEWER']);
  const visibleQuickModules = MODULE_NAV_ITEMS.filter((item) => hasRole(item.allowedRoles));

  const attentionQueue = useMemo<AttentionItem[]>(() => {
    const items: AttentionItem[] = [];

    for (const alert of criticalAlerts) {
      if (alert.severity === 'critical') {
        items.push({
          id: alert.id,
          severity: 'critical',
          badgeText: 'LOCKED 100%',
          text: alert.message,
          actionLabel: canControl ? 'Unlock bin' : 'Inspect bin',
          actionVariant: canControl ? 'destructive' : 'secondary',
          targetPath: alert.targetPath,
        });
      } else {
        items.push({
          id: alert.id,
          severity: 'warning',
          badgeText: 'WARNING',
          text: alert.message,
          actionLabel: 'Inspect bin',
          actionVariant: 'primary',
          targetPath: alert.targetPath,
        });
      }
    }

    if (summary && summary.pending_disputes_count > 0 && canReviewDisputes) {
      items.push({
        id: 'pending-disputes',
        severity: 'info',
        text: `${summary.pending_disputes_count} AI classification disputes waiting for review`,
        actionLabel: 'Review disputes',
        actionVariant: 'secondary',
        targetPath: '/disputes',
      });
    }

    if (summary && summary.fleet.manually_off_bins > 0 && canControl) {
      items.push({
        id: 'manual-off-bins',
        severity: 'info',
        badgeText: 'MANUALLY OFF',
        text: `${summary.fleet.manually_off_bins} bin powered off manually`,
        actionLabel: 'Power on',
        actionVariant: 'secondary',
        targetPath: '/control',
      });
    }

    return items;
  }, [criticalAlerts, summary, canControl, canReviewDisputes]);

  const fillBars = useMemo(() => {
    if (!livePrimaryBin) return [];
    return [
      {
        label: 'Biodegradable',
        value: livePrimaryBin.fill_biodegradable,
        barClass: 'bg-accent-emerald',
      },
      {
        label: 'Non-Biodegradable',
        value: livePrimaryBin.fill_non_biodegradable,
        barClass: 'bg-accent-blue',
      },
      {
        label: 'Metal',
        value: livePrimaryBin.fill_metal,
        barClass: 'bg-accent-amber',
      },
      {
        label: 'Non-Segregatable',
        value: livePrimaryBin.fill_non_segregatable,
        barClass: 'bg-accent-red',
      },
    ];
  }, [livePrimaryBin]);

  return (
    <AppShell
      title="Operations Home"
      defaultDrawerOpen={true}
      pendingDisputesCount={summary?.pending_disputes_count}
    >
      {/* Identity & Shift Header */}
      {employee && roleMeta && (
        <section
          aria-label="Operator Shift Header"
          className="bg-surface-panel border border-border-hairline rounded px-4 py-3 flex flex-wrap items-center justify-between gap-3"
        >
          <div className="flex flex-wrap items-center gap-2.5 min-w-0">
            <span className="text-sm font-semibold text-text-primary">{employee.full_name}</span>
            <span className="font-mono text-xs text-text-muted">{employee.employee_code}</span>
            <Badge tone="slate">{employee.role}</Badge>
            <span className="text-xs text-text-secondary hidden md:inline">
              {roleMeta.shiftHeadline}
            </span>
          </div>
          <div className="flex items-center gap-3">
            <span className="font-mono text-xs text-text-muted">Shift {roleMeta.workShift}</span>
            <Button variant="secondary" size="sm" onClick={() => navigate('/profile')}>
              View profile
            </Button>
          </div>
        </section>
      )}

      {errorMessage && (
        <div
          role="alert"
          className="bg-red-tint border border-accent-red rounded px-4 py-2.5 flex items-center justify-between gap-4 text-xs text-red-text"
        >
          <span>{errorMessage}</span>
          <Button variant="secondary" size="sm" onClick={() => void loadSummary()}>
            Retry fetch
          </Button>
        </div>
      )}

      {/* 1. Unified 4-Card KPI Metric Strip */}
      <section aria-label="Key operational metrics">
        {isLoading && !summary ? (
          <SkeletonKpiStrip columns={4} />
        ) : (
          <div className="bg-surface-panel border border-border-hairline rounded grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 divide-y sm:divide-y-0 sm:divide-x divide-border-hairline">
            {kpiCards.map((card) => (
              <div key={card.label} className="px-5 py-4 flex flex-col gap-1">
                <span className="text-[11px] font-semibold uppercase tracking-wider text-text-muted">
                  {card.label}
                </span>
                <span
                  className={[
                    'text-2xl font-semibold text-text-primary leading-tight',
                    card.monoValue ? 'font-mono' : '',
                  ].join(' ')}
                >
                  {card.value}
                </span>
                <span className="text-xs text-text-secondary">{card.subtext}</span>
              </div>
            ))}
          </div>
        )}
      </section>

      {/* 2. Needs Attention Queue */}
      {isLoading && !summary ? (
        <SkeletonPanel rows={2} />
      ) : (
        <section
          aria-labelledby="needs-attention-heading"
          className="bg-surface-panel border border-border-hairline rounded overflow-hidden"
        >
          <header className="px-4 py-2.5 border-b border-border-hairline flex items-center gap-2">
            <h2 id="needs-attention-heading" className="text-sm font-semibold text-text-primary">
              Needs Attention
            </h2>
            <span className="px-1.5 py-0.5 rounded bg-surface-active border border-border-hairline font-mono text-xs font-medium text-text-secondary">
              {attentionQueue.length}
            </span>
          </header>

          {attentionQueue.length === 0 ? (
            <div className="px-4 py-4 text-xs text-text-muted">
              All monitored bins and queues are operating within normal thresholds.
            </div>
          ) : (
            <div className="divide-y divide-border-hairline">
              {attentionQueue.map((item) => (
                <div
                  key={item.id}
                  className="px-4 py-3 flex flex-wrap sm:flex-nowrap items-center justify-between gap-4"
                >
                  <div className="flex items-center gap-3 min-w-0">
                    {item.severity === 'info' ? (
                      <ListChecks
                        size={18}
                        weight="regular"
                        className="text-text-muted shrink-0"
                        aria-hidden="true"
                      />
                    ) : (
                      <Warning
                        size={18}
                        weight="bold"
                        className={
                          item.severity === 'critical'
                            ? 'text-accent-red shrink-0'
                            : 'text-accent-amber shrink-0'
                        }
                        aria-hidden="true"
                      />
                    )}
                    <p className="text-sm text-text-primary">{item.text}</p>
                    {item.badgeText && (
                      <Badge tone={item.severity === 'critical' ? 'red' : item.severity === 'warning' ? 'amber' : 'slate'}>
                        {item.badgeText}
                      </Badge>
                    )}
                  </div>
                  <Button
                    variant={item.actionVariant}
                    size="sm"
                    onClick={() => navigate(item.targetPath)}
                  >
                    {item.actionLabel}
                  </Button>
                </div>
              ))}
            </div>
          )}
        </section>
      )}

      {/* 3. Bottom Two-Column Grid (45% left / 55% right) */}
      <section
        aria-label="Bin telemetry, quick access, and activity log"
        className="grid grid-cols-1 lg:grid-cols-[45fr_55fr] gap-4 items-stretch"
      >
        {/* Left Column: Primary Bin Fill Levels + Role-Filtered Quick-Access Links */}
        <div className="flex flex-col gap-4">
          <div className="bg-surface-panel border border-border-hairline rounded flex flex-col">
            <header className="px-4 py-2.5 border-b border-border-hairline flex items-center justify-between gap-4">
              <div className="flex items-center gap-2">
                <h2 className="text-sm font-semibold text-text-primary">
                  <span className="font-mono">{livePrimaryBin?.bin_code ?? 'BIN-01'}</span> Fill
                  Levels
                </h2>
                {livePrimaryBin && (
                  <Badge tone={binStateTone(livePrimaryBin.state)}>{livePrimaryBin.state}</Badge>
                )}
              </div>
              <span className="text-xs text-text-muted">
                {livePrimaryBin?.zone ?? 'Zone A'}
              </span>
            </header>

            <div className="p-4 flex-1 flex flex-col justify-between gap-4">
              {isLoading && !livePrimaryBin ? (
                <SkeletonPanel rows={4} />
              ) : (
                fillBars.map((bar) => {
                  const pct = Math.max(0, Math.min(100, bar.value));
                  const textColorClass =
                    pct >= 100
                      ? 'text-red-text font-semibold'
                      : pct >= 80
                        ? 'text-amber-text font-semibold'
                        : 'text-text-secondary font-medium';
                  return (
                    <div key={bar.label} className="flex flex-col gap-1.5">
                      <div className="flex items-center justify-between text-sm">
                        <span className="text-text-primary font-medium">{bar.label}</span>
                        <span className={`font-mono text-xs ${textColorClass}`}>
                          {Math.round(bar.value)}%
                        </span>
                      </div>
                      <div className="w-full h-2 rounded-sm bg-bar-track overflow-hidden">
                        <div
                          className={`h-full rounded-sm ${bar.barClass}`}
                          style={{ width: `${pct}%` }}
                        />
                      </div>
                    </div>
                  );
                })
              )}
            </div>
          </div>

          {/* Quick-Access Module Links (strictly role-filtered) */}
          <div className="bg-surface-panel border border-border-hairline rounded overflow-hidden">
            <header className="px-4 py-2.5 border-b border-border-hairline flex items-center justify-between">
              <h2 className="text-sm font-semibold text-text-primary">Quick-Access Modules</h2>
              <span className="font-mono text-[11px] text-text-muted">
                {visibleQuickModules.length} PERMITTED
              </span>
            </header>
            <div className="divide-y divide-border-hairline">
              {visibleQuickModules.map((mod) => (
                <button
                  key={mod.id}
                  type="button"
                  onClick={() => navigate(mod.path)}
                  className="w-full px-4 py-2.5 flex items-center justify-between gap-3 text-left hover:bg-surface-active transition-colors duration-100 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-accent-emerald"
                >
                  <div className="flex flex-col gap-0.5 min-w-0">
                    <span className="text-xs font-semibold text-text-primary">{mod.label}</span>
                    <span className="text-[11px] text-text-muted truncate">{mod.description}</span>
                  </div>
                  <ArrowRight size={14} weight="bold" className="text-text-muted shrink-0" aria-hidden="true" />
                </button>
              ))}
            </div>
          </div>
        </div>

        {/* Right Column: Recent Activity Table */}
        <div className="bg-surface-panel border border-border-hairline rounded flex flex-col overflow-hidden">
          <header className="px-4 py-2.5 border-b border-border-hairline flex items-center justify-between gap-4">
            <h2 className="text-sm font-semibold text-text-primary">Recent Activity</h2>
            <span className="font-mono text-[11px] text-text-muted">24H AUDIT</span>
          </header>

          {isLoading && !summary ? (
            <div className="p-4">
              <SkeletonPanel rows={6} />
            </div>
          ) : (
            <div className="flex-1 overflow-x-auto">
              <table className="w-full text-left border-collapse">
                <thead>
                  <tr className="border-b border-border-hairline bg-surface-app">
                    <th
                      scope="col"
                      className="px-4 py-2 text-[11px] font-semibold uppercase tracking-wider text-text-muted"
                    >
                      Time
                    </th>
                    <th
                      scope="col"
                      className="px-4 py-2 text-[11px] font-semibold uppercase tracking-wider text-text-muted"
                    >
                      Staff
                    </th>
                    <th
                      scope="col"
                      className="px-4 py-2 text-[11px] font-semibold uppercase tracking-wider text-text-muted"
                    >
                      Action
                    </th>
                    <th
                      scope="col"
                      className="px-4 py-2 text-[11px] font-semibold uppercase tracking-wider text-text-muted text-right"
                    >
                      Target
                    </th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-border-hairline">
                  {(summary?.recent_audit_logs ?? []).length === 0 ? (
                    <tr>
                      <td colSpan={4} className="px-4 py-6 text-xs text-text-muted text-center">
                        No recent system audit entries.
                      </td>
                    </tr>
                  ) : (
                    (summary?.recent_audit_logs ?? []).map((entry) => (
                      <tr
                        key={entry.id}
                        className="hover:bg-surface-active transition-colors duration-100"
                      >
                        <td className="px-4 py-2.5 font-mono text-xs text-text-muted whitespace-nowrap">
                          {formatTime24(entry.created_at)}
                        </td>
                        <td className="px-4 py-2.5 font-mono text-xs text-text-primary whitespace-nowrap">
                          {entry.actor_code}
                        </td>
                        <td className="px-4 py-2.5 text-xs text-text-primary">
                          {formatAuditSummary(entry)}
                        </td>
                        <td className="px-4 py-2.5 font-mono text-xs text-text-secondary text-right whitespace-nowrap">
                          {entry.target_id}
                        </td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>
          )}
        </div>
      </section>
    </AppShell>
  );
}
