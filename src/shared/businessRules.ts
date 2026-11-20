import type {
  Batch,
  CartLineInput,
  ComboOffer,
  Coupon,
  CourierPartner,
  Customer,
  FlashSale,
  Order,
  OrderStatus,
  PriceBreakdown,
  Product,
  ProductVariant,
  ShippingRule,
} from './types.ts';
import {
  calculateDelhiveryQuote,
  classifyDelhiveryZone,
  DELHIVERY_ORIGIN,
  DELHIVERY_SCRAPED_RATE_CARD,
  isMaduraiPincode,
  type DelhiveryShipmentQuote,
} from './delhiveryRates.ts';

export {
  calculateDelhiveryQuote,
  classifyDelhiveryZone,
  DELHIVERY_ORIGIN,
  DELHIVERY_SCRAPED_RATE_CARD,
  isMaduraiPincode,
  type DelhiveryShipmentQuote,
};

export function formatINR(paise: number): string {
  const rupees = paise / 100;
  return new Intl.NumberFormat('en-IN', {
    style: 'currency',
    currency: 'INR',
    maximumFractionDigits: paise % 100 === 0 ? 0 : 2,
  }).format(rupees);
}

export function normalizeIndianPhone(input: string): string | null {
  const digits = input.replace(/\D/g, '');
  let core = digits;
  if (digits.length === 12 && digits.startsWith('91')) {
    core = digits.slice(2);
  } else if (digits.length === 11 && digits.startsWith('0')) {
    core = digits.slice(1);
  }
  if (!/^[6-9]\d{9}$/.test(core)) {
    return null;
  }
  return `+91${core}`;
}

export function isValidPincode(pincode: string): boolean {
  return /^[1-9]\d{5}$/.test(pincode.trim());
}

/**
 * Exact Order Status Flow from Section 17.7
 */
const ALLOWED_TRANSITIONS: Record<OrderStatus, OrderStatus[]> = {
  pending_payment: ['confirmed', 'cancelled'],
  cod_pending_otp: ['confirmed', 'cancelled'],
  confirmed: ['packed', 'cancelled'],
  packed: ['shipped', 'cancelled'],
  shipped: ['out_for_delivery', 'delivered', 'failed_delivery'],
  out_for_delivery: ['delivered', 'failed_delivery'],
  delivered: ['return_requested'],
  failed_delivery: ['out_for_delivery', 'rto'],
  rto: ['rto_received'],
  rto_received: ['refunded', 'shipped'],
  cancelled: [],
  return_requested: ['returned', 'refunded'],
  returned: ['refunded'],
  refunded: [],
};

export function canTransitionOrderStatus(from: OrderStatus, to: OrderStatus): boolean {
  if (from === to) return false;
  return ALLOWED_TRANSITIONS[from]?.includes(to) ?? false;
}

/**
 * FEFO: Choose batch with earliest best_before date first (oldest batch sold first).
 * Never allows negative stock.
 */
export function allocateBatchesFEFO(
  batches: Batch[],
  variantId: string,
  requiredQty: number
): { ok: true; allocations: Array<{ batchId: string; batchNumber: string; qty: number }> } | { ok: false; available: number } {
  if (requiredQty <= 0) {
    return { ok: true, allocations: [] };
  }

  const eligible = batches
    .filter((b) => b.variantId === variantId && b.qtyAvailable > 0 && b.status !== 'exhausted')
    .sort((a, b) => a.bestBefore.localeCompare(b.bestBefore));

  const totalAvailable = eligible.reduce((sum, b) => sum + b.qtyAvailable, 0);
  if (totalAvailable < requiredQty) {
    return { ok: false, available: totalAvailable };
  }

  const allocations: Array<{ batchId: string; batchNumber: string; qty: number }> = [];
  let remaining = requiredQty;

  for (const batch of eligible) {
    if (remaining <= 0) break;
    const take = Math.min(batch.qtyAvailable, remaining);
    allocations.push({
      batchId: batch.id,
      batchNumber: batch.batchNumber,
      qty: take,
    });
    remaining -= take;
  }

  return { ok: true, allocations };
}

/**
 * Volumetric weight rule (Section 17.7):
 * Weight is the larger of real weight and box volume weight (L * W * H / 5000 kg -> grams).
 */
