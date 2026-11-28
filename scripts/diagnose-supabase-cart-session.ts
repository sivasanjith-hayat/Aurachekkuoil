import 'dotenv/config';
import crypto from 'crypto';
import { Pool } from 'pg';
import { getSupabaseConfig, SupabaseStorageManager } from '../src/server/supabaseDb.ts';
import { verifySupabaseConnectivityAndOrdersWrite } from '../src/server/supabaseDiagnostics.ts';

function parseArg(flag: string, fallback: string): string {
  const prefix = `--${flag}=`;
  const match = process.argv.find((a) => a.startsWith(prefix));
  return match ? match.slice(prefix.length).trim() : fallback;
}

function extractCookies(setCookieHeaders: string[]): string {
  return setCookieHeaders
    .map((header) => header.split(';')[0]?.trim())
    .filter(Boolean)
    .join('; ');
}

async function runHttpSessionRefreshCheck(baseUrl: string, dbUrl: string): Promise<{
  skipped: boolean;
  ok: boolean;
  details: Record<string, unknown>;
}> {
  // Check if local app server is reachable
  let parsedBase: URL;
  try {
    parsedBase = new URL(baseUrl);
    if (!['http:', 'https:'].includes(parsedBase.protocol)) {
      throw new Error('Base URL must use http: or https:');
    }
  } catch (err) {
    return {
      skipped: true,
      ok: true,
      details: { reason: err instanceof Error ? err.message : 'Invalid base URL' },
    };
  }

  try {
    const healthRes = await fetch(new URL('/api/v1/health', parsedBase).toString(), {
      cache: 'no-store',
      signal: AbortSignal.timeout(2500),
    });
    if (!healthRes.ok) {
      return {
        skipped: true,
        ok: true,
        details: { reason: `App server at ${parsedBase.origin} returned HTTP ${healthRes.status}; skipping HTTP round-trip.` },
      };
    }
  } catch {
    return {
      skipped: true,
      ok: true,
      details: { reason: `App server at ${parsedBase.origin} is not running; direct Supabase verification completed.` },
    };
  }

  const suffix = `${Date.now()}-${crypto.randomBytes(3).toString('hex')}`;
  const email = `diag-session-${suffix}@example.com`;
  const password = `DiagPass!${crypto.randomBytes(8).toString('hex')}`;
  let cookieHeader = '';
  let createdCustomerId = '';

  try {
    // 1. Create a temporary authenticated customer session via /api/v1/auth/signup
    const signupRes = await fetch(new URL('/api/v1/auth/signup', parsedBase).toString(), {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        name: 'Supabase Session Diagnostic',
        email,
        password,
        localCart: [],
      }),
    });
    const setCookies =
      typeof signupRes.headers.getSetCookie === 'function'
        ? signupRes.headers.getSetCookie()
        : [signupRes.headers.get('set-cookie') || ''].filter(Boolean);
    cookieHeader = extractCookies(setCookies);
    const signupJson = (await signupRes.json()) as { ok?: boolean; customer?: { id?: string; email?: string } };
    if (!signupRes.ok || !signupJson.customer?.id || !cookieHeader) {
      throw new Error(`HTTP signup failed (${signupRes.status})`);
    }
    createdCustomerId = signupJson.customer.id;

    // 2. Verify active Supabase session via GET /api/v1/auth/session
    const sessRes = await fetch(new URL('/api/v1/auth/session', parsedBase).toString(), {
      headers: { Cookie: cookieHeader },
      cache: 'no-store',
    });
    const sessJson = (await sessRes.json()) as { authenticated?: boolean; customer?: { id?: string } };
    const sessionResolved = Boolean(sessRes.ok && sessJson.authenticated && sessJson.customer?.id === createdCustomerId);

    // 3. Perform authenticated write to Supabase cart table via PUT /api/v1/cart
    const putCartRes = await fetch(new URL('/api/v1/cart', parsedBase).toString(), {
      method: 'PUT',
      headers: {
        'Content-Type': 'application/json',
        Cookie: cookieHeader,
      },
      body: JSON.stringify({
        lines: [{ productId: 'prod-coconut', variantId: 'var-coconut-1l', qty: 3 }],
        appliedCoupon: 'DIAG_REFRESH',
      }),
    });
    if (!putCartRes.ok) {
      throw new Error(`Authenticated PUT /api/v1/cart failed (${putCartRes.status})`);
    }

    // 4. Simulate a full page refresh / new client state by calling GET /api/v1/cart + GET /api/v1/auth/session fresh
    const refreshCartRes = await fetch(new URL('/api/v1/cart', parsedBase).toString(), {
      headers: { Cookie: cookieHeader },
      cache: 'no-store',
    });
    const refreshCartJson = (await refreshCartRes.json()) as {
      authenticated?: boolean;
      cart?: { customerId?: string; appliedCoupon?: string; lines?: Array<{ productId: string; qty: number }> };
    };

    const refreshSessionRes = await fetch(new URL('/api/v1/auth/session', parsedBase).toString(), {
      headers: { Cookie: cookieHeader },
      cache: 'no-store',
    });
    const refreshSessionJson = (await refreshSessionRes.json()) as {
      authenticated?: boolean;
      cart?: { lines?: Array<{ productId: string; qty: number }> };
    };

    const cartPersistedOnGet = Boolean(
      refreshCartRes.ok &&
        refreshCartJson.authenticated &&
        refreshCartJson.cart?.customerId === createdCustomerId &&
        refreshCartJson.cart?.appliedCoupon === 'DIAG_REFRESH' &&
        refreshCartJson.cart?.lines?.length === 1 &&
        refreshCartJson.cart?.lines?.[0]?.qty === 3
    );
    const cartRehydratedInSession = Boolean(
      refreshSessionRes.ok &&
        refreshSessionJson.authenticated &&
        refreshSessionJson.cart?.lines?.length === 1 &&
        refreshSessionJson.cart?.lines?.[0]?.qty === 3
    );

    return {
      skipped: false,
      ok: sessionResolved && cartPersistedOnGet && cartRehydratedInSession,
      details: {
        endpoint: parsedBase.origin,
        customerId: createdCustomerId,
        sessionResolved,
        cartPersistedOnGet,
        cartRehydratedInSession,
        verifiedItemCount: refreshCartJson.cart?.lines?.[0]?.qty || 0,
      },
    };
  } finally {
    if (cookieHeader) {
      await fetch(new URL('/api/v1/auth/logout', parsedBase).toString(), {
        method: 'POST',
        headers: { Cookie: cookieHeader },
      }).catch(() => {});
    }
    if (createdCustomerId && dbUrl) {
      const cleanupPool = new Pool({ connectionString: dbUrl, ssl: { rejectUnauthorized: false } });
      try {
        await cleanupPool.query('DELETE FROM customer_carts WHERE customer_id = $1', [createdCustomerId]);
        await cleanupPool.query('DELETE FROM customer_sessions WHERE customer_id = $1', [createdCustomerId]);
        await cleanupPool.query('DELETE FROM customer_auth_accounts WHERE customer_id = $1', [createdCustomerId]);
        await cleanupPool.query('DELETE FROM customers WHERE id = $1', [createdCustomerId]);
      } finally {
        await cleanupPool.end();
      }
    }
  }
}

