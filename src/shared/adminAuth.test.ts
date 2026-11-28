import test from 'node:test';
import assert from 'node:assert/strict';
import {
  ADMIN_CSRF_HEADER_VALUE,
  buildActiveInstanceInfo,
  describeUserAgent,
  evaluateSingleInstanceLock,
  isAdminSessionExpired,
  isCsrfSafeAdminMutation,
  usernamesMatch,
  validateAdminCredentialsInput,
} from './adminAuth.ts';

test('evaluateSingleInstanceLock strictly enforces 1 active admin instance at a time', () => {
  const now = Date.parse('2026-11-22T12:00:00.000Z');
  const future = '2026-11-22T20:00:00.000Z';
  const past = '2026-11-22T11:00:00.000Z';

  // No active session -> allow
  assert.equal(
    evaluateSingleInstanceLock({
      activeTokenHash: null,
      activeExpiresAt: null,
      nowMs: now,
    }),
    'allow'
  );

  // Expired previous session -> allow
  assert.equal(
    evaluateSingleInstanceLock({
      activeTokenHash: 'hash-old',
      activeExpiresAt: past,
      nowMs: now,
    }),
    'allow'
  );

  // Active session held by another browser without forceTakeover -> conflict
  assert.equal(
    evaluateSingleInstanceLock({
      activeTokenHash: 'hash-browser-1',
      activeExpiresAt: future,
      callerTokenHash: 'hash-browser-2',
      forceTakeover: false,
      nowMs: now,
    }),
    'conflict'
  );

  // Active session held by same caller -> allow
  assert.equal(
    evaluateSingleInstanceLock({
      activeTokenHash: 'hash-browser-1',
      activeExpiresAt: future,
      callerTokenHash: 'hash-browser-1',
      forceTakeover: false,
      nowMs: now,
    }),
    'allow'
  );

  // Active session held by another browser WITH forceTakeover -> replace (revokes old)
  assert.equal(
    evaluateSingleInstanceLock({
      activeTokenHash: 'hash-browser-1',
      activeExpiresAt: future,
      callerTokenHash: null,
      forceTakeover: true,
      nowMs: now,
    }),
    'replace'
  );
});

test('validateAdminCredentialsInput and usernamesMatch enforce clean credentials', () => {
  assert.equal(usernamesMatch('Aurasanjith', 'aurasanjith'), true);
  assert.equal(usernamesMatch('Aurasanjith', 'otheruser'), false);
  assert.equal(validateAdminCredentialsInput('ab', '123456').ok, false);
  assert.equal(validateAdminCredentialsInput('Aurasanjith', '123').ok, false);
  assert.equal(validateAdminCredentialsInput('Aurasanjith', 'StrongPass#1').ok, true);
});

test('buildActiveInstanceInfo and isAdminSessionExpired summarize active lock cleanly', () => {
  const now = Date.parse('2026-11-22T12:00:00.000Z');
  assert.equal(isAdminSessionExpired(null, now), true);
  assert.equal(isAdminSessionExpired('2026-11-22T13:00:00.000Z', now), false);

  const info = buildActiveInstanceInfo(
    {
      activeSessionTokenHash: 'hash-abc',
      activeSessionId: 'ADM-1234567890',
      activeSessionDevice: 'Chrome on Android',
      activeSessionStartedAt: '2026-11-22T11:30:00.000Z',
      activeSessionLastSeenAt: '2026-11-22T11:59:00.000Z',
      activeSessionExpiresAt: '2026-11-22T23:30:00.000Z',
    },
    now
  );
  assert.equal(info.active, true);
  assert.equal(info.deviceLabel, 'Chrome on Android');
  assert.equal(info.sessionIdMasked, 'ADM-12…7890');

  const expiredInfo = buildActiveInstanceInfo(
    {
      activeSessionTokenHash: 'hash-abc',
      activeSessionId: 'ADM-1234567890',
      activeSessionDevice: 'Chrome on Android',
      activeSessionStartedAt: '2026-11-22T01:00:00.000Z',
      activeSessionLastSeenAt: '2026-11-22T02:00:00.000Z',
      activeSessionExpiresAt: '2026-11-22T09:00:00.000Z',
    },
    now
  );
  assert.equal(expiredInfo.active, false);
});

test('describeUserAgent and isCsrfSafeAdminMutation protect cookie-authenticated mutations', () => {
  assert.equal(
    describeUserAgent('Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) AppleWebKit/605.1.15 Version/17.0 Mobile/15E148 Safari/604.1'),
    'Safari on iOS'
  );
  assert.equal(
    isCsrfSafeAdminMutation({ method: 'GET', hasBearerToken: false }),
    true
  );
  assert.equal(
    isCsrfSafeAdminMutation({ method: 'POST', hasBearerToken: true }),
    true
  );
  assert.equal(
    isCsrfSafeAdminMutation({
      method: 'POST',
      hasBearerToken: false,
      xRequestedWith: ADMIN_CSRF_HEADER_VALUE,
    }),
    true
  );
  assert.equal(
    isCsrfSafeAdminMutation({
      method: 'POST',
      hasBearerToken: false,
      origin: 'https://aura-chekku-oil-mill.vercel.app',
      host: 'aura-chekku-oil-mill.vercel.app',
    }),
    true
  );
  assert.equal(
    isCsrfSafeAdminMutation({
      method: 'POST',
      hasBearerToken: false,
      origin: 'https://evil.example',
      host: 'aura-chekku-oil-mill.vercel.app',
    }),
    false
  );
});
