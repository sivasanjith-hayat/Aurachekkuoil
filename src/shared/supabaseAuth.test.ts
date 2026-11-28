import test from 'node:test';
import assert from 'node:assert/strict';
import {
  buildCookieHeaderValue,
  buildGuestCartCustomerId,
  extractBearerToken,
  isGuestCartCustomerId,
  isValidEmail,
  parseCookieHeader,
  sanitizeCustomerForClient,
  validateSignupInput,
} from './supabaseAuth';

test('parseCookieHeader extracts multiple encoded cookies safely', () => {
  const parsed = parseCookieHeader('aura_guest_id=g_abc123; aura_session=tok%2Bxyz%3D1; empty=');
  assert.equal(parsed.aura_guest_id, 'g_abc123');
  assert.equal(parsed.aura_session, 'tok+xyz=1');
  assert.equal(parsed.empty, '');
  assert.deepEqual(parseCookieHeader(undefined), {});
});

test('extractBearerToken parses valid bearer tokens and ignores short or invalid headers', () => {
  assert.equal(extractBearerToken('Bearer abcdef1234567890xyz'), 'abcdef1234567890xyz');
  assert.equal(extractBearerToken('bearer short'), null);
  assert.equal(extractBearerToken('Basic dXNlcjpwYXNz'), null);
  assert.equal(extractBearerToken(undefined), null);
});

test('validateSignupInput enforces valid email, password length, and optional +91 phone', () => {
  const badEmail = validateSignupInput({ email: 'not-an-email', password: 'password123' });
  assert.equal(badEmail.ok, false);

  const shortPass = validateSignupInput({ email: 'buyer@example.com', password: '123' });
  assert.equal(shortPass.ok, false);

  const badPhone = validateSignupInput({ email: 'buyer@example.com', password: 'password123', phone: '1234' });
  assert.equal(badPhone.ok, false);

  const good = validateSignupInput({
    email: '  Buyer@Example.com ',
    password: 'password123',
    name: '  Meenakshi ',
    phone: '9876543210',
  });
  assert.equal(good.ok, true);
  assert.equal(good.email, 'buyer@example.com');
  assert.equal(good.name, 'Meenakshi');
  assert.equal(good.phone, '+919876543210');
  assert.equal(isValidEmail(good.email), true);
});

test('buildGuestCartCustomerId normalizes guest keys and strips unsafe characters', () => {
  const key = buildGuestCartCustomerId('guest_123-abc/../../bad');
  assert.equal(key, 'guest:guest_123-abcbad');
  assert.equal(isGuestCartCustomerId(key), true);
  assert.equal(isGuestCartCustomerId('cust-123'), false);
});

test('buildCookieHeaderValue emits iframe-safe Partitioned SameSite=None over HTTPS and Lax on HTTP localhost', () => {
  const prodCookie = buildCookieHeaderValue('aura_session', 'secret123', { maxAgeSeconds: 3600, secure: true });
  assert.match(prodCookie, /HttpOnly/);
  assert.match(prodCookie, /SameSite=None/);
  assert.match(prodCookie, /Secure/);
  assert.match(prodCookie, /Partitioned/);

  const localCookie = buildCookieHeaderValue('aura_session', 'secret123', { maxAgeSeconds: 3600, secure: false });
  assert.match(localCookie, /HttpOnly/);
  assert.match(localCookie, /SameSite=Lax/);
  assert.doesNotMatch(localCookie, /SameSite=None/);
});

test('sanitizeCustomerForClient strips accidental passwordHash fields', () => {
  const dirty = {
    id: 'cust-1',
    name: 'Buyer',
    phone: '+919876543210',
    email: 'buyer@example.com',
    passwordHash: 'scrypt:secret',
  } as unknown as Parameters<typeof sanitizeCustomerForClient>[0];
  const clean = sanitizeCustomerForClient(dirty) as unknown as Record<string, unknown>;
  assert.equal(clean.id, 'cust-1');
  assert.equal('passwordHash' in clean, false);
});
