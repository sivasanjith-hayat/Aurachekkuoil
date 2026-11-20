import test from 'node:test';
import assert from 'node:assert/strict';
import {
  EXPECTED_ORDERS_SQL_COLUMNS,
  runAdminOrdersDiagnostic,
  type SupabaseOrdersQueryLogEntry,
} from './ordersDiagnostics';

const SAMPLE_OK_LOG: SupabaseOrdersQueryLogEntry = {
  id: 'q-1',
  table: 'orders',
  operation: 'select',
  query: 'SELECT id, order_number, status, total_paise, payload_json FROM orders ORDER BY sort_order ASC',
  durationMs: 14,
  rowCount: 1,
  ok: true,
  error: null,
  executedAt: '2026-11-20T05:00:00.000Z',
};

const VALID_ORDER = {
  id: 'ord-1',
  orderNumber: 'AURA-2026-1046',
  invoiceNumber: 'ACOM202601046',
  customerId: 'cust-1',
  customerName: 'Karthik Sundaram',
  customerPhone: '+919876543210',
  address: {
    id: 'addr-1',
    customerId: 'cust-1',
    name: 'Karthik Sundaram',
    phone: '+919876543210',
    line1: '85 E Masi St',
    city: 'Madurai',
    state: 'Tamil Nadu',
    pincode: '625001',
    isDefault: true,
  },
  status: 'confirmed' as const,
  totalPaise: 83000,
  items: [
    {
      id: 'oi-1',
      productId: 'prod-coconut',
      variantId: 'prod-coconut-v1',
      batchId: 'batch-1',
      batchNumber: 'BATCH-CC-2612',
      nameEn: 'Chekku Coconut Oil',
      nameTa: 'செக்கு தேங்காய் எண்ணெய்',
      sizeLabel: '1 L',
      image: '/coconut.jpg',
      qty: 1,
      unitPricePaise: 39000,
      costPaise: 26500,
      hsnCode: '1513',
      gstPercent: 5,
      taxPaise: 1857,
    },
  ],
  events: [],
  packingChecklist: {
    rightItems: false,
    leakProofSeal: false,
    packingPhotoUrl: '',
    invoiceInside: false,
  },
  placedAt: '2026-11-19T01:34:20.264Z',
  updatedAt: '2026-11-19T01:34:20.264Z',
};

test('runAdminOrdersDiagnostic reports healthy when Supabase schema, query logs, and orders match', () => {
  const report = runAdminOrdersDiagnostic({
    databaseMode: 'supabase_postgres',
    supabaseConnected: true,
    supabaseLastError: null,
    actualSqlColumns: [...EXPECTED_ORDERS_SQL_COLUMNS],
    rawSupabaseOrderRows: [{ id: 'ord-1', order_number: 'AURA-2026-1046' }],
    rawSupabaseOrderItemRows: [{ id: 'oi-1', order_id: 'ord-1' }],
    apiOrders: [VALID_ORDER],
    queryLogs: [SAMPLE_OK_LOG],
    activeFilters: {
      statusTab: 'all',
      searchQuery: '',
      staffRole: 'Owner',
      visibleOrdersCount: 1,
    },
  });

  assert.equal(report.status, 'healthy');
  assert.equal(report.schemaComparison.missingSqlColumns.length, 0);
  assert.equal(report.rowAnomalies.length, 0);
  assert.equal(report.counts.failedOrdersQueries, 0);
});

