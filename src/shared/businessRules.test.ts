import test from 'node:test';
import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import {
  allocateBatchesFEFO,
  buildAdminRevenueSeries,
  buildGstHsnSummary,
  buildProductPerformanceSummary,
  calculateCourierRates,
  calculatePriceAndDiscounts,
  canTransitionOrderStatus,
  computeBillableWeightGrams,
  computeFlashDiscountPricePaise,
  computeProduct30dSalesMap,
  fuzzyMatchProducts,
  getVariantImage,
  normalizeIndianPhone,
  validatePromotionMargin,
} from './businessRules';
import type { Batch, ComboOffer, Coupon, CourierPartner, Customer, Order, Product, ShippingRule } from './types';
import { createSeedDatabase } from '../server/seedData';
import { WHOLESALE_CATALOG_SKUS } from './wholesaleCatalog';
import { verifyRazorpaySignature } from '../server/razorpay';

test('normalizeIndianPhone formats 10-digit, 0-prefix, and 91-prefix numbers to E.164', () => {
  assert.equal(normalizeIndianPhone('9876543210'), '+919876543210');
  assert.equal(normalizeIndianPhone('098765 43210'), '+919876543210');
  assert.equal(normalizeIndianPhone('+91 98765-43210'), '+919876543210');
  assert.equal(normalizeIndianPhone('12345'), null);
});

test('canTransitionOrderStatus enforces exact Section 17.7 state machine', () => {
  assert.equal(canTransitionOrderStatus('confirmed', 'packed'), true);
  assert.equal(canTransitionOrderStatus('confirmed', 'delivered'), false);
  assert.equal(canTransitionOrderStatus('packed', 'shipped'), true);
  assert.equal(canTransitionOrderStatus('delivered', 'cancelled'), false);
  assert.equal(canTransitionOrderStatus('rto_received', 'refunded'), true);
});

test('allocateBatchesFEFO selects oldest best-before batch first and blocks negative stock', () => {
  const batches: Batch[] = [
    {
      id: 'b2',
      batchNumber: 'BATCH-B',
      productId: 'p1',
      productNameEn: 'Groundnut Oil',
      variantId: 'v1',
      sizeLabel: '1 L',
      pressedOn: '2026-11-01',
      bestBefore: '2027-05-01',
      seedSource: 'Pollachi',
      qtyMade: 20,
      qtyAvailable: 10,
      labReportUrl: '/lab/b2.pdf',
      labSummary: { ffaPercent: '0.2%', peroxideValue: '1.1', moisturePercent: '0.05%', adulterationTest: 'Passed — 0% Mineral/Argemone Oil', testedLab: 'NABL Lab' },
      status: 'active',
    },
    {
      id: 'b1',
      batchNumber: 'BATCH-A',
      productId: 'p1',
      productNameEn: 'Groundnut Oil',
      variantId: 'v1',
      sizeLabel: '1 L',
      pressedOn: '2026-10-01',
      bestBefore: '2027-04-01',
      seedSource: 'Pollachi',
      qtyMade: 20,
      qtyAvailable: 3,
      labReportUrl: '/lab/b1.pdf',
      labSummary: { ffaPercent: '0.2%', peroxideValue: '1.1', moisturePercent: '0.05%', adulterationTest: 'Passed — 0% Mineral/Argemone Oil', testedLab: 'NABL Lab' },
      status: 'near_expiry',
    },
  ];

  const okRes = allocateBatchesFEFO(batches, 'v1', 5);
  assert.equal(okRes.ok, true);
  if (okRes.ok) {
    assert.deepEqual(okRes.allocations, [
      { batchId: 'b1', batchNumber: 'BATCH-A', qty: 3 },
      { batchId: 'b2', batchNumber: 'BATCH-B', qty: 2 },
    ]);
  }

  const failRes = allocateBatchesFEFO(batches, 'v1', 20);
  assert.equal(failRes.ok, false);
  if (!failRes.ok) {
    assert.equal(failRes.available, 13);
  }
});

