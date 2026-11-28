import test from 'node:test';
import assert from 'node:assert/strict';
import {
  SUPABASE_HEARTBEAT_ENDPOINT,
  SUPABASE_HEARTBEAT_INTERVAL_MS,
  SUPABASE_HEARTBEAT_QUERY,
  createHeartbeatNetworkErrorSnapshot,
  createInitialHeartbeatSnapshot,
  formatHeartbeatTime,
  getHeartbeatStatusMeta,
  normalizeSupabaseHeartbeatResponse,
} from './supabaseHeartbeat.ts';

test('SupabaseHeartbeat constants enforce exact 30-second SELECT 1 interval', () => {
  assert.equal(SUPABASE_HEARTBEAT_INTERVAL_MS, 30_000);
  assert.equal(SUPABASE_HEARTBEAT_QUERY, 'SELECT 1');
  assert.equal(SUPABASE_HEARTBEAT_ENDPOINT, '/api/v1/admin/supabase-heartbeat');
});

test('createInitialHeartbeatSnapshot starts in checking state with zero beats', () => {
  const initial = createInitialHeartbeatSnapshot();
  assert.equal(initial.status, 'checking');
  assert.equal(initial.query, 'SELECT 1');
  assert.equal(initial.result, null);
  assert.equal(initial.beatCount, 0);
});

test('normalizeSupabaseHeartbeatResponse marks valid HTTP 200 SELECT 1=1 response online', () => {
  const snap = normalizeSupabaseHeartbeatResponse(
    true,
    200,
    {
      ok: true,
      status: 'online',
      query: 'SELECT 1',
      result: 1,
      latencyMs: 38.4,
      checkedAt: '2026-11-24T12:34:56.000Z',
      projectRef: 'tephtuujjqezokvvxjlu',
      mode: 'supabase_postgres',
      seq: 4,
      error: null,
    },
    3
  );

  assert.equal(snap.status, 'online');
  assert.equal(snap.query, 'SELECT 1');
  assert.equal(snap.result, 1);
  assert.equal(snap.latencyMs, 38);
  assert.equal(snap.projectRef, 'tephtuujjqezokvvxjlu');
  assert.equal(snap.seq, 4);
  assert.equal(snap.beatCount, 4);
  assert.equal(snap.error, null);
});

test('normalizeSupabaseHeartbeatResponse marks HTTP 503 or non-1 result offline', () => {
  const snap503 = normalizeSupabaseHeartbeatResponse(
    false,
    503,
    {
      ok: false,
      status: 'offline',
      query: 'SELECT 1',
      result: null,
      latencyMs: 120,
      checkedAt: '2026-11-24T12:35:26.000Z',
      error: 'Unable to reach Supabase instance',
    },
    1
  );
  assert.equal(snap503.status, 'offline');
  assert.equal(snap503.beatCount, 2);
  assert.equal(snap503.error, 'Unable to reach Supabase instance');

  const wrongResult = normalizeSupabaseHeartbeatResponse(
    true,
    200,
    { ok: true, status: 'online', query: 'SELECT 1', result: 0 },
    2
  );
  assert.equal(wrongResult.status, 'offline');
  assert.equal(wrongResult.beatCount, 3);
});

test('normalizeSupabaseHeartbeatResponse handles malformed JSON and 401 gracefully', () => {
  const badJson = normalizeSupabaseHeartbeatResponse(false, 500, null, 0, '2026-11-24T10:00:00.000Z');
  assert.equal(badJson.status, 'offline');
  assert.equal(badJson.checkedAt, '2026-11-24T10:00:00.000Z');
  assert.match(badJson.error || '', /HTTP 500/);

  const unauth = normalizeSupabaseHeartbeatResponse(false, 401, {}, 0);
  assert.equal(unauth.status, 'offline');
  assert.equal(unauth.error, 'Admin session expired');
});

test('createHeartbeatNetworkErrorSnapshot produces offline snapshot', () => {
  const errSnap = createHeartbeatNetworkErrorSnapshot(5, '2026-11-24T10:01:00.000Z', 'Failed to fetch');
  assert.equal(errSnap.status, 'offline');
  assert.equal(errSnap.beatCount, 6);
  assert.equal(errSnap.error, 'Failed to fetch');
});

test('formatHeartbeatTime and getHeartbeatStatusMeta return clean display strings', () => {
  assert.equal(formatHeartbeatTime(null), '—');
  assert.equal(formatHeartbeatTime('not-a-date'), '—');
  assert.match(formatHeartbeatTime('2026-11-24T10:05:09.000Z'), /^\d{2}:\d{2}:\d{2}$/);

  assert.equal(getHeartbeatStatusMeta('online').label, 'Online');
  assert.equal(getHeartbeatStatusMeta('offline').label, 'Offline');
  assert.equal(getHeartbeatStatusMeta('checking').label, 'Checking');
});
