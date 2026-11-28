import test from 'node:test';
import assert from 'node:assert/strict';
import {
  buildSystemInstruction,
  CHAT_ROLES,
  getFallbackChatModel,
  normalizeGeminiChatHistory,
  parseChatApiResponse,
  resolveChatRole,
  sanitizeChatHistory,
  toProxySafeErrorStatus,
} from './chatRoles';

test('resolveChatRole maps known roles to Gemini 4 Hydrogen / 3.1 Flash Lite and defaults safely', () => {
  assert.equal(resolveChatRole('concierge').model, 'gemini-4-hydrogen');
  assert.equal(resolveChatRole('wholesale').model, 'gemini-4-hydrogen');
  assert.equal(resolveChatRole('support').model, 'gemini-3.1-flash-lite');
  assert.equal(resolveChatRole('unknown').id, 'concierge');
  assert.equal(Object.keys(CHAT_ROLES).length, 3);
  assert.equal(getFallbackChatModel('gemini-3.1-flash-lite'), 'gemini-4-hydrogen');
  assert.equal(getFallbackChatModel('gemini-4-hydrogen'), 'gemini-3.1-flash-lite');
  assert.equal(toProxySafeErrorStatus(503), 500);
  assert.equal(toProxySafeErrorStatus(502), 500);
  assert.equal(toProxySafeErrorStatus(504), 500);
  assert.equal(toProxySafeErrorStatus(403), 401);
  assert.equal(toProxySafeErrorStatus(429), 429);
  assert.equal(toProxySafeErrorStatus(404), 404);
});

test('sanitizeChatHistory filters invalid entries, trims text, and caps turn window', () => {
  const input = [
    { role: 'user', text: '   Hello Aura  ' },
    { role: 'system', text: 'should drop' },
    { role: 'model', text: '' },
    { role: 'model', text: 'Vanakkam! How can I help?' },
  ];
  const cleaned = sanitizeChatHistory(input, 10);
  assert.equal(cleaned.length, 2);
  assert.deepEqual(cleaned[0], { role: 'user', text: 'Hello Aura' });
  assert.deepEqual(cleaned[1], { role: 'model', text: 'Vanakkam! How can I help?' });

  const many = Array.from({ length: 30 }, (_, i) => ({ role: i % 2 === 0 ? 'user' : 'model', text: `msg-${i}` }));
  assert.equal(sanitizeChatHistory(many, 12).length, 12);
  assert.equal(sanitizeChatHistory(many, 12)[0].text, 'msg-18');
});

test('normalizeGeminiChatHistory enforces user-first alternating turns ending on model', () => {
  const normalized = normalizeGeminiChatHistory([
    { role: 'model', text: 'orphan greeting' },
    { role: 'user', text: 'First question' },
    { role: 'user', text: 'Retry question' },
    { role: 'model', text: 'First answer' },
    { role: 'user', text: 'Trailing failed user turn' },
  ]);
  assert.deepEqual(normalized, [
    { role: 'user', text: 'First question\nRetry question' },
    { role: 'model', text: 'First answer' },
  ]);
});

test('parseChatApiResponse handles valid JSON, cookie-check HTML 200 redirects, warmup HTML, and proxy-safe JSON errors', () => {
  const okRes = parseChatApiResponse({
    status: 200,
    ok: true,
    contentType: 'application/json; charset=utf-8',
    rawBody: JSON.stringify({ ok: true, reply: 'Vanakkam! Madurai delivery is free.', model: 'gemini-3.1-flash-lite', roleId: 'support' }),
  });
  assert.equal(okRes.ok, true);
  assert.equal(okRes.reply, 'Vanakkam! Madurai delivery is free.');
  assert.equal(okRes.model, 'gemini-3.1-flash-lite');

  const okWithoutFlag = parseChatApiResponse({
    status: 200,
    ok: true,
    contentType: 'application/json',
    rawBody: JSON.stringify({ reply: 'Free delivery above Rs 1499.' }),
  });
  assert.equal(okWithoutFlag.ok, true);
  assert.equal(okWithoutFlag.reply, 'Free delivery above Rs 1499.');

  const cookieRedirectHtml = parseChatApiResponse({
    status: 200,
    ok: true,
    contentType: 'text/html; charset=utf-8',
    redirected: true,
    responseUrl: 'https://example.run.app/__cookie_check.html?return_url=%2Fapi%2Fv1%2Fchat',
    rawBody: '<!DOCTYPE html><html><body>Checking cookies</body></html>',
  });
  assert.equal(cookieRedirectHtml.ok, false);
  assert.equal(cookieRedirectHtml.code, 'SESSION_REFRESH_REQUIRED');
  assert.equal(cookieRedirectHtml.needsSessionRefresh, true);

  const warmupHtml = parseChatApiResponse({
    status: 200,
    ok: true,
    contentType: 'text/html',
    rawBody: '<!doctype html><html><body>Starting server, please wait...</body></html>',
  });
  assert.equal(warmupHtml.ok, false);
  assert.equal(warmupHtml.code, 'GEMINI_HIGH_DEMAND');

  const proxySafe500 = parseChatApiResponse({
    status: 500,
    ok: false,
    contentType: 'application/json',
    rawBody: JSON.stringify({ ok: false, code: 'GEMINI_HIGH_DEMAND', upstreamStatus: 503, message: 'High demand right now.' }),
  });
  assert.equal(proxySafe500.ok, false);
  assert.equal(proxySafe500.code, 'GEMINI_HIGH_DEMAND');
  assert.equal(proxySafe500.message, 'High demand right now.');
});

test('buildSystemInstruction embeds grounded 2026-27 wholesale SKUs and role instructions', () => {
  const prompt = buildSystemInstruction('wholesale', 'en', {
    productsSummary: 'Chekku Groundnut Oil 1L ₹380',
    activeCoupons: 'AURA10, FIRST100',
    freeAboveInr: 1499,
    codFeeInr: 49,
    millPhone: '+91 98940 12345',
    millAddress: '42 Udumalpet Main Road, Pollachi',
    fssaiNumber: '12423008001942',
    gstin: '33AABCA9842F1Z5',
  });
  assert.ok(prompt.includes('AU-101'));
  assert.ok(prompt.includes('AU-206'));
  assert.ok(prompt.includes('Wholesale Trade & Case Planner'));
  assert.ok(prompt.includes('12423008001942'));

  const tamilPrompt = buildSystemInstruction('concierge', 'ta', {
    productsSummary: 'Chekku Coconut Oil',
    activeCoupons: 'AURA10',
    freeAboveInr: 1499,
    codFeeInr: 49,
    millPhone: '+91 98940 12345',
    millAddress: 'Pollachi',
    fssaiNumber: '12423008001942',
    gstin: '33AABCA9842F1Z5',
  });
  assert.ok(tamilPrompt.includes('தமிழ்'));
});