test('computeBillableWeightGrams uses larger of real weight and box volumetric weight', () => {
  // 1L bottle real weight 1050g, box 12x12x28 cm -> vol = 4032/5000 = 807g -> real wins
  assert.equal(computeBillableWeightGrams(1050, { l: 12, w: 12, h: 28 }, 2), 2100);
  // Light bulky box 30x30x30 cm = 5400g vol vs 1000g real -> vol wins
  assert.equal(computeBillableWeightGrams(1000, { l: 30, w: 30, h: 30 }, 1), 5400);
});

test('calculatePriceAndDiscounts applies exact discount order, GST breakup, and paise precision', () => {
  const sampleProduct: Product = {
    id: 'p1',
    slug: 'groundnut-oil',
    categorySlug: 'groundnut',
    useType: 'chekku_oils',
    nameEn: 'Wood-Pressed Groundnut Oil',
    nameTa: 'மரச்செக்கு கடலை எண்ணெய்',
    shortTagEn: 'Everyday cooking',
    shortTagTa: 'தினசரி சமையலுக்கு',
    descriptionEn: 'Pure oil',
    descriptionTa: 'சுத்தமான எண்ணெய்',
    benefitsEn: [],
    benefitsTa: [],
    howToUseEn: '',
    howToUseTa: '',
    nutrition: { energyKcal: 884, totalFatG: 100, mufaG: 46, pufaG: 32, transFatG: 0 },
    storageEn: '',
    storageTa: '',
    shelfLifeDays: 180,
    hsnCode: '1508',
    gstPercent: 5,
    attributes: { bestForEn: 'Cooking', bestForTa: 'சமையல்', strength: 3, purityBadgeEn: 'Lab Tested', purityBadgeTa: 'ஆய்வக பரிசோதனை' },
    badges: ['best_seller'],
    images: [],
    status: 'live',
    rating: 4.9,
    reviewCount: 10,
    salesLast30Days: 100,
    seoTitle: '',
    seoDescription: '',
    variants: [
      {
        id: 'v1',
        productId: 'p1',
        sku: 'GN-1L',
        sizeLabel: '1 L',
        volumeMl: 1000,
        weightGrams: 1050,
        boxDimensionsCm: { l: 11, w: 11, h: 28 },
        mrpPaise: 42000,
        pricePaise: 38000, // Rs 380
        costPaise: 24000,
        barcode: '890123456001',
        onHand: 50,
        reserved: 0,
        minLevel: 10,
        isActive: true,
      },
    ],
  };

  const combos: ComboOffer[] = [
    { id: 'c1', titleEn: 'Buy 3+ Save 5%', titleTa: '3+ வாங்கினால் 5% தள்ளுபடி', ruleTextEn: '', ruleTextTa: '', minQty: 3, discountPercent: 5, autoApply: true, isActive: true },
  ];

  const coupons: Coupon[] = [
    {
      id: 'cp1',
      code: 'AURA10',
      type: 'percent',
      value: 10,
      minOrderPaise: 50000,
      maxDiscountPaise: 20000,
      usageLimit: 100,
      usedCount: 5,
      perCustomerLimit: 2,
      customerGroup: 'All',
      firstOrderOnly: false,
      stackable: false,
      startsAt: '2025-01-01T00:00:00Z',
      endsAt: '2028-01-01T00:00:00Z',
      revenuePaise: 0,
      isActive: true,
      approvalStatus: 'approved',
    },
  ];

  const shippingRule: ShippingRule = {
    freeAbovePaise: 149900,
    flatLocalPaise: 6000,
    flatNationalPaise: 9500,
    codEnabled: true,
    codFeePaise: 4000,
    codMaxOrderPaise: 500000,
    codAllowedPincodePrefixes: ['6'],
    blockedPincodes: ['999999'],
    selectionStrategy: 'cheapest',
  };

  const customer: Customer = {
    id: 'cust1',
    name: 'Karthik',
    phone: '+919876543210',
    email: 'k@example.com',
    language: 'en',
    group: 'Regular',
    walletPaise: 5000, // Rs 50
    auraPoints: 100,
    referralCode: 'AURA-K1',
    totalOrders: 2,
    totalSpentPaise: 100000,
    failedCodCount: 0,
    codAllowed: true,
    marketingConsent: true,
    blocked: false,
    notes: '',
    city: 'Chennai',
    pincode: '600001',
    createdAt: '2026-01-01T00:00:00Z',
  };

  const breakdown = calculatePriceAndDiscounts({
    lines: [{ productId: 'p1', variantId: 'v1', qty: 3 }],
    products: [sampleProduct],
    flashSales: [],
    combos,
    coupons,
    couponCode: 'AURA10',
    customer,
    useWalletPaise: 5000,
    usePoints: 50,
    pointValuePaise: 100, // Rs 1 per point
    shippingRule,
    stateCode: 'Tamil Nadu',
  });

  // Subtotal: 3 * 38000 = 114000
  assert.equal(breakdown.subtotalPaise, 114000);
  // Combo 5%: 5700 -> remaining 108300
  assert.equal(breakdown.comboDiscountPaise, 5700);
  // Coupon 10% of 108300 = 10830 -> remaining 97470
  assert.equal(breakdown.couponDiscountPaise, 10830);
  // Wallet 5000 + Points 5000 = 10000 -> net product = 87470
  assert.equal(breakdown.walletUsedPaise, 5000);
  assert.equal(breakdown.pointsDiscountPaise, 5000);
  // Free shipping threshold 149900 not reached (after combo+coupon = 97470) -> shipping = 6000
  assert.equal(breakdown.shippingPaise, 6000);
  assert.equal(breakdown.totalPaise, 87470 + 6000);
  assert.equal(breakdown.cgstPaise + breakdown.sgstPaise, breakdown.taxPaise);
});

