export type BackendHealthLevel = 'reachable' | 'degraded' | 'unreachable';

export interface OrdersWriteSanityCheckResult {
  ok: boolean;
  orderId: string;
  orderNumber: string;
  inserted: boolean;
  readBackVerified: boolean;
  cleanedUp: boolean;
  durationMs: number;
  checkedAt: string;
  error: string | null;
}

export interface SupabaseApiHeartbeat {
  ok: boolean;
  endpointHost: string | null;
  httpStatus: number | null;
  latencyMs: number;
  checkedAt: string;
  error: string | null;
}

export interface DatabaseInstanceVerification {
  mode: string;
  databaseName: string | null;
  projectRef: string | null;
  expectedProjectRef: string | null;
  isExpectedInstance: boolean;
  isLocalFallback: boolean;
  isStaleCache: boolean;
  serverNowUtc: string | null;
  reason: string;
}

export interface AuthenticatedCartSessionCheckResult {
  ok: boolean;
  sessionIdMasked: string;
  customerId: string;
  table: string;
  sessionCreated: boolean;
  sessionVerified: boolean;
  cartWritten: boolean;
  cartReadBackVerified: boolean;
  rehydratedAcrossSession: boolean;
  cleanedUp: boolean;
  writtenItemCount: number;
  readBackItemCount: number;
  durationMs: number;
  checkedAt: string;
  error: string | null;
}

export interface SupabaseConnectivityProbe {
  reachable: boolean;
  mode: string;
  projectRef: string | null;
  expectedProjectRef?: string | null;
  databaseName?: string | null;
  serverNowUtc?: string | null;
  latencyMs: number;
  apiHeartbeat?: SupabaseApiHeartbeat | null;
  tableCounts: {
    orders: number;
    customers: number;
    customer_carts: number;
    products: number;
    customer_sessions?: number;
  } | null;
  error: string | null;
}

export interface SupabaseDiagnosticReport {
  health: BackendHealthLevel;
  reachable: boolean;
  mode: string;
  projectRef: string | null;
  latencyMs: number;
  checkedAt: string;
  heartbeatSeq?: number;
  apiHeartbeat: SupabaseApiHeartbeat | null;
  instance: DatabaseInstanceVerification;
  readCheck: {
    ok: boolean;
    latencyMs: number;
    error: string | null;
  };
  ordersWriteCheck: OrdersWriteSanityCheckResult | null;
  cartSessionCheck: AuthenticatedCartSessionCheckResult | null;
  tableCounts: SupabaseConnectivityProbe['tableCounts'];
  error: string | null;
}

export interface SupabaseDiagnosticsAdapter {
  pingConnectivity: () => Promise<SupabaseConnectivityProbe>;
  runOrdersTableSanityWrite: () => Promise<OrdersWriteSanityCheckResult>;
  runAuthenticatedCartSessionDiagnostic?: () => Promise<AuthenticatedCartSessionCheckResult>;
}

const LOCAL_OR_FALLBACK_MODES = new Set([
  'sqlite_fallback',
  'sqlite',
  'local',
  'memory',
  'offline',
  'unavailable',
  'cache',
]);

/**
 * Evaluates whether the active connection is pointed at the intended live remote
 * Supabase instance rather than a local fallback or stale cached state.
 */