export function computeBillableWeightGrams(
  weightGrams: number,
  box: { l: number; w: number; h: number },
  qty: number
): number {
  const realTotal = weightGrams * qty;
  const volSingleGrams = Math.ceil(((box.l * box.w * box.h) / 5000) * 1000);
  const volTotal = volSingleGrams * qty;
  return Math.max(realTotal, volTotal);
}

export interface CourierRateOption {
  partnerId: string;
  code: CourierPartner['code'];
  name: string;
  ratePaise: number;
  baseFreightPaise?: number;
  gstPaise?: number;
  estimatedDays: number;
  estimatedDate: string;
  zoneLabel?: string;
  slabLabel?: string;
  isCheapest?: boolean;
  isFastest?: boolean;
}

export function calculateCourierRates(params: {
  partners: CourierPartner[];
  rule: ShippingRule;
  pincode: string;
  city?: string;
  weightGrams: number;
  subtotalAfterDiscountsPaise: number;
  isCod: boolean;
  now?: Date;
}): {
  serviceable: boolean;
  codAvailable: boolean;
  isInsideMadurai: boolean;
  delhiveryQuote?: DelhiveryShipmentQuote;
  reason?: string;
  options: CourierRateOption[];
} {
  const { partners, rule, pincode, city, weightGrams, subtotalAfterDiscountsPaise, isCod, now = new Date() } = params;

  if (!isValidPincode(pincode)) {
    return {
      serviceable: false,
      codAvailable: false,
      isInsideMadurai: false,
      reason: 'Please enter a valid 6-digit Indian pincode.',
      options: [],
    };
  }

  if (rule.blockedPincodes.includes(pincode)) {
    return {
      serviceable: false,
      codAvailable: false,
      isInsideMadurai: false,
      reason: 'Sorry, delivery is currently unavailable to this pincode.',
      options: [],
    };
  }

  const delhiveryQuote = calculateDelhiveryQuote({
    pincode,
    city,
    weightGrams,
    subtotalPaise: subtotalAfterDiscountsPaise,
    isCod,
  });

  const codPrefixMatch =
    rule.codAllowedPincodePrefixes.length === 0 ||
    delhiveryQuote.isInsideMadurai ||
    rule.codAllowedPincodePrefixes.some((p) => pincode.startsWith(p));
  const codAvailable =
    rule.codEnabled &&
    codPrefixMatch &&
    subtotalAfterDiscountsPaise <= rule.codMaxOrderPaise;

  // Inside Madurai (625001–625999): FREE Delivery (₹0) across the mill's local van & partners
  if (delhiveryQuote.isInsideMadurai) {
    const est = new Date(now.getTime() + 1 * 24 * 60 * 60 * 1000);
    const estStr = est.toLocaleDateString('en-IN', { day: 'numeric', month: 'short' });
    const maduraiOption: CourierRateOption = {
      partnerId: 'cour-local-madurai',
      code: 'local',
      name: 'Madurai Local Mill Delivery (FREE)',
      ratePaise: 0,
      baseFreightPaise: 0,
      gstPaise: 0,
      estimatedDays: 1,
      estimatedDate: estStr,
      zoneLabel: delhiveryQuote.zoneLabel,
      slabLabel: delhiveryQuote.slabLabel,
      isCheapest: true,
      isFastest: true,
    };
    return {
      serviceable: true,
      codAvailable,
      isInsideMadurai: true,
      delhiveryQuote,
      options: [maduraiOption],
    };
  }

  const isTamilNadu = pincode.startsWith('6');
  const activePartners = partners
    .filter((p) => p.isActive && p.code !== 'local')
    .sort((a, b) => a.priority - b.priority);
  const weightUnits = Math.max(1, Math.ceil(weightGrams / 500));

  const options: CourierRateOption[] = activePartners.map((p) => {
    if (p.code === 'delhivery') {
      const days = delhiveryQuote.surfaceTatDays;
      const est = new Date(now.getTime() + days * 24 * 60 * 60 * 1000);
      return {
        partnerId: p.id,
        code: p.code,
        name: 'Delhivery Surface (Business Rate)',
        ratePaise: delhiveryQuote.surfaceTotalPaise,
        baseFreightPaise: delhiveryQuote.surfaceBasePaise,
        gstPaise: delhiveryQuote.surfaceGstPaise,
        estimatedDays: days,
        estimatedDate: est.toLocaleDateString('en-IN', { day: 'numeric', month: 'short' }),
        zoneLabel: delhiveryQuote.zoneLabel,
        slabLabel: delhiveryQuote.slabLabel,
      };
    }

    const zoneExtra = isTamilNadu ? 0 : 3500;
    const rawRate = p.baseRatePaise + (weightUnits - 1) * p.per500gPaise + zoneExtra;
    const ratePaise = p.code === 'dtdc' ? delhiveryQuote.expressTotalPaise : rawRate;
    const days = p.code === 'dtdc'
      ? delhiveryQuote.expressTatDays
      : isTamilNadu
        ? Math.max(1, p.avgDeliveryDays - 1)
        : p.avgDeliveryDays + 1;
    const est = new Date(now.getTime() + days * 24 * 60 * 60 * 1000);
    return {
      partnerId: p.id,
      code: p.code,
      name: p.code === 'dtdc' ? 'Delhivery Express Air' : p.name,
      ratePaise,
      estimatedDays: days,
      estimatedDate: est.toLocaleDateString('en-IN', { day: 'numeric', month: 'short' }),
      zoneLabel: delhiveryQuote.zoneLabel,
      slabLabel: delhiveryQuote.slabLabel,
    };
  });

  if (options.length > 0) {
    let minRate = Infinity;
    let minDays = Infinity;
    for (const o of options) {
      if (o.ratePaise < minRate) minRate = o.ratePaise;
      if (o.estimatedDays < minDays) minDays = o.estimatedDays;
    }
    const cheapestIdx = options.findIndex((o) => o.ratePaise === minRate);
    const fastestIdx = options.findIndex((o) => o.estimatedDays === minDays);
    if (cheapestIdx >= 0) options[cheapestIdx].isCheapest = true;
    if (fastestIdx >= 0) options[fastestIdx].isFastest = true;
  }

  if (isCod && !codAvailable) {
    return {
      serviceable: true,
      codAvailable: false,
      isInsideMadurai: false,
      delhiveryQuote,
      reason: `Cash on Delivery is unavailable for pincode ${pincode} or orders above ${formatINR(rule.codMaxOrderPaise)}.`,
      options,
    };
  }

  return {
    serviceable: true,
    codAvailable,
    isInsideMadurai: false,
    delhiveryQuote,
    options,
  };
}

