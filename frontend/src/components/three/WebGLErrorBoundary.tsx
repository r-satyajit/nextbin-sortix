import { Component, type ErrorInfo, type ReactNode } from 'react';
import type { BinOut } from '../../types/api';
import { Badge, binStateTone } from '../ui/Badge';

interface WebGLErrorBoundaryProps {
  bin: BinOut;
  children: ReactNode;
}

interface WebGLErrorBoundaryState {
  hasError: boolean;
}

export class WebGLErrorBoundary extends Component<
  WebGLErrorBoundaryProps,
  WebGLErrorBoundaryState
> {
  state: WebGLErrorBoundaryState = { hasError: false };

  static getDerivedStateFromError(): WebGLErrorBoundaryState {
    return { hasError: true };
  }

  componentDidCatch(_error: Error, _info: ErrorInfo): void {
    // Fallback UI handles unavailable WebGL contexts gracefully
  }

  render() {
    if (this.state.hasError) {
      const { bin } = this.props;
      const rows = [
        { label: 'Biodegradable', pct: bin.fill_biodegradable, colorClass: 'bg-accent-emerald' },
        { label: 'Non-Biodegradable', pct: bin.fill_non_biodegradable, colorClass: 'bg-accent-blue' },
        { label: 'Metal', pct: bin.fill_metal, colorClass: 'bg-accent-amber' },
        { label: 'Non-Segregatable', pct: bin.fill_non_segregatable, colorClass: 'bg-accent-red' },
      ];

      return (
        <div className="w-full h-full min-h-[360px] bg-surface-app p-5 flex flex-col justify-center gap-4">
          <div className="flex items-center justify-between border-b border-border-hairline pb-3">
            <div>
              <p className="text-sm font-semibold text-text-primary">
                3D WebGL Renderer Unavailable
              </p>
              <p className="text-xs text-text-muted">
                Showing live 2D compartment telemetry fallback for{' '}
                <span className="font-mono">{bin.bin_code}</span>.
              </p>
            </div>
            <Badge tone={binStateTone(bin.state)}>{bin.state}</Badge>
          </div>
          <div className="flex flex-col gap-3">
            {rows.map((row) => (
              <div key={row.label} className="flex flex-col gap-1">
                <div className="flex items-center justify-between text-xs">
                  <span className="text-text-primary font-medium">{row.label}</span>
                  <span className="font-mono text-text-secondary">{Math.round(row.pct)}%</span>
                </div>
                <div className="w-full h-2 rounded-sm bg-bar-track overflow-hidden">
                  <div
                    className={`h-full rounded-sm ${row.colorClass}`}
                    style={{ width: `${Math.min(100, Math.max(0, row.pct))}%` }}
                  />
                </div>
              </div>
            ))}
          </div>
        </div>
      );
    }

    return this.props.children;
  }
}
