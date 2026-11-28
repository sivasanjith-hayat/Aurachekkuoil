import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'fs';
import path from 'path';
import { createSeedDatabase } from './seedData';
import {
  SupabaseStorageManager,
  buildNormalizedSqlRows,
  getSupabaseConfig,
  reconstructAuraDatabaseFromRows,
} from './supabaseDb';

test('getSupabaseConfig resolves project ref, PostgreSQL mode, API mode, and safe fallback', () => {
  const fallback = getSupabaseConfig({
    SUPABASE_PROJECT_REF: 'tephtuujjqezokvvxjlu',
    SUPABASE_URL: 'https://tephtuujjqezokvvxjlu.supabase.co',
    SUPABASE_DB_URL: 'MY_SUPABASE_POSTGRES_URL',
    SUPABASE_SERVICE_ROLE_KEY: 'MY_SUPABASE_SERVICE_ROLE_KEY',
  });
  assert.equal(fallback.mode, 'sqlite_fallback');
  assert.equal(fallback.projectRef, 'tephtuujjqezokvvxjlu');
  assert.equal(fallback.url, 'https://tephtuujjqezokvvxjlu.supabase.co');

  const pgMode = getSupabaseConfig({
    SUPABASE_PROJECT_REF: 'tephtuujjqezokvvxjlu',
    SUPABASE_DB_URL: 'postgresql://postgres.tephtuujjqezokvvxjlu:secret@aws-0-ap-south-1.pooler.supabase.com:6543/postgres',
  });
  assert.equal(pgMode.mode, 'supabase_postgres');

  const apiMode = getSupabaseConfig({
    SUPABASE_URL: 'https://tephtuujjqezokvvxjlu.supabase.co',
    SUPABASE_SERVICE_ROLE_KEY: 'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.realkey',
  });
  assert.equal(apiMode.mode, 'supabase_api');
});

test('supabase/schema.sql defines streamlined normalized PostgreSQL tables without legacy logistics/claims/tickets bloat', () => {
  const schemaPath = path.resolve(process.cwd(), 'supabase', 'schema.sql');
  const sql = fs.readFileSync(schemaPath, 'utf-8');
  const expectedTables = [
    'products',
    'product_variants',
    'batches',
    'customers',
    'addresses',
    'orders',
    'order_items',
    'stock_movements',
    'stock_reservations',
    'reviews',
    'subscriptions',
    'wholesale_enquiries',
    'contact_enquiries',
    'newsletter_subscribers',
    'stock_alerts',
    'staff_users',
    'audit_logs',
    'notifications',
    'kv_store',
  ];
  for (const t of expectedTables) {
    assert.ok(sql.includes(`CREATE TABLE IF NOT EXISTS ${t}`), `Missing table ${t} in supabase/schema.sql`);
    assert.ok(sql.includes(`ALTER TABLE ${t} ENABLE ROW LEVEL SECURITY`), `Missing RLS on ${t}`);
  }
  assert.ok(!sql.includes('CREATE TABLE IF NOT EXISTS shipments'), 'shipments table should be removed');
  assert.ok(!sql.includes('CREATE TABLE IF NOT EXISTS claims'), 'claims table should be removed');
  assert.ok(!sql.includes('CREATE TABLE IF NOT EXISTS tickets'), 'tickets table should be removed');
  assert.ok(sql.includes('REFERENCES products(id) ON DELETE CASCADE'));
  assert.ok(sql.includes('REFERENCES orders(id) ON DELETE CASCADE'));
  assert.ok(sql.includes('CREATE POLICY admin_select_orders'), 'Missing admin_select_orders RLS policy');
  assert.ok(sql.includes('CREATE POLICY admin_select_order_items'), 'Missing admin_select_order_items RLS policy');
  assert.ok(sql.includes('CREATE POLICY customer_select_own_orders'), 'Missing customer_select_own_orders RLS policy');
});