/**
 * Price & discount calculation in exact order (Section 17.7):
 * 1. Variant price (or active flash sale price) & subscribe-and-save 5%
 * 2. Combo / Buy X get Y offers
 * 3. Coupon (percent or flat with min order & max cap)
 * 4. Wallet & Aura Drops redemption (capped to payable amount)
 * 5. Shipping charge (free above threshold) + optional COD fee
 * 6. GST tax breakup from tax-inclusive prices
 * 7. Optional round-off to nearest rupee
 */
export function calculatePriceAndDiscounts(params: {
  lines: CartLineInput[];
  products: Product[];
  flashSales: FlashSale[];
  combos: ComboOffer[];
  coupons: Coupon[];
  couponCode?: string;
  customer?: Customer | null;
  useWalletPaise?: number;
  usePoints?: number;
  pointValuePaise: number;
  shippingRule: ShippingRule;
  selectedShippingPaise?: number;
  pincode?: string;
  city?: string;
  isCod?: boolean;
  stateCode?: string; // 'Tamil Nadu' -> CGST+SGST, else IGST
  roundOffTotal?: boolean;
  now?: Date;
}): PriceBreakdown {
  const {
    lines,
    products,
    flashSales,
    combos,
    coupons,
    couponCode,
    customer,
    useWalletPaise = 0,
    usePoints = 0,
    pointValuePaise,
    shippingRule,
    selectedShippingPaise,
    pincode,
    city,
    isCod = false,
    stateCode = 'Tamil Nadu',
    roundOffTotal = false,
    now = new Date(),
  } = params;

  let subtotalPaise = 0;
  let subscriptionDiscountPaise = 0;
  let totalQty = 0;
  let weightedGstNumerator = 0;
  let billableWeightGrams = 0;

  void flashSales;

  for (const line of lines) {
    if (line.qty <= 0) continue;
    const product = products.find((p) => p.id === line.productId);
    const variant = product?.variants.find((v) => v.id === line.variantId);
    if (!product || !variant) continue;

    // Always calculate subtotal at official Retail Rate (Wholesale + ₹40 for oils / + ₹30 for mixes & pantry)
    const effectiveUnit = variant.pricePaise;

    const lineSubtotal = effectiveUnit * line.qty;
    subtotalPaise += lineSubtotal;
    totalQty += line.qty;
    billableWeightGrams += computeBillableWeightGrams(variant.weightGrams, variant.boxDimensionsCm, line.qty);

    if (line.subscribeDays) {
      const subDisc = Math.round(lineSubtotal * 0.05);
      subscriptionDiscountPaise += subDisc;
    }

    weightedGstNumerator += lineSubtotal * product.gstPercent;
  }

  let runningPayable = Math.max(0, subtotalPaise - subscriptionDiscountPaise);

  // 2. Combo / Buy X get Y
  let comboDiscountPaise = 0;
  let appliedComboLabel: string | undefined;
  const eligibleCombo = combos
    .filter((c) => c.isActive && c.autoApply && totalQty >= c.minQty)
    .sort((a, b) => b.discountPercent - a.discountPercent)[0];

  if (eligibleCombo && runningPayable > 0) {
    comboDiscountPaise = Math.round((runningPayable * eligibleCombo.discountPercent) / 100);
    runningPayable = Math.max(0, runningPayable - comboDiscountPaise);
    appliedComboLabel = eligibleCombo.titleEn;
  }

  // 3. Coupon
  let couponDiscountPaise = 0;
  let appliedCouponCode: string | undefined;
  let couponError: string | undefined;
  if (couponCode && couponCode.trim()) {
    const cleanCode = couponCode.trim().toUpperCase();
    const coupon = coupons.find((c) => c.code.toUpperCase() === cleanCode);
    if (!coupon || !coupon.isActive || coupon.approvalStatus !== 'approved') {
      couponError = 'Invalid or inactive coupon code.';
    } else if (new Date(coupon.startsAt) > now || new Date(coupon.endsAt) < now) {
      couponError = 'This coupon has expired.';
    } else if (coupon.usedCount >= coupon.usageLimit) {
      couponError = 'Coupon usage limit reached.';
    } else if (runningPayable < coupon.minOrderPaise) {
      couponError = `Minimum order ${formatINR(coupon.minOrderPaise)} required for ${cleanCode}.`;
    } else if (coupon.firstOrderOnly && customer && customer.totalOrders > 0) {
      couponError = 'This coupon is valid on your first order only.';
    } else if (coupon.customerGroup !== 'All' && customer && customer.group !== coupon.customerGroup) {
      couponError = `Coupon ${cleanCode} is reserved for ${coupon.customerGroup} customers.`;
    } else {
      const rawDiscount =
        coupon.type === 'percent'
          ? Math.round((runningPayable * coupon.value) / 100)
          : coupon.value;
      couponDiscountPaise = Math.min(rawDiscount, coupon.maxDiscountPaise || rawDiscount, runningPayable);
      runningPayable = Math.max(0, runningPayable - couponDiscountPaise);
      appliedCouponCode = coupon.code;
    }
  }

  // 4. Wallet and Aura Drops redemption
  const maxWallet = customer ? customer.walletPaise : 0;
  const walletUsedPaise = Math.min(Math.max(0, useWalletPaise), maxWallet, runningPayable);
  runningPayable = Math.max(0, runningPayable - walletUsedPaise);

  const maxPoints = customer ? customer.auraPoints : 0;
  const requestedPoints = Math.min(Math.max(0, usePoints), maxPoints);
  const rawPointsPaise = requestedPoints * pointValuePaise;
  const pointsDiscountPaise = Math.min(rawPointsPaise, runningPayable);
  const pointsUsed = pointValuePaise > 0 ? Math.floor(pointsDiscountPaise / pointValuePaise) : 0;
  const actualPointsDiscount = pointsUsed * pointValuePaise;
  runningPayable = Math.max(0, runningPayable - actualPointsDiscount);

  // 5. Shipping charge & COD fee
  // Rule: Inside Madurai (625xxx) -> ALWAYS ₹0 FREE Delivery
  // Outside Madurai (when pincode is provided) -> Scraped Delhivery rate by weight & zone
  const orderValueForFreeShipping = Math.max(0, subtotalPaise - subscriptionDiscountPaise - comboDiscountPaise - couponDiscountPaise);
  let computedShipping = 0;
  let freeDeliveryRemainingPaise = Math.max(0, shippingRule.freeAbovePaise - orderValueForFreeShipping);
  let codFeePaise = isCod ? shippingRule.codFeePaise : 0;
  let insideMadurai: boolean | undefined;
  let delhiveryZoneLabel: string | undefined;

  if (pincode && isValidPincode(pincode)) {
    const delhivery = calculateDelhiveryQuote({
      pincode,
      city,
      weightGrams: billableWeightGrams || 1000,
      subtotalPaise: orderValueForFreeShipping,
      isCod,
    });
    insideMadurai = delhivery.isInsideMadurai;
    delhiveryZoneLabel = delhivery.zoneLabel;
    if (delhivery.isInsideMadurai) {
      computedShipping = 0;
      freeDeliveryRemainingPaise = 0;
      codFeePaise = 0;
    } else {
      computedShipping =
        selectedShippingPaise !== undefined && selectedShippingPaise > 0
          ? selectedShippingPaise
          : delhivery.surfaceTotalPaise;
      freeDeliveryRemainingPaise = 0;
      codFeePaise = isCod ? delhivery.codFeePaise : 0;
    }
  } else {
    computedShipping =
      freeDeliveryRemainingPaise === 0
        ? 0
        : selectedShippingPaise !== undefined
          ? selectedShippingPaise
          : shippingRule.flatLocalPaise;
  }

  // 6. Tax breakup from tax-inclusive product prices
  const avgGst = subtotalPaise > 0 ? weightedGstNumerator / subtotalPaise : 5;
  const netProductInclusive = Math.max(0, runningPayable);
  const taxableValuePaise = Math.round((netProductInclusive * 100) / (100 + avgGst));
  const taxPaise = netProductInclusive - taxableValuePaise;
  const isIntraState = stateCode.toLowerCase() === 'tamil nadu';
  const cgstPaise = isIntraState ? Math.floor(taxPaise / 2) : 0;
  const sgstPaise = isIntraState ? taxPaise - cgstPaise : 0;
  const igstPaise = isIntraState ? 0 : taxPaise;

  // 7. Final total + optional rupee round-off
  const preRoundTotal = netProductInclusive + computedShipping + codFeePaise;
  let roundOffPaise = 0;
  let totalPaise = preRoundTotal;
  if (roundOffTotal && preRoundTotal % 100 !== 0) {
    const rounded = Math.round(preRoundTotal / 100) * 100;
    roundOffPaise = rounded - preRoundTotal;
    totalPaise = rounded;
  }

  return {
    subtotalPaise,
    subscriptionDiscountPaise,
    comboDiscountPaise,
    couponDiscountPaise,
    walletUsedPaise,
    pointsUsed,
    pointsDiscountPaise: actualPointsDiscount,
    shippingPaise: computedShipping,
    codFeePaise,
    taxableValuePaise,
    cgstPaise,
    sgstPaise,
    igstPaise,
    taxPaise,
    roundOffPaise,
    totalPaise,
    freeDeliveryRemainingPaise,
    isInsideMadurai: insideMadurai,
    delhiveryZoneLabel,
    billableWeightGrams,
    appliedComboLabel,
    appliedCouponCode,
    couponError,
  };
}

