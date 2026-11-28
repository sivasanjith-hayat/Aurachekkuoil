import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import bundledFirebaseConfig from '../../firebase-applet-config.json' with { type: 'json' };

export const GOOGLE_SECURETOKEN_CERTS_URL =
  'https://www.googleapis.com/robot/v1/metadata/x509/securetoken@system.gserviceaccount.com';

export interface VerifiedFirebaseToken {
  uid: string;
  email: string;
  emailVerified: boolean;
  phoneNumber: string;
  name: string;
  picture: string;
  signInProvider: string;
  authTime: number;
  issuedAt: number;
  expiresAt: number;
}

interface CertCache {
  certs: Record<string, string>;
  expiresAtMs: number;
}

let cachedCerts: CertCache | null = null;
let cachedProjectId: string | null = null;

export function loadFirebaseProjectId(): string {
  if (cachedProjectId) return cachedProjectId;
  const fromEnv = (process.env.FIREBASE_PROJECT_ID || process.env.VITE_FIREBASE_PROJECT_ID || '').trim();
  if (fromEnv) {
    cachedProjectId = fromEnv;
    return cachedProjectId;
  }
  try {
    const configPath = path.resolve(process.cwd(), 'firebase-applet-config.json');
    if (fs.existsSync(configPath)) {
      const parsed = JSON.parse(fs.readFileSync(configPath, 'utf-8')) as { projectId?: string };
      if (parsed.projectId && typeof parsed.projectId === 'string') {
        cachedProjectId = parsed.projectId.trim();
        return cachedProjectId;
      }
    }
  } catch {
    // fallback below
  }
  const bundledId = typeof bundledFirebaseConfig?.projectId === 'string' ? bundledFirebaseConfig.projectId.trim() : '';
  if (bundledId) {
    cachedProjectId = bundledId;
    return cachedProjectId;
  }
  return '';
}

function base64UrlDecodeToBuffer(segment: string): Buffer {
  const padded = segment.replace(/-/g, '+').replace(/_/g, '/') + '='.repeat((4 - (segment.length % 4)) % 4);
  return Buffer.from(padded, 'base64');
}

function parseMaxAgeSeconds(cacheControl: string | null): number {
  if (!cacheControl) return 3600;
  const match = cacheControl.match(/max-age=(\d+)/i);
  if (!match) return 3600;
  const sec = Number(match[1]);
  return Number.isFinite(sec) && sec > 60 ? Math.min(sec, 86400) : 3600;
}

export async function fetchGoogleSecureTokenCerts(forceRefresh = false): Promise<Record<string, string>> {
  const now = Date.now();
  if (!forceRefresh && cachedCerts && cachedCerts.expiresAtMs > now) {
    return cachedCerts.certs;
  }
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 8000);
  try {
    const res = await fetch(GOOGLE_SECURETOKEN_CERTS_URL, {
      signal: controller.signal,
      headers: { Accept: 'application/json' },
    });
    if (!res.ok) {
      throw new Error(`Failed to fetch Google SecureToken certificates (HTTP ${res.status})`);
    }
    const certs = (await res.json()) as Record<string, string>;
    const maxAgeSec = parseMaxAgeSeconds(res.headers.get('cache-control'));
    cachedCerts = {
      certs,
      expiresAtMs: now + maxAgeSec * 1000,
    };
    return certs;
  } finally {
    clearTimeout(timeout);
  }
}

/**
 * Pure, dependency-free cryptographic verifier for Firebase Auth ID tokens (RS256).
 * Validates JWT structure, RS256 signature against Google's official X.509 public key,
 * aud === projectId, iss === https://securetoken.google.com/${projectId}, sub, exp, iat, auth_time.
 */
