import test from 'node:test';
import assert from 'node:assert/strict';
import { createSeedDatabase } from '../server/seedData';
import { verifyCheckoutInventoryAndPricing } from './checkoutVerification';

test('verifyCheckoutInventoryAndPricing passes when live stock and FEFO batches cover requested qty', () => {
  const db = createSeedDatabase();
  const coconut = db.products[0];
  const variant = coconut.variants[0];

  const result = verifyCheckoutInventoryAndPricing({
    lines: [{ productId: coconut.id, variantId: variant.id, qty: 2 }],
    products: db.products,
    batches: db.batches,
    reservations: [],
    clientTotalPaise: variant.pricePaise * 2,
    serverTotalPaise: variant.pricePaise * 2,
    databaseMode: 'supabase_postgres',
  });

  assert.equal(result.ok, true);
  assert.equal(result.canSubmit, true);
  assert.equal(result.items.length, 1);
  assert.equal(result.items[0].status, 'ok');
  assert.ok(result.items[0].allocatedBatches.length >= 1);
  assert.equal(result.priceChanged, false);
  assert.equal(result.issues.length, 0);
});

test('verifyCheckoutInventoryAndPricing blocks stale checkout when live DB stock is below requested qty', () => {
  const db = createSeedDatabase();
  const coconut = db.products[0];
  const variant = coconut.variants[0];
  // Simulate another customer buying almost all stock in live DB
  variant.onHand = 1;
  db.batches.filter((b) => b.variantId === variant.id).forEach((b) => {
    b.qtyAvailable = 1;
  });

  const result = verifyCheckoutInventoryAndPricing({
    lines: [{ productId: coconut.id, variantId: variant.id, qty: 4 }],
    products: db.products,
    batches: db.batches,
    reservations: [],
    databaseMode: 'supabase_postgres',
  });

  assert.equal(result.ok, false);
  assert.equal(result.canSubmit, false);
  assert.equal(result.items[0].status, 'insufficient_stock');
  assert.equal(result.items[0].availableToOrder, 1);
  assert.ok(result.issues.some((i) => i.code === 'INSUFFICIENT_STOCK' && i.available === 1));
});

test('verifyCheckoutInventoryAndPricing honors shopper own active reservation while blocking other shoppers reservations', () => {
  const db = createSeedDatabase();
  const coconut = db.products[0];
  const variant = coconut.variants[0];
  variant.onHand = 3;
  variant.reserved = 2; // Held by THIS shopper's reservation
  db.batches.filter((b) => b.variantId === variant.id).forEach((b) => {
    b.qtyAvailable = 3;
  });

  const ownReservation = {
    id: 'resv-own-1',
    cartToken: 'cart-1',
    items: [{ variantId: variant.id, batchId: db.batches[0].id, qty: 2 }],
    expiresAt: new Date(Date.now() + 600000).toISOString(),
    status: 'active' as const,
  };

  // With shopper's own reservationId -> should succeed (3 onHand - 0 reservedByOthers = 3 >= 2)
  const ownCheck = verifyCheckoutInventoryAndPricing({
    lines: [{ productId: coconut.id, variantId: variant.id, qty: 2 }],
    products: db.products,
    batches: db.batches,
    reservations: [ownReservation],
    reservationId: 'resv-own-1',
  });
  assert.equal(ownCheck.canSubmit, true);
  assert.equal(ownCheck.items[0].reservedByOthers, 0);

  // Without reservationId (another shopper) -> only 1 available, requesting 2 must fail!
  const otherShopperCheck = verifyCheckoutInventoryAndPricing({
    lines: [{ productId: coconut.id, variantId: variant.id, qty: 2 }],
    products: db.products,
    batches: db.batches,
    reservations: [ownReservation],
  });
  assert.equal(otherShopperCheck.canSubmit, false);
  assert.equal(otherShopperCheck.items[0].availableToOrder, 1);
});

test('verifyCheckoutInventoryAndPricing flags price drift warning without blocking valid stock', () => {
  const db = createSeedDatabase();
  const coconut = db.products[0];
  const variant = coconut.variants[0];

  const result = verifyCheckoutInventoryAndPricing({
    lines: [{ productId: coconut.id, variantId: variant.id, qty: 1 }],
    products: db.products,
    batches: db.batches,
    clientTotalPaise: 35000,
    serverTotalPaise: 39000,
  });

  assert.equal(result.canSubmit, true);
  assert.equal(result.priceChanged, true);
  assert.equal(result.priceDeltaPaise, 4000);
  assert.ok(result.issues.some((i) => i.code === 'PRICE_CHANGED' && i.severity === 'warning'));
});