/**
 * Discount safety rule (Section 14.13 & 17.7):
 * Blocks any offer that sells below the minimum profit margin.
 */
export function validatePromotionMargin(params: {
  costPaise: number;
  sellPaise: number;
  discountPercent: number;
  minMarginPercent: number;
  approvalLimitPercent: number;
}): { allowed: boolean; needsOwnerApproval: boolean; resultingMarginPercent: number; message?: string } {
  const { costPaise, sellPaise, discountPercent, minMarginPercent, approvalLimitPercent } = params;
  const discountedPrice = Math.round(sellPaise * (1 - discountPercent / 100));
  if (discountedPrice <= 0) {
    return {
      allowed: false,
      needsOwnerApproval: true,
      resultingMarginPercent: -100,
      message: 'Discounted price cannot be zero or negative.',
    };
  }
  const marginPercent = Number((((discountedPrice - costPaise) / discountedPrice) * 100).toFixed(1));
  if (marginPercent < minMarginPercent) {
    return {
      allowed: false,
      needsOwnerApproval: true,
      resultingMarginPercent: marginPercent,
      message: `Blocked: ${discountPercent}% discount leaves ${marginPercent}% margin, below minimum ${minMarginPercent}% profit margin.`,
    };
  }
  const needsOwnerApproval = discountPercent > approvalLimitPercent;
  return {
    allowed: true,
    needsOwnerApproval,
    resultingMarginPercent: marginPercent,
    message: needsOwnerApproval
      ? `Discount exceeds ${approvalLimitPercent}% limit — requires Owner approval before going live.`
      : undefined,
  };
}

