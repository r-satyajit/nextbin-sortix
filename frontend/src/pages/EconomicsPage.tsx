import { useCallback, useEffect, useMemo, useState } from 'react';
import { CheckCircle, DownloadSimple, Warning } from '@phosphor-icons/react';
import { ApiError, apiClient } from '../api/client';
import { AppShell } from '../components/layout/AppShell';
import { Badge, wasteCategoryTone, type BadgeTone } from '../components/ui/Badge';
import { Button } from '../components/ui/Button';
import { SkeletonKpiStrip, SkeletonPanel } from '../components/ui/Skeleton';
import { useAuth } from '../context/AuthContext';
import { useTelemetry } from '../context/TelemetryContext';
import type {
  EconomicsOverviewResponse,
  LeaderboardEntryOut,
  TierRuleUpdateItem,
  WasteCategory,
} from '../types/api';

type BottomTab = 'LEDGER' | 'LEADERBOARD';
type CategoryFilter = 'ALL' | WasteCategory;
type StatusFilter = 'ALL' | 'SETTLED' | 'PENDING' | 'APPROVED' | 'REJECTED';

const CATEGORY_META: readonly {
  category: WasteCategory;
  label: string;
  dotClass: string;
  hex: string;
}[] = [
  {
    category: 'BIODEGRADABLE',
    label: 'Biodegradable',
    dotClass: 'bg-accent-emerald',
    hex: '#10B981',
  },
  {
    category: 'NON_BIODEGRADABLE',
    label: 'Non-Biodegradable',
    dotClass: 'bg-accent-blue',
    hex: '#3B82F6',
  },
  {
    category: 'METAL',
    label: 'Metal',
    dotClass: 'bg-accent-amber',
    hex: '#F59E0B',
  },
  {
    category: 'NON_SEGREGATABLE',
    label: 'Non-Segregatable',
    dotClass: 'bg-accent-red',
    hex: '#EF4444',
  },
];

function formatInr(amount: number): string {
  return `₹${amount.toLocaleString('en-IN', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  })}`;
}

function formatDateTime24(iso: string): string {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return iso;
  return `${date.toISOString().slice(0, 10)} ${date.toTimeString().slice(0, 8)}`;
}

function tierBadgeTone(tierName: string): BadgeTone {
  switch (tierName) {
    case 'GOLD':
      return 'amber';
    case 'SILVER':
      return 'slate';
    default:
      return 'blue';
  }
}

function disputeStatusTone(status: string | null): BadgeTone {
  switch (status) {
    case 'APPROVED':
      return 'emerald';
    case 'PENDING':
      return 'amber';
    case 'REJECTED':
      return 'red';
    default:
      return 'slate';
  }
}

function escapeCsvCell(value: string | number | null | undefined): string {
  const str = value == null ? '' : String(value);
  if (str.includes(',') || str.includes('"') || str.includes('\n')) {
    return `"${str.replace(/"/g, '""')}"`;
  }
  return str;
}

