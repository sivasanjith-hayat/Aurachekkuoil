import type { Order } from './types.ts';

export type LiveSyncMode = 'ws_live' | 'http_live' | 'reconnecting';

export interface LiveSyncDescriptor {
  mode: LiveSyncMode;
  label: string;
  shortLabel: string;
  isHealthy: boolean;
  detail: string;
}

const SERVERLESS_NO_WS_SUFFIXES = ['.vercel.app', '.tmp.now', '.now.sh'];

export function shouldUseWebSocket(hostname: string): boolean {
  const clean = String(hostname || '').trim().toLowerCase();
  if (!clean) return false;
  return !SERVERLESS_NO_WS_SUFFIXES.some((suffix) => clean.endsWith(suffix));
}

export function computeReconnectDelayMs(failedAttempts: number): number {
  const attempt = Math.max(0, Math.floor(failedAttempts));
  const base = 2500 * Math.pow(2, Math.min(attempt, 4));
  return Math.min(30000, base);
}

export function computeLiveSyncState(input: {
  wsLive: boolean;
  httpPollOk: boolean;
  backendReachable: boolean;
  isOnline: boolean;
  lastHttpSyncAt: string | null;
  wsSupported: boolean;
}): LiveSyncDescriptor {
  if (!input.isOnline) {
    return {
      mode: 'reconnecting',
      label: 'OFFLINE',
      shortLabel: 'OFFLINE',
      isHealthy: false,
      detail: 'Browser is offline — will resync automatically when network returns.',
    };
  }
  if (input.wsLive) {
    return {
      mode: 'ws_live',
      label: 'WS LIVE',
      shortLabel: 'WS LIVE',
      isHealthy: true,
      detail: 'Real-time WebSocket stream connected with Supabase auto-sync.',
    };
  }
  if (input.httpPollOk || input.backendReachable) {
    return {
      mode: 'http_live',
      label: 'HTTP LIVE',
      shortLabel: 'HTTP LIVE',
      isHealthy: true,
      detail: input.wsSupported
        ? 'Live 8s Supabase HTTP sync active (auto-reconnecting WebSocket in background).'
        : 'Live 8s Supabase HTTP sync active for serverless / proxy hosting.',
    };
  }
  return {
    mode: 'reconnecting',
    label: 'RECONNECTING',
    shortLabel: 'RECONNECT',
    isHealthy: false,
    detail: 'Reconnecting to Aura backend & Supabase live feed...',
  };
}

export function detectNewOrders(
  previousOrderIds: ReadonlySet<string>,
  incomingOrders: readonly Order[]
): Order[] {
  if (!Array.isArray(incomingOrders) || incomingOrders.length === 0) return [];
  if (previousOrderIds.size === 0) return [];
  return incomingOrders.filter((o) => Boolean(o?.id) && !previousOrderIds.has(o.id));
}

export interface SafeJsonResult<T = unknown> {
  ok: boolean;
  status: number;
  data: T | null;
  error: string | null;
  isHtmlResponse: boolean;
}

export async function parseApiJsonResponse<T = unknown>(res: Response): Promise<SafeJsonResult<T>> {
  const contentType = String(res.headers.get('content-type') || '').toLowerCase();
  const rawText = await res.text().catch(() => '');
  const trimmed = rawText.trim();
  const looksLikeHtml =
    contentType.includes('text/html') ||
    trimmed.startsWith('<!doctype') ||
    trimmed.startsWith('<!DOCTYPE') ||
    trimmed.startsWith('<html');

  if (looksLikeHtml) {
    return {
      ok: false,
      status: res.status,
      data: null,
      isHtmlResponse: true,
      error:
        res.status === 302 || trimmed.includes('cookie_check') || trimmed.includes('aistudio')
          ? 'Session cookie check required by host proxy. Please reload this page once and retry.'
          : `Server returned an HTML page instead of JSON (HTTP ${res.status}). Please reload and retry.`,
    };
  }

  if (!trimmed) {
    return {
      ok: res.ok,
      status: res.status,
      data: null,
      isHtmlResponse: false,
      error: res.ok ? null : `Server returned empty response (HTTP ${res.status}).`,
    };
  }

  try {
    const parsed = JSON.parse(trimmed) as T;
    if (!res.ok) {
      const msg =
        (parsed && typeof parsed === 'object' && 'message' in parsed && typeof (parsed as Record<string, unknown>).message === 'string'
          ? ((parsed as Record<string, unknown>).message as string)
          : null) ||
        (parsed && typeof parsed === 'object' && 'error' in parsed && typeof (parsed as Record<string, unknown>).error === 'string'
          ? ((parsed as Record<string, unknown>).error as string)
          : null) ||
        `Request failed with HTTP ${res.status}.`;
      return {
        ok: false,
        status: res.status,
        data: parsed,
        isHtmlResponse: false,
        error: msg,
      };
    }
    return {
      ok: true,
      status: res.status,
      data: parsed,
      isHtmlResponse: false,
      error: null,
    };
  } catch {
    return {
      ok: false,
      status: res.status,
      data: null,
      isHtmlResponse: false,
      error: `Invalid response from server (HTTP ${res.status}). Please retry.`,
    };
  }
}