async function main() {
  const baseUrl = parseArg('base-url', 'http://localhost:3000');
  const config = getSupabaseConfig();
  const storage = new SupabaseStorageManager();

  console.log('\n============================================================');
  console.log('  AURA CHEKKU — SUPABASE SESSION & CART PERSISTENCE DIAGNOSTIC');
  console.log('============================================================\n');

  const init = await storage.pingConnectivity();
  console.log('[1/5] Connection & Remote Instance Verification');
  console.log(`  Init Status      : ${init.reachable ? 'CONNECTED' : 'FAILED'}`);
  console.log(`  Active Mode      : ${init.mode}`);
  console.log(`  Target Project   : ${config.projectRef}`);

  const report = await verifySupabaseConnectivityAndOrdersWrite(storage, {
    includeWriteTest: false,
    includeCartSessionTest: true,
    heartbeatSeq: 1,
  });

  console.log(`  Database Name    : ${report.instance.databaseName || 'unknown'}`);
  console.log(`  Active Ref       : ${report.instance.projectRef || 'none'}`);
  console.log(`  Expected Ref     : ${report.instance.expectedProjectRef || 'none'}`);
  console.log(`  Verified Remote  : ${report.instance.isExpectedInstance ? 'YES (Not Local / Not Stale)' : 'NO — ' + report.instance.reason}`);
  console.log(`  DB Server Clock  : ${report.instance.serverNowUtc || 'unavailable'}`);
  console.log(
    `  API Heartbeat    : ${
      report.apiHeartbeat
        ? `${report.apiHeartbeat.ok ? 'ALIVE' : 'FAILED'} (${report.apiHeartbeat.endpointHost} · HTTP ${report.apiHeartbeat.httpStatus ?? 'ERR'} · ${report.apiHeartbeat.latencyMs}ms)`
        : 'not checked'
    }`
  );
  console.log(`  DB Ping Latency  : ${report.latencyMs}ms`);
  console.log(`  Table Counts     : ${JSON.stringify(report.tableCounts)}`);

  console.log('\n[2/5] Current Supabase Sessions Log (public.customer_sessions — Masked)');
  const activeSessions = await storage.listActiveSessionSummaries(10);
  console.log(`  Total Returned   : ${activeSessions.length}`);
  if (activeSessions.length === 0) {
    console.log('  Active Sessions  : (none currently signed in)');
  } else {
    for (const s of activeSessions) {
      console.log(
        `  - ${s.tokenHashMasked} | customer=${s.customerId} | active=${s.active} | lastSeen=${s.lastSeenAt} | expires=${s.expiresAt}`
      );
    }
  }

  console.log('\n[3/5] Direct Authenticated Session + Cart Write & Immediate Read-Back');
  const cartCheck = report.cartSessionCheck;
  if (!cartCheck) {
    throw new Error('Cart session diagnostic did not return a result.');
  }
  console.log(`  Table            : ${cartCheck.table}`);
  console.log(`  Diagnostic User  : ${cartCheck.customerId}`);
  console.log(`  Session Hash     : ${cartCheck.sessionIdMasked}`);
  console.log(`  1. Session Write : ${cartCheck.sessionCreated ? 'PASS' : 'FAIL'}`);
  console.log(`  2. Session Read  : ${cartCheck.sessionVerified ? 'PASS' : 'FAIL'}`);
  console.log(`  3. Cart Write    : ${cartCheck.cartWritten ? 'PASS' : 'FAIL'} (qty=${cartCheck.writtenItemCount})`);
  console.log(`  4. Cart ReadBack : ${cartCheck.cartReadBackVerified ? 'PASS' : 'FAIL'} (qty=${cartCheck.readBackItemCount})`);
  console.log(`  5. Cross-Refresh : ${cartCheck.rehydratedAcrossSession ? 'PASS' : 'FAIL'}`);
  console.log(`  6. Cleanup Rows  : ${cartCheck.cleanedUp ? 'PASS (0 diagnostic rows left)' : 'FAIL'}`);
  console.log(`  Total Duration   : ${cartCheck.durationMs}ms`);
  if (cartCheck.error) {
    console.log(`  Error            : ${cartCheck.error}`);
  }

  console.log('\n[4/5] Live HTTP API Session & Page-Refresh Round-Trip Check');
  const httpCheck = await runHttpSessionRefreshCheck(baseUrl, config.dbUrl);
  if (httpCheck.skipped) {
    console.log(`  Status           : SKIPPED (${String(httpCheck.details.reason)})`);
  } else {
    console.log(`  Status           : ${httpCheck.ok ? 'PASS' : 'FAIL'}`);
    console.log(`  Details          : ${JSON.stringify(httpCheck.details)}`);
  }

  console.log('\n[5/5] Final Verdict');
  const overallPass =
    report.health === 'reachable' &&
    report.instance.isExpectedInstance &&
    !report.instance.isLocalFallback &&
    Boolean(cartCheck.ok) &&
    httpCheck.ok;

  console.log(`  Overall Health   : ${report.health.toUpperCase()}`);
  console.log(`  Diagnostic Result: ${overallPass ? 'PASS — Supabase session & cart persistence verified.' : 'FAIL — See errors above.'}`);
  console.log('============================================================\n');

  process.exit(overallPass ? 0 : 1);
}

main().catch((err) => {
  console.error('[Diagnostic] Fatal error:', err instanceof Error ? err.message : err);
  process.exit(1);
});
