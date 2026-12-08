import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { ArrowsClockwise, Info, Warning } from '@phosphor-icons/react';
import { Link } from 'react-router-dom';
import { ApiError, apiClient } from '../api/client';
import { AppShell } from '../components/layout/AppShell';
import { Badge, binStateTone, wasteCategoryTone } from '../components/ui/Badge';
import { Button } from '../components/ui/Button';
import { SkeletonBlock, SkeletonPanel } from '../components/ui/Skeleton';
import { VisionViewport, type BenchMode } from '../components/vision/VisionViewport';
import { useAuth } from '../context/AuthContext';
import { useTelemetry } from '../context/TelemetryContext';
import type {
  BinOut,
  LeaderboardEntryOut,
  VisionClassifyResponse,
  VisionProviderStatusResponse,
  VisionRunOut,
  WasteCategory,
} from '../types/api';

const ADAPTER_LABELS: Record<string, string> = {
  mock: 'MockVisionAdapter',
  gemini: 'GeminiVisionAdapter',
  yolo: 'YoloVisionAdapter',
};

const CATEGORY_BAR_COLOR: Record<WasteCategory, string> = {
  BIODEGRADABLE: 'bg-accent-emerald',
  NON_BIODEGRADABLE: 'bg-accent-blue',
  METAL: 'bg-accent-amber',
  NON_SEGREGATABLE: 'bg-accent-red',
};

const CATEGORY_ANGLES: Record<WasteCategory, number> = {
  BIODEGRADABLE: 0,
  NON_BIODEGRADABLE: 90,
  METAL: 180,
  NON_SEGREGATABLE: 270,
};

const ACCEPTED_MIME_TYPES = new Set(['image/jpeg', 'image/png', 'image/webp']);