test('validatePromotionMargin blocks offers below minimum profit margin', () => {
  const blocked = validatePromotionMargin({
    costPaise: 24000,
    sellPaise: 30000,
    discountPercent: 30, // 21000 sell < 24000 cost
    minMarginPercent: 15,
    approvalLimitPercent: 15,
  });
  assert.equal(blocked.allowed, false);

  const needsApproval = validatePromotionMargin({
    costPaise: 20000,
    sellPaise: 40000,
    discountPercent: 25, // 30000 sell -> 33.3% margin, >15% approval limit
    minMarginPercent: 15,
    approvalLimitPercent: 15,
  });
  assert.equal(needsApproval.allowed, true);
  assert.equal(needsApproval.needsOwnerApproval, true);
});

test('calculateCourierRates tags cheapest and fastest and blocks restricted pincodes', () => {
  const partners: CourierPartner[] = [
    { id: 'c1', code: 'shiprocket', name: 'Shiprocket Express', isActive: true, priority: 1, accountStatus: 'connected', pickupAddress: 'Pollachi', pickupPincode: '642001', walletBalancePaise: 500000, baseRatePaise: 5500, per500gPaise: 2000, avgDeliveryDays: 3, failureRatePercent: 1.5, damageRatePercent: 0.4, avgCostPaise: 6500 },
    { id: 'c2', code: 'bluedart' as unknown as CourierPartner['code'], name: 'DTDC Air', isActive: true, priority: 2, accountStatus: 'connected', pickupAddress: 'Pollachi', pickupPincode: '642001', walletBalancePaise: 500000, baseRatePaise: 8500, per500gPaise: 2500, avgDeliveryDays: 2, failureRatePercent: 1.1, damageRatePercent: 0.2, avgCostPaise: 9000 },
  ];
  const rule: ShippingRule = {
    freeAbovePaise: 200000,
    flatLocalPaise: 6000,
    flatNationalPaise: 9000,
    codEnabled: true,
    codFeePaise: 4000,
    codMaxOrderPaise: 500000,
    codAllowedPincodePrefixes: ['6'],
    blockedPincodes: ['999999'],
    selectionStrategy: 'cheapest',
  };

  const blocked = calculateCourierRates({ partners, rule, pincode: '999999', weightGrams: 1000, subtotalAfterDiscountsPaise: 50000, isCod: false });
  assert.equal(blocked.serviceable, false);

  const tn = calculateCourierRates({ partners, rule, pincode: '600001', weightGrams: 1000, subtotalAfterDiscountsPaise: 50000, isCod: true });
  assert.equal(tn.serviceable, true);
  assert.equal(tn.codAvailable, true);
  assert.equal(tn.options[0].isCheapest, true);
  assert.equal(tn.options[1].isFastest, true);
});

