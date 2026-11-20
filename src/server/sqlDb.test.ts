import test from 'node:test';
import assert from 'node:assert/strict';
import { createSeedDatabase } from './seedData';
import {
  getSqlTableStats,
  hasSqlSeededData,
  initSqlSchema,
  loadAuraDatabaseFromSql,
  openSqlDatabase,
  saveAuraDatabaseToSql,
} from './sqlDb';

test('SQL database initializes normalized relational tables and round-trips AuraDatabase with foreign keys', () => {
  const sqlite = openSqlDatabase(':memory:');
  try {
    initSqlSchema(sqlite);
    assert.equal(hasSqlSeededData(sqlite), false);

    const seed = createSeedDatabase();
    saveAuraDatabaseToSql(sqlite, { ...seed, cleanMigrationV2: true });
    assert.equal(hasSqlSeededData(sqlite), true);

    const stats = getSqlTableStats(sqlite);
    assert.equal(stats.products, 9);
    assert.equal(stats.product_variants, 12);
    assert.ok(stats.batches >= 12);
    assert.equal(stats.orders, 0);

    const loaded = loadAuraDatabaseFromSql(sqlite);
    assert.ok(loaded);
    assert.equal(loaded.products.length, 9);
    assert.equal(loaded.products[0].variants.length, seed.products[0].variants.length);
    assert.equal(loaded.settings.businessName, 'Aura Chekku Oil Mill');
  } finally {
    sqlite.close();
  }
});

test('SQL database persists new direct orders, order_items, and customers across reloads', () => {
  const sqlite = openSqlDatabase(':memory:');
  try {
    initSqlSchema(sqlite);
    const state = createSeedDatabase();

    state.customers.unshift({
      id: 'cust-sql-1',
      uid: 'uid-sql-1',
      name: 'Meenakshi Sundaram',
      phone: '+919876543210',
      email: 'meenakshi@example.com',
      language: 'en',
      group: 'Regular',
      walletPaise: 0,
      auraPoints: 89,
      referralCode: 'AURAMEEN89',
      totalOrders: 1,
      totalSpentPaise: 39000,
      failedCodCount: 0,
      codAllowed: false,
      marketingConsent: true,
      blocked: false,
      notes: 'SQL customer',
      city: 'Madurai',
      pincode: '625001',
      createdAt: '2026-11-19T00:00:00.000Z',
    });

    state.orders.unshift({
      id: 'ord-sql-1',
      orderNumber: 'AURA-2026-2001',
      invoiceNumber: 'INV-AURA-2026-2001',
      customerId: 'cust-sql-1',
      uid: 'uid-sql-1',
      customerName: 'Meenakshi Sundaram',
      customerPhone: '+919876543210',
      customerEmail: 'meenakshi@example.com',
      address: {
        id: 'addr-sql-1',
        customerId: 'cust-sql-1',
        name: 'Meenakshi Sundaram',
        phone: '+919876543210',
        line1: '12 West Tower St',
        city: 'Madurai',
        state: 'Tamil Nadu',
        pincode: '625001',
        isDefault: true,
      },
      isInsideMadurai: true,
      delhiveryZone: 'Madurai Local',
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
      courierName: 'Madurai Local Mill Delivery (FREE)',
      notes: '',
      packingChecklist: { rightItems: false, leakProofSeal: false, packingPhotoUrl: '', invoiceInside: false },
      items: [
        {
          id: 'oi-sql-1',
          productId: state.products[0].id,
          variantId: state.products[0].variants[0].id,
          batchId: state.batches[0].id,
          batchNumber: state.batches[0].batchNumber,
          nameEn: state.products[0].nameEn,
          nameTa: state.products[0].nameTa,
          sizeLabel: state.products[0].variants[0].sizeLabel,
          image: state.products[0].images[0],
          qty: 1,
          unitPricePaise: 39000,
          costPaise: 25000,
          hsnCode: '1513',
          gstPercent: 5,
          taxPaise: 1857,
        },
      ],
      events: [],
      placedAt: '2026-11-19T00:00:00.000Z',
      updatedAt: '2026-11-19T00:00:00.000Z',
    });

    saveAuraDatabaseToSql(sqlite, { ...state, cleanMigrationV2: true });

    // Query relational SQL tables directly to verify foreign-key linkage
    const joined = sqlite
      .prepare(
        `SELECT o.order_number, o.payment_method, o.payment_status, c.name AS cust_name, oi.qty, oi.unit_price_paise
         FROM orders o
         JOIN customers c ON c.id = o.customer_id
         JOIN order_items oi ON oi.order_id = o.id
         WHERE o.order_number = ?`
      )
      .get('AURA-2026-2001') as {
      order_number: string;
      payment_method: string;
      payment_status: string;
      cust_name: string;
      qty: number;
      unit_price_paise: number;
    };

    assert.equal(joined.order_number, 'AURA-2026-2001');
    assert.equal(joined.payment_method, 'direct');
    assert.equal(joined.payment_status, 'none');
    assert.equal(joined.cust_name, 'Meenakshi Sundaram');
    assert.equal(joined.qty, 1);
    assert.equal(joined.unit_price_paise, 39000);

    const reloaded = loadAuraDatabaseFromSql(sqlite);
    assert.ok(reloaded);
    assert.equal(reloaded.orders.length, 1);
    assert.equal(reloaded.orders[0].items.length, 1);
    assert.equal(reloaded.customers[0].name, 'Meenakshi Sundaram');
  } finally {
    sqlite.close();
  }
});
