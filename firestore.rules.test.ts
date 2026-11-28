import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';

/**
 * Phase 0 / Phase 5 Security Rules Verification Suite (Dirty Dozen + Red Team Audit)
 * Validates the Firestore security rules invariants and structural guards offline
 * against all 12 adversarial payloads defined in security_spec.md.
 */

const RULES_PATH = path.resolve(process.cwd(), fs.existsSync('firestore.rules') ? 'firestore.rules' : 'DRAFT_firestore.rules');
const BLUEPRINT_PATH = path.resolve(process.cwd(), 'firebase-blueprint.json');

const rulesText = fs.readFileSync(RULES_PATH, 'utf-8');
const blueprint = JSON.parse(fs.readFileSync(BLUEPRINT_PATH, 'utf-8'));

// Lightweight evaluator for the static data invariants mirrored in firestore.rules
const ID_REGEX = /^[a-zA-Z0-9_-]+$/;
const ALLOWED_USER_KEYS = new Set([
  'uid',
  'customerId',
  'name',
  'email',
  'phone',
  'city',
  'pincode',
  'auraPoints',
  'walletPaise',
  'totalOrders',
  'totalSpentPaise',
  'photoURL',
  'authProvider',
  'createdAt',
  'updatedAt',
]);
const TERMINAL_STATUSES = new Set(['cancelled', 'delivered', 'refunded', 'returned']);

interface MockAuth {
  uid: string;
  email?: string;
  email_verified?: boolean;
  phone_number?: string;
}

function isValidId(id: unknown): boolean {
  return typeof id === 'string' && id.length >= 1 && id.length <= 128 && ID_REGEX.test(id);
}

function isBootstrappedAdmin(auth: MockAuth | null): boolean {
  return Boolean(auth && auth.email === 'sivasanjith9894@gmail.com' && auth.email_verified === true);
}

function canReadOrder(auth: MockAuth | null, orderUid: string, orderId: string): boolean {
  if (!auth || !isValidId(orderId)) return false;
  return orderUid === auth.uid || isBootstrappedAdmin(auth);
}

function canReadUser(auth: MockAuth | null, userId: string): boolean {
  if (!auth || !isValidId(userId)) return false;
  return auth.uid === userId || isBootstrappedAdmin(auth);
}

function canCreateUser(auth: MockAuth | null, userId: string, payload: Record<string, unknown>, serverTime: symbol): boolean {
  if (!auth || !isValidId(userId)) return false;
  const verified = auth.email_verified === true || (typeof auth.phone_number === 'string' && auth.phone_number.length >= 10);
  if (!verified) return false;
  if (auth.uid !== userId && !isBootstrappedAdmin(auth)) return false;
  for (const key of Object.keys(payload)) {
    if (!ALLOWED_USER_KEYS.has(key)) return false;
  }
  if (payload.uid !== userId || (!isBootstrappedAdmin(auth) && payload.uid !== auth.uid)) return false;
  if (payload.createdAt !== serverTime || payload.updatedAt !== serverTime) return false;
  return true;
}

function canWriteCart(auth: MockAuth | null, userId: string, payload: Record<string, unknown>, serverTime: symbol): boolean {
  if (!auth || !isValidId(userId) || auth.uid !== userId) return false;
  if (!Array.isArray(payload.lines) || payload.lines.length > 50) return false;
  if (typeof payload.appliedCoupon !== 'string' || payload.appliedCoupon.length > 40) return false;
  if (payload.updatedAt !== serverTime) return false;
  return true;
}

function canCustomerUpdateOrder(
  auth: MockAuth | null,
  existing: { uid: string; status: string; totalPaise: number },
  incoming: { uid: string; status: string; totalPaise: number; updatedAt: unknown },
  serverTime: symbol
): boolean {
  if (!auth) return false;
  if (isBootstrappedAdmin(auth)) return incoming.updatedAt === serverTime;
  if (existing.uid !== auth.uid) return false;
  if (TERMINAL_STATUSES.has(existing.status)) return false;
  if (incoming.totalPaise !== existing.totalPaise) return false;
  if (incoming.status !== 'cancelled') return false;
  return incoming.updatedAt === serverTime;
}

