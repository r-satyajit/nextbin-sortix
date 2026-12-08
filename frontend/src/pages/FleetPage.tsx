import { useCallback, useEffect, useMemo, useState } from 'react';
import { Sliders } from '@phosphor-icons/react';
import { ApiError, apiClient } from '../api/client';
import { AppShell } from '../components/layout/AppShell';
import { CircularBin3D, QUADRANT_META } from '../components/three/CircularBin3D';
import { Badge, binStateTone, wasteCategoryTone } from '../components/ui/Badge';
import { Button } from '../components/ui/Button';
import { SkeletonPanel } from '../components/ui/Skeleton';
import { useAuth } from '../context/AuthContext';
import { useTelemetry } from '../context/TelemetryContext';
import type { BinDropOut, BinOut, WasteCategory } from '../types/api';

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

export function FleetPage() {
  const { token, hasRole } = useAuth();
  const { bins, isLoadingBins, refreshBins, subscribe } = useTelemetry();

  const [selectedBinCode, setSelectedBinCode] = useState<string>('BIN-01');
  const [selectedCategory, setSelectedCategory] = useState<WasteCategory>('METAL');
  const [recentDrops, setRecentDrops] = useState<BinDropOut[]>([]);
  const [allDrops, setAllDrops] = useState<BinDropOut[]>([]);
  const [isLoadingDrops, setIsLoadingDrops] = useState(true);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  const [simFills, setSimFills] = useState<Record<WasteCategory, number>>({
    BIODEGRADABLE: 32,
    NON_BIODEGRADABLE: 64,
    METAL: 82,
    NON_SEGREGATABLE: 18,
  });
  const [isApplyingSim, setIsApplyingSim] = useState(false);
  const [simStatus, setSimStatus] = useState<string | null>(null);

  const isSuperAdmin = hasRole(['SUPER_ADMIN']);

  const activeBin = useMemo(() => {
    if (bins.length === 0) return null;
    return bins.find((b) => b.bin_code === selectedBinCode) ?? bins[0];
  }, [bins, selectedBinCode]);

  useEffect(() => {
    if (!activeBin) return;
    setSimFills({
      BIODEGRADABLE: Math.round(activeBin.fill_biodegradable),
      NON_BIODEGRADABLE: Math.round(activeBin.fill_non_biodegradable),
      METAL: Math.round(activeBin.fill_metal),
      NON_SEGREGATABLE: Math.round(activeBin.fill_non_segregatable),
    });
  }, [
    activeBin?.bin_code,
    activeBin?.fill_biodegradable,
    activeBin?.fill_non_biodegradable,
    activeBin?.fill_metal,
    activeBin?.fill_non_segregatable,
  ]);

  const loadDrops = useCallback(async () => {
    if (!token || !activeBin) return;
    setIsLoadingDrops(true);
    try {
      const [filtered, latestAll] = await Promise.all([
        apiClient.getBinDrops(token, activeBin.bin_code, selectedCategory, 6),
        apiClient.getBinDrops(token, activeBin.bin_code, undefined, 20),
      ]);
      setRecentDrops(filtered);
      setAllDrops(latestAll);
      setErrorMessage(null);
    } catch (err) {
      setErrorMessage(
        err instanceof ApiError ? err.message : 'Unable to load recent compartment drops',
      );
    } finally {
      setIsLoadingDrops(false);
    }
  }, [token, activeBin?.bin_code, selectedCategory]);

  useEffect(() => {
    void loadDrops();
  }, [loadDrops]);

  useEffect(() => {
    return subscribe((event) => {
      if (
        event.event === 'disposal.logged' ||
        event.event === 'bin.telemetry_updated' ||
        event.event === 'bin.state_changed'
      ) {
        void loadDrops();
      }
    });
  }, [subscribe, loadDrops]);

  const lastDropTimes = useMemo(() => {
    const map: Partial<Record<WasteCategory, string>> = {};
    for (const drop of allDrops) {
      if (!map[drop.category]) {
        map[drop.category] = formatTime24(drop.created_at);
      }
    }
    return map;
  }, [allDrops]);

  const selectedMeta =
    QUADRANT_META.find((q) => q.category === selectedCategory) ?? QUADRANT_META[0];

  const handleApplyFill = async () => {
    if (!token || !activeBin) return;
    setIsApplyingSim(true);
    setSimStatus(null);
    setErrorMessage(null);
    try {
      await apiClient.simulateFills(token, activeBin.bin_code, {
        fill_biodegradable: simFills.BIODEGRADABLE,
        fill_non_biodegradable: simFills.NON_BIODEGRADABLE,
        fill_metal: simFills.METAL,
        fill_non_segregatable: simFills.NON_SEGREGATABLE,
      });
      await refreshBins();
      setSimStatus('Simulated fills applied');
    } catch (err) {
      setErrorMessage(
        err instanceof ApiError ? err.message : 'Failed to apply simulated fill telemetry',
      );
    } finally {
      setIsApplyingSim(false);
    }
  };

  if (isLoadingBins && !activeBin) {
    return (
      <AppShell title="Fleet & 3D Bin" defaultDrawerOpen={true}>
        <div className="grid grid-cols-1 xl:grid-cols-[62fr_38fr] gap-5">
          <SkeletonPanel rows={8} />
          <SkeletonPanel rows={6} />
        </div>
      </AppShell>
    );
  }

  if (!activeBin) {
    return (
      <AppShell title="Fleet & 3D Bin" defaultDrawerOpen={true}>
        <div className="bg-surface-panel border border-border-hairline rounded p-6 text-xs text-text-muted">
          No bins registered in fleet telemetry.
        </div>
      </AppShell>
    );
  }

  return (
    <AppShell title={`Fleet & 3D Bin · ${activeBin.bin_code}`} defaultDrawerOpen={true}>
      {errorMessage && (
        <div
          role="alert"
          className="px-4 py-2.5 rounded bg-red-tint border border-accent-red text-xs font-medium text-red-text"
        >
          {errorMessage}
        </div>
      )}

      <div className="grid grid-cols-1 xl:grid-cols-[62fr_38fr] gap-5 items-stretch">
        {/* LEFT / CENTER DOMINANT 3D VIEWPORT */}
        <section
          aria-label="3D rotary carousel viewport"
          className="bg-surface-panel border border-border-hairline rounded flex flex-col overflow-hidden"
        >
          <header className="px-4 py-3 border-b border-border-hairline flex flex-wrap items-center justify-between gap-2">
            <div className="flex flex-wrap items-center gap-2.5">
              <h2 className="text-sm font-semibold text-text-primary whitespace-nowrap">
                Rotary Carousel · 4-Quarter Bin Model
              </h2>
              <span className="px-2 py-0.5 rounded bg-surface-app border border-border-hairline font-mono text-xs text-text-primary whitespace-nowrap">
                {String(selectedMeta.angleDeg).padStart(3, '0')}° · Active: {selectedMeta.label}
              </span>
            </div>

            <div className="flex items-center gap-2.5 shrink-0">
              <Badge tone={binStateTone(activeBin.state)}>{activeBin.state}</Badge>
              <span className="font-mono text-xs text-text-muted">
                {activeBin.last_heartbeat_at
                  ? `Sync ${formatTime24(activeBin.last_heartbeat_at)}`
                  : activeBin.zone}
              </span>
            </div>
          </header>

          <CircularBin3D
            bin={activeBin}
            activeQuadrant={selectedCategory}
            selectedCategory={selectedCategory}
            onSelectCategory={setSelectedCategory}
            lastDropTimes={lastDropTimes}
            heightClassName="min-h-[540px] flex-1"
          />
        </section>

        {/* RIGHT TELEMETRY & SIMULATOR RAIL */}
        <aside aria-label="Telemetry and inspection rail" className="flex flex-col gap-5">
          {bins.length > 1 && (
            <section className="bg-surface-panel border border-border-hairline rounded p-4 flex flex-col gap-2.5">
              <span className="text-xs font-semibold uppercase tracking-wider text-text-secondary">
                Bin Fleet Selector
              </span>
              <div className="grid grid-cols-3 gap-2">
                {bins.map((b) => {
                  const active = b.bin_code === activeBin.bin_code;
                  return (
                    <button
                      key={b.bin_code}
                      type="button"
                      onClick={() => setSelectedBinCode(b.bin_code)}
                      className={[
                        'px-3 py-2 rounded border font-mono text-xs font-semibold transition-colors duration-100',
                        active
                          ? 'bg-surface-active border-accent-emerald text-text-primary'
                          : 'bg-surface-app border-border-hairline text-text-secondary hover:bg-surface-active',
                      ].join(' ')}
                    >
                      {b.bin_code}
                    </button>
                  );
                })}
              </div>
            </section>
          )}

          {/* Compartment Fill Bars */}
          <section className="bg-surface-panel border border-border-hairline rounded flex flex-col overflow-hidden">
            <header className="px-4 py-3 border-b border-border-hairline flex items-center justify-between">
              <h2 className="text-sm font-semibold text-text-primary">Compartment Fill Levels</h2>
              <span className="font-mono text-xs text-text-muted">
                {activeBin.bin_code} · {activeBin.capacity_liters.toFixed(1)}L
              </span>
            </header>

            <div className="p-3 flex flex-col gap-2">
              {QUADRANT_META.map((q) => {
                const pct = getFillValue(activeBin, q.category);
                const clamped = Math.min(100, Math.max(0, pct));
                const isSelected = selectedCategory === q.category;
                const barClass =
                  q.category === 'BIODEGRADABLE'
                    ? 'bg-accent-emerald'
                    : q.category === 'NON_BIODEGRADABLE'
                      ? 'bg-accent-blue'
                      : q.category === 'METAL'
                        ? 'bg-accent-amber'
                        : 'bg-accent-red';

                return (
                  <button
                    key={q.category}
                    type="button"
                    onClick={() => setSelectedCategory(q.category)}
                    className={[
                      'w-full p-2.5 rounded border text-left flex flex-col gap-1.5 transition-colors duration-100 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent-emerald',
                      isSelected
                        ? 'bg-surface-active border-accent-emerald'
                        : 'bg-surface-app border-border-hairline hover:bg-surface-active',
                    ].join(' ')}
                  >
                    <div className="flex items-center justify-between gap-2 text-xs">
                      <div className="flex items-center gap-2">
                        <span className="font-medium text-text-primary">{q.label}</span>
                        <span className="font-mono text-[11px] text-text-muted">
                          {String(q.angleDeg).padStart(3, '0')}°
                        </span>
                        {pct >= 100 && <Badge tone="red">FULL</Badge>}
                        {pct >= 80 && pct < 100 && <Badge tone="amber">WARNING</Badge>}
                      </div>
                      <span className="font-mono font-semibold text-text-primary">
                        {Math.round(pct)}%
                      </span>
                    </div>
                    <div className="w-full h-2 rounded-sm bg-bar-track overflow-hidden">
                      <div
                        className={`h-full rounded-sm transition-all duration-200 ${barClass}`}
                        style={{ width: `${clamped}%` }}
                      />
                    </div>
                  </button>
                );
              })}
            </div>
          </section>

          {/* Selected Compartment Recent Drops */}
          <section className="bg-surface-panel border border-border-hairline rounded flex flex-col overflow-hidden">
            <header className="px-4 py-3 border-b border-border-hairline flex items-center justify-between gap-2">
              <h2 className="text-sm font-semibold text-text-primary">Recent Compartment Drops</h2>
              <Badge tone={wasteCategoryTone(selectedCategory)}>{selectedMeta.label}</Badge>
            </header>

            {isLoadingDrops ? (
              <div className="p-3">
                <SkeletonPanel rows={3} />
              </div>
            ) : recentDrops.length === 0 ? (
              <div className="px-4 py-4 text-xs text-text-muted">
                No recent drops recorded in {selectedMeta.label}.
              </div>
            ) : (
              <div className="divide-y divide-border-hairline">
                {recentDrops.map((drop) => (
                  <div
                    key={drop.id}
                    className="px-4 py-2.5 flex items-center justify-between gap-3 text-xs"
                  >
                    <div className="flex items-center gap-2.5 min-w-0">
                      <span className="font-mono text-text-muted shrink-0">
                        {formatTime24(drop.created_at)}
                      </span>
                      <span className="text-text-primary font-medium truncate">
                        {drop.object_name}
                      </span>
                    </div>
                    <div className="flex items-center gap-2 shrink-0 font-mono text-[11px] text-text-secondary">
                      <span>{Math.round(drop.confidence * 100)}%</span>
                      <span>{drop.user_code ?? 'ANON'}</span>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </section>

          {/* SUPER_ADMIN Hardware Simulator Strip */}
          {isSuperAdmin && (
            <section
              aria-label="Hardware Simulator"
              className="bg-surface-panel border border-border-hairline rounded flex flex-col overflow-hidden"
            >
              <header className="px-4 py-3 border-b border-border-hairline bg-surface-chrome flex items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                  <Sliders size={15} weight="bold" className="text-accent-emerald" aria-hidden="true" />
                  <h2 className="text-xs font-semibold uppercase tracking-wider text-text-primary">
                    Hardware Simulator ({activeBin.bin_code})
                  </h2>
                </div>
                <Badge tone="slate">ADMIN SIMULATOR</Badge>
              </header>

              <div className="p-4 flex flex-col gap-3">
                {QUADRANT_META.map((q) => (
                  <div key={q.category} className="flex flex-col gap-1">
                    <div className="flex items-center justify-between text-xs">
                      <label htmlFor={`sim-${q.category}`} className="text-text-secondary font-medium">
                        {q.label}
                      </label>
                      <span className="font-mono text-text-primary font-semibold">
                        {simFills[q.category]}%
                      </span>
                    </div>
                    <input
                      id={`sim-${q.category}`}
                      type="range"
                      min={0}
                      max={100}
                      step={1}
                      value={simFills[q.category]}
                      onChange={(e) => {
                        const val = Number(e.target.value);
                        setSimFills((prev) => ({ ...prev, [q.category]: val }));
                        setSimStatus(null);
                      }}
                      className="w-full accent-accent-emerald cursor-pointer"
                    />
                  </div>
                ))}

                {simStatus && (
                  <div
                    role="status"
                    className="px-3 py-1.5 rounded bg-emerald-tint border border-accent-emerald text-xs text-emerald-text font-medium"
                  >
                    {simStatus}
                  </div>
                )}

                <div className="pt-1 flex items-center justify-end">
                  <Button
                    variant="primary"
                    size="sm"
                    isLoading={isApplyingSim}
                    loadingText="Applying"
                    onClick={() => void handleApplyFill()}
                  >
                    Apply fill
                  </Button>
                </div>
              </div>
            </section>
          )}
        </aside>
      </div>
    </AppShell>
  );
}