/**
 * Fuzzy search with spelling tolerance (Levenshtein distance <= 2 on words)
 */
function levenshtein(a: string, b: string): number {
  const m = a.length;
  const n = b.length;
  const dp: number[][] = Array.from({ length: m + 1 }, () => Array(n + 1).fill(0));
  for (let i = 0; i <= m; i++) dp[i][0] = i;
  for (let j = 0; j <= n; j++) dp[0][j] = j;
  for (let i = 1; i <= m; i++) {
    for (let j = 1; j <= n; j++) {
      const cost = a[i - 1] === b[j - 1] ? 0 : 1;
      dp[i][j] = Math.min(dp[i - 1][j] + 1, dp[i][j - 1] + 1, dp[i - 1][j - 1] + cost);
    }
  }
  return dp[m][n];
}

export function fuzzyMatchProducts(products: Product[], query: string): Product[] {
  const q = query.trim().toLowerCase();
  if (!q) return products;

  return products.filter((p) => {
    const haystack = `${p.nameEn} ${p.nameTa} ${p.shortTagEn} ${p.shortTagTa} ${p.categorySlug} ${p.attributes.bestForEn}`.toLowerCase();
    if (haystack.includes(q)) return true;
    const words = haystack.split(/\s+/);
    const qTokens = q.split(/\s+/);
    return qTokens.every((qt) =>
      words.some((w) => w.includes(qt) || (qt.length >= 4 && levenshtein(qt, w.slice(0, qt.length + 1)) <= 2))
    );
  });
}