export function verifyFirebaseJwtWithCerts(
  idToken: string,
  projectId: string,
  certs: Record<string, string>,
  nowEpochSeconds = Math.floor(Date.now() / 1000)
): VerifiedFirebaseToken {
  if (!projectId) {
    throw new Error('Firebase project ID is not configured on the server.');
  }
  const parts = String(idToken || '').trim().split('.');
  if (parts.length !== 3) {
    throw new Error('Malformed Firebase ID token.');
  }
  const [headerB64, payloadB64, sigB64] = parts;

  let header: { alg?: string; kid?: string };
  let payload: Record<string, unknown>;
  try {
    header = JSON.parse(base64UrlDecodeToBuffer(headerB64).toString('utf-8')) as { alg?: string; kid?: string };
    payload = JSON.parse(base64UrlDecodeToBuffer(payloadB64).toString('utf-8')) as Record<string, unknown>;
  } catch {
    throw new Error('Unable to parse Firebase ID token payload.');
  }

  if (header.alg !== 'RS256') {
    throw new Error(`Unsupported Firebase token algorithm: ${String(header.alg || 'none')}`);
  }
  if (!header.kid || !certs[header.kid]) {
    throw new Error('Unknown Firebase signing key ID (kid).');
  }

  const signingInput = `${headerB64}.${payloadB64}`;
  const signature = base64UrlDecodeToBuffer(sigB64);
  const verifier = crypto.createVerify('RSA-SHA256');
  verifier.update(signingInput);
  verifier.end();
  const isSignatureValid = verifier.verify(certs[header.kid], signature);
  if (!isSignatureValid) {
    throw new Error('Invalid Firebase ID token signature.');
  }

  const expectedIssuer = `https://securetoken.google.com/${projectId}`;
  const aud = String(payload.aud || '');
  const iss = String(payload.iss || '');
  const sub = String(payload.sub || '').trim();
  const exp = Number(payload.exp || 0);
  const iat = Number(payload.iat || 0);
  const authTime = Number(payload.auth_time || iat || 0);

  if (aud !== projectId) {
    throw new Error('Firebase ID token audience mismatch.');
  }
  if (iss !== expectedIssuer) {
    throw new Error('Firebase ID token issuer mismatch.');
  }
  if (!sub || sub.length > 128) {
    throw new Error('Firebase ID token subject (uid) is missing or invalid.');
  }
  if (!Number.isFinite(exp) || exp <= nowEpochSeconds - 60) {
    throw new Error('Firebase ID token has expired. Please sign in again.');
  }
  if (!Number.isFinite(iat) || iat > nowEpochSeconds + 300) {
    throw new Error('Firebase ID token issued-at timestamp is invalid.');
  }
  if (authTime > nowEpochSeconds + 300) {
    throw new Error('Firebase ID token auth_time timestamp is invalid.');
  }

  const firebaseClaims =
    payload.firebase && typeof payload.firebase === 'object'
      ? (payload.firebase as { sign_in_provider?: string })
      : {};

  return {
    uid: sub,
    email: typeof payload.email === 'string' ? payload.email.trim().toLowerCase() : '',
    emailVerified: payload.email_verified === true,
    phoneNumber: typeof payload.phone_number === 'string' ? payload.phone_number.trim() : '',
    name: typeof payload.name === 'string' ? payload.name.trim() : '',
    picture: typeof payload.picture === 'string' ? payload.picture.trim() : '',
    signInProvider: String(firebaseClaims.sign_in_provider || 'firebase'),
    authTime,
    issuedAt: iat,
    expiresAt: exp,
  };
}

export async function verifyFirebaseIdToken(idToken: string, projectIdOverride?: string): Promise<VerifiedFirebaseToken> {
  const projectId = (projectIdOverride || loadFirebaseProjectId()).trim();
  const certs = await fetchGoogleSecureTokenCerts(false);
  try {
    return verifyFirebaseJwtWithCerts(idToken, projectId, certs);
  } catch (err) {
    // Handle Google key rotation transparently by refreshing certs once on unknown kid
    if (err instanceof Error && err.message.includes('Unknown Firebase signing key ID')) {
      const freshCerts = await fetchGoogleSecureTokenCerts(true);
      return verifyFirebaseJwtWithCerts(idToken, projectId, freshCerts);
    }
    throw err;
  }
}
