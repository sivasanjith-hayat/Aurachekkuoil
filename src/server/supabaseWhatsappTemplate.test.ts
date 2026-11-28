import test from 'node:test';
import assert from 'node:assert/strict';
import { generateWhatsappTemplateFromSupabaseOrder } from './supabaseWhatsappTemplate';
import type { Order } from '../shared/types';

const EMOJI_REGEX = /\p{Extended_Pictographic}/u;

const mockSupabaseOrder: Order = {
  id: 'ord-supa-501',
  orderNumber: 'AURA-2026-1051',
  invoiceNumber: 'INV-2627-01051',
  customerId: 'cust-501',
  customerName: 'Sivasanjith G',
  customerPhone: '+919943517648',
  address: {
    id: 'addr-501',
    customerId: 'cust-501',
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
  subtotalPaise: 112000,
  comboDiscountPaise: 0,
  couponDiscountPaise: 0,
  walletUsedPaise: 0,
  pointsUsed: 0,
  pointsDiscountPaise: 0,
  shippingPaise: 0,
  codFeePaise: 0,
  taxableValuePaise: 106667,
  taxPaise: 5333,
  roundOffPaise: 0,
  totalPaise: 112000,
  source: 'whatsapp',
  giftMessage: 'Delivery Slot: Morning Fresh (8 AM - 12 PM) | Madurai Malli Gift Wrap & Blessing Card',
  notes: '',
  courierName: 'Direct Mill / WhatsApp',
  packingChecklist: { rightItems: false, leakProofSeal: false, packingPhotoUrl: '', invoiceInside: false },
  items: [
    {
      id: 'oi-1',
      productId: 'prod-groundnut',
      variantId: 'var-gn-1l',
      batchId: 'batch-gn-1',
      batchNumber: 'BATCH-GN-2612',
      nameEn: 'Chekku Groundnut Oil',
      nameTa: 'செக்கு கடலை எண்ணெய்',
      sizeLabel: '1 L',
      image: '',
      qty: 2,
      unitPricePaise: 36000,
      costPaise: 24000,
      hsnCode: '1508',
      gstPercent: 5,
      taxPaise: 3429,
    },
    {
      id: 'oi-2',
      productId: 'prod-sesame',
      variantId: 'var-se-1l',
      batchId: 'batch-se-1',
      batchNumber: 'BATCH-SE-2612',
      nameEn: 'Chekku Gingelly Oil',
      nameTa: 'செக்கு நல்லெண்ணெய்',
      sizeLabel: '1 L',
      image: '',
      qty: 1,
      unitPricePaise: 40000,
      costPaise: 28000,
      hsnCode: '1515',
      gstPercent: 5,
      taxPaise: 1904,
    },
  ],
  events: [],
  placedAt: '2026-11-25T03:08:08.379Z',
  updatedAt: '2026-11-25T03:08:08.379Z',
};

test('generateWhatsappTemplateFromSupabaseOrder fetches order from Supabase reader and produces zero-emoji structured template with links', async () => {
  const storage = {
    async getOrderDirectByNumberOrId(id: string) {
      return id === 'AURA-2026-1051' ? mockSupabaseOrder : null;
    },
  };

  const res = await generateWhatsappTemplateFromSupabaseOrder({
    orderNumberOrId: 'AURA-2026-1051',
    storage,
    origin: 'https://aurachekku.vercel.app',
    settings: {
      businessName: 'Aura Chekku Oil Mill',
      supportWhatsapp: '+91 99435 17648',
      address: '85, E Masi St, Madurai - 625001',
    },
  });

  assert.equal(res.ok, true);
  if (!res.ok) return;

  assert.equal(res.source, 'supabase');
  assert.equal(res.orderNumber, 'AURA-2026-1051');
  assert.equal(res.invoiceNumber, 'INV-2627-01051');
  assert.equal(res.invoiceUrl, 'https://aurachekku.vercel.app/api/v1/orders/AURA-2026-1051/invoice');
  assert.equal(res.trackUrl, 'https://aurachekku.vercel.app/track?order=AURA-2026-1051');
  assert.equal(EMOJI_REGEX.test(res.message), false, 'Supabase WhatsApp template must contain zero emojis');
  assert.match(res.message, /ORDER SUMMARY/);
  assert.match(res.message, /Chekku Groundnut Oil/);
  assert.match(res.message, /Chekku Gingelly Oil/);
  assert.match(res.message, /Rupees One Thousand One Hundred and Twenty Only/);
  assert.match(res.message, /Madurai Malli Gift Wrap/);
  assert.match(res.message, /https:\/\/aurachekku\.vercel\.app\/api\/v1\/orders\/AURA-2026-1051\/invoice/);
  assert.match(res.message, /https:\/\/aurachekku\.vercel\.app\/track\?order=AURA-2026-1051/);
  assert.ok(res.whatsappUrl.startsWith('https://wa.me/919943517648?text='));
});

test('generateWhatsappTemplateFromSupabaseOrder returns structured errors for empty or missing orders', async () => {
  const emptyStorage = {
    async getOrderDirectByNumberOrId() {
      return null;
    },
  };

  const invalid = await generateWhatsappTemplateFromSupabaseOrder({
    orderNumberOrId: '   ',
    storage: emptyStorage,
  });
  assert.equal(invalid.ok, false);
  if (!invalid.ok) assert.equal(invalid.code, 'INVALID_IDENTIFIER');

  const missing = await generateWhatsappTemplateFromSupabaseOrder({
    orderNumberOrId: 'AURA-2026-9999',
    storage: emptyStorage,
  });
  assert.equal(missing.ok, false);
  if (!missing.ok) assert.equal(missing.code, 'ORDER_NOT_FOUND');
});
