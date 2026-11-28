import test from 'node:test';
import assert from 'node:assert/strict';
import {
  formatLuxuryWhatsappInvoiceText,
  generateLuxuryTextInvoice,
  stripAllEmojis,
} from './whatsappInvoiceService';
import type { Order } from '../shared/types';

const EMOJI_REGEX = /\p{Extended_Pictographic}/u;

const sampleOrder: Order = {
  id: 'ord-lux-901',
  orderNumber: 'AURA-2026-1051',
  invoiceNumber: 'INV-2627-01051',
  customerId: 'cust-901',
  customerName: 'Sivasanjith G',
  customerPhone: '+919943517648',
  customerEmail: 'siva@example.com',
  address: {
    id: 'addr-901',
    customerId: 'cust-901',
    name: 'Sivasanjith G',
    phone: '+919943517648',
    line1: 'Asirvatham Street, Avaniyapuram',
    city: 'Madurai',
    state: 'Tamil Nadu',
    pincode: '625103',
    isDefault: true,
  },
  status: 'confirmed',
  paymentStatus: 'none',
  paymentMethod: 'direct',
  subtotalPaise: 156000,
  comboDiscountPaise: 0,
  couponDiscountPaise: 15600,
  walletUsedPaise: 0,
  pointsUsed: 0,
  pointsDiscountPaise: 0,
  shippingPaise: 0,
  codFeePaise: 0,
  taxableValuePaise: 133714,
  taxPaise: 6686,
  roundOffPaise: 0,
  totalPaise: 140400,
  couponCode: 'AURA10',
  source: 'whatsapp',
  giftMessage: 'Delivery Slot: Morning Fresh (8 AM - 12 PM) | Madurai Malli Gift Wrap 🪔🌸',
  notes: '',
  courierName: 'Direct Mill / WhatsApp',
  packingChecklist: { rightItems: false, leakProofSeal: false, packingPhotoUrl: '', invoiceInside: false },
  items: [
    {
      id: 'oi-1',
      productId: 'prod-coconut',
      variantId: 'var-cc-1l',
      batchId: 'b-1',
      batchNumber: 'BATCH-CC-2612',
      nameEn: 'Chekku Coconut Oil',
      nameTa: 'செக்கு தேங்காய் எண்ணெய்',
      sizeLabel: '1 L',
      image: '',
      qty: 2,
      unitPricePaise: 39000,
      costPaise: 26000,
      hsnCode: '1513',
      gstPercent: 5,
      taxPaise: 3714,
    },
    {
      id: 'oi-2',
      productId: 'prod-sesame',
      variantId: 'var-se-1l',
      batchId: 'b-2',
      batchNumber: 'BATCH-SE-2612',
      nameEn: 'Chekku Gingelly Oil',
      nameTa: 'செக்கு நல்லெண்ணெய்',
      sizeLabel: '1 L',
      image: '',
      qty: 2,
      unitPricePaise: 39000,
      costPaise: 26000,
      hsnCode: '1515',
      gstPercent: 5,
      taxPaise: 2972,
    },
  ],
  events: [],
  placedAt: '2026-11-25T03:08:08.379Z',
  updatedAt: '2026-11-25T03:08:08.379Z',
};

test('stripAllEmojis removes all Unicode emojis while preserving custom box/ornament symbols and Tamil text', () => {
  assert.equal(stripAllEmojis('Madurai 🪔🌸 ◈ ✦ ஆரா'), 'Madurai ◈ ✦ ஆரா');
});

test('generateLuxuryTextInvoice renders artistic box-drawn gopuram crest, aligned GST ledger, Tamil branding, Indian words, links, and strictly zero emojis', () => {
  const result = generateLuxuryTextInvoice(sampleOrder, {
    origin: 'https://aurachekku.vercel.app',
    settings: {
      businessName: 'Aura Chekku Oil Mill',
      gstin: '33AABCA9842F1Z5',
      fssaiNumber: '12423008001942',
      supportWhatsapp: '+91 99435 17648',
      supportPhone: '+91 99441 63620',
      address: '85, E Masi St, Madurai - 625001',
    },
  });

  assert.equal(result.orderNumber, 'AURA-2026-1051');
  assert.equal(result.invoiceNumber, 'INV-2627-01051');
  assert.equal(result.invoiceUrl, 'https://aurachekku.vercel.app/api/v1/orders/AURA-2026-1051/invoice');
  assert.equal(result.trackUrl, 'https://aurachekku.vercel.app/track?order=AURA-2026-1051');
  assert.ok(result.whatsappUrl.startsWith('https://wa.me/919943517648?text='));

  // Strict zero-emoji verification across entire output (even when giftMessage had emojis)
  assert.equal(
    EMOJI_REGEX.test(result.textInvoice),
    false,
    `Expected strictly zero emojis in luxury text invoice, got:\n${result.textInvoice}`
  );

  // Artistic layout & custom symbols assertions
  assert.match(result.textInvoice, /╔═+╗/);
  assert.match(result.textInvoice, /▄█████████▄/);
  assert.match(result.textInvoice, /◈ AURA CHEKKU OIL MILL ◈/);
  assert.match(result.textInvoice, /OFFICIAL GST TAX INVOICE/);
  assert.match(result.textInvoice, /ஸ்ரீ மீனாட்சி அம்மன் துணை/);
  assert.match(result.textInvoice, /❖ ITEMIZED TAX LEDGER/);
  assert.match(result.textInvoice, /Chekku Coconut Oil/);
  assert.match(result.textInvoice, /Batch BATCH-CC-2612 \| HSN 1513/);
  assert.match(result.textInvoice, /Savings \(AURA10\)/);
  assert.match(result.textInvoice, /CGST \(2\.5%\)/);
  assert.match(result.textInvoice, /SGST \(2\.5%\)/);
  assert.match(result.textInvoice, /GRAND TOTAL \(INR\)/);
  assert.match(result.textInvoice, /Rupees One Thousand Four Hundred and Four Only/);
  assert.match(result.textInvoice, /GSTIN:\* 33AABCA9842F1Z5/);
  assert.match(result.textInvoice, /https:\/\/aurachekku\.vercel\.app\/api\/v1\/orders\/AURA-2026-1051\/invoice/);
  assert.match(result.textInvoice, /https:\/\/aurachekku\.vercel\.app\/track\?order=AURA-2026-1051/);

  // Every line inside the monospace crest and ledger boxes must align cleanly to 42 columns
  const boxedLines = result.textInvoice
    .split('\n')
    .filter((line) => /^[╔║╠╚┌│├╞└]/.test(line));
  assert.ok(boxedLines.length >= 15);
  for (const line of boxedLines) {
    assert.equal(line.length, 42, `Boxed line misaligned (${line.length} chars): ${line}`);
  }
});

test('formatLuxuryWhatsappInvoiceText handles inter-state IGST and optional link omission cleanly', () => {
  const interStateOrder: Order = {
    ...sampleOrder,
    address: { ...sampleOrder.address, state: 'Karnataka', city: 'Bengaluru', pincode: '560001' },
  };
  const text = formatLuxuryWhatsappInvoiceText(interStateOrder, { includeLinks: false });
  assert.equal(EMOJI_REGEX.test(text), false);
  assert.match(text, /IGST \(5%\) Included/);
  assert.ok(!text.includes('DIGITAL LINKS'));
});
