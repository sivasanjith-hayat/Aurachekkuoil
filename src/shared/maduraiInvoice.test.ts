import test from 'node:test';
import assert from 'node:assert/strict';
import {
  amountToIndianWords,
  escapeHtml,
  renderMaduraiHeritageInvoiceHtml,
} from './maduraiInvoice';
import type { Order, StoreSettings } from './types';

const sampleSettings: StoreSettings = {
  businessName: 'Aura Chekku Oil Mill',
  legalName: 'Aura Chekku Oil Mill Pvt Ltd',
  gstin: '33AABCA1234F1Z5',
  fssaiNumber: '12424012000123',
  grievanceOfficer: 'Sivasanjith',
  address: '42 Vaagai Mill Street, Madurai - 625001, Tamil Nadu',
  supportPhone: '+91 99435 17648',
  supportWhatsapp: '+91 99435 17648',
  supportEmail: 'hello@aurachekku.in',
  invoicePrefix: 'AURA-INV-',
  minProfitMarginPercent: 20,
  discountApprovalLimitPercent: 15,
  refundApprovalLimitPaise: 100000,
  stockReservationMinutes: 15,
  pointsPer10Rupees: 1,
  pointValuePaise: 100,
  dailySalesGoalPaise: 1500000,
  roundOffTotal: true,
  templates: [],
};

const sampleOrder: Order = {
  id: 'ord-madurai-1',
  orderNumber: 'AURA-2026-1105',
  invoiceNumber: 'AURA-INV-01105',
  customerId: 'cust-1',
  customerName: 'Meenakshi <Sundaram>',
  customerPhone: '+919876543210',
  customerEmail: 'meenakshi@example.com',
  address: {
    id: 'addr-1',
    customerId: 'cust-1',
    name: 'Meenakshi Sundaram',
    phone: '+919876543210',
    line1: '18 South Chitrai Street, Near Meenakshi Temple',
    city: 'Madurai',
    state: 'Tamil Nadu',
    pincode: '625001',
    isDefault: true,
  },
  status: 'confirmed',
  paymentStatus: 'none',
  paymentMethod: 'direct',
  subtotalPaise: 74000,
  comboDiscountPaise: 0,
  couponDiscountPaise: 0,
  walletUsedPaise: 0,
  pointsUsed: 0,
  pointsDiscountPaise: 0,
  shippingPaise: 0,
  codFeePaise: 0,
  taxableValuePaise: 70476,
  taxPaise: 3524,
  roundOffPaise: 0,
  totalPaise: 74000,
  source: 'whatsapp',
  giftMessage: 'Slot: Morning Fresh (8 AM - 12 PM) | Madurai Malli Gift Note: Happy Pongal!',
  notes: '',
  courierName: 'Direct Mill / WhatsApp',
  packingChecklist: { rightItems: false, leakProofSeal: false, packingPhotoUrl: '', invoiceInside: false },
  items: [
    {
      id: 'oi-1',
      productId: 'prod-1',
      variantId: 'var-1',
      batchId: 'b-1',
      batchNumber: 'MDU-GN-2611',
      nameEn: 'Chekku Groundnut Oil',
      nameTa: 'மரச்செக்கு கடலை எண்ணெய்',
      sizeLabel: '1 L',
      image: '',
      qty: 2,
      unitPricePaise: 37000,
      costPaise: 24000,
      hsnCode: '1508',
      gstPercent: 5,
      taxPaise: 3524,
    },
  ],
  events: [],
  placedAt: '2026-11-24T08:30:00.000Z',
  updatedAt: '2026-11-24T08:30:00.000Z',
};

test('escapeHtml safely escapes special HTML characters', () => {
  assert.equal(escapeHtml('<script>"x" & \'y\'</script>'), '&lt;script&gt;&quot;x&quot; &amp; &#39;y&#39;&lt;/script&gt;');
});

test('amountToIndianWords converts paise to accurate Indian Rupee words', () => {
  assert.equal(amountToIndianWords(0), 'Rupees Zero Only');
  assert.equal(amountToIndianWords(74000), 'Rupees Seven Hundred and Forty Only');
  assert.equal(amountToIndianWords(125050), 'Rupees One Thousand Two Hundred and Fifty and Fifty Paise Only');
  assert.equal(amountToIndianWords(10500000), 'Rupees One Lakh Five Thousand Only');
});

test('renderMaduraiHeritageInvoiceHtml renders Meenakshi Gopuram, green parrots, Madurai Malli garland, GST details, and escapes customer inputs', () => {
  const html = renderMaduraiHeritageInvoiceHtml({
    order: sampleOrder,
    settings: sampleSettings,
    invoiceUrl: 'https://aura.example.com/api/v1/orders/AURA-2026-1105/invoice',
    whatsappShareUrl: 'https://wa.me/919943517648?text=hello',
  });

  assert.match(html, /ஸ்ரீ மீனாட்சி அம்மன் துணை/);
  assert.match(html, /id="meenakshiGopuram"/);
  assert.match(html, /id="maduraiParrot"/);
  assert.match(html, /id="malliFlower"/);
  assert.match(html, /AURA-INV-01105/);
  assert.match(html, /AURA-2026-1105/);
  assert.match(html, /Chekku Groundnut Oil/);
  assert.match(html, /Rupees Seven Hundred and Forty Only/);
  assert.match(html, /Madurai Malli Gift/);
  assert.match(html, /Send Invoice on WhatsApp/);
  assert.match(html, /Print \/ Save Colorful PDF/);
  // XSS safety check
  assert.ok(!html.includes('Meenakshi <Sundaram>'));
  assert.ok(html.includes('Meenakshi &lt;Sundaram&gt;'));
});