test('fuzzyMatchProducts handles minor spelling typos in English and Tamil', () => {
  const products: Product[] = [
    {
      id: 'p1',
      slug: 'groundnut-oil',
      categorySlug: 'groundnut',
      useType: 'chekku_oils',
      nameEn: 'Wood-Pressed Groundnut Oil',
      nameTa: 'மரச்செக்கு கடலை எண்ணெய்',
      shortTagEn: '',
      shortTagTa: '',
      descriptionEn: '',
      descriptionTa: '',
      benefitsEn: [],
      benefitsTa: [],
      howToUseEn: '',
      howToUseTa: '',
      nutrition: { energyKcal: 884, totalFatG: 100, mufaG: 46, pufaG: 32, transFatG: 0 },
      storageEn: '',
      storageTa: '',
      shelfLifeDays: 180,
      hsnCode: '1508',
      gstPercent: 5,
      attributes: { bestForEn: 'Deep frying', bestForTa: '', strength: 3, purityBadgeEn: '', purityBadgeTa: '' },
      badges: [],
      images: [],
      status: 'live',
      rating: 4.9,
      reviewCount: 1,
      salesLast30Days: 1,
      seoTitle: '',
      seoDescription: '',
      variants: [],
    },
  ];
  assert.equal(fuzzyMatchProducts(products, 'grounnut').length, 1);
  assert.equal(fuzzyMatchProducts(products, 'கடலை').length, 1);
});

test('createSeedDatabase contains exclusively the 9 official brochure products (12 SKUs)', () => {
  const seeded = createSeedDatabase();
  assert.equal(seeded.products.length, 9);
  const ids = seeded.products.map((p) => p.id).sort();
  assert.deepEqual(ids, [
    'prod-coconut',
    'prod-groundnut',
    'prod-health-mix',
    'prod-herbal-jaggery',
    'prod-kavuni-kali',
    'prod-ragi-malt',
    'prod-sesame',
    'prod-ulundhu-kali',
    'prod-vendaya-kali',
  ]);
  const skus = seeded.products.flatMap((p) => p.variants.map((v) => v.sku)).sort();
  assert.deepEqual(skus, [
    'AU-101',
    'AU-102',
    'AU-103',
    'AU-104',
    'AU-105',
    'AU-106',
    'AU-201',
    'AU-202',
    'AU-203',
    'AU-204',
    'AU-205',
    'AU-206',
  ]);
});

test('retail prices include +40 INR for oils and +30 INR for other items over wholesale rates and calculatePriceAndDiscounts uses exact retail rates', () => {
  const seeded = createSeedDatabase();
  const wholesaleByCode = new Map(WHOLESALE_CATALOG_SKUS.map((s) => [s.code, s] as const));

  for (const prod of seeded.products) {
    const expectedExtraInr = prod.categorySlug === 'chekku-oils' ? 40 : 30;
    for (const v of prod.variants) {
      const ws = wholesaleByCode.get(v.sku);
      assert.ok(ws, `Missing wholesale SKU ${v.sku}`);
      const expectedRetailPaise = (ws.rateInr + expectedExtraInr) * 100;
      assert.equal(
        v.pricePaise,
        expectedRetailPaise,
        `${v.sku} retail should be wholesale ₹${ws.rateInr} + ₹${expectedExtraInr}`
      );

      // Verify cart & checkout total calculation uses exact Retail Rate (never wholesale rate)
      const breakdown = calculatePriceAndDiscounts({
        lines: [{ productId: prod.id, variantId: v.id, qty: 1 }],
        products: seeded.products,
        flashSales: seeded.siteConfig.flashSales,
        combos: seeded.siteConfig.combos,
        coupons: seeded.siteConfig.coupons,
        pointValuePaise: 100,
        shippingRule: seeded.shippingRule,
        pincode: '625001',
        city: 'Madurai',
      });
      assert.equal(
        breakdown.subtotalPaise,
        expectedRetailPaise,
        `${v.sku} cart subtotal must equal exact retail rate ₹${ws.rateInr + expectedExtraInr}, not wholesale ₹${ws.rateInr}`
      );
      assert.equal(
        breakdown.totalPaise,
        expectedRetailPaise,
        `${v.sku} Madurai total must equal exact retail rate ₹${ws.rateInr + expectedExtraInr}`
      );
    }
  }
});

