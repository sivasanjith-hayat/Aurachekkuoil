import type { Customer } from './types.ts';
import { normalizeIndianPhone } from './businessRules.ts';

export const SESSION_COOKIE_NAME = 'aura_session';
export const GUEST_COOKIE_NAME = 'aura_guest_id';

export function parseCookieHeader(cookieHeader: string | undefined): Record<string, string> {
  const out: Record<string, string> = {};
  if (!cookieHeader || typeof cookieHeader !== 'string') return out;
  for (const part of cookieHeader.split(';')) {
    const idx = part.indexOf('=');
    if (idx <= 0) continue;
    const key = part.slice(0, idx).trim();
    const rawVal = part.slice(idx + 1).trim();
    if (!key) continue;
    try {
      out[key] = decodeURIComponent(rawVal);
    } catch {
      out[key] = rawVal;
    }
  }
  return out;
}

export function extractBearerToken(authHeader: string | undefined): string | null {
  if (!authHeader || typeof authHeader !== 'string') return null;
  const match = authHeader.trim().match(/^Bearer\s+(.+)$/i);
  const token = match?.[1]?.trim() || '';
  return token.length >= 16 ? token : null;
}

export function normalizeEmail(raw: unknown): string {
  return String(raw || '').trim().toLowerCase();
}

export function isValidEmail(email: string): boolean {
  return /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(email.trim());
}

export interface SignupValidationInput {
  email: string;
  password: string;
  name?: string;
  phone?: string;
}

export interface SignupValidationResult {
  ok: boolean;
  error?: string;
  email: string;
  name: string;
  phone: string;
}

export function validateSignupInput(input: SignupValidationInput): SignupValidationResult {
  const email = normalizeEmail(input.email);
  const password = String(input.password || '');
  const rawName = String(input.name || '').trim();
  const rawPhone = String(input.phone || '').trim();

  if (!isValidEmail(email)) {
    return { ok: false, error: 'Please enter a valid email address.', email, name: rawName, phone: '' };
  }
  if (password.length < 6) {
    return { ok: false, error: 'Password must be at least 6 characters long.', email, name: rawName, phone: '' };
  }
  if (password.length > 128) {
    return { ok: false, error: 'Password is too long (maximum 128 characters).', email, name: rawName, phone: '' };
  }

  let normalizedPhone = '';
  if (rawPhone) {
    const norm = normalizeIndianPhone(rawPhone);
    if (!norm) {
      return {
        ok: false,
        error: 'Please enter a valid 10-digit Indian mobile number (+91), or leave it blank.',
        email,
        name: rawName,
        phone: '',
      };
    }
    normalizedPhone = norm;
  }

  const name = rawName || email.split('@')[0] || 'Aura Customer';
  return { ok: true, email, name, phone: normalizedPhone };
}

export function buildGuestCartCustomerId(guestId: string): string {
  const clean = String(guestId || '')
    .trim()
    .replace(/[^a-zA-Z0-9_-]/g, '')
    .slice(0, 64);
  return clean ? `guest:${clean}` : '';
}

export function isGuestCartCustomerId(id: string): boolean {
  return typeof id === 'string' && id.startsWith('guest:');
}

export function sanitizeCustomerForClient(customer: Customer | null | undefined): Customer | null {
  if (!customer) return null;
  const copy = { ...customer } as Customer & { passwordHash?: unknown; password_hash?: unknown };
  delete copy.passwordHash;
  delete copy.password_hash;
  return copy;
}

export function buildCookieHeaderValue(
  name: string,
  value: string,
  opts: { maxAgeSeconds: number; secure: boolean; httpOnly?: boolean }
): string {
  const parts = [
    `${name}=${encodeURIComponent(value)}`,
    'Path=/',
    `Max-Age=${Math.max(0, Math.floor(opts.maxAgeSeconds))}`,
  ];
  if (opts.httpOnly !== false) parts.push('HttpOnly');
  if (opts.secure) {
    parts.push('SameSite=None', 'Secure', 'Partitioned');
  } else {
    parts.push('SameSite=Lax');
  }
  return parts.join('; ');
}
