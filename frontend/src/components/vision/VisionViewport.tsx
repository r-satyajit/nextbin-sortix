import { useRef, useState, type ChangeEvent, type DragEvent, type RefObject } from 'react';
import {
  Camera,
  UploadSimple,
  VideoCamera,
  VideoCameraSlash,
  Warning,
} from '@phosphor-icons/react';
import { Button } from '../ui/Button';
import type { VisionClassifyResponse, WasteCategory } from '../../types/api';

const CATEGORY_HEX: Record<WasteCategory, string> = {
  BIODEGRADABLE: '#10B981',
  NON_BIODEGRADABLE: '#3B82F6',
  METAL: '#F59E0B',
  NON_SEGREGATABLE: '#EF4444',
};

export type BenchMode = 'inspection' | 'drop';

export interface VisionViewportProps {
  videoRef: RefObject<HTMLVideoElement>;
  isCameraActive: boolean;
  isCameraStarting: boolean;
  cameraError: string | null;
  previewUrl: string | null;
  sourceMeta: string;
  classification: VisionClassifyResponse | null;
  isClassifying: boolean;
  benchMode: BenchMode;
  canDrop: boolean;
  canLogCurrentRun: boolean;
  isLoggingDrop: boolean;
  onStartCamera: () => void;
  onStopCamera: () => void;
  onCaptureFrame: () => void;
  onResumeFeed: () => void;
  onFileSelected: (file: File) => void;
  onModeChange: (mode: BenchMode) => void;
  onLogDrop: () => void;
}

