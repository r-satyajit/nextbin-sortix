import { useCallback, useEffect, useMemo, useState } from 'react';
import { ArrowsClockwise, CheckCircle, Warning } from '@phosphor-icons/react';
import { ApiError, apiClient } from '../api/client';
import { AppShell } from '../components/layout/AppShell';
import { Badge, wasteCategoryTone, type BadgeTone } from '../components/ui/Badge';
import { Button } from '../components/ui/Button';
import { SkeletonPanel } from '../components/ui/Skeleton';
import { useAuth } from '../context/AuthContext';
import { useTelemetry } from '../context/TelemetryContext';
import type { DisputeOut, WasteCategory } from '../types/api';

type QueueFilter = 'PENDING' | 'REVIEWED' | 'DISPUTED' | 'ALL';

const WASTE_CATEGORIES: readonly WasteCategory[] = [
  'BIODEGRADABLE',
  'NON_BIODEGRADABLE',
  'METAL',
  'NON_SEGREGATABLE',
];

const CATEGORY_HEX: Record<WasteCategory, string> = {
  BIODEGRADABLE: '#10B981',
  NON_BIODEGRADABLE: '#3B82F6',
  METAL: '#F59E0B',
  NON_SEGREGATABLE: '#EF4444',
};

const CATEGORY_ANGLE: Record<WasteCategory, number> = {
  BIODEGRADABLE: 0,
  NON_BIODEGRADABLE: 90,
  METAL: 180,
  NON_SEGREGATABLE: 270,
};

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

function formatDateTime24(iso: string): string {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return iso;
  return `${date.toISOString().slice(0, 10)} ${date.toTimeString().slice(0, 8)}`;
}

function formatInr(amount: number): string {
  return `₹${amount.toLocaleString('en-IN', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  })}`;
}

function disputeStatusTone(status: string): BadgeTone {
  switch (status) {
    case 'APPROVED':
      return 'emerald';
    case 'REJECTED':
      return 'slate';
    default:
      return 'amber';
  }
}

function toSvgDataUri(svgText: string): string {
  return `data:image/svg+xml;utf8,${encodeURIComponent(svgText)}`;
}