test('runAdminOrdersDiagnostic flags missing SQL columns, snake_case mismatches, and query errors', () => {
  const report = runAdminOrdersDiagnostic({
    databaseMode: 'supabase_postgres',
    supabaseConnected: true,
    supabaseLastError: null,
    actualSqlColumns: ['id', 'order_number', 'status'],
    rawSupabaseOrderRows: [{ id: 'ord-raw', order_number: 'AURA-RAW-1', total_paise: 50000 }],
    rawSupabaseOrderItemRows: [],
    apiOrders: [{ id: 'ord-raw', order_number: 'AURA-RAW-1', total_paise: 50000 }],
    queryLogs: [
      {
        ...SAMPLE_OK_LOG,
        id: 'q-err',
        ok: false,
        error: 'permission denied for table orders',
        rowCount: 0,
      },
    ],
    activeFilters: {
      statusTab: 'all',
      searchQuery: '',
      staffRole: 'Owner',
      visibleOrdersCount: 0,
    },
  });

  assert.equal(report.status, 'error');
  assert.ok(report.schemaComparison.missingSqlColumns.includes('payload_json'));
  assert.ok(report.findings.some((f) => f.code === 'SQL_SCHEMA_MISMATCH'));
  assert.ok(report.findings.some((f) => f.code === 'ENTITY_CASING_MISMATCH'));
  assert.ok(report.findings.some((f) => f.code === 'ORDERS_QUERY_ERRORS'));
});

test('runAdminOrdersDiagnostic identifies active UI filters hiding orders and empty-item ₹0 anomalies', () => {
  const emptyOrder = { ...VALID_ORDER, id: 'ord-2', orderNumber: 'AURA-2026-1047', totalPaise: 0, items: [] };
  const report = runAdminOrdersDiagnostic({
    databaseMode: 'supabase_postgres',
    supabaseConnected: true,
    supabaseLastError: null,
    actualSqlColumns: [...EXPECTED_ORDERS_SQL_COLUMNS],
    rawSupabaseOrderRows: [{ id: 'ord-2' }],
    rawSupabaseOrderItemRows: [],
    apiOrders: [emptyOrder],
    queryLogs: [SAMPLE_OK_LOG],
    activeFilters: {
      statusTab: 'delivered',
      searchQuery: '',
      staffRole: 'Owner',
      visibleOrdersCount: 0,
    },
  });

  assert.equal(report.status, 'warning');
  assert.ok(report.findings.some((f) => f.code === 'UI_FILTER_HIDES_ORDERS'));
  assert.ok(report.findings.some((f) => f.code === 'ORDER_DATA_ANOMALIES'));
  assert.equal(report.rowAnomalies.length, 2);
});

test('runAdminOrdersDiagnostic verifies Admin SELECT RLS policy on public.orders', () => {
  const missingRls = runAdminOrdersDiagnostic({
    databaseMode: 'supabase_postgres',
    supabaseConnected: true,
    supabaseLastError: null,
    actualSqlColumns: [...EXPECTED_ORDERS_SQL_COLUMNS],
    rlsPolicies: [],
    rawSupabaseOrderRows: [{ id: 'ord-1' }],
    rawSupabaseOrderItemRows: [{ id: 'oi-1' }],
    apiOrders: [VALID_ORDER],
    queryLogs: [SAMPLE_OK_LOG],
    activeFilters: { statusTab: 'all', searchQuery: '', staffRole: 'Owner', visibleOrdersCount: 1 },
  });
  assert.equal(missingRls.status, 'error');
  assert.ok(missingRls.findings.some((f) => f.code === 'RLS_MISSING_ADMIN_SELECT_POLICY'));

  const withRls = runAdminOrdersDiagnostic({
    databaseMode: 'supabase_postgres',
    supabaseConnected: true,
    supabaseLastError: null,
    actualSqlColumns: [...EXPECTED_ORDERS_SQL_COLUMNS],
    rlsPolicies: [
      { policyName: 'admin_select_orders', cmd: 'SELECT', roles: ['authenticated', 'service_role'], qual: 'true' },
    ],
    rawSupabaseOrderRows: [{ id: 'ord-1' }],
    rawSupabaseOrderItemRows: [{ id: 'oi-1' }],
    apiOrders: [VALID_ORDER],
    queryLogs: [SAMPLE_OK_LOG],
    activeFilters: { statusTab: 'all', searchQuery: '', staffRole: 'Owner', visibleOrdersCount: 1 },
  });
  assert.equal(withRls.status, 'healthy');
  assert.ok(withRls.findings.some((f) => f.code === 'RLS_ADMIN_SELECT_OK'));
});

