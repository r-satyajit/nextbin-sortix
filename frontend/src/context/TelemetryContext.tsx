import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from 'react';
import { apiClient, WS_BASE_URL } from '../api/client';
import type { BinOut, WasteCategory, WsTelemetryMessage } from '../types/api';
import { useAuth } from './AuthContext';

export type WsConnectionStatus = 'Live' | 'Reconnecting' | 'Offline';

export interface CriticalAlertItem {
  id: string;
  binCode: string;
  severity: 'critical' | 'warning';
  category: WasteCategory | null;
  fillPercent: number | null;
  message: string;
  targetPath: '/control' | '/fleet';
}

type TelemetryListener = (event: WsTelemetryMessage) => void;

interface TelemetryContextValue {
  wsStatus: WsConnectionStatus;
  bins: BinOut[];
  isLoadingBins: boolean;
  criticalAlerts: CriticalAlertItem[];
  lastEvent: WsTelemetryMessage | null;
  refreshBins: () => Promise<void>;
  subscribe: (listener: TelemetryListener) => () => void;
}

const TelemetryContext = createContext<TelemetryContextValue | undefined>(undefined);

const BACKOFF_STEPS_MS = [1000, 2000, 4000, 8000, 15000] as const;

const COMPARTMENT_LABELS: readonly { key: keyof BinOut; category: WasteCategory; label: string }[] = [
  { key: 'fill_biodegradable', category: 'BIODEGRADABLE', label: 'Biodegradable' },
  { key: 'fill_non_biodegradable', category: 'NON_BIODEGRADABLE', label: 'Non-Biodegradable' },
  { key: 'fill_metal', category: 'METAL', label: 'Metal' },
  { key: 'fill_non_segregatable', category: 'NON_SEGREGATABLE', label: 'Non-Segregatable' },
];

export function deriveCriticalAlerts(
  bins: BinOut[],
  canControl: boolean,
): CriticalAlertItem[] {
  const alerts: CriticalAlertItem[] = [];

  for (const bin of bins) {
    let hasFullCompartment = false;

    for (const comp of COMPARTMENT_LABELS) {
      const value = Number(bin[comp.key]);
      if (value >= 100) {
        hasFullCompartment = true;
        alerts.push({
          id: `${bin.bin_code}-${comp.category}-100`,
          binCode: bin.bin_code,
          severity: 'critical',
          category: comp.category,
          fillPercent: value,
          message: `${bin.bin_code} locked: ${comp.label} at ${Math.round(value)}%`,
          targetPath: canControl ? '/control' : '/fleet',
        });
      } else if (value >= 80) {
        alerts.push({
          id: `${bin.bin_code}-${comp.category}-warn`,
          binCode: bin.bin_code,
          severity: 'warning',
          category: comp.category,
          fillPercent: value,
          message: `${bin.bin_code} ${comp.label} at ${Math.round(value)}%`,
          targetPath: '/fleet',
        });
      }
    }

    if (bin.state === 'FULL_SHUTDOWN' && !hasFullCompartment) {
      alerts.push({
        id: `${bin.bin_code}-shutdown`,
        binCode: bin.bin_code,
        severity: 'critical',
        category: null,
        fillPercent: null,
        message: `${bin.bin_code} in FULL_SHUTDOWN`,
        targetPath: canControl ? '/control' : '/fleet',
      });
    }
  }

  return alerts.sort((a, b) => {
    if (a.severity !== b.severity) {
      return a.severity === 'critical' ? -1 : 1;
    }
    return (b.fillPercent ?? 0) - (a.fillPercent ?? 0);
  });
}

