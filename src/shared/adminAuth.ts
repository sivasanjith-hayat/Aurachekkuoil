export const ADMIN_SESSION_COOKIE_NAME = 'aura_admin_session';
export const ADMIN_CSRF_HEADER_NAME = 'x-requested-with';
export const ADMIN_CSRF_HEADER_VALUE = 'AuraAdmin';
export const ADMIN_SESSION_TTL_MS = 12 * 60 * 60 * 1000; // 12 hours

export interface AdminAuthRecord {
  id: string;
  username: string;
  passwordHash: string;
  activeSessionTokenHash: string | null;
  activeSessionId: string | null;
  activeSessionDevice: string | null;
  activeSessionStartedAt: string | null;
  activeSessionLastSeenAt: string | null;
  activeSessionExpiresAt: string | null;
  updatedAt: string;
}

export interface AdminActiveInstanceInfo {
  active: boolean;
  sessionIdMasked: string | null;
  deviceLabel: string | null;
  startedAt: string | null;
  lastSeenAt: string | null;
  expiresAt: string | null;
}

export function normalizeAdminUsername(raw: string): string {
  return String(raw || '').trim();
}

export function usernamesMatch(a: string, b: string): boolean {
  const cleanA = normalizeAdminUsername(a).toLowerCase();
  const cleanB = normalizeAdminUsername(b).toLowerCase();
  return cleanA.length > 0 && cleanA === cleanB;
}

export function validateAdminCredentialsInput(
  username: string,
  password: string
): { ok: true; username: string; password: string } | { ok: false; message: string } {
  const cleanUser = normalizeAdminUsername(username);
  const cleanPass = String(password || '');
  if (cleanUser.length < 3 || cleanUser.length > 64) {
    return { ok: false, message: 'Admin ID must be between 3 and 64 characters.' };
  }
  if (cleanPass.length < 6 || cleanPass.length > 128) {
    return { ok: false, message: 'Admin password must be between 6 and 128 characters.' };
  }
  return { ok: true, username: cleanUser, password: cleanPass };
}

export function isAdminSessionExpired(expiresAt: string | null | undefined, nowMs = Date.now()): boolean {
  if (!expiresAt) return true;
  const ts = new Date(expiresAt).getTime();
  if (!Number.isFinite(ts)) return true;
  return ts <= nowMs;
}

export function maskAdminSessionId(sessionId: string | null | undefined): string | null {
  const raw = String(sessionId || '').trim();
  if (!raw) return null;
  if (raw.length <= 10) return raw;
  return `${raw.slice(0, 6)}…${raw.slice(-4)}`;
}

export function buildActiveInstanceInfo(
  record: Pick<
    AdminAuthRecord,
    | 'activeSessionTokenHash'
    | 'activeSessionId'
    | 'activeSessionDevice'
    | 'activeSessionStartedAt'
    | 'activeSessionLastSeenAt'
    | 'activeSessionExpiresAt'
  > | null,
  nowMs = Date.now()
): AdminActiveInstanceInfo {
  if (!record || !record.activeSessionTokenHash || isAdminSessionExpired(record.activeSessionExpiresAt, nowMs)) {
    return {
      active: false,
      sessionIdMasked: null,
      deviceLabel: null,
      startedAt: null,
      lastSeenAt: null,
      expiresAt: null,
    };
  }
  return {
    active: true,
    sessionIdMasked: maskAdminSessionId(record.activeSessionId),
    deviceLabel: record.activeSessionDevice || 'Unknown browser',
    startedAt: record.activeSessionStartedAt,
    lastSeenAt: record.activeSessionLastSeenAt,
    expiresAt: record.activeSessionExpiresAt,
  };
}

export type SingleInstanceDecision = 'allow' | 'conflict' | 'replace';

/**
 * Evaluates whether a login attempt may claim the single global Admin instance.
 * - If no active unexpired session exists, or the caller already owns the active token -> 'allow'
 * - If another instance holds an active unexpired session and forceTakeover is false -> 'conflict'
 * - If forceTakeover is true -> 'replace' (atomically revokes the previous instance)
 */
export function evaluateSingleInstanceLock(params: {
  activeTokenHash: string | null | undefined;
  activeExpiresAt: string | null | undefined;
  callerTokenHash?: string | null;
  forceTakeover?: boolean;
  nowMs?: number;
}): SingleInstanceDecision {
  const nowMs = params.nowMs ?? Date.now();
  const hasLiveSession =
    Boolean(params.activeTokenHash) && !isAdminSessionExpired(params.activeExpiresAt, nowMs);

  if (!hasLiveSession) return 'allow';
  if (params.callerTokenHash && params.callerTokenHash === params.activeTokenHash) {
    return 'allow';
  }
  if (params.forceTakeover) return 'replace';
  return 'conflict';
}

export function describeUserAgent(uaRaw: string | null | undefined): string {
  const ua = String(uaRaw || '');
  if (!ua) return 'Browser Session';
  let browser = 'Browser';
  if (/Edg\//i.test(ua)) browser = 'Edge';
  else if (/Chrome\//i.test(ua) && !/Chromium/i.test(ua)) browser = 'Chrome';
  else if (/Firefox\//i.test(ua)) browser = 'Firefox';
  else if (/Safari\//i.test(ua) && !/Chrome\//i.test(ua)) browser = 'Safari';

  let os = 'Desktop';
  if (/iPhone|iPad|iPod/i.test(ua)) os = 'iOS';
  else if (/Android/i.test(ua)) os = 'Android';
  else if (/Windows/i.test(ua)) os = 'Windows';
  else if (/Mac OS X|Macintosh/i.test(ua)) os = 'macOS';
  else if (/Linux/i.test(ua)) os = 'Linux';

  return `${browser} on ${os}`;
}

export function isCsrfSafeAdminMutation(params: {
  method: string;
  hasBearerToken: boolean;
  origin?: string | null;
  host?: string | null;
  xRequestedWith?: string | null;
}): boolean {
  const m = String(params.method || 'GET').toUpperCase();
  if (m === 'GET' || m === 'HEAD' || m === 'OPTIONS') return true;
  if (params.hasBearerToken) return true;
  if (String(params.xRequestedWith || '').trim() === ADMIN_CSRF_HEADER_VALUE) return true;
  if (params.origin && params.host) {
    try {
      const originHost = new URL(params.origin).host.toLowerCase();
      const targetHost = String(params.host).split(',')[0].trim().toLowerCase();
      if (originHost && targetHost && originHost === targetHost) return true;
    } catch {
      return false;
    }
  }
  return false;
}