test('computeFlashDiscountPricePaise computes flash sale rate and savings accurately', () => {
  const res = computeFlashDiscountPricePaise(39000, 10);
  assert.equal(res.flashPricePaise, 35100);
  assert.equal(res.savedPaise, 3900);

  const halfLitre = computeFlashDiscountPricePaise(22500, 10);
  assert.equal(halfLitre.flashPricePaise, 20250);
  assert.equal(halfLitre.savedPaise, 2250);
});

test('buildAdminRevenueSeries and computeProduct30dSalesMap aggregate only real non-cancelled orders', () => {
  const now = new Date('2026-11-17T10:00:00Z');
  const emptySeries = buildAdminRevenueSeries([], 7, now);
  assert.equal(emptySeries.length, 7);
  assert.equal(emptySeries.every((p) => p.revenuePaise === 0 && p.ordersCount === 0), true);

  const sampleOrders = [
    {
      id: 'o1',
      status: 'confirmed',
      totalPaise: 54000,
      placedAt: '2026-11-17T08:00:00Z',
      items: [{ productId: 'prod-coconut', qty: 2 }],
    },
    {
      id: 'o2',
      status: 'cancelled',
      totalPaise: 99000,
      placedAt: '2026-11-17T09:00:00Z',
      items: [{ productId: 'prod-coconut', qty: 5 }],
    },
  ] as unknown as Order[];

  const series = buildAdminRevenueSeries(sampleOrders, 7, now);
  assert.equal(series[6].revenuePaise, 54000);
  assert.equal(series[6].ordersCount, 1);

  const salesMap = computeProduct30dSalesMap(sampleOrders, now);
  assert.equal(salesMap['prod-coconut'], 2);
});

test('verifyRazorpaySignature validates HMAC-SHA256 signatures strictly', () => {
  const secret = 'rzp_test_secret_12345';
  const orderId = 'order_ABC123';
  const paymentId = 'pay_XYZ789';
  const validSig = crypto.createHmac('sha256', secret).update(`${orderId}|${paymentId}`).digest('hex');

  assert.equal(
    verifyRazorpaySignature({
      razorpayOrderId: orderId,
      razorpayPaymentId: paymentId,
      razorpaySignature: validSig,
      keySecret: secret,
    }),
    true
  );

  assert.equal(
    verifyRazorpaySignature({
      razorpayOrderId: orderId,
      razorpayPaymentId: paymentId,
      razorpaySignature: 'tampered_signature',
      keySecret: secret,
    }),
    false
  );
});

test('createSeedDatabase contains zero fake transactional data and Madurai store contact info', () => {
  const seeded = createSeedDatabase();
  assert.equal(seeded.orders.length, 0);
  assert.equal(seeded.customers.length, 0);
  assert.equal(seeded.addresses.length, 0);
  assert.equal(seeded.shipments.length, 0);
  assert.equal(seeded.codRemittances.length, 0);
  assert.equal(seeded.claims.length, 0);
  assert.equal(seeded.tickets.length, 0);
  assert.equal(seeded.subscriptions.length, 0);
  assert.equal(seeded.stockMovements.length, 0);
  assert.equal(seeded.auditLogs.length, 0);
  assert.equal(seeded.notifications.length, 0);

  assert.equal(seeded.settings.businessName, 'Aura Chekku Oil Mill');
  assert.equal(seeded.settings.address, '85, E Masi St, Kamarajar Salai, Madurai Main, Madurai, Tamil Nadu 625001');
  assert.equal(seeded.settings.supportPhone, '+91 99441 63620');
  assert.equal(seeded.settings.supportWhatsapp, '+919943517648');
});

