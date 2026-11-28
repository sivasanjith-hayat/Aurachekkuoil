import test from 'node:test';
import assert from 'node:assert/strict';
import {
  evaluateDatabaseInstance,
  summarizeBackendHealth,
  verifySupabaseConnectivityAndOrdersWrite,
  type SupabaseDiagnosticsAdapter,
} from './supabaseDiagnostics';

test('verifySupabaseConnectivityAndOrdersWrite reports reachable when ping, instance check, API heartbeat, and writes pass', async () => {
  const nowUtc = new Date().toISOString();
  const adapter: SupabaseDiagnosticsAdapter = {
    pingConnectivity: async () => ({
      reachable: true,
      mode: 'supabase_postgres',
      projectRef: 'tephtuujjqezokvvxjlu',
      expectedProjectRef: 'tephtuujjqezokvvxjlu',
      databaseName: 'postgres',
      serverNowUtc: nowUtc,
      latencyMs: 18,
      apiHeartbeat: {
        ok: true,
        endpointHost: 'tephtuujjqezokvvxjlu.supabase.co',
        httpStatus: 200,
        latencyMs: 31,
        checkedAt: nowUtc,
        error: null,
      },
      tableCounts: { orders: 4, customers: 3, customer_carts: 1, products: 9, customer_sessions: 2 },
      error: null,
    }),
    runOrdersTableSanityWrite: async () => ({
      ok: true,
      orderId: 'diag-sanity-1',
      orderNumber: 'DIAG-SANITY-1',
      inserted: true,
      readBackVerified: true,
      cleanedUp: true,
      durationMs: 42,
      checkedAt: nowUtc,
      error: null,
    }),
    runAuthenticatedCartSessionDiagnostic: async () => ({
      ok: true,
      sessionIdMasked: 'sha256:9f8e7d6c...1a2b',
      customerId: 'diag-cart-sess-1',
      table: 'public.customer_carts',
      sessionCreated: true,
      sessionVerified: true,
      cartWritten: true,
      cartReadBackVerified: true,
      rehydratedAcrossSession: true,
      cleanedUp: true,
      writtenItemCount: 2,
      readBackItemCount: 2,
      durationMs: 55,
      checkedAt: nowUtc,
      error: null,
    }),
  };

  const report = await verifySupabaseConnectivityAndOrdersWrite(adapter, {
    includeWriteTest: true,
    includeCartSessionTest: true,
    heartbeatSeq: 7,
  });
  assert.equal(report.health, 'reachable');
  assert.equal(report.reachable, true);
  assert.equal(report.heartbeatSeq, 7);
  assert.equal(report.instance.isExpectedInstance, true);
  assert.equal(report.instance.isLocalFallback, false);
  assert.equal(report.instance.isStaleCache, false);
  assert.equal(report.apiHeartbeat?.ok, true);
  assert.equal(report.ordersWriteCheck?.ok, true);
  assert.equal(report.cartSessionCheck?.ok, true);
  assert.equal(report.cartSessionCheck?.rehydratedAcrossSession, true);
  assert.equal(report.cartSessionCheck?.cleanedUp, true);
  assert.equal(report.tableCounts?.orders, 4);
});

test('evaluateDatabaseInstance flags local sqlite fallback and wrong projectRef as degraded', async () => {
  const localCheck = evaluateDatabaseInstance({
    mode: 'sqlite_fallback',
    projectRef: 'tephtuujjqezokvvxjlu',
    expectedProjectRef: 'tephtuujjqezokvvxjlu',
    databaseName: 'local.sqlite',
    serverNowUtc: new Date().toISOString(),
    reachable: true,
  });
  assert.equal(localCheck.isLocalFallback, true);
  assert.equal(localCheck.isExpectedInstance, false);
  assert.equal(summarizeBackendHealth({ reachable: true, instance: localCheck }), 'degraded');

  const wrongRefCheck = evaluateDatabaseInstance({
    mode: 'supabase_postgres',
    projectRef: 'wrongprojectref12345',
    expectedProjectRef: 'tephtuujjqezokvvxjlu',
    databaseName: 'postgres',
    serverNowUtc: new Date().toISOString(),
    reachable: true,
  });
  assert.equal(wrongRefCheck.isLocalFallback, false);
  assert.equal(wrongRefCheck.isExpectedInstance, false);
  assert.match(wrongRefCheck.reason, /unexpected project/i);
  assert.equal(summarizeBackendHealth({ reachable: true, instance: wrongRefCheck }), 'degraded');
});

test('verifySupabaseConnectivityAndOrdersWrite reports degraded when read ping succeeds but orders write fails', async () => {
  const nowUtc = new Date().toISOString();
  const adapter: SupabaseDiagnosticsAdapter = {
    pingConnectivity: async () => ({
      reachable: true,
      mode: 'supabase_postgres',
      projectRef: 'tephtuujjqezokvvxjlu',
      expectedProjectRef: 'tephtuujjqezokvvxjlu',
      databaseName: 'postgres',
      serverNowUtc: nowUtc,
      latencyMs: 22,
      tableCounts: { orders: 4, customers: 3, customer_carts: 0, products: 9 },
      error: null,
    }),
    runOrdersTableSanityWrite: async () => ({
      ok: false,
      orderId: 'diag-sanity-2',
      orderNumber: 'DIAG-SANITY-2',
      inserted: false,
      readBackVerified: false,
      cleanedUp: false,
      durationMs: 12,
      checkedAt: nowUtc,
      error: 'permission denied for table orders',
    }),
  };

  const report = await verifySupabaseConnectivityAndOrdersWrite(adapter, { includeWriteTest: true });
  assert.equal(report.health, 'degraded');
  assert.equal(report.reachable, true);
  assert.equal(report.ordersWriteCheck?.ok, false);
  assert.match(String(report.error), /permission denied/);
});

test('verifySupabaseConnectivityAndOrdersWrite reports unreachable when Supabase ping fails', async () => {
  const adapter: SupabaseDiagnosticsAdapter = {
    pingConnectivity: async () => {
      throw new Error('connect ETIMEDOUT');
    },
    runOrdersTableSanityWrite: async () => {
      throw new Error('should not be called');
    },
  };

  const report = await verifySupabaseConnectivityAndOrdersWrite(adapter, { includeWriteTest: true });
  assert.equal(report.health, 'unreachable');
  assert.equal(report.reachable, false);
  assert.equal(report.instance.isExpectedInstance, false);
  assert.equal(report.readCheck.ok, false);
  assert.match(String(report.error), /ETIMEDOUT/);
  assert.equal(summarizeBackendHealth({ reachable: false }), 'unreachable');
});
