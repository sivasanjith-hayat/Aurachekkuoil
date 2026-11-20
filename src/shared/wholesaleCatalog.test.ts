import test from 'node:test';
import assert from 'node:assert/strict';
import {
  WHOLESALE_BROCHURE_URL,
  WHOLESALE_CATALOG_SKUS,
  calculateWholesaleEstimate,
} from './wholesaleCatalog';

test('wholesale catalog includes all 12 official 2026-27 brochure SKUs and asset link', () => {
  assert.equal(WHOLESALE_CATALOG_SKUS.length, 12);
  assert.equal(WHOLESALE_BROCHURE_URL, '/assets/aistudio/AURA_Wholesale_Catalog_3d5ffc74.pdf');

  const codes = WHOLESALE_CATALOG_SKUS.map((s) => s.code);
  assert.deepEqual(codes, [
    'AU-101',
    'AU-102',
    'AU-103',
    'AU-104',
    'AU-105',
    'AU-106',
    'AU-201',
    'AU-202',
    'AU-203',
    'AU-204',
    'AU-205',
    'AU-206',
  ]);
});

test('calculateWholesaleEstimate computes exact case totals across bottle, set, and pc units', () => {
  const est = calculateWholesaleEstimate({
    'AU-101': 1, // 12 bottles @ 350 = 4,200
    'AU-201': 2, // 2 cases * 12 sets = 24 sets @ 110 = 2,640
    'AU-205': 1, // 24 pcs @ 65 = 1,560
    'AU-103': -3, // ignored invalid negative qty
  });

  assert.equal(est.totalCases, 4);
  assert.equal(est.totalUnits, 60);
  assert.equal(est.subtotalInr, 8400);
  assert.equal(est.lines.length, 3);
  assert.ok(est.summaryText.includes('AU-101 Chekku Coconut Oil'));
  assert.ok(est.summaryText.includes('₹4,200'));
});