test('getVariantImage selects 500 mL bottle photo when available', () => {
  const seeded = createSeedDatabase();
  const coconut = seeded.products.find((p) => p.id === 'prod-coconut')!;
  const v1L = coconut.variants.find((v) => v.sizeLabel === '1 L')!;
  const v500ml = coconut.variants.find((v) => v.sizeLabel === '500 mL')!;
  assert.ok(coconut.images[1]?.includes('500ml'), 'Coconut oil should include 500ml image');
  assert.equal(getVariantImage(coconut, v1L), coconut.images[0]);
  assert.equal(getVariantImage(coconut, v500ml), coconut.images[1]);
});

test('buildGstHsnSummary splits intra-state CGST+SGST vs inter-state IGST and excludes cancelled orders', () => {
  const orders = [
    {
      id: 'o1',
      status: 'confirmed',
      address: { state: 'Tamil Nadu' },
      items: [
        {
          productId: 'prod-coconut',
          nameEn: 'Chekku Coconut Oil',
          qty: 2,
          unitPricePaise: 39000,
          costPaise: 24000,
          hsnCode: '1513',
          gstPercent: 5,
          taxPaise: 3714,
        },
      ],
    },
    {
      id: 'o2',
      status: 'shipped',
      address: { state: 'Karnataka' },
      items: [
        {
          productId: 'prod-groundnut',
          nameEn: 'Chekku Groundnut Oil',
          qty: 1,
          unitPricePaise: 34000,
          costPaise: 21000,
          hsnCode: '1508',
          gstPercent: 5,
          taxPaise: 1619,
        },
      ],
    },
    {
      id: 'o3',
      status: 'cancelled',
      address: { state: 'Tamil Nadu' },
      items: [
        {
          productId: 'prod-coconut',
          nameEn: 'Chekku Coconut Oil',
          qty: 10,
          unitPricePaise: 39000,
          costPaise: 24000,
          hsnCode: '1513',
          gstPercent: 5,
          taxPaise: 18571,
        },
      ],
    },
  ] as unknown as Order[];

  const hsnRows = buildGstHsnSummary(orders);
  assert.equal(hsnRows.length, 2);
  const hsn1508 = hsnRows.find((r) => r.hsnCode === '1508')!;
  const hsn1513 = hsnRows.find((r) => r.hsnCode === '1513')!;
  assert.equal(hsn1513.unitsSold, 2);
  assert.equal(hsn1513.cgstPaise + hsn1513.sgstPaise, 3714);
  assert.equal(hsn1513.igstPaise, 0);
  assert.equal(hsn1508.igstPaise, 1619);
  assert.equal(hsn1508.cgstPaise, 0);
});

test('buildProductPerformanceSummary computes per-SKU revenue, cost, net profit, and margin percent', () => {
  const seeded = createSeedDatabase();
  const orders = [
    {
      id: 'o1',
      status: 'delivered',
      address: { state: 'Tamil Nadu' },
      items: [
        {
          productId: 'prod-coconut',
          nameEn: 'Chekku Coconut Oil',
          qty: 2,
          unitPricePaise: 39000,
          costPaise: 24000,
          hsnCode: '1513',
          gstPercent: 5,
          taxPaise: 3714,
        },
      ],
    },
  ] as unknown as Order[];

  const summary = buildProductPerformanceSummary(orders, seeded.products);
  const coco = summary.find((s) => s.productId === 'prod-coconut')!;
  assert.equal(coco.unitsSold, 2);
  assert.equal(coco.grossRevenuePaise, 78000);
  assert.equal(coco.costPaise, 48000);
  assert.equal(coco.taxPaise, 3714);
  assert.equal(coco.netProfitPaise, 78000 - 3714 - 48000);
  assert.ok(coco.marginPercent > 30);
});

