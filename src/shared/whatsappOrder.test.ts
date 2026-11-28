import test from 'node:test';
import assert from 'node:assert/strict';
import {
  buildOrderInvoiceUrl,
  buildOrderTrackUrl,
  buildWhatsappOrderMessage,
  buildWhatsappOrderTemplateFromOrder,
  buildWhatsappOrderUrl,
  composeOrderNoteWithPreferences,
  DEFAULT_MILL_WHATSAPP,
  sanitizeWhatsappNumber,
  validateDirectOrderForm,
} from './whatsappOrder';
import type { Order } from './types';

const EMOJI_REGEX = /\p{Extended_Pictographic}/u;

test('sanitizeWhatsappNumber normalizes 10-digit, 0-prefixed, formatted, and empty inputs', () => {
  assert.equal(sanitizeWhatsappNumber('+91 99435 17648'), '919943517648');
  assert.equal(sanitizeWhatsappNumber('9943517648'), '919943517648');
  assert.equal(sanitizeWhatsappNumber('09943517648'), '919943517648');
  assert.equal(sanitizeWhatsappNumber(''), DEFAULT_MILL_WHATSAPP);
  assert.equal(sanitizeWhatsappNumber(undefined), DEFAULT_MILL_WHATSAPP);
});

test('validateDirectOrderForm rejects missing fields and accepts valid Madurai address', () => {
  const missingName = validateDirectOrderForm({
    name: '',
    phone: '9876543210',
    line1: '14 South Masi Street',
    city: 'Madurai',
    pincode: '625001',
  });
  assert.equal(missingName.ok, false);
  assert.match(missingName.error || '', /name/i);

  const badPhone = validateDirectOrderForm({
    name: 'Karthik',
    phone: '12345',
    line1: '14 South Masi Street',
    city: 'Madurai',
    pincode: '625001',
  });
  assert.equal(badPhone.ok, false);
  assert.match(badPhone.error || '', /mobile/i);

  const badPin = validateDirectOrderForm({
    name: 'Karthik',
    phone: '9876543210',
    line1: '14 South Masi Street',
    city: 'Madurai',
    pincode: '625',
  });
  assert.equal(badPin.ok, false);
  assert.match(badPin.error || '', /pincode/i);

  const valid = validateDirectOrderForm({
    name: 'Karthik',
    phone: '98765 43210',
    line1: '14 South Masi Street',
    city: 'Madurai',
    pincode: '625001',
  });
  assert.equal(valid.ok, true);
  assert.equal(valid.normalizedPhone, '+919876543210');
  assert.equal(valid.cleanPincode, '625001');
});

test('buildWhatsappOrderMessage produces a structured, strictly zero-emoji template with monospace ledger, Indian words, and direct invoice/tracking links', () => {
  const invoiceUrl = buildOrderInvoiceUrl('https://aura-madurai.vercel.app/', 'AURA-2026-1099');
  const trackUrl = buildOrderTrackUrl('https://aura-madurai.vercel.app/', 'AURA-2026-1099');
  assert.equal(invoiceUrl, 'https://aura-madurai.vercel.app/api/v1/orders/AURA-2026-1099/invoice');
  assert.equal(trackUrl, 'https://aura-madurai.vercel.app/track?order=AURA-2026-1099');

  const msg = buildWhatsappOrderMessage({
    orderNumber: 'AURA-2026-1099',
    invoiceNumber: 'AURA-INV-01099',
    invoiceUrl,
    trackUrl,
    placedAt: '2026-11-24T09:00:00.000Z',
    status: 'confirmed',
    customerName: 'Meenakshi Sundaram',
    customerPhone: '+919876543210',
    address: {
      line1: '22 West Tower Street',
      city: 'Madurai',
      state: 'Tamil Nadu',
      pincode: '625001',
    },
    items: [
      { nameEn: 'Chekku Groundnut Oil', sizeLabel: '1 L', qty: 2, unitPricePaise: 36000, batchNumber: 'MDU-GN-2611' },
      { nameEn: 'Chekku Coconut Oil', sizeLabel: '500 mL', qty: 1, unitPricePaise: 22000, batchNumber: 'MDU-CO-2611' },
    ],
    subtotalPaise: 94000,
    discountPaise: 9400,
    shippingPaise: 0,
    taxPaise: 4029,
    totalPaise: 84600,
    couponCode: 'AURA10',
    courierName: 'Direct Mill / WhatsApp',
    deliverySlot: 'morning',
    packagingStyle: 'malli_gift',
    note: 'Please deliver before 11 AM 🪔',
  });

  // Strict zero-emoji verification (even if customer note contains an emoji)
  assert.equal(EMOJI_REGEX.test(msg), false, `Expected zero emojis in heritage message, got:\n${msg}`);

  assert.match(msg, /AURA CHEKKU OIL MILL · MADURAI/);
  assert.match(msg, /VANAKKAM \| வணக்கம்/);
  assert.match(msg, /AURA-2026-1099/);
  assert.match(msg, /AURA-INV-01099/);
  assert.match(msg, /ORDER SUMMARY/);
  assert.match(msg, /```[\s\S]*Chekku Groundnut Oil[\s\S]*GRAND TOTAL[\s\S]*```/);
  assert.match(msg, /Batch MDU-GN-2611/);
  assert.match(msg, /FREE \(₹0\)/);
  assert.match(msg, /Rupees Eight Hundred and Forty Six Only/);
  assert.match(msg, /22 West Tower Street, Madurai, Tamil Nadu - 625001/);
  assert.match(msg, /Morning Fresh \(8 AM - 12 PM\)/);
  assert.match(msg, /Madurai Malli Gift Wrap/);
  assert.match(msg, /https:\/\/aura-madurai\.vercel\.app\/api\/v1\/orders\/AURA-2026-1099\/invoice/);
  assert.match(msg, /https:\/\/aura-madurai\.vercel\.app\/track\?order=AURA-2026-1099/);

  const expressMsg = buildWhatsappOrderMessage({
    orderNumber: 'AURA-2026-1099',
    invoiceNumber: 'AURA-INV-01099',
    invoiceUrl,
    trackUrl,
    customerName: 'Meenakshi',
    customerPhone: '+919876543210',
    address: {
      line1: '22 West Tower Street',
      city: 'Madurai',
      pincode: '625001',
    },
    items: [{ nameEn: 'Chekku Groundnut Oil', sizeLabel: '1 L', qty: 1, unitPricePaise: 36000 }],
    subtotalPaise: 36000,
    shippingPaise: 0,
    totalPaise: 36000,
    style: 'express',
  });

  assert.equal(EMOJI_REGEX.test(expressMsg), false, 'Express message must also contain zero emojis');
  assert.ok(expressMsg.length < msg.length);
  assert.match(expressMsg, /Madurai GST Invoice:/);
  assert.match(expressMsg, /Live Order Status:/);

  const noteCombined = composeOrderNoteWithPreferences({
    deliverySlot: 'evening',
    packagingStyle: 'malli_gift',
    customNote: 'Ring bell twice',
  });
  assert.match(noteCombined || '', /Evening Cool/);
  assert.match(noteCombined || '', /Madurai Malli Gift Wrap/);
  assert.match(noteCombined || '', /Ring bell twice/);

  const url = buildWhatsappOrderUrl('+91 99435 17648', msg);
  assert.ok(url.startsWith('https://wa.me/919943517648?text='));
  assert.ok(decodeURIComponent(url.split('?text=')[1]).includes(invoiceUrl));
});

