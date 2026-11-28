import test from 'node:test';
import assert from 'node:assert/strict';
import {
  STORAGE_SYNC_KEYS,
  clearLocalSyncSnapshot,
  readLocalSyncSnapshot,
  reconcileLocalAndSupabaseState,
  selectActiveOrder,
  writeLocalSyncSnapshot,
  type StorageLike,
} from './stateSync';
import type { Order } from './types';

function createMemoryStorage(): StorageLike {
  const map = new Map<string, string>();
  return {
    getItem: (k) => (map.has(k) ? map.get(k)! : null),
    setItem: (k, v) => {
      map.set(k, String(v));
    },
    removeItem: (k) => {
      map.delete(k);
    },
  };
}

function makeOrder(overrides: Partial<Order> = {}): Order {
  return {
    id: overrides.id || 'ord-1',
    orderNumber: overrides.orderNumber || 'AURA-2026-2001',
    invoiceNumber: 'INV-2026-2001',
    customerId: 'cust-1',
    customerName: 'Test Buyer',
    customerPhone: '+919876543210',
    customerEmail: 'buyer@example.com',
    address: {
      id: 'addr-1',
      customerId: 'cust-1',
      name: 'Test Buyer',
      phone: '+919876543210',
      line1: '12 West Masi St',
      city: 'Madurai',
      state: 'Tamil Nadu',
      pincode: '625001',
      isDefault: true,
    },
    items: [],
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
    paymentMethod: 'direct',
    paymentStatus: 'none',
    status: overrides.status || 'confirmed',
    source: 'website',
    notes: '',
    packingChecklist: {
      rightItems: false,
      leakProofSeal: false,
      packingPhotoUrl: '',
      invoiceInside: false,
    },
    events: [],
    placedAt: overrides.placedAt || '2026-11-21T10:00:00.000Z',
    updatedAt: overrides.updatedAt || '2026-11-21T10:00:00.000Z',
    ...overrides,
  };
}

test('writeLocalSyncSnapshot and readLocalSyncSnapshot round-trip cart, activeOrder, and pending flag', () => {
  const storage = createMemoryStorage();
  const order = makeOrder({ id: 'ord-10', orderNumber: 'AURA-2026-1010', status: 'packed' });

  writeLocalSyncSnapshot(storage, {
    version: 1,
    cart: [{ productId: 'prod-coconut', variantId: 'var-coconut-1l', qty: 2 }],
    appliedCoupon: 'first10',
    activeOrder: order,
    activeOrderNumber: order.orderNumber,
    orders: [order],
    pendingCartSync: true,
    lastLocalWriteAt: 1700000000000,
    lastSupabaseSyncAt: '2026-11-21T10:00:00.000Z',
  });

  const restored = readLocalSyncSnapshot(storage);
  assert.equal(restored.cart.length, 1);
  assert.equal(restored.cart[0].qty, 2);
  assert.equal(restored.appliedCoupon, 'FIRST10');
  assert.equal(restored.activeOrder?.orderNumber, 'AURA-2026-1010');
  assert.equal(restored.activeOrder?.status, 'packed');
  assert.equal(restored.pendingCartSync, true);
  assert.equal(storage.getItem(STORAGE_SYNC_KEYS.pendingCartSync), '1');

  clearLocalSyncSnapshot(storage);
  const cleared = readLocalSyncSnapshot(storage);
  assert.equal(cleared.cart.length, 0);
  assert.equal(cleared.activeOrder, null);
});

test('reconcileLocalAndSupabaseState rehydrates authoritative cart and upgrades activeOrder from Supabase', () => {
  const staleLocalOrder = makeOrder({ id: 'ord-55', orderNumber: 'AURA-2026-1055', status: 'confirmed' });
  const freshSupabaseOrder = makeOrder({ id: 'ord-55', orderNumber: 'AURA-2026-1055', status: 'shipped' });

  const reconciled = reconcileLocalAndSupabaseState(
    {
      version: 1,
      cart: [],
      appliedCoupon: '',
      activeOrder: staleLocalOrder,
      activeOrderNumber: staleLocalOrder.orderNumber,
      orders: [staleLocalOrder],
      pendingCartSync: false,
      lastLocalWriteAt: 0,
      lastSupabaseSyncAt: null,
    },
    {
      authenticated: true,
      cartLines: [{ productId: 'prod-gingelly', variantId: 'var-gingelly-1l', qty: 3 }],
      appliedCoupon: 'AURA50',
      orders: [freshSupabaseOrder],
      syncedAt: '2026-11-21T12:00:00.000Z',
    }
  );

  assert.equal(reconciled.shouldPushCartToSupabase, false);
  assert.equal(reconciled.cart.length, 1);
  assert.equal(reconciled.cart[0].qty, 3);
  assert.equal(reconciled.appliedCoupon, 'AURA50');
  assert.equal(reconciled.activeOrder?.status, 'shipped');
  assert.equal(reconciled.activeOrderNumber, 'AURA-2026-1055');
});

test('reconcileLocalAndSupabaseState preserves offline-queued local cart mutations for Supabase flush', () => {
  const reconciled = reconcileLocalAndSupabaseState(
    {
      version: 1,
      cart: [{ productId: 'prod-groundnut', variantId: 'var-groundnut-1l', qty: 2 }],
      appliedCoupon: 'MILL10',
      activeOrder: null,
      activeOrderNumber: null,
      orders: [],
      pendingCartSync: true,
      lastLocalWriteAt: Date.now(),
      lastSupabaseSyncAt: null,
    },
    {
      authenticated: false,
      cartLines: [],
      appliedCoupon: '',
      orders: [],
      syncedAt: '2026-11-21T12:05:00.000Z',
    }
  );

  assert.equal(reconciled.shouldPushCartToSupabase, true);
  assert.equal(reconciled.cart.length, 1);
  assert.equal(reconciled.cart[0].variantId, 'var-groundnut-1l');
  assert.equal(reconciled.appliedCoupon, 'MILL10');
});

test('selectActiveOrder prefers active non-terminal orders over older delivered orders', () => {
  const delivered = makeOrder({
    id: 'ord-old',
    orderNumber: 'AURA-2026-1001',
    status: 'delivered',
    placedAt: '2026-11-20T10:00:00.000Z',
  });
  const inProgress = makeOrder({
    id: 'ord-new',
    orderNumber: 'AURA-2026-1002',
    status: 'out_for_delivery',
    placedAt: '2026-11-21T10:00:00.000Z',
  });

  const active = selectActiveOrder([delivered, inProgress]);
  assert.equal(active?.orderNumber, 'AURA-2026-1002');
});