export function evaluateDatabaseInstance(params: {
  mode: string;
  projectRef: string | null;
  expectedProjectRef?: string | null;
  databaseName?: string | null;
  serverNowUtc?: string | null;
  reachable: boolean;
}): DatabaseInstanceVerification {
  const normalizedMode = String(params.mode || 'unavailable').trim().toLowerCase();
  const isLocalFallback = LOCAL_OR_FALLBACK_MODES.has(normalizedMode);
  const projectRef = params.projectRef ? params.projectRef.trim() : null;
  const expectedProjectRef = params.expectedProjectRef ? params.expectedProjectRef.trim() : projectRef;
  const databaseName = params.databaseName ? params.databaseName.trim() : null;
  const serverNowUtc = params.serverNowUtc || null;

  let isStaleCache = false;
  if (params.reachable && !isLocalFallback && serverNowUtc) {
    const parsedMs = Date.parse(serverNowUtc);
    if (!Number.isFinite(parsedMs) || Math.abs(Date.now() - parsedMs) > 5 * 60 * 1000) {
      isStaleCache = true;
    }
  }

  const matchesExpectedRef =
    Boolean(projectRef) && (!expectedProjectRef || projectRef === expectedProjectRef);
  const isExpectedInstance = params.reachable && !isLocalFallback && matchesExpectedRef && !isStaleCache;

  let reason = 'Connected to verified remote Supabase instance.';
  if (!params.reachable) {
    reason = 'Supabase database instance is currently unreachable.';
  } else if (isLocalFallback) {
    reason = `App defaulted to local fallback mode (${normalizedMode}) instead of live Supabase.`;
  } else if (!projectRef) {
    reason = 'Active Supabase project reference is missing.';
  } else if (expectedProjectRef && projectRef !== expectedProjectRef) {
    reason = `Connected to unexpected project (${projectRef}); expected ${expectedProjectRef}.`;
  } else if (isStaleCache) {
    reason = 'Database heartbeat clock appears stale or out of sync.';
  }

  return {
    mode: normalizedMode,
    databaseName,
    projectRef,
    expectedProjectRef,
    isExpectedInstance,
    isLocalFallback,
    isStaleCache,
    serverNowUtc,
    reason,
  };
}

export function summarizeBackendHealth(report: {
  reachable: boolean;
  instance?: DatabaseInstanceVerification | null;
  apiHeartbeat?: SupabaseApiHeartbeat | null;
  ordersWriteCheck?: OrdersWriteSanityCheckResult | null;
  cartSessionCheck?: AuthenticatedCartSessionCheckResult | null;
}): BackendHealthLevel {
  if (!report.reachable) return 'unreachable';
  if (report.instance && (report.instance.isLocalFallback || !report.instance.isExpectedInstance || report.instance.isStaleCache)) {
    return 'degraded';
  }
  if (report.apiHeartbeat && !report.apiHeartbeat.ok) return 'degraded';
  if (report.ordersWriteCheck && !report.ordersWriteCheck.ok) return 'degraded';
  if (report.cartSessionCheck && !report.cartSessionCheck.ok) return 'degraded';
  return 'reachable';
}

/**
 * Diagnostic utility to verify active Supabase connectivity, verify the exact
 * remote database instance (anti-local / anti-stale), check Supabase API heartbeat,
 * and optionally perform live sanity writes on public.orders and public.customer_carts.
 */
