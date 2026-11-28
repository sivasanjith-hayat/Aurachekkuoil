import test from 'node:test';
import assert from 'node:assert/strict';
import {
  filterOrdersForCustomer,
  matchCustomerAccount,
  mergeCartLines,
  sanitizeCartLines,
  upsertCustomerAddress,
} from './accountPersistence.ts';
import type { Address, Customer, Order } from './types.ts';

function makeCustomer(overrides: Partial<Customer>): Customer {
  return {
    id: 'cust-1',
    name: 'Test Customer',
    phone: '',
    email: '',
    language: 'en',
    group: 'Regular',
    walletPaise: 0,
    auraPoints: 50,
    referralCode: 'AURA1234',
    totalOrders: 0,
    totalSpentPaise: 0,
    failedCodCount: 0,
    codAllowed: true,
    marketingConsent: true,
    blocked: false,
    notes: '',
    city: 'Madurai',
    pincode: '625001',
    createdAt: '2026-11-21T00:00:00.000Z',
    ...overrides,
  };
}

function makeOrder(overrides: Partial<Order>): Order {
  return {
    id: 'ord-1',
    orderNumber: 'AURA-2026-1050',
    invoiceNumber: 'INV-01050',
    customerId: 'cust-1',
    customerName: 'Test Customer',
    customerPhone: '',
    customerEmail: '',
    address: {
      id: 'addr-1',
      customerId: 'cust-1',
      name: 'Test Customer',
      phone: '+919876543210',
      line1: '12 Main St',
      city: 'Madurai',
      state: 'Tamil Nadu',
      pincode: '625001',
      isDefault: true,
    },
    status: 'confirmed',
    paymentStatus: 'none',
    paymentMethod: 'direct',
    subtotalPaise: 39000,
    comboDiscountPaise: 0,
    couponDiscountPaise: 0,
    walletUsedPaise: 0,
    pointsUsed: 0,
    pointsDiscountPaise: 0,
    shippingPaise: 0,
    codFeePaise: 0,
    taxableValuePaise: 37143,
    taxPaise: 1857,
    roundOffPaise: 0,
    totalPaise: 39000,
    source: 'website',
    notes: '',
    packingChecklist: { rightItems: false, leakProofSeal: false, packingPhotoUrl: '', invoiceInside: false },
    items: [],
    events: [],
    placedAt: '2026-11-21T01:00:00.000Z',
    updatedAt: '2026-11-21T01:00:00.000Z',
    ...overrides,
  };
}

test('sanitizeCartLines filters invalid quantities and deduplicates variants', () => {
  const cleaned = sanitizeCartLines([
    { productId: 'prod-coconut', variantId: 'v1', qty: 1 },
    { productId: 'prod-coconut', variantId: 'v1', qty: 2, subscribeDays: 30 },
    { productId: 'prod-sesame', variantId: 'v2', qty: 0 },
    { productId: '', variantId: 'v3', qty: 1 },
  ]);
  assert.equal(cleaned.length, 1);
  assert.equal(cleaned[0].qty, 3);
  assert.equal(cleaned[0].subscribeDays, 30);
});

test('mergeCartLines preserves guest cart items when signing into a brand-new account and merges without doubling on reload', () => {
  const guestCart = [{ productId: 'prod-coconut', variantId: 'v1', qty: 2 }];
  // Brand-new account has empty server cart -> keeps guest cart
  assert.deepEqual(mergeCartLines([], guestCart), guestCart);

  // Returning account has v1(1) + v2(1) on server and v1(2) + v3(1) locally
  const merged = mergeCartLines(
    [
      { productId: 'prod-coconut', variantId: 'v1', qty: 1 },
      { productId: 'prod-sesame', variantId: 'v2', qty: 1 },
    ],
    [
      { productId: 'prod-coconut', variantId: 'v1', qty: 2 },
      { productId: 'prod-groundnut', variantId: 'v3', qty: 1 },
    ]
  );
  assert.equal(merged.length, 3);
  assert.equal(merged.find((m) => m.variantId === 'v1')?.qty, 2);
  assert.equal(merged.find((m) => m.variantId === 'v2')?.qty, 1);
  assert.equal(merged.find((m) => m.variantId === 'v3')?.qty, 1);
});

test('matchCustomerAccount never matches empty phone or empty email across unrelated new accounts', () => {
  const c1 = makeCustomer({ id: 'cust-fb-aaa', uid: 'uid-aaa', email: 'alice@example.com', phone: '' });
  const c2 = makeCustomer({ id: 'cust-fb-bbb', uid: 'uid-bbb', email: 'bob@example.com', phone: '' });

  // New user Charlie with empty phone should NOT match Alice or Bob
  const notFound = matchCustomerAccount([c1, c2], { uid: 'uid-charlie', email: 'charlie@example.com', phone: '' });
  assert.equal(notFound, undefined);

  // Matches Bob by email regardless of case
  const foundBob = matchCustomerAccount([c1, c2], { email: 'BOB@example.com' });
  assert.equal(foundBob?.id, 'cust-fb-bbb');
});

test('filterOrdersForCustomer retrieves new-account orders by uid/email without leaking empty-phone orders', () => {
  const alice = makeCustomer({ id: 'cust-fb-alice', uid: 'uid-alice', email: 'alice@example.com', phone: '' });
  const ordAliceByUid = makeOrder({
    id: 'ord-a1',
    customerId: 'cust-different',
    uid: 'uid-alice',
    customerEmail: 'alice@example.com',
    customerPhone: '+919876543210',
    placedAt: '2026-11-21T02:00:00.000Z',
  });
  const ordOtherEmptyPhone = makeOrder({
    id: 'ord-other',
    customerId: 'cust-fb-bob',
    uid: 'uid-bob',
    customerEmail: 'bob@example.com',
    customerPhone: '',
    placedAt: '2026-11-21T03:00:00.000Z',
  });

  const matched = filterOrdersForCustomer([ordOtherEmptyPhone, ordAliceByUid], alice);
  assert.deepEqual(matched.map((o) => o.id), ['ord-a1']);
});

test('upsertCustomerAddress saves checkout delivery address and deduplicates identical street+pincode', () => {
  const initial: Address[] = [];
  const first = upsertCustomerAddress(initial, 'cust-new', {
    name: 'Ananya',
    phone: '+919876543210',
    line1: '14 Cathedral Road',
    city: 'Chennai',
    state: 'Tamil Nadu',
    pincode: '600001',
  });
  assert.equal(first.inserted, true);
  assert.equal(first.addresses.length, 1);
  assert.equal(first.savedAddress.isDefault, true);

  const dup = upsertCustomerAddress(first.addresses, 'cust-new', {
    name: 'Ananya S',
    phone: '+919876543210',
    line1: '14   cathedral road ',
    city: 'Chennai',
    state: 'Tamil Nadu',
    pincode: '600001',
  });
  assert.equal(dup.inserted, false);
  assert.equal(dup.addresses.length, 1);
  assert.equal(dup.savedAddress.name, 'Ananya S');
});
