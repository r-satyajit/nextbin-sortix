import { useCallback, useEffect, useMemo, useState } from 'react';
import { Warning } from '@phosphor-icons/react';
import { ApiError, apiClient } from '../api/client';
import { AppShell } from '../components/layout/AppShell';
import { CircularBin3D, QUADRANT_META } from '../components/three/CircularBin3D';
import { Badge, binStateTone } from '../components/ui/Badge';
import { Button } from '../components/ui/Button';
import { Modal } from '../components/ui/Modal';
import { SkeletonPanel } from '../components/ui/Skeleton';
import { useAuth } from '../context/AuthContext';
import { useTelemetry } from '../context/TelemetryContext';
import type { AuditLogOut, BinOut, WasteCategory } from '../types/api';

function getFillValue(bin: BinOut, cat: WasteCategory): number {
  switch (cat) {
    case 'BIODEGRADABLE':
      return bin.fill_biodegradable;
    case 'NON_BIODEGRADABLE':
      return bin.fill_non_biodegradable;
    case 'METAL':
      return bin.fill_metal;
    case 'NON_SEGREGATABLE':
      return bin.fill_non_segregatable;
  }
}

function getLockoutMessage(bin: BinOut): string | null {
  const fullComp = QUADRANT_META.find((q) => getFillValue(bin, q.category) >= 100);
  if (fullComp) {
    return `${bin.bin_code} locked: ${fullComp.category} reached 100%. Swap bag to restore power`;
  }
  if (bin.state === 'FULL_SHUTDOWN') {
    return `${bin.bin_code} locked: COMPARTMENT reached 100%. Swap bag to restore power`;
  }
  return null;
}

function formatDateTime24(iso: string): string {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return iso;
  return `${date.toISOString().slice(0, 10)} ${date.toTimeString().slice(0, 8)}`;
}

function formatHistoryAction(entry: AuditLogOut): string {
  switch (entry.action) {
    case 'BIN_FULL_SHUTDOWN':
      return `Auto-shutdown triggered (${String(entry.details_json.full_category ?? 'COMPARTMENT')} 100%)`;
    case 'BIN_SERVICE_UNLOCKED':
      return 'Unlocked chassis for bag swap';
    case 'BIN_BAGS_RESET':
      return 'Reset compartment liner fill to 0%';
    case 'BIN_LOCKED':
      return 'Chassis locked and power restored';
    case 'BIN_POWER_OFF':
      return 'Master power turned off manually';
    case 'BIN_POWER_ON':
      return 'Master power turned on';
    case 'BIN_SIMULATED_FILLS':
      return 'Applied hardware simulator compartment fills';
    case 'DISPOSAL_DROP_CONFIRMED':
      return `Confirmed drop (${String(entry.details_json.category ?? 'WASTE')})`;
    default:
      return entry.action.replace(/_/g, ' ');
  }
}

function formatHistoryCompartments(entry: AuditLogOut): string {
  const cats = entry.details_json?.categories;
  if (Array.isArray(cats) && cats.length > 0) {
    return cats.map((c) => String(c)).join(', ');
  }
  return '—';
}

function formatResultingState(entry: AuditLogOut): {
  label: string;
  tone: 'emerald' | 'amber' | 'red' | 'cyan' | 'slate';
} {
  const state =
    entry.details_json?.new_state ??
    entry.details_json?.resulting_state ??
    (entry.action === 'BIN_FULL_SHUTDOWN' ? 'FULL_SHUTDOWN' : null);

  switch (state) {
    case 'ACTIVE':
      return { label: 'ACTIVE', tone: 'emerald' };
    case 'SERVICE_UNLOCKED':
      return { label: 'SERVICE_UNLOCKED', tone: 'cyan' };
    case 'FULL_SHUTDOWN':
      return { label: 'FULL_SHUTDOWN', tone: 'red' };
    case 'MANUALLY_OFF':
      return { label: 'MANUALLY_OFF', tone: 'slate' };
    default:
      return { label: entry.action === 'BIN_BAGS_RESET' ? 'SERVICE_UNLOCKED' : 'LOGGED', tone: 'slate' };
  }
}