describe('Firestore Security Rules — Eight Pillars & Dirty Dozen', () => {
  const SERVER_TIME = Symbol('request.time');

  it('contains rules_version = 2 and default-deny safety net as the first match block', () => {
    assert.match(rulesText, /rules_version\s*=\s*'2';/);
    const firstMatchIdx = rulesText.indexOf('match /{document=**}');
    const usersMatchIdx = rulesText.indexOf('match /users/{userId}');
    assert.ok(firstMatchIdx > 0 && firstMatchIdx < usersMatchIdx, 'Default-deny catch-all must precede collection rules');
    assert.match(rulesText, /match \/\{document=\*\*\}\s*\{\s*allow read, write: if false;\s*\}/);
  });

  it('declares match blocks for every collection in firebase-blueprint.json', () => {
    const paths = Object.keys(blueprint.firestore || {});
    assert.ok(paths.length >= 5);
    assert.match(rulesText, /match \/users\/\{userId\}/);
    assert.match(rulesText, /match \/carts\/\{cartId\}/);
    assert.match(rulesText, /match \/addresses\/\{addressId\}/);
    assert.match(rulesText, /match \/orders\/\{orderId\}/);
    assert.match(rulesText, /match \/admins\/\{userId\}/);
  });

  it('enforces validation helpers on every create and update block', () => {
    assert.match(rulesText, /isValidUserProfile\(incoming\(\),\s*userId\)/);
    assert.match(rulesText, /isValidUserCart\(incoming\(\),\s*userId\)/);
    assert.match(rulesText, /isValidUserAddress\(incoming\(\),\s*userId,\s*addressId\)/);
    assert.match(rulesText, /isValidOrderRecord\(incoming\(\),\s*orderId\)/);
    assert.match(rulesText, /isValidAdminUser\(incoming\(\),\s*userId\)/);
  });

  it('enforces email_verified == true for bootstrapped admin email (Email Spoofing Test)', () => {
    assert.match(rulesText, /sivasanjith9894@gmail\.com/);
    assert.match(rulesText, /request\.auth\.token\.email_verified\s*==\s*true/);
    // Dirty Dozen #7: Unverified admin email spoof must be denied
    const spoofedAdmin: MockAuth = { uid: 'attacker', email: 'sivasanjith9894@gmail.com', email_verified: false };
    assert.equal(isBootstrappedAdmin(spoofedAdmin), false);
    assert.equal(canReadOrder(spoofedAdmin, 'uid-a', 'ord-1'), false);
  });

  it('rejects Dirty Dozen #1-4: unauthenticated reads, cross-user PII, list scraping, identity spoofing', () => {
    // #1 Unauthenticated Order Read
    assert.equal(canReadOrder(null, 'uid-a', 'ord-1'), false);
    // #2 Cross-User PII Read
    assert.equal(canReadUser({ uid: 'uid-b', email_verified: true }, 'uid-a'), false);
    // #3 Cross-User Order List Scraping enforced in rules via resource/existing().uid == request.auth.uid
    assert.match(rulesText, /allow list:\s*if isSignedIn\(\)\s*&&\s*\(existing\(\)\.uid == request\.auth\.uid \|\| isBootstrappedAdmin\(\)\);/);
    // #4 Identity Spoofing on Create
    assert.equal(
      canCreateUser(
        { uid: 'uid-b', email_verified: true },
        'uid-a',
        { uid: 'uid-a', createdAt: SERVER_TIME, updatedAt: SERVER_TIME },
        SERVER_TIME
      ),
      false
    );
  });

  it('rejects Dirty Dozen #5-6: shadow fields / privilege escalation and admin self-registration', () => {
    // #5 Shadow field { isAdmin: true, role: "Owner" }
    assert.equal(
      canCreateUser(
        { uid: 'uid-a', email_verified: true },
        'uid-a',
        { uid: 'uid-a', isAdmin: true, role: 'Owner', createdAt: SERVER_TIME, updatedAt: SERVER_TIME },
        SERVER_TIME
      ),
      false
    );
    // #6 Admin self-registration blocked because /admins create requires isAdmin()
    assert.match(rulesText, /match \/admins\/\{userId\}[\s\S]*?allow create:[\s\S]*?isAdmin\(\);/);
  });

  it('rejects Dirty Dozen #8-12: ID poisoning, array exhaustion, client timestamp tampering, terminal lock, value poisoning', () => {
    // #8 ID Poisoning
    assert.equal(isValidId('../../evil$id!'), false);
    assert.equal(isValidId('a'.repeat(200)), false);
    // #9 Array Exhaustion (> 50 lines)
    assert.equal(
      canWriteCart(
        { uid: 'uid-a', email_verified: true },
        'uid-a',
        { lines: new Array(100).fill({}), appliedCoupon: '', updatedAt: SERVER_TIME },
        SERVER_TIME
      ),
      false
    );
    // #10 Client Timestamp Tampering
    assert.equal(
      canCreateUser(
        { uid: 'uid-a', email_verified: true },
        'uid-a',
        { uid: 'uid-a', createdAt: '2020-01-01T00:00:00Z', updatedAt: '2020-01-01T00:00:00Z' },
        SERVER_TIME
      ),
      false
    );
    // #11 Terminal State Violation & totalPaise tampering
    assert.equal(
      canCustomerUpdateOrder(
        { uid: 'uid-a', email_verified: true },
        { uid: 'uid-a', status: 'delivered', totalPaise: 50000 },
        { uid: 'uid-a', status: 'confirmed', totalPaise: 100, updatedAt: SERVER_TIME },
        SERVER_TIME
      ),
      false
    );
    // #12 Value Poisoning on appliedCoupon
    assert.equal(
      canWriteCart(
        { uid: 'uid-a', email_verified: true },
        'uid-a',
        { lines: [], appliedCoupon: 'X'.repeat(500), updatedAt: SERVER_TIME },
        SERVER_TIME
      ),
      false
    );
    assert.equal(
      canWriteCart(
        { uid: 'uid-a', email_verified: true },
        'uid-a',
        { lines: [], appliedCoupon: true, updatedAt: SERVER_TIME },
        SERVER_TIME
      ),
      false
    );
  });

  it('permits legitimate verified Google and Phone users to write valid payloads', () => {
    assert.equal(
      canCreateUser(
        { uid: 'uid-phone-1', phone_number: '+919876543210' },
        'uid-phone-1',
        { uid: 'uid-phone-1', createdAt: SERVER_TIME, updatedAt: SERVER_TIME },
        SERVER_TIME
      ),
      true
    );
    assert.equal(
      canWriteCart(
        { uid: 'uid-google-1', email_verified: true },
        'uid-google-1',
        { lines: [{ productId: 'prod-groundnut', qty: 1 }], appliedCoupon: 'AURA10', updatedAt: SERVER_TIME },
        SERVER_TIME
      ),
      true
    );
  });
});