export function TelemetryProvider({ children }: { children: ReactNode }) {
  const { token, isAuthenticated, hasRole } = useAuth();
  const [wsStatus, setWsStatus] = useState<WsConnectionStatus>('Offline');
  const [bins, setBins] = useState<BinOut[]>([]);
  const [isLoadingBins, setIsLoadingBins] = useState<boolean>(false);
  const [lastEvent, setLastEvent] = useState<WsTelemetryMessage | null>(null);

  const listenersRef = useRef<Set<TelemetryListener>>(new Set());
  const retryAttemptRef = useRef<number>(0);

  const refreshBins = useCallback(async () => {
    if (!token) return;
    setIsLoadingBins(true);
    try {
      const data = await apiClient.getBins(token);
      setBins(data);
    } catch {
      // Keep previous cached bins if refresh fails transiently
    } finally {
      setIsLoadingBins(false);
    }
  }, [token]);

  useEffect(() => {
    if (!isAuthenticated || !token) {
      setBins([]);
      setWsStatus('Offline');
      setLastEvent(null);
      return;
    }
    void refreshBins();
  }, [isAuthenticated, token, refreshBins]);

  useEffect(() => {
    if (!isAuthenticated || !token) {
      return;
    }

    let disposed = false;
    let socket: WebSocket | null = null;
    let reconnectTimer: number | null = null;

    const connect = () => {
      if (disposed) return;
      const separator = WS_BASE_URL.includes('?') ? '&' : '?';
      const url = `${WS_BASE_URL}${separator}token=${encodeURIComponent(token)}`;

      try {
        socket = new WebSocket(url);
      } catch {
        setWsStatus('Reconnecting');
        scheduleReconnect();
        return;
      }

      socket.onopen = () => {
        if (disposed) return;
        retryAttemptRef.current = 0;
        setWsStatus('Live');
      };

      socket.onmessage = (event) => {
        if (disposed) return;
        try {
          const parsed = JSON.parse(event.data) as WsTelemetryMessage;
          setLastEvent(parsed);

          if (parsed.event === 'bin.telemetry_updated' || parsed.event === 'bin.state_changed') {
            const payload = parsed.data;
            const binCode = typeof payload.bin_code === 'string' ? payload.bin_code : null;
            const fills = payload.fills as Record<string, number> | undefined;
            const nextState = payload.state as BinOut['state'] | undefined;

            if (binCode) {
              setBins((prev) =>
                prev.map((bin) => {
                  if (bin.bin_code !== binCode) return bin;
                  return {
                    ...bin,
                    state: nextState ?? bin.state,
                    fill_biodegradable: fills?.BIODEGRADABLE ?? bin.fill_biodegradable,
                    fill_non_biodegradable: fills?.NON_BIODEGRADABLE ?? bin.fill_non_biodegradable,
                    fill_metal: fills?.METAL ?? bin.fill_metal,
                    fill_non_segregatable: fills?.NON_SEGREGATABLE ?? bin.fill_non_segregatable,
                    last_heartbeat_at:
                      typeof payload.last_heartbeat_at === 'string'
                        ? payload.last_heartbeat_at
                        : bin.last_heartbeat_at,
                  };
                }),
              );
            }
          }

          listenersRef.current.forEach((listener) => {
            try {
              listener(parsed);
            } catch {
              // Isolate listener errors
            }
          });
        } catch {
          // Ignore non-JSON frames
        }
      };

      socket.onclose = () => {
        if (disposed) return;
        setWsStatus('Reconnecting');
        scheduleReconnect();
      };

      socket.onerror = () => {
        if (disposed) return;
        socket?.close();
      };
    };

    const scheduleReconnect = () => {
      if (disposed || reconnectTimer !== null) return;
      const step = Math.min(retryAttemptRef.current, BACKOFF_STEPS_MS.length - 1);
      const delayMs = BACKOFF_STEPS_MS[step];
      retryAttemptRef.current += 1;
      reconnectTimer = window.setTimeout(() => {
        reconnectTimer = null;
        connect();
      }, delayMs);
    };

    setWsStatus('Reconnecting');
    connect();

    return () => {
      disposed = true;
      if (reconnectTimer !== null) {
        window.clearTimeout(reconnectTimer);
      }
      if (socket) {
        socket.onclose = null;
        socket.onerror = null;
        socket.close();
      }
    };
  }, [isAuthenticated, token]);

  const subscribe = useCallback((listener: TelemetryListener) => {
    listenersRef.current.add(listener);
    return () => {
      listenersRef.current.delete(listener);
    };
  }, []);

  const canControl = hasRole(['SUPER_ADMIN', 'FIELD_STAFF']);
  const criticalAlerts = useMemo(
    () => deriveCriticalAlerts(bins, canControl),
    [bins, canControl],
  );

  const value = useMemo<TelemetryContextValue>(
    () => ({
      wsStatus,
      bins,
      isLoadingBins,
      criticalAlerts,
      lastEvent,
      refreshBins,
      subscribe,
    }),
    [wsStatus, bins, isLoadingBins, criticalAlerts, lastEvent, refreshBins, subscribe],
  );

  return <TelemetryContext.Provider value={value}>{children}</TelemetryContext.Provider>;
}

export function useTelemetry(): TelemetryContextValue {
  const ctx = useContext(TelemetryContext);
  if (!ctx) {
    throw new Error('useTelemetry must be used within TelemetryProvider');
  }
  return ctx;
}