function formatAdapterName(provider: string): string {
  return ADAPTER_LABELS[provider.toLowerCase()] ?? provider;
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

function getBinBlockReason(bin: BinOut | null): string | null {
  if (!bin) return null;
  const compartments: readonly { category: WasteCategory; fill: number }[] = [
    { category: 'BIODEGRADABLE', fill: bin.fill_biodegradable },
    { category: 'NON_BIODEGRADABLE', fill: bin.fill_non_biodegradable },
    { category: 'METAL', fill: bin.fill_metal },
    { category: 'NON_SEGREGATABLE', fill: bin.fill_non_segregatable },
  ];
  const full = compartments.find((c) => c.fill >= 100);
  if (full) {
    return `${bin.bin_code} locked: ${full.category} reached 100%. Swap bag to restore power`;
  }
  if (bin.state === 'FULL_SHUTDOWN') {
    return `${bin.bin_code} locked: COMPARTMENT reached 100%. Swap bag to restore power`;
  }
  if (bin.state === 'MANUALLY_OFF') {
    return `${bin.bin_code} is MANUALLY_OFF. Power on from Remote Control to log drops`;
  }
  if (bin.state === 'SERVICE_UNLOCKED') {
    return `${bin.bin_code} is SERVICE_UNLOCKED for maintenance. Lock bin before logging drops`;
  }
  return null;
}

function mapCameraError(err: unknown): string {
  if (err instanceof DOMException) {
    if (err.name === 'NotAllowedError' || err.name === 'PermissionDeniedError') {
      return 'Camera blocked. Allow webcam permission in browser settings';
    }
    if (err.name === 'NotFoundError' || err.name === 'DevicesNotFoundError') {
      return 'No camera detected. Upload a JPEG, PNG, or WebP image instead';
    }
    if (err.name === 'NotReadableError' || err.name === 'TrackStartError') {
      return 'Camera in use by another application. Close it or upload an image';
    }
  }
  return 'Camera unavailable. Upload a JPEG, PNG, or WebP image instead';
}

export function VisionPage() {
  const { token, hasRole } = useAuth();
  const { bins, refreshBins, subscribe } = useTelemetry();

  const videoRef = useRef<HTMLVideoElement | null>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const previewUrlRef = useRef<string | null>(null);

  const [isCameraActive, setIsCameraActive] = useState(false);
  const [isCameraStarting, setIsCameraStarting] = useState(false);
  const [cameraError, setCameraError] = useState<string | null>(null);
  const [previewUrl, setPreviewUrl] = useState<string | null>(null);
  const [sourceMeta, setSourceMeta] = useState<string>('No active source');

  const [providerStatus, setProviderStatus] = useState<VisionProviderStatusResponse | null>(null);
  const [selectedProvider, setSelectedProvider] = useState<string>('mock');
  const [isLoadingProvider, setIsLoadingProvider] = useState(true);
  const [isSwitchingProvider, setIsSwitchingProvider] = useState(false);

  const [classification, setClassification] = useState<VisionClassifyResponse | null>(null);
  const [isClassifying, setIsClassifying] = useState(false);
  const [visionError, setVisionError] = useState<string | null>(null);
  const [actionSuccess, setActionSuccess] = useState<string | null>(null);

  const [benchMode, setBenchMode] = useState<BenchMode>('inspection');
  const [leaderboardUsers, setLeaderboardUsers] = useState<LeaderboardEntryOut[]>([]);
  const [selectedUserCode, setSelectedUserCode] = useState<string>('USR-0001');
  const [fillDelta, setFillDelta] = useState<number>(5);
  const [isLoggingDrop, setIsLoggingDrop] = useState(false);
  const [droppedRunIds, setDroppedRunIds] = useState<Set<number>>(() => new Set());

  const [runs, setRuns] = useState<VisionRunOut[]>([]);
  const [isLoadingRuns, setIsLoadingRuns] = useState(true);

  const canSwitchProvider = hasRole(['SUPER_ADMIN', 'AI_REVIEWER']);
  const canDrop = hasRole(['SUPER_ADMIN', 'FIELD_STAFF']);

  const activeBin = useMemo(
    () => bins.find((b) => b.bin_code === 'BIN-01') ?? bins[0] ?? null,
    [bins],
  );
  const binBlockReason = useMemo(() => getBinBlockReason(activeBin), [activeBin]);
  const isBinActive = activeBin?.state === 'ACTIVE' && binBlockReason === null;

  const replacePreviewUrl = useCallback((nextUrl: string | null) => {
    if (previewUrlRef.current && previewUrlRef.current.startsWith('blob:')) {
      URL.revokeObjectURL(previewUrlRef.current);
    }
    previewUrlRef.current = nextUrl;
    setPreviewUrl(nextUrl);
  }, []);

  const stopCameraTracks = useCallback(() => {
    if (streamRef.current) {
      for (const track of streamRef.current.getTracks()) {
        track.stop();
      }
      streamRef.current = null;
    }
    if (videoRef.current) {
      videoRef.current.srcObject = null;
    }
    setIsCameraActive(false);
  }, []);

  useEffect(() => {
    return () => {
      stopCameraTracks();
      if (previewUrlRef.current && previewUrlRef.current.startsWith('blob:')) {
        URL.revokeObjectURL(previewUrlRef.current);
      }
    };
  }, [stopCameraTracks]);

  const loadRuns = useCallback(async () => {
    if (!token) return;
    try {
      const data = await apiClient.getVisionRuns(token, 20);
      setRuns(data);
    } catch {
      // Preserve last fetched runs on transient error
    } finally {
      setIsLoadingRuns(false);
    }
  }, [token]);

  useEffect(() => {
    if (!token) return;
    let cancelled = false;

    const loadInitial = async () => {
      setIsLoadingProvider(true);
      setIsLoadingRuns(true);
      try {
        const [provider, history, users] = await Promise.all([
          apiClient.getVisionProvider(token),
          apiClient.getVisionRuns(token, 20),
          apiClient.getLeaderboard(token),
        ]);
        if (cancelled) return;
        setProviderStatus(provider);
        setSelectedProvider(provider.active_provider);
        setRuns(history);
        setLeaderboardUsers(users);
        if (users.length > 0 && !users.some((u) => u.user_code === 'USR-0001')) {
          setSelectedUserCode(users[0].user_code);
        }
      } catch (err) {
        if (!cancelled) {
          setVisionError(
            err instanceof ApiError ? err.message : 'Unable to load vision bench configuration',
          );
        }
      } finally {
        if (!cancelled) {
          setIsLoadingProvider(false);
          setIsLoadingRuns(false);
        }
      }
    };

    void loadInitial();
    return () => {
      cancelled = true;
    };
  }, [token]);

  useEffect(() => {
    return subscribe((event) => {
      if (event.event === 'disposal.logged' || event.event === 'bin.state_changed') {
        void loadRuns();
      }
    });
  }, [subscribe, loadRuns]);

  const handleStartCamera = async () => {
    setCameraError(null);
    setVisionError(null);
    setActionSuccess(null);

    if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
      setCameraError('Camera unavailable in this browser. Upload a JPEG, PNG, or WebP image instead');
      return;
    }

    setIsCameraStarting(true);
    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        video: { facingMode: 'environment', width: { ideal: 1280 }, height: { ideal: 720 } },
        audio: false,
      });
      streamRef.current = stream;
      if (videoRef.current) {
        videoRef.current.srcObject = stream;
        await videoRef.current.play().catch(() => undefined);
      }
      const trackSettings = stream.getVideoTracks()[0]?.getSettings();
      const width = trackSettings?.width ?? 1280;
      const height = trackSettings?.height ?? 720;
      replacePreviewUrl(null);
      setClassification(null);
      setIsCameraActive(true);
      setSourceMeta(`${width}x${height} · Webcam`);
    } catch (err) {
      stopCameraTracks();
      setCameraError(mapCameraError(err));
    } finally {
      setIsCameraStarting(false);
    }
  };

  const handleStopCamera = () => {
    stopCameraTracks();
    setSourceMeta(previewUrl ? sourceMeta : 'No active source');
  };

  const handleResumeFeed = () => {
    replacePreviewUrl(null);
    setClassification(null);
    setVisionError(null);
    setActionSuccess(null);
    const trackSettings = streamRef.current?.getVideoTracks()[0]?.getSettings();
    const width = trackSettings?.width ?? 1280;
    const height = trackSettings?.height ?? 720;
    setSourceMeta(`${width}x${height} · Webcam`);
  };

  const executeDrop = useCallback(
    async (result: VisionClassifyResponse) => {
      if (!token || !activeBin) return;
      setIsLoggingDrop(true);
      setVisionError(null);
      setActionSuccess(null);

      try {
        const res = await apiClient.simulateDrop(token, activeBin.bin_code, {
          category: result.category,
          fill_delta: fillDelta,
          object_name: result.object_name,
          confidence: result.confidence,
          user_code: selectedUserCode || null,
          bbox: result.bounding_box,
          vision_run_id: result.run_id,
        });
        setDroppedRunIds((prev) => new Set(prev).add(result.run_id));
        setRuns((prev) =>
          prev.map((row) =>
            row.id === result.run_id
              ? {
                  ...row,
                  routing_outcome: 'DROPPED',
                  bin_code: res.bin.bin_code,
                  disposal_log_id: res.disposal_log_id,
                }
              : row,
          ),
        );
        await refreshBins();
        setActionSuccess(
          `Logged ${result.object_name} to ${res.bin.bin_code} (${result.chute_angle_deg}° chute)`,
        );
      } catch (err) {
        setVisionError(
          err instanceof ApiError
            ? err.message
            : 'Unable to dispatch simulated drop to BIN-01',
        );
      } finally {
        setIsLoggingDrop(false);
      }
    },
    [token, activeBin, fillDelta, selectedUserCode, refreshBins],
  );

  const classifyBlob = useCallback(
    async (blob: Blob, filename: string) => {
      if (!token) return;
      setIsClassifying(true);
      setVisionError(null);
      setActionSuccess(null);
      try {
        const result = await apiClient.classifyImage(token, blob, filename);
        setClassification(result);
        await loadRuns();
        if (benchMode === 'drop' && canDrop && isBinActive) {
          await executeDrop(result);
        }
      } catch (err) {
        setClassification(null);
        setVisionError(
          err instanceof ApiError
            ? err.message
            : 'Vision timeout. Retry frame capture or switch provider',
        );
      } finally {
        setIsClassifying(false);
      }
    },
    [token, loadRuns, benchMode, canDrop, isBinActive, executeDrop],
  );

  const handleCaptureFrame = () => {
    const video = videoRef.current;
    const canvas = canvasRef.current;
    if (!video || !canvas || !isCameraActive) return;

    const width = video.videoWidth || 1280;
    const height = video.videoHeight || 720;
    canvas.width = width;
    canvas.height = height;
    const ctx = canvas.getContext('2d');
    if (!ctx) {
      setVisionError('Canvas capture unavailable in this browser');
      return;
    }

    ctx.drawImage(video, 0, 0, width, height);
    canvas.toBlob(
      (blob) => {
        if (!blob) {
          setVisionError('Failed to encode webcam frame for classification');
          return;
        }
        const capturedUrl = URL.createObjectURL(blob);
        replacePreviewUrl(capturedUrl);
        setSourceMeta(`${width}x${height} · Captured`);
        void classifyBlob(blob, 'webcam-frame.jpg');
      },
      'image/jpeg',
      0.92,
    );
  };

  const handleFileSelected = (file: File) => {
    setCameraError(null);
    setVisionError(null);
    setActionSuccess(null);

    const lower = file.name.toLowerCase();
    const hasValidExt =
      lower.endsWith('.jpg') ||
      lower.endsWith('.jpeg') ||
      lower.endsWith('.png') ||
      lower.endsWith('.webp');
    if (!ACCEPTED_MIME_TYPES.has(file.type) && !hasValidExt) {
      setVisionError('Unsupported image format. Upload a JPEG, PNG, or WebP file');
      return;
    }

    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === 'string') {
        replacePreviewUrl(reader.result);
      }
    };
    reader.readAsDataURL(file);
    setSourceMeta(`${file.name} · Upload`);
    void classifyBlob(file, file.name);
  };

  const handleSwitchProvider = async () => {
    if (!token || !canSwitchProvider) return;
    setIsSwitchingProvider(true);
    setVisionError(null);
    setActionSuccess(null);
    try {
      const updated = await apiClient.switchVisionProvider(token, selectedProvider);
      setProviderStatus(updated);
      setSelectedProvider(updated.active_provider);
      setActionSuccess(`Switched vision model to ${formatAdapterName(updated.active_provider)}`);
    } catch (err) {
      setVisionError(
        err instanceof ApiError ? err.message : 'Unable to switch active vision provider',
      );
    } finally {
      setIsSwitchingProvider(false);
    }
  };

  const handleLogDrop = () => {
    if (!classification || !canDrop || !isBinActive) return;
    void executeDrop(classification);
  };

  const hasDroppedCurrentRun = classification
    ? droppedRunIds.has(classification.run_id) ||
      runs.some((r) => r.id === classification.run_id && r.routing_outcome === 'DROPPED')
    : false;

  const canLogCurrentRun = Boolean(
    classification && canDrop && isBinActive && !hasDroppedCurrentRun,
  );

  return (
    <AppShell title="Live Vision Test Bench" defaultDrawerOpen={true}>
      <canvas ref={canvasRef} className="hidden" aria-hidden="true" />

      {/* Context Header Strip */}
      <div className="bg-surface-panel border border-border-hairline rounded px-4 py-3 flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-3">
          <span className="font-mono text-xs font-semibold text-text-primary">
            {activeBin ? `${activeBin.bin_code} · ${activeBin.zone}` : 'BIN-01 · Zone A'}
          </span>
          {activeBin && (
            <Badge tone={binStateTone(activeBin.state)}>{activeBin.state}</Badge>
          )}
          <span className="text-xs text-text-muted">
            {providerStatus
              ? `Adapter: ${formatAdapterName(providerStatus.active_provider)}`
              : 'Loading adapter...'}
          </span>
        </div>

        <div className="flex items-center gap-2">
          {canDrop && (
            <Link
              to="/control"
              className="text-xs font-medium text-text-secondary hover:text-text-primary underline underline-offset-4"
            >
              Open Remote Control
            </Link>
          )}
        </div>
      </div>

      {/* Actionable Bin Lockout / Offline Banner */}
      {binBlockReason && (
        <div
          role="alert"
          className={[
            'px-4 py-3 rounded border flex flex-wrap items-center justify-between gap-3',
            activeBin?.state === 'FULL_SHUTDOWN'
              ? 'bg-red-tint border-accent-red text-red-text'
              : 'bg-amber-tint border-accent-amber text-amber-text',
          ].join(' ')}
        >
          <div className="flex items-center gap-2.5 text-xs font-medium">
            <Warning size={16} weight="bold" className="shrink-0" aria-hidden="true" />
            <span>{binBlockReason}</span>
          </div>
          {canDrop && (
            <Link
              to="/control"
              className="px-2.5 py-1 rounded bg-surface-panel border border-border-hairline text-xs font-semibold text-text-primary hover:bg-surface-active transition-colors duration-100"
            >
              Manage bin
            </Link>
          )}
        </div>
      )}

      {/* Actionable Vision Error / Confirmation Banner */}
      {visionError && (
        <div
          role="alert"
          className="px-4 py-3 rounded bg-red-tint border border-accent-red text-red-text flex items-center gap-2.5 text-xs font-medium"
        >
          <Warning size={16} weight="bold" className="shrink-0" aria-hidden="true" />
          <span>{visionError}</span>
        </div>
      )}

      {actionSuccess && (
        <div className="px-4 py-2.5 rounded bg-emerald-tint border border-accent-emerald text-emerald-text text-xs font-medium">
          {actionSuccess}
        </div>
      )}

      {/* Main 66% / 34% Two-Column Workspace (matches Stitch layout) */}
      <div className="grid grid-cols-1 xl:grid-cols-[66fr_34fr] gap-5 items-start">
        <VisionViewport
          videoRef={videoRef}
          isCameraActive={isCameraActive}
          isCameraStarting={isCameraStarting}
          cameraError={cameraError}
          previewUrl={previewUrl}
          sourceMeta={sourceMeta}
          classification={classification}
          isClassifying={isClassifying}
          benchMode={benchMode}
          canDrop={canDrop}
          canLogCurrentRun={canLogCurrentRun}
          isLoggingDrop={isLoggingDrop}
          onStartCamera={() => void handleStartCamera()}
          onStopCamera={handleStopCamera}
          onCaptureFrame={handleCaptureFrame}
          onResumeFeed={handleResumeFeed}
          onFileSelected={handleFileSelected}
          onModeChange={setBenchMode}
          onLogDrop={handleLogDrop}
        />

        {/* Right Docked Detection Inspector (3 stacked 1px bordered cards) */}
        <aside aria-label="Detection inspector" className="flex flex-col gap-4">
          {/* Card 1: Vision Provider */}
          <section
            aria-label="Vision Provider"
            className="bg-surface-panel border border-border-hairline rounded flex flex-col"
          >
            <header className="px-4 py-3 border-b border-border-hairline flex items-center justify-between gap-2">
              <h2 className="text-sm font-semibold text-text-primary">Vision Provider</h2>
              {providerStatus && (
                <Badge tone={providerStatus.is_configured ? 'emerald' : 'amber'}>
                  {providerStatus.is_configured ? 'READY' : 'UNCONFIGURED'}
                </Badge>
              )}
            </header>

            {isLoadingProvider ? (
              <div className="p-4 flex flex-col gap-2">
                <SkeletonBlock className="h-9 w-full" />
                <SkeletonBlock className="h-4 w-36" />
              </div>
            ) : (
              <>
                <div className="p-4 flex flex-col gap-2.5">
                  <div className="flex items-center gap-2.5">
                    <select
                      aria-label="Vision provider model"
                      value={selectedProvider}
                      disabled={!canSwitchProvider || isSwitchingProvider}
                      onChange={(e) => setSelectedProvider(e.target.value)}
                      className="flex-1 min-w-0 bg-surface-chrome border border-border-hairline rounded px-3 py-2 text-xs font-medium text-text-primary focus:outline-none focus:border-accent-emerald disabled:opacity-60"
                    >
                      {(providerStatus?.available_providers ?? []).map((p) => (
                        <option key={p.name} value={p.name}>
                          {formatAdapterName(p.name)}
                          {p.is_configured ? '' : ' (Unconfigured)'}
                        </option>
                      ))}
                    </select>
                    <Button
                      variant="secondary"
                      size="md"
                      disabled={
                        !canSwitchProvider ||
                        selectedProvider === providerStatus?.active_provider
                      }
                      isLoading={isSwitchingProvider}
                      loadingText="Switching..."
                      onClick={() => void handleSwitchProvider()}
                    >
                      Switch model
                    </Button>
                  </div>
                  {!canSwitchProvider && (
                    <p className="text-[11px] text-text-muted">
                      Model switching requires SUPER_ADMIN or AI_REVIEWER role.
                    </p>
                  )}
                </div>

                <div className="px-4 py-3 border-t border-border-hairline flex items-center justify-between gap-3">
                  <span className="text-xs text-text-muted">Inference Latency</span>
                  <span className="font-mono text-xs font-semibold text-text-primary tabular-nums">
                    {classification ? `${classification.latency_ms} ms` : '—'}
                  </span>
                </div>
              </>
            )}
          </section>

          {/* Card 2: Classification Result */}
          <section
            aria-label="Classification Result"
            className="bg-surface-panel border border-border-hairline rounded flex flex-col"
          >
            <header className="px-4 py-3 border-b border-border-hairline flex items-center justify-between gap-3">
              <h2 className="text-sm font-semibold text-text-primary">
                Classification Result
              </h2>
              {classification ? (
                <span className="font-mono text-xs font-semibold text-text-primary tabular-nums">
                  ₹{classification.estimated_value_inr.toFixed(2)}
                </span>
              ) : (
                <span className="px-2 py-0.5 rounded bg-surface-app border border-border-hairline font-mono text-xs text-text-muted">
                  0
                </span>
              )}
            </header>

            {isClassifying ? (
              <div className="p-4 flex flex-col gap-3">
                <SkeletonBlock className="h-5 w-44" />
                <SkeletonBlock className="h-2.5 w-full" />
                <SkeletonBlock className="h-4 w-52" />
              </div>
            ) : classification ? (
              <div className="p-4 flex flex-col gap-3">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-sm font-semibold text-text-primary">
                    {classification.object_name}
                  </span>
                  <Badge tone={wasteCategoryTone(classification.category)}>
                    {classification.category}
                  </Badge>
                </div>

                <div className="flex flex-col gap-1.5">
                  <div className="flex items-center justify-between text-xs">
                    <span className="text-text-muted">Confidence</span>
                    <span className="font-mono font-semibold text-text-primary tabular-nums">
                      {(classification.confidence * 100).toFixed(1)}%
                    </span>
                  </div>
                  <div className="h-2 w-full rounded-sm bg-bar-track overflow-hidden">
                    <div
                      style={{ width: `${Math.round(classification.confidence * 100)}%` }}
                      className={`h-full transition-all duration-150 ${CATEGORY_BAR_COLOR[classification.category]}`}
                    />
                  </div>
                </div>

                <div className="pt-2 border-t border-border-hairline grid grid-cols-2 gap-3 text-xs">
                  <div className="flex flex-col gap-0.5">
                    <span className="text-text-muted">Target Carousel</span>
                    <span className="font-mono font-semibold text-text-primary tabular-nums">
                      {classification.chute_angle_deg}°
                    </span>
                  </div>
                  <div className="flex flex-col gap-0.5">
                    <span className="text-text-muted">Bounding Box</span>
                    <span className="font-mono text-[11px] text-text-secondary tabular-nums">
                      [{classification.bounding_box.join(', ')}]
                    </span>
                  </div>
                </div>

                {classification.raw_notes && (
                  <p className="pt-2 border-t border-border-hairline text-xs text-text-secondary leading-relaxed">
                    {classification.raw_notes}
                  </p>
                )}
              </div>
            ) : (
              <div className="p-4 text-xs text-text-muted">
                Capture a webcam frame or upload an image to inspect waste category, confidence, and chute routing.
              </div>
            )}
          </section>

          {/* Card 3: Simulated Drop Target */}
          <section
            aria-label="Simulated Drop Target"
            className="bg-surface-panel border border-border-hairline rounded flex flex-col"
          >
            <header className="px-4 py-3 border-b border-border-hairline flex items-center justify-between gap-2">
              <h2 className="text-sm font-semibold text-text-primary">
                Simulated Drop Target
              </h2>
              {activeBin && (
                <Badge tone={binStateTone(activeBin.state)}>{activeBin.state}</Badge>
              )}
            </header>

            <div className="p-4 flex flex-col gap-3">
              <div className="flex flex-col gap-1.5">
                <label
                  htmlFor="drop-target-user"
                  className="text-[11px] font-semibold uppercase tracking-wider text-text-muted"
                >
                  Customer Account
                </label>
                <select
                  id="drop-target-user"
                  aria-label="Simulated drop target user"
                  value={selectedUserCode}
                  disabled={!canDrop}
                  onChange={(e) => setSelectedUserCode(e.target.value)}
                  className="w-full bg-surface-chrome border border-border-hairline rounded px-3 py-2 font-mono text-xs text-text-primary focus:outline-none focus:border-accent-emerald disabled:opacity-60"
                >
                  {leaderboardUsers.map((user) => (
                    <option key={user.user_code} value={user.user_code}>
                      {user.user_code} · {user.full_name} · {user.tier_name}
                    </option>
                  ))}
                  <option value="">Anonymous · No Wallet Credit</option>
                </select>
              </div>

              <div className="flex items-center justify-between gap-3">
                <label htmlFor="drop-fill-delta" className="text-xs text-text-muted">
                  Simulated Fill Increment
                </label>
                <select
                  id="drop-fill-delta"
                  value={fillDelta}
                  disabled={!canDrop}
                  onChange={(e) => setFillDelta(Number(e.target.value))}
                  className="bg-surface-chrome border border-border-hairline rounded px-2.5 py-1 font-mono text-xs text-text-primary focus:outline-none focus:border-accent-emerald disabled:opacity-60"
                >
                  <option value={5}>+5%</option>
                  <option value={10}>+10%</option>
                  <option value={15}>+15%</option>
                  <option value={25}>+25%</option>
                </select>
              </div>

              <div className="flex items-start gap-2 text-xs text-text-muted pt-1 border-t border-border-hairline">
                <Info size={15} weight="regular" className="shrink-0 mt-0.5" aria-hidden="true" />
                <span>
                  {!canDrop
                    ? 'Log drop requires SUPER_ADMIN or FIELD_STAFF role.'
                    : benchMode === 'drop'
                      ? 'Drop mode automatically logs active BIN-01 disposals after classification.'
                      : 'Inspection mode does not write to database. Click Log drop to commit to BIN-01.'}
                </span>
              </div>
            </div>
          </section>
        </aside>
      </div>

      {/* Recent Classification History Table */}
      {isLoadingRuns ? (
        <SkeletonPanel rows={5} />
      ) : (
        <section
          aria-label="Recent Classification History"
          className="bg-surface-panel border border-border-hairline rounded overflow-hidden"
        >
          <header className="px-4 py-3 border-b border-border-hairline flex items-center justify-between gap-3">
            <div className="flex items-center gap-2.5">
              <h2 className="text-sm font-semibold text-text-primary">
                Recent Classification History
              </h2>
              <span className="px-2 py-0.5 rounded bg-surface-app border border-border-hairline font-mono text-xs text-text-secondary tabular-nums">
                {runs.length}
              </span>
            </div>
            <Button
              variant="ghost"
              size="sm"
              onClick={() => void loadRuns()}
            >
              <span className="inline-flex items-center gap-1.5">
                <ArrowsClockwise size={14} weight="bold" aria-hidden="true" />
                <span>Refresh runs</span>
              </span>
            </Button>
          </header>

          {runs.length === 0 ? (
            <div className="px-4 py-8 text-center text-xs text-text-muted">
              No vision classification runs recorded yet. Capture a frame or upload an image above.
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse">
                <thead>
                  <tr className="border-b border-border-hairline bg-surface-chrome text-[11px] font-semibold uppercase tracking-wider text-text-muted">
                    <th className="px-4 py-2.5">Timestamp</th>
                    <th className="px-4 py-2.5">Detected Item</th>
                    <th className="px-4 py-2.5">Category &amp; Angle</th>
                    <th className="px-4 py-2.5">Confidence</th>
                    <th className="px-4 py-2.5">Adapter / Latency</th>
                    <th className="px-4 py-2.5">Bin Routing</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-border-hairline text-xs">
                  {runs.map((run) => {
                    const angle = run.chute_angle_deg ?? CATEGORY_ANGLES[run.category];
                    const isDropped = run.routing_outcome === 'DROPPED';
                    return (
                      <tr
                        key={run.id}
                        className="hover:bg-surface-active transition-colors duration-100"
                      >
                        <td className="px-4 py-2.5 font-mono text-text-secondary tabular-nums whitespace-nowrap">
                          {formatTime24(run.created_at)}
                        </td>
                        <td className="px-4 py-2.5 font-medium text-text-primary whitespace-nowrap">
                          {run.object_name}
                        </td>
                        <td className="px-4 py-2.5 whitespace-nowrap">
                          <div className="inline-flex items-center gap-2">
                            <Badge tone={wasteCategoryTone(run.category)}>
                              {run.category}
                            </Badge>
                            <span className="font-mono text-[11px] text-text-muted tabular-nums">
                              {angle}°
                            </span>
                          </div>
                        </td>
                        <td className="px-4 py-2.5 font-mono text-text-primary tabular-nums whitespace-nowrap">
                          {(run.confidence * 100).toFixed(1)}%
                        </td>
                        <td className="px-4 py-2.5 font-mono text-text-secondary tabular-nums whitespace-nowrap">
                          {formatAdapterName(run.provider)} · {run.latency_ms} ms
                        </td>
                        <td className="px-4 py-2.5 whitespace-nowrap">
                          {isDropped ? (
                            <Badge tone="emerald">
                              {`DROPPED · ${run.bin_code ?? 'BIN-01'}`}
                            </Badge>
                          ) : (
                            <Badge tone="slate">{run.routing_outcome}</Badge>
                          )}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
        </section>
      )}
    </AppShell>
  );
}