export function computeFlashDiscountPricePaise(pricePaise: number, discountPercent: number): {
  flashPricePaise: number;
  savedPaise: number;
} {
  const clampedDiscount = Math.max(0, Math.min(90, discountPercent));
  const flashPricePaise = Math.round(pricePaise * (1 - clampedDiscount / 100));
  return {
    flashPricePaise,
    savedPaise: Math.max(0, pricePaise - flashPricePaise),
  };
}

export interface RevenueSeriesPoint {
  dateKey: string;
  label: string;
  revenuePaise: number;
  ordersCount: number;
}

export function buildAdminRevenueSeries(
  orders: Order[],
  days = 7,
  now = new Date()
): RevenueSeriesPoint[] {
  const safeDays = Math.max(1, Math.min(90, days));
  const buckets = new Map<string, RevenueSeriesPoint>();

  for (let i = safeDays - 1; i >= 0; i--) {
    const d = new Date(now.getTime() - i * 24 * 60 * 60 * 1000);
    const dateKey = d.toISOString().slice(0, 10);
    const label = d.toLocaleDateString('en-IN', { day: 'numeric', month: 'short' });
    buckets.set(dateKey, { dateKey, label, revenuePaise: 0, ordersCount: 0 });
  }

  for (const o of orders) {
    if (o.status === 'cancelled' || o.status === 'refunded') continue;
    const key = (o.placedAt || '').slice(0, 10);
    const bucket = buckets.get(key);
    if (bucket) {
      bucket.revenuePaise += o.totalPaise;
      bucket.ordersCount += 1;
    }
  }

  return Array.from(buckets.values());
}

export function computeProduct30dSalesMap(orders: Order[], now = new Date()): Record<string, number> {
  const cutoffMs = now.getTime() - 30 * 24 * 60 * 60 * 1000;
  const counts: Record<string, number> = {};
  for (const o of orders) {
    if (o.status === 'cancelled' || o.status === 'refunded') continue;
    const ts = new Date(o.placedAt).getTime();
    if (Number.isNaN(ts) || ts < cutoffMs) continue;
    for (const item of o.items) {
      counts[item.productId] = (counts[item.productId] || 0) + item.qty;
    }
  }
  return counts;
}

export function getVariantImage(
  product: Pick<Product, 'images'>,
  variant?: Pick<ProductVariant, 'sizeLabel'> | null
): string {
  if (variant && /\b500\s*ml\b/i.test(variant.sizeLabel) && product.images[1]) {
    return product.images[1];
  }
  return product.images[0] || '';
}