export function EconomicsPage() {
  const { token } = useAuth();
  const { subscribe } = useTelemetry();

  const [overview, setOverview] = useState<EconomicsOverviewResponse | null>(null);
  const [leaderboard, setLeaderboard] = useState<LeaderboardEntryOut[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [feedbackMessage, setFeedbackMessage] = useState<string | null>(null);

  // Editable rate card inputs (string state for clean decimal editing)
  const [rateInputs, setRateInputs] = useState<Record<WasteCategory, string>>({
    BIODEGRADABLE: '0.10',
    NON_BIODEGRADABLE: '0.50',
    METAL: '2.00',
    NON_SEGREGATABLE: '0.00',
  });
  const [isSavingRates, setIsSavingRates] = useState(false);

  // Editable 3-way revenue split inputs
  const [splitInputs, setSplitInputs] = useState({
    user_payout_pct: '60',
    leaderboard_bonus_pct: '15',
    maintenance_reserve_pct: '25',
  });
  const [splitError, setSplitError] = useState<string | null>(null);
  const [isSavingSplits, setIsSavingSplits] = useState(false);

  // Editable tier rules
  const [tierInputs, setTierInputs] = useState<TierRuleUpdateItem[]>([]);
  const [tierError, setTierError] = useState<string | null>(null);
  const [isSavingTiers, setIsSavingTiers] = useState(false);

  // Bottom panel tabs and filters
  const [activeTab, setActiveTab] = useState<BottomTab>('LEDGER');
  const [categoryFilter, setCategoryFilter] = useState<CategoryFilter>('ALL');
  const [statusFilter, setStatusFilter] = useState<StatusFilter>('ALL');

  const syncFormsFromOverview = useCallback((data: EconomicsOverviewResponse) => {
    const nextRates: Record<WasteCategory, string> = {
      BIODEGRADABLE: '0.10',
      NON_BIODEGRADABLE: '0.50',
      METAL: '2.00',
      NON_SEGREGATABLE: '0.00',
    };
    for (const card of data.rate_cards) {
      nextRates[card.category] = card.rate_per_item_inr.toFixed(2);
    }
    setRateInputs(nextRates);

    setSplitInputs({
      user_payout_pct: String(data.revenue_split.user_payout_pct),
      leaderboard_bonus_pct: String(data.revenue_split.leaderboard_bonus_pct),
      maintenance_reserve_pct: String(data.revenue_split.maintenance_reserve_pct),
    });

    setTierInputs(
      data.tier_rules.map((rule) => ({
        tier_name: rule.tier_name,
        rank_percentile_max: rule.rank_percentile_max,
        min_items: rule.min_items,
        user_share_pct: rule.user_share_pct,
        maintenance_share_pct: rule.maintenance_share_pct,
      })),
    );
  }, []);

  const loadEconomics = useCallback(async () => {
    if (!token) return;
    try {
      const [ovData, lbData] = await Promise.all([
        apiClient.getEconomicsOverview(token),
        apiClient.getLeaderboard(token),
      ]);
      setOverview(ovData);
      setLeaderboard(lbData);
      syncFormsFromOverview(ovData);
      setErrorMessage(null);
    } catch (err) {
      setErrorMessage(
        err instanceof ApiError
          ? err.message
          : 'Failed to load economics overview. Verify backend connectivity',
      );
    } finally {
      setIsLoading(false);
    }
  }, [token, syncFormsFromOverview]);

  useEffect(() => {
    void loadEconomics();
  }, [loadEconomics]);

  useEffect(() => {
    return subscribe((event) => {
      if (
        event.event === 'economics.updated' ||
        event.event === 'disposal.logged' ||
        event.event === 'dispute.updated'
      ) {
        void loadEconomics();
      }
    });
  }, [subscribe, loadEconomics]);

  const splitSum = useMemo(() => {
    const u = Number(splitInputs.user_payout_pct);
    const b = Number(splitInputs.leaderboard_bonus_pct);
    const m = Number(splitInputs.maintenance_reserve_pct);
    if (Number.isNaN(u) || Number.isNaN(b) || Number.isNaN(m)) return NaN;
    return Math.round((u + b + m) * 100) / 100;
  }, [splitInputs]);

  const handleSaveRates = async () => {
    if (!token) return;
    setErrorMessage(null);
    setFeedbackMessage(null);

    const parsedRates: { category: WasteCategory; rate_per_item_inr: number }[] = [];
    for (const meta of CATEGORY_META) {
      const val = Number(rateInputs[meta.category]);
      if (Number.isNaN(val) || val < 0) {
        setErrorMessage('Scrap rate must be ₹0.00 or higher');
        return;
      }
      parsedRates.push({
        category: meta.category,
        rate_per_item_inr: Math.round(val * 100) / 100,
      });
    }

    setIsSavingRates(true);
    try {
      await apiClient.updateRates(token, parsedRates);
      await loadEconomics();
      setFeedbackMessage('Scrap rate card updated for future disposals.');
    } catch (err) {
      setErrorMessage(
        err instanceof ApiError ? err.message : 'Unable to save scrap rate card',
      );
    } finally {
      setIsSavingRates(false);
    }
  };

  const handleUpdateSplits = async () => {
    if (!token) return;
    setSplitError(null);
    setFeedbackMessage(null);

    const userPct = Number(splitInputs.user_payout_pct);
    const bonusPct = Number(splitInputs.leaderboard_bonus_pct);
    const maintPct = Number(splitInputs.maintenance_reserve_pct);

    if (
      Number.isNaN(userPct) ||
      Number.isNaN(bonusPct) ||
      Number.isNaN(maintPct) ||
      userPct < 0 ||
      bonusPct < 0 ||
      maintPct < 0 ||
      Math.abs(userPct + bonusPct + maintPct - 100) > 1e-6
    ) {
      setSplitError(
        'User payout, leaderboard bonus, and maintenance shares must total 100%',
      );
      return;
    }

    setIsSavingSplits(true);
    try {
      await apiClient.updateRevenueSplits(token, {
        user_payout_pct: userPct,
        leaderboard_bonus_pct: bonusPct,
        maintenance_reserve_pct: maintPct,
      });
      await loadEconomics();
      setFeedbackMessage('Revenue split percentages saved.');
    } catch (err) {
      setSplitError(
        err instanceof ApiError ? err.message : 'Unable to update revenue splits',
      );
    } finally {
      setIsSavingSplits(false);
    }
  };

  const handleSaveTiers = async () => {
    if (!token) return;
    setTierError(null);
    setFeedbackMessage(null);

    for (const tier of tierInputs) {
      if (
        tier.user_share_pct < 0 ||
        tier.maintenance_share_pct < 0 ||
        Math.abs(tier.user_share_pct + tier.maintenance_share_pct - 100) > 1e-6
      ) {
        setTierError('User and maintenance shares must total 100%');
        return;
      }
    }

    setIsSavingTiers(true);
    try {
      await apiClient.updateTiers(token, tierInputs);
      await loadEconomics();
      setFeedbackMessage('Leaderboard tier splits updated.');
    } catch (err) {
      setTierError(
        err instanceof ApiError ? err.message : 'Unable to update tier splits',
      );
    } finally {
      setIsSavingTiers(false);
    }
  };

  const filteredLedger = useMemo(() => {
    const rows = overview?.disposal_ledger ?? [];
    return rows.filter((row) => {
      if (categoryFilter !== 'ALL' && row.category !== categoryFilter) {
        return false;
      }
      if (statusFilter === 'SETTLED') {
        return row.dispute_status == null;
      }
      if (statusFilter !== 'ALL') {
        return row.dispute_status === statusFilter;
      }
      return true;
    });
  }, [overview?.disposal_ledger, categoryFilter, statusFilter]);

  const handleExportCsv = () => {
    const headers = [
      'Log ID',
      'Timestamp',
      'Bin',
      'Customer',
      'Item',
      'Category',
      'Tier',
      'Scrap INR',
      'Customer Payout INR',
      'Maintenance INR',
      'Status',
    ];
    const lines = [
      headers.map(escapeCsvCell).join(','),
      ...filteredLedger.map((row) =>
        [
          row.id,
          formatDateTime24(row.created_at),
          row.bin_code,
          row.user_code ?? 'GUEST',
          row.object_name,
          row.category,
          row.applied_tier_name,
          row.applied_rate_inr.toFixed(2),
          row.user_reward_inr.toFixed(2),
          row.maintenance_share_inr.toFixed(2),
          row.dispute_status ?? 'SETTLED',
        ]
          .map(escapeCsvCell)
          .join(','),
      ),
    ];

    const blob = new Blob([lines.join('\n')], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = `ecosort-scrap-ledger-${new Date().toISOString().slice(0, 10)}.csv`;
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    URL.revokeObjectURL(url);
  };

  const maxCategoryScrap = useMemo(() => {
    const breakdown = overview?.category_breakdown ?? [];
    const maxVal = Math.max(...breakdown.map((b) => b.total_scrap_inr), 0);
    return maxVal > 0 ? maxVal : 1;
  }, [overview?.category_breakdown]);

  return (
    <AppShell title="Economics & Rate Card" defaultDrawerOpen={false}>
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

      {/* 1. Top 4-Card INR Financial KPI Strip */}
      <section aria-label="Financial summary">
        {isLoading && !overview ? (
          <SkeletonKpiStrip columns={4} />
        ) : (
          <div className="bg-surface-panel border border-border-hairline rounded grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 divide-y sm:divide-y-0 sm:divide-x divide-border-hairline">
            <div className="px-5 py-4 flex flex-col gap-1">
              <span className="text-xs font-medium text-text-muted">
                Total Scrap Value
              </span>
              <span className="font-mono text-2xl font-semibold text-text-primary tracking-tight">
                {formatInr(overview?.total_scrap_value_inr ?? 0)}
              </span>
              <span className="font-mono text-[11px] text-text-secondary">
                {overview?.total_disposals ?? 0} logged drops
              </span>
            </div>

            <div className="px-5 py-4 flex flex-col gap-1">
              <span className="text-xs font-medium text-text-muted">
                Customer Payouts
              </span>
              <span className="font-mono text-2xl font-semibold text-text-primary tracking-tight">
                {formatInr(overview?.total_user_payout_inr ?? 0)}
              </span>
              <span className="font-mono text-[11px] text-text-secondary">
                Credited to user wallets
              </span>
            </div>

            <div className="px-5 py-4 flex flex-col gap-1">
              <span className="text-xs font-medium text-text-muted">
                Leaderboard Bonus Pool
              </span>
              <span className="font-mono text-2xl font-semibold text-amber-text tracking-tight">
                {formatInr(overview?.leaderboard_bonus_pool_inr ?? 0)}
              </span>
              <span className="font-mono text-[11px] text-text-secondary">
                {overview?.revenue_split.leaderboard_bonus_pct ?? 15}% allocation
              </span>
            </div>

            <div className="px-5 py-4 flex flex-col gap-1">
              <span className="text-xs font-medium text-text-muted">
                Maintenance / Ops Reserve
              </span>
              <span className="font-mono text-2xl font-semibold text-emerald-text tracking-tight">
                {formatInr(overview?.maintenance_reserve_inr ?? 0)}
              </span>
              <span className="font-mono text-[11px] text-text-secondary">
                Net ops fund
              </span>
            </div>
          </div>
        )}
      </section>

      {/* 2. Middle 2-Column Split: Scrap Rate Card + Revenue Split & Tier Configuration */}
      {isLoading && !overview ? (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
          <SkeletonPanel rows={4} />
          <SkeletonPanel rows={4} />
        </div>
      ) : (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-5 items-stretch">
          {/* Left Card — Scrap Rate Card */}
          <section
            aria-label="Scrap Rate Card"
            className="bg-surface-panel border border-border-hairline rounded flex flex-col justify-between"
          >
            <div>
              <header className="px-5 py-3.5 border-b border-border-hairline flex items-center justify-between">
                <h2 className="text-sm font-semibold text-text-primary">
                  Scrap Rate Card
                </h2>
                <span className="font-mono text-[11px] text-text-muted">
                  INR / DROP
                </span>
              </header>

              <div className="divide-y divide-border-hairline">
                {CATEGORY_META.map((meta) => (
                  <div
                    key={meta.category}
                    className="px-5 py-3 flex items-center justify-between gap-4"
                  >
                    <div className="flex items-center gap-2.5 min-w-0">
                      <span
                        className={`inline-block w-2 h-2 rounded-full shrink-0 ${meta.dotClass}`}
                        aria-hidden="true"
                      />
                      <span className="text-sm font-medium text-text-primary truncate">
                        {meta.label}
                      </span>
                    </div>

                    <div className="flex items-center gap-2 shrink-0">
                      <div className="inline-flex items-center bg-surface-chrome border border-border-hairline rounded px-2.5 py-1.5 focus-within:border-accent-emerald">
                        <span className="font-mono text-xs text-text-muted mr-1.5">
                          ₹
                        </span>
                        <input
                          type="number"
                          step="0.05"
                          min="0"
                          aria-label={`${meta.label} rate in INR per drop`}
                          value={rateInputs[meta.category]}
                          onChange={(e) =>
                            setRateInputs((prev) => ({
                              ...prev,
                              [meta.category]: e.target.value,
                            }))
                          }
                          className="w-20 bg-transparent border-0 p-0 text-right font-mono text-xs font-medium text-text-primary focus:outline-none"
                        />
                      </div>
                      <span className="font-mono text-xs text-text-muted whitespace-nowrap">
                        / drop
                      </span>
                    </div>
                  </div>
                ))}
              </div>
            </div>

            <footer className="px-5 py-3.5 border-t border-border-hairline bg-surface-chrome flex items-center justify-between gap-4">
              <span className="text-xs text-text-muted">
                Applies to future disposals only
              </span>
              <Button
                variant="primary"
                size="sm"
                isLoading={isSavingRates}
                loadingText="Saving"
                onClick={() => void handleSaveRates()}
              >
                Save rates
              </Button>
            </footer>
          </section>

          {/* Right Card — Revenue Split (100%) + Tier Splits */}
          <section
            aria-label="Revenue Split Configuration"
            className="bg-surface-panel border border-border-hairline rounded flex flex-col justify-between"
          >
            <div>
              <header className="px-5 py-3.5 border-b border-border-hairline flex items-center justify-between gap-4">
                <h2 className="text-sm font-semibold text-text-primary">
                  Revenue Split Configuration
                </h2>
                <span
                  className={[
                    'font-mono text-xs font-semibold',
                    splitSum === 100 ? 'text-emerald-text' : 'text-red-text',
                  ].join(' ')}
                >
                  Total: {Number.isNaN(splitSum) ? '--' : `${splitSum}%`}
                </span>
              </header>

              <div className="p-5 grid grid-cols-1 sm:grid-cols-3 gap-3 border-b border-border-hairline">
                <div className="flex flex-col gap-1.5">
                  <label
                    htmlFor="split-user-pct"
                    className="text-xs font-medium text-text-muted"
                  >
                    User Payout %
                  </label>
                  <div className="inline-flex items-center justify-between bg-surface-chrome border border-border-hairline rounded px-2.5 py-1.5 focus-within:border-accent-emerald">
                    <input
                      id="split-user-pct"
                      type="number"
                      step="1"
                      min="0"
                      max="100"
                      value={splitInputs.user_payout_pct}
                      onChange={(e) =>
                        setSplitInputs((prev) => ({
                          ...prev,
                          user_payout_pct: e.target.value,
                        }))
                      }
                      className="w-full bg-transparent border-0 p-0 font-mono text-xs font-medium text-text-primary focus:outline-none"
                    />
                    <span className="font-mono text-xs text-text-muted ml-1">%</span>
                  </div>
                </div>

                <div className="flex flex-col gap-1.5">
                  <label
                    htmlFor="split-bonus-pct"
                    className="text-xs font-medium text-text-muted"
                  >
                    Leaderboard Bonus %
                  </label>
                  <div className="inline-flex items-center justify-between bg-surface-chrome border border-border-hairline rounded px-2.5 py-1.5 focus-within:border-accent-emerald">
                    <input
                      id="split-bonus-pct"
                      type="number"
                      step="1"
                      min="0"
                      max="100"
                      value={splitInputs.leaderboard_bonus_pct}
                      onChange={(e) =>
                        setSplitInputs((prev) => ({
                          ...prev,
                          leaderboard_bonus_pct: e.target.value,
                        }))
                      }
                      className="w-full bg-transparent border-0 p-0 font-mono text-xs font-medium text-text-primary focus:outline-none"
                    />
                    <span className="font-mono text-xs text-text-muted ml-1">%</span>
                  </div>
                </div>

                <div className="flex flex-col gap-1.5">
                  <label
                    htmlFor="split-maint-pct"
                    className="text-xs font-medium text-text-muted"
                  >
                    Maintenance Reserve %
                  </label>
                  <div className="inline-flex items-center justify-between bg-surface-chrome border border-border-hairline rounded px-2.5 py-1.5 focus-within:border-accent-emerald">
                    <input
                      id="split-maint-pct"
                      type="number"
                      step="1"
                      min="0"
                      max="100"
                      value={splitInputs.maintenance_reserve_pct}
                      onChange={(e) =>
                        setSplitInputs((prev) => ({
                          ...prev,
                          maintenance_reserve_pct: e.target.value,
                        }))
                      }
                      className="w-full bg-transparent border-0 p-0 font-mono text-xs font-medium text-text-primary focus:outline-none"
                    />
                    <span className="font-mono text-xs text-text-muted ml-1">%</span>
                  </div>
                </div>
              </div>

              {splitError && (
                <div
                  role="alert"
                  className="mx-5 mt-3 bg-red-tint border border-accent-red rounded px-3 py-2 text-xs text-red-text"
                >
                  {splitError}
                </div>
              )}

              <div className="px-5 py-3 flex items-center justify-between gap-4 border-b border-border-hairline">
                <span className="text-xs text-text-muted">
                  Must sum to exactly 100%
                </span>
                <Button
                  variant="secondary"
                  size="sm"
                  isLoading={isSavingSplits}
                  loadingText="Saving"
                  onClick={() => void handleUpdateSplits()}
                >
                  Update splits
                </Button>
              </div>

              {/* Tier Splits Compact Table */}
              <div className="overflow-x-auto">
                <table className="w-full text-left border-collapse">
                  <thead>
                    <tr className="border-b border-border-hairline bg-surface-chrome">
                      <th
                        scope="col"
                        className="px-5 py-2 text-[11px] font-semibold uppercase tracking-wider text-text-muted"
                      >
                        Tier
                      </th>
                      <th
                        scope="col"
                        className="px-4 py-2 text-[11px] font-semibold uppercase tracking-wider text-text-muted text-right"
                      >
                        User %
                      </th>
                      <th
                        scope="col"
                        className="px-5 py-2 text-[11px] font-semibold uppercase tracking-wider text-text-muted text-right"
                      >
                        Maintenance %
                      </th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-border-hairline text-xs">
                    {tierInputs.map((tier, idx) => (
                      <tr key={tier.tier_name}>
                        <td className="px-5 py-2.5">
                          <Badge tone={tierBadgeTone(tier.tier_name)}>
                            {tier.tier_name}
                          </Badge>
                        </td>
                        <td className="px-4 py-2.5 text-right">
                          <input
                            type="number"
                            min="0"
                            max="100"
                            aria-label={`${tier.tier_name} user percentage`}
                            value={tier.user_share_pct}
                            onChange={(e) => {
                              const nextVal = Number(e.target.value);
                              setTierInputs((prev) =>
                                prev.map((row, rowIdx) =>
                                  rowIdx === idx
                                    ? { ...row, user_share_pct: nextVal }
                                    : row,
                                ),
                              );
                            }}
                            className="w-16 bg-surface-chrome border border-border-hairline rounded px-2 py-1 text-right font-mono text-xs text-text-primary focus:outline-none focus:border-accent-emerald"
                          />
                        </td>
                        <td className="px-5 py-2.5 text-right">
                          <input
                            type="number"
                            min="0"
                            max="100"
                            aria-label={`${tier.tier_name} maintenance percentage`}
                            value={tier.maintenance_share_pct}
                            onChange={(e) => {
                              const nextVal = Number(e.target.value);
                              setTierInputs((prev) =>
                                prev.map((row, rowIdx) =>
                                  rowIdx === idx
                                    ? { ...row, maintenance_share_pct: nextVal }
                                    : row,
                                ),
                              );
                            }}
                            className="w-16 bg-surface-chrome border border-border-hairline rounded px-2 py-1 text-right font-mono text-xs text-text-primary focus:outline-none focus:border-accent-emerald"
                          />
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>

              {tierError && (
                <div
                  role="alert"
                  className="mx-5 my-2 bg-red-tint border border-accent-red rounded px-3 py-2 text-xs text-red-text"
                >
                  {tierError}
                </div>
              )}
            </div>

            <footer className="px-5 py-3 border-t border-border-hairline bg-surface-chrome flex items-center justify-between gap-4">
              <span className="text-xs text-text-muted">
                Per-tier user vs maintenance split
              </span>
              <Button
                variant="secondary"
                size="sm"
                isLoading={isSavingTiers}
                loadingText="Saving"
                onClick={() => void handleSaveTiers()}
              >
                Save tiers
              </Button>
            </footer>
          </section>
        </div>
      )}

      {/* 3. Category Breakdown Bar Visualization (Pure Inline SVG / CSS, Flat 1px Borders) */}
      <section
        aria-label="Category Breakdown"
        className="bg-surface-panel border border-border-hairline rounded overflow-hidden"
      >
        <header className="px-5 py-3 border-b border-border-hairline bg-surface-chrome flex items-center justify-between">
          <h2 className="text-sm font-semibold text-text-primary">
            Category Scrap Breakdown
          </h2>
          <span className="font-mono text-[11px] text-text-muted">
            PERSISTED DISPOSALS
          </span>
        </header>

        <div className="p-5 grid grid-cols-1 md:grid-cols-2 gap-4">
          {CATEGORY_META.map((meta) => {
            const row = overview?.category_breakdown.find(
              (b) => b.category === meta.category,
            );
            const scrapInr = row?.total_scrap_inr ?? 0;
            const payoutInr = row?.total_payout_inr ?? 0;
            const count = row?.item_count ?? 0;
            const widthPct = Math.round((scrapInr / maxCategoryScrap) * 100);

            return (
              <div
                key={meta.category}
                className="bg-surface-app border border-border-hairline rounded p-3.5 flex flex-col gap-2"
              >
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-2">
                    <span
                      className={`inline-block w-2 h-2 rounded-full ${meta.dotClass}`}
                      aria-hidden="true"
                    />
                    <span className="text-xs font-semibold text-text-primary">
                      {meta.label}
                    </span>
                    <span className="font-mono text-[11px] text-text-muted">
                      ({count} items)
                    </span>
                  </div>
                  <span className="font-mono text-xs font-semibold text-text-primary">
                    {formatInr(scrapInr)}
                  </span>
                </div>

                <svg
                  viewBox="0 0 100 6"
                  preserveAspectRatio="none"
                  className="w-full h-2.5 rounded-sm overflow-hidden"
                  aria-label={`${meta.label} scrap bar ${widthPct}%`}
                >
                  <rect
                    x="0"
                    y="0"
                    width="100"
                    height="6"
                    fill="var(--bar-track)"
                  />
                  <rect
                    x="0"
                    y="0"
                    width={Math.max(widthPct, scrapInr > 0 ? 4 : 0)}
                    height="6"
                    fill={meta.hex}
                  />
                </svg>

                <div className="flex items-center justify-between text-[11px] text-text-muted font-mono">
                  <span>Customer payout: {formatInr(payoutInr)}</span>
                  <span>
                    Share:{' '}
                    {overview && overview.total_scrap_value_inr > 0
                      ? `${Math.round((scrapInr / overview.total_scrap_value_inr) * 100)}%`
                      : '0%'}
                  </span>
                </div>
              </div>
            );
          })}
        </div>
      </section>

      {/* 4. Bottom Tabbed Table Panel: Customer Payout & Scrap Ledger + Purity Leaderboard */}
      <section
        aria-label="Scrap Ledger and Purity Leaderboard"
        className="bg-surface-panel border border-border-hairline rounded flex flex-col overflow-hidden"
      >
        <header className="px-4 border-b border-border-hairline bg-surface-chrome flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-1" role="tablist">
            <button
              type="button"
              role="tab"
              aria-selected={activeTab === 'LEDGER'}
              onClick={() => setActiveTab('LEDGER')}
              className={[
                'px-4 py-3 text-xs border-b-2 transition-colors duration-100 whitespace-nowrap',
                activeTab === 'LEDGER'
                  ? 'bg-surface-active font-semibold text-text-primary border-accent-emerald'
                  : 'bg-transparent font-medium text-text-muted border-transparent hover:text-text-primary',
              ].join(' ')}
            >
              Customer Payout &amp; Scrap Ledger
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={activeTab === 'LEADERBOARD'}
              onClick={() => setActiveTab('LEADERBOARD')}
              className={[
                'px-4 py-3 text-xs border-b-2 transition-colors duration-100 whitespace-nowrap',
                activeTab === 'LEADERBOARD'
                  ? 'bg-surface-active font-semibold text-text-primary border-accent-emerald'
                  : 'bg-transparent font-medium text-text-muted border-transparent hover:text-text-primary',
              ].join(' ')}
            >
              Purity Leaderboard
            </button>
          </div>

          {activeTab === 'LEDGER' && (
            <div className="py-2 flex flex-wrap items-center gap-2">
              <select
                aria-label="Filter ledger by waste category"
                value={categoryFilter}
                onChange={(e) =>
                  setCategoryFilter(e.target.value as CategoryFilter)
                }
                className="bg-surface-panel border border-border-hairline rounded px-2.5 py-1.5 font-mono text-xs text-text-primary focus:outline-none focus:border-accent-emerald"
              >
                <option value="ALL">All categories</option>
                {CATEGORY_META.map((m) => (
                  <option key={m.category} value={m.category}>
                    {m.category}
                  </option>
                ))}
              </select>

              <select
                aria-label="Filter ledger by status"
                value={statusFilter}
                onChange={(e) =>
                  setStatusFilter(e.target.value as StatusFilter)
                }
                className="bg-surface-panel border border-border-hairline rounded px-2.5 py-1.5 font-mono text-xs text-text-primary focus:outline-none focus:border-accent-emerald"
              >
                <option value="ALL">All statuses</option>
                <option value="SETTLED">SETTLED</option>
                <option value="PENDING">PENDING DISPUTE</option>
                <option value="APPROVED">APPROVED</option>
                <option value="REJECTED">REJECTED</option>
              </select>

              <Button
                variant="secondary"
                size="sm"
                disabled={filteredLedger.length === 0}
                onClick={handleExportCsv}
              >
                <DownloadSimple size={14} weight="bold" aria-hidden="true" />
                <span>Export CSV</span>
              </Button>
            </div>
          )}
        </header>

        {activeTab === 'LEDGER' ? (
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="border-b border-border-hairline bg-surface-chrome">
                  <th
                    scope="col"
                    className="px-5 py-2.5 text-[11px] font-semibold uppercase tracking-wider text-text-muted"
                  >
                    Timestamp
                  </th>
                  <th
                    scope="col"
                    className="px-4 py-2.5 text-[11px] font-semibold uppercase tracking-wider text-text-muted"
                  >
                    Bin / User
                  </th>
                  <th
                    scope="col"
                    className="px-4 py-2.5 text-[11px] font-semibold uppercase tracking-wider text-text-muted"
                  >
                    Item
                  </th>
                  <th
                    scope="col"
                    className="px-4 py-2.5 text-[11px] font-semibold uppercase tracking-wider text-text-muted"
                  >
                    Category
                  </th>
                  <th
                    scope="col"
                    className="px-4 py-2.5 text-[11px] font-semibold uppercase tracking-wider text-text-muted text-right"
                  >
                    Scrap ₹
                  </th>
                  <th
                    scope="col"
                    className="px-4 py-2.5 text-[11px] font-semibold uppercase tracking-wider text-text-muted text-right"
                  >
                    Payout ₹
                  </th>
                  <th
                    scope="col"
                    className="px-4 py-2.5 text-[11px] font-semibold uppercase tracking-wider text-text-muted text-right"
                  >
                    Reserve ₹
                  </th>
                  <th
                    scope="col"
                    className="px-5 py-2.5 text-[11px] font-semibold uppercase tracking-wider text-text-muted text-right"
                  >
                    Status
                  </th>
                </tr>
              </thead>
              <tbody className="divide-y divide-border-hairline text-xs">
                {filteredLedger.length === 0 ? (
                  <tr>
                    <td
                      colSpan={8}
                      className="px-5 py-8 text-center text-text-muted"
                    >
                      No disposal ledger entries match the active filters.
                    </td>
                  </tr>
                ) : (
                  filteredLedger.map((row) => (
                    <tr
                      key={row.id}
                      className="hover:bg-surface-active transition-colors duration-100"
                    >
                      <td className="px-5 py-3 font-mono text-text-secondary whitespace-nowrap">
                        {formatDateTime24(row.created_at)}
                      </td>
                      <td className="px-4 py-3 font-mono text-text-secondary whitespace-nowrap">
                        {row.bin_code} · {row.user_code ?? 'GUEST'}
                      </td>
                      <td className="px-4 py-3 text-text-primary font-medium">
                        {row.object_name}
                      </td>
                      <td className="px-4 py-3">
                        <Badge tone={wasteCategoryTone(row.category)}>
                          {row.category}
                        </Badge>
                      </td>
                      <td className="px-4 py-3 font-mono text-text-primary text-right whitespace-nowrap">
                        {formatInr(row.applied_rate_inr)}
                      </td>
                      <td className="px-4 py-3 font-mono text-text-secondary text-right whitespace-nowrap">
                        {formatInr(row.user_reward_inr)}
                      </td>
                      <td className="px-4 py-3 font-mono text-emerald-text text-right whitespace-nowrap">
                        {formatInr(row.maintenance_share_inr)}
                      </td>
                      <td className="px-5 py-3 text-right">
                        <Badge tone={disputeStatusTone(row.dispute_status)}>
                          {row.dispute_status ?? 'SETTLED'}
                        </Badge>
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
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
                    Rank
                  </th>
                  <th
                    scope="col"
                    className="px-5 py-2.5 text-[11px] font-semibold uppercase tracking-wider text-text-muted"
                  >
                    User
                  </th>
                  <th
                    scope="col"
                    className="px-5 py-2.5 text-[11px] font-semibold uppercase tracking-wider text-text-muted text-right"
                  >
                    Purity %
                  </th>
                  <th
                    scope="col"
                    className="px-5 py-2.5 text-[11px] font-semibold uppercase tracking-wider text-text-muted text-right"
                  >
                    Score
                  </th>
                  <th
                    scope="col"
                    className="px-5 py-2.5 text-[11px] font-semibold uppercase tracking-wider text-text-muted"
                  >
                    Tier
                  </th>
                  <th
                    scope="col"
                    className="px-5 py-2.5 text-[11px] font-semibold uppercase tracking-wider text-text-muted text-right"
                  >
                    Wallet ₹
                  </th>
                </tr>
              </thead>
              <tbody className="divide-y divide-border-hairline text-xs">
                {leaderboard.map((entry) => (
                  <tr
                    key={entry.user_code}
                    className="hover:bg-surface-active transition-colors duration-100"
                  >
                    <td className="px-5 py-3 font-mono font-semibold text-text-primary">
                      #{String(entry.rank).padStart(2, '0')}
                    </td>
                    <td className="px-5 py-3 whitespace-nowrap">
                      <span className="font-mono text-text-secondary">
                        {entry.user_code}
                      </span>
                      <span className="text-text-muted mx-1.5" aria-hidden="true">
                        ·
                      </span>
                      <span className="text-text-primary font-medium">
                        {entry.full_name}
                      </span>
                    </td>
                    <td className="px-5 py-3 font-mono text-text-primary text-right">
                      {(entry.purity_rate * 100).toFixed(1)}%
                    </td>
                    <td className="px-5 py-3 font-mono text-text-secondary text-right">
                      {entry.leaderboard_score.toFixed(1)}
                    </td>
                    <td className="px-5 py-3">
                      <Badge tone={tierBadgeTone(entry.tier_name)}>
                        {entry.tier_name}
                      </Badge>
                    </td>
                    <td className="px-5 py-3 font-mono font-semibold text-emerald-text text-right">
                      {formatInr(entry.wallet_balance_inr)}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>
    </AppShell>
  );
}