export function VisionViewport({
  videoRef,
  isCameraActive,
  isCameraStarting,
  cameraError,
  previewUrl,
  sourceMeta,
  classification,
  isClassifying,
  benchMode,
  canDrop,
  canLogCurrentRun,
  isLoggingDrop,
  onStartCamera,
  onStopCamera,
  onCaptureFrame,
  onResumeFeed,
  onFileSelected,
  onModeChange,
  onLogDrop,
}: VisionViewportProps) {
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const [isDragActive, setIsDragActive] = useState(false);

  const handleFileChange = (event: ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    if (file) {
      onFileSelected(file);
    }
    event.target.value = '';
  };

  const handleDragOver = (event: DragEvent<HTMLDivElement>) => {
    event.preventDefault();
    if (!isDragActive) {
      setIsDragActive(true);
    }
  };

  const handleDragLeave = (event: DragEvent<HTMLDivElement>) => {
    event.preventDefault();
    setIsDragActive(false);
  };

  const handleDrop = (event: DragEvent<HTMLDivElement>) => {
    event.preventDefault();
    setIsDragActive(false);
    const file = event.dataTransfer.files?.[0];
    if (file) {
      onFileSelected(file);
    }
  };

  const showLiveVideo = isCameraActive && !previewUrl;
  const statusLabel = isCameraActive
    ? previewUrl
      ? 'PAUSED'
      : 'LIVE'
    : previewUrl
      ? 'UPLOADED'
      : 'IDLE';
  const statusDotClass =
    statusLabel === 'LIVE'
      ? 'bg-accent-emerald'
      : statusLabel === 'PAUSED' || statusLabel === 'UPLOADED'
        ? 'bg-accent-amber'
        : 'bg-bar-neutral';

  const bbox = classification?.bounding_box;
  const bboxColor = classification ? CATEGORY_HEX[classification.category] : '#10B981';

  return (
    <section
      aria-label="BIN-01 Vision Viewport"
      className="bg-surface-panel border border-border-hairline rounded flex flex-col overflow-hidden"
    >
      <header className="h-11 px-4 border-b border-border-hairline flex items-center justify-between gap-4">
        <div className="flex items-center gap-3 min-w-0">
          <h2 className="text-sm font-semibold text-text-primary whitespace-nowrap">
            BIN-01 Feed
          </h2>
          <div className="inline-flex items-center gap-1.5 px-2 py-0.5 rounded bg-surface-app border border-border-hairline">
            <span
              className={`inline-block w-1.5 h-1.5 rounded-full ${statusDotClass}`}
              aria-hidden="true"
            />
            <span className="font-mono text-[11px] font-medium text-text-secondary tracking-wide">
              {statusLabel}
            </span>
          </div>
        </div>
        <span className="font-mono text-xs text-text-muted tabular-nums truncate">
          {sourceMeta}
        </span>
      </header>

      <div className="bg-surface-app p-4 flex items-center justify-center">
        <div
          onDragOver={handleDragOver}
          onDragLeave={handleDragLeave}
          onDrop={handleDrop}
          className={[
            'relative w-full aspect-video bg-surface-chrome overflow-hidden rounded-sm border transition-colors duration-100',
            isDragActive ? 'border-accent-emerald' : 'border-border-hairline',
          ].join(' ')}
        >
          <video
            ref={videoRef}
            autoPlay
            playsInline
            muted
            className={
              showLiveVideo
                ? 'w-full h-full object-contain bg-surface-app'
                : 'hidden'
            }
          />

          {previewUrl && (
            <img
              src={previewUrl}
              alt="Captured or uploaded waste frame"
              className="w-full h-full object-contain bg-surface-app select-none"
            />
          )}

          {!showLiveVideo && !previewUrl && (
            <div className="absolute inset-0 flex flex-col items-center justify-center p-6 text-center gap-3">
              {cameraError ? (
                <div className="max-w-md px-4 py-3 rounded bg-red-tint border border-accent-red text-red-text flex items-start gap-2.5 text-left">
                  <Warning size={16} weight="bold" className="shrink-0 mt-0.5" aria-hidden="true" />
                  <div className="flex flex-col gap-1">
                    <span className="text-xs font-semibold">{cameraError}</span>
                    <span className="text-xs text-text-secondary">
                      Drag and drop a JPEG, PNG, or WebP image here or select Upload image below.
                    </span>
                  </div>
                </div>
              ) : (
                <>
                  <div className="w-10 h-10 rounded bg-surface-panel border border-border-hairline flex items-center justify-center text-text-muted">
                    {isCameraStarting ? (
                      <VideoCamera size={20} weight="regular" aria-hidden="true" />
                    ) : (
                      <VideoCameraSlash size={20} weight="regular" aria-hidden="true" />
                    )}
                  </div>
                  <div className="flex flex-col gap-1 max-w-sm">
                    <p className="text-sm font-medium text-text-primary">
                      {isCameraStarting
                        ? 'Initializing webcam stream...'
                        : 'Camera idle or disconnected'}
                    </p>
                    <p className="text-xs text-text-muted">
                      Click Start camera for live capture, or drag and drop a JPEG, PNG, or WebP frame.
                    </p>
                  </div>
                </>
              )}
            </div>
          )}

          {/* Subtle industrial corner frame brackets and center reticle */}
          <div className="pointer-events-none absolute inset-3" aria-hidden="true">
            <span className="absolute top-0 left-0 w-3 h-3 border-t border-l border-border-hairline" />
            <span className="absolute top-0 right-0 w-3 h-3 border-t border-r border-border-hairline" />
            <span className="absolute bottom-0 left-0 w-3 h-3 border-b border-l border-border-hairline" />
            <span className="absolute bottom-0 right-0 w-3 h-3 border-b border-r border-border-hairline" />
            <span className="absolute top-1/2 left-1/2 -translate-x-1/2 -translate-y-1/2 w-5 h-px bg-border-hairline opacity-60" />
            <span className="absolute top-1/2 left-1/2 -translate-x-1/2 -translate-y-1/2 h-5 w-px bg-border-hairline opacity-60" />
          </div>

          {/* Normalized 0..1000 bounding box overlay (zero glow, zero blur, zero shadow) */}
          {previewUrl && classification && bbox && (
            <div
              style={{
                top: `${(bbox[0] / 10).toFixed(2)}%`,
                left: `${(bbox[1] / 10).toFixed(2)}%`,
                height: `${Math.max(4, (bbox[2] - bbox[0]) / 10).toFixed(2)}%`,
                width: `${Math.max(4, (bbox[3] - bbox[1]) / 10).toFixed(2)}%`,
                borderColor: bboxColor,
              }}
              className="absolute border-2 pointer-events-none"
            >
              <div
                style={{ borderColor: bboxColor }}
                className="absolute left-[-2px] bottom-full mb-1 px-2 py-0.5 rounded-sm bg-surface-app border font-mono text-[11px] font-medium text-text-primary whitespace-nowrap tabular-nums"
              >
                {classification.object_name} · {classification.category} ·{' '}
                {Math.round(classification.confidence * 100)}% · ₹
                {classification.estimated_value_inr.toFixed(2)}
              </div>
            </div>
          )}
        </div>
      </div>

      <input
        ref={fileInputRef}
        type="file"
        accept="image/jpeg,image/png,image/webp"
        onChange={handleFileChange}
        className="hidden"
        aria-label="Upload waste image file"
      />

      <div className="min-h-[56px] px-4 py-2.5 border-t border-border-hairline bg-surface-panel flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-2">
          {!isCameraActive ? (
            <Button
              variant="secondary"
              size="sm"
              isLoading={isCameraStarting}
              loadingText="Starting..."
              onClick={onStartCamera}
            >
              <span className="inline-flex items-center gap-1.5">
                <VideoCamera size={14} weight="bold" aria-hidden="true" />
                <span>Start camera</span>
              </span>
            </Button>
          ) : (
            <Button variant="secondary" size="sm" onClick={onStopCamera}>
              <span className="inline-flex items-center gap-1.5">
                <VideoCameraSlash size={14} weight="bold" aria-hidden="true" />
                <span>Stop camera</span>
              </span>
            </Button>
          )}

          {isCameraActive && previewUrl ? (
            <Button variant="secondary" size="sm" onClick={onResumeFeed}>
              Resume feed
            </Button>
          ) : (
            <Button
              variant="secondary"
              size="sm"
              disabled={!isCameraActive}
              isLoading={isClassifying && isCameraActive && !previewUrl}
              loadingText="Scanning..."
              onClick={onCaptureFrame}
            >
              <span className="inline-flex items-center gap-1.5">
                <Camera size={14} weight="bold" aria-hidden="true" />
                <span>Capture frame</span>
              </span>
            </Button>
          )}

          <Button
            variant="secondary"
            size="sm"
            isLoading={isClassifying && (!isCameraActive || Boolean(previewUrl))}
            loadingText="Scanning..."
            onClick={() => fileInputRef.current?.click()}
          >
            <span className="inline-flex items-center gap-1.5">
              <UploadSimple size={14} weight="bold" aria-hidden="true" />
              <span>Upload image</span>
            </span>
          </Button>
        </div>

        <div
          role="group"
          aria-label="Vision bench mode"
          className="inline-flex rounded bg-surface-app border border-border-hairline p-0.5"
        >
          <button
            type="button"
            onClick={() => onModeChange('inspection')}
            className={[
              'px-3 py-1 rounded-sm text-xs font-medium transition-colors duration-100 whitespace-nowrap',
              benchMode === 'inspection'
                ? 'bg-surface-active text-text-primary'
                : 'bg-transparent text-text-muted hover:text-text-primary',
            ].join(' ')}
          >
            Inspection
          </button>
          <button
            type="button"
            disabled={!canDrop}
            onClick={() => onModeChange('drop')}
            className={[
              'px-3 py-1 rounded-sm text-xs font-medium transition-colors duration-100 whitespace-nowrap',
              'disabled:opacity-50 disabled:cursor-not-allowed',
              benchMode === 'drop'
                ? 'bg-surface-active text-text-primary'
                : 'bg-transparent text-text-muted hover:text-text-primary',
            ].join(' ')}
          >
            Drop mode
          </button>
        </div>

        <Button
          variant="primary"
          size="sm"
          disabled={!canLogCurrentRun}
          isLoading={isLoggingDrop}
          loadingText="Logging..."
          onClick={onLogDrop}
        >
          Log drop
        </Button>
      </div>
    </section>
  );
}
