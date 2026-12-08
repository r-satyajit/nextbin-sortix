export function SkeletonBlock({ className = '' }: { className?: string }) {
  return (
    <div
      aria-hidden="true"
      className={`animate-pulse bg-surface-active rounded ${className}`}
    />
  );
}

export function SkeletonKpiStrip({ columns = 4 }: { columns?: number }) {
  return (
    <div
      aria-label="Loading metrics"
      className="bg-surface-panel border border-border-hairline rounded grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 divide-y md:divide-y-0 md:divide-x divide-border-hairline"
    >
      {Array.from({ length: columns }).map((_, idx) => (
        <div key={idx} className="px-5 py-4 flex flex-col gap-2">
          <SkeletonBlock className="h-3 w-24" />
          <SkeletonBlock className="h-7 w-20" />
          <SkeletonBlock className="h-3.5 w-32" />
        </div>
      ))}
    </div>
  );
}

export function SkeletonPanel({ rows = 4 }: { rows?: number }) {
  return (
    <div
      aria-label="Loading panel"
      className="bg-surface-panel border border-border-hairline rounded overflow-hidden"
    >
      <div className="px-4 py-3 border-b border-border-hairline flex items-center justify-between">
        <SkeletonBlock className="h-4 w-36" />
        <SkeletonBlock className="h-3.5 w-20" />
      </div>
      <div className="divide-y divide-border-hairline">
        {Array.from({ length: rows }).map((_, idx) => (
          <div key={idx} className="px-4 py-3 flex items-center justify-between gap-4">
            <SkeletonBlock className="h-4 w-3/4" />
            <SkeletonBlock className="h-6 w-20" />
          </div>
        ))}
      </div>
    </div>
  );
}
