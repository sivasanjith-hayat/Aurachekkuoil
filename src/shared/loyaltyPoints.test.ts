import test from 'node:test';
import assert from 'node:assert/strict';
import {
  calculateOrderEarnedPoints,
  computeLoyaltySummary,
  isOrderEligibleForLoyalty,
  resolveLoyaltyTier,
} from './loyaltyPoints.ts';
import type { Order } from './types.ts';

function makeOrder(overrides: Partial<Order> = {}): Order {
  return {
    id: overrides.id || 'ord-1',
    orderNumber: overrides.orderNumber || 'AURA-2026-1001',
    invoiceNumber: overrides.invoiceNumber || 'INV-2026-1001',
    customerId: 'cust-1',
    customerName: 'Meenakshi',
    customerPhone: '+919944163620',
    address: {
      id: 'addr-1',
      customerId: 'cust-1',
      name: 'Meenakshi',
      phone: '+919944163620',
      line1: '85 East Masi St',
      city: 'Madurai',
      state: 'Tamil Nadu',
      pincode: '625001',
      isDefault: true,
    },
    status: overrides.status || 'delivered',
    paymentStatus: 'paid',
    paymentMethod: 'direct',
    subtotalPaise: overrides.totalPaise ?? 125000,
    comboDiscountPaise: 0,
    couponDiscountPaise: 0,
    walletUsedPaise: 0,
    pointsUsed: 0,
    pointsDiscountPaise: 0,
    shippingPaise: 0,
    codFeePaise: 0,
    taxableValuePaise: overrides.totalPaise ?? 125000,
    taxPaise: 0,
    roundOffPaise: 0,
    totalPaise: overrides.totalPaise ?? 125000,
    source: 'whatsapp',
    notes: '',
    packingChecklist: {
      rightItems: true,
      leakProofSeal: true,
      packingPhotoUrl: '',
      invoiceInside: true,
    },
    items: overrides.items || [
      {
        id: 'oi-1',
        productId: 'prod-1',
        variantId: 'var-1',
        batchId: 'b-1',
        batchNumber: 'B01',
        nameEn: 'Chekku Groundnut Oil',
        nameTa: 'செக்கு கடலை எண்ணெய்',
        sizeLabel: '1 L',
        image: '',
        qty: 2,
        unitPricePaise: 34000,
        costPaise: 24000,
        hsnCode: '1508',
        gstPercent: 5,
        taxPaise: 0,
      },
    ],
    events: [],
    placedAt: overrides.placedAt || '2026-11-20T10:00:00.000Z',
    updatedAt: overrides.updatedAt || '2026-11-20T10:00:00.000Z',
  };
}

test('calculateOrderEarnedPoints awards 1 point per Rs 10 (1000 paise) for qualifying orders', () => {
  assert.equal(calculateOrderEarnedPoints({ status: 'delivered', totalPaise: 125000 }), 125);
  assert.equal(calculateOrderEarnedPoints({ status: 'confirmed', totalPaise: 34900 }), 34);
  assert.equal(calculateOrderEarnedPoints({ status: 'delivered', totalPaise: 999 }), 0);
});

test('cancelled, refunded, and returned orders do not earn loyalty points', () => {
  assert.equal(isOrderEligibleForLoyalty({ status: 'cancelled' }), false);
  assert.equal(isOrderEligibleForLoyalty({ status: 'refunded' }), false);
  assert.equal(isOrderEligibleForLoyalty({ status: 'returned' }), false);
  assert.equal(isOrderEligibleForLoyalty({ status: 'rto' }), false);
  assert.equal(calculateOrderEarnedPoints({ status: 'cancelled', totalPaise: 250000 }), 0);
  assert.equal(calculateOrderEarnedPoints({ status: 'refunded', totalPaise: 180000 }), 0);
});

test('resolveLoyaltyTier maps point ranges to tiers cleanly', () => {
  assert.equal(resolveLoyaltyTier(0).currentTier.id, 'seedling');
  assert.equal(resolveLoyaltyTier(99).currentTier.id, 'seedling');
  assert.equal(resolveLoyaltyTier(100).currentTier.id, 'pure_member');
  assert.equal(resolveLoyaltyTier(300).currentTier.id, 'chekku_patron');
  assert.equal(resolveLoyaltyTier(700).currentTier.id, 'madurai_gold');
  assert.equal(resolveLoyaltyTier(1500).nextTier, null);
});

test('computeLoyaltySummary aggregates purchase history, excludes cancelled orders, and computes progress bar percent', () => {
  const orders = [
    makeOrder({ id: 'o1', orderNumber: 'AURA-1001', totalPaise: 150000, status: 'delivered', placedAt: '2026-11-01T08:00:00.000Z' }),
    makeOrder({ id: 'o2', orderNumber: 'AURA-1002', totalPaise: 50000, status: 'confirmed', placedAt: '2026-11-15T08:00:00.000Z' }),
    makeOrder({ id: 'o3', orderNumber: 'AURA-1003', totalPaise: 90000, status: 'cancelled', placedAt: '2026-11-18T08:00:00.000Z' }),
  ];

  const summary = computeLoyaltySummary(orders, { accountPoints: 180 });
  assert.equal(summary.earnedFromHistory, 200);
  assert.equal(summary.redeemablePoints, 180);
  assert.equal(summary.lifetimePoints, 200);
  assert.equal(summary.redeemableValuePaise, 18000);
  assert.equal(summary.eligibleOrderCount, 2);
  assert.equal(summary.totalOrderCount, 3);
  assert.equal(summary.currentTier.id, 'pure_member');
  assert.equal(summary.nextTier?.id, 'chekku_patron');
  assert.equal(summary.tierProgressPercent, 50); // 200 is halfway from 100 to 300
  assert.equal(summary.pointsToNextTier, 100);
  assert.equal(summary.orderBreakdown[0].orderNumber, 'AURA-1003');
  assert.equal(summary.orderBreakdown[0].eligible, false);
  assert.equal(summary.orderBreakdown[0].pointsEarned, 0);
});

test('computeLoyaltySummary handles empty order history cleanly', () => {
  const summary = computeLoyaltySummary([], { accountPoints: 0 });
  assert.equal(summary.earnedFromHistory, 0);
  assert.equal(summary.lifetimePoints, 0);
  assert.equal(summary.currentTier.id, 'seedling');
  assert.equal(summary.nextTier?.id, 'pure_member');
  assert.equal(summary.tierProgressPercent, 0);
  assert.equal(summary.overallProgressPercent, 0);
  assert.equal(summary.pointsToNextTier, 100);
});

test('computeLoyaltySummary caps progress at 100% for top Madurai Gold tier', () => {
  const orders = [
    makeOrder({ id: 'o1', totalPaise: 850000, status: 'delivered' }),
  ];
  const summary = computeLoyaltySummary(orders);
  assert.equal(summary.earnedFromHistory, 850);
  assert.equal(summary.currentTier.id, 'madurai_gold');
  assert.equal(summary.nextTier, null);
  assert.equal(summary.tierProgressPercent, 100);
  assert.equal(summary.overallProgressPercent, 100);
  assert.equal(summary.pointsToNextTier, 0);
});