test('isMaduraiPincode and calculateDelhiveryQuote enforce FREE delivery inside Madurai (625xxx) and scraped Delhivery Business rates outside Madurai', async () => {
  const { isMaduraiPincode, calculateDelhiveryQuote } = await import('./delhiveryRates');
  assert.equal(isMaduraiPincode('625001'), true);
  assert.equal(isMaduraiPincode('625020', 'Madurai'), true);
  assert.equal(isMaduraiPincode('600001', 'Chennai'), false);

  // Inside Madurai -> Rs 0
  const mduQuote = calculateDelhiveryQuote({ pincode: '625001', weightGrams: 1120 });
  assert.equal(mduQuote.isInsideMadurai, true);
  assert.equal(mduQuote.zoneCode, 'madurai_local');
  assert.equal(mduQuote.surfaceTotalPaise, 0);

  // Outside Madurai Zone B (Chennai 600001) -> 500g = Rs 78 (7800 paise), 1120g = Rs 129 (12900 paise)
  const chennai500 = calculateDelhiveryQuote({ pincode: '600001', weightGrams: 500 });
  assert.equal(chennai500.isInsideMadurai, false);
  assert.equal(chennai500.zoneCode, 'zone_b_regional');
  assert.equal(chennai500.surfaceTotalPaise, 7800);

  const chennai1L = calculateDelhiveryQuote({ pincode: '600001', weightGrams: 1120 });
  assert.equal(chennai1L.surfaceTotalPaise, 12900);

  // Outside Madurai Zone C/D (Mumbai 400001) -> 500g = Rs 124 (12400 paise), 1120g = Rs 215 (21500 paise)
  const mumbai500 = calculateDelhiveryQuote({ pincode: '400001', weightGrams: 500 });
  assert.equal(mumbai500.zoneCode, 'zone_cd_national');
  assert.equal(mumbai500.surfaceTotalPaise, 12400);

  // Outside Madurai Zone E (Guwahati 781001) -> 500g = Rs 149 (14900 paise)
  const ne500 = calculateDelhiveryQuote({ pincode: '781001', weightGrams: 500 });
  assert.equal(ne500.zoneCode, 'zone_e_special');
  assert.equal(ne500.surfaceTotalPaise, 14900);

  // Verify calculatePriceAndDiscounts uses FREE for 625001 and Delhivery rate for 600001
  const seeded = createSeedDatabase();
  const coco = seeded.products.find((p) => p.id === 'prod-coconut')!;
  const v500 = coco.variants.find((v) => v.sizeLabel === '500 mL')!;

  const mduBreakdown = calculatePriceAndDiscounts({
    lines: [{ productId: coco.id, variantId: v500.id, qty: 1 }],
    products: seeded.products,
    flashSales: [],
    combos: [],
    coupons: [],
    pointValuePaise: 100,
    shippingRule: seeded.shippingRule,
    pincode: '625001',
    city: 'Madurai',
  });
  assert.equal(mduBreakdown.isInsideMadurai, true);
  assert.equal(mduBreakdown.shippingPaise, 0);

  const chennaiBreakdown = calculatePriceAndDiscounts({
    lines: [{ productId: coco.id, variantId: v500.id, qty: 1 }],
    products: seeded.products,
    flashSales: [],
    combos: [],
    coupons: [],
    pointValuePaise: 100,
    shippingRule: seeded.shippingRule,
    pincode: '600001',
    city: 'Chennai',
  });
  assert.equal(chennaiBreakdown.isInsideMadurai, false);
  // 500mL bottle weightGrams is 560g -> S_501G_2KG slab in Zone B = Rs 129 (12900 paise)
  assert.equal(chennaiBreakdown.shippingPaise, 12900);
});



