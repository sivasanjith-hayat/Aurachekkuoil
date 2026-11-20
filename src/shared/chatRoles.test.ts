import test from 'node:test';
import assert from 'node:assert/strict';
import {
  buildSystemInstruction,
  CHAT_ROLES,
  resolveChatRole,
  sanitizeChatHistory,
} from './chatRoles';

test('resolveChatRole maps known roles to Gemini 4 Hydrogen / 3.1 Flash Lite and defaults safely', () => {
  assert.equal(resolveChatRole('concierge').model, 'gemini-4-hydrogen');
  assert.equal(resolveChatRole('wholesale').model, 'gemini-4-hydrogen');
  assert.equal(resolveChatRole('support').model, 'gemini-3.1-flash-lite');
  assert.equal(resolveChatRole('unknown').id, 'concierge');
  assert.equal(Object.keys(CHAT_ROLES).length, 3);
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