export function ControlPage() {
  const { token, hasRole } = useAuth();
  const { bins, isLoadingBins, refreshBins, subscribe } = useTelemetry();

  const [selectedCategory, setSelectedCategory] = useState<WasteCategory>('METAL');
  const [checkedCategories, setCheckedCategories] = useState<WasteCategory[]>(['METAL']);
  const [history, setHistory] = useState<AuditLogOut[]>([]);
  const [isLoadingHistory, setIsLoadingHistory] = useState(true);
  const [actionError, setActionError] = useState<string | null>(null);
  const [actionSuccess, setActionSuccess] = useState<string | null>(null);

  const [isPowerModalOpen, setIsPowerModalOpen] = useState(false);
  const [isResetModalOpen, setIsResetModalOpen] = useState(false);
  const [pendingAction, setPendingAction] = useState<
    'power_on' | 'power_off' | 'unlock' | 'reset' | 'lock' | null
  >(null);

  const isSuperAdmin = hasRole(['SUPER_ADMIN']);
  const activeBin = useMemo(
    () => bins.find((b) => b.bin_code === 'BIN-01') ?? bins[0] ?? null,
    [bins],
  );

  const loadHistory = useCallback(async () => {
    if (!token || !activeBin) return;
    setIsLoadingHistory(true);
    try {
      const rows = await apiClient.getBinHistory(token, activeBin.bin_code, 25);
      setHistory(rows);
    } catch {
      // Keep previous rows on transient poll failures
    } finally {
      setIsLoadingHistory(false);
    }
  }, [token, activeBin?.bin_code]);

  useEffect(() => {
    void loadHistory();
  }, [loadHistory]);

  useEffect(() => {
    return subscribe((event) => {
      if (event.event === 'bin.state_changed' || event.event === 'bin.telemetry_updated') {
        void loadHistory();
      }
    });
  }, [subscribe, loadHistory]);

  // Pre-select any full (>=100%) compartments when entering SERVICE_UNLOCKED
  useEffect(() => {
    if (!activeBin) return;
    if (activeBin.state === 'SERVICE_UNLOCKED') {
      const fullCats = QUADRANT_META.filter(
        (q) => getFillValue(activeBin, q.category) >= 100,
      ).map((q) => q.category);
      if (fullCats.length > 0) {
        setCheckedCategories(fullCats);
      }
    }
  }, [activeBin?.state]);

  const toggleCategory = (cat: WasteCategory) => {
    setCheckedCategories((prev) =>
      prev.includes(cat) ? prev.filter((item) => item !== cat) : [...prev, cat],
    );
  };

  const executePower = async (action: 'on' | 'off') => {
    if (!token || !activeBin) return;
    setPendingAction(action === 'on' ? 'power_on' : 'power_off');
    setActionError(null);
    setActionSuccess(null);
    try {
      await apiClient.powerBin(token, activeBin.bin_code, action);
      await Promise.all([refreshBins(), loadHistory()]);
      setIsPowerModalOpen(false);
      setActionSuccess(action === 'on' ? 'Power restored to ACTIVE' : 'Bin powered off');
    } catch (err) {
      setIsPowerModalOpen(false);
      setActionError(err instanceof ApiError ? err.message : 'Unable to execute power command');
    } finally {
      setPendingAction(null);
    }
  };

  const executeUnlock = async () => {
    if (!token || !activeBin) return;
    setPendingAction('unlock');
    setActionError(null);
    setActionSuccess(null);
    try {
      await apiClient.unlockBin(token, activeBin.bin_code);
      await Promise.all([refreshBins(), loadHistory()]);
      setActionSuccess('Chassis unlocked for bag service');
    } catch (err) {
      setActionError(err instanceof ApiError ? err.message : 'Unable to unlock bin chassis');
    } finally {
      setPendingAction(null);
    }
  };

  const executeResetBags = async () => {
    if (!token || !activeBin || checkedCategories.length === 0) return;
    setPendingAction('reset');
    setActionError(null);
    setActionSuccess(null);
    try {
      await apiClient.resetBags(token, activeBin.bin_code, checkedCategories);
      await Promise.all([refreshBins(), loadHistory()]);
      setIsResetModalOpen(false);
      setActionSuccess(`Reset bags: ${checkedCategories.join(', ')}`);
    } catch (err) {
      setIsResetModalOpen(false);
      setActionError(err instanceof ApiError ? err.message : 'Unable to reset compartment bags');
    } finally {
      setPendingAction(null);
    }
  };

  const executeLock = async () => {
    if (!token || !activeBin) return;
    setPendingAction('lock');
    setActionError(null);
    setActionSuccess(null);
    try {
      await apiClient.lockBin(token, activeBin.bin_code);
      await Promise.all([refreshBins(), loadHistory()]);
      setActionSuccess('Chassis locked and bin restored to ACTIVE');
    } catch (err) {
      setActionError(err instanceof ApiError ? err.message : 'Unable to lock bin chassis');
    } finally {
      setPendingAction(null);
    }
  };

  if (isLoadingBins && !activeBin) {
    return (
      <AppShell title="Remote Bin Control" defaultDrawerOpen={false}>
        <SkeletonPanel rows={6} />
      </AppShell>
    );
  }

  if (!activeBin) {
    return (
      <AppShell title="Remote Bin Control" defaultDrawerOpen={false}>
        <div className="bg-surface-panel border border-border-hairline rounded p-6 text-xs text-text-muted">
          No bins available for remote control.
        </div>
      </AppShell>
    );
  }

  const lockoutBanner = getLockoutMessage(activeBin);
  const isFullShutdown = activeBin.state === 'FULL_SHUTDOWN';
  const isUnlocked = activeBin.state === 'SERVICE_UNLOCKED';
  const isManuallyOff = activeBin.state === 'MANUALLY_OFF';
  const isActive = activeBin.state === 'ACTIVE';

  const powerStateLabel = isFullShutdown
    ? 'OFF (Auto-Locked)'
    : isManuallyOff
      ? 'MANUALLY_OFF'
      : isUnlocked
        ? 'SERVICE_UNLOCKED'
        : 'ONLINE (ACTIVE)';

  return (
    <AppShell title={`Remote Bin Control · ${activeBin.bin_code}`} defaultDrawerOpen={false}>
      {actionError && (
        <div
          role="alert"
          className="px-4 py-2.5 rounded bg-red-tint border border-accent-red text-xs font-medium text-red-text"
        >
          {actionError}
        </div>
      )}

      {actionSuccess && (
        <div
          role="status"
          className="px-4 py-2.5 rounded bg-emerald-tint border border-accent-emerald text-xs font-medium text-emerald-text"
        >
          {actionSuccess}
        </div>
      )}

      {/* TOP ROW: 40% 3D Preview / 60% Control Cards */}
      <div className="grid grid-cols-1 xl:grid-cols-[40fr_60fr] gap-5 items-stretch">
        {/* LEFT COLUMN (40%) */}
        <section
          aria-label="BIN-01 status preview"
          className="bg-surface-panel border border-border-hairline rounded flex flex-col overflow-hidden"
        >
          <header className="px-4 py-3 border-b border-border-hairline flex items-center justify-between gap-3">
            <div className="flex items-baseline gap-2.5 min-w-0">
              <h2 className="font-mono text-sm font-semibold text-text-primary whitespace-nowrap">
                {activeBin.bin_code}
              </h2>
              <span className="text-xs text-text-muted truncate">{activeBin.zone}</span>
            </div>
            <Badge tone={binStateTone(activeBin.state)}>{activeBin.state}</Badge>
          </header>

          <CircularBin3D
            bin={activeBin}
            activeQuadrant={selectedCategory}
            selectedCategory={selectedCategory}
            onSelectCategory={setSelectedCategory}
            compact
            heightClassName="min-h-[360px] flex-1"
          />

          {lockoutBanner && (
            <div className="p-3 bg-surface-panel border-t border-border-hairline">
              <div
                role="alert"
                className="w-full px-3 py-2.5 rounded bg-red-tint border border-accent-red flex items-center gap-2.5"
              >
                <Warning size={18} weight="bold" className="text-accent-red shrink-0" aria-hidden="true" />
                <p className="text-xs font-medium text-text-primary">{lockoutBanner}</p>
              </div>
            </div>
          )}
        </section>

        {/* RIGHT COLUMN (60%) */}
        <div className="flex flex-col gap-5">
          {/* Master Power Card (SUPER_ADMIN only) */}
          {isSuperAdmin && (
            <section
              aria-label="Master Power"
              className="bg-surface-panel border border-border-hairline rounded flex flex-col"
            >
              <header className="px-5 py-3.5 border-b border-border-hairline flex items-center justify-between">
                <h2 className="text-sm font-semibold text-text-primary">Master Power</h2>
                <Badge tone="slate">SUPER_ADMIN</Badge>
              </header>

              <div className="p-5 flex flex-wrap items-center justify-between gap-4">
                <div className="flex flex-col gap-1">
                  <span className="text-xs font-medium text-text-muted">Current State</span>
                  <span
                    className={[
                      'font-mono text-sm font-semibold',
                      isFullShutdown
                        ? 'text-red-text'
                        : isActive
                          ? 'text-emerald-text'
                          : isUnlocked
                            ? 'text-cyan-text'
                            : 'text-text-secondary',
                    ].join(' ')}
                  >
                    {powerStateLabel}
                  </span>
                </div>

                <div className="flex items-center gap-3 shrink-0">
                  <Button
                    variant="primary"
                    size="md"
                    disabled={isActive || isFullShutdown || isUnlocked || pendingAction !== null}
                    isLoading={pendingAction === 'power_on'}
                    loadingText="Powering on"
                    onClick={() => void executePower('on')}
                  >
                    Power on
                  </Button>
                  <Button
                    variant="destructive"
                    size="md"
                    disabled={isManuallyOff || isFullShutdown || pendingAction !== null}
                    isLoading={pendingAction === 'power_off'}
                    loadingText="Powering off"
                    onClick={() => setIsPowerModalOpen(true)}
                  >
                    Power off
                  </Button>
                </div>
              </div>
            </section>
          )}

          {/* Bag Service & Chassis Lock Card (SUPER_ADMIN & FIELD_STAFF) */}
          <section
            aria-label="Bag Service and Chassis Lock"
            className="flex-1 bg-surface-panel border border-border-hairline rounded flex flex-col justify-between"
          >
            <div>
              <header className="px-5 py-3.5 border-b border-border-hairline flex items-center justify-between">
                <h2 className="text-sm font-semibold text-text-primary">
                  Bag Service &amp; Chassis Lock
                </h2>
                {!isSuperAdmin && (
                  <span className="font-mono text-xs text-text-muted">{powerStateLabel}</span>
                )}
              </header>

              <div className="px-5 py-4 border-b border-border-hairline flex items-center justify-between gap-4">
                <div className="flex items-center gap-3">
                  <span className="text-sm font-medium text-text-primary">Chassis</span>
                  <Badge tone={isUnlocked ? 'cyan' : 'amber'}>
                    {isUnlocked ? 'UNLOCKED' : 'LOCKED'}
                  </Badge>
                </div>

                <Button
                  variant="secondary"
                  size="md"
                  disabled={isUnlocked || pendingAction !== null}
                  isLoading={pendingAction === 'unlock'}
                  loadingText="Unlocking"
                  onClick={() => void executeUnlock()}
                >
                  Unlock bin
                </Button>
              </div>

              <div className="p-5 flex flex-col gap-3">
                <div className="flex items-center justify-between">
                  <span className="text-xs font-medium text-text-muted">
                    Compartments ({isUnlocked ? 'Select swapped bags' : 'Unlock bin to select'})
                  </span>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
                  {QUADRANT_META.map((q) => {
                    const checked = checkedCategories.includes(q.category);
                    const pct = Math.round(getFillValue(activeBin, q.category));
                    return (
                      <label
                        key={q.category}
                        className={[
                          'flex items-center justify-between gap-2 px-3 py-3 rounded border select-none transition-colors duration-100',
                          !isUnlocked ? 'opacity-60 cursor-not-allowed' : 'cursor-pointer',
                          checked && isUnlocked
                            ? 'bg-surface-active border-accent-cyan text-text-primary'
                            : 'bg-surface-app border-border-hairline text-text-secondary hover:border-text-muted',
                        ].join(' ')}
                      >
                        <span className="flex items-center gap-2 min-w-0">
                          <input
                            type="checkbox"
                            checked={checked}
                            disabled={!isUnlocked || pendingAction !== null}
                            onChange={() => toggleCategory(q.category)}
                            className="w-4 h-4 rounded-sm bg-surface-panel border-border-hairline text-accent-cyan focus:ring-0"
                          />
                          <span className="text-xs font-medium truncate">{q.label}</span>
                        </span>
                        <span className="font-mono text-[11px] text-text-muted shrink-0">
                          {pct}%
                        </span>
                      </label>
                    );
                  })}
                </div>
              </div>
            </div>

            <div className="px-5 py-4 border-t border-border-hairline flex items-center justify-end gap-3">
              <Button
                variant="secondary"
                size="md"
                disabled={!isUnlocked || checkedCategories.length === 0 || pendingAction !== null}
                isLoading={pendingAction === 'reset'}
                loadingText="Resetting"
                onClick={() => setIsResetModalOpen(true)}
              >
                Reset bags
              </Button>
              <Button
                variant="primary"
                size="md"
                disabled={!isUnlocked || pendingAction !== null}
                isLoading={pendingAction === 'lock'}
                loadingText="Locking"
                onClick={() => void executeLock()}
              >
                Lock bin
              </Button>
            </div>
          </section>
        </div>
      </div>

      {/* BOTTOM FULL-WIDTH SERVICE HISTORY TABLE */}
      <section
        aria-label="Service History"
        className="bg-surface-panel border border-border-hairline rounded flex flex-col overflow-hidden"
      >
        <header className="px-5 py-3.5 border-b border-border-hairline flex items-center justify-between gap-4">
          <h2 className="text-sm font-semibold text-text-primary">Service History</h2>
          <span className="font-mono text-xs text-text-muted">{activeBin.bin_code} · AUDIT</span>
        </header>

        {isLoadingHistory ? (
          <div className="p-4">
            <SkeletonPanel rows={4} />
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
                    Timestamp
                  </th>
                  <th
                    scope="col"
                    className="px-5 py-2.5 text-[11px] font-semibold uppercase tracking-wider text-text-muted"
                  >
                    Employee ID
                  </th>
                  <th
                    scope="col"
                    className="px-5 py-2.5 text-[11px] font-semibold uppercase tracking-wider text-text-muted"
                  >
                    Action
                  </th>
                  <th
                    scope="col"
                    className="px-5 py-2.5 text-[11px] font-semibold uppercase tracking-wider text-text-muted"
                  >
                    Compartments Reset
                  </th>
                  <th
                    scope="col"
                    className="px-5 py-2.5 text-[11px] font-semibold uppercase tracking-wider text-text-muted text-right"
                  >
                    Resulting State
                  </th>
                </tr>
              </thead>
              <tbody className="divide-y divide-border-hairline text-xs">
                {history.length === 0 ? (
                  <tr>
                    <td colSpan={5} className="px-5 py-6 text-text-muted text-center">
                      No service actions logged for {activeBin.bin_code} yet.
                    </td>
                  </tr>
                ) : (
                  history.map((entry) => {
                    const stateBadge = formatResultingState(entry);
                    return (
                      <tr
                        key={entry.id}
                        className="hover:bg-surface-active transition-colors duration-100"
                      >
                        <td className="px-5 py-3 font-mono text-text-secondary whitespace-nowrap">
                          {formatDateTime24(entry.created_at)}
                        </td>
                        <td className="px-5 py-3 font-mono text-text-primary whitespace-nowrap">
                          {entry.actor_code}
                        </td>
                        <td className="px-5 py-3 text-text-primary">{formatHistoryAction(entry)}</td>
                        <td className="px-5 py-3 font-mono text-text-secondary">
                          {formatHistoryCompartments(entry)}
                        </td>
                        <td className="px-5 py-3 text-right whitespace-nowrap">
                          <Badge tone={stateBadge.tone}>{stateBadge.label}</Badge>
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

      <Modal
        isOpen={isPowerModalOpen}
        title={`Power off ${activeBin.bin_code}`}
        description={`Confirm shutting down ${activeBin.bin_code}. The bin will transition to MANUALLY_OFF and stop accepting customer disposals until powered back on.`}
        actionLabel="Power off"
        loadingLabel="Powering off"
        actionVariant="destructive"
        isLoading={pendingAction === 'power_off'}
        onConfirm={() => void executePower('off')}
        onCancel={() => setIsPowerModalOpen(false)}
      />

      <Modal
        isOpen={isResetModalOpen}
        title={`Reset bags on ${activeBin.bin_code}`}
        description={`Reset fill levels to 0% for: ${checkedCategories.join(', ')}. Confirm physical liner replacement before proceeding.`}
        actionLabel="Reset bags"
        loadingLabel="Resetting"
        actionVariant="primary"
        isLoading={pendingAction === 'reset'}
        onConfirm={() => void executeResetBags()}
        onCancel={() => setIsResetModalOpen(false)}
      />
    </AppShell>
  );
}
