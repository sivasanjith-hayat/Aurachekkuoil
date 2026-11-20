import test from 'node:test';
import assert from 'node:assert/strict';
import {
  getOrderStatusBadge,
  matchesOrderStatusFilter,
  summarizeOrderPipeline,
} from './orderStatusBadge';

test('getOrderStatusBadge maps all pipeline stages to distinct color-coded badges', () => {
  const pending = getOrderStatusBadge('pending_payment');
  assert.equal(pending.stage, 'pending');
  assert.equal(pending.label, 'Pending');
  assert.equal(pending.subLabel, 'Payment');
  assert.ok(pending.badgeClass.includes('bg-amber-100'));

  const processingConfirmed = getOrderStatusBadge('confirmed');
  assert.equal(processingConfirmed.stage, 'processing');
  assert.equal(processingConfirmed.label, 'Processing');
  assert.equal(processingConfirmed.subLabel, 'Confirmed');
  assert.ok(processingConfirmed.badgeClass.includes('bg-blue-100'));

  const processingPacked = getOrderStatusBadge('packed');
  assert.equal(processingPacked.stage, 'processing');
  assert.equal(processingPacked.subLabel, 'Packed');
  assert.ok(processingPacked.badgeClass.includes('bg-blue-100'));

  const shipped = getOrderStatusBadge('shipped');
  assert.equal(shipped.stage, 'shipped');
  assert.equal(shipped.label, 'Shipped');
  assert.ok(shipped.badgeClass.includes('bg-violet-100'));

  const delivered = getOrderStatusBadge('delivered');
  assert.equal(delivered.stage, 'delivered');
  assert.equal(delivered.label, 'Delivered');
  assert.ok(delivered.badgeClass.includes('bg-emerald-100'));

  const cancelled = getOrderStatusBadge('cancelled');
  assert.equal(cancelled.stage, 'cancelled');
  assert.ok(cancelled.badgeClass.includes('bg-rose-100'));

  const failed = getOrderStatusBadge('failed_delivery');
  assert.equal(failed.stage, 'exception');
  assert.ok(failed.badgeClass.includes('bg-orange-100'));
});

test('matchesOrderStatusFilter supports both pipeline group aliases and exact OrderStatus values', () => {
  assert.equal(matchesOrderStatusFilter('pending_payment', 'pending'), true);
  assert.equal(matchesOrderStatusFilter('cod_pending_otp', 'pending'), true);
  assert.equal(matchesOrderStatusFilter('confirmed', 'processing'), true);
  assert.equal(matchesOrderStatusFilter('packed', 'processing'), true);
  assert.equal(matchesOrderStatusFilter('confirmed', 'confirmed'), true);
  assert.equal(matchesOrderStatusFilter('packed', 'confirmed'), false);
  assert.equal(matchesOrderStatusFilter('out_for_delivery', 'shipped'), true);
  assert.equal(matchesOrderStatusFilter('delivered', 'delivered'), true);
  assert.equal(matchesOrderStatusFilter('rto', 'failed_delivery'), true);
  assert.equal(matchesOrderStatusFilter('cancelled', 'cancelled'), true);
  assert.equal(matchesOrderStatusFilter('confirmed', 'all'), true);
});

test('summarizeOrderPipeline counts orders accurately across pipeline stages', () => {
  const counts = summarizeOrderPipeline([
    { status: 'pending_payment' },
    { status: 'confirmed' },
    { status: 'packed' },
    { status: 'shipped' },
    { status: 'out_for_delivery' },
    { status: 'delivered' },
    { status: 'cancelled' },
    { status: 'failed_delivery' },
  ]);

  assert.deepEqual(counts, {
    total: 8,
    pending: 1,
    processing: 2,
    shipped: 2,
    delivered: 1,
    exception: 1,
    cancelled: 1,
  });
});
