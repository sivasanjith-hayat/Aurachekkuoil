import React, { useCallback, useEffect, useRef, useState } from 'react';
import { Activity, Database, RefreshCw, Wifi, WifiOff } from 'lucide-react';
import { useAdmin } from '../pages/admin/AdminContext';
import {
  SUPABASE_HEARTBEAT_ENDPOINT,
  SUPABASE_HEARTBEAT_INTERVAL_MS,
  createHeartbeatNetworkErrorSnapshot,
  createInitialHeartbeatSnapshot,
  formatHeartbeatTime,
  getHeartbeatStatusMeta,
  normalizeSupabaseHeartbeatResponse,
  type SupabaseHeartbeatSnapshot,
} from '../shared/supabaseHeartbeat';

export interface SupabaseHeartbeatProps {
  /** Heartbeat polling interval in milliseconds. Defaults to 30,000ms (30 seconds). */
  intervalMs?: number;
  /** Compact header indicator or expanded diagnostic card. */
  variant?: 'header' | 'card';
  /** Optional click handler for header mode (e.g., opens the Supabase diagnostics modal). */
  onOpenDiagnostics?: () => void;
  className?: string;
}

export const SupabaseHeartbeat: React.FC<SupabaseHeartbeatProps> = ({
  intervalMs = SUPABASE_HEARTBEAT_INTERVAL_MS,
  variant = 'header',
  onOpenDiagnostics,
  className = '',
}) => {
  const { adminFetch } = useAdmin();
  const [snapshot, setSnapshot] = useState<SupabaseHeartbeatSnapshot>(() =>
    createInitialHeartbeatSnapshot()
  );
  const [pinging, setPinging] = useState(false);

  const mountedRef = useRef(true);
  const inFlightRef = useRef(false);
  const beatCountRef = useRef(0);
  const abortRef = useRef<AbortController | null>(null);

  const runHeartbeat = useCallback(async () => {
    if (inFlightRef.current) return;
    inFlightRef.current = true;
    setPinging(true);

    const controller = new AbortController();
    abortRef.current = controller;

    try {
      const res = await adminFetch(`${SUPABASE_HEARTBEAT_ENDPOINT}?_hb=${Date.now()}`, {
        method: 'GET',
        cache: 'no-store',
        signal: controller.signal,
      });

      let body: unknown = null;
      try {
        body = await res.json();
      } catch {
        body = null;
      }

      if (!mountedRef.current) return;
      const next = normalizeSupabaseHeartbeatResponse(
        res.ok,
        res.status,
        body,
        beatCountRef.current
      );
      beatCountRef.current = next.beatCount;
      setSnapshot(next);
    } catch (err) {
      if (!mountedRef.current) return;
      if (err instanceof DOMException && err.name === 'AbortError') return;
      const next = createHeartbeatNetworkErrorSnapshot(
        beatCountRef.current,
        new Date().toISOString(),
        err instanceof Error ? err.message : undefined
      );
      beatCountRef.current = next.beatCount;
      setSnapshot(next);
    } finally {
      inFlightRef.current = false;
      if (mountedRef.current) {
        setPinging(false);
      }
    }
  }, [adminFetch]);

  useEffect(() => {
    mountedRef.current = true;
    void runHeartbeat();

    const safeInterval = Math.max(5_000, Math.floor(intervalMs));
    const timer = window.setInterval(() => {
      void runHeartbeat();
    }, safeInterval);

    return () => {
      mountedRef.current = false;
      window.clearInterval(timer);
      abortRef.current?.abort();
    };
  }, [intervalMs, runHeartbeat]);

  const meta = getHeartbeatStatusMeta(snapshot.status);
  const intervalSeconds = Math.round(Math.max(5_000, intervalMs) / 1000);
  const lastCheckedLabel = formatHeartbeatTime(snapshot.checkedAt);

  if (variant === 'card') {
    const toneCard =
      snapshot.status === 'online'
        ? 'bg-emerald-50/90 border-emerald-300 text-emerald-950'
        : snapshot.status === 'checking'
          ? 'bg-amber-50/90 border-amber-300 text-amber-950'
          : 'bg-rose-50/90 border-rose-300 text-rose-950';

    const toneBadge =
      snapshot.status === 'online'
        ? 'bg-emerald-600 text-white'
        : snapshot.status === 'checking'
          ? 'bg-amber-500 text-white'
          : 'bg-rose-600 text-white';

    return (
      <section
        data-testid="supabase-heartbeat-card"
        data-status={snapshot.status}
        data-interval-ms={intervalMs}
        aria-live="polite"
        className={`rounded-2xl border p-3.5 space-y-2.5 ${toneCard} ${className}`}
      >
        <div className="flex items-start justify-between gap-2.5">
          <div className="flex items-center gap-2 min-w-0">
            <span
              className={`w-2.5 h-2.5 rounded-full shrink-0 ${
                snapshot.status === 'online'
                  ? 'bg-emerald-500 animate-pulse'
                  : snapshot.status === 'checking'
                    ? 'bg-amber-500 animate-pulse'
                    : 'bg-rose-500'
              }`}
            />
            <Activity className="w-4 h-4 shrink-0" />
            <div className="min-w-0">
              <div className="font-bold text-xs sm:text-sm leading-tight">
                Supabase Live Heartbeat ({snapshot.query})
              </div>
              <div className="text-[11px] opacity-80">
                Automatic <code className="font-mono font-semibold">SELECT 1</code> probe every {intervalSeconds}s
              </div>
            </div>
          </div>

          <div className="flex items-center gap-1.5 shrink-0">
            <span
              className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-md font-mono text-[11px] font-bold uppercase tracking-wide ${toneBadge}`}
            >
              {snapshot.status === 'online' ? (
                <Wifi className="w-3 h-3" />
              ) : snapshot.status === 'offline' ? (
                <WifiOff className="w-3 h-3" />
              ) : null}
              {meta.label}
            </span>
            <button
              type="button"
              data-testid="supabase-heartbeat-card-refresh"
              onClick={() => void runHeartbeat()}
              disabled={pinging}
              className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-white/85 hover:bg-white border border-black/15 text-[11px] font-bold text-[#1D1B16] cursor-pointer disabled:opacity-60 transition whitespace-nowrap"
            >
              <RefreshCw className={`w-3 h-3 ${pinging ? 'animate-spin' : ''}`} />
              Ping Now
            </button>
          </div>
        </div>

        <div className="grid grid-cols-2 sm:grid-cols-4 gap-1.5 text-[11px] font-mono">
          <div className="px-2.5 py-1.5 rounded-lg bg-white/75 border border-black/10">
            <span className="opacity-65 block text-[10px] uppercase">Query</span>
            <strong>
              {snapshot.query}
              {snapshot.result !== null ? ` → ${snapshot.result}` : ''}
            </strong>
          </div>
          <div className="px-2.5 py-1.5 rounded-lg bg-white/75 border border-black/10">
            <span className="opacity-65 block text-[10px] uppercase">Latency</span>
            <strong>{snapshot.latencyMs !== null ? `${snapshot.latencyMs} ms` : '—'}</strong>
          </div>
          <div className="px-2.5 py-1.5 rounded-lg bg-white/75 border border-black/10">
            <span className="opacity-65 block text-[10px] uppercase">Last Beat</span>
            <strong>{lastCheckedLabel}</strong>
          </div>
          <div className="px-2.5 py-1.5 rounded-lg bg-white/75 border border-black/10">
            <span className="opacity-65 block text-[10px] uppercase">Beats / Ref</span>
            <strong>
              #{snapshot.beatCount}
              {snapshot.projectRef ? ` · ${snapshot.projectRef.slice(0, 6)}` : ''}
            </strong>
          </div>
        </div>

        {snapshot.error && (
          <div className="text-[11px] font-medium px-2.5 py-1.5 rounded-lg bg-rose-100/90 border border-rose-300 text-rose-900">
            {snapshot.error}
          </div>
        )}
      </section>
    );
  }

  // Compact header variant (single-row, responsive, zero-wrap)
  const headerTone =
    snapshot.status === 'online'
      ? 'bg-emerald-50 border-emerald-300 text-emerald-950'
      : snapshot.status === 'checking'
        ? 'bg-amber-50 border-amber-300 text-amber-950'
        : 'bg-rose-50 border-rose-300 text-rose-950';

  const dotTone =
    snapshot.status === 'online'
      ? 'bg-emerald-500 animate-pulse'
      : snapshot.status === 'checking'
        ? 'bg-amber-500 animate-pulse'
        : 'bg-rose-500';

  const tooltip = [
    `Supabase ${meta.label} (${snapshot.query}${snapshot.result === 1 ? ' = 1' : ''})`,
    snapshot.latencyMs !== null ? `Latency: ${snapshot.latencyMs}ms` : null,
    `Interval: ${intervalSeconds}s`,
    `Last check: ${lastCheckedLabel}`,
    snapshot.error ? `Error: ${snapshot.error}` : null,
  ]
    .filter(Boolean)
    .join(' · ');

  return (
    <div
      data-testid="supabase-heartbeat"
      data-status={snapshot.status}
      data-interval-ms={intervalMs}
      aria-live="polite"
      className={`inline-flex items-center rounded-lg border overflow-hidden transition ${headerTone} ${className}`}
    >
      <button
        type="button"
        data-testid="admin-backend-status"
        onClick={onOpenDiagnostics ?? (() => void runHeartbeat())}
        title={tooltip}
        aria-label={meta.ariaLabel}
        className="min-h-[34px] px-2 text-xs font-bold inline-flex items-center gap-1.5 hover:bg-black/5 cursor-pointer whitespace-nowrap transition"
      >
        <span className={`w-2 h-2 rounded-full shrink-0 ${dotTone}`} />
        <Database className="w-3.5 h-3.5 shrink-0 hidden sm:inline" />
        <span className="hidden md:inline">{meta.badgeLabel}</span>
        <span className="md:hidden">{meta.label}</span>
        {snapshot.status === 'online' && snapshot.latencyMs !== null && (
          <span
            data-testid="supabase-heartbeat-latency"
            className="font-mono text-[10px] px-1.5 py-0.5 rounded bg-emerald-200/70 text-emerald-950 hidden xl:inline tabular-nums"
          >
            <span className="hidden 2xl:inline">SELECT 1 · </span>
            {snapshot.latencyMs}ms
          </span>
        )}
      </button>

      <button
        type="button"
        data-testid="supabase-heartbeat-refresh"
        onClick={(e) => {
          e.stopPropagation();
          void runHeartbeat();
        }}
        disabled={pinging}
        title={`Run SELECT 1 heartbeat now (auto-checks every ${intervalSeconds}s)`}
        aria-label="Run Supabase SELECT 1 heartbeat now"
        className="min-h-[34px] px-1.5 border-l border-current/15 hover:bg-black/5 inline-flex items-center justify-center cursor-pointer disabled:opacity-50 transition"
      >
        <RefreshCw className={`w-3 h-3 ${pinging ? 'animate-spin' : ''}`} />
      </button>
    </div>
  );
};

export default SupabaseHeartbeat;