export interface GstHsnRow {
  hsnCode: string;
  gstPercent: number;
  unitsSold: number;
  grossInclusivePaise: number;
  taxableValuePaise: number;
  cgstPaise: number;
  sgstPaise: number;
  igstPaise: number;
  totalTaxPaise: number;
}

export function buildGstHsnSummary(orders: Order[]): GstHsnRow[] {
  const map = new Map<string, GstHsnRow>();
  for (const o of orders) {
    if (o.status === 'cancelled' || o.status === 'refunded') continue;
    const isIntraState = (o.address?.state || 'Tamil Nadu').toLowerCase() === 'tamil nadu';
    for (const item of o.items) {
      const hsn = item.hsnCode || '1508';
      const gstPct = Number(item.gstPercent ?? 5);
      const key = `${hsn}::${gstPct}`;
      const existing = map.get(key) || {
        hsnCode: hsn,
        gstPercent: gstPct,
        unitsSold: 0,
        grossInclusivePaise: 0,
        taxableValuePaise: 0,
        cgstPaise: 0,
        sgstPaise: 0,
        igstPaise: 0,
        totalTaxPaise: 0,
      };
      const gross = item.unitPricePaise * item.qty;
      const itemTax = item.taxPaise || Math.round((gross * gstPct) / (100 + gstPct));
      const taxable = gross - itemTax;
      const cgst = isIntraState ? Math.floor(itemTax / 2) : 0;
      const sgst = isIntraState ? itemTax - cgst : 0;
      const igst = isIntraState ? 0 : itemTax;

      existing.unitsSold += item.qty;
      existing.grossInclusivePaise += gross;
      existing.taxableValuePaise += taxable;
      existing.cgstPaise += cgst;
      existing.sgstPaise += sgst;
      existing.igstPaise += igst;
      existing.totalTaxPaise += itemTax;
      map.set(key, existing);
    }
  }
  return Array.from(map.values()).sort((a, b) => a.hsnCode.localeCompare(b.hsnCode));
}

export interface ProductPerformanceRow {
  productId: string;
  nameEn: string;
  categorySlug: string;
  unitsSold: number;
  grossRevenuePaise: number;
  costPaise: number;
  taxPaise: number;
  netProfitPaise: number;
  marginPercent: number;
  availableUnits: number;
}

export function buildProductPerformanceSummary(orders: Order[], products: Product[]): ProductPerformanceRow[] {
  const perf = new Map<string, ProductPerformanceRow>();
  for (const p of products) {
    const availableUnits = p.variants.reduce((sum, v) => sum + Math.max(0, v.onHand - v.reserved), 0);
    perf.set(p.id, {
      productId: p.id,
      nameEn: p.nameEn,
      categorySlug: p.categorySlug,
      unitsSold: 0,
      grossRevenuePaise: 0,
      costPaise: 0,
      taxPaise: 0,
      netProfitPaise: 0,
      marginPercent: 0,
      availableUnits,
    });
  }

  for (const o of orders) {
    if (o.status === 'cancelled' || o.status === 'refunded') continue;
    for (const item of o.items) {
      const row = perf.get(item.productId) || {
        productId: item.productId,
        nameEn: item.nameEn,
        categorySlug: 'chekku-oils',
        unitsSold: 0,
        grossRevenuePaise: 0,
        costPaise: 0,
        taxPaise: 0,
        netProfitPaise: 0,
        marginPercent: 0,
        availableUnits: 0,
      };
      const gross = item.unitPricePaise * item.qty;
      const cost = item.costPaise * item.qty;
      const tax = item.taxPaise || Math.round((gross * (item.gstPercent ?? 5)) / (100 + (item.gstPercent ?? 5)));
      row.unitsSold += item.qty;
      row.grossRevenuePaise += gross;
      row.costPaise += cost;
      row.taxPaise += tax;
      row.netProfitPaise = row.grossRevenuePaise - row.taxPaise - row.costPaise;
      const exTaxRev = row.grossRevenuePaise - row.taxPaise;
      row.marginPercent = exTaxRev > 0 ? Number(((row.netProfitPaise / exTaxRev) * 100).toFixed(1)) : 0;
      perf.set(item.productId, row);
    }
  }

  return Array.from(perf.values()).sort((a, b) => b.grossRevenuePaise - a.grossRevenuePaise || a.availableUnits - b.availableUnits);
}



