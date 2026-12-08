import { useEffect, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { Bell, List, Moon, Sun } from '@phosphor-icons/react';
import { useAuth } from '../../context/AuthContext';
import { useTelemetry } from '../../context/TelemetryContext';
import { useTheme } from '../../context/ThemeContext';

interface TopBarProps {
  title: string;
  isDrawerOpen: boolean;
  onToggleDrawer: () => void;
}

export function TopBar({ title, isDrawerOpen, onToggleDrawer }: TopBarProps) {
  const { employee } = useAuth();
  const { wsStatus, criticalAlerts } = useTelemetry();
  const { theme, toggleTheme } = useTheme();
  const [alertsOpen, setAlertsOpen] = useState(false);
  const alertsRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const handleOutsideClick = (event: MouseEvent) => {
      if (alertsRef.current && !alertsRef.current.contains(event.target as Node)) {
        setAlertsOpen(false);
      }
    };
    const handleEscape = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        setAlertsOpen(false);
      }
    };
    document.addEventListener('click', handleOutsideClick);
    document.addEventListener('keydown', handleEscape);
    return () => {
      document.removeEventListener('click', handleOutsideClick);
      document.removeEventListener('keydown', handleEscape);
    };
  }, []);

  const hasCriticalShutdown = criticalAlerts.some((item) => item.severity === 'critical');

  const statusDotClass =
    wsStatus === 'Live'
      ? 'bg-accent-emerald'
      : wsStatus === 'Reconnecting'
        ? 'bg-accent-amber'
        : 'bg-text-muted';

  return (
    <header className="h-[52px] shrink-0 bg-surface-panel border-b border-border-hairline px-4 flex items-center justify-between gap-4 z-30">
      <div className="flex items-center gap-3 min-w-0">
        <button
          type="button"
          onClick={onToggleDrawer}
          aria-label="Toggle navigation drawer"
          aria-expanded={isDrawerOpen}
          className="inline-flex items-center justify-center w-8 h-8 rounded bg-surface-app border border-border-hairline text-text-secondary hover:text-text-primary hover:bg-surface-active transition-colors duration-100 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent-emerald shrink-0"
        >
          <List size={16} weight="bold" aria-hidden="true" />
        </button>
        <h1 className="text-base font-semibold text-text-primary tracking-tight truncate">
          {title}
        </h1>
      </div>

      <div className="flex items-center gap-3 shrink-0">
        <div
          className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded bg-surface-app border border-border-hairline text-xs font-medium text-text-primary"
          title={`WebSocket telemetry: ${wsStatus}`}
        >
          <span
            className={`inline-block w-1.5 h-1.5 rounded-full ${statusDotClass}`}
            aria-hidden="true"
          />
          <span>{wsStatus}</span>
        </div>

        <button
          type="button"
          onClick={toggleTheme}
          aria-label={theme === 'light' ? 'Switch to dark mode' : 'Switch to light mode'}
          className="inline-flex items-center justify-center w-8 h-8 rounded bg-surface-panel border border-border-hairline text-text-muted hover:text-text-primary hover:bg-surface-active transition-colors duration-100 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent-emerald"
        >
          {theme === 'light' ? (
            <Moon size={16} weight="regular" aria-hidden="true" />
          ) : (
            <Sun size={16} weight="regular" aria-hidden="true" />
          )}
        </button>

        <div className="relative" ref={alertsRef}>
          <button
            type="button"
            onClick={(e) => {
              e.stopPropagation();
              setAlertsOpen((prev) => !prev);
            }}
            aria-label={`Notifications: ${criticalAlerts.length} active alerts`}
            aria-expanded={alertsOpen}
            className="relative inline-flex items-center justify-center w-8 h-8 rounded bg-surface-app border border-border-hairline text-text-secondary hover:text-text-primary hover:bg-surface-active transition-colors duration-100 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent-emerald"
          >
            <Bell size={16} weight="regular" aria-hidden="true" />
            {criticalAlerts.length > 0 && (
              <span
                aria-hidden="true"
                className={[
                  'absolute -top-1 -right-1 inline-flex items-center justify-center min-w-4 h-4 px-1 rounded-full text-[10px] font-mono font-semibold leading-none',
                  hasCriticalShutdown
                    ? 'bg-accent-red text-text-primary'
                    : 'bg-accent-amber text-on-emerald',
                ].join(' ')}
              >
                {criticalAlerts.length}
              </span>
            )}
          </button>

          {alertsOpen && (
            <div className="absolute right-0 mt-2 w-80 rounded bg-surface-panel border border-border-hairline z-50 overflow-hidden">
              <div className="px-3 py-2 border-b border-border-hairline bg-surface-chrome flex items-center justify-between">
                <span className="text-xs font-semibold text-text-primary">Critical Alerts</span>
                <span className="font-mono text-[11px] text-text-muted">
                  {criticalAlerts.length}
                </span>
              </div>
              {criticalAlerts.length === 0 ? (
                <div className="px-3 py-4 text-xs text-text-muted">
                  No 100% shutdowns or 80%+ fill warnings.
                </div>
              ) : (
                <div className="divide-y divide-border-hairline max-h-72 overflow-y-auto">
                  {criticalAlerts.map((alert) => (
                    <Link
                      key={alert.id}
                      to={alert.targetPath}
                      onClick={() => setAlertsOpen(false)}
                      className="px-3 py-2.5 flex items-center justify-between gap-2.5 text-xs hover:bg-surface-active transition-colors duration-100"
                    >
                      <span className="flex items-center gap-2.5 min-w-0">
                        <span
                          className={[
                            'inline-block w-1.5 h-1.5 rounded-full shrink-0',
                            alert.severity === 'critical' ? 'bg-accent-red' : 'bg-accent-amber',
                          ].join(' ')}
                          aria-hidden="true"
                        />
                        <span className="text-text-primary font-medium truncate">
                          {alert.message}
                        </span>
                      </span>
                      <span className="font-mono text-[11px] text-text-muted uppercase shrink-0">
                        {alert.targetPath === '/control' ? 'Control' : 'Fleet'}
                      </span>
                    </Link>
                  ))}
                </div>
              )}
            </div>
          )}
        </div>

        {employee && (
          <Link
            to="/profile"
            className="inline-flex items-center gap-2 px-2.5 py-1 rounded bg-surface-app border border-border-hairline hover:bg-surface-active text-xs transition-colors duration-100 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent-emerald"
          >
            <span className="font-medium text-text-primary whitespace-nowrap">
              {employee.full_name}
            </span>
            <span className="text-text-muted hidden sm:inline" aria-hidden="true">
              ·
            </span>
            <span className="font-mono text-[11px] font-medium text-text-secondary tracking-wide hidden sm:inline">
              {employee.role}
            </span>
          </Link>
        )}
      </div>
    </header>
  );
}