test('buildWhatsappOrderTemplateFromOrder transforms a Supabase Order object into message, invoiceUrl, trackUrl, and whatsappUrl', () => {
  const order: Order = {
    id: 'ord-sb-101',
    orderNumber: 'AURA-2026-1111',
    invoiceNumber: 'INV-2627-01111',
    customerId: 'cust-1',
    customerName: 'Sivasanjith G',
    customerPhone: '+919943517648',
    address: {
      id: 'addr-1',
      customerId: 'cust-1',
      name: 'Sivasanjith G',
      phone: '+919943517648',
      line1: '85 East Masi Street',
      city: 'Madurai',
      state: 'Tamil Nadu',
      pincode: '625001',
      isDefault: true,
    },
    status: 'confirmed',
    paymentStatus: 'none',
    paymentMethod: 'direct',
    subtotalPaise: 80000,
    comboDiscountPaise: 0,
    couponDiscountPaise: 0,
    walletUsedPaise: 0,
    pointsUsed: 0,
    pointsDiscountPaise: 0,
    shippingPaise: 0,
    codFeePaise: 0,
    taxableValuePaise: 76190,
    taxPaise: 3810,
    roundOffPaise: 0,
    totalPaise: 80000,
    source: 'whatsapp',
    notes: '',
    packingChecklist: { rightItems: false, leakProofSeal: false, packingPhotoUrl: '', invoiceInside: false },
    items: [
      {
        id: 'oi-1',
        productId: 'prod-sesame',
        variantId: 'var-se-1l',
        batchId: 'b-1',
        batchNumber: 'BATCH-SE-2612',
        nameEn: 'Chekku Gingelly Oil',
        nameTa: 'செக்கு நல்லெண்ணெய்',
        sizeLabel: '1 L',
        image: '',
        qty: 2,
        unitPricePaise: 40000,
        costPaise: 28000,
        hsnCode: '1515',
        gstPercent: 5,
        taxPaise: 3810,
      },
    ],
    events: [],
    placedAt: '2026-11-25T03:08:08.000Z',
    updatedAt: '2026-11-25T03:08:08.000Z',
  };

  const generated = buildWhatsappOrderTemplateFromOrder(order, {
    origin: 'https://aurachekku.in',
    millWhatsapp: '+91 99435 17648',
  });

  assert.equal(generated.orderNumber, 'AURA-2026-1111');
  assert.equal(generated.invoiceUrl, 'https://aurachekku.in/api/v1/orders/AURA-2026-1111/invoice');
  assert.equal(generated.trackUrl, 'https://aurachekku.in/track?order=AURA-2026-1111');
  assert.equal(EMOJI_REGEX.test(generated.message), false);
  assert.match(generated.message, /Chekku Gingelly Oil/);
  assert.match(generated.message, /Rupees Eight Hundred Only/);
  assert.ok(generated.whatsappUrl.startsWith('https://wa.me/919943517648?text='));
});