export function DisputesPage() {
  const { token } = useAuth();
  const { subscribe } = useTelemetry();

  const [disputes, setDisputes] = useState<DisputeOut[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [feedbackMessage, setFeedbackMessage] = useState<string | null>(null);

  const [activeFilter, setActiveFilter] = useState<QueueFilter>('PENDING');
  const [selectedCode, setSelectedCode] = useState<string | null>(null);
  const [overrideCategory, setOverrideCategory] = useState<WasteCategory>('METAL');
  const [reviewNote, setReviewNote] = useState('');
  const [submittingMode, setSubmittingMode] = useState<'approve' | 'override' | null>(null);

  const loadDisputes = useCallback(async () => {
    if (!token) return;
    try {
      const data = await apiClient.getDisputes(token);
      setDisputes(data);
      setErrorMessage(null);
    } catch (err) {
      setErrorMessage(
        err instanceof ApiError
          ? err.message
          : 'Failed to load AI dispute queue. Verify backend connectivity',
      );
    } finally {
      setIsLoading(false);
    }
  }, [token]);

  useEffect(() => {
    void loadDisputes();
  }, [loadDisputes]);

  useEffect(() => {
    return subscribe((event) => {
      if (
        event.event === 'dispute.updated' ||
        event.event === 'disposal.logged' ||
        event.event === 'economics.updated'
      ) {
        void loadDisputes();
      }
    });
  }, [subscribe, loadDisputes]);

  const counts = useMemo(() => {
    const pending = disputes.filter((d) => d.status === 'PENDING').length;
    const reviewed = disputes.filter(
      (d) => d.status === 'APPROVED' || d.status === 'REJECTED',
    ).length;
    const disputed = disputes.filter((d) => Boolean(d.reason)).length;
    return { pending, reviewed, disputed, all: disputes.length };
  }, [disputes]);

  const filteredDisputes = useMemo(() => {
    switch (activeFilter) {
      case 'PENDING':
        return disputes.filter((d) => d.status === 'PENDING');
      case 'REVIEWED':
        return disputes.filter(
          (d) => d.status === 'APPROVED' || d.status === 'REJECTED',
        );
      case 'DISPUTED':
        return disputes.filter((d) => Boolean(d.reason));
      case 'ALL':
        return disputes;
    }
  }, [disputes, activeFilter]);

  const selectedDispute = useMemo(() => {
    if (filteredDisputes.length === 0) return null;
    const found = filteredDisputes.find((d) => d.dispute_code === selectedCode);
    return found ?? filteredDisputes[0];
  }, [filteredDisputes, selectedCode]);

  useEffect(() => {
    if (selectedDispute) {
      setOverrideCategory(selectedDispute.claimed_category);
      setReviewNote('');
    }
  }, [selectedDispute?.dispute_code]);

  const handleResolve = async (mode: 'approve' | 'override') => {
    if (!token || !selectedDispute) return;
    setSubmittingMode(mode);
    setErrorMessage(null);
    setFeedbackMessage(null);

    try {
      const payload =
        mode === 'approve'
          ? {
              decision: 'REJECTED' as const,
              review_notes:
                reviewNote.trim() || 'Original AI classification verified by reviewer.',
            }
          : {
              decision: 'APPROVED' as const,
              corrected_category: overrideCategory,
              review_notes:
                reviewNote.trim() || `Category overridden to ${overrideCategory}.`,
            };

      const res = await apiClient.resolveDispute(
        token,
        selectedDispute.dispute_code,
        payload,
      );
      setDisputes((prev) =>
        prev.map((item) =>
          item.dispute_code === res.dispute.dispute_code ? res.dispute : item,
        ),
      );
      setReviewNote('');
      if (mode === 'approve') {
        setFeedbackMessage(
          `${res.dispute.dispute_code}: Original classification confirmed; reward ledger unchanged.`,
        );
      } else {
        setFeedbackMessage(
          `${res.dispute.dispute_code}: Category updated to ${res.dispute.claimed_category} (wallet delta ${formatInr(res.reward_delta_inr)}).`,
        );
      }
    } catch (err) {
      setErrorMessage(
        err instanceof ApiError
          ? err.message
          : 'Failed to save audit verdict. Retry or inspect session status',
      );
    } finally {
      setSubmittingMode(null);
    }
  };

  const tabs: readonly { key: QueueFilter; label: string; count: number }[] = [
    { key: 'PENDING', label: 'Pending', count: counts.pending },
    { key: 'REVIEWED', label: 'Reviewed', count: counts.reviewed },
    { key: 'DISPUTED', label: 'Disputed', count: counts.disputed },
    { key: 'ALL', label: 'All', count: counts.all },
  ];

  const bboxStyle = useMemo(() => {
    if (!selectedDispute || selectedDispute.bbox_json.length < 4) return null;
    const [ymin, xmin, ymax, xmax] = selectedDispute.bbox_json;
    const left = Math.max(0, Math.min(95, xmin / 10));
    const top = Math.max(0, Math.min(95, ymin / 10));
    const width = Math.max(5, Math.min(100 - left, (xmax - xmin) / 10));
    const height = Math.max(5, Math.min(100 - top, (ymax - ymin) / 10));
    return {
      left: `${left}%`,
      top: `${top}%`,
      width: `${width}%`,
      height: `${height}%`,
      borderColor: CATEGORY_HEX[selectedDispute.original_category],
    };
  }, [selectedDispute]);

  const confidencePct =
    selectedDispute?.confidence != null
      ? Math.round(selectedDispute.confidence * 100)
      : null;

  return (
    <AppShell
      title="AI Audit & Dispute Queue"
      defaultDrawerOpen={false}
      pendingDisputesCount={counts.pending}
    >
      {/* Top Status & Refresh Bar */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-2.5 text-xs text-text-muted">
          <span className="font-mono text-text-primary font-semibold">
            {counts.pending} Pending
          </span>
          <span aria-hidden="true">/</span>
          <span className="font-mono">{counts.reviewed} Reviewed</span>
          <span aria-hidden="true">/</span>
          <span className="font-mono">{counts.all} Total</span>
        </div>

        <Button
          variant="secondary"
          size="sm"
          isLoading={isLoading && disputes.length > 0}
          loadingText="Refreshing"
          onClick={() => void loadDisputes()}
        >
          <ArrowsClockwise size={14} weight="bold" aria-hidden="true" />
          <span>Refresh queue</span>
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

      {isLoading && disputes.length === 0 ? (
        <div className="grid grid-cols-1 lg:grid-cols-[38fr_62fr] gap-5">
          <SkeletonPanel rows={5} />
          <SkeletonPanel rows={7} />
        </div>
      ) : (
        <div className="grid grid-cols-1 lg:grid-cols-[38fr_62fr] gap-5 items-stretch">
          {/* LEFT COLUMN — DISPUTE QUEUE */}
          <section
            aria-label="Audit and Dispute Queue"
            className="bg-surface-panel border border-border-hairline rounded flex flex-col overflow-hidden"
          >
            <header
              role="tablist"
              aria-label="Queue filter tabs"
              className="px-3 border-b border-border-hairline bg-surface-chrome flex items-center gap-1 overflow-x-auto"
            >
              {tabs.map((tab) => {
                const isSelected = activeFilter === tab.key;
                return (
                  <button
                    key={tab.key}
                    type="button"
                    role="tab"
                    aria-selected={isSelected}
                    onClick={() => setActiveFilter(tab.key)}
                    className={[
                      'px-3 py-3 text-xs whitespace-nowrap inline-flex items-center gap-2 border-b-2 transition-colors duration-100',
                      'focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-accent-emerald',
                      isSelected
                        ? 'bg-surface-active font-semibold text-text-primary border-accent-emerald'
                        : 'bg-transparent font-medium text-text-muted border-transparent hover:text-text-primary',
                    ].join(' ')}
                  >
                    <span>{tab.label}</span>
                    <span className="px-1.5 py-0.5 rounded bg-surface-app border border-border-hairline font-mono text-[11px] text-text-secondary">
                      {tab.count}
                    </span>
                  </button>
                );
              })}
            </header>

            <div className="divide-y divide-border-hairline flex-1 max-h-[680px] overflow-y-auto">
              {filteredDisputes.length === 0 ? (
                <div className="px-4 py-10 text-center text-xs text-text-muted">
                  No records match the {activeFilter.toLowerCase()} filter.
                </div>
              ) : (
                filteredDisputes.map((item) => {
                  const isSelected =
                    selectedDispute?.dispute_code === item.dispute_code;
                  const rowConfPct =
                    item.confidence != null
                      ? `${Math.round(item.confidence * 100)}%`
                      : '--';

                  return (
                    <button
                      key={item.dispute_code}
                      type="button"
                      onClick={() => setSelectedCode(item.dispute_code)}
                      className={[
                        'w-full text-left px-4 py-3.5 flex items-start gap-3 transition-colors duration-100',
                        'focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-accent-emerald',
                        isSelected
                          ? 'bg-surface-active ring-1 ring-inset ring-accent-emerald'
                          : 'bg-transparent hover:bg-surface-active',
                      ].join(' ')}
                    >
                      <div className="w-11 h-11 shrink-0 rounded-sm bg-surface-app border border-border-hairline overflow-hidden">
                        <img
                          src={toSvgDataUri(item.snapshot_svg)}
                          alt={item.object_name ?? item.dispute_code}
                          className="w-full h-full object-cover"
                        />
                      </div>

                      <div className="flex-1 min-w-0 flex flex-col gap-1.5">
                        <div className="w-full flex items-center justify-between gap-2">
                          <div className="flex items-center gap-1.5 min-w-0">
                            <span className="font-mono text-xs font-semibold text-text-primary">
                              {item.dispute_code}
                            </span>
                            <span className="text-text-muted" aria-hidden="true">
                              ·
                            </span>
                            <span className="font-mono text-xs text-text-secondary">
                              {item.user_code ?? `USR-${item.app_user_id}`}
                            </span>
                            <span className="text-text-muted" aria-hidden="true">
                              ·
                            </span>
                            <span className="font-mono text-[11px] text-text-muted">
                              {item.bin_code ?? 'BIN-01'}
                            </span>
                          </div>
                          <span className="font-mono text-[11px] text-text-muted shrink-0">
                            {formatTime24(item.created_at)}
                          </span>
                        </div>

                        <div className="flex items-center justify-between gap-2">
                          <span className="text-xs font-medium text-text-primary truncate">
                            {item.object_name ?? 'Classified item'}
                          </span>
                          <span className="font-mono text-[11px] text-text-secondary shrink-0">
                            {rowConfPct} conf
                          </span>
                        </div>

                        <div className="flex flex-wrap items-center gap-1.5 font-mono text-[11px]">
                          <Badge tone={wasteCategoryTone(item.original_category)}>
                            {item.original_category}
                          </Badge>
                          <span className="text-text-muted" aria-hidden="true">
                            -&gt;
                          </span>
                          <Badge tone={wasteCategoryTone(item.claimed_category)}>
                            {item.claimed_category}
                          </Badge>
                          {item.status !== 'PENDING' && (
                            <Badge tone={disputeStatusTone(item.status)}>
                              {item.status}
                            </Badge>
                          )}
                        </div>
                      </div>
                    </button>
                  );
                })
              )}
            </div>
          </section>

          {/* RIGHT COLUMN — REVIEW INSPECTOR */}
          <section
            aria-label="Review Inspector"
            className="bg-surface-panel border border-border-hairline rounded flex flex-col justify-between overflow-hidden"
          >
            {!selectedDispute ? (
              <div className="p-8 text-center text-xs text-text-muted">
                Select a queue item to inspect its classification snapshot and resolve the claim.
              </div>
            ) : (
              <>
                <div>
                  <header className="px-5 py-3.5 border-b border-border-hairline flex items-center justify-between gap-4 bg-surface-chrome">
                    <div className="flex items-center gap-2 min-w-0">
                      <h2 className="text-sm font-semibold text-text-primary truncate">
                        <span className="font-mono">{selectedDispute.dispute_code}</span>
                        <span className="text-text-muted mx-1.5" aria-hidden="true">
                          ·
                        </span>
                        <span>{selectedDispute.object_name ?? 'Review Inspector'}</span>
                      </h2>
                    </div>
                    <Badge tone={disputeStatusTone(selectedDispute.status)}>
                      {selectedDispute.status}
                    </Badge>
                  </header>

                  <div className="p-5 flex flex-col gap-5">
                    {/* Captured Object Snapshot */}
                    <div className="flex flex-col gap-2">
                      <div className="flex items-center justify-between text-xs">
                        <span className="font-medium text-text-muted">
                          Captured Object Snapshot
                        </span>
                        <span className="font-mono text-[11px] text-text-secondary">
                          {selectedDispute.bin_code ?? 'BIN-01'} ·{' '}
                          {formatDateTime24(selectedDispute.created_at)}
                        </span>
                      </div>

                      <div className="relative w-full aspect-video max-h-[290px] bg-surface-app border border-border-hairline rounded-sm overflow-hidden">
                        <img
                          src={toSvgDataUri(selectedDispute.snapshot_svg)}
                          alt={`Inspection snapshot for ${selectedDispute.object_name ?? selectedDispute.dispute_code}`}
                          className="w-full h-full object-contain select-none"
                        />

                        {bboxStyle && (
                          <div
                            style={{
                              left: bboxStyle.left,
                              top: bboxStyle.top,
                              width: bboxStyle.width,
                              height: bboxStyle.height,
                              border: `2px solid ${bboxStyle.borderColor}`,
                            }}
                            className="absolute pointer-events-none"
                          >
                            <div
                              style={{
                                left: '-2px',
                                bottom: '100%',
                                borderColor: bboxStyle.borderColor,
                              }}
                              className="absolute px-2 py-0.5 bg-surface-chrome border font-mono text-[11px] font-medium text-text-primary whitespace-nowrap"
                            >
                              {selectedDispute.original_category} ·{' '}
                              {confidencePct !== null ? `${confidencePct}%` : '--'}
                            </div>
                          </div>
                        )}
                      </div>
                    </div>

                    {/* 2x2 Inspector Metadata Grid */}
                    <div className="bg-surface-app border border-border-hairline rounded grid grid-cols-1 md:grid-cols-2">
                      <div className="px-4 py-3 border-b md:border-r border-border-hairline flex flex-col gap-1.5">
                        <span className="text-[11px] font-medium uppercase tracking-wider text-text-muted">
                          Original Prediction &amp; Adapter
                        </span>
                        <div className="flex flex-wrap items-center gap-2">
                          <Badge tone={wasteCategoryTone(selectedDispute.original_category)}>
                            {selectedDispute.original_category}
                          </Badge>
                          <span className="font-mono text-xs text-text-secondary">
                            adapter: {selectedDispute.adapter_mode ?? 'mock'}
                          </span>
                          <span className="font-mono text-xs text-text-muted">
                            ({CATEGORY_ANGLE[selectedDispute.original_category]} deg)
                          </span>
                        </div>
                      </div>

                      <div className="px-4 py-3 border-b border-border-hairline flex flex-col gap-1.5">
                        <span className="text-[11px] font-medium uppercase tracking-wider text-text-muted">
                          Confidence Breakdown
                        </span>
                        <div className="flex items-center gap-3">
                          <div className="flex-1 h-2 rounded-sm bg-bar-track overflow-hidden">
                            <div
                              className="h-full rounded-sm"
                              style={{
                                width: `${confidencePct ?? 0}%`,
                                backgroundColor:
                                  CATEGORY_HEX[selectedDispute.original_category],
                              }}
                            />
                          </div>
                          <span className="font-mono text-xs font-semibold text-text-primary">
                            {confidencePct !== null ? `${confidencePct}%` : '--'}
                          </span>
                        </div>
                      </div>

                      <div className="px-4 py-3 border-b md:border-b-0 md:border-r border-border-hairline flex flex-col gap-1">
                        <span className="text-[11px] font-medium uppercase tracking-wider text-text-muted">
                          Dispute Reason ({selectedDispute.user_code ?? `USR-${selectedDispute.app_user_id}`})
                        </span>
                        <span className="text-xs text-text-primary leading-relaxed">
                          {selectedDispute.reason}
                        </span>
                      </div>

                      <div className="px-4 py-3 flex flex-col gap-1.5">
                        <span className="text-[11px] font-medium uppercase tracking-wider text-text-muted">
                          Claimed Category &amp; Ledger Impact
                        </span>
                        <div className="flex flex-wrap items-center gap-2">
                          <Badge tone={wasteCategoryTone(selectedDispute.claimed_category)}>
                            {selectedDispute.claimed_category}
                          </Badge>
                          <span className="font-mono text-xs text-text-secondary">
                            Purity{' '}
                            {selectedDispute.user_purity_rate != null
                              ? `${(selectedDispute.user_purity_rate * 100).toFixed(1)}%`
                              : '--'}
                          </span>
                          <span className="font-mono text-xs text-text-muted">
                            · Logged {formatInr(selectedDispute.user_reward_inr ?? 0)}
                          </span>
                        </div>
                      </div>
                    </div>
                  </div>
                </div>

                {/* Resolution Controls */}
                <div className="px-5 py-4 border-t border-border-hairline bg-surface-chrome flex flex-col gap-4">
                  {selectedDispute.status === 'PENDING' ? (
                    <>
                      <div className="grid grid-cols-1 md:grid-cols-[38fr_62fr] gap-4">
                        <div className="flex flex-col gap-1.5">
                          <label
                            htmlFor="override-category"
                            className="text-xs font-medium text-text-muted"
                          >
                            Override category
                          </label>
                          <select
                            id="override-category"
                            value={overrideCategory}
                            onChange={(e) =>
                              setOverrideCategory(e.target.value as WasteCategory)
                            }
                            className="w-full bg-surface-panel border border-border-hairline rounded px-3 py-2 font-mono text-xs font-medium text-text-primary focus:outline-none focus:border-accent-emerald"
                          >
                            {WASTE_CATEGORIES.map((cat) => (
                              <option key={cat} value={cat}>
                                {cat}
                              </option>
                            ))}
                          </select>
                        </div>

                        <div className="flex flex-col gap-1.5">
                          <label
                            htmlFor="reviewer-note"
                            className="text-xs font-medium text-text-muted"
                          >
                            Reviewer note (optional)
                          </label>
                          <input
                            id="reviewer-note"
                            type="text"
                            value={reviewNote}
                            onChange={(e) => setReviewNote(e.target.value)}
                            placeholder="Add verification note..."
                            className="w-full bg-surface-panel border border-border-hairline rounded px-3 py-2 text-xs text-text-primary placeholder-text-muted focus:outline-none focus:border-accent-emerald"
                          />
                        </div>
                      </div>

                      <div className="flex flex-wrap items-center justify-end gap-3">
                        <Button
                          variant="secondary"
                          isLoading={submittingMode === 'approve'}
                          loadingText="Confirming"
                          disabled={submittingMode !== null}
                          onClick={() => void handleResolve('approve')}
                        >
                          Approve classification
                        </Button>
                        <Button
                          variant="primary"
                          isLoading={submittingMode === 'override'}
                          loadingText="Saving"
                          disabled={submittingMode !== null}
                          onClick={() => void handleResolve('override')}
                        >
                          Save decision
                        </Button>
                      </div>
                    </>
                  ) : (
                    <div className="flex flex-wrap items-center justify-between gap-3 text-xs">
                      <div className="flex flex-col gap-1">
                        <span className="font-medium text-text-primary">
                          Resolved by{' '}
                          <span className="font-mono">
                            {selectedDispute.reviewer_code ?? 'REVIEWER'}
                          </span>
                          {selectedDispute.resolved_at
                            ? ` at ${formatDateTime24(selectedDispute.resolved_at)}`
                            : ''}
                        </span>
                        <span className="text-text-muted">
                          {selectedDispute.review_notes || 'No reviewer note recorded.'}
                        </span>
                      </div>
                      <Badge tone={disputeStatusTone(selectedDispute.status)}>
                        {selectedDispute.status}
                      </Badge>
                    </div>
                  )}
                </div>
              </>
            )}
          </section>
        </div>
      )}
    </AppShell>
  );
}
