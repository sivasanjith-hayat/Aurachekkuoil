export const SUPABASE_HEARTBEAT_INTERVAL_MS = 30_000;
export const SUPABASE_HEARTBEAT_ENDPOINT = '/api/v1/admin/supabase-heartbeat';
export const SUPABASE_HEARTBEAT_QUERY = 'SELECT 1' as const;

export type SupabaseHeartbeatConnectionStatus = 'checking' | 'online' | 'offline';

export interface SupabaseHeartbeatApiResponse {
  ok?: boolean;
  status?: string;
  query?: string;
  result?: number | null;
  latencyMs?: number;
  checkedAt?: string;
  projectRef?: string;
  mode?: string;
  seq?: number;
  error?: string | null;
}

export interface SupabaseHeartbeatSnapshot {
  status: SupabaseHeartbeatConnectionStatus;
  query: typeof SUPABASE_HEARTBEAT_QUERY;
  result: number | null;
  latencyMs: number | null;
  checkedAt: string | null;
  projectRef: string | null;
  mode: string | null;
  seq: number | null;
  beatCount: number;
  error: string | null;
}

export function createInitialHeartbeatSnapshot(): SupabaseHeartbeatSnapshot {
  return {
    status: 'checking',
    query: SUPABASE_HEARTBEAT_QUERY,
    result: null,
    latencyMs: null,
    checkedAt: null,
    projectRef: null,
    mode: null,
    seq: null,
    beatCount: 0,
    error: null,
  };
}

export function normalizeSupabaseHeartbeatResponse(
  httpOk: boolean,
  httpStatus: number,
  body: unknown,
  prevBeatCount: number,
  nowIso: string = new Date().toISOString()
): SupabaseHeartbeatSnapshot {
  const nextBeatCount = Math.max(0, Math.floor(prevBeatCount)) + 1;
  const payload =
    body && typeof body === 'object' ? (body as SupabaseHeartbeatApiResponse) : null;

  const latencyMs =
    typeof payload?.latencyMs === 'number' && Number.isFinite(payload.latencyMs) && payload.latencyMs >= 0
      ? Math.round(payload.latencyMs)
      : null;

  const checkedAt =
    typeof payload?.checkedAt === 'string' && payload.checkedAt.trim().length > 0
      ? payload.checkedAt
      : nowIso;

  const projectRef =
    typeof payload?.projectRef === 'string' && payload.projectRef.trim().length > 0
      ? payload.projectRef.trim()
      : null;

  const mode =
    typeof payload?.mode === 'string' && payload.mode.trim().length > 0
      ? payload.mode.trim()
      : null;

  const seq =
    typeof payload?.seq === 'number' && Number.isFinite(payload.seq) && payload.seq >= 0
      ? Math.floor(payload.seq)
      : null;

  const parsedResult =
    typeof payload?.result === 'number' && Number.isFinite(payload.result)
      ? payload.result
      : null;

  const isOnline =
    httpOk &&
    payload?.ok === true &&
    payload?.status === 'online' &&
    parsedResult === 1;

  if (isOnline) {
    return {
      status: 'online',
      query: SUPABASE_HEARTBEAT_QUERY,
      result: 1,
      latencyMs,
      checkedAt,
      projectRef,
      mode,
      seq,
      beatCount: nextBeatCount,
      error: null,
    };
  }

  const sanitizedError =
    typeof payload?.error === 'string' && payload.error.trim().length > 0
      ? payload.error.trim()
      : httpStatus === 401
        ? 'Admin session expired'
        : `Supabase heartbeat check failed (HTTP ${httpStatus || 0})`;

  return {
    status: 'offline',
    query: SUPABASE_HEARTBEAT_QUERY,
    result: parsedResult,
    latencyMs,
    checkedAt,
    projectRef,
    mode,
    seq,
    beatCount: nextBeatCount,
    error: sanitizedError,
  };
}

export function createHeartbeatNetworkErrorSnapshot(
  prevBeatCount: number,
  nowIso: string = new Date().toISOString(),
  reason?: string
): SupabaseHeartbeatSnapshot {
  return {
    status: 'offline',
    query: SUPABASE_HEARTBEAT_QUERY,
    result: null,
    latencyMs: null,
    checkedAt: nowIso,
    projectRef: null,
    mode: null,
    seq: null,
    beatCount: Math.max(0, Math.floor(prevBeatCount)) + 1,
    error: reason && reason.trim().length > 0 ? reason.trim() : 'Network error reaching Supabase heartbeat endpoint',
  };
}

export function formatHeartbeatTime(iso: string | null): string {
  if (!iso) return '—';
  const parsed = new Date(iso);
  if (Number.isNaN(parsed.getTime())) return '—';
  const hh = String(parsed.getHours()).padStart(2, '0');
  const mm = String(parsed.getMinutes()).padStart(2, '0');
  const ss = String(parsed.getSeconds()).padStart(2, '0');
  return `${hh}:${mm}:${ss}`;
}

export function getHeartbeatStatusMeta(status: SupabaseHeartbeatConnectionStatus): {
  label: 'Online' | 'Offline' | 'Checking';
  badgeLabel: string;
  ariaLabel: string;
} {
  if (status === 'online') {
    return {
      label: 'Online',
      badgeLabel: 'Supabase Online',
      ariaLabel: 'Supabase connection status: Online',
    };
  }
  if (status === 'offline') {
    return {
      label: 'Offline',
      badgeLabel: 'Supabase Offline',
      ariaLabel: 'Supabase connection status: Offline',
    };
  }
  return {
    label: 'Checking',
    badgeLabel: 'Checking DB...',
    ariaLabel: 'Supabase connection status: Checking',
  };
}
