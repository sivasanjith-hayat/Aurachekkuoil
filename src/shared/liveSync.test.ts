import test from 'node:test';
import assert from 'node:assert/strict';
import {
  computeLiveSyncState,
  computeReconnectDelayMs,
  detectNewOrders,
  parseApiJsonResponse,
  shouldUseWebSocket,
} from './liveSync.ts';
import type { Order } from './types.ts';

function makeOrder(id: string, orderNumber: string): Order {
  return {
    id,
    orderNumber,
    invoiceNumber: `INV-${orderNumber}`,
    customerId: 'cust-1',
    customerName: 'Karthik',
    customerPhone: '+919876543210',
    address: {
      id: 'addr-1',
      customerId: 'cust-1',
      name: 'Karthik',
      phone: '+919876543210',
      line1: '12 East Masi St',
      city: 'Madurai',
      state: 'Tamil Nadu',
      pincode: '625001',
      isDefault: true,
    },
    status: 'confirmed',
    paymentStatus: 'none',
    paymentMethod: 'direct',
    subtotalPaise: 50000,
    comboDiscountPaise: 0,
    couponDiscountPaise: 0,
    walletUsedPaise: 0,
    pointsUsed: 0,
    pointsDiscountPaise: 0,
    shippingPaise: 0,
    codFeePaise: 0,
    taxableValuePaise: 47619,
    taxPaise: 2381,
    roundOffPaise: 0,
    totalPaise: 50000,
    source: 'website',
    packingChecklist: {
      rightItems: false,
      leakProofSeal: false,
      packingPhotoUrl: '',
      invoiceInside: false,
    },
    items: [],
    events: [],
    notes: '',
    placedAt: '2026-11-22T10:00:00.000Z',
    updatedAt: '2026-11-22T10:00:00.000Z',
  };
}

test('shouldUseWebSocket disables WS only on serverless hosts', () => {
  assert.equal(shouldUseWebSocket('localhost'), true);
  assert.equal(shouldUseWebSocket('ais-dev-abc.asia-northeast1.run.app'), true);
  assert.equal(shouldUseWebSocket('ais-pre-abc.asia-northeast1.run.app'), true);
  assert.equal(shouldUseWebSocket('aura-chekku-oil-mill.vercel.app'), false);
  assert.equal(shouldUseWebSocket('preview.now.sh'), false);
});

test('computeReconnectDelayMs applies bounded exponential backoff', () => {
  assert.equal(computeReconnectDelayMs(0), 2500);
  assert.equal(computeReconnectDelayMs(1), 5000);
  assert.equal(computeReconnectDelayMs(2), 10000);
  assert.equal(computeReconnectDelayMs(3), 20000);
  assert.equal(computeReconnectDelayMs(4), 30000);
  assert.equal(computeReconnectDelayMs(10), 30000);
});

test('computeLiveSyncState promotes healthy HTTP polling when WS is unavailable', () => {
  const ws = computeLiveSyncState({
    wsLive: true,
    httpPollOk: true,
    backendReachable: true,
    isOnline: true,
    lastHttpSyncAt: '2026-11-22T10:00:00.000Z',
    wsSupported: true,
  });
  assert.equal(ws.mode, 'ws_live');
  assert.equal(ws.label, 'WS LIVE');
  assert.equal(ws.isHealthy, true);

  const httpFallback = computeLiveSyncState({
    wsLive: false,
    httpPollOk: true,
    backendReachable: true,
    isOnline: true,
    lastHttpSyncAt: '2026-11-22T10:00:00.000Z',
    wsSupported: true,
  });
  assert.equal(httpFallback.mode, 'http_live');
  assert.equal(httpFallback.label, 'HTTP LIVE');
  assert.equal(httpFallback.isHealthy, true);

  const unreachable = computeLiveSyncState({
    wsLive: false,
    httpPollOk: false,
    backendReachable: false,
    isOnline: true,
    lastHttpSyncAt: null,
    wsSupported: true,
  });
  assert.equal(unreachable.mode, 'reconnecting');
  assert.equal(unreachable.isHealthy, false);
});

test('detectNewOrders returns only newly arrived orders after initial hydration', () => {
  const o1 = makeOrder('ord-1', 'AURA-2026-1046');
  const o2 = makeOrder('ord-2', 'AURA-2026-1047');

  assert.deepEqual(detectNewOrders(new Set(), [o1]), []);
  assert.deepEqual(
    detectNewOrders(new Set(['ord-1']), [o2, o1]).map((o) => o.id),
    ['ord-2']
  );
});

test('parseApiJsonResponse gracefully handles HTML proxy redirects and JSON errors', async () => {
  const htmlRes = new Response(
    '<html><head><title>302 Found</title></head><body>cookie_check aistudio</body></html>',
    { status: 200, headers: { 'content-type': 'text/html' } }
  );
  const parsedHtml = await parseApiJsonResponse(htmlRes);
  assert.equal(parsedHtml.ok, false);
  assert.equal(parsedHtml.isHtmlResponse, true);
  assert.match(parsedHtml.error || '', /cookie check/i);

  const errRes = new Response(JSON.stringify({ code: 'SUPABASE_NOT_CONFIGURED', message: 'Missing DB URL' }), {
    status: 503,
    headers: { 'content-type': 'application/json' },
  });
  const parsedErr = await parseApiJsonResponse<{ code: string; message: string }>(errRes);
  assert.equal(parsedErr.ok, false);
  assert.equal(parsedErr.status, 503);
  assert.equal(parsedErr.data?.code, 'SUPABASE_NOT_CONFIGURED');
  assert.equal(parsedErr.error, 'Missing DB URL');

  const okRes = new Response(JSON.stringify({ ok: true, reservationId: 'resv-1' }), {
    status: 200,
    headers: { 'content-type': 'application/json' },
  });
  const parsedOk = await parseApiJsonResponse<{ ok: boolean; reservationId: string }>(okRes);
  assert.equal(parsedOk.ok, true);
  assert.equal(parsedOk.data?.reservationId, 'resv-1');
});