export async function verifySupabaseConnectivityAndOrdersWrite(
  adapter: SupabaseDiagnosticsAdapter,
  options: {
    includeWriteTest?: boolean;
    includeCartSessionTest?: boolean;
    cachedWriteResult?: OrdersWriteSanityCheckResult | null;
    cachedCartSessionResult?: AuthenticatedCartSessionCheckResult | null;
    heartbeatSeq?: number;
  } = {}
): Promise<SupabaseDiagnosticReport> {
  const checkedAt = new Date().toISOString();
  let probe: SupabaseConnectivityProbe;

  try {
    probe = await adapter.pingConnectivity();
  } catch (err) {
    const msg = err instanceof Error ? err.message : 'Supabase connectivity probe failed';
    const failedInstance = evaluateDatabaseInstance({
      mode: 'unavailable',
      projectRef: null,
      expectedProjectRef: null,
      databaseName: null,
      serverNowUtc: null,
      reachable: false,
    });
    return {
      health: 'unreachable',
      reachable: false,
      mode: 'unavailable',
      projectRef: null,
      latencyMs: 0,
      checkedAt,
      heartbeatSeq: options.heartbeatSeq,
      apiHeartbeat: null,
      instance: failedInstance,
      readCheck: { ok: false, latencyMs: 0, error: msg },
      ordersWriteCheck: options.cachedWriteResult || null,
      cartSessionCheck: options.cachedCartSessionResult || null,
      tableCounts: null,
      error: msg,
    };
  }

  const instance = evaluateDatabaseInstance({
    mode: probe.mode,
    projectRef: probe.projectRef,
    expectedProjectRef: probe.expectedProjectRef ?? probe.projectRef,
    databaseName: probe.databaseName ?? null,
    serverNowUtc: probe.serverNowUtc ?? null,
    reachable: probe.reachable,
  });

  let ordersWriteCheck: OrdersWriteSanityCheckResult | null = options.cachedWriteResult || null;
  if (options.includeWriteTest) {
    if (!probe.reachable) {
      ordersWriteCheck = {
        ok: false,
        orderId: '',
        orderNumber: '',
        inserted: false,
        readBackVerified: false,
        cleanedUp: false,
        durationMs: 0,
        checkedAt,
        error: probe.error || 'Skipped orders sanity write because Supabase is unreachable.',
      };
    } else {
      try {
        ordersWriteCheck = await adapter.runOrdersTableSanityWrite();
      } catch (err) {
        ordersWriteCheck = {
          ok: false,
          orderId: '',
          orderNumber: '',
          inserted: false,
          readBackVerified: false,
          cleanedUp: false,
          durationMs: 0,
          checkedAt,
          error: err instanceof Error ? err.message : 'Orders table sanity write failed.',
        };
      }
    }
  }

  let cartSessionCheck: AuthenticatedCartSessionCheckResult | null = options.cachedCartSessionResult || null;
  if (options.includeCartSessionTest) {
    if (!probe.reachable || !adapter.runAuthenticatedCartSessionDiagnostic) {
      cartSessionCheck = {
        ok: false,
        sessionIdMasked: '',
        customerId: '',
        table: 'public.customer_carts',
        sessionCreated: false,
        sessionVerified: false,
        cartWritten: false,
        cartReadBackVerified: false,
        rehydratedAcrossSession: false,
        cleanedUp: false,
        writtenItemCount: 0,
        readBackItemCount: 0,
        durationMs: 0,
        checkedAt,
        error: probe.error || 'Cart session persistence diagnostic is unavailable while Supabase is unreachable.',
      };
    } else {
      try {
        cartSessionCheck = await adapter.runAuthenticatedCartSessionDiagnostic();
      } catch (err) {
        cartSessionCheck = {
          ok: false,
          sessionIdMasked: '',
          customerId: '',
          table: 'public.customer_carts',
          sessionCreated: false,
          sessionVerified: false,
          cartWritten: false,
          cartReadBackVerified: false,
          rehydratedAcrossSession: false,
          cleanedUp: false,
          writtenItemCount: 0,
          readBackItemCount: 0,
          durationMs: 0,
          checkedAt,
          error: err instanceof Error ? err.message : 'Authenticated cart session write failed.',
        };
      }
    }
  }

  const apiHeartbeat = probe.apiHeartbeat ?? null;
  const health = summarizeBackendHealth({
    reachable: probe.reachable,
    instance,
    apiHeartbeat,
    ordersWriteCheck,
    cartSessionCheck,
  });

  const derivedError =
    probe.error ||
    (!instance.isExpectedInstance ? instance.reason : null) ||
    (apiHeartbeat && !apiHeartbeat.ok ? apiHeartbeat.error : null) ||
    (ordersWriteCheck && !ordersWriteCheck.ok ? ordersWriteCheck.error : null) ||
    (cartSessionCheck && !cartSessionCheck.ok ? cartSessionCheck.error : null);

  return {
    health,
    reachable: probe.reachable,
    mode: probe.mode,
    projectRef: probe.projectRef,
    latencyMs: probe.latencyMs,
    checkedAt,
    heartbeatSeq: options.heartbeatSeq,
    apiHeartbeat,
    instance,
    readCheck: {
      ok: probe.reachable,
      latencyMs: probe.latencyMs,
      error: probe.error,
    },
    ordersWriteCheck,
    cartSessionCheck,
    tableCounts: probe.tableCounts,
    error: derivedError,
  };
}