test('buildNormalizedSqlRows and reconstructAuraDatabaseFromRows round-trip AuraDatabase losslessly', () => {
  const seed = createSeedDatabase();
  const rows = buildNormalizedSqlRows({ ...seed, cleanMigrationV2: true });
  assert.equal(rows.products.length, 9);
  assert.equal(rows.product_variants.length, 12);
  assert.equal(rows.kv_store.length, 6);

  const rebuilt = reconstructAuraDatabaseFromRows(rows);
  assert.ok(rebuilt);
  assert.equal(rebuilt.products.length, 9);
  assert.equal(rebuilt.products[0].variants.length, seed.products[0].variants.length);
  assert.equal(rebuilt.settings.businessName, 'Aura Chekku Oil Mill');
  assert.equal(rebuilt.shippingRule.freeAbovePaise, 0);
});

test('reconstructAuraDatabaseFromRows safely hydrates orders even with partial payload_json from Supabase Table Editor', () => {
  const seed = createSeedDatabase();
  const rows = buildNormalizedSqlRows({ ...seed, cleanMigrationV2: true });
  rows.orders.push({
    id: 'ord-manual-sql-1',
    order_number: 'AURA-2026-9999',
    customer_id: 'cust-1',
    customer_name: 'Meenakshi Sundaram',
    customer_phone: '+919876543210',
    status: 'confirmed',
    total_paise: 54000,
    placed_at: '2026-11-20T05:00:00.000Z',
    sort_order: 0,
    payload_json: {},
  });
  const rebuilt = reconstructAuraDatabaseFromRows(rows);
  assert.ok(rebuilt);
  assert.equal(rebuilt.orders.length, 1);
  assert.equal(rebuilt.orders[0].orderNumber, 'AURA-2026-9999');
  assert.equal(rebuilt.orders[0].customerName, 'Meenakshi Sundaram');
  assert.equal(rebuilt.orders[0].totalPaise, 54000);
  assert.equal(rebuilt.orders[0].address.city, 'Madurai');
  assert.deepEqual(rebuilt.orders[0].items, []);
});

test('orders table columns stay 1-to-1 aligned across supabase/schema.sql, buildNormalizedSqlRows, and ordersDiagnostics', async () => {
  const { EXPECTED_ORDERS_SQL_COLUMNS } = await import('../shared/ordersDiagnostics');
  const schemaPath = path.resolve(process.cwd(), 'supabase', 'schema.sql');
  const sql = fs.readFileSync(schemaPath, 'utf-8');
  const ordersBlockMatch = sql.match(/CREATE TABLE IF NOT EXISTS orders\s*\(([\s\S]*?)\);/);
  assert.ok(ordersBlockMatch, 'Could not locate CREATE TABLE orders in supabase/schema.sql');
  const schemaCols = ordersBlockMatch[1]
    .split('\n')
    .map((line) => line.trim())
    .filter((line) => line && !line.startsWith('--'))
    .map((line) => line.split(/\s+/)[0]);

  assert.deepEqual(schemaCols, [...EXPECTED_ORDERS_SQL_COLUMNS]);

  const seed = createSeedDatabase();
  const sampleOrder = {
    id: 'ord-schema-check',
    orderNumber: 'AURA-2026-9001',
    invoiceNumber: 'INV-AURA-2026-9001',
    customerId: 'cust-1',
    customerName: 'Schema Check',
    customerEmail: 'check@example.com',
    customerPhone: '+919999999999',
    address: {
      id: 'addr-1',
      customerId: 'cust-1',
      name: 'Schema Check',
      phone: '+919999999999',
      line1: '10 Mill Road',
      city: 'Madurai',
      state: 'Tamil Nadu',
      pincode: '625001',
      isDefault: true,
    },
    status: 'confirmed' as const,
    paymentStatus: 'none' as const,
    paymentMethod: 'direct' as const,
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
    source: 'website' as const,
    notes: '',
    awbNumber: 'DLV123456',
    courierName: 'Delhivery',
    packingChecklist: { rightItems: false, leakProofSeal: false, packingPhotoUrl: '', invoiceInside: false },
    items: [],
    events: [],
    placedAt: '2026-11-20T05:00:00.000Z',
    updatedAt: '2026-11-20T05:00:00.000Z',
  };
  const rows = buildNormalizedSqlRows({ ...seed, orders: [sampleOrder], cleanMigrationV2: true });
  assert.deepEqual(Object.keys(rows.orders[0]), [...EXPECTED_ORDERS_SQL_COLUMNS]);
});

test('getSupabaseConfig resolves POSTGRES_URL and DATABASE_URL aliases and persistOrderTransactionDirect never fakes success when disconnected', async () => {
  const fromPostgresUrl = getSupabaseConfig({
    POSTGRES_URL: 'postgresql://postgres:secret@aws-0-ap-south-1.pooler.supabase.com:6543/postgres',
  });
  assert.equal(fromPostgresUrl.mode, 'supabase_postgres');

  const disconnectedMgr = new SupabaseStorageManager({
    SUPABASE_PROJECT_REF: 'tephtuujjqezokvvxjlu',
    SUPABASE_DB_URL: '',
    DATABASE_URL: '',
    POSTGRES_URL: '',
    SUPABASE_SERVICE_ROLE_KEY: '',
  });
  assert.equal(disconnectedMgr.config.mode, 'sqlite_fallback');

  const txResult = await disconnectedMgr.persistOrderTransactionDirect({
    order: {
      id: 'ord-offline-guard',
      orderNumber: 'AURA-2026-9998',
      invoiceNumber: 'INV-AURA-2026-9998',
      customerId: 'cust-1',
      customerName: 'Offline Guard',
      customerPhone: '+919876543210',
      address: {
        id: 'addr-1',
        customerId: 'cust-1',
        name: 'Offline Guard',
        phone: '+919876543210',
        line1: '10 Mill Road',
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
      placedAt: '2026-11-22T00:00:00.000Z',
      updatedAt: '2026-11-22T00:00:00.000Z',
    },
    customer: {
      id: 'cust-1',
      name: 'Offline Guard',
      phone: '+919876543210',
      email: '',
      language: 'en',
      group: 'Regular',
      walletPaise: 0,
      auraPoints: 0,
      referralCode: 'AURA1234',
      totalOrders: 1,
      totalSpentPaise: 39000,
      failedCodCount: 0,
      codAllowed: true,
      marketingConsent: true,
      blocked: false,
      notes: '',
      city: 'Madurai',
      pincode: '625001',
      createdAt: '2026-11-22T00:00:00.000Z',
    },
  });

  assert.equal(txResult.ok, false);
  assert.equal(txResult.verifiedInSupabase, false);
  assert.ok(txResult.error && txResult.error.includes('Supabase PostgreSQL is not configured'));
});

test('Vercel Supabase env aliases, flushPendingWrites, and vercel.json headers/functions are configured', async () => {
  const vercelCfg = getSupabaseConfig({
    NEXT_PUBLIC_SUPABASE_URL: 'https://tephtuujjqezokvvxjlu.supabase.co',
    POSTGRES_URL_NON_POOLING: 'postgresql://postgres:secret@db.tephtuujjqezokvvxjlu.supabase.co:5432/postgres',
  });
  assert.equal(vercelCfg.mode, 'supabase_postgres');
  assert.equal(vercelCfg.url, 'https://tephtuujjqezokvvxjlu.supabase.co');

  const mgr = new SupabaseStorageManager({ VERCEL: '1' });
  await mgr.flushPendingWrites();
  assert.equal(mgr.hasPendingWrites(), false);

  const vercelJson = JSON.parse(fs.readFileSync(path.resolve(process.cwd(), 'vercel.json'), 'utf-8'));
  assert.equal(vercelJson.functions?.['api/index.js']?.maxDuration, 30);
  assert.equal(
    vercelJson.functions?.['api/index.js']?.includeFiles,
    '{supabase/schema.sql,firebase-applet-config.json}',
  );
  assert.ok(Array.isArray(vercelJson.headers) && vercelJson.headers.length >= 3);
  assert.ok(vercelJson.rewrites?.some((r: { source: string; destination: string }) => r.source === '/api/(.*)' && r.destination === '/api'));
});



