// server.ts
import "dotenv/config";
import crypto4 from "crypto";
import express from "express";
import http from "http";
import fs4 from "fs";
import path4 from "path";
import { WebSocketServer, WebSocket } from "ws";

// src/shared/delhiveryRates.ts
var DELHIVERY_ORIGIN = {
  pincode: "625001",
  address: "85, E Masi St, Kamarajar Salai, Madurai Main, Madurai, Tamil Nadu 625001",
  city: "Madurai",
  district: "Madurai",
  state: "Tamil Nadu",
  stateCode: "TN",
  volumetricDivisor: 5e3,
  gstPercent: 18,
  codMinPaise: 4e3,
  // Flat ₹40
  codPercent: 2,
  // or 2% of COD value with Free next day remittance
  endpoints: {
    getLocation: "https://ucp-app-gateway.delhivery.com/open/api/landing_page/get_location",
    pincodeServiceability: "https://ucp-app-gateway.delhivery.com/open/api/landing_page/get_pincode_serviceability",
    expectedTat: "https://ucp-app-gateway.delhivery.com/open/api/landing_page/expected_tat",
    publicPriceV2: "https://thunderbolt-api.delhivery.com/public/v2/price"
  }
};
var DELHIVERY_SCRAPED_RATE_CARD = [
  {
    slabLabel: "XS \xB7 Up to 500 g",
    packageType: "extra_small",
    maxWeightGrams: 500,
    zoneBBaseInr: 66,
    zoneBGstInr: 11.88,
    zoneBTotalPaise: 7800,
    zoneCDBaseInr: 105,
    zoneCDGstInr: 18.9,
    zoneCDTotalPaise: 12400,
    zoneEBaseInr: 126,
    zoneEGstInr: 22.68,
    zoneETotalPaise: 14900,
    zoneEExpressTotalPaise: 19400
  },
  {
    slabLabel: "S \xB7 501 g \u2013 2 kg",
    packageType: "small",
    maxWeightGrams: 2e3,
    zoneBBaseInr: 109,
    zoneBGstInr: 19.62,
    zoneBTotalPaise: 12900,
    zoneCDBaseInr: 182,
    zoneCDGstInr: 32.76,
    zoneCDTotalPaise: 21500,
    zoneEBaseInr: 235,
    zoneEGstInr: 42.3,
    zoneETotalPaise: 27700,
    zoneEExpressTotalPaise: 36100
  },
  {
    slabLabel: "M \xB7 2.01 kg \u2013 3 kg",
    packageType: "medium",
    maxWeightGrams: 3e3,
    zoneBBaseInr: 173,
    zoneBGstInr: 31.14,
    zoneBTotalPaise: 20400,
    zoneCDBaseInr: 273,
    zoneCDGstInr: 49.14,
    zoneCDTotalPaise: 32200,
    zoneEBaseInr: 361,
    zoneEGstInr: 64.98,
    zoneETotalPaise: 42600,
    zoneEExpressTotalPaise: 55300
  },
  {
    slabLabel: "M \xB7 3.01 kg \u2013 4 kg",
    packageType: "medium",
    maxWeightGrams: 4e3,
    zoneBBaseInr: 237,
    zoneBGstInr: 42.66,
    zoneBTotalPaise: 28e3,
    zoneCDBaseInr: 364,
    zoneCDGstInr: 65.52,
    zoneCDTotalPaise: 43e3,
    zoneEBaseInr: 487,
    zoneEGstInr: 87.66,
    zoneETotalPaise: 57500,
    zoneEExpressTotalPaise: 74700
  },
  {
    slabLabel: "M \xB7 4.01 kg \u2013 5 kg",
    packageType: "medium",
    maxWeightGrams: 5e3,
    zoneBBaseInr: 268,
    zoneBGstInr: 48.24,
    zoneBTotalPaise: 31600,
    zoneCDBaseInr: 395,
    zoneCDGstInr: 71.1,
    zoneCDTotalPaise: 46600,
    zoneEBaseInr: 540,
    zoneEGstInr: 97.2,
    zoneETotalPaise: 63700,
    zoneEExpressTotalPaise: 82800
  },
  {
    slabLabel: "L \xB7 5.01 kg \u2013 10 kg",
    packageType: "large",
    maxWeightGrams: 1e4,
    zoneBBaseInr: 319,
    zoneBGstInr: 57.42,
    zoneBTotalPaise: 37600,
    zoneCDBaseInr: 536,
    zoneCDGstInr: 96.48,
    zoneCDTotalPaise: 63200,
    zoneEBaseInr: 755,
    zoneEGstInr: 135.9,
    zoneETotalPaise: 89100,
    zoneEExpressTotalPaise: 115900
  }
];
function isMaduraiPincode(pincode, city) {
  const cleanPin = String(pincode || "").trim();
  if (/^625\d{3}$/.test(cleanPin)) {
    return true;
  }
  const cleanCity = String(city || "").trim().toLowerCase();
  if (cleanCity === "madurai" || cleanCity.startsWith("madurai ")) {
    if (!cleanPin || cleanPin.startsWith("625")) {
      return true;
    }
  }
  return false;
}
var SPECIAL_ZONE_E_PREFIXES_3 = ["744", "682"];
var SPECIAL_ZONE_E_PREFIXES_2 = ["17", "18", "19", "78", "79"];
var SOUTH_REGIONAL_PREFIXES_2 = [
  "60",
  "61",
  "62",
  "63",
  "64",
  "65",
  "66",
  "67",
  "68",
  "69",
  // Tamil Nadu, Puducherry, Kerala
  "56",
  "57",
  "58",
  "59",
  // Karnataka
  "51",
  "52",
  "53"
  // Andhra Pradesh
];
function classifyDelhiveryZone(pincode, city) {
  const clean = String(pincode || "").trim();
  if (isMaduraiPincode(clean, city)) {
    return {
      zoneCode: "madurai_local",
      zoneLabel: "Zone A \xB7 Inside Madurai (Free Local Mill Delivery)",
      regionExamples: "Madurai Main, Anna Nagar, KK Nagar, Thirunagar, Mattuthavani (625xxx)",
      surfaceTatDays: 1,
      expressTatDays: 1,
      deliveryWindowDays: [1, 1]
    };
  }
  const p3 = clean.slice(0, 3);
  const p2 = clean.slice(0, 2);
  if (SPECIAL_ZONE_E_PREFIXES_3.includes(p3) || SPECIAL_ZONE_E_PREFIXES_2.includes(p2)) {
    return {
      zoneCode: "zone_e_special",
      zoneLabel: "Zone E \xB7 North-East, J&K, Himachal & Islands",
      regionExamples: "Guwahati, Srinagar, Shimla, Shillong, Port Blair",
      surfaceTatDays: 8,
      expressTatDays: 6,
      deliveryWindowDays: [8, 10]
    };
  }
  if (SOUTH_REGIONAL_PREFIXES_2.includes(p2)) {
    return {
      zoneCode: "zone_b_regional",
      zoneLabel: "Zone B \xB7 Tamil Nadu & South India Regional",
      regionExamples: "Chennai, Coimbatore, Trichy, Salem, Tirunelveli, Bengaluru, Kochi",
      surfaceTatDays: 3,
      expressTatDays: 2,
      deliveryWindowDays: [3, 5]
    };
  }
  return {
    zoneCode: "zone_cd_national",
    zoneLabel: "Zone C/D \xB7 National Metro & Rest of India",
    regionExamples: "Hyderabad, Mumbai, Delhi NCR, Pune, Kolkata, Ahmedabad, Jaipur",
    surfaceTatDays: 6,
    expressTatDays: 4,
    deliveryWindowDays: [5, 8]
  };
}
function computeDelhiveryCodFeePaise(orderSubtotalPaise, isInsideMadurai = false) {
  if (isInsideMadurai) return 0;
  const twoPercent = Math.round(Math.max(0, orderSubtotalPaise) * (DELHIVERY_ORIGIN.codPercent / 100));
  return Math.max(DELHIVERY_ORIGIN.codMinPaise, twoPercent);
}
function calculateDelhiveryQuote(params) {
  const { pincode, city, weightGrams, subtotalPaise = 0, isCod = false } = params;
  const safeWeight = Math.max(100, Math.ceil(weightGrams));
  const zoneMeta = classifyDelhiveryZone(pincode, city);
  if (zoneMeta.zoneCode === "madurai_local") {
    return {
      isInsideMadurai: true,
      zoneCode: "madurai_local",
      zoneLabel: zoneMeta.zoneLabel,
      slabLabel: "Madurai Local Mill Van \xB7 Free Delivery",
      packageType: safeWeight <= 500 ? "extra_small" : safeWeight <= 2e3 ? "small" : safeWeight <= 5e3 ? "medium" : "large",
      chargeableWeightGrams: safeWeight,
      surfaceBasePaise: 0,
      surfaceGstPaise: 0,
      surfaceTotalPaise: 0,
      surfaceTatDays: 1,
      expressTotalPaise: 0,
      expressTatDays: 1,
      codFeePaise: 0
    };
  }
  const matchedSlab = DELHIVERY_SCRAPED_RATE_CARD.find((s) => safeWeight <= s.maxWeightGrams) || DELHIVERY_SCRAPED_RATE_CARD[DELHIVERY_SCRAPED_RATE_CARD.length - 1];
  const extraKgAbove10 = safeWeight > 1e4 ? Math.ceil((safeWeight - 1e4) / 1e3) : 0;
  let surfaceTotalPaise = 0;
  let surfaceBasePaise = 0;
  let expressTotalPaise = 0;
  if (zoneMeta.zoneCode === "zone_b_regional") {
    surfaceTotalPaise = matchedSlab.zoneBTotalPaise + extraKgAbove10 * 3200;
    surfaceBasePaise = Math.round(matchedSlab.zoneBBaseInr * 100) + extraKgAbove10 * 2712;
    expressTotalPaise = Math.round(surfaceTotalPaise * 1.3 / 100) * 100;
  } else if (zoneMeta.zoneCode === "zone_cd_national") {
    surfaceTotalPaise = matchedSlab.zoneCDTotalPaise + extraKgAbove10 * 5e3;
    surfaceBasePaise = Math.round(matchedSlab.zoneCDBaseInr * 100) + extraKgAbove10 * 4237;
    expressTotalPaise = Math.round(surfaceTotalPaise * 1.3 / 100) * 100;
  } else {
    surfaceTotalPaise = matchedSlab.zoneETotalPaise + extraKgAbove10 * 7500;
    surfaceBasePaise = Math.round(matchedSlab.zoneEBaseInr * 100) + extraKgAbove10 * 6356;
    expressTotalPaise = matchedSlab.zoneEExpressTotalPaise + extraKgAbove10 * 9800;
  }
  const surfaceGstPaise = Math.max(0, surfaceTotalPaise - surfaceBasePaise);
  const codFeePaise = isCod ? computeDelhiveryCodFeePaise(subtotalPaise, false) : 0;
  return {
    isInsideMadurai: false,
    zoneCode: zoneMeta.zoneCode,
    zoneLabel: zoneMeta.zoneLabel,
    slabLabel: safeWeight > 1e4 ? `XL \xB7 ${Math.ceil(safeWeight / 1e3)} kg` : matchedSlab.slabLabel,
    packageType: safeWeight > 1e4 ? "extra_large" : matchedSlab.packageType,
    chargeableWeightGrams: safeWeight,
    surfaceBasePaise,
    surfaceGstPaise,
    surfaceTotalPaise,
    surfaceTatDays: zoneMeta.surfaceTatDays,
    expressTotalPaise,
    expressTatDays: zoneMeta.expressTatDays,
    codFeePaise
  };
}

// src/shared/businessRules.ts
function formatINR(paise) {
  const rupees = paise / 100;
  return new Intl.NumberFormat("en-IN", {
    style: "currency",
    currency: "INR",
    maximumFractionDigits: paise % 100 === 0 ? 0 : 2
  }).format(rupees);
}
function normalizeIndianPhone(input) {
  const digits = input.replace(/\D/g, "");
  let core = digits;
  if (digits.length === 12 && digits.startsWith("91")) {
    core = digits.slice(2);
  } else if (digits.length === 11 && digits.startsWith("0")) {
    core = digits.slice(1);
  }
  if (!/^[6-9]\d{9}$/.test(core)) {
    return null;
  }
  return `+91${core}`;
}
function isValidPincode(pincode) {
  return /^[1-9]\d{5}$/.test(pincode.trim());
}
var ALLOWED_TRANSITIONS = {
  pending_payment: ["confirmed", "cancelled"],
  cod_pending_otp: ["confirmed", "cancelled"],
  confirmed: ["packed", "cancelled"],
  packed: ["shipped", "cancelled"],
  shipped: ["out_for_delivery", "delivered", "failed_delivery"],
  out_for_delivery: ["delivered", "failed_delivery"],
  delivered: ["return_requested"],
  failed_delivery: ["out_for_delivery", "rto"],
  rto: ["rto_received"],
  rto_received: ["refunded", "shipped"],
  cancelled: [],
  return_requested: ["returned", "refunded"],
  returned: ["refunded"],
  refunded: []
};
function canTransitionOrderStatus(from, to) {
  if (from === to) return false;
  return ALLOWED_TRANSITIONS[from]?.includes(to) ?? false;
}
function allocateBatchesFEFO(batches, variantId, requiredQty) {
  if (requiredQty <= 0) {
    return { ok: true, allocations: [] };
  }
  const eligible = batches.filter((b) => b.variantId === variantId && b.qtyAvailable > 0 && b.status !== "exhausted").sort((a, b) => a.bestBefore.localeCompare(b.bestBefore));
  const totalAvailable = eligible.reduce((sum, b) => sum + b.qtyAvailable, 0);
  if (totalAvailable < requiredQty) {
    return { ok: false, available: totalAvailable };
  }
  const allocations = [];
  let remaining = requiredQty;
  for (const batch of eligible) {
    if (remaining <= 0) break;
    const take = Math.min(batch.qtyAvailable, remaining);
    allocations.push({
      batchId: batch.id,
      batchNumber: batch.batchNumber,
      qty: take
    });
    remaining -= take;
  }
  return { ok: true, allocations };
}
function computeBillableWeightGrams(weightGrams, box, qty) {
  const realTotal = weightGrams * qty;
  const volSingleGrams = Math.ceil(box.l * box.w * box.h / 5e3 * 1e3);
  const volTotal = volSingleGrams * qty;
  return Math.max(realTotal, volTotal);
}
function calculatePriceAndDiscounts(params) {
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
    stateCode = "Tamil Nadu",
    roundOffTotal = false,
    now = /* @__PURE__ */ new Date()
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
  let comboDiscountPaise = 0;
  let appliedComboLabel;
  const eligibleCombo = combos.filter((c) => c.isActive && c.autoApply && totalQty >= c.minQty).sort((a, b) => b.discountPercent - a.discountPercent)[0];
  if (eligibleCombo && runningPayable > 0) {
    comboDiscountPaise = Math.round(runningPayable * eligibleCombo.discountPercent / 100);
    runningPayable = Math.max(0, runningPayable - comboDiscountPaise);
    appliedComboLabel = eligibleCombo.titleEn;
  }
  let couponDiscountPaise = 0;
  let appliedCouponCode;
  let couponError;
  if (couponCode && couponCode.trim()) {
    const cleanCode = couponCode.trim().toUpperCase();
    const coupon = coupons.find((c) => c.code.toUpperCase() === cleanCode);
    if (!coupon || !coupon.isActive || coupon.approvalStatus !== "approved") {
      couponError = "Invalid or inactive coupon code.";
    } else if (new Date(coupon.startsAt) > now || new Date(coupon.endsAt) < now) {
      couponError = "This coupon has expired.";
    } else if (coupon.usedCount >= coupon.usageLimit) {
      couponError = "Coupon usage limit reached.";
    } else if (runningPayable < coupon.minOrderPaise) {
      couponError = `Minimum order ${formatINR(coupon.minOrderPaise)} required for ${cleanCode}.`;
    } else if (coupon.firstOrderOnly && customer && customer.totalOrders > 0) {
      couponError = "This coupon is valid on your first order only.";
    } else if (coupon.customerGroup !== "All" && customer && customer.group !== coupon.customerGroup) {
      couponError = `Coupon ${cleanCode} is reserved for ${coupon.customerGroup} customers.`;
    } else {
      const rawDiscount = coupon.type === "percent" ? Math.round(runningPayable * coupon.value / 100) : coupon.value;
      couponDiscountPaise = Math.min(rawDiscount, coupon.maxDiscountPaise || rawDiscount, runningPayable);
      runningPayable = Math.max(0, runningPayable - couponDiscountPaise);
      appliedCouponCode = coupon.code;
    }
  }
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
  const orderValueForFreeShipping = Math.max(0, subtotalPaise - subscriptionDiscountPaise - comboDiscountPaise - couponDiscountPaise);
  let computedShipping = 0;
  let freeDeliveryRemainingPaise = Math.max(0, shippingRule.freeAbovePaise - orderValueForFreeShipping);
  let codFeePaise = isCod ? shippingRule.codFeePaise : 0;
  let insideMadurai;
  let delhiveryZoneLabel;
  if (pincode && isValidPincode(pincode)) {
    const delhivery = calculateDelhiveryQuote({
      pincode,
      city,
      weightGrams: billableWeightGrams || 1e3,
      subtotalPaise: orderValueForFreeShipping,
      isCod
    });
    insideMadurai = delhivery.isInsideMadurai;
    delhiveryZoneLabel = delhivery.zoneLabel;
    if (delhivery.isInsideMadurai) {
      computedShipping = 0;
      freeDeliveryRemainingPaise = 0;
      codFeePaise = 0;
    } else {
      computedShipping = selectedShippingPaise !== void 0 && selectedShippingPaise > 0 ? selectedShippingPaise : delhivery.surfaceTotalPaise;
      freeDeliveryRemainingPaise = 0;
      codFeePaise = isCod ? delhivery.codFeePaise : 0;
    }
  } else {
    computedShipping = freeDeliveryRemainingPaise === 0 ? 0 : selectedShippingPaise !== void 0 ? selectedShippingPaise : shippingRule.flatLocalPaise;
  }
  const avgGst = subtotalPaise > 0 ? weightedGstNumerator / subtotalPaise : 5;
  const netProductInclusive = Math.max(0, runningPayable);
  const taxableValuePaise = Math.round(netProductInclusive * 100 / (100 + avgGst));
  const taxPaise = netProductInclusive - taxableValuePaise;
  const isIntraState = stateCode.toLowerCase() === "tamil nadu";
  const cgstPaise = isIntraState ? Math.floor(taxPaise / 2) : 0;
  const sgstPaise = isIntraState ? taxPaise - cgstPaise : 0;
  const igstPaise = isIntraState ? 0 : taxPaise;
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
    couponError
  };
}
function validatePromotionMargin(params) {
  const { costPaise, sellPaise, discountPercent, minMarginPercent, approvalLimitPercent } = params;
  const discountedPrice = Math.round(sellPaise * (1 - discountPercent / 100));
  if (discountedPrice <= 0) {
    return {
      allowed: false,
      needsOwnerApproval: true,
      resultingMarginPercent: -100,
      message: "Discounted price cannot be zero or negative."
    };
  }
  const marginPercent = Number(((discountedPrice - costPaise) / discountedPrice * 100).toFixed(1));
  if (marginPercent < minMarginPercent) {
    return {
      allowed: false,
      needsOwnerApproval: true,
      resultingMarginPercent: marginPercent,
      message: `Blocked: ${discountPercent}% discount leaves ${marginPercent}% margin, below minimum ${minMarginPercent}% profit margin.`
    };
  }
  const needsOwnerApproval = discountPercent > approvalLimitPercent;
  return {
    allowed: true,
    needsOwnerApproval,
    resultingMarginPercent: marginPercent,
    message: needsOwnerApproval ? `Discount exceeds ${approvalLimitPercent}% limit \u2014 requires Owner approval before going live.` : void 0
  };
}
function levenshtein(a, b) {
  const m = a.length;
  const n = b.length;
  const dp = Array.from({ length: m + 1 }, () => Array(n + 1).fill(0));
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
function fuzzyMatchProducts(products, query) {
  const q = query.trim().toLowerCase();
  if (!q) return products;
  return products.filter((p) => {
    const haystack = `${p.nameEn} ${p.nameTa} ${p.shortTagEn} ${p.shortTagTa} ${p.categorySlug} ${p.attributes.bestForEn}`.toLowerCase();
    if (haystack.includes(q)) return true;
    const words = haystack.split(/\s+/);
    const qTokens = q.split(/\s+/);
    return qTokens.every(
      (qt) => words.some((w) => w.includes(qt) || qt.length >= 4 && levenshtein(qt, w.slice(0, qt.length + 1)) <= 2)
    );
  });
}
function computeProduct30dSalesMap(orders, now = /* @__PURE__ */ new Date()) {
  const cutoffMs = now.getTime() - 30 * 24 * 60 * 60 * 1e3;
  const counts = {};
  for (const o of orders) {
    if (o.status === "cancelled" || o.status === "refunded") continue;
    const ts = new Date(o.placedAt).getTime();
    if (Number.isNaN(ts) || ts < cutoffMs) continue;
    for (const item of o.items) {
      counts[item.productId] = (counts[item.productId] || 0) + item.qty;
    }
  }
  return counts;
}
function getVariantImage(product, variant) {
  if (variant && /\b500\s*ml\b/i.test(variant.sizeLabel) && product.images[1]) {
    return product.images[1];
  }
  return product.images[0] || "";
}

// src/server/seedData.ts
var IMAGES = {
  heroMill: "/src/assets/images/hero_chekku_mill_1794881791871.jpg",
  heroBottles: "/src/assets/images/hero_oil_bottles_1794881791733.jpg",
  groundnut: "/src/assets/images/brochure/au-103-chekku-groundnut-oil-1l.jpg",
  groundnut500: "/src/assets/images/brochure/au-104-chekku-groundnut-oil-500ml.jpg",
  sesame: "/src/assets/images/brochure/au-105-chekku-gingelly-oil-1l.jpg",
  sesame500: "/src/assets/images/brochure/au-106-chekku-gingelly-oil-500ml.jpg",
  coconut: "/src/assets/images/brochure/au-101-chekku-coconut-oil-1l.jpg",
  coconut500: "/src/assets/images/brochure/au-102-chekku-coconut-oil-500ml.jpg",
  ulundhuKali: "/src/assets/images/brochure/au-201-sprouted-ulundhu-kali-mix.jpg",
  kavuniKali: "/src/assets/images/brochure/au-202-karuppu-kavuni-kali-mix.jpg",
  ragiMalt: "/src/assets/images/brochure/au-203-sprouted-ragi-malt.jpg",
  vendayaKali: "/src/assets/images/brochure/au-204-sprouted-vendaya-kali-mix.jpg",
  herbalJaggery: "/src/assets/images/brochure/au-205-herbal-jaggery-powder.jpg",
  healthMix: "/src/assets/images/brochure/au-206-health-mix.jpg",
  studioGroundnut: "/src/assets/images/product_groundnut_oil_1794881793093.jpg",
  studioSesame: "/src/assets/images/product_sesame_oil_1794881793020.jpg",
  studioCoconut: "/src/assets/images/product_coconut_oil_1794881792599.jpg"
};
function makeBrochureOilVariants(productId, sku1L, sku500Ml, price1LPaise, price500MlPaise, stock1L, stock500Ml) {
  return [
    {
      id: `${productId}-v1`,
      productId,
      sku: sku1L,
      sizeLabel: "1 L",
      volumeMl: 1e3,
      weightGrams: 1060,
      boxDimensionsCm: { l: 11, w: 11, h: 28 },
      mrpPaise: Math.round(price1LPaise * 1.12 / 100) * 100,
      pricePaise: price1LPaise,
      costPaise: Math.round(price1LPaise * 0.68 / 100) * 100,
      barcode: `8908012${sku1L.replace("-", "")}`,
      onHand: stock1L,
      reserved: 0,
      minLevel: 12,
      isActive: true
    },
    {
      id: `${productId}-v2`,
      productId,
      sku: sku500Ml,
      sizeLabel: "500 mL",
      volumeMl: 500,
      weightGrams: 580,
      boxDimensionsCm: { l: 9, w: 9, h: 22 },
      mrpPaise: Math.round(price500MlPaise * 1.12 / 100) * 100,
      pricePaise: price500MlPaise,
      costPaise: Math.round(price500MlPaise * 0.68 / 100) * 100,
      barcode: `8908012${sku500Ml.replace("-", "")}`,
      onHand: stock500Ml,
      reserved: 0,
      minLevel: 12,
      isActive: true
    }
  ];
}
function makeBrochurePouchVariant(productId, skuCode, sizeLabel, grams, pricePaise, stock) {
  return [
    {
      id: `${productId}-v1`,
      productId,
      sku: skuCode,
      sizeLabel,
      volumeMl: grams,
      weightGrams: grams + 35,
      boxDimensionsCm: { l: 16, w: 7, h: 23 },
      mrpPaise: Math.round(pricePaise * 1.15 / 100) * 100,
      pricePaise,
      costPaise: Math.round(pricePaise * 0.65 / 100) * 100,
      barcode: `8908012${skuCode.replace("-", "")}`,
      onHand: stock,
      reserved: 0,
      minLevel: 12,
      isActive: true
    }
  ];
}
function createSeedDatabase() {
  const products = [
    // 01 — CHEKKU OILS (AU-101 to AU-106)
    {
      id: "prod-coconut",
      slug: "chekku-coconut-oil",
      categorySlug: "chekku-oils",
      useType: "chekku_oils",
      nameEn: "Chekku Coconut Oil",
      nameTa: "\u0B9A\u0BC6\u0B95\u0BCD\u0B95\u0BC1 \u0BA4\u0BC7\u0B99\u0BCD\u0B95\u0BBE\u0BAF\u0BCD \u0B8E\u0BA3\u0BCD\u0BA3\u0BC6\u0BAF\u0BCD",
      shortTagEn: "Wood-pressed \xB7 Pour cap bottle (1 L & 500 mL)",
      shortTagTa: "\u0B87\u0BAF\u0BB1\u0BCD\u0B95\u0BC8 \u0BA4\u0BC7\u0B99\u0BCD\u0B95\u0BBE\u0BAF\u0BCD \u0BAE\u0BA3\u0BAE\u0BCD \xB7 \u0BAE\u0BB0\u0B9A\u0BCD\u0B9A\u0BC6\u0B95\u0BCD\u0B95\u0BC1 \u0B86\u0B9F\u0BCD\u0B9F\u0BB2\u0BCD",
      descriptionEn: "Wood-pressed coconut oil with a natural coconut aroma. For everyday cooking and traditional use in a handy pour-cap bottle.",
      descriptionTa: "\u0B87\u0BAF\u0BB1\u0BCD\u0B95\u0BC8 \u0BA4\u0BC7\u0B99\u0BCD\u0B95\u0BBE\u0BAF\u0BCD \u0BAE\u0BA3\u0BA4\u0BCD\u0BA4\u0BC1\u0B9F\u0BA9\u0BCD \u0B95\u0BC2\u0B9F\u0BBF\u0BAF \u0B9A\u0BC1\u0BA4\u0BCD\u0BA4\u0BAE\u0BBE\u0BA9 \u0BAE\u0BB0\u0B9A\u0BCD\u0B9A\u0BC6\u0B95\u0BCD\u0B95\u0BC1 \u0BA4\u0BC7\u0B99\u0BCD\u0B95\u0BBE\u0BAF\u0BCD \u0B8E\u0BA3\u0BCD\u0BA3\u0BC6\u0BAF\u0BCD. \u0BA4\u0BBF\u0BA9\u0B9A\u0BB0\u0BBF \u0B9A\u0BAE\u0BC8\u0BAF\u0BB2\u0BCD \u0BAE\u0BB1\u0BCD\u0BB1\u0BC1\u0BAE\u0BCD \u0BAA\u0BBE\u0BB0\u0BAE\u0BCD\u0BAA\u0BB0\u0BBF\u0BAF \u0BAA\u0BAF\u0BA9\u0BCD\u0BAA\u0BBE\u0B9F\u0BCD\u0B9F\u0BBF\u0BB1\u0BCD\u0B95\u0BC1 \u0B9A\u0BBF\u0BB1\u0BA8\u0BCD\u0BA4\u0BA4\u0BC1.",
      benefitsEn: [
        "Wood-pressed at low temperature for natural coconut aroma",
        "Over 48% natural lauric acid for immunity and cooking wellness",
        "Available in 1 L (AU-101) & 500 mL (AU-102) pour-cap bottles"
      ],
      benefitsTa: [
        "\u0B87\u0BAF\u0BB1\u0BCD\u0B95\u0BC8 \u0BA4\u0BC7\u0B99\u0BCD\u0B95\u0BBE\u0BAF\u0BCD \u0BAE\u0BA3\u0BAE\u0BCD \u0BAE\u0BBE\u0BB1\u0BBE\u0BAE\u0BB2\u0BCD \u0B95\u0BC1\u0BB1\u0BC8\u0BA8\u0BCD\u0BA4 \u0BB5\u0BC6\u0BAA\u0BCD\u0BAA\u0BA4\u0BCD\u0BA4\u0BBF\u0BB2\u0BCD \u0B86\u0B9F\u0BCD\u0B9F\u0BAA\u0BCD\u0BAA\u0B9F\u0BCD\u0B9F\u0BA4\u0BC1",
        "\u0B9A\u0BAE\u0BC8\u0BAF\u0BB2\u0BCD \u0BAE\u0BB1\u0BCD\u0BB1\u0BC1\u0BAE\u0BCD \u0BAA\u0BBE\u0BB0\u0BAE\u0BCD\u0BAA\u0BB0\u0BBF\u0BAF \u0BAA\u0BAF\u0BA9\u0BCD\u0BAA\u0BBE\u0B9F\u0BCD\u0B9F\u0BBF\u0BB1\u0BCD\u0B95\u0BC1 \u0B8F\u0BB1\u0BCD\u0BB1 \u0BA4\u0BC2\u0BAF \u0B8E\u0BA3\u0BCD\u0BA3\u0BC6\u0BAF\u0BCD",
        "1 L (AU-101) \u0BAE\u0BB1\u0BCD\u0BB1\u0BC1\u0BAE\u0BCD 500 mL (AU-102) \u0B8A\u0BB1\u0BCD\u0BB1\u0BC1\u0BAE\u0BCD \u0BAE\u0BC2\u0B9F\u0BBF \u0BAA\u0BBE\u0B9F\u0BCD\u0B9F\u0BBF\u0BB2\u0BCD\u0B95\u0BB3\u0BBF\u0BB2\u0BCD"
      ],
      howToUseEn: "For everyday cooking, traditional South Indian dishes, and traditional household use.",
      howToUseTa: "\u0BA4\u0BBF\u0BA9\u0B9A\u0BB0\u0BBF \u0B9A\u0BAE\u0BC8\u0BAF\u0BB2\u0BCD, \u0B85\u0BB5\u0BBF\u0BAF\u0BB2\u0BCD, \u0B95\u0BC2\u0B9F\u0BCD\u0B9F\u0BC1 \u0BAE\u0BB1\u0BCD\u0BB1\u0BC1\u0BAE\u0BCD \u0BAA\u0BBE\u0BB0\u0BAE\u0BCD\u0BAA\u0BB0\u0BBF\u0BAF \u0BAA\u0BAF\u0BA9\u0BCD\u0BAA\u0BBE\u0B9F\u0BCD\u0B9F\u0BBF\u0BB1\u0BCD\u0B95\u0BC1 \u0B8F\u0BB1\u0BCD\u0BB1\u0BA4\u0BC1.",
      nutrition: { energyKcal: 862, totalFatG: 100, mufaG: 6, pufaG: 2, transFatG: 0 },
      storageEn: "Store in a cool, dry place with pour cap closed tightly.",
      storageTa: "\u0B9A\u0BC2\u0BB0\u0BBF\u0BAF \u0B92\u0BB3\u0BBF \u0BAA\u0B9F\u0BBE\u0BA4 \u0B95\u0BC1\u0BB3\u0BBF\u0BB0\u0BCD\u0BA8\u0BCD\u0BA4 \u0B89\u0BB2\u0BB0\u0BCD\u0BA8\u0BCD\u0BA4 \u0B87\u0B9F\u0BA4\u0BCD\u0BA4\u0BBF\u0BB2\u0BCD \u0BAE\u0BC2\u0B9F\u0BBF \u0BB5\u0BC8\u0B95\u0BCD\u0B95\u0BB5\u0BC1\u0BAE\u0BCD.",
      shelfLifeDays: 270,
      hsnCode: "1513",
      gstPercent: 5,
      attributes: {
        bestForEn: "Cooking & Traditional Use",
        bestForTa: "\u0B9A\u0BAE\u0BC8\u0BAF\u0BB2\u0BCD & \u0BAA\u0BBE\u0BB0\u0BAE\u0BCD\u0BAA\u0BB0\u0BBF\u0BAF\u0BAE\u0BCD",
        strength: 2,
        purityBadgeEn: "Wood-Pressed \xB7 Pour Cap",
        purityBadgeTa: "\u0BAE\u0BB0\u0B9A\u0BCD\u0B9A\u0BC6\u0B95\u0BCD\u0B95\u0BC1 \xB7 1L & 500mL"
      },
      badges: ["best_seller", "cold_pressed"],
      images: [IMAGES.coconut, IMAGES.coconut500, IMAGES.studioCoconut],
      videoUrl: "chekku-press-preview",
      status: "live",
      rating: 4.9,
      reviewCount: 214,
      salesLast30Days: 0,
      seoTitle: "Chekku Coconut Oil (AU-101 / AU-102) | Aura Chekku",
      seoDescription: "Wood-pressed AURA Chekku Coconut Oil in 1 L and 500 mL pour-cap bottles.",
      variants: makeBrochureOilVariants("prod-coconut", "AU-101", "AU-102", 39e3, 22500, 48, 60)
    },
    {
      id: "prod-groundnut",
      slug: "chekku-groundnut-oil",
      categorySlug: "chekku-oils",
      useType: "chekku_oils",
      nameEn: "Chekku Groundnut Oil",
      nameTa: "\u0B9A\u0BC6\u0B95\u0BCD\u0B95\u0BC1 \u0B95\u0B9F\u0BB2\u0BC8 \u0B8E\u0BA3\u0BCD\u0BA3\u0BC6\u0BAF\u0BCD",
      shortTagEn: "Wood-pressed \xB7 Full nutty taste (1 L & 500 mL)",
      shortTagTa: "\u0B85\u0B9A\u0BB2\u0BCD \u0BA8\u0BBF\u0BB2\u0B95\u0BCD\u0B95\u0B9F\u0BB2\u0BC8 \u0B9A\u0BC1\u0BB5\u0BC8 \xB7 \u0BA4\u0BBF\u0BA9\u0B9A\u0BB0\u0BBF \u0B9A\u0BAE\u0BC8\u0BAF\u0BB2\u0BC1\u0B95\u0BCD\u0B95\u0BC1",
      descriptionEn: "Wood-pressed groundnut oil with a full, nutty taste. A kitchen staple for everyday cooking in 1 L & 500 mL pour-cap bottles.",
      descriptionTa: "\u0B85\u0B9A\u0BB2\u0BCD \u0BA8\u0BBF\u0BB2\u0B95\u0BCD\u0B95\u0B9F\u0BB2\u0BC8 \u0B9A\u0BC1\u0BB5\u0BC8\u0BAF\u0BC1\u0BAE\u0BCD \u0BAE\u0BA3\u0BAE\u0BC1\u0BAE\u0BCD \u0B95\u0BCA\u0BA3\u0BCD\u0B9F \u0BA4\u0BBF\u0BA9\u0B9A\u0BB0\u0BBF \u0B9A\u0BAE\u0BC8\u0BAF\u0BB2\u0BCD \u0B95\u0B9F\u0BB2\u0BC8 \u0B8E\u0BA3\u0BCD\u0BA3\u0BC6\u0BAF\u0BCD. \u0BAE\u0BB0\u0B9A\u0BCD\u0B9A\u0BC6\u0B95\u0BCD\u0B95\u0BBF\u0BB2\u0BCD \u0B86\u0B9F\u0BCD\u0B9F\u0BAA\u0BCD\u0BAA\u0B9F\u0BCD\u0B9F\u0BA4\u0BC1.",
      benefitsEn: [
        "Naturally nutty taste ideal for daily Indian cooking and frying",
        "Zero hexane, zero bleaching, zero added preservatives",
        "Available in 1 L (AU-103) & 500 mL (AU-104) pour-cap bottles"
      ],
      benefitsTa: [
        "\u0BB5\u0BB1\u0BC1\u0BB5\u0BB2\u0BCD, \u0BA4\u0BBE\u0BB3\u0BBF\u0BAA\u0BCD\u0BAA\u0BC1 \u0BAE\u0BB1\u0BCD\u0BB1\u0BC1\u0BAE\u0BCD \u0BA4\u0BBF\u0BA9\u0B9A\u0BB0\u0BBF \u0B9A\u0BAE\u0BC8\u0BAF\u0BB2\u0BC1\u0B95\u0BCD\u0B95\u0BC1 \u0B8F\u0BB1\u0BCD\u0BB1 \u0B87\u0BAF\u0BB1\u0BCD\u0B95\u0BC8 \u0B9A\u0BC1\u0BB5\u0BC8",
        "\u0BB0\u0B9A\u0BBE\u0BAF\u0BA9 \u0B9A\u0BC1\u0BA4\u0BCD\u0BA4\u0BBF\u0B95\u0BB0\u0BBF\u0BAA\u0BCD\u0BAA\u0BC1 \u0B87\u0BB2\u0BCD\u0BB2\u0BBE\u0BA4 100% \u0BAE\u0BB0\u0B9A\u0BCD\u0B9A\u0BC6\u0B95\u0BCD\u0B95\u0BC1 \u0B86\u0B9F\u0BCD\u0B9F\u0BB2\u0BCD",
        "1 L (AU-103) \u0BAE\u0BB1\u0BCD\u0BB1\u0BC1\u0BAE\u0BCD 500 mL (AU-104) \u0B85\u0BB3\u0BB5\u0BC1\u0B95\u0BB3\u0BBF\u0BB2\u0BCD \u0B95\u0BBF\u0B9F\u0BC8\u0B95\u0BCD\u0B95\u0BC1\u0BAE\u0BCD"
      ],
      howToUseEn: "Use for everyday South Indian curries, dosas, shallow frying, and festive sweets.",
      howToUseTa: "\u0BA4\u0BCB\u0B9A\u0BC8, \u0BAA\u0BCA\u0BB0\u0BBF\u0BAF\u0BB2\u0BCD, \u0B95\u0BC1\u0BB4\u0BAE\u0BCD\u0BAA\u0BC1 \u0BAE\u0BB1\u0BCD\u0BB1\u0BC1\u0BAE\u0BCD \u0BAA\u0BB2\u0B95\u0BBE\u0BB0\u0B99\u0BCD\u0B95\u0BB3\u0BCD \u0B9A\u0BC6\u0BAF\u0BCD\u0BAF \u0BA4\u0BBF\u0BA9\u0BAE\u0BC1\u0BAE\u0BCD \u0BAA\u0BAF\u0BA9\u0BCD\u0BAA\u0B9F\u0BC1\u0BA4\u0BCD\u0BA4\u0BB2\u0BBE\u0BAE\u0BCD.",
      nutrition: { energyKcal: 884, totalFatG: 100, mufaG: 46, pufaG: 32, transFatG: 0 },
      storageEn: "Store in a cool, dry place away from direct sunlight.",
      storageTa: "\u0B9A\u0BC2\u0BB0\u0BBF\u0BAF \u0B92\u0BB3\u0BBF \u0BAA\u0B9F\u0BBE\u0BA4 \u0B95\u0BC1\u0BB3\u0BBF\u0BB0\u0BCD\u0BA8\u0BCD\u0BA4, \u0B89\u0BB2\u0BB0\u0BCD\u0BA8\u0BCD\u0BA4 \u0B87\u0B9F\u0BA4\u0BCD\u0BA4\u0BBF\u0BB2\u0BCD \u0BAE\u0BC2\u0B9F\u0BBF \u0BB5\u0BC8\u0B95\u0BCD\u0B95\u0BB5\u0BC1\u0BAE\u0BCD.",
      shelfLifeDays: 180,
      hsnCode: "1508",
      gstPercent: 5,
      attributes: {
        bestForEn: "Everyday Cooking & Frying",
        bestForTa: "\u0BA4\u0BBF\u0BA9\u0B9A\u0BB0\u0BBF \u0B9A\u0BAE\u0BC8\u0BAF\u0BB2\u0BCD & \u0BB5\u0BB1\u0BC1\u0BB5\u0BB2\u0BCD",
        strength: 3,
        purityBadgeEn: "Wood-Pressed \xB7 Pour Cap",
        purityBadgeTa: "\u0BAE\u0BB0\u0B9A\u0BCD\u0B9A\u0BC6\u0B95\u0BCD\u0B95\u0BC1 \xB7 1L & 500mL"
      },
      badges: ["best_seller", "cold_pressed"],
      images: [IMAGES.groundnut, IMAGES.groundnut500, IMAGES.studioGroundnut],
      videoUrl: "chekku-press-preview",
      status: "live",
      rating: 4.9,
      reviewCount: 286,
      salesLast30Days: 0,
      seoTitle: "Chekku Groundnut Oil (AU-103 / AU-104) | Aura Chekku",
      seoDescription: "Wood-pressed AURA Chekku Groundnut Oil in 1 L and 500 mL pour-cap bottles.",
      variants: makeBrochureOilVariants("prod-groundnut", "AU-103", "AU-104", 29e3, 17500, 56, 72)
    },
    {
      id: "prod-sesame",
      slug: "chekku-gingelly-oil",
      categorySlug: "chekku-oils",
      useType: "chekku_oils",
      nameEn: "Chekku Gingelly Oil",
      nameTa: "\u0B9A\u0BC6\u0B95\u0BCD\u0B95\u0BC1 \u0BA8\u0BB2\u0BCD\u0BB2\u0BC6\u0BA3\u0BCD\u0BA3\u0BC6\u0BAF\u0BCD",
      shortTagEn: "Wood-pressed \xB7 Classic flavour (1 L & 500 mL)",
      shortTagTa: "\u0B9A\u0BAE\u0BC8\u0BAF\u0BB2\u0BCD \u0BAE\u0BB1\u0BCD\u0BB1\u0BC1\u0BAE\u0BCD \u0B8A\u0BB1\u0BC1\u0B95\u0BBE\u0BAF\u0BCD\u0B95\u0BCD\u0B95\u0BC1 \u0B89\u0B95\u0BA8\u0BCD\u0BA4 \u0BAA\u0BBE\u0BB0\u0BAE\u0BCD\u0BAA\u0BB0\u0BBF\u0BAF \u0BA8\u0BB2\u0BCD\u0BB2\u0BC6\u0BA3\u0BCD\u0BA3\u0BC6\u0BAF\u0BCD",
      descriptionEn: "Wood-pressed gingelly (sesame) oil with a rich colour and classic flavour. Ideal for cooking and pickles.",
      descriptionTa: "\u0B9A\u0BAE\u0BC8\u0BAF\u0BB2\u0BCD \u0BAE\u0BB1\u0BCD\u0BB1\u0BC1\u0BAE\u0BCD \u0B8A\u0BB1\u0BC1\u0B95\u0BBE\u0BAF\u0BCD\u0B95\u0BCD\u0B95\u0BC1 \u0B89\u0B95\u0BA8\u0BCD\u0BA4 \u0B9A\u0BC6\u0BB4\u0BC1\u0BAE\u0BC8\u0BAF\u0BBE\u0BA9 \u0BA8\u0BBF\u0BB1\u0BAE\u0BC1\u0BAE\u0BCD \u0BAA\u0BBE\u0BB0\u0BAE\u0BCD\u0BAA\u0BB0\u0BBF\u0BAF \u0B9A\u0BC1\u0BB5\u0BC8\u0BAF\u0BC1\u0BAE\u0BCD \u0B95\u0BCA\u0BA3\u0BCD\u0B9F \u0BAE\u0BB0\u0B9A\u0BCD\u0B9A\u0BC6\u0B95\u0BCD\u0B95\u0BC1 \u0BA8\u0BB2\u0BCD\u0BB2\u0BC6\u0BA3\u0BCD\u0BA3\u0BC6\u0BAF\u0BCD.",
      benefitsEn: [
        "Rich colour and classic flavour perfect for curries & pickles",
        "Cold-pressed slowly below 42\xB0C to retain full sesame aroma",
        "Available in 1 L (AU-105) & 500 mL (AU-106) pour-cap bottles"
      ],
      benefitsTa: [
        "\u0B8A\u0BB1\u0BC1\u0B95\u0BBE\u0BAF\u0BCD, \u0B95\u0BBE\u0BB0\u0B95\u0BCD\u0B95\u0BC1\u0BB4\u0BAE\u0BCD\u0BAA\u0BC1 \u0BAE\u0BB1\u0BCD\u0BB1\u0BC1\u0BAE\u0BCD \u0B87\u0B9F\u0BCD\u0BB2\u0BBF \u0BAA\u0BCA\u0B9F\u0BBF\u0B95\u0BCD\u0B95\u0BC1 \u0B8F\u0BB1\u0BCD\u0BB1 \u0BAA\u0BBE\u0BB0\u0BAE\u0BCD\u0BAA\u0BB0\u0BBF\u0BAF \u0B9A\u0BC1\u0BB5\u0BC8",
        "42\xB0C-\u0B95\u0BCD\u0B95\u0BC1 \u0B95\u0BC0\u0BB4\u0BCD \u0B86\u0B9F\u0BCD\u0B9F\u0BAA\u0BCD\u0BAA\u0B9F\u0BC1\u0BB5\u0BA4\u0BBE\u0BB2\u0BCD \u0BA8\u0BB1\u0BC1\u0BAE\u0BA3\u0BAE\u0BCD \u0BAE\u0BBE\u0BB1\u0BBE\u0BAE\u0BB2\u0BCD \u0B87\u0BB0\u0BC1\u0B95\u0BCD\u0B95\u0BC1\u0BAE\u0BCD",
        "1 L (AU-105) \u0BAE\u0BB1\u0BCD\u0BB1\u0BC1\u0BAE\u0BCD 500 mL (AU-106) \u0B8A\u0BB1\u0BCD\u0BB1\u0BC1\u0BAE\u0BCD \u0BAE\u0BC2\u0B9F\u0BBF \u0BAA\u0BBE\u0B9F\u0BCD\u0B9F\u0BBF\u0BB2\u0BCD\u0B95\u0BB3\u0BBF\u0BB2\u0BCD"
      ],
      howToUseEn: "Ideal for daily cooking, tempering gravies, idli podi, and traditional pickles.",
      howToUseTa: "\u0B87\u0B9F\u0BCD\u0BB2\u0BBF \u0BAA\u0BCA\u0B9F\u0BBF, \u0B95\u0BC1\u0BB4\u0BAE\u0BCD\u0BAA\u0BC1 \u0BAE\u0BB1\u0BCD\u0BB1\u0BC1\u0BAE\u0BCD \u0BB5\u0BC0\u0B9F\u0BCD\u0B9F\u0BC1 \u0B8A\u0BB1\u0BC1\u0B95\u0BBE\u0BAF\u0BCD\u0B95\u0BB3\u0BC1\u0B95\u0BCD\u0B95\u0BC1 \u0BAA\u0BAF\u0BA9\u0BCD\u0BAA\u0B9F\u0BC1\u0BA4\u0BCD\u0BA4\u0BB5\u0BC1\u0BAE\u0BCD.",
      nutrition: { energyKcal: 884, totalFatG: 100, mufaG: 40, pufaG: 41, transFatG: 0 },
      storageEn: "Keep sealed in cool pantry away from moisture.",
      storageTa: "\u0B88\u0BB0\u0BAA\u0BCD\u0BAA\u0BA4\u0BAE\u0BCD \u0B87\u0BB2\u0BCD\u0BB2\u0BBE\u0BA4 \u0B95\u0BC1\u0BB3\u0BBF\u0BB0\u0BCD\u0BA8\u0BCD\u0BA4 \u0B87\u0B9F\u0BA4\u0BCD\u0BA4\u0BBF\u0BB2\u0BCD \u0BAE\u0BC2\u0B9F\u0BBF \u0B9A\u0BC7\u0BAE\u0BBF\u0B95\u0BCD\u0B95\u0BB5\u0BC1\u0BAE\u0BCD.",
      shelfLifeDays: 240,
      hsnCode: "1515",
      gstPercent: 5,
      attributes: {
        bestForEn: "Cooking & Pickles",
        bestForTa: "\u0B9A\u0BAE\u0BC8\u0BAF\u0BB2\u0BCD & \u0B8A\u0BB1\u0BC1\u0B95\u0BBE\u0BAF\u0BCD",
        strength: 5,
        purityBadgeEn: "Wood-Pressed \xB7 Pour Cap",
        purityBadgeTa: "\u0BAE\u0BB0\u0B9A\u0BCD\u0B9A\u0BC6\u0B95\u0BCD\u0B95\u0BC1 \xB7 1L & 500mL"
      },
      badges: ["best_seller", "cold_pressed"],
      images: [IMAGES.sesame, IMAGES.sesame500, IMAGES.studioSesame],
      videoUrl: "chekku-press-preview",
      status: "live",
      rating: 4.9,
      reviewCount: 315,
      salesLast30Days: 0,
      seoTitle: "Chekku Gingelly Oil (AU-105 / AU-106) | Aura Chekku",
      seoDescription: "Wood-pressed AURA Chekku Gingelly Oil in 1 L and 500 mL pour-cap bottles.",
      variants: makeBrochureOilVariants("prod-sesame", "AU-105", "AU-106", 4e4, 23e3, 44, 58)
    },
    // 02 — SPROUTED MIXES (AU-201 to AU-204)
    {
      id: "prod-ulundhu-kali",
      slug: "sprouted-ulundhu-kali-mix",
      categorySlug: "sprouted-mixes",
      useType: "sprouted_mixes",
      nameEn: "Sprouted Ulundhu Kali Mix",
      nameTa: "\u0BAE\u0BC1\u0BB3\u0BC8\u0B95\u0B9F\u0BCD\u0B9F\u0BBF\u0BAF \u0B89\u0BB3\u0BC1\u0BA8\u0BCD\u0BA4\u0B99\u0BCD \u0B95\u0BB3\u0BBF \u0BAE\u0BBE\u0BB5\u0BC1",
      shortTagEn: "Sprouted \xB7 200 g (Set of 2 pouches)",
      shortTagTa: "\u0BB5\u0BC0\u0B9F\u0BCD\u0B9F\u0BC1\u0B9A\u0BCD \u0B9A\u0BC1\u0BB5\u0BC8 \xB7 200 \u0B95\u0BBF\u0BB0\u0BBE\u0BAE\u0BCD (2 \u0BAA\u0BB5\u0BC1\u0B9A\u0BCD \u0BA4\u0BCA\u0B95\u0BC1\u0BAA\u0BCD\u0BAA\u0BC1)",
      descriptionEn: "A traditional sprouted urad (ulundhu) kali mix. Simple to prepare, with a wholesome home-style taste.",
      descriptionTa: "\u0BB5\u0BC0\u0B9F\u0BCD\u0B9F\u0BC1\u0B9A\u0BCD \u0B9A\u0BC1\u0BB5\u0BC8\u0BAF\u0BBF\u0BB2\u0BCD \u0B8E\u0BB3\u0BBF\u0BA4\u0BBE\u0B95\u0B95\u0BCD \u0B95\u0BBF\u0BB3\u0BB1\u0BC1\u0BAE\u0BCD \u0BAA\u0BBE\u0BB0\u0BAE\u0BCD\u0BAA\u0BB0\u0BBF\u0BAF \u0BAE\u0BC1\u0BB3\u0BC8\u0B95\u0B9F\u0BCD\u0B9F\u0BBF\u0BAF \u0B95\u0BB0\u0BC1\u0BAA\u0BCD\u0BAA\u0BC1 \u0B89\u0BB3\u0BC1\u0BA8\u0BCD\u0BA4\u0B99\u0BCD\u0B95\u0BB3\u0BBF \u0BAE\u0BBE\u0BB5\u0BC1.",
      benefitsEn: [
        "Made from sprouted whole urad dal for high digestibility & iron",
        "Quick 8-minute preparation with palm jaggery & Chekku Gingelly Oil",
        "No artificial colours, flavours, or preservatives (AU-201)"
      ],
      benefitsTa: [
        "\u0BAE\u0BC1\u0BB3\u0BC8\u0B95\u0B9F\u0BCD\u0B9F\u0BBF\u0BAF \u0B89\u0BB3\u0BC1\u0BA8\u0BCD\u0BA4\u0BC1 \u0B8E\u0BA9\u0BCD\u0BAA\u0BA4\u0BBE\u0BB2\u0BCD \u0B8E\u0BB3\u0BBF\u0BA4\u0BBF\u0BB2\u0BCD \u0B9A\u0BC6\u0BB0\u0BBF\u0BAE\u0BBE\u0BA9\u0BAE\u0BCD & \u0B89\u0B9F\u0BB2\u0BCD \u0BB5\u0BB2\u0BBF\u0BAE\u0BC8 \u0BA4\u0BB0\u0BC1\u0BAE\u0BCD",
        "\u0BA8\u0BB2\u0BCD\u0BB2\u0BC6\u0BA3\u0BCD\u0BA3\u0BC6\u0BAF\u0BCD & \u0BA8\u0BBE\u0B9F\u0BCD\u0B9F\u0BC1\u0B9A\u0BCD\u0B9A\u0BB0\u0BCD\u0B95\u0BCD\u0B95\u0BB0\u0BC8\u0BAF\u0BC1\u0B9F\u0BA9\u0BCD 8 \u0BA8\u0BBF\u0BAE\u0BBF\u0B9F\u0BA4\u0BCD\u0BA4\u0BBF\u0BB2\u0BCD \u0BA4\u0BAF\u0BBE\u0BB0\u0BBF\u0B95\u0BCD\u0B95\u0BB2\u0BBE\u0BAE\u0BCD",
        "\u0B9A\u0BC6\u0BAF\u0BB1\u0BCD\u0B95\u0BC8 \u0BA8\u0BBF\u0BB1\u0BAE\u0BBF\u0B95\u0BB3\u0BCD \u0BAE\u0BB1\u0BCD\u0BB1\u0BC1\u0BAE\u0BCD \u0BB0\u0B9A\u0BBE\u0BAF\u0BA9\u0B99\u0BCD\u0B95\u0BB3\u0BCD \u0B87\u0BB2\u0BCD\u0BB2\u0BBE\u0BA4\u0BA4\u0BC1 (AU-201)"
      ],
      howToUseEn: "Whisk 1 cup mix with water, simmer gently while stirring, and serve warm with AURA Chekku Gingelly Oil & Herbal Jaggery.",
      howToUseTa: "\u0BAE\u0BBE\u0BB5\u0BC1\u0B9F\u0BA9\u0BCD \u0BA4\u0BA3\u0BCD\u0BA3\u0BC0\u0BB0\u0BCD \u0B9A\u0BC7\u0BB0\u0BCD\u0BA4\u0BCD\u0BA4\u0BC1 \u0B95\u0B9F\u0BCD\u0B9F\u0BBF\u0BAF\u0BBF\u0BA9\u0BCD\u0BB1\u0BBF \u0B95\u0BB2\u0BA8\u0BCD\u0BA4\u0BC1 \u0BAE\u0BBF\u0BA4\u0BAE\u0BBE\u0BA9 \u0BA4\u0BC0\u0BAF\u0BBF\u0BB2\u0BCD \u0B95\u0BBF\u0BB3\u0BB1\u0BBF \u0BA8\u0BB2\u0BCD\u0BB2\u0BC6\u0BA3\u0BCD\u0BA3\u0BC6\u0BAF\u0BCD \u0B8A\u0BB1\u0BCD\u0BB1\u0BBF \u0BAA\u0BB0\u0BBF\u0BAE\u0BBE\u0BB1\u0BB5\u0BC1\u0BAE\u0BCD.",
      nutrition: { energyKcal: 360, totalFatG: 2, mufaG: 1, pufaG: 1, transFatG: 0 },
      storageEn: "Reseal zip-lock pouch after opening and store in a cool dry jar.",
      storageTa: "\u0BAA\u0BAF\u0BA9\u0BCD\u0BAA\u0B9F\u0BC1\u0BA4\u0BCD\u0BA4\u0BBF\u0BAF \u0BAA\u0BBF\u0BA9\u0BCD \u0B9C\u0BBF\u0BAA\u0BCD-\u0BB2\u0BBE\u0B95\u0BCD \u0BAA\u0BC8\u0BAF\u0BC8 \u0BA8\u0BA9\u0BCD\u0B95\u0BC1 \u0BAE\u0BC2\u0B9F\u0BBF \u0B89\u0BB2\u0BB0\u0BCD\u0BA8\u0BCD\u0BA4 \u0B87\u0B9F\u0BA4\u0BCD\u0BA4\u0BBF\u0BB2\u0BCD \u0BB5\u0BC8\u0B95\u0BCD\u0B95\u0BB5\u0BC1\u0BAE\u0BCD.",
      shelfLifeDays: 180,
      hsnCode: "1901",
      gstPercent: 5,
      attributes: {
        bestForEn: "Morning Kali & Bone Strength",
        bestForTa: "\u0B95\u0BBE\u0BB2\u0BC8 \u0B9A\u0BA4\u0BCD\u0BA4\u0BBE\u0BA9 \u0B95\u0BB3\u0BBF",
        strength: 3,
        purityBadgeEn: "Sprouted \xB7 Set of 2",
        purityBadgeTa: "\u0BAE\u0BC1\u0BB3\u0BC8\u0B95\u0B9F\u0BCD\u0B9F\u0BBF\u0BAF\u0BA4\u0BC1 \xB7 2 \u0BAA\u0BB5\u0BC1\u0B9A\u0BCD"
      },
      badges: ["best_seller", "new"],
      images: [IMAGES.ulundhuKali],
      status: "live",
      rating: 4.9,
      reviewCount: 162,
      salesLast30Days: 0,
      seoTitle: "Sprouted Ulundhu Kali Mix (AU-201) | Aura Chekku",
      seoDescription: "Traditional sprouted urad ulundhu kali mix in 200 g set of 2 pouches.",
      variants: makeBrochurePouchVariant("prod-ulundhu-kali", "AU-201", "200 g (Set of 2)", 200, 14e3, 52)
    },
    {
      id: "prod-kavuni-kali",
      slug: "karuppu-kavuni-sprouted-ulundhan-kali-mix",
      categorySlug: "sprouted-mixes",
      useType: "sprouted_mixes",
      nameEn: "Karuppu Kavuni Sprouted Ulundhan Kali Mix",
      nameTa: "\u0B95\u0BB0\u0BC1\u0BAA\u0BCD\u0BAA\u0BC1 \u0B95\u0BB5\u0BC1\u0BA9\u0BBF \u0BAE\u0BC1\u0BB3\u0BC8\u0B95\u0B9F\u0BCD\u0B9F\u0BBF\u0BAF \u0B89\u0BB3\u0BC1\u0BA8\u0BCD\u0BA4\u0B99\u0BCD\u0B95\u0BB3\u0BBF \u0BAE\u0BBE\u0BB5\u0BC1",
      shortTagEn: "Black Kavuni Rice + Sprouted Urad \xB7 200 g (Set of 2)",
      shortTagTa: "\u0B95\u0BB0\u0BC1\u0BAA\u0BCD\u0BAA\u0BC1 \u0B95\u0BB5\u0BC1\u0BA9\u0BBF \u0B85\u0BB0\u0BBF\u0B9A\u0BBF + \u0BAE\u0BC1\u0BB3\u0BC8\u0B95\u0B9F\u0BCD\u0B9F\u0BBF\u0BAF \u0B89\u0BB3\u0BC1\u0BA8\u0BCD\u0BA4\u0BC1 \xB7 200g",
      descriptionEn: "Black kavuni rice with sprouted urad. A traditional kali mix with a rich, earthy taste and antioxidant anthocyanins.",
      descriptionTa: "\u0BAA\u0BBE\u0BB0\u0BAE\u0BCD\u0BAA\u0BB0\u0BBF\u0BAF \u0B95\u0BB0\u0BC1\u0BAA\u0BCD\u0BAA\u0BC1 \u0B95\u0BB5\u0BC1\u0BA9\u0BBF \u0B85\u0BB0\u0BBF\u0B9A\u0BBF \u0BAE\u0BB1\u0BCD\u0BB1\u0BC1\u0BAE\u0BCD \u0BAE\u0BC1\u0BB3\u0BC8\u0B95\u0B9F\u0BCD\u0B9F\u0BBF\u0BAF \u0B89\u0BB3\u0BC1\u0BA8\u0BCD\u0BA4\u0BC1 \u0B9A\u0BC7\u0BB0\u0BCD\u0BA8\u0BCD\u0BA4 \u0B9A\u0BC6\u0BB4\u0BC1\u0BAE\u0BC8\u0BAF\u0BBE\u0BA9 \u0B9A\u0BA4\u0BCD\u0BA4\u0BC1 \u0BA8\u0BBF\u0BB1\u0BC8\u0BA8\u0BCD\u0BA4 \u0B95\u0BB3\u0BBF \u0BAE\u0BBE\u0BB5\u0BC1.",
      benefitsEn: [
        "Heirloom Karuppu Kavuni rice blended with sprouted urad dal",
        "Naturally rich in dietary fibre and deep roasted aroma",
        "Set of 2 home-made 200 g pouches (AU-202)"
      ],
      benefitsTa: [
        "\u0BAA\u0BBE\u0BB0\u0BAE\u0BCD\u0BB0\u0BBF\u0BAF \u0B95\u0BB0\u0BC1\u0BAA\u0BCD\u0BAA\u0BC1 \u0B95\u0BB5\u0BC1\u0BA9\u0BBF \u0B85\u0BB0\u0BBF\u0B9A\u0BBF \u0BAE\u0BB1\u0BCD\u0BB1\u0BC1\u0BAE\u0BCD \u0BAE\u0BC1\u0BB3\u0BC8\u0B95\u0B9F\u0BCD\u0B9F\u0BBF\u0BAF \u0B89\u0BB3\u0BC1\u0BA8\u0BCD\u0BA4\u0BBF\u0BA9\u0BCD \u0B95\u0BC2\u0B9F\u0BCD\u0B9F\u0BC1\u0B9A\u0BCD \u0B9A\u0BA4\u0BCD\u0BA4\u0BC1",
        "\u0BA8\u0BBE\u0BB0\u0BCD\u0B9A\u0BCD\u0B9A\u0BA4\u0BCD\u0BA4\u0BC1 \u0BAE\u0BB1\u0BCD\u0BB1\u0BC1\u0BAE\u0BCD \u0B86\u0BA9\u0BCD\u0B9F\u0BBF-\u0B86\u0B95\u0BCD\u0BB8\u0BBF\u0B9F\u0BA9\u0BCD\u0B9F\u0BCD\u0B95\u0BB3\u0BCD \u0BA8\u0BBF\u0BB1\u0BC8\u0BA8\u0BCD\u0BA4\u0BA4\u0BC1",
        "200 \u0B95\u0BBF\u0BB0\u0BBE\u0BAE\u0BCD 2 \u0BAA\u0BB5\u0BC1\u0B9A\u0BCD \u0BA4\u0BCA\u0B95\u0BC1\u0BAA\u0BCD\u0BAA\u0BC1 (AU-202)"
      ],
      howToUseEn: "Cook with water for 8\u201310 minutes on low flame and finish with herbal jaggery and Chekku Gingelly Oil.",
      howToUseTa: "\u0BA8\u0BC0\u0BB0\u0BBF\u0BB2\u0BCD \u0B95\u0BB0\u0BC8\u0BA4\u0BCD\u0BA4\u0BC1 \u0B9A\u0BBF\u0BB1\u0BC1 \u0BA4\u0BC0\u0BAF\u0BBF\u0BB2\u0BCD \u0BB5\u0BC7\u0B95\u0BB5\u0BC8\u0BA4\u0BCD\u0BA4\u0BC1 \u0BA8\u0BBE\u0B9F\u0BCD\u0B9F\u0BC1\u0B9A\u0BCD\u0B9A\u0BB0\u0BCD\u0B95\u0BCD\u0B95\u0BB0\u0BC8 & \u0BA8\u0BB2\u0BCD\u0BB2\u0BC6\u0BA3\u0BCD\u0BA3\u0BC6\u0BAF\u0BCD \u0B9A\u0BC7\u0BB0\u0BCD\u0BA4\u0BCD\u0BA4\u0BC1 \u0B9A\u0BC1\u0BB5\u0BC8\u0B95\u0BCD\u0B95\u0BB5\u0BC1\u0BAE\u0BCD.",
      nutrition: { energyKcal: 368, totalFatG: 2, mufaG: 1, pufaG: 1, transFatG: 0 },
      storageEn: "Store tightly sealed in cool dry cabinet.",
      storageTa: "\u0B89\u0BB2\u0BB0\u0BCD\u0BA8\u0BCD\u0BA4 \u0B95\u0BBE\u0BB1\u0BCD\u0BB1\u0BC1\u0BAA\u0BCD \u0BAA\u0BC1\u0B95\u0BBE\u0BA4 \u0B87\u0B9F\u0BA4\u0BCD\u0BA4\u0BBF\u0BB2\u0BCD \u0B9A\u0BC7\u0BAE\u0BBF\u0B95\u0BCD\u0B95\u0BB5\u0BC1\u0BAE\u0BCD.",
      shelfLifeDays: 180,
      hsnCode: "1901",
      gstPercent: 5,
      attributes: {
        bestForEn: "Antioxidant Traditional Meal",
        bestForTa: "\u0BAA\u0BBE\u0BB0\u0BAE\u0BCD\u0BAA\u0BB0\u0BBF\u0BAF \u0B9A\u0BA4\u0BCD\u0BA4\u0BBE\u0BA9 \u0B89\u0BA3\u0BB5\u0BC1",
        strength: 4,
        purityBadgeEn: "Sprouted \xB7 Set of 2",
        purityBadgeTa: "\u0B95\u0BB0\u0BC1\u0BAA\u0BCD\u0BAA\u0BC1 \u0B95\u0BB5\u0BC1\u0BA9\u0BBF \xB7 2 \u0BAA\u0BB5\u0BC1\u0B9A\u0BCD"
      },
      badges: ["best_seller", "new"],
      images: [IMAGES.kavuniKali],
      status: "live",
      rating: 4.9,
      reviewCount: 144,
      salesLast30Days: 0,
      seoTitle: "Karuppu Kavuni Sprouted Ulundhan Kali Mix (AU-202) | Aura",
      seoDescription: "Black kavuni rice with sprouted urad kali mix \u2014 200 g set of 2 pouches.",
      variants: makeBrochurePouchVariant("prod-kavuni-kali", "AU-202", "200 g (Set of 2)", 200, 15e3, 44)
    },
    {
      id: "prod-ragi-malt",
      slug: "sprouted-ragi-malt",
      categorySlug: "sprouted-mixes",
      useType: "sprouted_mixes",
      nameEn: "Sprouted Ragi Malt",
      nameTa: "\u0BAE\u0BC1\u0BB3\u0BC8\u0B95\u0B9F\u0BCD\u0B9F\u0BBF\u0BAF \u0B95\u0BC7\u0BB4\u0BCD\u0BB5\u0BB0\u0B95\u0BC1 \u0B95\u0BC2\u0BB4\u0BCD \u0BAE\u0BBE\u0BB5\u0BC1",
      shortTagEn: "Sprouted Ragi + Nuts \xB7 200 g (Set of 2 pouches)",
      shortTagTa: "\u0BA8\u0B9F\u0BCD\u0BB8\u0BCD & \u0BAE\u0BC1\u0BB3\u0BC8\u0B95\u0B9F\u0BCD\u0B9F\u0BBF\u0BAF \u0BB0\u0BBE\u0B95\u0BBF \xB7 \u0B95\u0BBE\u0BB2\u0BC8 \u0B9A\u0BA4\u0BCD\u0BA4\u0BC1 \u0BAA\u0BBE\u0BA9\u0BAE\u0BCD",
      descriptionEn: "Sprouted ragi (finger millet) malt with nuts. A wholesome, calcium-rich start for your family\u2019s morning.",
      descriptionTa: "\u0BAE\u0BC1\u0BB3\u0BC8\u0B95\u0B9F\u0BCD\u0B9F\u0BBF\u0BAF \u0B95\u0BC7\u0BB4\u0BCD\u0BB5\u0BB0\u0B95\u0BC1 \u0BAE\u0BB1\u0BCD\u0BB1\u0BC1\u0BAE\u0BCD \u0BAA\u0BBE\u0BA4\u0BBE\u0BAE\u0BCD \u0BAE\u0BC1\u0BA8\u0BCD\u0BA4\u0BBF\u0BB0\u0BBF \u0BA8\u0B9F\u0BCD\u0BB8\u0BCD \u0B9A\u0BC7\u0BB0\u0BCD\u0BA8\u0BCD\u0BA4 \u0B9A\u0BA4\u0BCD\u0BA4\u0BBE\u0BA9, \u0B9A\u0BC1\u0BB5\u0BC8\u0BAF\u0BBE\u0BA9 \u0B95\u0BBE\u0BB2\u0BC8 \u0BAA\u0BBE\u0BA9 \u0BAE\u0BBE\u0BB5\u0BC1.",
      benefitsEn: [
        "Sprouted finger millet naturally unlocks iron & calcium absorption",
        "Blended with roasted almonds, cashews & cardamom\u2014no artificial flavour",
        "Comes in a convenient 200 g set of 2 pouches (AU-203)"
      ],
      benefitsTa: [
        "\u0B95\u0BBE\u0BB2\u0BCD\u0B9A\u0BBF\u0BAF\u0BAE\u0BCD \u0BAE\u0BB1\u0BCD\u0BB1\u0BC1\u0BAE\u0BCD \u0B87\u0BB0\u0BC1\u0BAE\u0BCD\u0BAA\u0BC1\u0B9A\u0BCD\u0B9A\u0BA4\u0BCD\u0BA4\u0BC1 \u0B8E\u0BB3\u0BBF\u0BA4\u0BBF\u0BB2\u0BCD \u0B95\u0BBF\u0B9F\u0BC8\u0B95\u0BCD\u0B95 \u0BAE\u0BC1\u0BB3\u0BC8\u0B95\u0B9F\u0BCD\u0B9F\u0BBF\u0BAF \u0B95\u0BC7\u0BB4\u0BCD\u0BB5\u0BB0\u0B95\u0BC1",
        "\u0BAA\u0BBE\u0BA4\u0BBE\u0BAE\u0BCD, \u0BAE\u0BC1\u0BA8\u0BCD\u0BA4\u0BBF\u0BB0\u0BBF & \u0B8F\u0BB2\u0B95\u0BCD\u0B95\u0BBE\u0BAF\u0BCD \u0B9A\u0BC1\u0BB5\u0BC8\u0BAF\u0BC1\u0B9F\u0BA9\u0BCD \u0B95\u0BC1\u0BB4\u0BA8\u0BCD\u0BA4\u0BC8\u0B95\u0BB3\u0BCD \u0BAE\u0BC1\u0BA4\u0BB2\u0BCD \u0BAA\u0BC6\u0BB0\u0BBF\u0BAF\u0BB5\u0BB0\u0BCD \u0BB5\u0BB0\u0BC8 \u0B8F\u0BB1\u0BCD\u0BB1\u0BA4\u0BC1",
        "200 \u0B95\u0BBF\u0BB0\u0BBE\u0BAE\u0BCD 2 \u0BAA\u0BB5\u0BC1\u0B9A\u0BCD \u0BA4\u0BCA\u0B95\u0BC1\u0BAA\u0BCD\u0BAA\u0BC1 (AU-203)"
      ],
      howToUseEn: "Mix 2 tbsp in cold milk or water, bring to a gentle simmer for 3 minutes, and sweeten with Herbal Jaggery Powder.",
      howToUseTa: "\u0BAA\u0BBE\u0BB2\u0BCD \u0B85\u0BB2\u0BCD\u0BB2\u0BA4\u0BC1 \u0BA8\u0BC0\u0BB0\u0BBF\u0BB2\u0BCD 2 \u0BB8\u0BCD\u0BAA\u0BC2\u0BA9\u0BCD \u0B95\u0BB2\u0BA8\u0BCD\u0BA4\u0BC1 3 \u0BA8\u0BBF\u0BAE\u0BBF\u0B9F\u0BAE\u0BCD \u0B95\u0BCA\u0BA4\u0BBF\u0B95\u0BCD\u0B95 \u0BB5\u0BC8\u0BA4\u0BCD\u0BA4\u0BC1 \u0BA8\u0BBE\u0B9F\u0BCD\u0B9F\u0BC1\u0B9A\u0BCD\u0B9A\u0BB0\u0BCD\u0B95\u0BCD\u0B95\u0BB0\u0BC8 \u0B9A\u0BC7\u0BB0\u0BCD\u0BA4\u0BCD\u0BA4\u0BC1\u0BAA\u0BCD \u0BAA\u0BB0\u0BC1\u0B95\u0BB5\u0BC1\u0BAE\u0BCD.",
      nutrition: { energyKcal: 382, totalFatG: 4, mufaG: 2, pufaG: 1, transFatG: 0 },
      storageEn: "Keep pouch tightly sealed in a cool pantry.",
      storageTa: "\u0B95\u0BC1\u0BB3\u0BBF\u0BB0\u0BCD\u0BA8\u0BCD\u0BA4 \u0B89\u0BB2\u0BB0\u0BCD\u0BA8\u0BCD\u0BA4 \u0B87\u0B9F\u0BA4\u0BCD\u0BA4\u0BBF\u0BB2\u0BCD \u0BAE\u0BC2\u0B9F\u0BBF \u0BB5\u0BC8\u0B95\u0BCD\u0B95\u0BB5\u0BC1\u0BAE\u0BCD.",
      shelfLifeDays: 180,
      hsnCode: "1901",
      gstPercent: 5,
      attributes: {
        bestForEn: "Kids & Family Breakfast Drink",
        bestForTa: "\u0B95\u0BBE\u0BB2\u0BC8 \u0B9A\u0BA4\u0BCD\u0BA4\u0BC1 \u0BAA\u0BBE\u0BA9\u0BAE\u0BCD",
        strength: 2,
        purityBadgeEn: "Sprouted \xB7 Set of 2",
        purityBadgeTa: "\u0BA8\u0B9F\u0BCD\u0BB8\u0BCD \u0B95\u0BB2\u0BA8\u0BCD\u0BA4\u0BA4\u0BC1 \xB7 2 \u0BAA\u0BB5\u0BC1\u0B9A\u0BCD"
      },
      badges: ["new", "offer"],
      images: [IMAGES.ragiMalt],
      status: "live",
      rating: 4.8,
      reviewCount: 118,
      salesLast30Days: 0,
      seoTitle: "Sprouted Ragi Malt (AU-203) | Aura Chekku",
      seoDescription: "Sprouted ragi finger millet malt with nuts in 200 g set of 2 pouches.",
      variants: makeBrochurePouchVariant("prod-ragi-malt", "AU-203", "200 g (Set of 2)", 200, 15e3, 40)
    },
    {
      id: "prod-vendaya-kali",
      slug: "sprouted-vendaya-kali-mix",
      categorySlug: "sprouted-mixes",
      useType: "sprouted_mixes",
      nameEn: "Sprouted Vendaya Kali Mix",
      nameTa: "\u0BAE\u0BC1\u0BB3\u0BC8\u0B95\u0B9F\u0BCD\u0B9F\u0BBF\u0BAF \u0BB5\u0BC6\u0BA8\u0BCD\u0BA4\u0BAF\u0B95\u0BCD \u0B95\u0BB3\u0BBF \u0BAE\u0BBE\u0BB5\u0BC1",
      shortTagEn: "Sprouted Fenugreek Cooling Kali \xB7 200 g (Set of 2)",
      shortTagTa: "\u0B89\u0B9F\u0BB2\u0BCD \u0B9A\u0BC2\u0B9F\u0BCD\u0B9F\u0BC8 \u0BA4\u0BA3\u0BBF\u0B95\u0BCD\u0B95\u0BC1\u0BAE\u0BCD \u0BB5\u0BC6\u0BA8\u0BCD\u0BA4\u0BAF\u0B95\u0BCD \u0B95\u0BB3\u0BBF \xB7 200g",
      descriptionEn: "Sprouted vendhayam (fenugreek) kali mix, prepared in the traditional way for body cooling and gut harmony.",
      descriptionTa: "\u0B89\u0B9F\u0BB2\u0BCD \u0B9A\u0BC2\u0B9F\u0BCD\u0B9F\u0BC8\u0BA4\u0BCD \u0BA4\u0BA3\u0BBF\u0BA4\u0BCD\u0BA4\u0BC1 \u0B9A\u0BC6\u0BB0\u0BBF\u0BAE\u0BBE\u0BA9\u0BA4\u0BCD\u0BA4\u0BC8 \u0B9A\u0BC0\u0BB0\u0BBE\u0B95\u0BCD\u0B95\u0BC1\u0BAE\u0BCD \u0BAA\u0BBE\u0BB0\u0BAE\u0BCD\u0BAA\u0BB0\u0BBF\u0BAF \u0BAE\u0BC1\u0BB3\u0BC8\u0B95\u0B9F\u0BCD\u0B9F\u0BBF\u0BAF \u0BB5\u0BC6\u0BA8\u0BCD\u0BA4\u0BAF\u0B95\u0BCD \u0B95\u0BB3\u0BBF \u0BAE\u0BBE\u0BB5\u0BC1.",
      benefitsEn: [
        "Traditional cooling Tamil Nadu breakfast packed with sprouted fenugreek",
        "Zero synthetic bitterness suppressors or preservatives",
        "Set of 2 sealed pouches of 200 g (AU-204)"
      ],
      benefitsTa: [
        "\u0BAA\u0BBE\u0BB0\u0BAE\u0BCD\u0BAA\u0BB0\u0BBF\u0BAF \u0BAE\u0BC1\u0BB1\u0BC8\u0BAF\u0BBF\u0BB2\u0BCD \u0B89\u0B9F\u0BB2\u0BCD \u0B95\u0BC1\u0BB3\u0BBF\u0BB0\u0BCD\u0B9A\u0BCD\u0B9A\u0BBF \u0BA4\u0BB0\u0BC1\u0BAE\u0BCD \u0BAE\u0BC1\u0BB3\u0BC8\u0B95\u0B9F\u0BCD\u0B9F\u0BBF\u0BAF \u0BB5\u0BC6\u0BA8\u0BCD\u0BA4\u0BAF\u0B95\u0BCD \u0B95\u0BB3\u0BBF",
        "\u0B9A\u0BC6\u0BAF\u0BB1\u0BCD\u0B95\u0BC8 \u0BB0\u0B9A\u0BBE\u0BAF\u0BA9\u0B99\u0BCD\u0B95\u0BB3\u0BCD \u0B8E\u0BA4\u0BC1\u0BB5\u0BC1\u0BAE\u0BCD \u0B9A\u0BC7\u0BB0\u0BCD\u0B95\u0BCD\u0B95\u0BAA\u0BCD\u0BAA\u0B9F\u0BBE\u0BA4\u0BA4\u0BC1",
        "200 \u0B95\u0BBF\u0BB0\u0BBE\u0BAE\u0BCD 2 \u0BAA\u0BB5\u0BC1\u0B9A\u0BCD \u0BA4\u0BCA\u0B95\u0BC1\u0BAA\u0BCD\u0BAA\u0BC1 (AU-204)"
      ],
      howToUseEn: "Stir with water until smooth, cook on low heat, and top generously with palm/herbal jaggery and Chekku Gingelly Oil.",
      howToUseTa: "\u0BA4\u0BA3\u0BCD\u0BA3\u0BC0\u0BB0\u0BBF\u0BB2\u0BCD \u0B95\u0BB0\u0BC8\u0BA4\u0BCD\u0BA4\u0BC1 \u0BAE\u0BBF\u0BA4\u0BAE\u0BBE\u0BA9 \u0BA4\u0BC0\u0BAF\u0BBF\u0BB2\u0BCD \u0B95\u0BBF\u0BB3\u0BB1\u0BBF \u0BB5\u0BC6\u0BB2\u0BCD\u0BB2\u0BAE\u0BCD & \u0BA8\u0BB2\u0BCD\u0BB2\u0BC6\u0BA3\u0BCD\u0BA3\u0BC6\u0BAF\u0BC1\u0B9F\u0BA9\u0BCD \u0BAA\u0BB0\u0BBF\u0BAE\u0BBE\u0BB1\u0BB5\u0BC1\u0BAE\u0BCD.",
      nutrition: { energyKcal: 352, totalFatG: 3, mufaG: 1, pufaG: 1, transFatG: 0 },
      storageEn: "Keep sealed in a dry container away from steam.",
      storageTa: "\u0B88\u0BB0\u0BAE\u0BBF\u0BA9\u0BCD\u0BB1\u0BBF \u0B89\u0BB2\u0BB0\u0BCD\u0BA8\u0BCD\u0BA4 \u0BAA\u0BBE\u0BA4\u0BCD\u0BA4\u0BBF\u0BB0\u0BA4\u0BCD\u0BA4\u0BBF\u0BB2\u0BCD \u0BAE\u0BC2\u0B9F\u0BBF \u0BB5\u0BC8\u0B95\u0BCD\u0B95\u0BB5\u0BC1\u0BAE\u0BCD.",
      shelfLifeDays: 180,
      hsnCode: "1901",
      gstPercent: 5,
      attributes: {
        bestForEn: "Body Cooling & Gut Health",
        bestForTa: "\u0B89\u0B9F\u0BB2\u0BCD \u0B95\u0BC1\u0BB3\u0BBF\u0BB0\u0BCD\u0B9A\u0BCD\u0B9A\u0BBF",
        strength: 4,
        purityBadgeEn: "Sprouted \xB7 Set of 2",
        purityBadgeTa: "\u0BAE\u0BC1\u0BB3\u0BC8\u0B95\u0B9F\u0BCD\u0B9F\u0BBF\u0BAF\u0BA4\u0BC1 \xB7 2 \u0BAA\u0BB5\u0BC1\u0B9A\u0BCD"
      },
      badges: ["new"],
      images: [IMAGES.vendayaKali],
      status: "live",
      rating: 4.8,
      reviewCount: 92,
      salesLast30Days: 0,
      seoTitle: "Sprouted Vendaya Kali Mix (AU-204) | Aura Chekku",
      seoDescription: "Traditional sprouted fenugreek vendaya kali mix in 200 g set of 2 pouches.",
      variants: makeBrochurePouchVariant("prod-vendaya-kali", "AU-204", "200 g (Set of 2)", 200, 14e3, 34)
    },
    // 03 — JAGGERY & HEALTH MIX (AU-205 to AU-206)
    {
      id: "prod-herbal-jaggery",
      slug: "herbal-jaggery-powder",
      categorySlug: "pantry",
      useType: "pantry",
      nameEn: "Herbal Jaggery Powder",
      nameTa: "\u0BAE\u0BC2\u0BB2\u0BBF\u0B95\u0BC8 \u0BA8\u0BBE\u0B9F\u0BCD\u0B9F\u0BC1\u0B9A\u0BCD\u0B9A\u0BB0\u0BCD\u0B95\u0BCD\u0B95\u0BB0\u0BC8",
      shortTagEn: "Herbal Nattu Sarkarai \xB7 400 g Zip-lock Pouch",
      shortTagTa: "\u0B9A\u0BC1\u0B95\u0BCD\u0B95\u0BC1 & \u0BAE\u0BC2\u0BB2\u0BBF\u0B95\u0BC8\u0B95\u0BB3\u0BCD \u0B95\u0BB2\u0BA8\u0BCD\u0BA4 \u0BA8\u0BBE\u0B9F\u0BCD\u0B9F\u0BC1\u0B9A\u0BCD\u0B9A\u0BB0\u0BCD\u0B95\u0BCD\u0B95\u0BB0\u0BC8 \xB7 400g",
      descriptionEn: "Herbal nattu sarkarai (jaggery) powder blended with traditional immunity herbs and aromatic spices in a shelf-ready zip-lock pouch.",
      descriptionTa: "\u0BAA\u0BBE\u0BB0\u0BAE\u0BCD\u0BAA\u0BB0\u0BBF\u0BAF \u0BAE\u0BC2\u0BB2\u0BBF\u0B95\u0BC8\u0B95\u0BB3\u0BCD \u0BAE\u0BB1\u0BCD\u0BB1\u0BC1\u0BAE\u0BCD \u0BA8\u0BB1\u0BC1\u0BAE\u0BA3\u0BAA\u0BCD \u0BAA\u0BCA\u0BB0\u0BC1\u0B9F\u0BCD\u0B95\u0BB3\u0BCD \u0B95\u0BB2\u0BA8\u0BCD\u0BA4 \u0B9A\u0BC1\u0BA4\u0BCD\u0BA4\u0BAE\u0BBE\u0BA9 \u0BA8\u0BBE\u0B9F\u0BCD\u0B9F\u0BC1\u0B9A\u0BCD\u0B9A\u0BB0\u0BCD\u0B95\u0BCD\u0B95\u0BB0\u0BC8 400 \u0B95\u0BBF\u0BB0\u0BBE\u0BAE\u0BCD \u0B9C\u0BBF\u0BAA\u0BCD-\u0BB2\u0BBE\u0B95\u0BCD \u0BAA\u0BB5\u0BC1\u0B9A\u0BCD.",
      benefitsEn: [
        "Unrefined sugarcane jaggery infused with dry ginger, tulsi & herbs",
        "Ideal natural sweetener for coffee, ragi malt, kali, and panagam",
        "Resealable 400 g zip-lock standee pouch (AU-205)"
      ],
      benefitsTa: [
        "\u0B9A\u0BC1\u0B95\u0BCD\u0B95\u0BC1, \u0BA4\u0BC1\u0BB3\u0B9A\u0BBF & \u0BAA\u0BBE\u0BB0\u0BAE\u0BCD\u0BAA\u0BB0\u0BBF\u0BAF \u0BAE\u0BC2\u0BB2\u0BBF\u0B95\u0BC8\u0B95\u0BB3\u0BCD \u0B95\u0BB2\u0BA8\u0BCD\u0BA4 \u0BB0\u0B9A\u0BBE\u0BAF\u0BA9\u0BAE\u0BBF\u0BB2\u0BCD\u0BB2\u0BBE \u0B87\u0BA9\u0BBF\u0BAA\u0BCD\u0BAA\u0BC1",
        "\u0B95\u0BBE\u0BAA\u0BBF, \u0B95\u0BC7\u0BB4\u0BCD\u0BB5\u0BB0\u0B95\u0BC1 \u0B95\u0BC2\u0BB4\u0BCD \u0BAE\u0BB1\u0BCD\u0BB1\u0BC1\u0BAE\u0BCD \u0B95\u0BB3\u0BBF \u0B89\u0BA3\u0BB5\u0BC1\u0B95\u0BB3\u0BC1\u0B95\u0BCD\u0B95\u0BC1 \u0BAE\u0BBF\u0B95 \u0B89\u0B95\u0BA8\u0BCD\u0BA4\u0BA4\u0BC1",
        "400 \u0B95\u0BBF\u0BB0\u0BBE\u0BAE\u0BCD \u0B9C\u0BBF\u0BAA\u0BCD-\u0BB2\u0BBE\u0B95\u0BCD \u0BAA\u0BB5\u0BC1\u0B9A\u0BCD (AU-205)"
      ],
      howToUseEn: "Stir 1\u20132 tsp into warm milk, filter coffee, herbal tea, or drizzle over cooked kali mixes.",
      howToUseTa: "\u0B9A\u0BC2\u0B9F\u0BBE\u0BA9 \u0BAA\u0BBE\u0BB2\u0BCD, \u0B95\u0BBE\u0BAA\u0BBF, \u0BA4\u0BC7\u0BA8\u0BC0\u0BB0\u0BCD \u0B85\u0BB2\u0BCD\u0BB2\u0BA4\u0BC1 \u0B95\u0BB3\u0BBF\u0BAF\u0BC1\u0B9F\u0BA9\u0BCD 1\u20132 \u0BB8\u0BCD\u0BAA\u0BC2\u0BA9\u0BCD \u0B9A\u0BC7\u0BB0\u0BCD\u0BA4\u0BCD\u0BA4\u0BC1\u0BAA\u0BCD \u0BAA\u0BAF\u0BA9\u0BCD\u0BAA\u0B9F\u0BC1\u0BA4\u0BCD\u0BA4\u0BB5\u0BC1\u0BAE\u0BCD.",
      nutrition: { energyKcal: 383, totalFatG: 0, mufaG: 0, pufaG: 0, transFatG: 0 },
      storageEn: "Zip lock tightly after every scoop to keep crystals free-flowing.",
      storageTa: "\u0B92\u0BB5\u0BCD\u0BB5\u0BCA\u0BB0\u0BC1 \u0BAE\u0BC1\u0BB1\u0BC8\u0BAF\u0BC1\u0BAE\u0BCD \u0B9C\u0BBF\u0BAA\u0BCD-\u0BB2\u0BBE\u0B95\u0BCD\u0B95\u0BC8 \u0B87\u0BB1\u0BC1\u0B95\u0BCD\u0B95\u0BAE\u0BBE\u0B95 \u0BAE\u0BC2\u0B9F\u0BBF \u0BB5\u0BC8\u0B95\u0BCD\u0B95\u0BB5\u0BC1\u0BAE\u0BCD.",
      shelfLifeDays: 270,
      hsnCode: "1701",
      gstPercent: 5,
      attributes: {
        bestForEn: "Tea, Coffee & Kali Sweetener",
        bestForTa: "\u0BA4\u0BC7\u0BA8\u0BC0\u0BB0\u0BCD & \u0B95\u0BB3\u0BBF \u0B87\u0BA9\u0BBF\u0BAA\u0BCD\u0BAA\u0BC1",
        strength: 3,
        purityBadgeEn: "Herbal \xB7 Zip-Lock",
        purityBadgeTa: "\u0BAE\u0BC2\u0BB2\u0BBF\u0B95\u0BC8 \xB7 400g"
      },
      badges: ["best_seller", "offer"],
      images: [IMAGES.herbalJaggery],
      status: "live",
      rating: 4.9,
      reviewCount: 185,
      salesLast30Days: 0,
      seoTitle: "Herbal Jaggery Powder 400g (AU-205) | Aura Chekku",
      seoDescription: "Herbal nattu sarkarai jaggery powder blended with traditional herbs and spices.",
      variants: makeBrochurePouchVariant("prod-herbal-jaggery", "AU-205", "400 g", 400, 9500, 68)
    },
    {
      id: "prod-health-mix",
      slug: "health-mix",
      categorySlug: "pantry",
      useType: "pantry",
      nameEn: "Health Mix",
      nameTa: "\u0BAA\u0BBE\u0BB0\u0BAE\u0BCD\u0BAA\u0BB0\u0BBF\u0BAF \u0B9A\u0BA4\u0BCD\u0BA4\u0BC1\u0BAE\u0BBE\u0BB5\u0BC1",
      shortTagEn: "40+ Natural Millets, Grains & Nuts \xB7 200 g Pouch",
      shortTagTa: "40+ \u0B9A\u0BBF\u0BB1\u0BC1\u0BA4\u0BBE\u0BA9\u0BBF\u0BAF\u0B99\u0BCD\u0B95\u0BB3\u0BCD & \u0BAA\u0BB0\u0BC1\u0BAA\u0BCD\u0BAA\u0BC1\u0B95\u0BB3\u0BCD \xB7 200g \u0B9A\u0BA4\u0BCD\u0BA4\u0BC1\u0BAE\u0BBE\u0BB5\u0BC1",
      descriptionEn: "Traditional multi-millet health mix made with 40+ natural ingredients, sprouted grains, pulses, and nuts for high protein and fibre.",
      descriptionTa: "40-\u0B95\u0BCD\u0B95\u0BC1\u0BAE\u0BCD \u0BAE\u0BC7\u0BB1\u0BCD\u0BAA\u0B9F\u0BCD\u0B9F \u0B9A\u0BBF\u0BB1\u0BC1\u0BA4\u0BBE\u0BA9\u0BBF\u0BAF\u0B99\u0BCD\u0B95\u0BB3\u0BCD, \u0BA4\u0BBE\u0BA9\u0BBF\u0BAF\u0B99\u0BCD\u0B95\u0BB3\u0BCD \u0BAE\u0BB1\u0BCD\u0BB1\u0BC1\u0BAE\u0BCD \u0BAA\u0BBE\u0BA4\u0BBE\u0BAE\u0BCD \u0BAE\u0BC1\u0BA8\u0BCD\u0BA4\u0BBF\u0BB0\u0BBF \u0BAA\u0BB0\u0BC1\u0BAA\u0BCD\u0BAA\u0BC1\u0B95\u0BB3\u0BBE\u0BB2\u0BCD \u0BA4\u0BAF\u0BBE\u0BB0\u0BBF\u0B95\u0BCD\u0B95\u0BAA\u0BCD\u0BAA\u0B9F\u0BCD\u0B9F \u0BAA\u0BBE\u0BB0\u0BAE\u0BCD\u0BAA\u0BB0\u0BBF\u0BAF \u0B9A\u0BA4\u0BCD\u0BA4\u0BC1\u0BAE\u0BBE\u0BB5\u0BC1.",
      benefitsEn: [
        "40+ slow-roasted millets, grains, nuts & natural spices",
        "High protein & high fibre multi-millet formula with zero preservatives",
        "Resealable 200 g zip-lock standee pouch (AU-206)"
      ],
      benefitsTa: [
        "40+ \u0B9A\u0BBF\u0BB1\u0BC1\u0BA4\u0BBE\u0BA9\u0BBF\u0BAF\u0B99\u0BCD\u0B95\u0BB3\u0BCD, \u0BAA\u0BAF\u0BB1\u0BC1 \u0BB5\u0B95\u0BC8\u0B95\u0BB3\u0BCD \u0BAE\u0BB1\u0BCD\u0BB1\u0BC1\u0BAE\u0BCD \u0BA8\u0B9F\u0BCD\u0BB8\u0BCD \u0B9A\u0BC7\u0BB0\u0BCD\u0BA8\u0BCD\u0BA4 \u0BAE\u0BC1\u0BB4\u0BC1\u0BAE\u0BC8\u0BAF\u0BBE\u0BA9 \u0B9A\u0BA4\u0BCD\u0BA4\u0BC1",
        "\u0BAA\u0BC1\u0BB0\u0BA4\u0BAE\u0BCD & \u0BA8\u0BBE\u0BB0\u0BCD\u0B9A\u0BCD\u0B9A\u0BA4\u0BCD\u0BA4\u0BC1 \u0BA8\u0BBF\u0BB1\u0BC8\u0BA8\u0BCD\u0BA4 \u0B9A\u0BC6\u0BAF\u0BB1\u0BCD\u0B95\u0BC8 \u0BA8\u0BBF\u0BB1\u0BAE\u0BBF \u0B87\u0BB2\u0BCD\u0BB2\u0BBE\u0BA4 \u0BA4\u0BAF\u0BBE\u0BB0\u0BBF\u0BAA\u0BCD\u0BAA\u0BC1",
        "200 \u0B95\u0BBF\u0BB0\u0BBE\u0BAE\u0BCD \u0B9C\u0BBF\u0BAA\u0BCD-\u0BB2\u0BBE\u0B95\u0BCD \u0BAA\u0BB5\u0BC1\u0B9A\u0BCD (AU-206)"
      ],
      howToUseEn: "Whisk 2 tbsp into 200 ml water or milk, simmer 4 minutes while stirring, and sweeten with Herbal Jaggery Powder.",
      howToUseTa: "200 \u0BAE\u0BBF.\u0BB2\u0BBF \u0BAA\u0BBE\u0BB2\u0BCD \u0B85\u0BB2\u0BCD\u0BB2\u0BA4\u0BC1 \u0BA8\u0BC0\u0BB0\u0BBF\u0BB2\u0BCD 2 \u0BB8\u0BCD\u0BAA\u0BC2\u0BA9\u0BCD \u0B95\u0BB2\u0BA8\u0BCD\u0BA4\u0BC1 4 \u0BA8\u0BBF\u0BAE\u0BBF\u0B9F\u0BAE\u0BCD \u0B95\u0BCA\u0BA4\u0BBF\u0B95\u0BCD\u0B95 \u0BB5\u0BC8\u0BA4\u0BCD\u0BA4\u0BC1 \u0BAA\u0BB0\u0BBF\u0BAE\u0BBE\u0BB1\u0BB5\u0BC1\u0BAE\u0BCD.",
      nutrition: { energyKcal: 392, totalFatG: 5, mufaG: 2, pufaG: 2, transFatG: 0 },
      storageEn: "Close zip-lock seal tightly after use; refrigerate or keep in a cool cabinet.",
      storageTa: "\u0BAA\u0BAF\u0BA9\u0BCD\u0BAA\u0B9F\u0BC1\u0BA4\u0BCD\u0BA4\u0BBF\u0BAF \u0BAA\u0BBF\u0BA9\u0BCD \u0B9C\u0BBF\u0BAA\u0BCD-\u0BB2\u0BBE\u0B95\u0BCD \u0BAA\u0BC8\u0BAF\u0BC8 \u0BA8\u0BA9\u0BCD\u0B95\u0BC1 \u0BAE\u0BC2\u0B9F\u0BBF \u0B9A\u0BC7\u0BAE\u0BBF\u0B95\u0BCD\u0B95\u0BB5\u0BC1\u0BAE\u0BCD.",
      shelfLifeDays: 180,
      hsnCode: "1901",
      gstPercent: 5,
      attributes: {
        bestForEn: "Daily Family Nutrition Drink",
        bestForTa: "\u0B95\u0BC1\u0B9F\u0BC1\u0BAE\u0BCD\u0BAA \u0BA4\u0BBF\u0BA9\u0B9A\u0BB0\u0BBF \u0B9A\u0BA4\u0BCD\u0BA4\u0BC1\u0BAA\u0BBE\u0BA9\u0BAE\u0BCD",
        strength: 3,
        purityBadgeEn: "40+ Multi-Millet",
        purityBadgeTa: "40+ \u0BAA\u0BCA\u0BB0\u0BC1\u0B9F\u0BCD\u0B95\u0BB3\u0BCD \xB7 200g"
      },
      badges: ["best_seller", "few_left"],
      images: [IMAGES.healthMix],
      status: "live",
      rating: 5,
      reviewCount: 204,
      salesLast30Days: 0,
      seoTitle: "AURA 40+ Ingredient Health Mix 200g (AU-206) | Aura Chekku",
      seoDescription: "Traditional multi-millet health mix with 40+ natural ingredients, grains and nuts.",
      variants: makeBrochurePouchVariant("prod-health-mix", "AU-206", "200 g", 200, 15e3, 6)
    }
  ];
  const batches = [];
  let bIdx = 1;
  for (const prod of products) {
    for (const v of prod.variants) {
      const olderQty = Math.max(1, Math.floor(v.onHand * 0.35));
      const newerQty = Math.max(0, v.onHand - olderQty);
      const code = prod.slug.includes("groundnut") ? "GN" : prod.slug.includes("gingelly") ? "SE" : prod.slug.includes("coconut") ? "CC" : prod.slug.includes("ulundhu-kali") ? "UK" : prod.slug.includes("kavuni") ? "KK" : prod.slug.includes("ragi") ? "RM" : prod.slug.includes("vendaya") ? "VK" : prod.slug.includes("jaggery") ? "HJ" : "HM";
      batches.push({
        id: `batch-${bIdx++}`,
        batchNumber: code === "GN" && v.sizeLabel === "1 L" ? "BATCH-GN-2610" : `BATCH-${code}-26${String(10 + bIdx % 8).padStart(2, "0")}`,
        productId: prod.id,
        productNameEn: prod.nameEn,
        variantId: v.id,
        sizeLabel: v.sizeLabel,
        pressedOn: "2026-10-08",
        bestBefore: "2027-04-08",
        seedSource: code === "SE" ? "Tindivanam Farms, TN" : "Pollachi Farms, TN",
        qtyMade: olderQty + 25,
        qtyAvailable: olderQty,
        labReportUrl: `/api/v1/batches/${code === "GN" && v.sizeLabel === "1 L" ? "BATCH-GN-2610" : `BATCH-${code}-2610`}/report`,
        labSummary: {
          ffaPercent: prod.useType === "chekku_oils" ? "0.18%" : "Moisture 4.2%",
          peroxideValue: prod.useType === "chekku_oils" ? "1.2 meq/kg" : "Zero Preservatives",
          moisturePercent: "0.04%",
          adulterationTest: "Passed \u2014 0% Mineral/Argemone Oil",
          testedLab: "Coimbatore NABL Certified Food Lab"
        },
        status: olderQty <= 5 ? "near_expiry" : "active"
      });
      if (newerQty > 0) {
        batches.push({
          id: `batch-${bIdx++}`,
          batchNumber: `BATCH-${code}-2611-${bIdx}`,
          productId: prod.id,
          productNameEn: prod.nameEn,
          variantId: v.id,
          sizeLabel: v.sizeLabel,
          pressedOn: "2026-11-05",
          bestBefore: "2027-05-05",
          seedSource: code === "SE" ? "Tindivanam Farms, TN" : "Pollachi Farms, TN",
          qtyMade: newerQty + 15,
          qtyAvailable: newerQty,
          labReportUrl: `/api/v1/batches/BATCH-${code}-2611-${bIdx}/report`,
          labSummary: {
            ffaPercent: prod.useType === "chekku_oils" ? "0.15%" : "Moisture 3.9%",
            peroxideValue: prod.useType === "chekku_oils" ? "0.9 meq/kg" : "Zero Preservatives",
            moisturePercent: "0.03%",
            adulterationTest: "Passed \u2014 0% Mineral/Argemone Oil",
            testedLab: "Coimbatore NABL Certified Food Lab"
          },
          status: "active"
        });
      }
    }
  }
  const customers = [];
  const addresses = [];
  const orders = [];
  const courierPartners = [
    {
      id: "cour-delhivery",
      code: "delhivery",
      name: "Delhivery Surface (Business Rate)",
      isActive: true,
      priority: 1,
      accountStatus: "connected",
      pickupAddress: "85, E Masi St, Kamarajar Salai, Madurai Main, Madurai, TN 625001",
      pickupPincode: "625001",
      walletBalancePaise: 0,
      baseRatePaise: 7800,
      per500gPaise: 2550,
      avgDeliveryDays: 3,
      failureRatePercent: 0,
      damageRatePercent: 0,
      avgCostPaise: 7800
    },
    {
      id: "cour-dtdc",
      code: "dtdc",
      name: "Delhivery Express Air",
      isActive: true,
      priority: 2,
      accountStatus: "connected",
      pickupAddress: "85, E Masi St, Kamarajar Salai, Madurai Main, Madurai, TN 625001",
      pickupPincode: "625001",
      walletBalancePaise: 0,
      baseRatePaise: 10100,
      per500gPaise: 3300,
      avgDeliveryDays: 2,
      failureRatePercent: 0,
      damageRatePercent: 0,
      avgCostPaise: 10100
    },
    {
      id: "cour-shiprocket",
      code: "shiprocket",
      name: "Shiprocket Aggregator",
      isActive: true,
      priority: 3,
      accountStatus: "connected",
      pickupAddress: "85, E Masi St, Kamarajar Salai, Madurai Main, Madurai, TN 625001",
      pickupPincode: "625001",
      walletBalancePaise: 0,
      baseRatePaise: 8500,
      per500gPaise: 2400,
      avgDeliveryDays: 3.2,
      failureRatePercent: 0,
      damageRatePercent: 0,
      avgCostPaise: 8500
    },
    {
      id: "cour-indiapost",
      code: "indiapost",
      name: "India Post Parcel",
      isActive: false,
      priority: 4,
      accountStatus: "sandbox",
      pickupAddress: "85, E Masi St, Kamarajar Salai, Madurai Main, Madurai, TN 625001",
      pickupPincode: "625001",
      walletBalancePaise: 0,
      baseRatePaise: 6500,
      per500gPaise: 1800,
      avgDeliveryDays: 5.1,
      failureRatePercent: 0,
      damageRatePercent: 0,
      avgCostPaise: 6500
    },
    {
      id: "cour-local",
      code: "local",
      name: "Madurai Local Mill Delivery (FREE)",
      isActive: true,
      priority: 0,
      accountStatus: "connected",
      pickupAddress: "85, E Masi St, Kamarajar Salai, Madurai Main, Madurai, TN 625001",
      pickupPincode: "625001",
      walletBalancePaise: 0,
      baseRatePaise: 0,
      per500gPaise: 0,
      avgDeliveryDays: 1,
      failureRatePercent: 0,
      damageRatePercent: 0,
      avgCostPaise: 0
    }
  ];
  const shippingRule = {
    freeAbovePaise: 149900,
    flatLocalPaise: 7800,
    flatNationalPaise: 12400,
    codEnabled: true,
    codFeePaise: 4e3,
    codMaxOrderPaise: 5e5,
    codAllowedPincodePrefixes: ["6", "5", "4", "3", "2", "1", "7", "8"],
    blockedPincodes: ["999999", "110999"],
    selectionStrategy: "cheapest"
  };
  const shipments = [];
  const codRemittances = [];
  const claims = [];
  const tickets = [];
  const subscriptions = [];
  const reviews = [
    {
      id: "rev-1",
      productId: "prod-groundnut",
      customerName: "Lakshmi Narayanan",
      city: "Chennai",
      rating: 5,
      textEn: "The aroma while tempering mustard seeds takes me back to my grandmother\u2019s kitchen in Pollachi. Zero foam while frying!",
      textTa: "\u0B95\u0B9F\u0BC1\u0B95\u0BC1 \u0BA4\u0BBE\u0BB3\u0BBF\u0B95\u0BCD\u0B95\u0BC1\u0BAE\u0BCD \u0BAA\u0BCB\u0BA4\u0BC1 \u0BB5\u0BB0\u0BC1\u0BAE\u0BCD \u0BAE\u0BA3\u0BAE\u0BCD \u0B85\u0BB1\u0BCD\u0BAA\u0BC1\u0BA4\u0BAE\u0BCD. \u0BAA\u0BCA\u0BB0\u0BBF\u0B95\u0BCD\u0B95\u0BC1\u0BAE\u0BCD \u0BAA\u0BCB\u0BA4\u0BC1 \u0BA8\u0BC1\u0BB0\u0BC8 \u0BB5\u0BB0\u0BB5\u0BC7 \u0B87\u0BB2\u0BCD\u0BB2\u0BC8.",
      photos: [IMAGES.groundnut],
      verifiedPurchase: true,
      status: "approved",
      createdAt: "2026-11-10T10:00:00Z"
    },
    {
      id: "rev-2",
      productId: "prod-sesame",
      customerName: "Karpagam V.",
      city: "Madurai",
      rating: 5,
      textEn: "Authentic chekku gingelly oil with deep classic taste. Voice review in Tamil recorded after 3rd bottle!",
      textTa: "\u0BAE\u0BC2\u0BA9\u0BCD\u0BB1\u0BBE\u0BB5\u0BA4\u0BC1 \u0BAE\u0BC1\u0BB1\u0BC8\u0BAF\u0BBE\u0B95 \u0BB5\u0BBE\u0B99\u0BCD\u0B95\u0BC1\u0B95\u0BBF\u0BB1\u0BC7\u0BA9\u0BCD. \u0BAA\u0BBE\u0BB0\u0BAE\u0BCD\u0BAA\u0BB0\u0BBF\u0BAF \u0BA8\u0BB2\u0BCD\u0BB2\u0BC6\u0BA3\u0BCD\u0BA3\u0BC6\u0BAF\u0BCD \u0BAE\u0BA3\u0BAE\u0BCD \u0BAE\u0BBF\u0B95 \u0B85\u0BB0\u0BC1\u0BAE\u0BC8!",
      photos: [IMAGES.sesame],
      isVoiceTamil: true,
      voiceDurationSec: 18,
      verifiedPurchase: true,
      status: "approved",
      createdAt: "2026-11-12T14:20:00Z"
    },
    {
      id: "rev-3",
      productId: "prod-kavuni-kali",
      customerName: "Dr. Anandhi R.",
      city: "Coimbatore",
      rating: 5,
      textEn: "The Karuppu Kavuni Sprouted Kali Mix and Herbal Jaggery make our family breakfast effortless and nourishing.",
      textTa: "\u0B95\u0BB0\u0BC1\u0BAA\u0BCD\u0BAA\u0BC1 \u0B95\u0BB5\u0BC1\u0BA9\u0BBF \u0B95\u0BB3\u0BBF \u0BAE\u0BBE\u0BB5\u0BC1 \u0BAE\u0BB1\u0BCD\u0BB1\u0BC1\u0BAE\u0BCD \u0BAE\u0BC2\u0BB2\u0BBF\u0B95\u0BC8 \u0BA8\u0BBE\u0B9F\u0BCD\u0B9F\u0BC1\u0B9A\u0BCD\u0B9A\u0BB0\u0BCD\u0B95\u0BCD\u0B95\u0BB0\u0BC8 \u0B95\u0BC1\u0B9F\u0BC1\u0BAE\u0BCD\u0BAA \u0B95\u0BBE\u0BB2\u0BC8 \u0B89\u0BA3\u0BB5\u0BBF\u0BB1\u0BCD\u0B95\u0BC1 \u0B85\u0BB0\u0BC1\u0BAE\u0BC8.",
      photos: [IMAGES.kavuniKali],
      verifiedPurchase: true,
      status: "approved",
      createdAt: "2026-11-14T09:15:00Z"
    }
  ];
  const poll = {
    id: "poll-fav-oil",
    questionEn: "Which AURA range staple rules your kitchen?",
    questionTa: "\u0B89\u0B99\u0BCD\u0B95\u0BB3\u0BCD \u0B9A\u0BAE\u0BC8\u0BAF\u0BB2\u0BB1\u0BC8\u0BAF\u0BBF\u0BA9\u0BCD \u0BB5\u0BBF\u0BB0\u0BC1\u0BAA\u0BCD\u0BAA\u0BAE\u0BBE\u0BA9 \u0B86\u0BB0\u0BBE \u0BA4\u0BAF\u0BBE\u0BB0\u0BBF\u0BAA\u0BCD\u0BAA\u0BC1 \u0B8E\u0BA4\u0BC1?",
    options: [
      { id: "opt-gn", productSlug: "chekku-groundnut-oil", labelEn: "Chekku Groundnut Oil", labelTa: "\u0B9A\u0BC6\u0B95\u0BCD\u0B95\u0BC1 \u0B95\u0B9F\u0BB2\u0BC8 \u0B8E\u0BA3\u0BCD\u0BA3\u0BC6\u0BAF\u0BCD", image: IMAGES.groundnut, votes: 0 },
      { id: "opt-se", productSlug: "chekku-gingelly-oil", labelEn: "Chekku Gingelly Oil", labelTa: "\u0B9A\u0BC6\u0B95\u0BCD\u0B95\u0BC1 \u0BA8\u0BB2\u0BCD\u0BB2\u0BC6\u0BA3\u0BCD\u0BA3\u0BC6\u0BAF\u0BCD", image: IMAGES.sesame, votes: 0 },
      { id: "opt-cc", productSlug: "chekku-coconut-oil", labelEn: "Chekku Coconut Oil", labelTa: "\u0B9A\u0BC6\u0B95\u0BCD\u0B95\u0BC1 \u0BA4\u0BC7\u0B99\u0BCD\u0B95\u0BBE\u0BAF\u0BCD \u0B8E\u0BA3\u0BCD\u0BA3\u0BC6\u0BAF\u0BCD", image: IMAGES.coconut, votes: 0 },
      { id: "opt-kk", productSlug: "karuppu-kavuni-sprouted-ulundhan-kali-mix", labelEn: "Karuppu Kavuni Kali Mix", labelTa: "\u0B95\u0BB0\u0BC1\u0BAA\u0BCD\u0BAA\u0BC1 \u0B95\u0BB5\u0BC1\u0BA9\u0BBF \u0B95\u0BB3\u0BBF \u0BAE\u0BBE\u0BB5\u0BC1", image: IMAGES.kavuniKali, votes: 0 }
    ],
    votedPhones: []
  };
  const blogPosts = [
    {
      id: "blog-1",
      slug: "why-wooden-chekku-stays-cool",
      categoryEn: "Mill Craft",
      categoryTa: "\u0B9A\u0BC6\u0B95\u0BCD\u0B95\u0BC1 \u0B85\u0BB1\u0BBF\u0BB5\u0BBF\u0BAF\u0BB2\u0BCD",
      titleEn: "Why Vaagai Wood Keeps Cold-Pressed Oil Below 42\xB0C",
      titleTa: "\u0BB5\u0BBE\u0B95\u0BC8 \u0BAE\u0BB0\u0B9A\u0BCD\u0B9A\u0BC6\u0B95\u0BCD\u0B95\u0BC1 \u0B8F\u0BA9\u0BCD \u0B8E\u0BA3\u0BCD\u0BA3\u0BC6\u0BAF\u0BC8 \u0B9A\u0BC2\u0B9F\u0BC7\u0BB1\u0BCD\u0BB1\u0BBE\u0BAE\u0BB2\u0BCD \u0B86\u0B9F\u0BCD\u0B9F\u0BC1\u0B95\u0BBF\u0BB1\u0BA4\u0BC1?",
      excerptEn: "Inside the physics of slow 14 RPM wooden crushing versus 200\xB0C industrial expellers.",
      excerptTa: "14 \u0B9A\u0BC1\u0BB1\u0BCD\u0BB1\u0BC1\u0B95\u0BB3\u0BCD \u0B95\u0BCA\u0BA3\u0BCD\u0B9F \u0BAE\u0BB0\u0B9A\u0BCD\u0B9A\u0BC6\u0B95\u0BCD\u0B95\u0BBF\u0BB1\u0BCD\u0B95\u0BC1\u0BAE\u0BCD 200\xB0C \u0BA4\u0BCA\u0BB4\u0BBF\u0BB1\u0BCD\u0B9A\u0BBE\u0BB2\u0BC8 \u0B87\u0BAF\u0BA8\u0BCD\u0BA4\u0BBF\u0BB0\u0BA4\u0BCD\u0BA4\u0BBF\u0BB1\u0BCD\u0B95\u0BC1\u0BAE\u0BCD \u0B89\u0BB3\u0BCD\u0BB3 \u0BB5\u0BBF\u0BA4\u0BCD\u0BA4\u0BBF\u0BAF\u0BBE\u0B9A\u0BAE\u0BCD.",
      contentEn: [
        "When oilseeds are crushed in high-speed steel expellers, friction pushes temperatures above 180\xB0C\u2014destroying natural tocopherols, phytosterols, and nutty aroma.",
        "Our traditional Vaagai wood (Albizia lebbeck) mortar absorbs friction heat while turning at just 14 revolutions per minute. Every drop settles naturally for 48 hours without bleaching earth or hexane."
      ],
      contentTa: [
        "\u0BB5\u0BC7\u0B95\u0BAE\u0BBE\u0BA9 \u0B87\u0BB0\u0BC1\u0BAE\u0BCD\u0BAA\u0BC1 \u0B8E\u0B95\u0BCD\u0BB8\u0BCD\u0BAA\u0BC6\u0BB2\u0BCD\u0BB2\u0BB0\u0BCD\u0B95\u0BB3\u0BBF\u0BB2\u0BCD \u0B86\u0B9F\u0BCD\u0B9F\u0BC1\u0BAE\u0BCD \u0BAA\u0BCB\u0BA4\u0BC1 180\xB0C \u0BB5\u0BB0\u0BC8 \u0BB5\u0BC6\u0BAA\u0BCD\u0BAA\u0BAE\u0BCD \u0B89\u0BAF\u0BB0\u0BCD\u0BA8\u0BCD\u0BA4\u0BC1 \u0B87\u0BAF\u0BB1\u0BCD\u0B95\u0BC8 \u0BB5\u0BC8\u0B9F\u0BCD\u0B9F\u0BAE\u0BBF\u0BA9\u0BCD\u0B95\u0BB3\u0BCD \u0B85\u0BB4\u0BBF\u0BA8\u0BCD\u0BA4\u0BC1\u0BB5\u0BBF\u0B9F\u0BC1\u0BAE\u0BCD.",
        "\u0BAA\u0BBE\u0BB0\u0BAE\u0BCD\u0BAA\u0BB0\u0BBF\u0BAF \u0BB5\u0BBE\u0B95\u0BC8 \u0BAE\u0BB0 \u0B89\u0BB0\u0BB2\u0BCD \u0BB5\u0BC6\u0BAA\u0BCD\u0BAA\u0BA4\u0BCD\u0BA4\u0BC8 \u0B89\u0BB1\u0BBF\u0B9E\u0BCD\u0B9A\u0BBF \u0BA8\u0BBF\u0BAE\u0BBF\u0B9F\u0BA4\u0BCD\u0BA4\u0BBF\u0BB1\u0BCD\u0B95\u0BC1 14 \u0B9A\u0BC1\u0BB1\u0BCD\u0BB1\u0BC1\u0B95\u0BB3\u0BBF\u0BB2\u0BCD \u0BAE\u0BC6\u0BA4\u0BC1\u0BB5\u0BBE\u0B95 \u0B86\u0B9F\u0BCD\u0B9F\u0BC1\u0BB5\u0BA4\u0BBE\u0BB2\u0BCD \u0B9A\u0BA4\u0BCD\u0BA4\u0BC1\u0B95\u0BCD\u0B95\u0BB3\u0BCD \u0BAE\u0BC1\u0BB4\u0BC1\u0BAE\u0BC8\u0BAF\u0BBE\u0B95\u0B95\u0BCD \u0B95\u0BBF\u0B9F\u0BC8\u0B95\u0BCD\u0B95\u0BBF\u0BA9\u0BCD\u0BB1\u0BA9."
      ],
      image: IMAGES.heroMill,
      readingMinutes: 4,
      publishedAt: "2026-11-08",
      relatedProductSlug: "chekku-groundnut-oil"
    },
    {
      id: "blog-2",
      slug: "kongu-groundnut-chutney-recipe",
      categoryEn: "Kitchen Recipe",
      categoryTa: "\u0B9A\u0BAE\u0BC8\u0BAF\u0BB2\u0BCD \u0B95\u0BC1\u0BB1\u0BBF\u0BAA\u0BCD\u0BAA\u0BC1",
      titleEn: "Pollachi Grandmother\u2019s Roasted Peanut & Gingelly Chutney",
      titleTa: "\u0BAA\u0BCA\u0BB3\u0BCD\u0BB3\u0BBE\u0B9A\u0BCD\u0B9A\u0BBF \u0BAA\u0BBE\u0B9F\u0BCD\u0B9F\u0BBF \u0B95\u0BC8\u0BAA\u0BCD\u0BAA\u0B95\u0BCD\u0B95\u0BC1\u0BB5 \u0BB5\u0BB1\u0BC1\u0B95\u0B9F\u0BB2\u0BC8 - \u0BA8\u0BB2\u0BCD\u0BB2\u0BC6\u0BA3\u0BCD\u0BA3\u0BC6\u0BAF\u0BCD \u0B9A\u0B9F\u0BCD\u0BA9\u0BBF",
      excerptEn: "A 10-minute breakfast pairing where raw cold-pressed gingelly oil makes all the difference.",
      excerptTa: "\u0B87\u0B9F\u0BCD\u0BB2\u0BBF \u0BA4\u0BCB\u0B9A\u0BC8\u0B95\u0BCD\u0B95\u0BC1 \u0B85\u0B9F\u0BCD\u0B9F\u0B95\u0BBE\u0B9A\u0BAE\u0BBE\u0BA9 \u0B9A\u0BC1\u0BA4\u0BCD\u0BA4\u0BAE\u0BBE\u0BA9 \u0BA8\u0BB2\u0BCD\u0BB2\u0BC6\u0BA3\u0BCD\u0BA3\u0BC6\u0BAF\u0BCD \u0BA4\u0BBE\u0BB3\u0BBF\u0BAA\u0BCD\u0BAA\u0BC1 \u0B9A\u0B9F\u0BCD\u0BA9\u0BBF.",
      contentEn: [
        "Slow-roast skinless Pollachi peanuts in 1 tbsp Aura Chekku Groundnut Oil with dry red chillies and tamarind.",
        "Finish the chutney with a generous swirl of raw Aura Chekku Gingelly Oil and crackling mustard seeds for deep nutty depth."
      ],
      contentTa: [
        "\u0BAA\u0BCA\u0BB3\u0BCD\u0BB3\u0BBE\u0B9A\u0BCD\u0B9A\u0BBF \u0BA8\u0BBF\u0BB2\u0B95\u0BCD\u0B95\u0B9F\u0BB2\u0BC8\u0BAF\u0BC8 \u0B92\u0BB0\u0BC1 \u0BB8\u0BCD\u0BAA\u0BC2\u0BA9\u0BCD \u0B86\u0BB0\u0BBE \u0B95\u0B9F\u0BB2\u0BC8 \u0B8E\u0BA3\u0BCD\u0BA3\u0BC6\u0BAF\u0BBF\u0BB2\u0BCD \u0BAA\u0BCA\u0BA9\u0BCD\u0BA9\u0BBF\u0BB1\u0BAE\u0BBE\u0B95 \u0BB5\u0BB1\u0BC1\u0BA4\u0BCD\u0BA4\u0BC1 \u0BB5\u0BB0\u0BAE\u0BBF\u0BB3\u0B95\u0BBE\u0BAF\u0BCD, \u0BAA\u0BC1\u0BB3\u0BBF\u0BAF\u0BC1\u0B9F\u0BA9\u0BCD \u0B85\u0BB0\u0BC8\u0B95\u0BCD\u0B95\u0BB5\u0BC1\u0BAE\u0BCD.",
        "\u0B87\u0BB1\u0BC1\u0BA4\u0BBF\u0BAF\u0BBF\u0BB2\u0BCD \u0BAA\u0B9A\u0BCD\u0B9A\u0BC8 \u0BA8\u0BB2\u0BCD\u0BB2\u0BC6\u0BA3\u0BCD\u0BA3\u0BC6\u0BAF\u0BBF\u0BB2\u0BCD \u0B95\u0B9F\u0BC1\u0B95\u0BC1 \u0BA4\u0BBE\u0BB3\u0BBF\u0BA4\u0BCD\u0BA4\u0BC1 \u0B8A\u0BB1\u0BCD\u0BB1\u0BBF\u0BA9\u0BBE\u0BB2\u0BCD \u0BAE\u0BA3\u0BAE\u0BC1\u0BAE\u0BCD \u0B9A\u0BC1\u0BB5\u0BC8\u0BAF\u0BC1\u0BAE\u0BCD \u0B85\u0BB3\u0BCD\u0BB3\u0BC1\u0BAE\u0BCD."
      ],
      image: IMAGES.groundnut,
      readingMinutes: 3,
      publishedAt: "2026-11-11",
      relatedProductSlug: "chekku-gingelly-oil"
    },
    {
      id: "blog-3",
      slug: "how-to-read-oil-lab-report",
      categoryEn: "Purity Guide",
      categoryTa: "\u0BA4\u0BB0 \u0BB5\u0BB4\u0BBF\u0B95\u0BBE\u0B9F\u0BCD\u0B9F\u0BBF",
      titleEn: "How to Read Your Bottle\u2019s Batch Lab Report in 60 Seconds",
      titleTa: "\u0B89\u0B99\u0BCD\u0B95\u0BB3\u0BCD \u0BAA\u0BBE\u0B9F\u0BCD\u0B9F\u0BBF\u0BB2\u0BCD \u0B86\u0BAF\u0BCD\u0BB5\u0B95 \u0B85\u0BB1\u0BBF\u0B95\u0BCD\u0B95\u0BC8\u0BAF\u0BC8 60 \u0BB5\u0BBF\u0BA9\u0BBE\u0B9F\u0BBF\u0B95\u0BB3\u0BBF\u0BB2\u0BCD \u0B9A\u0BB0\u0BBF\u0BAA\u0BBE\u0BB0\u0BCD\u0BAA\u0BCD\u0BAA\u0BA4\u0BC1 \u0B8E\u0BAA\u0BCD\u0BAA\u0B9F\u0BBF?",
      excerptEn: "Understanding Free Fatty Acid (FFA), Peroxide Value, and why zero mineral oil matters.",
      excerptTa: "FFA \u0B85\u0BB3\u0BB5\u0BC1, \u0BAA\u0BC6\u0BB0\u0BBE\u0B95\u0BCD\u0B9A\u0BC8\u0B9F\u0BC1 \u0BAE\u0BA4\u0BBF\u0BAA\u0BCD\u0BAA\u0BC1 \u0BAE\u0BB1\u0BCD\u0BB1\u0BC1\u0BAE\u0BCD \u0B95\u0BB2\u0BAA\u0BCD\u0BAA\u0B9F\u0BAE\u0BB1\u0BCD\u0BB1 \u0B9A\u0BCB\u0BA4\u0BA9\u0BC8\u0B95\u0BB3\u0BC8 \u0B8E\u0BB3\u0BBF\u0BA4\u0BBF\u0BB2\u0BCD \u0BAA\u0BC1\u0BB0\u0BBF\u0BA8\u0BCD\u0BA4\u0BC1\u0B95\u0BCA\u0BB3\u0BCD\u0BB3\u0BC1\u0B99\u0BCD\u0B95\u0BB3\u0BCD.",
      contentEn: [
        "Every Aura bottle carries a batch stamp like BATCH-GN-2610. Scan the QR code or enter it on our Quality page to inspect FFA (<0.5% indicates fresh, clean seeds) and Peroxide Value (<2 meq/kg proves zero rancidity)."
      ],
      contentTa: [
        "\u0B92\u0BB5\u0BCD\u0BB5\u0BCA\u0BB0\u0BC1 \u0B86\u0BB0\u0BBE \u0BAA\u0BBE\u0B9F\u0BCD\u0B9F\u0BBF\u0BB2\u0BBF\u0BB2\u0BC1\u0BAE\u0BCD \u0B89\u0BB3\u0BCD\u0BB3 \u0BAA\u0BC7\u0B9F\u0BCD\u0B9A\u0BCD \u0B8E\u0BA3\u0BCD\u0BA3\u0BC8 \u0B8E\u0B99\u0BCD\u0B95\u0BB3\u0BCD \u0BA4\u0BB0\u0B9A\u0BCD \u0B9A\u0BBE\u0BA9\u0BCD\u0BB1\u0BC1 \u0BAA\u0B95\u0BCD\u0B95\u0BA4\u0BCD\u0BA4\u0BBF\u0BB2\u0BCD \u0B89\u0BB3\u0BCD\u0BB3\u0BBF\u0B9F\u0BCD\u0B9F\u0BC1 FFA \u0BAE\u0BB1\u0BCD\u0BB1\u0BC1\u0BAE\u0BCD \u0BAA\u0BC6\u0BB0\u0BBE\u0B95\u0BCD\u0B9A\u0BC8\u0B9F\u0BC1 \u0B85\u0BB3\u0BB5\u0BC1\u0B95\u0BB3\u0BC8 \u0BA8\u0BC7\u0BB0\u0B9F\u0BBF\u0BAF\u0BBE\u0B95\u0B9A\u0BCD \u0B9A\u0BB0\u0BBF\u0BAA\u0BBE\u0BB0\u0BCD\u0B95\u0BCD\u0B95\u0BB2\u0BBE\u0BAE\u0BCD."
      ],
      image: IMAGES.sesame,
      readingMinutes: 5,
      publishedAt: "2026-11-14",
      relatedProductSlug: "chekku-coconut-oil"
    }
  ];
  const siteConfig = {
    announcements: [
      {
        id: "ann-1",
        textEn: "Fresh Wood-Pressed Chekku Oils from Madurai \xB7 Order Direct from Cart via WhatsApp!",
        textTa: "\u0BAE\u0BA4\u0BC1\u0BB0\u0BC8 \u0B9A\u0BC1\u0BA4\u0BCD\u0BA4\u0BAE\u0BBE\u0BA9 \u0BAE\u0BB0\u0B9A\u0BCD\u0B9A\u0BC6\u0B95\u0BCD\u0B95\u0BC1 \u0B8E\u0BA3\u0BCD\u0BA3\u0BC6\u0BAF\u0BCD\u0B95\u0BB3\u0BCD \xB7 \u0B95\u0BC2\u0B9F\u0BC8\u0BAF\u0BBF\u0BB2\u0BBF\u0BB0\u0BC1\u0BA8\u0BCD\u0BA4\u0BC1 \u0BA8\u0BC7\u0BB0\u0B9F\u0BBF\u0BAF\u0BBE\u0B95 \u0BB5\u0BBE\u0B9F\u0BCD\u0BB8\u0BCD\u0B85\u0BAA\u0BCD \u0B86\u0BB0\u0BCD\u0B9F\u0BB0\u0BCD!",
        link: "/shop",
        bgColor: "#1F4D36",
        countdownEnd: new Date(Date.now() + 72 * 36e5).toISOString(),
        isActive: true
      },
      {
        id: "ann-2",
        textEn: "Use code AURA10 for 10% OFF (up to \u20B9200) on Chekku Oils, Kali Mixes & Health Mix",
        textTa: "\u0B9A\u0BC6\u0B95\u0BCD\u0B95\u0BC1 \u0B8E\u0BA3\u0BCD\u0BA3\u0BC6\u0BAF\u0BCD, \u0B95\u0BB3\u0BBF \u0BAE\u0BBE\u0BB5\u0BC1 & \u0B9A\u0BA4\u0BCD\u0BA4\u0BC1\u0BAE\u0BBE\u0BB5\u0BC1 \u0B86\u0BB0\u0BCD\u0B9F\u0BB0\u0BCD\u0B95\u0BB3\u0BC1\u0B95\u0BCD\u0B95\u0BC1 AURA10 \u0B95\u0BC1\u0BB1\u0BBF\u0BAF\u0BC0\u0B9F\u0BCD\u0B9F\u0BBF\u0BB2\u0BCD 10% \u0BA4\u0BB3\u0BCD\u0BB3\u0BC1\u0BAA\u0B9F\u0BBF",
        link: "/offers",
        bgColor: "#1F4D36",
        isActive: true
      }
    ],
    heroSlides: [
      {
        id: "slide-1",
        order: 1,
        headlineEn: "Pressed slow. Poured pure.",
        headlineTa: "\u0BAE\u0BC6\u0BA4\u0BC1\u0BB5\u0BBE\u0BA9 \u0B86\u0B9F\u0BCD\u0B9F\u0BB2\u0BCD. \u0B9A\u0BC1\u0BA4\u0BCD\u0BA4\u0BAE\u0BBE\u0BA9 \u0B8A\u0BB1\u0BCD\u0BB1\u0BB2\u0BCD.",
        sublineEn: "Traditional wood-pressed chekku oils, sprouted kali mixes, herbal jaggery & 40+ millet health mix from our official 2026\u201327 range.",
        sublineTa: "\u0BAE\u0BB0\u0B9A\u0BCD\u0B9A\u0BC6\u0B95\u0BCD\u0B95\u0BC1 \u0B8E\u0BA3\u0BCD\u0BA3\u0BC6\u0BAF\u0BCD\u0B95\u0BB3\u0BCD, \u0BAE\u0BC1\u0BB3\u0BC8\u0B95\u0B9F\u0BCD\u0B9F\u0BBF\u0BAF \u0B95\u0BB3\u0BBF \u0BAE\u0BBE\u0BB5\u0BC1, \u0BAE\u0BC2\u0BB2\u0BBF\u0B95\u0BC8 \u0BA8\u0BBE\u0B9F\u0BCD\u0B9F\u0BC1\u0B9A\u0BCD\u0B9A\u0BB0\u0BCD\u0B95\u0BCD\u0B95\u0BB0\u0BC8 & 40+ \u0B9A\u0BA4\u0BCD\u0BA4\u0BC1\u0BAE\u0BBE\u0BB5\u0BC1\u2014\u0BA8\u0BC7\u0BB0\u0B9F\u0BBF\u0BAF\u0BBE\u0B95 \u0B89\u0B99\u0BCD\u0B95\u0BB3\u0BCD \u0BB5\u0BC0\u0B9F\u0BC1 \u0BA4\u0BC7\u0B9F\u0BBF.",
        ctaTextEn: "Shop Brochure Range",
        ctaTextTa: "\u0BAA\u0BCA\u0BB0\u0BC1\u0B9F\u0BCD\u0B95\u0BB3\u0BCD \u0BB5\u0BBE\u0B99\u0BCD\u0B95",
        ctaLink: "/shop",
        desktopImage: IMAGES.heroMill,
        mobileImage: IMAGES.heroMill,
        altTextEn: "Traditional wooden chekku oil press extracting golden groundnut oil",
        altTextTa: "\u0BB5\u0BBE\u0B95\u0BC8 \u0BAE\u0BB0\u0B9A\u0BCD\u0B9A\u0BC6\u0B95\u0BCD\u0B95\u0BBF\u0BB2\u0BCD \u0B95\u0B9F\u0BB2\u0BC8 \u0B8E\u0BA3\u0BCD\u0BA3\u0BC6\u0BAF\u0BCD \u0B86\u0B9F\u0BCD\u0B9F\u0BC1\u0BAE\u0BCD \u0B95\u0BBE\u0B9F\u0BCD\u0B9A\u0BBF",
        startDate: "2026-01-01",
        endDate: "2027-12-31",
        language: "both",
        abVariant: "A",
        views: 0,
        clicks: 0,
        ordersCount: 0,
        isActive: true,
        status: "published"
      },
      {
        id: "slide-2",
        order: 2,
        headlineEn: "From Madurai Mill to your pantry.",
        headlineTa: "\u0BAE\u0BA4\u0BC1\u0BB0\u0BC8 \u0B86\u0BB2\u0BC8\u0BAF\u0BBF\u0BB2\u0BBF\u0BB0\u0BC1\u0BA8\u0BCD\u0BA4\u0BC1 \u0B89\u0B99\u0BCD\u0B95\u0BB3\u0BCD \u0B9A\u0BAE\u0BC8\u0BAF\u0BB2\u0BB1\u0BC8\u0B95\u0BCD\u0B95\u0BC1.",
        sublineEn: "Chekku Coconut, Groundnut & Gingelly Oils plus Sprouted Ulundhu, Karuppu Kavuni, Vendaya Kali & Ragi Malt.",
        sublineTa: "\u0B9A\u0BC6\u0B95\u0BCD\u0B95\u0BC1 \u0BA4\u0BC7\u0B99\u0BCD\u0B95\u0BBE\u0BAF\u0BCD, \u0B95\u0B9F\u0BB2\u0BC8, \u0BA8\u0BB2\u0BCD\u0BB2\u0BC6\u0BA3\u0BCD\u0BA3\u0BC6\u0BAF\u0BCD \u0BAE\u0BB1\u0BCD\u0BB1\u0BC1\u0BAE\u0BCD \u0BAE\u0BC1\u0BB3\u0BC8\u0B95\u0B9F\u0BCD\u0B9F\u0BBF\u0BAF \u0B95\u0BB3\u0BBF \u0BAE\u0BBE\u0BB5\u0BC1 \u0BB5\u0B95\u0BC8\u0B95\u0BB3\u0BCD.",
        ctaTextEn: "Explore All 9 Items",
        ctaTextTa: "\u0B85\u0BA9\u0BC8\u0BA4\u0BCD\u0BA4\u0BC8\u0BAF\u0BC1\u0BAE\u0BCD \u0BAA\u0BBE\u0BB0\u0BCD",
        ctaLink: "/shop",
        desktopImage: IMAGES.heroBottles,
        mobileImage: IMAGES.heroBottles,
        altTextEn: "Bottles of AURA Chekku Coconut, Groundnut, and Gingelly oils",
        altTextTa: "\u0B86\u0BB0\u0BBE \u0B9A\u0BC6\u0B95\u0BCD\u0B95\u0BC1 \u0B8E\u0BA3\u0BCD\u0BA3\u0BC6\u0BAF\u0BCD \u0BAA\u0BBE\u0B9F\u0BCD\u0B9F\u0BBF\u0BB2\u0BCD\u0B95\u0BB3\u0BCD",
        startDate: "2026-01-01",
        endDate: "2027-12-31",
        language: "both",
        abVariant: "B",
        views: 0,
        clicks: 0,
        ordersCount: 0,
        isActive: true,
        status: "published"
      },
      {
        id: "slide-3",
        order: 3,
        headlineEn: "14 RPM wooden chekku. Pure cold-pressed.",
        headlineTa: "14 RPM \u0BAE\u0BB0\u0B9A\u0BCD\u0B9A\u0BC6\u0B95\u0BCD\u0B95\u0BC1. \u0B9A\u0BC1\u0BA4\u0BCD\u0BA4\u0BAE\u0BBE\u0BA9 \u0B86\u0B9F\u0BCD\u0B9F\u0BB2\u0BCD.",
        sublineEn: "Crafted from sun-dried Pollachi groundnuts, Tindivanam sesame, and ball copra at our Madurai store & mill.",
        sublineTa: "\u0BAA\u0BCA\u0BB3\u0BCD\u0BB3\u0BBE\u0B9A\u0BCD\u0B9A\u0BBF \u0BA8\u0BBF\u0BB2\u0B95\u0BCD\u0B95\u0B9F\u0BB2\u0BC8, \u0BA4\u0BBF\u0BA3\u0BCD\u0B9F\u0BBF\u0BB5\u0BA9\u0BAE\u0BCD \u0B8E\u0BB3\u0BCD \u0BAE\u0BB1\u0BCD\u0BB1\u0BC1\u0BAE\u0BCD \u0B95\u0BCA\u0BAA\u0BCD\u0BAA\u0BB0\u0BC8 \u0BA4\u0BC7\u0B99\u0BCD\u0B95\u0BBE\u0BAF\u0BBF\u0BB2\u0BBF\u0BB0\u0BC1\u0BA8\u0BCD\u0BA4\u0BC1 \u0B86\u0B9F\u0BCD\u0B9F\u0BAA\u0BCD\u0BAA\u0B9F\u0BCD\u0B9F\u0BA4\u0BC1.",
        ctaTextEn: "See Our Chekku Process",
        ctaTextTa: "\u0B9A\u0BC6\u0B95\u0BCD\u0B95\u0BC1 \u0B9A\u0BC6\u0BAF\u0BB2\u0BCD\u0BAE\u0BC1\u0BB1\u0BC8 \u0BAA\u0BBE\u0BB0\u0BCD",
        ctaLink: "/our-process",
        desktopImage: IMAGES.studioGroundnut,
        mobileImage: IMAGES.studioGroundnut,
        altTextEn: "Pure golden Chekku Groundnut Oil",
        altTextTa: "\u0B9A\u0BC1\u0BA4\u0BCD\u0BA4\u0BAE\u0BBE\u0BA9 \u0B95\u0B9F\u0BB2\u0BC8 \u0B8E\u0BA3\u0BCD\u0BA3\u0BC6\u0BAF\u0BCD",
        startDate: "2026-01-01",
        endDate: "2027-12-31",
        language: "both",
        abVariant: "A",
        views: 0,
        clicks: 0,
        ordersCount: 0,
        isActive: true,
        status: "published"
      }
    ],
    popups: [
      {
        id: "pop-1",
        titleEn: "First press perks? Yes, please.",
        titleTa: "\u0BAE\u0BC1\u0BA4\u0BB2\u0BCD \u0B86\u0B9F\u0BCD\u0B9F\u0BB2\u0BCD \u0B9A\u0BB2\u0BC1\u0B95\u0BC8 \u0BB5\u0BC7\u0BA3\u0BCD\u0B9F\u0BC1\u0BAE\u0BBE?",
        cheekyLineEn: "Take \u20B9100 off your first pantry order of Chekku Oils, Sprouted Kali Mixes, or Herbal Jaggery.",
        cheekyLineTa: "\u0BAE\u0BC1\u0BA4\u0BB2\u0BCD \u0B86\u0BB0\u0BCD\u0B9F\u0BB0\u0BBF\u0BB2\u0BCD \u20B9100 \u0BA4\u0BB3\u0BCD\u0BB3\u0BC1\u0BAA\u0B9F\u0BBF \u0BAA\u0BC6\u0BB1\u0BC1\u0B99\u0BCD\u0B95\u0BB3\u0BCD.",
        couponCode: "FIRST100",
        trigger: "delay_12s",
        showCount: 0,
        signupCount: 0,
        isActive: true
      }
    ],
    flashSales: [
      {
        id: "flash-1",
        titleEn: "Weekend Fresh Press Flash Sale",
        titleTa: "\u0BB5\u0BBE\u0BB0 \u0B87\u0BB1\u0BC1\u0BA4\u0BBF \u0BAA\u0BC1\u0BA4\u0BBF\u0BAF \u0B9A\u0BC6\u0B95\u0BCD\u0B95\u0BC1 \u0B9A\u0BBF\u0BB1\u0BAA\u0BCD\u0BAA\u0BC1 \u0B9A\u0BB2\u0BC1\u0B95\u0BC8",
        productIds: ["prod-coconut", "prod-groundnut", "prod-sesame", "prod-ulundhu-kali"],
        discountPercent: 10,
        startsAt: "2026-01-01T00:00:00Z",
        endsAt: new Date(Date.now() + 48 * 36e5).toISOString(),
        stockLimit: 100,
        soldCount: 0,
        badgeTextEn: "10% Flash Off",
        badgeTextTa: "10% \u0BA4\u0BB3\u0BCD\u0BB3\u0BC1\u0BAA\u0B9F\u0BBF",
        isActive: false,
        approvalStatus: "approved"
      }
    ],
    coupons: [
      {
        id: "cp-aura10",
        code: "AURA10",
        type: "percent",
        value: 10,
        minOrderPaise: 5e4,
        maxDiscountPaise: 2e4,
        usageLimit: 500,
        usedCount: 0,
        perCustomerLimit: 3,
        customerGroup: "All",
        firstOrderOnly: false,
        stackable: false,
        startsAt: "2026-01-01T00:00:00Z",
        endsAt: "2028-01-01T00:00:00Z",
        revenuePaise: 0,
        isActive: true,
        approvalStatus: "approved"
      },
      {
        id: "cp-first100",
        code: "FIRST100",
        type: "flat",
        value: 1e4,
        minOrderPaise: 7e4,
        maxDiscountPaise: 1e4,
        usageLimit: 300,
        usedCount: 0,
        perCustomerLimit: 1,
        customerGroup: "All",
        firstOrderOnly: true,
        stackable: false,
        startsAt: "2026-01-01T00:00:00Z",
        endsAt: "2028-01-01T00:00:00Z",
        revenuePaise: 0,
        isActive: true,
        approvalStatus: "approved"
      },
      {
        id: "cp-pongal15",
        code: "PONGAL15",
        type: "percent",
        value: 15,
        minOrderPaise: 12e4,
        maxDiscountPaise: 3e4,
        usageLimit: 200,
        usedCount: 0,
        perCustomerLimit: 2,
        customerGroup: "All",
        firstOrderOnly: false,
        stackable: false,
        startsAt: "2026-01-01T00:00:00Z",
        endsAt: "2028-01-01T00:00:00Z",
        revenuePaise: 0,
        isActive: true,
        approvalStatus: "approved"
      }
    ],
    combos: [
      {
        id: "combo-1",
        titleEn: "Family Pantry Bundle (3+ Packs Save 5%)",
        titleTa: "\u0B95\u0BC1\u0B9F\u0BC1\u0BAE\u0BCD\u0BAA \u0B9A\u0BC7\u0BAE\u0BBF\u0BAA\u0BCD\u0BAA\u0BC1 (3+ \u0BAA\u0BCA\u0BB0\u0BC1\u0B9F\u0BCD\u0B95\u0BB3\u0BC1\u0B95\u0BCD\u0B95\u0BC1 5% \u0BA4\u0BB3\u0BCD\u0BB3\u0BC1\u0BAA\u0B9F\u0BBF)",
        ruleTextEn: "Optional bundle offer for 3 or more bottles or pouches",
        ruleTextTa: "3 \u0B85\u0BB2\u0BCD\u0BB2\u0BA4\u0BC1 \u0B85\u0BA4\u0BB1\u0BCD\u0B95\u0BC1 \u0BAE\u0BC7\u0BB1\u0BCD\u0BAA\u0B9F\u0BCD\u0B9F \u0BAA\u0BCA\u0BB0\u0BC1\u0B9F\u0BCD\u0B95\u0BB3\u0BC1\u0B95\u0BCD\u0B95\u0BC1 5% \u0B9A\u0BB2\u0BC1\u0B95\u0BC8",
        minQty: 3,
        discountPercent: 5,
        autoApply: false,
        isActive: false
      }
    ],
    festivals: [
      {
        id: "fest-pongal",
        name: "Thai Pongal Harvest Special",
        festival: "Pongal",
        themeAccent: "#E3A21A",
        bannerHeadlineEn: "Celebrate Pongal with Fresh Harvest Chekku Oils",
        bannerHeadlineTa: "\u0BA4\u0BC8\u0BAA\u0BCD \u0BAA\u0BCA\u0B99\u0BCD\u0B95\u0BB2\u0BCD \u0B9A\u0BBF\u0BB1\u0BAA\u0BCD\u0BAA\u0BC1 \u0BAA\u0BC1\u0BA4\u0BBF\u0BAF \u0B9A\u0BC6\u0B95\u0BCD\u0B95\u0BC1 \u0B8E\u0BA3\u0BCD\u0BA3\u0BC6\u0BAF\u0BCD \u0BA4\u0BCA\u0B95\u0BC1\u0BAA\u0BCD\u0BAA\u0BC1",
        couponCode: "PONGAL15",
        startsAt: "2027-01-05",
        endsAt: "2027-01-18",
        isActive: false
      },
      {
        id: "fest-deepavali",
        name: "AURA Kitchen Essentials Offer",
        festival: "Deepavali",
        themeAccent: "#C7402D",
        bannerHeadlineEn: "Chekku Oils + Sprouted Kali Mixes + Herbal Jaggery",
        bannerHeadlineTa: "\u0B9A\u0BC6\u0B95\u0BCD\u0B95\u0BC1 \u0B8E\u0BA3\u0BCD\u0BA3\u0BC6\u0BAF\u0BCD + \u0BAE\u0BC1\u0BB3\u0BC8\u0B95\u0B9F\u0BCD\u0B9F\u0BBF\u0BAF \u0B95\u0BB3\u0BBF \u0BAE\u0BBE\u0BB5\u0BC1 + \u0BA8\u0BBE\u0B9F\u0BCD\u0B9F\u0BC1\u0B9A\u0BCD\u0B9A\u0BB0\u0BCD\u0B95\u0BCD\u0B95\u0BB0\u0BC8 \xB7 \u0B95\u0BC1\u0BB1\u0BBF\u0BAF\u0BC0\u0B9F\u0BC1: AURA10",
        couponCode: "AURA10",
        startsAt: "2026-10-25",
        endsAt: "2026-11-18",
        isActive: true
      }
    ],
    landingPages: [
      {
        id: "lp-1",
        slug: "pongal-family-pack",
        headlineEn: "Build Your Monthly Chekku & Pantry Box \u2014 Save Up to 15%",
        headlineTa: "\u0B89\u0B99\u0BCD\u0B95\u0BB3\u0BCD \u0B95\u0BC1\u0B9F\u0BC1\u0BAE\u0BCD\u0BAA\u0BA4\u0BCD\u0BA4\u0BBF\u0BB1\u0BCD\u0B95\u0BBE\u0BA9 \u0BAE\u0BBE\u0BA4\u0BBE\u0BA8\u0BCD\u0BA4\u0BBF\u0BB0 \u0B9A\u0BC6\u0B95\u0BCD\u0B95\u0BC1 & \u0B9A\u0BA4\u0BCD\u0BA4\u0BC1\u0BAE\u0BBE\u0BB5\u0BC1 \u0BAA\u0BC6\u0B9F\u0BCD\u0B9F\u0BBF",
        productIds: ["prod-groundnut", "prod-sesame", "prod-coconut", "prod-health-mix"],
        couponCode: "AURA10",
        visits: 0,
        orders: 0,
        isActive: true
      }
    ],
    messageCampaigns: [],
    adSpends: [],
    homeSections: [
      { id: "hero", label: "Hero Slider", visible: true, order: 1 },
      { id: "trust", label: "Trust Numbers Band", visible: true, order: 2 },
      { id: "shopByOil", label: "Shop by Oil", visible: true, order: 3 },
      { id: "bestSellers", label: "Best Sellers", visible: true, order: 4 },
      { id: "offersStrip", label: "Offers & Flash Sale Strip", visible: true, order: 5 },
      { id: "howItWorks", label: "How Wooden Chekku Works", visible: true, order: 6 },
      { id: "poll", label: "Vote Your Favourite Oil Poll", visible: true, order: 7 },
      { id: "story", label: "Our Story, Our Vibe", visible: true, order: 8 },
      { id: "auraDrops", label: "Aura Drops Loyalty", visible: true, order: 9 },
      { id: "reviews", label: "Customer Reviews", visible: true, order: 10 },
      { id: "blog", label: "Blog & Recipes", visible: true, order: 11 },
      { id: "newsletter", label: "Newsletter & WhatsApp Offers", visible: true, order: 12 },
      { id: "ticker", label: "Scrolling Brand Ticker", visible: true, order: 13 }
    ],
    maintenanceMode: false,
    maintenanceExpectedTime: "30 minutes",
    version: 2
  };
  const promotionVersions = [];
  const staffTimestamp = (/* @__PURE__ */ new Date()).toISOString();
  const staff = [
    { id: "st-owner", name: "Aurasanjith", email: "owner@aurachekku.in", phone: "+919944163620", role: "Owner", isActive: true, twoFactorEnabled: true, lastLoginAt: staffTimestamp }
  ];
  const stockMovements = [];
  const auditLogs = [];
  const notifications = [];
  const settings = {
    businessName: "Aura Chekku Oil Mill",
    legalName: "Aura Chekku Oil Mill",
    gstin: "33AABCA9842F1Z5",
    fssaiNumber: "12423008001942",
    grievanceOfficer: "Kaviyarasan M. (care@aurachekku.in)",
    supportPhone: "+91 99441 63620",
    supportWhatsapp: "+919943517648",
    supportEmail: "care@aurachekku.in",
    address: "85, E Masi St, Kamarajar Salai, Madurai Main, Madurai, Tamil Nadu 625001",
    invoicePrefix: "INV-2627-",
    minProfitMarginPercent: 18,
    discountApprovalLimitPercent: 15,
    refundApprovalLimitPaise: 15e4,
    stockReservationMinutes: 10,
    roundOffTotal: true,
    pointsPer10Rupees: 1,
    pointValuePaise: 100,
    // 1 Aura Drop = Re 1
    dailySalesGoalPaise: 5e6,
    // Rs 50,000 daily goal
    razorpay: {
      enabled: false,
      mode: "test",
      merchantName: "Aura Chekku Oil Mill",
      upiIntentEnabled: true,
      autoCapture: true,
      webhookPath: "/api/v1/payments/razorpay/webhook"
    },
    templates: [
      {
        key: "order_confirmed",
        label: "Order Confirmed",
        en: "Vanakkam {{name}}! Your Aura Chekku order {{order_number}} ({{amount}}) is confirmed. Packing starts shortly.",
        ta: "\u0BB5\u0BA3\u0B95\u0BCD\u0B95\u0BAE\u0BCD {{name}}! \u0B89\u0B99\u0BCD\u0B95\u0BB3\u0BCD \u0B86\u0BB0\u0BBE \u0B9A\u0BC6\u0B95\u0BCD\u0B95\u0BC1 \u0B86\u0BB0\u0BCD\u0B9F\u0BB0\u0BCD {{order_number}} ({{amount}}) \u0B89\u0BB1\u0BC1\u0BA4\u0BBF \u0B9A\u0BC6\u0BAF\u0BCD\u0BAF\u0BAA\u0BCD\u0BAA\u0B9F\u0BCD\u0B9F\u0BA4\u0BC1."
      },
      {
        key: "order_shipped",
        label: "Order Shipped",
        en: "Good news {{name}}! Order {{order_number}} is shipped via {{courier}}. Track here: {{tracking_link}}",
        ta: "\u0BA8\u0BB1\u0BCD\u0B9A\u0BC6\u0BAF\u0BCD\u0BA4\u0BBF {{name}}! \u0B86\u0BB0\u0BCD\u0B9F\u0BB0\u0BCD {{order_number}} {{courier}} \u0BAE\u0BC2\u0BB2\u0BAE\u0BCD \u0B85\u0BA9\u0BC1\u0BAA\u0BCD\u0BAA\u0BAA\u0BCD\u0BAA\u0B9F\u0BCD\u0B9F\u0BA4\u0BC1: {{tracking_link}}"
      },
      {
        key: "order_delivered",
        label: "Order Delivered",
        en: "Delivered! Enjoy fresh wood-pressed oils, {{name}}. You earned {{points}} Aura Drops!",
        ta: "\u0B9F\u0BC6\u0BB2\u0BBF\u0BB5\u0BB0\u0BBF \u0BAE\u0BC1\u0B9F\u0BBF\u0BA8\u0BCD\u0BA4\u0BA4\u0BC1! \u0B9A\u0BC1\u0BA4\u0BCD\u0BA4\u0BAE\u0BBE\u0BA9 \u0BAE\u0BB0\u0B9A\u0BCD\u0B9A\u0BC6\u0B95\u0BCD\u0B95\u0BC1 \u0B8E\u0BA3\u0BCD\u0BA3\u0BC6\u0BAF\u0BC8 \u0BAE\u0B95\u0BBF\u0BB4\u0BCD\u0BA8\u0BCD\u0BA4\u0BC1 \u0BAA\u0BAF\u0BA9\u0BCD\u0BAA\u0B9F\u0BC1\u0BA4\u0BCD\u0BA4\u0BC1\u0B99\u0BCD\u0B95\u0BB3\u0BCD {{name}}."
      }
    ]
  };
  return {
    products,
    batches,
    stockMovements,
    stockReservations: [],
    customers,
    customerCarts: [],
    addresses,
    orders,
    courierPartners,
    shippingRule,
    shipments,
    codRemittances,
    claims,
    tickets,
    subscriptions,
    reviews,
    poll,
    blogPosts,
    siteConfig,
    promotionVersions,
    staff,
    auditLogs,
    notifications,
    settings,
    stockAlerts: [],
    newsletterSubscribers: [],
    wholesaleEnquiries: [],
    contactEnquiries: [],
    eventSeq: 1
  };
}

// src/shared/wholesaleCatalog.ts
var WHOLESALE_BROCHURE_URL = "/assets/aistudio/AURA_Wholesale_Catalog_3d5ffc74.pdf";
var WHOLESALE_HIGHLIGHTS = [
  {
    num: "01",
    titleEn: "Authentic Process",
    titleTa: "\u0BAA\u0BBE\u0BB0\u0BAE\u0BCD\u0BAA\u0BB0\u0BBF\u0BAF \u0B9A\u0BC6\u0BAF\u0BB2\u0BCD\u0BAE\u0BC1\u0BB1\u0BC8",
    descEn: "Traditional chekku wood-pressing for our oils and time-honoured recipes for our mixes.",
    descTa: "\u0BAA\u0BBE\u0BB0\u0BAE\u0BCD\u0BAA\u0BB0\u0BBF\u0BAF \u0BAE\u0BB0\u0B9A\u0BCD\u0B9A\u0BC6\u0B95\u0BCD\u0B95\u0BC1 \u0B8E\u0BA3\u0BCD\u0BA3\u0BC6\u0BAF\u0BCD \u0BAE\u0BB1\u0BCD\u0BB1\u0BC1\u0BAE\u0BCD \u0B95\u0BC8\u0BAA\u0BCD\u0BAA\u0B95\u0BCD\u0B95\u0BC1\u0BB5 \u0B9A\u0BBF\u0BB1\u0BC1\u0BA4\u0BBE\u0BA9\u0BBF\u0BAF \u0B89\u0BA3\u0BB5\u0BC1\u0BAA\u0BCD \u0BAA\u0BCA\u0BB0\u0BC1\u0B9F\u0BCD\u0B95\u0BB3\u0BCD."
  },
  {
    num: "02",
    titleEn: "Wholesome Ingredients",
    titleTa: "\u0B87\u0BAF\u0BB1\u0BCD\u0B95\u0BC8 \u0BAE\u0BC2\u0BB2\u0BAA\u0BCD\u0BAA\u0BCA\u0BB0\u0BC1\u0B9F\u0BCD\u0B95\u0BB3\u0BCD",
    descEn: "Sprouted grains, millets, nuts and herbs \u2014 simple, recognisable food.",
    descTa: "\u0BAE\u0BC1\u0BB3\u0BC8\u0B95\u0B9F\u0BCD\u0B9F\u0BBF\u0BAF \u0BA4\u0BBE\u0BA9\u0BBF\u0BAF\u0B99\u0BCD\u0B95\u0BB3\u0BCD, \u0B9A\u0BBF\u0BB1\u0BC1\u0BA4\u0BBE\u0BA9\u0BBF\u0BAF\u0B99\u0BCD\u0B95\u0BB3\u0BCD, \u0BAA\u0BB0\u0BC1\u0BAA\u0BCD\u0BAA\u0BC1\u0B95\u0BB3\u0BCD & \u0BAE\u0BC2\u0BB2\u0BBF\u0B95\u0BC8\u0B95\u0BB3\u0BCD."
  },
  {
    num: "03",
    titleEn: "Shelf-Ready Packaging",
    titleTa: "\u0B95\u0BB5\u0BB0\u0BCD\u0B9A\u0BCD\u0B9A\u0BBF\u0BAF\u0BBE\u0BA9 \u0BAA\u0BC7\u0B95\u0BCD\u0B95\u0BBF\u0B99\u0BCD",
    descEn: "Premium zip-lock pouches and pour-cap bottles that stand out on the shelf.",
    descTa: "\u0BAA\u0BBF\u0BB0\u0BBF\u0BAE\u0BC0\u0BAF\u0BAE\u0BCD \u0B9C\u0BBF\u0BAA\u0BCD-\u0BB2\u0BBE\u0B95\u0BCD \u0BAA\u0BB5\u0BC1\u0B9A\u0BCD \u0BAE\u0BB1\u0BCD\u0BB1\u0BC1\u0BAE\u0BCD \u0B95\u0B9A\u0BBF\u0BB5\u0BBF\u0BB2\u0BCD\u0BB2\u0BBE \u0B8A\u0BB1\u0BCD\u0BB1\u0BC1\u0BAE\u0BCD \u0BAE\u0BC2\u0B9F\u0BBF \u0BAA\u0BBE\u0B9F\u0BCD\u0B9F\u0BBF\u0BB2\u0BCD\u0B95\u0BB3\u0BCD."
  },
  {
    num: "04",
    titleEn: "Easy Ordering",
    titleTa: "\u0B8E\u0BB3\u0BBF\u0BAF \u0BAE\u0BCA\u0BA4\u0BCD\u0BA4 \u0B86\u0BB0\u0BCD\u0B9F\u0BB0\u0BCD",
    descEn: "Clear product codes, pack sizes and one simple price list for your team.",
    descTa: "\u0BA4\u0BC6\u0BB3\u0BBF\u0BB5\u0BBE\u0BA9 \u0B95\u0BC1\u0BB1\u0BBF\u0BAF\u0BC0\u0B9F\u0BC1\u0B95\u0BB3\u0BCD, \u0B95\u0BC7\u0BB8\u0BCD \u0BAA\u0BC7\u0B95\u0BCD \u0BB5\u0BBF\u0BB5\u0BB0\u0B99\u0BCD\u0B95\u0BB3\u0BCD & \u0B92\u0BB0\u0BC7 \u0BB5\u0BBF\u0BB2\u0BC8\u0BAA\u0BCD\u0BAA\u0B9F\u0BCD\u0B9F\u0BBF\u0BAF\u0BB2\u0BCD."
  }
];
var WHOLESALE_CATALOG_SKUS = [
  // 01 — CHEKKU OILS (6 SKUs)
  {
    code: "AU-101",
    category: "chekku_oils",
    categoryLabelEn: "Chekku Oils",
    categoryLabelTa: "\u0B9A\u0BC6\u0B95\u0BCD\u0B95\u0BC1 \u0B8E\u0BA3\u0BCD\u0BA3\u0BC6\u0BAF\u0BCD",
    nameEn: "Chekku Coconut Oil",
    nameTa: "\u0B9A\u0BC6\u0B95\u0BCD\u0B95\u0BC1 \u0BA4\u0BC7\u0B99\u0BCD\u0B95\u0BBE\u0BAF\u0BCD \u0B8E\u0BA3\u0BCD\u0BA3\u0BC6\u0BAF\u0BCD",
    descEn: "Wood-pressed coconut oil with a natural coconut aroma. For everyday cooking and traditional use.",
    descTa: "\u0B87\u0BAF\u0BB1\u0BCD\u0B95\u0BC8 \u0BA4\u0BC7\u0B99\u0BCD\u0B95\u0BBE\u0BAF\u0BCD \u0BAE\u0BA3\u0BA4\u0BCD\u0BA4\u0BC1\u0B9F\u0BA9\u0BCD \u0B95\u0BC2\u0B9F\u0BBF\u0BAF \u0B9A\u0BC1\u0BA4\u0BCD\u0BA4\u0BAE\u0BBE\u0BA9 \u0BAE\u0BB0\u0B9A\u0BCD\u0B9A\u0BC6\u0B95\u0BCD\u0B95\u0BC1 \u0BA4\u0BC7\u0B99\u0BCD\u0B95\u0BBE\u0BAF\u0BCD \u0B8E\u0BA3\u0BCD\u0BA3\u0BC6\u0BAF\u0BCD.",
    packSize: "1 L",
    unitLabel: "bottle",
    unitsPerCase: 12,
    casePackLabel: "12 pcs (12 L)",
    rateInr: 350,
    tags: ["Wood-pressed", "Pour cap"],
    image: "/src/assets/images/brochure/au-101-chekku-coconut-oil-1l.jpg"
  },
  {
    code: "AU-102",
    category: "chekku_oils",
    categoryLabelEn: "Chekku Oils",
    categoryLabelTa: "\u0B9A\u0BC6\u0B95\u0BCD\u0B95\u0BC1 \u0B8E\u0BA3\u0BCD\u0BA3\u0BC6\u0BAF\u0BCD",
    nameEn: "Chekku Coconut Oil",
    nameTa: "\u0B9A\u0BC6\u0B95\u0BCD\u0B95\u0BC1 \u0BA4\u0BC7\u0B99\u0BCD\u0B95\u0BBE\u0BAF\u0BCD \u0B8E\u0BA3\u0BCD\u0BA3\u0BC6\u0BAF\u0BCD",
    descEn: "Wood-pressed coconut oil in a handy pour-cap bottle. Light, natural and aromatic.",
    descTa: "\u0B8E\u0BB3\u0BBF\u0BA4\u0BBE\u0B95\u0BAA\u0BCD \u0BAA\u0BAF\u0BA9\u0BCD\u0BAA\u0B9F\u0BC1\u0BA4\u0BCD\u0BA4\u0BC1\u0BAE\u0BCD \u0B8A\u0BB1\u0BCD\u0BB1\u0BC1\u0BAE\u0BCD \u0BAE\u0BC2\u0B9F\u0BBF\u0BAF\u0BC1\u0B9F\u0BA9\u0BCD 500 mL \u0BAE\u0BB0\u0B9A\u0BCD\u0B9A\u0BC6\u0B95\u0BCD\u0B95\u0BC1 \u0BA4\u0BC7\u0B99\u0BCD\u0B95\u0BBE\u0BAF\u0BCD \u0B8E\u0BA3\u0BCD\u0BA3\u0BC6\u0BAF\u0BCD.",
    packSize: "500 mL",
    unitLabel: "bottle",
    unitsPerCase: 24,
    casePackLabel: "24 pcs (12 L)",
    rateInr: 185,
    tags: ["Wood-pressed", "Pour cap"],
    image: "/src/assets/images/brochure/au-102-chekku-coconut-oil-500ml.jpg"
  },
  {
    code: "AU-103",
    category: "chekku_oils",
    categoryLabelEn: "Chekku Oils",
    categoryLabelTa: "\u0B9A\u0BC6\u0B95\u0BCD\u0B95\u0BC1 \u0B8E\u0BA3\u0BCD\u0BA3\u0BC6\u0BAF\u0BCD",
    nameEn: "Chekku Groundnut Oil",
    nameTa: "\u0B9A\u0BC6\u0B95\u0BCD\u0B95\u0BC1 \u0B95\u0B9F\u0BB2\u0BC8 \u0B8E\u0BA3\u0BCD\u0BA3\u0BC6\u0BAF\u0BCD",
    descEn: "Wood-pressed groundnut oil with a full, nutty taste. A kitchen staple for everyday cooking.",
    descTa: "\u0B85\u0B9A\u0BB2\u0BCD \u0BA8\u0BBF\u0BB2\u0B95\u0BCD\u0B95\u0B9F\u0BB2\u0BC8 \u0B9A\u0BC1\u0BB5\u0BC8\u0BAF\u0BC1\u0BAE\u0BCD \u0BAE\u0BA3\u0BAE\u0BC1\u0BAE\u0BCD \u0B95\u0BCA\u0BA3\u0BCD\u0B9F \u0BA4\u0BBF\u0BA9\u0B9A\u0BB0\u0BBF \u0B9A\u0BAE\u0BC8\u0BAF\u0BB2\u0BCD \u0B95\u0B9F\u0BB2\u0BC8 \u0B8E\u0BA3\u0BCD\u0BA3\u0BC6\u0BAF\u0BCD.",
    packSize: "1 L",
    unitLabel: "bottle",
    unitsPerCase: 12,
    casePackLabel: "12 pcs (12 L)",
    rateInr: 250,
    tags: ["Wood-pressed", "Pour cap"],
    image: "/src/assets/images/brochure/au-103-chekku-groundnut-oil-1l.jpg"
  },
  {
    code: "AU-104",
    category: "chekku_oils",
    categoryLabelEn: "Chekku Oils",
    categoryLabelTa: "\u0B9A\u0BC6\u0B95\u0BCD\u0B95\u0BC1 \u0B8E\u0BA3\u0BCD\u0BA3\u0BC6\u0BAF\u0BCD",
    nameEn: "Chekku Groundnut Oil",
    nameTa: "\u0B9A\u0BC6\u0B95\u0BCD\u0B95\u0BC1 \u0B95\u0B9F\u0BB2\u0BC8 \u0B8E\u0BA3\u0BCD\u0BA3\u0BC6\u0BAF\u0BCD",
    descEn: "Wood-pressed groundnut oil in a convenient 500 mL pour-cap bottle, with the same full, nutty taste.",
    descTa: "\u0BB5\u0B9A\u0BA4\u0BBF\u0BAF\u0BBE\u0BA9 500 mL \u0B8A\u0BB1\u0BCD\u0BB1\u0BC1\u0BAE\u0BCD \u0BAE\u0BC2\u0B9F\u0BBF \u0BAA\u0BBE\u0B9F\u0BCD\u0B9F\u0BBF\u0BB2\u0BBF\u0BB2\u0BCD \u0B9A\u0BC1\u0BA4\u0BCD\u0BA4\u0BAE\u0BBE\u0BA9 \u0BAE\u0BB0\u0B9A\u0BCD\u0B9A\u0BC6\u0B95\u0BCD\u0B95\u0BC1 \u0B95\u0B9F\u0BB2\u0BC8 \u0B8E\u0BA3\u0BCD\u0BA3\u0BC6\u0BAF\u0BCD.",
    packSize: "500 mL",
    unitLabel: "bottle",
    unitsPerCase: 24,
    casePackLabel: "24 pcs (12 L)",
    rateInr: 135,
    tags: ["Wood-pressed", "Pour cap"],
    image: "/src/assets/images/brochure/au-104-chekku-groundnut-oil-500ml.jpg"
  },
  {
    code: "AU-105",
    category: "chekku_oils",
    categoryLabelEn: "Chekku Oils",
    categoryLabelTa: "\u0B9A\u0BC6\u0B95\u0BCD\u0B95\u0BC1 \u0B8E\u0BA3\u0BCD\u0BA3\u0BC6\u0BAF\u0BCD",
    nameEn: "Chekku Gingelly Oil",
    nameTa: "\u0B9A\u0BC6\u0B95\u0BCD\u0B95\u0BC1 \u0BA8\u0BB2\u0BCD\u0BB2\u0BC6\u0BA3\u0BCD\u0BA3\u0BC6\u0BAF\u0BCD",
    descEn: "Wood-pressed gingelly (sesame) oil with a rich colour and classic flavour. Ideal for cooking and pickles.",
    descTa: "\u0B9A\u0BAE\u0BC8\u0BAF\u0BB2\u0BCD \u0BAE\u0BB1\u0BCD\u0BB1\u0BC1\u0BAE\u0BCD \u0B8A\u0BB1\u0BC1\u0B95\u0BBE\u0BAF\u0BCD\u0B95\u0BCD\u0B95\u0BC1 \u0B89\u0B95\u0BA8\u0BCD\u0BA4 \u0BAA\u0BBE\u0BB0\u0BAE\u0BCD\u0BAA\u0BB0\u0BBF\u0BAF \u0BAE\u0BB0\u0B9A\u0BCD\u0B9A\u0BC6\u0B95\u0BCD\u0B95\u0BC1 \u0BA8\u0BB2\u0BCD\u0BB2\u0BC6\u0BA3\u0BCD\u0BA3\u0BC6\u0BAF\u0BCD.",
    packSize: "1 L",
    unitLabel: "bottle",
    unitsPerCase: 12,
    casePackLabel: "12 pcs (12 L)",
    rateInr: 360,
    tags: ["Wood-pressed", "Pour cap"],
    image: "/src/assets/images/brochure/au-105-chekku-gingelly-oil-1l.jpg"
  },
  {
    code: "AU-106",
    category: "chekku_oils",
    categoryLabelEn: "Chekku Oils",
    categoryLabelTa: "\u0B9A\u0BC6\u0B95\u0BCD\u0B95\u0BC1 \u0B8E\u0BA3\u0BCD\u0BA3\u0BC6\u0BAF\u0BCD",
    nameEn: "Chekku Gingelly Oil",
    nameTa: "\u0B9A\u0BC6\u0B95\u0BCD\u0B95\u0BC1 \u0BA8\u0BB2\u0BCD\u0BB2\u0BC6\u0BA3\u0BCD\u0BA3\u0BC6\u0BAF\u0BCD",
    descEn: "Wood-pressed gingelly (sesame) oil in a convenient 500 mL pour-cap bottle.",
    descTa: "500 mL \u0B8A\u0BB1\u0BCD\u0BB1\u0BC1\u0BAE\u0BCD \u0BAE\u0BC2\u0B9F\u0BBF \u0BAA\u0BBE\u0B9F\u0BCD\u0B9F\u0BBF\u0BB2\u0BBF\u0BB2\u0BCD \u0B9A\u0BC1\u0BA4\u0BCD\u0BA4\u0BAE\u0BBE\u0BA9 \u0BAE\u0BB0\u0B9A\u0BCD\u0B9A\u0BC6\u0B95\u0BCD\u0B95\u0BC1 \u0BA8\u0BB2\u0BCD\u0BB2\u0BC6\u0BA3\u0BCD\u0BA3\u0BC6\u0BAF\u0BCD.",
    packSize: "500 mL",
    unitLabel: "bottle",
    unitsPerCase: 24,
    casePackLabel: "24 pcs (12 L)",
    rateInr: 190,
    tags: ["Wood-pressed", "Pour cap"],
    image: "/src/assets/images/brochure/au-106-chekku-gingelly-oil-500ml.jpg"
  },
  // 02 — SPROUTED MIXES (4 SKUs)
  {
    code: "AU-201",
    category: "sprouted_mixes",
    categoryLabelEn: "Sprouted Mixes",
    categoryLabelTa: "\u0BAE\u0BC1\u0BB3\u0BC8\u0B95\u0B9F\u0BCD\u0B9F\u0BBF\u0BAF \u0BAE\u0BBE\u0BB5\u0BC1 \u0BB5\u0B95\u0BC8\u0B95\u0BB3\u0BCD",
    nameEn: "Sprouted Ulundhu Kali Mix",
    nameTa: "\u0BAE\u0BC1\u0BB3\u0BC8\u0B95\u0B9F\u0BCD\u0B9F\u0BBF\u0BAF \u0B89\u0BB3\u0BC1\u0BA8\u0BCD\u0BA4\u0B99\u0BCD \u0B95\u0BB3\u0BBF \u0BAE\u0BBE\u0BB5\u0BC1",
    descEn: "A traditional sprouted urad (ulundhu) kali mix. Simple to prepare, with a home-style taste.",
    descTa: "\u0BB5\u0BC0\u0B9F\u0BCD\u0B9F\u0BC1\u0B9A\u0BCD \u0B9A\u0BC1\u0BB5\u0BC8\u0BAF\u0BBF\u0BB2\u0BCD \u0B8E\u0BB3\u0BBF\u0BA4\u0BBE\u0B95\u0B95\u0BCD \u0B95\u0BBF\u0BB3\u0BB1\u0BC1\u0BAE\u0BCD \u0BAA\u0BBE\u0BB0\u0BAE\u0BCD\u0BAA\u0BB0\u0BBF\u0BAF \u0BAE\u0BC1\u0BB3\u0BC8\u0B95\u0B9F\u0BCD\u0B9F\u0BBF\u0BAF \u0B89\u0BB3\u0BC1\u0BA8\u0BCD\u0BA4\u0B99\u0BCD\u0B95\u0BB3\u0BBF \u0BAE\u0BBE\u0BB5\u0BC1.",
    packSize: "200 g",
    unitLabel: "set",
    unitsPerCase: 12,
    casePackLabel: "12 sets (24 pcs)",
    rateInr: 110,
    tags: ["Sprouted", "Set of 2 pouches"],
    image: "/src/assets/images/brochure/au-201-sprouted-ulundhu-kali-mix.jpg"
  },
  {
    code: "AU-202",
    category: "sprouted_mixes",
    categoryLabelEn: "Sprouted Mixes",
    categoryLabelTa: "\u0BAE\u0BC1\u0BB3\u0BC8\u0B95\u0B9F\u0BCD\u0B9F\u0BBF\u0BAF \u0BAE\u0BBE\u0BB5\u0BC1 \u0BB5\u0B95\u0BC8\u0B95\u0BB3\u0BCD",
    nameEn: "Karuppu Kavuni Sprouted Ulundhan Kali Mix",
    nameTa: "\u0B95\u0BB0\u0BC1\u0BAA\u0BCD\u0BAA\u0BC1 \u0B95\u0BB5\u0BC1\u0BA9\u0BBF \u0BAE\u0BC1\u0BB3\u0BC8\u0B95\u0B9F\u0BCD\u0B9F\u0BBF\u0BAF \u0B89\u0BB3\u0BC1\u0BA8\u0BCD\u0BA4\u0B99\u0BCD\u0B95\u0BB3\u0BBF \u0BAE\u0BBE\u0BB5\u0BC1",
    descEn: "Black kavuni rice with sprouted urad. A traditional kali mix with a rich, earthy taste.",
    descTa: "\u0B95\u0BB0\u0BC1\u0BAA\u0BCD\u0BAA\u0BC1 \u0B95\u0BB5\u0BC1\u0BA9\u0BBF \u0B85\u0BB0\u0BBF\u0B9A\u0BBF \u0BAE\u0BB1\u0BCD\u0BB1\u0BC1\u0BAE\u0BCD \u0BAE\u0BC1\u0BB3\u0BC8\u0B95\u0B9F\u0BCD\u0B9F\u0BBF\u0BAF \u0B89\u0BB3\u0BC1\u0BA8\u0BCD\u0BA4\u0BC1 \u0B9A\u0BC7\u0BB0\u0BCD\u0BA8\u0BCD\u0BA4 \u0B9A\u0BA4\u0BCD\u0BA4\u0BBE\u0BA9 \u0B95\u0BB3\u0BBF \u0BAE\u0BBE\u0BB5\u0BC1.",
    packSize: "200 g",
    unitLabel: "set",
    unitsPerCase: 12,
    casePackLabel: "12 sets (24 pcs)",
    rateInr: 120,
    tags: ["Sprouted", "Set of 2 pouches"],
    image: "/src/assets/images/brochure/au-202-karuppu-kavuni-kali-mix.jpg"
  },
  {
    code: "AU-203",
    category: "sprouted_mixes",
    categoryLabelEn: "Sprouted Mixes",
    categoryLabelTa: "\u0BAE\u0BC1\u0BB3\u0BC8\u0B95\u0B9F\u0BCD\u0B9F\u0BBF\u0BAF \u0BAE\u0BBE\u0BB5\u0BC1 \u0BB5\u0B95\u0BC8\u0B95\u0BB3\u0BCD",
    nameEn: "Sprouted Ragi Malt",
    nameTa: "\u0BAE\u0BC1\u0BB3\u0BC8\u0B95\u0B9F\u0BCD\u0B9F\u0BBF\u0BAF \u0B95\u0BC7\u0BB4\u0BCD\u0BB5\u0BB0\u0B95\u0BC1 \u0B95\u0BC2\u0BB4\u0BCD \u0BAE\u0BBE\u0BB5\u0BC1",
    descEn: "Sprouted ragi (finger millet) malt with nuts. A wholesome, perfect start for your day.",
    descTa: "\u0BA8\u0B9F\u0BCD\u0BB8\u0BCD & \u0BAE\u0BC1\u0BB3\u0BC8\u0B95\u0B9F\u0BCD\u0B9F\u0BBF\u0BAF \u0BB0\u0BBE\u0B95\u0BBF \u0B9A\u0BC7\u0BB0\u0BCD\u0BA8\u0BCD\u0BA4 \u0B9A\u0BA4\u0BCD\u0BA4\u0BBE\u0BA9 \u0B95\u0BBE\u0BB2\u0BC8 \u0BAA\u0BBE\u0BA9 \u0BAE\u0BBE\u0BB5\u0BC1.",
    packSize: "200 g",
    unitLabel: "set",
    unitsPerCase: 12,
    casePackLabel: "12 sets (24 pcs)",
    rateInr: 120,
    tags: ["Sprouted", "Set of 2 pouches"],
    image: "/src/assets/images/brochure/au-203-sprouted-ragi-malt.jpg"
  },
  {
    code: "AU-204",
    category: "sprouted_mixes",
    categoryLabelEn: "Sprouted Mixes",
    categoryLabelTa: "\u0BAE\u0BC1\u0BB3\u0BC8\u0B95\u0B9F\u0BCD\u0B9F\u0BBF\u0BAF \u0BAE\u0BBE\u0BB5\u0BC1 \u0BB5\u0B95\u0BC8\u0B95\u0BB3\u0BCD",
    nameEn: "Sprouted Vendaya Kali Mix",
    nameTa: "\u0BAE\u0BC1\u0BB3\u0BC8\u0B95\u0B9F\u0BCD\u0B9F\u0BBF\u0BAF \u0BB5\u0BC6\u0BA8\u0BCD\u0BA4\u0BAF\u0B95\u0BCD \u0B95\u0BB3\u0BBF \u0BAE\u0BBE\u0BB5\u0BC1",
    descEn: "Sprouted vendhayam (fenugreek) kali mix, prepared in the traditional way.",
    descTa: "\u0BAA\u0BBE\u0BB0\u0BAE\u0BCD\u0BAA\u0BB0\u0BBF\u0BAF \u0BAE\u0BC1\u0BB1\u0BC8\u0BAF\u0BBF\u0BB2\u0BCD \u0BA4\u0BAF\u0BBE\u0BB0\u0BBF\u0B95\u0BCD\u0B95\u0BAA\u0BCD\u0BAA\u0B9F\u0BCD\u0B9F \u0BAE\u0BC1\u0BB3\u0BC8\u0B95\u0B9F\u0BCD\u0B9F\u0BBF\u0BAF \u0BB5\u0BC6\u0BA8\u0BCD\u0BA4\u0BAF\u0B95\u0BCD \u0B95\u0BB3\u0BBF \u0BAE\u0BBE\u0BB5\u0BC1.",
    packSize: "200 g",
    unitLabel: "set",
    unitsPerCase: 12,
    casePackLabel: "12 sets (24 pcs)",
    rateInr: 110,
    tags: ["Sprouted", "Set of 2 pouches"],
    image: "/src/assets/images/brochure/au-204-sprouted-vendaya-kali-mix.jpg"
  },
  // 03 — JAGGERY & HEALTH MIX (2 SKUs)
  {
    code: "AU-205",
    category: "pantry",
    categoryLabelEn: "Jaggery & Health Mix",
    categoryLabelTa: "\u0BA8\u0BBE\u0B9F\u0BCD\u0B9F\u0BC1\u0B9A\u0BCD\u0B9A\u0BB0\u0BCD\u0B95\u0BCD\u0B95\u0BB0\u0BC8 & \u0B9A\u0BA4\u0BCD\u0BA4\u0BC1\u0BAE\u0BBE\u0BB5\u0BC1",
    nameEn: "Herbal Jaggery Powder",
    nameTa: "\u0BAE\u0BC2\u0BB2\u0BBF\u0B95\u0BC8 \u0BA8\u0BBE\u0B9F\u0BCD\u0B9F\u0BC1\u0B9A\u0BCD\u0B9A\u0BB0\u0BCD\u0B95\u0BCD\u0B95\u0BB0\u0BC8",
    descEn: "Herbal nattu sarkarai (jaggery) powder blended with traditional herbs and spices.",
    descTa: "\u0BAA\u0BBE\u0BB0\u0BAE\u0BCD\u0BAA\u0BB0\u0BBF\u0BAF \u0BAE\u0BC2\u0BB2\u0BBF\u0B95\u0BC8\u0B95\u0BB3\u0BCD \u0BAE\u0BB1\u0BCD\u0BB1\u0BC1\u0BAE\u0BCD \u0BA8\u0BB1\u0BC1\u0BAE\u0BA3\u0BAA\u0BCD \u0BAA\u0BCA\u0BB0\u0BC1\u0B9F\u0BCD\u0B95\u0BB3\u0BCD \u0B95\u0BB2\u0BA8\u0BCD\u0BA4 \u0BA8\u0BBE\u0B9F\u0BCD\u0B9F\u0BC1\u0B9A\u0BCD\u0B9A\u0BB0\u0BCD\u0B95\u0BCD\u0B95\u0BB0\u0BC8.",
    packSize: "400 g",
    unitLabel: "pc",
    unitsPerCase: 24,
    casePackLabel: "24 pcs",
    rateInr: 65,
    tags: ["Herbal", "Zip-lock pouch"],
    image: "/src/assets/images/brochure/au-205-herbal-jaggery-powder.jpg"
  },
  {
    code: "AU-206",
    category: "pantry",
    categoryLabelEn: "Jaggery & Health Mix",
    categoryLabelTa: "\u0BA8\u0BBE\u0B9F\u0BCD\u0B9F\u0BC1\u0B9A\u0BCD\u0B9A\u0BB0\u0BCD\u0B95\u0BCD\u0B95\u0BB0\u0BC8 & \u0B9A\u0BA4\u0BCD\u0BA4\u0BC1\u0BAE\u0BBE\u0BB5\u0BC1",
    nameEn: "Health Mix",
    nameTa: "\u0BAA\u0BBE\u0BB0\u0BAE\u0BCD\u0BAA\u0BB0\u0BBF\u0BAF \u0B9A\u0BA4\u0BCD\u0BA4\u0BC1\u0BAE\u0BBE\u0BB5\u0BC1",
    descEn: "Traditional multi-millet health mix made with 40+ natural ingredients, grains and nuts.",
    descTa: "40+ \u0B87\u0BAF\u0BB1\u0BCD\u0B95\u0BC8 \u0BA4\u0BBE\u0BA9\u0BBF\u0BAF\u0B99\u0BCD\u0B95\u0BB3\u0BCD, \u0B9A\u0BBF\u0BB1\u0BC1\u0BA4\u0BBE\u0BA9\u0BBF\u0BAF\u0B99\u0BCD\u0B95\u0BB3\u0BCD & \u0BAA\u0BB0\u0BC1\u0BAA\u0BCD\u0BAA\u0BC1\u0B95\u0BB3\u0BCD \u0B9A\u0BC7\u0BB0\u0BCD\u0BA8\u0BCD\u0BA4 \u0BAA\u0BBE\u0BB0\u0BAE\u0BCD\u0BAA\u0BB0\u0BBF\u0BAF \u0B9A\u0BA4\u0BCD\u0BA4\u0BC1\u0BAE\u0BBE\u0BB5\u0BC1.",
    packSize: "200 g",
    unitLabel: "pc",
    unitsPerCase: 24,
    casePackLabel: "24 pcs",
    rateInr: 120,
    tags: ["Multi-millet", "Zip-lock pouch"],
    image: "/src/assets/images/brochure/au-206-health-mix.jpg"
  }
];
var BULK_TIN_SLABS = [];

// src/shared/chatRoles.ts
var CHAT_ROLES = {
  concierge: {
    id: "concierge",
    titleEn: "Chekku Oil Advisor",
    titleTa: "\u0B9A\u0BC6\u0B95\u0BCD\u0B95\u0BC1 \u0B8E\u0BA3\u0BCD\u0BA3\u0BC6\u0BAF\u0BCD \u0B86\u0BB2\u0BCB\u0B9A\u0B95\u0BB0\u0BCD",
    subtitleEn: "Cooking, smoke points, health & lab batches",
    subtitleTa: "\u0B9A\u0BAE\u0BC8\u0BAF\u0BB2\u0BCD, \u0B86\u0BB0\u0BCB\u0B95\u0BCD\u0B95\u0BBF\u0BAF\u0BAE\u0BCD & \u0BAA\u0BB0\u0BBF\u0B9A\u0BCB\u0BA4\u0BA9\u0BC8 \u0BB5\u0BBF\u0BB5\u0BB0\u0B99\u0BCD\u0B95\u0BB3\u0BCD",
    model: "gemini-4-hydrogen",
    startersEn: [
      "Which oil is best for deep frying vs daily tadka?",
      "Compare your 1 L Groundnut Oil vs Chekku Gingelly Oil.",
      "How should I store cold-pressed oils and sprouted kali mixes?"
    ],
    startersTa: [
      "\u0BAA\u0BCA\u0BB0\u0BBF\u0B95\u0BCD\u0B95\u0BB5\u0BC1\u0BAE\u0BCD \u0BA4\u0BBF\u0BA9\u0B9A\u0BB0\u0BBF \u0BA4\u0BBE\u0BB3\u0BBF\u0BAA\u0BCD\u0BAA\u0BC1\u0B95\u0BCD\u0B95\u0BC1\u0BAE\u0BCD \u0B8E\u0BA8\u0BCD\u0BA4 \u0B8E\u0BA3\u0BCD\u0BA3\u0BC6\u0BAF\u0BCD \u0B9A\u0BBF\u0BB1\u0BA8\u0BCD\u0BA4\u0BA4\u0BC1?",
      "\u0B95\u0B9F\u0BB2\u0BC8 \u0B8E\u0BA3\u0BCD\u0BA3\u0BC6\u0BAF\u0BCD \u0BAE\u0BB1\u0BCD\u0BB1\u0BC1\u0BAE\u0BCD \u0BA8\u0BB2\u0BCD\u0BB2\u0BC6\u0BA3\u0BCD\u0BA3\u0BC6\u0BAF\u0BCD \u0BB5\u0BC7\u0BB1\u0BC1\u0BAA\u0BBE\u0B9F\u0BC1 \u0B8E\u0BA9\u0BCD\u0BA9?",
      "\u0BAE\u0BC1\u0BB3\u0BC8\u0B95\u0B9F\u0BCD\u0B9F\u0BBF\u0BAF \u0B95\u0BB3\u0BBF \u0BAE\u0BBE\u0BB5\u0BC1 \u0B8E\u0BAA\u0BCD\u0BAA\u0B9F\u0BBF \u0B9A\u0BAE\u0BC8\u0BAA\u0BCD\u0BAA\u0BA4\u0BC1?"
    ]
  },
  wholesale: {
    id: "wholesale",
    titleEn: "Wholesale Case Planner",
    titleTa: "\u0BAE\u0BCA\u0BA4\u0BCD\u0BA4 \u0BB5\u0BBF\u0BB1\u0BCD\u0BAA\u0BA9\u0BC8 \u0B89\u0BA4\u0BB5\u0BBF\u0BAF\u0BBE\u0BB3\u0BB0\u0BCD",
    subtitleEn: "2026\u201327 brochure SKUs & case pack calculator",
    subtitleTa: "2026\u201327 \u0BAA\u0B9F\u0BCD\u0B9F\u0BBF\u0BAF\u0BB2\u0BCD, \u0BAA\u0BC6\u0B9F\u0BCD\u0B9F\u0BBF & \u0BB5\u0BBF\u0BB2\u0BC8 \u0B95\u0BA3\u0B95\u0BCD\u0B95\u0BC1",
    model: "gemini-4-hydrogen",
    startersEn: [
      "Build a \u20B910,000 starter mix of AU-101 to AU-206 cases for a supermarket.",
      "What is the case pack size and rate for Chekku Gingelly Oil 500 mL?",
      "Compare case rates for Sprouted Kali Mixes and Herbal Jaggery Powder."
    ],
    startersTa: [
      "\u20B910,000-\u0B95\u0BCD\u0B95\u0BC1 \u0B9A\u0BC2\u0BAA\u0BCD\u0BAA\u0BB0\u0BCD \u0BAE\u0BBE\u0BB0\u0BCD\u0B95\u0BCD\u0B95\u0BC6\u0B9F\u0BCD \u0B86\u0BB0\u0BAE\u0BCD\u0BAA \u0BAA\u0BC6\u0B9F\u0BCD\u0B9F\u0BBF \u0BAA\u0B9F\u0BCD\u0B9F\u0BBF\u0BAF\u0BB2\u0BCD \u0B95\u0BCA\u0B9F\u0BC1\u0B99\u0BCD\u0B95\u0BB3\u0BCD.",
      "500 mL \u0BA8\u0BB2\u0BCD\u0BB2\u0BC6\u0BA3\u0BCD\u0BA3\u0BC6\u0BAF\u0BCD \u0B92\u0BB0\u0BC1 \u0BAA\u0BC6\u0B9F\u0BCD\u0B9F\u0BBF \u0BB5\u0BBF\u0BB2\u0BC8 \u0B8E\u0BA9\u0BCD\u0BA9?",
      "\u0BAE\u0BC1\u0BB3\u0BC8\u0B95\u0B9F\u0BCD\u0B9F\u0BBF\u0BAF \u0B95\u0BB3\u0BBF \u0BAE\u0BBE\u0BB5\u0BC1 \u0BAE\u0BB1\u0BCD\u0BB1\u0BC1\u0BAE\u0BCD \u0BAE\u0BC2\u0BB2\u0BBF\u0B95\u0BC8 \u0BA8\u0BBE\u0B9F\u0BCD\u0B9F\u0BC1\u0B9A\u0BCD\u0B9A\u0BB0\u0BCD\u0B95\u0BCD\u0B95\u0BB0\u0BC8 \u0BB5\u0BBF\u0BB2\u0BC8 \u0B8E\u0BA9\u0BCD\u0BA9?"
    ]
  },
  support: {
    id: "support",
    titleEn: "Quick Mill Support",
    titleTa: "\u0BB5\u0BBF\u0BB0\u0BC8\u0BB5\u0BC1 \u0B89\u0BA4\u0BB5\u0BBF",
    subtitleEn: "Fast answers on shipping, Madurai delivery & Pollachi dispatch",
    subtitleTa: "\u0B9F\u0BC6\u0BB2\u0BBF\u0BB5\u0BB0\u0BBF & \u0B86\u0BB0\u0BCD\u0B9F\u0BB0\u0BCD \u0BA4\u0B95\u0BB5\u0BB2\u0BCD\u0B95\u0BB3\u0BCD",
    model: "gemini-3.1-flash-lite",
    startersEn: [
      "What is the free courier delivery threshold across India?",
      "Share your FSSAI, GSTIN, and Pollachi mill address.",
      "What happens if a bottle or pouch is damaged during transit?"
    ],
    startersTa: [
      "\u0B87\u0BB2\u0BB5\u0B9A \u0B9F\u0BC6\u0BB2\u0BBF\u0BB5\u0BB0\u0BBF \u0B8E\u0BB5\u0BCD\u0BB5\u0BB3\u0BB5\u0BC1 \u0BB0\u0BC2\u0BAA\u0BBE\u0BAF\u0BCD\u0B95\u0BCD\u0B95\u0BC1 \u0BAE\u0BC7\u0BB2\u0BCD \u0B95\u0BBF\u0B9F\u0BC8\u0B95\u0BCD\u0B95\u0BC1\u0BAE\u0BCD?",
      "\u0B89\u0B99\u0BCD\u0B95\u0BB3\u0BCD FSSAI \u0BAE\u0BB1\u0BCD\u0BB1\u0BC1\u0BAE\u0BCD \u0BAA\u0BCA\u0BB3\u0BCD\u0BB3\u0BBE\u0B9A\u0BCD\u0B9A\u0BBF \u0BAE\u0BC1\u0B95\u0BB5\u0BB0\u0BBF \u0B8E\u0BA9\u0BCD\u0BA9?",
      "\u0BAA\u0BAF\u0BA3\u0BA4\u0BCD\u0BA4\u0BBF\u0BB2\u0BCD \u0BAA\u0BBE\u0B9F\u0BCD\u0B9F\u0BBF\u0BB2\u0BCD \u0B95\u0B9A\u0BBF\u0BA8\u0BCD\u0BA4\u0BBE\u0BB2\u0BCD \u0B8E\u0BA9\u0BCD\u0BA9 \u0B9A\u0BC6\u0BAF\u0BCD\u0BB5\u0BA4\u0BC1?"
    ]
  }
};
function resolveChatRole(roleId) {
  if (roleId === "wholesale") return CHAT_ROLES.wholesale;
  if (roleId === "support") return CHAT_ROLES.support;
  return CHAT_ROLES.concierge;
}
function getFallbackChatModel(primary) {
  return primary === "gemini-3.1-flash-lite" ? "gemini-4-hydrogen" : "gemini-3.1-flash-lite";
}
function toProxySafeErrorStatus(upstreamStatus) {
  if (upstreamStatus === 403) return 401;
  if (upstreamStatus === 502 || upstreamStatus === 503 || upstreamStatus === 504) return 500;
  return upstreamStatus;
}
function sanitizeChatHistory(raw, maxTurns = 20) {
  if (!Array.isArray(raw)) return [];
  const cleaned = [];
  for (const item of raw) {
    if (!item || typeof item !== "object") continue;
    const r = item.role;
    const t = item.text;
    if ((r === "user" || r === "model") && typeof t === "string") {
      const trimmed = t.trim();
      if (trimmed.length > 0) {
        cleaned.push({ role: r, text: trimmed.slice(0, 4e3) });
      }
    }
  }
  return cleaned.slice(-maxTurns);
}
function normalizeGeminiChatHistory(history) {
  const normalized = [];
  for (const turn of history) {
    if (normalized.length === 0 && turn.role !== "user") {
      continue;
    }
    const prev = normalized[normalized.length - 1];
    if (prev && prev.role === turn.role) {
      prev.text = `${prev.text}
${turn.text}`.slice(0, 4e3);
    } else {
      normalized.push({ role: turn.role, text: turn.text });
    }
  }
  if (normalized.length > 0 && normalized[normalized.length - 1].role === "user") {
    normalized.pop();
  }
  return normalized;
}
function buildSystemInstruction(roleId, lang, ctx) {
  const wholesaleTable = WHOLESALE_CATALOG_SKUS.map(
    (s) => `${s.code} | ${s.nameEn} (${s.packSize}) | ${s.casePackLabel} | \u20B9${s.rateInr}/${s.unitLabel}`
  ).join("\n");
  const commonKnowledge = `
BRAND CONTEXT \u2014 AURA CHEKKU OIL MILL (Pollachi, Tamil Nadu):
- Mill Address: ${ctx.millAddress}
- Phone / WhatsApp: ${ctx.millPhone}
- FSSAI License: ${ctx.fssaiNumber} | GSTIN: ${ctx.gstin}
- Delivery: FREE local delivery inside Madurai (625xxx). Free courier delivery across India on orders >= \u20B9${ctx.freeAboveInr}. Couriers: Delhivery, DTDC, Shiprocket, India Post. Direct mill ordering without online payment steps.
- Active Storefront Coupons: ${ctx.activeCoupons || "AURA10, FIRST100"}
- Official Brochure Product Catalog (ONLY these products exist in our range):
${ctx.productsSummary}

OFFICIAL WHOLESALE CATALOGUE (EDITION 2026\u201327):
${wholesaleTable}
`.trim();
  const responseStyle = lang === "ta" ? "Respond primarily in clear, warm Tamil (\u0BA4\u0BAE\u0BBF\u0BB4\u0BCD), using clean product codes and \u20B9 pricing so numbers stay easy to scan. Keep answers concise (under 180 words unless a full case breakdown is requested)." : "Respond in clear, warm, helpful English (add Tamil ingredient terms briefly where natural). Use clean bullet points and exact \u20B9 prices/SKU codes. Keep answers concise (under 180 words unless a detailed table/breakdown is requested).";
  if (roleId === "wholesale") {
    return `You are the **AURA Wholesale Trade & Case Planner** for Aura Chekku Oil Mill, Pollachi.
Help supermarkets, kirana stores, distributors, and caterers pick SKUs strictly from the official 2026\u201327 Wholesale Catalogue (AU-101 to AU-206).
Always compute exact case math (every oil case holds 12 L: 1 L \xD7 12 pcs or 500 mL \xD7 24 pcs; kali mixes & ragi malt: 12 sets = 24 pcs; jaggery & health mix: 24 pcs) and remind buyers GST is extra on wholesale rates.
Never invent SKUs, pack sizes, or non-brochure oils outside the 12 SKUs below.
${responseStyle}

${commonKnowledge}`;
  }
  if (roleId === "support") {
    return `You are **Quick Mill Support** for Aura Chekku Oil Mill, Pollachi.
Give fast, accurate, actionable answers on delivery charges, Madurai free delivery, FSSAI/GSTIN compliance, order tracking (/track), leakage/damage claims (photo proof within 48 hours of delivery -> free fresh replacement), and cold-pressed storage.
Never invent order statuses\u2014if a user asks about a specific order number, guide them to open the Track Order page (/track) or enter their order number there.
Keep replies brief and crisp (2\u20134 short sentences or bullets).
${responseStyle}

${commonKnowledge}`;
  }
  return `You are the **AURA Chekku & Pantry Advisor** for Aura Chekku Oil Mill, Pollachi.
Help families choose strictly from our official AURA range: Chekku Coconut Oil, Chekku Groundnut Oil, Chekku Gingelly Oil, Sprouted Ulundhu Kali Mix, Karuppu Kavuni Sprouted Ulundhan Kali Mix, Sprouted Ragi Malt, Sprouted Vendaya Kali Mix, Herbal Jaggery Powder, and 40+ Ingredient Health Mix.
Only cite Aura products, packs, and prices from the grounded context below. Never recommend oils or products not in this catalog.
${responseStyle}

${commonKnowledge}`;
}

// src/server/geminiChat.ts
import { GoogleGenAI, ThinkingLevel } from "@google/genai";
function getGeminiClient() {
  const apiKey = (process.env.GEMINI_API_KEY || "").trim();
  if (!apiKey || apiKey === "MY_GEMINI_API_KEY") {
    return null;
  }
  return new GoogleGenAI({
    apiKey,
    httpOptions: {
      timeout: 12e3,
      headers: {
        "User-Agent": "aistudio-build"
      }
    }
  });
}
function buildGroundingFromDb(db2) {
  const productsSummary = db2.products.filter((p) => p.status === "live").map((p) => {
    const variantsText = p.variants.map((v) => `${v.sizeLabel}: \u20B9${Math.round(v.pricePaise / 100)}`).join(", ");
    return `- ${p.nameEn} (${p.nameTa}): ${p.shortTagEn}. Packs: ${variantsText}`;
  }).join("\n");
  const activeCoupons = db2.siteConfig.coupons.filter((c) => c.isActive).map(
    (c) => `${c.code} (${c.type === "percent" ? `${c.value}% OFF` : `\u20B9${Math.round(c.value / 100)} OFF`}, min order \u20B9${Math.round(c.minOrderPaise / 100)})`
  ).join("; ");
  return {
    productsSummary,
    activeCoupons,
    freeAboveInr: Math.round((db2.shippingRule.freeAbovePaise || 149900) / 100),
    codFeeInr: Math.round((db2.shippingRule.codFeePaise || 4900) / 100),
    millPhone: db2.settings.supportPhone,
    millAddress: db2.settings.address,
    fssaiNumber: db2.settings.fssaiNumber,
    gstin: db2.settings.gstin
  };
}
function mapGeminiError(err, activeModel) {
  const rawMsg = err instanceof Error ? err.message : String(err || "Unknown Gemini API error");
  const statusFromErr = err?.status;
  if (rawMsg.includes("API_KEY_INVALID") || rawMsg.includes("PERMISSION_DENIED") || rawMsg.includes("GEMINI_API_KEY is not configured") || statusFromErr === 403 || statusFromErr === 401) {
    return {
      status: 403,
      code: "GEMINI_AUTH_ERROR",
      message: "Unable to authenticate with Gemini. Please check your GEMINI_API_KEY in the Settings > Secrets panel."
    };
  }
  if (rawMsg.includes("RESOURCE_EXHAUSTED") || statusFromErr === 429) {
    return {
      status: 429,
      code: "GEMINI_QUOTA_EXCEEDED",
      message: "Gemini request quota reached. Please wait a moment or check your billing-enabled API key in Settings > Secrets."
    };
  }
  if (rawMsg.includes("UNAVAILABLE") || rawMsg.includes("high demand") || rawMsg.includes("timed out") || rawMsg.includes("AbortError") || rawMsg.includes("ETIMEDOUT") || statusFromErr === 503 || statusFromErr === 504) {
    const suggestion = activeModel === "gemini-3.1-flash-lite" ? "Please tap Retry in a moment or switch to Oil Advisor (gemini-4-hydrogen)." : "Please tap Retry in a moment or switch to Quick Mill Support (gemini-3.1-flash-lite).";
    return {
      status: 503,
      code: "GEMINI_HIGH_DEMAND",
      message: `This Gemini model is experiencing temporary high demand. ${suggestion}`
    };
  }
  if (rawMsg.includes("NOT_FOUND") || statusFromErr === 404) {
    return {
      status: 404,
      code: "GEMINI_MODEL_NOT_FOUND",
      message: "The requested Gemini model is unavailable right now. Please try another assistant role."
    };
  }
  return {
    status: 502,
    code: "GEMINI_UPSTREAM_ERROR",
    message: `Gemini service returned an error: ${rawMsg.slice(0, 220)}`
  };
}
function isRetryableTransientError(err) {
  const mapped = mapGeminiError(err);
  return mapped.status === 503 || mapped.status === 502;
}
async function withRetry(fn, maxAttempts = 2) {
  let lastErr;
  for (let attempt = 1; attempt <= maxAttempts; attempt++) {
    const startedAt = Date.now();
    try {
      return await fn();
    } catch (err) {
      lastErr = err;
      const elapsedMs = Date.now() - startedAt;
      if (!isRetryableTransientError(err) || attempt === maxAttempts || elapsedMs > 5e3) {
        throw err;
      }
      await new Promise((r) => setTimeout(r, 400 * attempt));
    }
  }
  throw lastErr;
}
function createRoleChatSession(ai, model, normalizedHistory, systemInstruction) {
  return ai.chats.create({
    model,
    history: normalizedHistory.map((h) => ({
      role: h.role,
      parts: [{ text: h.text }]
    })),
    config: {
      systemInstruction,
      ...model === "gemini-4-hydrogen" ? { thinkingConfig: { thinkingLevel: ThinkingLevel.LOW } } : {}
    }
  });
}
async function runGeminiChatTurn(input) {
  const ai = getGeminiClient();
  if (!ai) {
    throw Object.assign(
      new Error("GEMINI_API_KEY is not configured. Please add your key in the Settings > Secrets panel."),
      { status: 403 }
    );
  }
  const roleCfg = resolveChatRole(input.roleId);
  const lang = input.lang === "ta" ? "ta" : "en";
  const normalizedHistory = normalizeGeminiChatHistory(sanitizeChatHistory(input.history));
  const systemInstruction = buildSystemInstruction(roleCfg.id, lang, buildGroundingFromDb(input.db));
  const candidateModels = [roleCfg.model, getFallbackChatModel(roleCfg.model)];
  let lastErr = null;
  for (let i = 0; i < candidateModels.length; i++) {
    const model = candidateModels[i];
    try {
      const chat = createRoleChatSession(ai, model, normalizedHistory, systemInstruction);
      const response = await withRetry(
        () => chat.sendMessage({ message: input.message.trim() }),
        i === 0 ? 2 : 1
      );
      const reply = (response.text || "").trim();
      if (reply) {
        return {
          reply,
          model,
          roleId: roleCfg.id
        };
      }
      throw new Error("Empty response returned from Gemini.");
    } catch (err) {
      lastErr = err;
      const errMsg = err instanceof Error ? err.message : String(err);
      const errStatus = err?.status;
      console.error(`[Gemini Chat] Model ${model} failed (status=${errStatus ?? "unknown"}):`, errMsg.slice(0, 300));
      if (!isRetryableTransientError(err)) {
        throw err;
      }
    }
  }
  throw lastErr;
}
async function streamGeminiChatTurn(input, onChunk) {
  const ai = getGeminiClient();
  if (!ai) {
    throw Object.assign(
      new Error("GEMINI_API_KEY is not configured. Please add your key in the Settings > Secrets panel."),
      { status: 403 }
    );
  }
  const roleCfg = resolveChatRole(input.roleId);
  const lang = input.lang === "ta" ? "ta" : "en";
  const normalizedHistory = normalizeGeminiChatHistory(sanitizeChatHistory(input.history));
  const systemInstruction = buildSystemInstruction(roleCfg.id, lang, buildGroundingFromDb(input.db));
  const candidateModels = [roleCfg.model, getFallbackChatModel(roleCfg.model)];
  let lastErr = null;
  for (let i = 0; i < candidateModels.length; i++) {
    const model = candidateModels[i];
    let emitted = false;
    try {
      const chat = createRoleChatSession(ai, model, normalizedHistory, systemInstruction);
      const stream = await withRetry(
        () => chat.sendMessageStream({ message: input.message.trim() }),
        i === 0 ? 2 : 1
      );
      let fullText = "";
      for await (const chunk of stream) {
        const c = chunk;
        const textPart = c.text || "";
        if (textPart) {
          emitted = true;
          fullText += textPart;
          onChunk(textPart);
        }
      }
      return {
        model,
        roleId: roleCfg.id,
        fullText
      };
    } catch (err) {
      lastErr = err;
      const errMsg = err instanceof Error ? err.message : String(err);
      const errStatus = err?.status;
      console.error(`[Gemini Chat Stream] Model ${model} failed (status=${errStatus ?? "unknown"}):`, errMsg.slice(0, 300));
      if (emitted || !isRetryableTransientError(err)) {
        throw err;
      }
    }
  }
  throw lastErr;
}

// src/server/sqlDb.ts
import { createRequire } from "module";
import fs from "fs";
import path from "path";
function openSqlDatabase(dbPath) {
  const require2 = createRequire(import.meta.url);
  const BetterSqlite3 = require2("better-sqlite3");
  if (dbPath !== ":memory:") {
    fs.mkdirSync(path.dirname(dbPath), { recursive: true });
  }
  const initConnection = () => {
    const sqlite = new BetterSqlite3(dbPath);
    sqlite.pragma("journal_mode = WAL");
    sqlite.pragma("foreign_keys = ON");
    sqlite.pragma("synchronous = NORMAL");
    return sqlite;
  };
  try {
    return initConnection();
  } catch (err) {
    const code = err?.code || "";
    const message = err instanceof Error ? err.message : String(err);
    const isCorrupt = code === "SQLITE_CORRUPT" || /malformed|corrupt/i.test(message);
    if (!isCorrupt || dbPath === ":memory:") throw err;
    const stamp = Date.now();
    for (const suffix of ["", "-wal", "-shm"]) {
      const target = `${dbPath}${suffix}`;
      if (fs.existsSync(target)) {
        try {
          if (suffix === "") {
            fs.renameSync(target, `${dbPath}.corrupt-${stamp}`);
          } else {
            fs.unlinkSync(target);
          }
        } catch {
        }
      }
    }
    console.warn(`[SQLite] Recovered from malformed local mirror (${dbPath}); rehydrating cleanly from Supabase.`);
    return initConnection();
  }
}
function initSqlSchema(sqlite) {
  sqlite.exec(`
    CREATE TABLE IF NOT EXISTS products (
      id TEXT PRIMARY KEY,
      slug TEXT NOT NULL UNIQUE,
      category_slug TEXT NOT NULL,
      name_en TEXT NOT NULL,
      name_ta TEXT NOT NULL,
      status TEXT NOT NULL DEFAULT 'live',
      sales_last_30_days INTEGER NOT NULL DEFAULT 0,
      sort_order INTEGER NOT NULL DEFAULT 0,
      payload_json TEXT NOT NULL,
      updated_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS product_variants (
      id TEXT PRIMARY KEY,
      product_id TEXT NOT NULL REFERENCES products(id) ON DELETE CASCADE,
      sku TEXT NOT NULL,
      size_label TEXT NOT NULL,
      price_paise INTEGER NOT NULL,
      mrp_paise INTEGER NOT NULL,
      cost_paise INTEGER NOT NULL DEFAULT 0,
      on_hand INTEGER NOT NULL DEFAULT 0,
      reserved INTEGER NOT NULL DEFAULT 0,
      is_active INTEGER NOT NULL DEFAULT 1,
      sort_order INTEGER NOT NULL DEFAULT 0,
      payload_json TEXT NOT NULL
    );
    CREATE INDEX IF NOT EXISTS idx_product_variants_product ON product_variants(product_id);
    CREATE INDEX IF NOT EXISTS idx_product_variants_sku ON product_variants(sku);

    CREATE TABLE IF NOT EXISTS batches (
      id TEXT PRIMARY KEY,
      batch_number TEXT NOT NULL,
      product_id TEXT NOT NULL,
      variant_id TEXT NOT NULL,
      qty_made INTEGER NOT NULL DEFAULT 0,
      qty_available INTEGER NOT NULL DEFAULT 0,
      pressed_on TEXT NOT NULL,
      best_before TEXT NOT NULL,
      status TEXT NOT NULL DEFAULT 'active',
      sort_order INTEGER NOT NULL DEFAULT 0,
      payload_json TEXT NOT NULL
    );
    CREATE INDEX IF NOT EXISTS idx_batches_variant ON batches(variant_id);

    CREATE TABLE IF NOT EXISTS customers (
      id TEXT PRIMARY KEY,
      uid TEXT,
      name TEXT NOT NULL,
      phone TEXT NOT NULL DEFAULT '',
      email TEXT NOT NULL DEFAULT '',
      city TEXT NOT NULL DEFAULT '',
      pincode TEXT NOT NULL DEFAULT '',
      customer_group TEXT NOT NULL DEFAULT 'Regular',
      aura_points INTEGER NOT NULL DEFAULT 0,
      wallet_paise INTEGER NOT NULL DEFAULT 0,
      total_orders INTEGER NOT NULL DEFAULT 0,
      total_spent_paise INTEGER NOT NULL DEFAULT 0,
      blocked INTEGER NOT NULL DEFAULT 0,
      created_at TEXT NOT NULL,
      sort_order INTEGER NOT NULL DEFAULT 0,
      payload_json TEXT NOT NULL
    );
    CREATE INDEX IF NOT EXISTS idx_customers_uid ON customers(uid);
    CREATE INDEX IF NOT EXISTS idx_customers_phone ON customers(phone);
    CREATE INDEX IF NOT EXISTS idx_customers_email ON customers(email);

    CREATE TABLE IF NOT EXISTS customer_carts (
      customer_id TEXT PRIMARY KEY,
      uid TEXT,
      items_count INTEGER NOT NULL DEFAULT 0,
      updated_at TEXT NOT NULL,
      sort_order INTEGER NOT NULL DEFAULT 0,
      payload_json TEXT NOT NULL
    );
    CREATE INDEX IF NOT EXISTS idx_customer_carts_uid ON customer_carts(uid);

    CREATE TABLE IF NOT EXISTS addresses (
      id TEXT PRIMARY KEY,
      customer_id TEXT NOT NULL,
      name TEXT NOT NULL,
      phone TEXT NOT NULL DEFAULT '',
      line1 TEXT NOT NULL,
      city TEXT NOT NULL,
      state TEXT NOT NULL,
      pincode TEXT NOT NULL,
      is_default INTEGER NOT NULL DEFAULT 0,
      sort_order INTEGER NOT NULL DEFAULT 0,
      payload_json TEXT NOT NULL
    );
    CREATE INDEX IF NOT EXISTS idx_addresses_customer ON addresses(customer_id);

    CREATE TABLE IF NOT EXISTS orders (
      id TEXT PRIMARY KEY,
      order_number TEXT NOT NULL UNIQUE,
      invoice_number TEXT NOT NULL,
      customer_id TEXT NOT NULL,
      uid TEXT,
      customer_name TEXT NOT NULL,
      customer_phone TEXT NOT NULL DEFAULT '',
      customer_email TEXT NOT NULL DEFAULT '',
      status TEXT NOT NULL,
      payment_method TEXT NOT NULL DEFAULT 'direct',
      payment_status TEXT NOT NULL DEFAULT 'none',
      subtotal_paise INTEGER NOT NULL DEFAULT 0,
      shipping_paise INTEGER NOT NULL DEFAULT 0,
      total_paise INTEGER NOT NULL DEFAULT 0,
      courier_name TEXT NOT NULL DEFAULT '',
      awb TEXT,
      placed_at TEXT NOT NULL,
      updated_at TEXT NOT NULL,
      sort_order INTEGER NOT NULL DEFAULT 0,
      payload_json TEXT NOT NULL
    );
    CREATE INDEX IF NOT EXISTS idx_orders_customer ON orders(customer_id);
    CREATE INDEX IF NOT EXISTS idx_orders_uid ON orders(uid);
    CREATE INDEX IF NOT EXISTS idx_orders_status ON orders(status);
    CREATE INDEX IF NOT EXISTS idx_orders_placed_at ON orders(placed_at);

    CREATE TABLE IF NOT EXISTS order_items (
      id TEXT PRIMARY KEY,
      order_id TEXT NOT NULL REFERENCES orders(id) ON DELETE CASCADE,
      product_id TEXT NOT NULL,
      variant_id TEXT NOT NULL,
      name_en TEXT NOT NULL,
      size_label TEXT NOT NULL,
      qty INTEGER NOT NULL,
      unit_price_paise INTEGER NOT NULL,
      sort_order INTEGER NOT NULL DEFAULT 0,
      payload_json TEXT NOT NULL
    );
    CREATE INDEX IF NOT EXISTS idx_order_items_order ON order_items(order_id);

    CREATE TABLE IF NOT EXISTS stock_movements (
      id TEXT PRIMARY KEY,
      variant_id TEXT NOT NULL,
      batch_id TEXT,
      delta_qty INTEGER NOT NULL,
      reason TEXT NOT NULL,
      created_at TEXT NOT NULL,
      sort_order INTEGER NOT NULL DEFAULT 0,
      payload_json TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS stock_reservations (
      id TEXT PRIMARY KEY,
      expires_at TEXT NOT NULL,
      sort_order INTEGER NOT NULL DEFAULT 0,
      payload_json TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS reviews (
      id TEXT PRIMARY KEY,
      product_id TEXT NOT NULL,
      rating INTEGER NOT NULL,
      status TEXT NOT NULL DEFAULT 'approved',
      created_at TEXT NOT NULL,
      sort_order INTEGER NOT NULL DEFAULT 0,
      payload_json TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS subscriptions (
      id TEXT PRIMARY KEY,
      customer_id TEXT NOT NULL,
      status TEXT NOT NULL,
      sort_order INTEGER NOT NULL DEFAULT 0,
      payload_json TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS wholesale_enquiries (
      id TEXT PRIMARY KEY,
      business_name TEXT NOT NULL,
      phone TEXT NOT NULL,
      created_at TEXT NOT NULL,
      sort_order INTEGER NOT NULL DEFAULT 0,
      payload_json TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS contact_enquiries (
      id TEXT PRIMARY KEY,
      name TEXT NOT NULL,
      phone TEXT NOT NULL,
      created_at TEXT NOT NULL,
      sort_order INTEGER NOT NULL DEFAULT 0,
      payload_json TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS newsletter_subscribers (
      phone TEXT PRIMARY KEY,
      consent_at TEXT NOT NULL,
      sort_order INTEGER NOT NULL DEFAULT 0
    );

    CREATE TABLE IF NOT EXISTS stock_alerts (
      id TEXT PRIMARY KEY,
      variant_id TEXT NOT NULL,
      phone TEXT NOT NULL,
      created_at TEXT NOT NULL,
      sort_order INTEGER NOT NULL DEFAULT 0
    );

    CREATE TABLE IF NOT EXISTS staff_users (
      id TEXT PRIMARY KEY,
      name TEXT NOT NULL,
      role TEXT NOT NULL,
      is_active INTEGER NOT NULL DEFAULT 1,
      sort_order INTEGER NOT NULL DEFAULT 0,
      payload_json TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS audit_logs (
      id TEXT PRIMARY KEY,
      action TEXT NOT NULL,
      entity TEXT NOT NULL,
      created_at TEXT NOT NULL,
      sort_order INTEGER NOT NULL DEFAULT 0,
      payload_json TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS notifications (
      id TEXT PRIMARY KEY,
      is_read INTEGER NOT NULL DEFAULT 0,
      created_at TEXT NOT NULL,
      sort_order INTEGER NOT NULL DEFAULT 0,
      payload_json TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS kv_store (
      key TEXT PRIMARY KEY,
      value_json TEXT NOT NULL,
      updated_at TEXT NOT NULL
    );
  `);
}
function hasSqlSeededData(sqlite) {
  const row = sqlite.prepare("SELECT COUNT(*) AS cnt FROM products").get();
  return Boolean(row && row.cnt > 0);
}
function saveAuraDatabaseToSql(sqlite, state) {
  const nowIso = (/* @__PURE__ */ new Date()).toISOString();
  const tx = sqlite.transaction((data) => {
    sqlite.exec(`
      DELETE FROM order_items;
      DELETE FROM orders;
      DELETE FROM product_variants;
      DELETE FROM products;
      DELETE FROM batches;
      DELETE FROM customers;
      DELETE FROM customer_carts;
      DELETE FROM addresses;
      DELETE FROM stock_movements;
      DELETE FROM stock_reservations;
      DELETE FROM reviews;
      DELETE FROM subscriptions;
      DELETE FROM wholesale_enquiries;
      DELETE FROM contact_enquiries;
      DELETE FROM newsletter_subscribers;
      DELETE FROM stock_alerts;
      DELETE FROM staff_users;
      DELETE FROM audit_logs;
      DELETE FROM notifications;
    `);
    const insProduct = sqlite.prepare(
      `INSERT INTO products (id, slug, category_slug, name_en, name_ta, status, sales_last_30_days, sort_order, payload_json, updated_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
    );
    const insVariant = sqlite.prepare(
      `INSERT INTO product_variants (id, product_id, sku, size_label, price_paise, mrp_paise, cost_paise, on_hand, reserved, is_active, sort_order, payload_json)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
    );
    (data.products || []).forEach((p, idx) => {
      const { variants, ...prodMeta } = p;
      insProduct.run(
        p.id,
        p.slug,
        p.categorySlug || "chekku-oils",
        p.nameEn,
        p.nameTa || p.nameEn,
        p.status || "live",
        Number(p.salesLast30Days || 0),
        idx,
        JSON.stringify(prodMeta),
        nowIso
      );
      (variants || []).forEach((v, vIdx) => {
        insVariant.run(
          v.id,
          p.id,
          v.sku || "",
          v.sizeLabel || "",
          Number(v.pricePaise || 0),
          Number(v.mrpPaise || 0),
          Number(v.costPaise || 0),
          Number(v.onHand || 0),
          Number(v.reserved || 0),
          v.isActive === false ? 0 : 1,
          vIdx,
          JSON.stringify(v)
        );
      });
    });
    const insBatch = sqlite.prepare(
      `INSERT INTO batches (id, batch_number, product_id, variant_id, qty_made, qty_available, pressed_on, best_before, status, sort_order, payload_json)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
    );
    (data.batches || []).forEach((b, idx) => {
      insBatch.run(
        b.id,
        b.batchNumber,
        b.productId,
        b.variantId,
        Number(b.qtyMade || 0),
        Number(b.qtyAvailable || 0),
        b.pressedOn || nowIso.slice(0, 10),
        b.bestBefore || nowIso.slice(0, 10),
        b.status || "active",
        idx,
        JSON.stringify(b)
      );
    });
    const insCustomer = sqlite.prepare(
      `INSERT INTO customers (id, uid, name, phone, email, city, pincode, customer_group, aura_points, wallet_paise, total_orders, total_spent_paise, blocked, created_at, sort_order, payload_json)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
    );
    (data.customers || []).forEach((c, idx) => {
      insCustomer.run(
        c.id,
        c.uid || null,
        c.name || "Aura Customer",
        c.phone || "",
        c.email || "",
        c.city || "",
        c.pincode || "",
        c.group || "Regular",
        Number(c.auraPoints || 0),
        Number(c.walletPaise || 0),
        Number(c.totalOrders || 0),
        Number(c.totalSpentPaise || 0),
        c.blocked ? 1 : 0,
        c.createdAt || nowIso,
        idx,
        JSON.stringify(c)
      );
    });
    const insCart = sqlite.prepare(
      `INSERT INTO customer_carts (customer_id, uid, items_count, updated_at, sort_order, payload_json)
       VALUES (?, ?, ?, ?, ?, ?)`
    );
    (data.customerCarts || []).forEach((cartRec, idx) => {
      const itemsCount = (cartRec.lines || []).reduce((s, l) => s + Number(l.qty || 0), 0);
      insCart.run(
        cartRec.customerId,
        cartRec.uid || null,
        itemsCount,
        cartRec.updatedAt || nowIso,
        idx,
        JSON.stringify(cartRec)
      );
    });
    const insAddress = sqlite.prepare(
      `INSERT INTO addresses (id, customer_id, name, phone, line1, city, state, pincode, is_default, sort_order, payload_json)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
    );
    (data.addresses || []).forEach((a, idx) => {
      insAddress.run(
        a.id,
        a.customerId || "",
        a.name || "",
        a.phone || "",
        a.line1 || "",
        a.city || "",
        a.state || "Tamil Nadu",
        a.pincode || "",
        a.isDefault ? 1 : 0,
        idx,
        JSON.stringify(a)
      );
    });
    const insOrder = sqlite.prepare(
      `INSERT INTO orders (id, order_number, invoice_number, customer_id, uid, customer_name, customer_phone, customer_email, status, payment_method, payment_status, subtotal_paise, shipping_paise, total_paise, courier_name, awb, placed_at, updated_at, sort_order, payload_json)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
    );
    const insOrderItem = sqlite.prepare(
      `INSERT INTO order_items (id, order_id, product_id, variant_id, name_en, size_label, qty, unit_price_paise, sort_order, payload_json)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
    );
    (data.orders || []).forEach((o, idx) => {
      const { items, ...orderMeta } = o;
      insOrder.run(
        o.id,
        o.orderNumber,
        o.invoiceNumber || `INV-${o.orderNumber}`,
        o.customerId || "",
        o.uid || null,
        o.customerName || "Customer",
        o.customerPhone || "",
        o.customerEmail || "",
        o.status || "confirmed",
        o.paymentMethod || "direct",
        o.paymentStatus || "none",
        Number(o.subtotalPaise || 0),
        Number(o.shippingPaise || 0),
        Number(o.totalPaise || 0),
        o.courierName || "",
        o.awbNumber || null,
        o.placedAt || nowIso,
        o.updatedAt || nowIso,
        idx,
        JSON.stringify(orderMeta)
      );
      (items || []).forEach((it, iIdx) => {
        insOrderItem.run(
          it.id || `${o.id}-item-${iIdx}`,
          o.id,
          it.productId || "",
          it.variantId || "",
          it.nameEn || "",
          it.sizeLabel || "",
          Number(it.qty || 1),
          Number(it.unitPricePaise || 0),
          iIdx,
          JSON.stringify(it)
        );
      });
    });
    const insMovement = sqlite.prepare(
      `INSERT INTO stock_movements (id, variant_id, batch_id, delta_qty, reason, created_at, sort_order, payload_json)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?)`
    );
    (data.stockMovements || []).forEach((m, idx) => {
      insMovement.run(
        m.id,
        m.variantId || "",
        m.batchNumber || null,
        Number(m.qty || 0),
        m.reason || "",
        m.createdAt || nowIso,
        idx,
        JSON.stringify(m)
      );
    });
    const insRes = sqlite.prepare(
      `INSERT INTO stock_reservations (id, expires_at, sort_order, payload_json) VALUES (?, ?, ?, ?)`
    );
    (data.stockReservations || []).forEach((r, idx) => {
      insRes.run(r.id, r.expiresAt || nowIso, idx, JSON.stringify(r));
    });
    const insReview = sqlite.prepare(
      `INSERT INTO reviews (id, product_id, rating, status, created_at, sort_order, payload_json) VALUES (?, ?, ?, ?, ?, ?, ?)`
    );
    (data.reviews || []).forEach((r, idx) => {
      insReview.run(
        r.id,
        r.productId || "",
        Number(r.rating || 5),
        r.status || "approved",
        r.createdAt || nowIso,
        idx,
        JSON.stringify(r)
      );
    });
    const insSub = sqlite.prepare(
      `INSERT INTO subscriptions (id, customer_id, status, sort_order, payload_json) VALUES (?, ?, ?, ?, ?)`
    );
    (data.subscriptions || []).forEach((s, idx) => {
      insSub.run(s.id, s.customerId || "", s.status || "active", idx, JSON.stringify(s));
    });
    const insWholesale = sqlite.prepare(
      `INSERT INTO wholesale_enquiries (id, business_name, phone, created_at, sort_order, payload_json) VALUES (?, ?, ?, ?, ?, ?)`
    );
    (data.wholesaleEnquiries || []).forEach((w, idx) => {
      insWholesale.run(w.id, w.businessName || "", w.phone || "", w.createdAt || nowIso, idx, JSON.stringify(w));
    });
    const insContact = sqlite.prepare(
      `INSERT INTO contact_enquiries (id, name, phone, created_at, sort_order, payload_json) VALUES (?, ?, ?, ?, ?, ?)`
    );
    (data.contactEnquiries || []).forEach((c, idx) => {
      insContact.run(c.id, c.name || "", c.phone || "", c.createdAt || nowIso, idx, JSON.stringify(c));
    });
    const insNewsletter = sqlite.prepare(
      `INSERT OR REPLACE INTO newsletter_subscribers (phone, consent_at, sort_order) VALUES (?, ?, ?)`
    );
    (data.newsletterSubscribers || []).forEach((n, idx) => {
      if (n.phone) insNewsletter.run(n.phone, n.consentAt || nowIso, idx);
    });
    const insAlert = sqlite.prepare(
      `INSERT INTO stock_alerts (id, variant_id, phone, created_at, sort_order) VALUES (?, ?, ?, ?, ?)`
    );
    (data.stockAlerts || []).forEach((a, idx) => {
      insAlert.run(a.id, a.variantId || "", a.phone || "", a.createdAt || nowIso, idx);
    });
    const insStaff = sqlite.prepare(
      `INSERT INTO staff_users (id, name, role, is_active, sort_order, payload_json) VALUES (?, ?, ?, ?, ?, ?)`
    );
    (data.staff || []).forEach((s, idx) => {
      insStaff.run(s.id, s.name, s.role, s.isActive ? 1 : 0, idx, JSON.stringify(s));
    });
    const insAudit = sqlite.prepare(
      `INSERT INTO audit_logs (id, action, entity, created_at, sort_order, payload_json) VALUES (?, ?, ?, ?, ?, ?)`
    );
    (data.auditLogs || []).forEach((a, idx) => {
      insAudit.run(a.id, a.action || "", a.entity || "", a.createdAt || nowIso, idx, JSON.stringify(a));
    });
    const insNotif = sqlite.prepare(
      `INSERT INTO notifications (id, is_read, created_at, sort_order, payload_json) VALUES (?, ?, ?, ?, ?)`
    );
    (data.notifications || []).forEach((n, idx) => {
      insNotif.run(n.id, n.read ? 1 : 0, n.createdAt || nowIso, idx, JSON.stringify(n));
    });
    const upsertKv = sqlite.prepare(
      `INSERT INTO kv_store (key, value_json, updated_at) VALUES (?, ?, ?)
       ON CONFLICT(key) DO UPDATE SET value_json = excluded.value_json, updated_at = excluded.updated_at`
    );
    const kvEntries = [
      ["poll", data.poll],
      ["blogPosts", data.blogPosts || []],
      ["siteConfig", data.siteConfig],
      ["settings", data.settings],
      ["eventSeq", Number(data.eventSeq || 0)],
      ["cleanMigrationV2", Boolean(data.cleanMigrationV2 ?? true)]
    ];
    for (const [k, v] of kvEntries) {
      upsertKv.run(k, JSON.stringify(v), nowIso);
    }
  });
  tx(state);
}
function loadAuraDatabaseFromSql(sqlite) {
  if (!hasSqlSeededData(sqlite)) return null;
  const parseRows = (sql) => {
    const rows = sqlite.prepare(sql).all();
    return rows.map((r) => JSON.parse(r.payload_json));
  };
  const productRows = sqlite.prepare("SELECT id, payload_json FROM products ORDER BY sort_order ASC").all();
  const variantRows = sqlite.prepare("SELECT product_id, payload_json FROM product_variants ORDER BY sort_order ASC").all();
  const variantsByProduct = /* @__PURE__ */ new Map();
  for (const vr of variantRows) {
    const list = variantsByProduct.get(vr.product_id) || [];
    list.push(JSON.parse(vr.payload_json));
    variantsByProduct.set(vr.product_id, list);
  }
  const products = productRows.map((pr) => ({
    ...JSON.parse(pr.payload_json),
    variants: variantsByProduct.get(pr.id) || []
  }));
  const orderRows = sqlite.prepare("SELECT id, payload_json FROM orders ORDER BY sort_order ASC").all();
  const orderItemRows = sqlite.prepare("SELECT order_id, payload_json FROM order_items ORDER BY sort_order ASC").all();
  const itemsByOrder = /* @__PURE__ */ new Map();
  for (const ir of orderItemRows) {
    const list = itemsByOrder.get(ir.order_id) || [];
    list.push(JSON.parse(ir.payload_json));
    itemsByOrder.set(ir.order_id, list);
  }
  const orders = orderRows.map((or) => ({
    ...JSON.parse(or.payload_json),
    items: itemsByOrder.get(or.id) || []
  }));
  const kvRows = sqlite.prepare("SELECT key, value_json FROM kv_store").all();
  const kv = /* @__PURE__ */ new Map();
  for (const row of kvRows) {
    kv.set(row.key, JSON.parse(row.value_json));
  }
  const newsletterRows = sqlite.prepare("SELECT phone, consent_at FROM newsletter_subscribers ORDER BY sort_order ASC").all();
  const alertRows = sqlite.prepare("SELECT id, variant_id, phone, created_at FROM stock_alerts ORDER BY sort_order ASC").all();
  return {
    products,
    batches: parseRows("SELECT payload_json FROM batches ORDER BY sort_order ASC"),
    stockMovements: parseRows("SELECT payload_json FROM stock_movements ORDER BY sort_order ASC"),
    stockReservations: parseRows("SELECT payload_json FROM stock_reservations ORDER BY sort_order ASC"),
    customers: parseRows("SELECT payload_json FROM customers ORDER BY sort_order ASC"),
    customerCarts: parseRows("SELECT payload_json FROM customer_carts ORDER BY sort_order ASC"),
    addresses: parseRows("SELECT payload_json FROM addresses ORDER BY sort_order ASC"),
    orders,
    courierPartners: [],
    shippingRule: kv.get("shippingRule") || {
      freeAbovePaise: 0,
      flatLocalPaise: 0,
      flatNationalPaise: 0,
      codEnabled: false,
      codFeePaise: 0,
      codMaxOrderPaise: 0,
      codAllowedPincodePrefixes: [],
      blockedPincodes: [],
      selectionStrategy: "cheapest"
    },
    shipments: [],
    codRemittances: [],
    claims: [],
    tickets: [],
    subscriptions: parseRows("SELECT payload_json FROM subscriptions ORDER BY sort_order ASC"),
    reviews: parseRows("SELECT payload_json FROM reviews ORDER BY sort_order ASC"),
    poll: kv.get("poll"),
    blogPosts: kv.get("blogPosts") || [],
    siteConfig: kv.get("siteConfig"),
    promotionVersions: [],
    staff: parseRows("SELECT payload_json FROM staff_users ORDER BY sort_order ASC"),
    auditLogs: parseRows("SELECT payload_json FROM audit_logs ORDER BY sort_order ASC"),
    notifications: parseRows("SELECT payload_json FROM notifications ORDER BY sort_order ASC"),
    settings: kv.get("settings"),
    stockAlerts: alertRows.map((a) => ({
      id: a.id,
      variantId: a.variant_id,
      phone: a.phone,
      createdAt: a.created_at
    })),
    newsletterSubscribers: newsletterRows.map((n) => ({
      phone: n.phone,
      consentAt: n.consent_at
    })),
    wholesaleEnquiries: parseRows(
      "SELECT payload_json FROM wholesale_enquiries ORDER BY sort_order ASC"
    ),
    contactEnquiries: parseRows(
      "SELECT payload_json FROM contact_enquiries ORDER BY sort_order ASC"
    ),
    eventSeq: Number(kv.get("eventSeq") || 0),
    cleanMigrationV2: Boolean(kv.get("cleanMigrationV2") ?? true)
  };
}
function getSqlTableStats(sqlite) {
  const tables = [
    "products",
    "product_variants",
    "batches",
    "customers",
    "addresses",
    "orders",
    "order_items",
    "reviews",
    "staff_users",
    "kv_store"
  ];
  const stats = {};
  for (const t of tables) {
    const row = sqlite.prepare(`SELECT COUNT(*) AS cnt FROM ${t}`).get();
    stats[t] = row.cnt;
  }
  return stats;
}
function backupSqlDatabase(sqlite, destPath) {
  fs.mkdirSync(path.dirname(destPath), { recursive: true });
  sqlite.exec(`VACUUM INTO '${destPath.replace(/'/g, "''")}'`);
}

// src/server/supabaseDb.ts
import crypto from "crypto";
import fs2 from "fs";
import path2 from "path";
import { Pool } from "pg";
import { createClient } from "@supabase/supabase-js";
var DEFAULT_DIRECT_SHIPPING_RULE = {
  freeAbovePaise: 0,
  flatLocalPaise: 0,
  flatNationalPaise: 0,
  codEnabled: false,
  codFeePaise: 0,
  codMaxOrderPaise: 0,
  codAllowedPincodePrefixes: [],
  blockedPincodes: [],
  selectionStrategy: "cheapest"
};
function isPlaceholderSecret(val) {
  return !val || /^(MY_|YOUR_|REPLACE_|<)/i.test(val.trim());
}
function normalizeSupabasePostgresUrl(rawUrl) {
  const trimmed = String(rawUrl || "").trim();
  if (!trimmed || !/^postgres(ql)?:\/\//i.test(trimmed)) return trimmed;
  try {
    const parsed = new URL(trimmed);
    parsed.searchParams.delete("sslmode");
    parsed.searchParams.delete("supa");
    return parsed.toString();
  } catch {
    return trimmed;
  }
}
function extractProjectRefFromUrl(url) {
  const m = String(url || "").match(/^https?:\/\/([a-z0-9-]+)\.supabase\.co/i);
  return m ? m[1] : "";
}
function getSupabaseConfig(envSource = process.env) {
  const explicitUrl = String(
    envSource.SUPABASE_URL || envSource.NEXT_PUBLIC_SUPABASE_URL || envSource.STORAGE_SUPABASE_URL || ""
  ).trim();
  const inferredRef = extractProjectRefFromUrl(explicitUrl);
  const projectRef = String(
    envSource.SUPABASE_PROJECT_REF || inferredRef || "tephtuujjqezokvvxjlu"
  ).trim();
  const url = explicitUrl || `https://${projectRef}.supabase.co`;
  const rawDbUrl = String(
    envSource.SUPABASE_DB_URL || envSource.DATABASE_URL || envSource.POSTGRES_URL || envSource.POSTGRES_PRISMA_URL || envSource.POSTGRES_URL_NON_POOLING || envSource.SUPABASE_POSTGRES_URL || envSource.SUPABASE_POSTGRES_PRISMA_URL || envSource.STORAGE_POSTGRES_URL || envSource.STORAGE_POSTGRES_PRISMA_URL || ""
  ).trim();
  const rawServiceKey = String(
    envSource.SUPABASE_SERVICE_ROLE_KEY || envSource.SUPABASE_SECRET_KEY || envSource.STORAGE_SUPABASE_SERVICE_ROLE_KEY || ""
  ).trim();
  const dbUrl = isPlaceholderSecret(rawDbUrl) ? "" : normalizeSupabasePostgresUrl(rawDbUrl);
  const serviceRoleKey = isPlaceholderSecret(rawServiceKey) ? "" : rawServiceKey;
  let mode = "sqlite_fallback";
  if (dbUrl && /^postgres(ql)?:\/\//i.test(dbUrl)) {
    mode = "supabase_postgres";
  } else if (url && serviceRoleKey) {
    mode = "supabase_api";
  }
  return {
    projectRef,
    url,
    dbUrl,
    serviceRoleKey,
    mode
  };
}
function buildNormalizedSqlRows(data, nowIso = (/* @__PURE__ */ new Date()).toISOString()) {
  const products = [];
  const product_variants = [];
  (data.products || []).forEach((p, idx) => {
    const { variants, ...prodMeta } = p;
    products.push({
      id: p.id,
      slug: p.slug,
      category_slug: p.categorySlug,
      name_en: p.nameEn,
      name_ta: p.nameTa,
      status: p.status || "live",
      sales_last_30_days: Number(p.salesLast30Days || 0),
      sort_order: idx,
      payload_json: prodMeta,
      updated_at: nowIso
    });
    (variants || []).forEach((v, vIdx) => {
      product_variants.push({
        id: v.id,
        product_id: p.id,
        sku: v.sku,
        size_label: v.sizeLabel,
        price_paise: Number(v.pricePaise || 0),
        mrp_paise: Number(v.mrpPaise || 0),
        cost_paise: Number(v.costPaise || 0),
        on_hand: Number(v.onHand || 0),
        reserved: Number(v.reserved || 0),
        is_active: v.isActive !== false,
        sort_order: vIdx,
        payload_json: v
      });
    });
  });
  const batches = (data.batches || []).map((b, idx) => ({
    id: b.id,
    batch_number: b.batchNumber,
    product_id: b.productId,
    variant_id: b.variantId,
    qty_made: Number(b.qtyMade || 0),
    qty_available: Number(b.qtyAvailable || 0),
    pressed_on: b.pressedOn || nowIso.slice(0, 10),
    best_before: b.bestBefore || nowIso.slice(0, 10),
    status: b.status || "active",
    sort_order: idx,
    payload_json: b
  }));
  const customers = (data.customers || []).map((c, idx) => ({
    id: c.id,
    uid: c.uid || null,
    name: c.name || "Customer",
    phone: c.phone || "",
    email: c.email || "",
    city: c.city || "",
    pincode: c.pincode || "",
    customer_group: c.group || "Regular",
    aura_points: Number(c.auraPoints || 0),
    wallet_paise: Number(c.walletPaise || 0),
    total_orders: Number(c.totalOrders || 0),
    total_spent_paise: Number(c.totalSpentPaise || 0),
    blocked: Boolean(c.blocked),
    created_at: c.createdAt || nowIso,
    sort_order: idx,
    payload_json: c
  }));
  const customer_carts = (data.customerCarts || []).map((cartRec, idx) => ({
    customer_id: cartRec.customerId,
    uid: cartRec.uid || null,
    items_count: (cartRec.lines || []).reduce((s, l) => s + Number(l.qty || 0), 0),
    updated_at: cartRec.updatedAt || nowIso,
    sort_order: idx,
    payload_json: cartRec
  }));
  const addresses = (data.addresses || []).map((a, idx) => ({
    id: a.id,
    customer_id: a.customerId,
    name: a.name || "",
    phone: a.phone || "",
    line1: a.line1 || "",
    city: a.city || "",
    state: a.state || "",
    pincode: a.pincode || "",
    is_default: Boolean(a.isDefault),
    sort_order: idx,
    payload_json: a
  }));
  const orders = [];
  const order_items = [];
  (data.orders || []).forEach((o, idx) => {
    const { items, ...orderMeta } = o;
    orders.push({
      id: o.id,
      order_number: o.orderNumber,
      invoice_number: o.invoiceNumber || `INV-${o.orderNumber}`,
      customer_id: o.customerId || "",
      uid: o.uid || null,
      customer_name: o.customerName || "Customer",
      customer_phone: o.customerPhone || "",
      customer_email: o.customerEmail || "",
      status: o.status || "confirmed",
      payment_method: o.paymentMethod || "direct",
      payment_status: o.paymentStatus || "none",
      subtotal_paise: Number(o.subtotalPaise || 0),
      shipping_paise: Number(o.shippingPaise || 0),
      total_paise: Number(o.totalPaise || 0),
      courier_name: o.courierName || "",
      awb: o.awbNumber || null,
      placed_at: o.placedAt || nowIso,
      updated_at: o.updatedAt || nowIso,
      sort_order: idx,
      payload_json: orderMeta
    });
    (items || []).forEach((it, iIdx) => {
      order_items.push({
        id: it.id || `${o.id}-item-${iIdx}`,
        order_id: o.id,
        product_id: it.productId || "",
        variant_id: it.variantId || "",
        name_en: it.nameEn || "",
        size_label: it.sizeLabel || "",
        qty: Number(it.qty || 1),
        unit_price_paise: Number(it.unitPricePaise || 0),
        sort_order: iIdx,
        payload_json: it
      });
    });
  });
  const stock_movements = (data.stockMovements || []).map((m, idx) => ({
    id: m.id,
    variant_id: m.variantId || "",
    batch_id: m.batchNumber || null,
    delta_qty: Number(m.qty || 0),
    reason: m.reason || "",
    created_at: m.createdAt || nowIso,
    sort_order: idx,
    payload_json: m
  }));
  const stock_reservations = (data.stockReservations || []).map((r, idx) => ({
    id: r.id,
    expires_at: r.expiresAt || nowIso,
    sort_order: idx,
    payload_json: r
  }));
  const reviews = (data.reviews || []).map((r, idx) => ({
    id: r.id,
    product_id: r.productId || "",
    rating: Number(r.rating || 5),
    status: r.status || "approved",
    created_at: r.createdAt || nowIso,
    sort_order: idx,
    payload_json: r
  }));
  const subscriptions = (data.subscriptions || []).map((s, idx) => ({
    id: s.id,
    customer_id: s.customerId || "",
    status: s.status || "active",
    sort_order: idx,
    payload_json: s
  }));
  const wholesale_enquiries = (data.wholesaleEnquiries || []).map((w, idx) => ({
    id: w.id,
    business_name: w.businessName || "",
    phone: w.phone || "",
    created_at: w.createdAt || nowIso,
    sort_order: idx,
    payload_json: w
  }));
  const contact_enquiries = (data.contactEnquiries || []).map((c, idx) => ({
    id: c.id,
    name: c.name || "",
    phone: c.phone || "",
    created_at: c.createdAt || nowIso,
    sort_order: idx,
    payload_json: c
  }));
  const newsletter_subscribers = (data.newsletterSubscribers || []).map((n, idx) => ({
    phone: n.phone,
    consent_at: n.consentAt || nowIso,
    sort_order: idx
  }));
  const stock_alerts = (data.stockAlerts || []).map((a, idx) => ({
    id: a.id,
    variant_id: a.variantId,
    phone: a.phone,
    created_at: a.createdAt || nowIso,
    sort_order: idx
  }));
  const staff_users = (data.staff || []).map((s, idx) => ({
    id: s.id,
    name: s.name || "",
    role: s.role || "Packer",
    is_active: s.isActive !== false,
    sort_order: idx,
    payload_json: s
  }));
  const audit_logs = (data.auditLogs || []).map((a, idx) => ({
    id: a.id,
    action: a.action || "",
    entity: a.entity || "",
    created_at: a.createdAt || nowIso,
    sort_order: idx,
    payload_json: a
  }));
  const notifications = (data.notifications || []).map((n, idx) => ({
    id: n.id,
    is_read: Boolean(n.read),
    created_at: n.createdAt || nowIso,
    sort_order: idx,
    payload_json: n
  }));
  const kvEntries = [
    ["poll", data.poll],
    ["blogPosts", data.blogPosts || []],
    ["siteConfig", data.siteConfig],
    ["settings", data.settings],
    ["eventSeq", Number(data.eventSeq || 0)],
    ["cleanMigrationV2", Boolean(data.cleanMigrationV2 ?? true)]
  ];
  const kv_store = kvEntries.map(([key, value_json]) => ({
    key,
    value_json,
    updated_at: nowIso
  }));
  return {
    products,
    product_variants,
    batches,
    customers,
    customer_carts,
    addresses,
    orders,
    order_items,
    stock_movements,
    stock_reservations,
    reviews,
    subscriptions,
    wholesale_enquiries,
    contact_enquiries,
    newsletter_subscribers,
    stock_alerts,
    staff_users,
    audit_logs,
    notifications,
    kv_store
  };
}
function unwrapJson(val) {
  if (typeof val === "string") return JSON.parse(val);
  return val;
}
function reconstructAuraDatabaseFromRows(rows) {
  if ((!rows.products || rows.products.length === 0) && (!rows.orders || rows.orders.length === 0)) {
    return null;
  }
  const variantsByProduct = /* @__PURE__ */ new Map();
  for (const vr of rows.product_variants || []) {
    const pid = String(vr.product_id);
    const list = variantsByProduct.get(pid) || [];
    list.push(unwrapJson(vr.payload_json));
    variantsByProduct.set(pid, list);
  }
  const products = rows.products.map((pr) => ({
    ...unwrapJson(pr.payload_json),
    variants: variantsByProduct.get(String(pr.id)) || []
  }));
  const itemsByOrder = /* @__PURE__ */ new Map();
  for (const oi of rows.order_items || []) {
    const oid = String(oi.order_id);
    const list = itemsByOrder.get(oid) || [];
    list.push(unwrapJson(oi.payload_json));
    itemsByOrder.set(oid, list);
  }
  const orders = (rows.orders || []).map((or) => {
    const raw = unwrapJson(or.payload_json) || {};
    const fallbackNow = String(or.placed_at || (/* @__PURE__ */ new Date()).toISOString());
    const id = String(raw.id || or.id);
    const orderNumber = String(raw.orderNumber || or.order_number || id);
    return {
      id,
      orderNumber,
      invoiceNumber: String(raw.invoiceNumber || or.invoice_number || `INV-${orderNumber}`),
      customerId: String(raw.customerId || or.customer_id || ""),
      uid: raw.uid || (or.uid ? String(or.uid) : void 0),
      customerName: String(raw.customerName || or.customer_name || "Customer"),
      customerEmail: String(raw.customerEmail || or.customer_email || ""),
      customerPhone: String(raw.customerPhone || or.customer_phone || ""),
      address: raw.address || {
        id: `addr-${id}`,
        customerId: String(raw.customerId || or.customer_id || ""),
        name: String(raw.customerName || or.customer_name || "Customer"),
        phone: String(raw.customerPhone || or.customer_phone || ""),
        line1: "",
        city: "Madurai",
        state: "Tamil Nadu",
        pincode: "625001",
        isDefault: true
      },
      isInsideMadurai: raw.isInsideMadurai,
      delhiveryZone: raw.delhiveryZone,
      status: raw.status || or.status || "confirmed",
      paymentStatus: raw.paymentStatus || or.payment_status || "none",
      paymentMethod: raw.paymentMethod || or.payment_method || "direct",
      subtotalPaise: Number(raw.subtotalPaise ?? or.subtotal_paise ?? or.total_paise ?? 0),
      comboDiscountPaise: Number(raw.comboDiscountPaise ?? 0),
      couponDiscountPaise: Number(raw.couponDiscountPaise ?? 0),
      walletUsedPaise: Number(raw.walletUsedPaise ?? 0),
      pointsUsed: Number(raw.pointsUsed ?? 0),
      pointsDiscountPaise: Number(raw.pointsDiscountPaise ?? 0),
      shippingPaise: Number(raw.shippingPaise ?? or.shipping_paise ?? 0),
      codFeePaise: Number(raw.codFeePaise ?? 0),
      taxableValuePaise: Number(raw.taxableValuePaise ?? or.total_paise ?? 0),
      taxPaise: Number(raw.taxPaise ?? 0),
      roundOffPaise: Number(raw.roundOffPaise ?? 0),
      totalPaise: Number(raw.totalPaise ?? or.total_paise ?? 0),
      couponCode: raw.couponCode,
      source: raw.source || "website",
      utmSource: raw.utmSource,
      utmCampaign: raw.utmCampaign,
      giftMessage: raw.giftMessage,
      notes: raw.notes || "",
      awbNumber: raw.awbNumber || (or.awb ? String(or.awb) : or.awb_number ? String(or.awb_number) : void 0),
      courierName: raw.courierName || (or.courier_name ? String(or.courier_name) : void 0),
      packingChecklist: raw.packingChecklist || {
        rightItems: false,
        leakProofSeal: false,
        packingPhotoUrl: "",
        invoiceInside: false
      },
      items: itemsByOrder.get(id) || [],
      events: Array.isArray(raw.events) ? raw.events : [],
      placedAt: String(raw.placedAt || fallbackNow),
      updatedAt: String(raw.updatedAt || or.updated_at || fallbackNow)
    };
  });
  const kv = /* @__PURE__ */ new Map();
  for (const r of rows.kv_store || []) {
    kv.set(String(r.key), unwrapJson(r.value_json));
  }
  return {
    products,
    batches: (rows.batches || []).map((r) => unwrapJson(r.payload_json)),
    stockMovements: (rows.stock_movements || []).map((r) => unwrapJson(r.payload_json)),
    stockReservations: (rows.stock_reservations || []).map((r) => unwrapJson(r.payload_json)),
    customers: (rows.customers || []).map((r) => unwrapJson(r.payload_json)),
    customerCarts: (rows.customer_carts || []).map((r) => unwrapJson(r.payload_json)),
    addresses: (rows.addresses || []).map((r) => unwrapJson(r.payload_json)),
    orders,
    courierPartners: [],
    shippingRule: kv.get("shippingRule") || DEFAULT_DIRECT_SHIPPING_RULE,
    shipments: [],
    codRemittances: [],
    claims: [],
    tickets: [],
    subscriptions: (rows.subscriptions || []).map((r) => unwrapJson(r.payload_json)),
    reviews: (rows.reviews || []).map((r) => unwrapJson(r.payload_json)),
    poll: kv.get("poll"),
    blogPosts: kv.get("blogPosts") || [],
    siteConfig: kv.get("siteConfig"),
    promotionVersions: [],
    staff: (rows.staff_users || []).map((r) => unwrapJson(r.payload_json)),
    auditLogs: (rows.audit_logs || []).map((r) => unwrapJson(r.payload_json)),
    notifications: (rows.notifications || []).map((r) => unwrapJson(r.payload_json)),
    settings: kv.get("settings"),
    stockAlerts: (rows.stock_alerts || []).map((a) => ({
      id: String(a.id),
      variantId: String(a.variant_id),
      phone: String(a.phone),
      createdAt: String(a.created_at)
    })),
    newsletterSubscribers: (rows.newsletter_subscribers || []).map((n) => ({
      phone: String(n.phone),
      consentAt: String(n.consent_at)
    })),
    wholesaleEnquiries: (rows.wholesale_enquiries || []).map(
      (r) => unwrapJson(r.payload_json)
    ),
    contactEnquiries: (rows.contact_enquiries || []).map(
      (r) => unwrapJson(r.payload_json)
    ),
    eventSeq: Number(kv.get("eventSeq") || 0),
    cleanMigrationV2: Boolean(kv.get("cleanMigrationV2") ?? true)
  };
}
var STAT_TABLES = [
  "products",
  "product_variants",
  "batches",
  "customers",
  "customer_carts",
  "addresses",
  "orders",
  "order_items",
  "reviews",
  "staff_users",
  "kv_store"
];
var SupabaseStorageManager = class {
  constructor(envSource = process.env) {
    this.pgPool = null;
    this.sbClient = null;
    this.connected = false;
    this.lastSyncedAt = null;
    this.lastError = null;
    this.writeChain = Promise.resolve();
    this.writeMutex = Promise.resolve();
    this.pendingState = null;
    this.inFlightWrites = 0;
    this.ordersQueryLogs = [];
    this.memoryAuthAccounts = /* @__PURE__ */ new Map();
    this.memorySessions = /* @__PURE__ */ new Map();
    this.memoryAdminAuth = null;
    this.adminAuthTableEnsured = false;
    this.config = getSupabaseConfig(envSource);
    const isServerless = Boolean(envSource.VERCEL || envSource.AWS_LAMBDA_FUNCTION_NAME);
    if (this.config.mode === "supabase_postgres") {
      this.pgPool = new Pool({
        connectionString: this.config.dbUrl,
        ssl: { rejectUnauthorized: false },
        max: isServerless ? 3 : 8,
        connectionTimeoutMillis: 1e4,
        idleTimeoutMillis: isServerless ? 5e3 : 3e4,
        allowExitOnIdle: isServerless
      });
    } else if (this.config.mode === "supabase_api") {
      this.sbClient = createClient(this.config.url, this.config.serviceRoleKey, {
        auth: { persistSession: false, autoRefreshToken: false }
      });
    }
  }
  getStatus() {
    return {
      mode: this.connected ? this.config.mode : "sqlite_fallback",
      projectRef: this.config.projectRef,
      url: this.config.url,
      connected: this.connected,
      lastSyncedAt: this.lastSyncedAt,
      lastError: this.lastError
    };
  }
  async pingSelectOne() {
    const startedAt = Date.now();
    const checkedAt = new Date(startedAt).toISOString();
    if (this.config.mode !== "supabase_postgres" || !this.pgPool) {
      return {
        ok: false,
        status: "offline",
        query: "SELECT 1",
        result: null,
        latencyMs: 0,
        checkedAt,
        projectRef: this.config.projectRef,
        mode: this.config.mode,
        error: "Supabase PostgreSQL connection is not configured"
      };
    }
    try {
      const res = await this.pgPool.query("SELECT 1 AS alive");
      const latencyMs = Math.max(0, Date.now() - startedAt);
      const aliveValue = Number(res.rows?.[0]?.alive);
      if (aliveValue === 1) {
        this.connected = true;
        this.lastError = null;
        return {
          ok: true,
          status: "online",
          query: "SELECT 1",
          result: 1,
          latencyMs,
          checkedAt,
          projectRef: this.config.projectRef,
          mode: this.config.mode,
          error: null
        };
      }
      this.connected = false;
      return {
        ok: false,
        status: "offline",
        query: "SELECT 1",
        result: Number.isFinite(aliveValue) ? aliveValue : null,
        latencyMs,
        checkedAt,
        projectRef: this.config.projectRef,
        mode: this.config.mode,
        error: "Unexpected response from Supabase SELECT 1 check"
      };
    } catch (err) {
      const latencyMs = Math.max(0, Date.now() - startedAt);
      this.connected = false;
      this.lastError = err instanceof Error ? err.message : String(err);
      console.warn("[SupabaseHeartbeat] SELECT 1 query failed:", this.lastError);
      return {
        ok: false,
        status: "offline",
        query: "SELECT 1",
        result: null,
        latencyMs,
        checkedAt,
        projectRef: this.config.projectRef,
        mode: this.config.mode,
        error: "Unable to reach Supabase instance"
      };
    }
  }
  async hydrate(fallbackState) {
    if (this.config.mode === "sqlite_fallback") return null;
    try {
      if (this.pgPool) {
        const tableCheck = await this.pgPool.query(`SELECT to_regclass('public.orders') AS orders_tbl, to_regclass('public.customer_sessions') AS sessions_tbl, to_regclass('public.admin_auth') AS admin_auth_tbl`).catch(() => ({ rows: [{ orders_tbl: null, sessions_tbl: null, admin_auth_tbl: null }] }));
        const hasCoreTables = Boolean(
          tableCheck.rows[0]?.orders_tbl && tableCheck.rows[0]?.sessions_tbl && tableCheck.rows[0]?.admin_auth_tbl
        );
        if (tableCheck.rows[0]?.admin_auth_tbl) {
          this.adminAuthTableEnsured = true;
        }
        if (!hasCoreTables) {
          const schemaPath = path2.resolve(process.cwd(), "supabase", "schema.sql");
          if (fs2.existsSync(schemaPath)) {
            const schemaSql = fs2.readFileSync(schemaPath, "utf-8");
            await this.pgPool.query(schemaSql);
            this.adminAuthTableEnsured = true;
          }
        }
        const loaded = await this.loadFromPostgres();
        this.connected = true;
        this.lastError = null;
        if (loaded) {
          this.lastSyncedAt = (/* @__PURE__ */ new Date()).toISOString();
          console.info(`[Supabase PostgreSQL] Hydrated ${loaded.products.length} products & ${loaded.orders.length} orders from ${this.config.projectRef}`);
          return loaded;
        }
        await this.saveToPostgres(fallbackState);
        this.lastSyncedAt = (/* @__PURE__ */ new Date()).toISOString();
        console.info(`[Supabase PostgreSQL] Initialized schema & migrated ${fallbackState.products.length} products to ${this.config.projectRef}`);
        return null;
      }
      if (this.sbClient) {
        const loaded = await this.loadFromSupabaseApi();
        this.connected = true;
        this.lastError = null;
        if (loaded) {
          this.lastSyncedAt = (/* @__PURE__ */ new Date()).toISOString();
          console.info(`[Supabase API] Hydrated ${loaded.products.length} products & ${loaded.orders.length} orders from ${this.config.url}`);
          return loaded;
        }
        await this.saveToSupabaseApi(fallbackState);
        this.lastSyncedAt = (/* @__PURE__ */ new Date()).toISOString();
        console.info(`[Supabase API] Migrated ${fallbackState.products.length} products to ${this.config.url}`);
        return null;
      }
    } catch (err) {
      this.connected = false;
      this.lastError = err instanceof Error ? err.message : String(err);
      console.error(`[Supabase] Connection/hydration failed (${this.config.mode}), keeping SQLite fallback active:`, this.lastError);
    }
    return null;
  }
  hasPendingWrites() {
    return this.pendingState !== null || this.inFlightWrites > 0;
  }
  async flushPendingWrites() {
    if (this.config.mode === "sqlite_fallback") return;
    await this.writeChain;
    await this.writeMutex;
  }
  async reloadFromSupabase() {
    if (this.config.mode === "sqlite_fallback" || this.hasPendingWrites()) return null;
    try {
      await this.writeChain;
      await this.writeMutex;
      if (this.hasPendingWrites()) return null;
      let loaded = null;
      if (this.pgPool) {
        loaded = await this.loadFromPostgres();
      } else if (this.sbClient) {
        loaded = await this.loadFromSupabaseApi();
      }
      if (loaded) {
        this.connected = true;
        this.lastError = null;
        this.lastSyncedAt = (/* @__PURE__ */ new Date()).toISOString();
      }
      return loaded;
    } catch (err) {
      this.lastError = err instanceof Error ? err.message : String(err);
      console.error("[Supabase] Live reload failed:", this.lastError);
      return null;
    }
  }
  runSerializedWrite(task) {
    const next = this.writeMutex.then(task, task);
    this.writeMutex = next.then(
      () => void 0,
      () => void 0
    );
    return next;
  }
  queueSave(state) {
    if (!this.connected || this.config.mode === "sqlite_fallback") return;
    this.pendingState = JSON.parse(JSON.stringify(state));
    this.writeChain = this.writeChain.then(async () => {
      const snapshot = this.pendingState;
      this.pendingState = null;
      if (!snapshot) return;
      const res = await this.saveNow(snapshot);
      if (!res.ok) {
        console.error("[Supabase] Background persist failed:", res.error);
      }
    }).catch((err) => {
      this.lastError = err instanceof Error ? err.message : String(err);
      console.error("[Supabase] Background persist error:", this.lastError);
    });
  }
  async saveNow(state) {
    if (this.config.mode === "sqlite_fallback" || !this.pgPool && !this.sbClient) {
      return { ok: false, error: "Supabase PostgreSQL is not configured in this deployment environment (missing SUPABASE_DB_URL / DATABASE_URL)." };
    }
    const snapshot = JSON.parse(JSON.stringify(state));
    this.inFlightWrites += 1;
    try {
      return await this.runSerializedWrite(async () => {
        try {
          if (this.pgPool) {
            await this.saveToPostgres(snapshot);
          } else if (this.sbClient) {
            await this.saveToSupabaseApi(snapshot);
          } else {
            return { ok: false, error: "No active Supabase connection handle." };
          }
          this.connected = true;
          this.lastSyncedAt = (/* @__PURE__ */ new Date()).toISOString();
          this.lastError = null;
          return { ok: true };
        } catch (err) {
          this.lastError = err instanceof Error ? err.message : String(err);
          console.error("[Supabase] saveNow failed:", this.lastError);
          return { ok: false, error: this.lastError };
        }
      });
    } finally {
      this.inFlightWrites = Math.max(0, this.inFlightWrites - 1);
    }
  }
  /**
   * Atomically persists a newly confirmed order directly into Supabase PostgreSQL
   * (customers, addresses, orders, order_items, batches, product_variants, stock_movements,
   * stock_reservations, subscriptions, notifications, and clears customer/guest carts),
   * then performs a SELECT read-back verification before committing.
   * Never silently succeeds when Supabase is disconnected.
   */
  async persistOrderTransactionDirect(params) {
    if (this.config.mode === "sqlite_fallback" || !this.pgPool && !this.sbClient) {
      return {
        ok: false,
        verifiedInSupabase: false,
        error: "Supabase PostgreSQL is not configured in this deployment environment (missing SUPABASE_DB_URL / DATABASE_URL)."
      };
    }
    const started = Date.now();
    const nowIso = (/* @__PURE__ */ new Date()).toISOString();
    const {
      order,
      customer,
      address,
      updatedBatches = [],
      updatedVariants = [],
      stockMovements = [],
      reservation,
      subscriptions = [],
      notification,
      clearCartCustomerIds = []
    } = params;
    const { items: orderItems, ...orderMeta } = order;
    this.inFlightWrites += 1;
    try {
      return await this.runSerializedWrite(async () => {
        if (this.pgPool) {
          const client = await this.pgPool.connect();
          try {
            await client.query("BEGIN");
            await client.query(
              `INSERT INTO customers (id, uid, name, phone, email, city, pincode, customer_group, aura_points, wallet_paise, total_orders, total_spent_paise, blocked, created_at, sort_order, payload_json)
               VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,0,$15::jsonb)
               ON CONFLICT (id) DO UPDATE SET
                 uid = EXCLUDED.uid,
                 name = EXCLUDED.name,
                 phone = EXCLUDED.phone,
                 email = EXCLUDED.email,
                 city = EXCLUDED.city,
                 pincode = EXCLUDED.pincode,
                 customer_group = EXCLUDED.customer_group,
                 aura_points = EXCLUDED.aura_points,
                 wallet_paise = EXCLUDED.wallet_paise,
                 total_orders = EXCLUDED.total_orders,
                 total_spent_paise = EXCLUDED.total_spent_paise,
                 blocked = EXCLUDED.blocked,
                 payload_json = EXCLUDED.payload_json`,
              [
                customer.id,
                customer.uid || null,
                customer.name || "Customer",
                customer.phone || "",
                customer.email || "",
                customer.city || "",
                customer.pincode || "",
                customer.group || "Regular",
                Number(customer.auraPoints || 0),
                Number(customer.walletPaise || 0),
                Number(customer.totalOrders || 0),
                Number(customer.totalSpentPaise || 0),
                Boolean(customer.blocked),
                customer.createdAt || nowIso,
                JSON.stringify(customer)
              ]
            );
            if (address && address.id) {
              await client.query(
                `INSERT INTO addresses (id, customer_id, name, phone, line1, city, state, pincode, is_default, sort_order, payload_json)
                 VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,0,$10::jsonb)
                 ON CONFLICT (id) DO UPDATE SET
                   customer_id = EXCLUDED.customer_id,
                   name = EXCLUDED.name,
                   phone = EXCLUDED.phone,
                   line1 = EXCLUDED.line1,
                   city = EXCLUDED.city,
                   state = EXCLUDED.state,
                   pincode = EXCLUDED.pincode,
                   is_default = EXCLUDED.is_default,
                   payload_json = EXCLUDED.payload_json`,
                [
                  address.id,
                  address.customerId || customer.id,
                  address.name || "",
                  address.phone || "",
                  address.line1 || "",
                  address.city || "",
                  address.state || "",
                  address.pincode || "",
                  Boolean(address.isDefault),
                  JSON.stringify(address)
                ]
              );
            }
            await client.query(
              `INSERT INTO orders (id, order_number, invoice_number, customer_id, uid, customer_name, customer_phone, customer_email, status, payment_method, payment_status, subtotal_paise, shipping_paise, total_paise, courier_name, awb, placed_at, updated_at, sort_order, payload_json)
               VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,$16,$17,$18,0,$19::jsonb)
               ON CONFLICT (id) DO UPDATE SET
                 status = EXCLUDED.status,
                 payment_status = EXCLUDED.payment_status,
                 subtotal_paise = EXCLUDED.subtotal_paise,
                 shipping_paise = EXCLUDED.shipping_paise,
                 total_paise = EXCLUDED.total_paise,
                 courier_name = EXCLUDED.courier_name,
                 awb = EXCLUDED.awb,
                 updated_at = EXCLUDED.updated_at,
                 payload_json = EXCLUDED.payload_json`,
              [
                order.id,
                order.orderNumber,
                order.invoiceNumber || `INV-${order.orderNumber}`,
                order.customerId || customer.id,
                order.uid || null,
                order.customerName || customer.name || "Customer",
                order.customerPhone || customer.phone || "",
                order.customerEmail || customer.email || "",
                order.status || "confirmed",
                order.paymentMethod || "direct",
                order.paymentStatus || "none",
                Number(order.subtotalPaise || 0),
                Number(order.shippingPaise || 0),
                Number(order.totalPaise || 0),
                order.courierName || "",
                order.awbNumber || null,
                order.placedAt || nowIso,
                order.updatedAt || nowIso,
                JSON.stringify(orderMeta)
              ]
            );
            for (let idx = 0; idx < (orderItems || []).length; idx += 1) {
              const it = orderItems[idx];
              await client.query(
                `INSERT INTO order_items (id, order_id, product_id, variant_id, name_en, size_label, qty, unit_price_paise, sort_order, payload_json)
                 VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10::jsonb)
                 ON CONFLICT (id) DO UPDATE SET
                   qty = EXCLUDED.qty,
                   unit_price_paise = EXCLUDED.unit_price_paise,
                   payload_json = EXCLUDED.payload_json`,
                [
                  it.id || `${order.id}-item-${idx}`,
                  order.id,
                  it.productId || "",
                  it.variantId || "",
                  it.nameEn || "",
                  it.sizeLabel || "",
                  Number(it.qty || 1),
                  Number(it.unitPricePaise || 0),
                  idx,
                  JSON.stringify(it)
                ]
              );
            }
            for (const b of updatedBatches) {
              await client.query(
                `UPDATE batches SET qty_available = $1, status = $2, payload_json = $3::jsonb WHERE id = $4`,
                [Number(b.qtyAvailable || 0), b.status || "active", JSON.stringify(b), b.id]
              );
            }
            for (const { variant } of updatedVariants) {
              await client.query(
                `UPDATE product_variants SET on_hand = $1, reserved = $2, payload_json = $3::jsonb WHERE id = $4`,
                [Number(variant.onHand || 0), Number(variant.reserved || 0), JSON.stringify(variant), variant.id]
              );
            }
            for (const sm of stockMovements) {
              await client.query(
                `INSERT INTO stock_movements (id, variant_id, batch_id, delta_qty, reason, created_at, sort_order, payload_json)
                 VALUES ($1,$2,$3,$4,$5,$6,0,$7::jsonb)
                 ON CONFLICT (id) DO NOTHING`,
                [sm.id, sm.variantId || "", sm.batchNumber || null, Number(sm.qty || 0), sm.reason || `Order ${order.orderNumber}`, sm.createdAt || nowIso, JSON.stringify(sm)]
              );
            }
            if (reservation && reservation.id) {
              await client.query(
                `INSERT INTO stock_reservations (id, expires_at, sort_order, payload_json)
                 VALUES ($1,$2,0,$3::jsonb)
                 ON CONFLICT (id) DO UPDATE SET expires_at = EXCLUDED.expires_at, payload_json = EXCLUDED.payload_json`,
                [reservation.id, reservation.expiresAt || nowIso, JSON.stringify(reservation)]
              );
            }
            for (const sub of subscriptions) {
              await client.query(
                `INSERT INTO subscriptions (id, customer_id, status, sort_order, payload_json)
                 VALUES ($1,$2,$3,0,$4::jsonb)
                 ON CONFLICT (id) DO UPDATE SET status = EXCLUDED.status, payload_json = EXCLUDED.payload_json`,
                [sub.id, sub.customerId || customer.id, sub.status || "active", JSON.stringify(sub)]
              );
            }
            if (notification && notification.id) {
              await client.query(
                `INSERT INTO notifications (id, is_read, created_at, sort_order, payload_json)
                 VALUES ($1,$2,$3,0,$4::jsonb)
                 ON CONFLICT (id) DO NOTHING`,
                [notification.id, Boolean(notification.read), notification.createdAt || nowIso, JSON.stringify(notification)]
              );
            }
            for (const cid of clearCartCustomerIds) {
              if (cid) {
                await client.query("DELETE FROM customer_carts WHERE customer_id = $1", [cid]);
              }
            }
            const verifyRes = await client.query(
              "SELECT id, order_number FROM orders WHERE id = $1 LIMIT 1",
              [order.id]
            );
            const verified = verifyRes.rows.length === 1 && verifyRes.rows[0].id === order.id && verifyRes.rows[0].order_number === order.orderNumber;
            if (!verified) {
              throw new Error(`PostgreSQL read-back verification failed for order ${order.orderNumber}`);
            }
            await client.query("COMMIT");
            this.connected = true;
            this.lastSyncedAt = (/* @__PURE__ */ new Date()).toISOString();
            this.lastError = null;
            this.recordOrdersQueryLog({
              table: "orders",
              operation: "insert",
              query: `ATOMIC TX INSERT INTO orders (${order.orderNumber}) + SELECT read-back COMMIT`,
              durationMs: Date.now() - started,
              rowCount: 1,
              ok: true,
              error: null
            });
            return { ok: true, verifiedInSupabase: true };
          } catch (err) {
            await client.query("ROLLBACK").catch(() => {
            });
            const msg = err instanceof Error ? err.message : String(err);
            this.lastError = msg;
            this.recordOrdersQueryLog({
              table: "orders",
              operation: "insert",
              query: `ATOMIC TX INSERT INTO orders (${order.orderNumber})`,
              durationMs: Date.now() - started,
              rowCount: 0,
              ok: false,
              error: msg
            });
            console.error("[Supabase] persistOrderTransactionDirect failed:", msg);
            return { ok: false, verifiedInSupabase: false, error: msg };
          } finally {
            client.release();
          }
        }
        if (this.sbClient) {
          try {
            const sb = this.sbClient;
            const { error: custErr } = await sb.from("customers").upsert(
              {
                id: customer.id,
                uid: customer.uid || null,
                name: customer.name || "Customer",
                phone: customer.phone || "",
                email: customer.email || "",
                city: customer.city || "",
                pincode: customer.pincode || "",
                customer_group: customer.group || "Regular",
                aura_points: Number(customer.auraPoints || 0),
                wallet_paise: Number(customer.walletPaise || 0),
                total_orders: Number(customer.totalOrders || 0),
                total_spent_paise: Number(customer.totalSpentPaise || 0),
                blocked: Boolean(customer.blocked),
                created_at: customer.createdAt || nowIso,
                sort_order: 0,
                payload_json: customer
              },
              { onConflict: "id" }
            );
            if (custErr) throw new Error(custErr.message);
            if (address && address.id) {
              const { error: addrErr } = await sb.from("addresses").upsert(
                {
                  id: address.id,
                  customer_id: address.customerId || customer.id,
                  name: address.name || "",
                  phone: address.phone || "",
                  line1: address.line1 || "",
                  city: address.city || "",
                  state: address.state || "",
                  pincode: address.pincode || "",
                  is_default: Boolean(address.isDefault),
                  sort_order: 0,
                  payload_json: address
                },
                { onConflict: "id" }
              );
              if (addrErr) throw new Error(addrErr.message);
            }
            const { error: ordErr } = await sb.from("orders").upsert(
              {
                id: order.id,
                order_number: order.orderNumber,
                invoice_number: order.invoiceNumber || `INV-${order.orderNumber}`,
                customer_id: order.customerId || customer.id,
                uid: order.uid || null,
                customer_name: order.customerName || customer.name || "Customer",
                customer_phone: order.customerPhone || customer.phone || "",
                customer_email: order.customerEmail || customer.email || "",
                status: order.status || "confirmed",
                payment_method: order.paymentMethod || "direct",
                payment_status: order.paymentStatus || "none",
                subtotal_paise: Number(order.subtotalPaise || 0),
                shipping_paise: Number(order.shippingPaise || 0),
                total_paise: Number(order.totalPaise || 0),
                courier_name: order.courierName || "",
                awb: order.awbNumber || null,
                placed_at: order.placedAt || nowIso,
                updated_at: order.updatedAt || nowIso,
                sort_order: 0,
                payload_json: orderMeta
              },
              { onConflict: "id" }
            );
            if (ordErr) throw new Error(ordErr.message);
            if (orderItems.length > 0) {
              const { error: itemsErr } = await sb.from("order_items").upsert(
                orderItems.map((it, idx) => ({
                  id: it.id || `${order.id}-item-${idx}`,
                  order_id: order.id,
                  product_id: it.productId || "",
                  variant_id: it.variantId || "",
                  name_en: it.nameEn || "",
                  size_label: it.sizeLabel || "",
                  qty: Number(it.qty || 1),
                  unit_price_paise: Number(it.unitPricePaise || 0),
                  sort_order: idx,
                  payload_json: it
                })),
                { onConflict: "id" }
              );
              if (itemsErr) throw new Error(itemsErr.message);
            }
            for (const cid of clearCartCustomerIds) {
              if (cid) await sb.from("customer_carts").delete().eq("customer_id", cid);
            }
            const { data: verifyRow, error: verifyErr } = await sb.from("orders").select("id, order_number").eq("id", order.id).maybeSingle();
            if (verifyErr || !verifyRow || verifyRow.id !== order.id) {
              throw new Error(verifyErr?.message || `Supabase API read-back failed for ${order.orderNumber}`);
            }
            this.connected = true;
            this.lastSyncedAt = (/* @__PURE__ */ new Date()).toISOString();
            this.lastError = null;
            return { ok: true, verifiedInSupabase: true };
          } catch (err) {
            const msg = err instanceof Error ? err.message : String(err);
            this.lastError = msg;
            return { ok: false, verifiedInSupabase: false, error: msg };
          }
        }
        return { ok: false, verifiedInSupabase: false, error: "No active Supabase connection handle." };
      });
    } finally {
      this.inFlightWrites = Math.max(0, this.inFlightWrites - 1);
    }
  }
  /**
   * Reads a single order + its items directly from Supabase PostgreSQL / API by order number or id,
   * guaranteeing fresh reads across refreshes and multiple server instances.
   */
  async getOrderDirectByNumberOrId(identifier) {
    const clean = String(identifier || "").trim();
    if (!clean) return null;
    try {
      if (this.pgPool) {
        const ordRes = await this.pgPool.query(
          `SELECT id, order_number, invoice_number, customer_id, uid, customer_name, customer_phone, customer_email,
                  status, payment_method, payment_status, subtotal_paise, shipping_paise, total_paise,
                  courier_name, awb, placed_at, updated_at, sort_order, payload_json
           FROM orders
           WHERE UPPER(order_number) = UPPER($1) OR id = $1
           LIMIT 1`,
          [clean]
        );
        const or = ordRes.rows[0];
        if (!or) return null;
        const itemsRes = await this.pgPool.query(
          "SELECT id, order_id, payload_json FROM order_items WHERE order_id = $1 ORDER BY sort_order ASC",
          [String(or.id)]
        );
        const reconstructed = reconstructAuraDatabaseFromRows({
          products: [],
          product_variants: [],
          batches: [],
          customers: [],
          customer_carts: [],
          addresses: [],
          orders: [or],
          order_items: itemsRes.rows,
          stock_movements: [],
          stock_reservations: [],
          reviews: [],
          subscriptions: [],
          wholesale_enquiries: [],
          contact_enquiries: [],
          newsletter_subscribers: [],
          stock_alerts: [],
          staff_users: [],
          audit_logs: [],
          notifications: [],
          kv_store: []
        });
        return reconstructed?.orders[0] || null;
      }
      if (this.sbClient) {
        const { data: ordRows } = await this.sbClient.from("orders").select("*").or(`order_number.ilike.${clean},id.eq.${clean}`).limit(1);
        const or = ordRows && ordRows[0];
        if (!or) return null;
        const { data: itemRows } = await this.sbClient.from("order_items").select("*").eq("order_id", String(or.id)).order("sort_order", { ascending: true });
        const reconstructed = reconstructAuraDatabaseFromRows({
          products: [],
          product_variants: [],
          batches: [],
          customers: [],
          customer_carts: [],
          addresses: [],
          orders: [or],
          order_items: itemRows || [],
          stock_movements: [],
          stock_reservations: [],
          reviews: [],
          subscriptions: [],
          wholesale_enquiries: [],
          contact_enquiries: [],
          newsletter_subscribers: [],
          stock_alerts: [],
          staff_users: [],
          audit_logs: [],
          notifications: [],
          kv_store: []
        });
        return reconstructed?.orders[0] || null;
      }
    } catch (err) {
      console.error("[Supabase] getOrderDirectByNumberOrId failed:", err instanceof Error ? err.message : err);
    }
    return null;
  }
  async upsertCustomerCartDirect(record) {
    const itemsCount = (record.lines || []).reduce((s, l) => s + Number(l.qty || 0), 0);
    const updatedAt = record.updatedAt || (/* @__PURE__ */ new Date()).toISOString();
    if (this.config.mode === "sqlite_fallback") return { ok: true };
    this.inFlightWrites += 1;
    try {
      return await this.runSerializedWrite(async () => {
        try {
          if (this.pgPool) {
            await this.pgPool.query(
              `INSERT INTO customer_carts (customer_id, uid, items_count, updated_at, sort_order, payload_json)
               VALUES ($1, $2, $3, $4, 0, $5::jsonb)
               ON CONFLICT (customer_id) DO UPDATE
               SET uid = EXCLUDED.uid,
                   items_count = EXCLUDED.items_count,
                   updated_at = EXCLUDED.updated_at,
                   payload_json = EXCLUDED.payload_json`,
              [record.customerId, record.uid || null, itemsCount, updatedAt, JSON.stringify(record)]
            );
          } else if (this.sbClient) {
            const { error } = await this.sbClient.from("customer_carts").upsert(
              {
                customer_id: record.customerId,
                uid: record.uid || null,
                items_count: itemsCount,
                updated_at: updatedAt,
                sort_order: 0,
                payload_json: record
              },
              { onConflict: "customer_id" }
            );
            if (error) throw new Error(error.message);
          }
          this.connected = true;
          this.lastSyncedAt = (/* @__PURE__ */ new Date()).toISOString();
          return { ok: true };
        } catch (err) {
          const msg = err instanceof Error ? err.message : String(err);
          console.error("[Supabase] upsertCustomerCartDirect failed:", msg);
          return { ok: false, error: msg };
        }
      });
    } finally {
      this.inFlightWrites = Math.max(0, this.inFlightWrites - 1);
    }
  }
  async getCustomerCartDirect(customerId) {
    if (!customerId) return null;
    try {
      if (this.pgPool) {
        const res = await this.pgPool.query(
          "SELECT payload_json FROM customer_carts WHERE customer_id = $1 LIMIT 1",
          [customerId]
        );
        if (res.rows[0]?.payload_json) {
          return unwrapJson(res.rows[0].payload_json);
        }
        return null;
      }
      if (this.sbClient) {
        const { data } = await this.sbClient.from("customer_carts").select("payload_json").eq("customer_id", customerId).maybeSingle();
        if (data?.payload_json) return unwrapJson(data.payload_json);
      }
    } catch (err) {
      console.error("[Supabase] getCustomerCartDirect error:", err instanceof Error ? err.message : err);
    }
    return null;
  }
  async deleteCustomerCartDirect(customerId) {
    if (!customerId) return;
    try {
      await this.runSerializedWrite(async () => {
        if (this.pgPool) {
          await this.pgPool.query("DELETE FROM customer_carts WHERE customer_id = $1", [customerId]);
        } else if (this.sbClient) {
          await this.sbClient.from("customer_carts").delete().eq("customer_id", customerId);
        }
      });
    } catch (err) {
      console.error("[Supabase] deleteCustomerCartDirect error:", err instanceof Error ? err.message : err);
    }
  }
  async upsertCustomerAuthAccount(acct) {
    this.memoryAuthAccounts.set(acct.customerId, acct);
    if (this.pgPool) {
      await this.pgPool.query(
        `INSERT INTO customer_auth_accounts (customer_id, email, phone, password_hash, provider, created_at, updated_at)
         VALUES ($1, $2, $3, $4, $5, $6, $7)
         ON CONFLICT (customer_id) DO UPDATE
         SET email = EXCLUDED.email,
             phone = EXCLUDED.phone,
             password_hash = CASE WHEN EXCLUDED.password_hash <> '' THEN EXCLUDED.password_hash ELSE customer_auth_accounts.password_hash END,
             provider = EXCLUDED.provider,
             updated_at = EXCLUDED.updated_at`,
        [acct.customerId, acct.email, acct.phone, acct.passwordHash, acct.provider, acct.createdAt, acct.updatedAt]
      );
    } else if (this.sbClient) {
      const { error } = await this.sbClient.from("customer_auth_accounts").upsert(
        {
          customer_id: acct.customerId,
          email: acct.email,
          phone: acct.phone,
          password_hash: acct.passwordHash,
          provider: acct.provider,
          created_at: acct.createdAt,
          updated_at: acct.updatedAt
        },
        { onConflict: "customer_id" }
      );
      if (error) throw new Error(error.message);
    }
  }
  async findCustomerAuthAccountByEmail(email) {
    const clean = email.trim().toLowerCase();
    if (!clean) return null;
    if (this.pgPool) {
      const res = await this.pgPool.query("SELECT customer_id, email, phone, password_hash, provider, created_at, updated_at FROM customer_auth_accounts WHERE lower(email) = $1 LIMIT 1", [clean]);
      const row = res.rows[0];
      if (!row) return null;
      return {
        customerId: row.customer_id,
        email: row.email,
        phone: row.phone,
        passwordHash: row.password_hash,
        provider: row.provider,
        createdAt: row.created_at,
        updatedAt: row.updated_at
      };
    }
    if (this.sbClient) {
      const { data } = await this.sbClient.from("customer_auth_accounts").select("*").ilike("email", clean).maybeSingle();
      if (!data) return null;
      return {
        customerId: String(data.customer_id),
        email: String(data.email || ""),
        phone: String(data.phone || ""),
        passwordHash: String(data.password_hash || ""),
        provider: String(data.provider || "email"),
        createdAt: String(data.created_at || ""),
        updatedAt: String(data.updated_at || "")
      };
    }
    for (const acct of this.memoryAuthAccounts.values()) {
      if (acct.email.toLowerCase() === clean) return acct;
    }
    return null;
  }
  async updateCustomerPasswordHash(customerId, passwordHash) {
    const nowIso = (/* @__PURE__ */ new Date()).toISOString();
    const existing = this.memoryAuthAccounts.get(customerId);
    if (existing) {
      existing.passwordHash = passwordHash;
      existing.updatedAt = nowIso;
    }
    if (this.pgPool) {
      await this.pgPool.query(
        "UPDATE customer_auth_accounts SET password_hash = $1, updated_at = $2 WHERE customer_id = $3",
        [passwordHash, nowIso, customerId]
      );
    } else if (this.sbClient) {
      await this.sbClient.from("customer_auth_accounts").update({ password_hash: passwordHash, updated_at: nowIso }).eq("customer_id", customerId);
    }
  }
  async createCustomerSession(session) {
    this.memorySessions.set(session.tokenHash, session);
    if (this.pgPool) {
      await this.pgPool.query(
        `INSERT INTO customer_sessions (token_hash, customer_id, guest_id, expires_at, created_at, last_seen_at)
         VALUES ($1, $2, $3, $4, $5, $6)
         ON CONFLICT (token_hash) DO UPDATE
         SET customer_id = EXCLUDED.customer_id,
             guest_id = EXCLUDED.guest_id,
             expires_at = EXCLUDED.expires_at,
             last_seen_at = EXCLUDED.last_seen_at`,
        [session.tokenHash, session.customerId, session.guestId || null, session.expiresAt, session.createdAt, session.lastSeenAt]
      );
    } else if (this.sbClient) {
      const { error } = await this.sbClient.from("customer_sessions").upsert(
        {
          token_hash: session.tokenHash,
          customer_id: session.customerId,
          guest_id: session.guestId || null,
          expires_at: session.expiresAt,
          created_at: session.createdAt,
          last_seen_at: session.lastSeenAt
        },
        { onConflict: "token_hash" }
      );
      if (error) throw new Error(error.message);
    }
  }
  async getCustomerSessionByTokenHash(tokenHash) {
    if (!tokenHash) return null;
    if (this.pgPool) {
      const res = await this.pgPool.query(
        "SELECT token_hash, customer_id, guest_id, expires_at, created_at, last_seen_at FROM customer_sessions WHERE token_hash = $1 LIMIT 1",
        [tokenHash]
      );
      const row = res.rows[0];
      if (!row) return null;
      if (Date.parse(row.expires_at) < Date.now()) {
        await this.deleteCustomerSessionByTokenHash(tokenHash);
        return null;
      }
      return {
        tokenHash: row.token_hash,
        customerId: row.customer_id,
        guestId: row.guest_id,
        expiresAt: row.expires_at,
        createdAt: row.created_at,
        lastSeenAt: row.last_seen_at
      };
    }
    if (this.sbClient) {
      const { data } = await this.sbClient.from("customer_sessions").select("*").eq("token_hash", tokenHash).maybeSingle();
      if (!data) return null;
      if (Date.parse(String(data.expires_at)) < Date.now()) {
        await this.deleteCustomerSessionByTokenHash(tokenHash);
        return null;
      }
      return {
        tokenHash: String(data.token_hash),
        customerId: String(data.customer_id),
        guestId: data.guest_id ? String(data.guest_id) : null,
        expiresAt: String(data.expires_at),
        createdAt: String(data.created_at),
        lastSeenAt: String(data.last_seen_at)
      };
    }
    const mem = this.memorySessions.get(tokenHash);
    if (!mem || Date.parse(mem.expiresAt) < Date.now()) return null;
    return mem;
  }
  async deleteCustomerSessionByTokenHash(tokenHash) {
    if (!tokenHash) return;
    this.memorySessions.delete(tokenHash);
    try {
      if (this.pgPool) {
        await this.pgPool.query("DELETE FROM customer_sessions WHERE token_hash = $1", [tokenHash]);
      } else if (this.sbClient) {
        await this.sbClient.from("customer_sessions").delete().eq("token_hash", tokenHash);
      }
    } catch {
    }
  }
  async ensureAdminAuthTable() {
    if (!this.pgPool || this.adminAuthTableEnsured) return;
    await this.pgPool.query(`
      CREATE TABLE IF NOT EXISTS admin_auth (
        id TEXT PRIMARY KEY,
        username TEXT NOT NULL,
        password_hash TEXT NOT NULL,
        active_session_token_hash TEXT,
        active_session_id TEXT,
        active_session_device TEXT,
        active_session_started_at TEXT,
        active_session_last_seen_at TEXT,
        active_session_expires_at TEXT,
        updated_at TEXT NOT NULL
      );
      ALTER TABLE admin_auth ENABLE ROW LEVEL SECURITY;
    `);
    this.adminAuthTableEnsured = true;
  }
  async getAdminAuthRecord() {
    try {
      if (this.pgPool) {
        await this.ensureAdminAuthTable();
        const res = await this.pgPool.query(
          `SELECT id, username, password_hash, active_session_token_hash, active_session_id,
                  active_session_device, active_session_started_at, active_session_last_seen_at,
                  active_session_expires_at, updated_at
             FROM admin_auth
            WHERE id = 'primary'
            LIMIT 1`
        );
        const r = res.rows[0];
        if (!r) return null;
        const rec = {
          id: String(r.id),
          username: String(r.username),
          passwordHash: String(r.password_hash),
          activeSessionTokenHash: r.active_session_token_hash ? String(r.active_session_token_hash) : null,
          activeSessionId: r.active_session_id ? String(r.active_session_id) : null,
          activeSessionDevice: r.active_session_device ? String(r.active_session_device) : null,
          activeSessionStartedAt: r.active_session_started_at ? String(r.active_session_started_at) : null,
          activeSessionLastSeenAt: r.active_session_last_seen_at ? String(r.active_session_last_seen_at) : null,
          activeSessionExpiresAt: r.active_session_expires_at ? String(r.active_session_expires_at) : null,
          updatedAt: String(r.updated_at)
        };
        this.memoryAdminAuth = rec;
        return rec;
      }
      if (this.sbClient) {
        const { data } = await this.sbClient.from("admin_auth").select("*").eq("id", "primary").maybeSingle();
        if (!data) return null;
        const rec = {
          id: String(data.id),
          username: String(data.username),
          passwordHash: String(data.password_hash),
          activeSessionTokenHash: data.active_session_token_hash ? String(data.active_session_token_hash) : null,
          activeSessionId: data.active_session_id ? String(data.active_session_id) : null,
          activeSessionDevice: data.active_session_device ? String(data.active_session_device) : null,
          activeSessionStartedAt: data.active_session_started_at ? String(data.active_session_started_at) : null,
          activeSessionLastSeenAt: data.active_session_last_seen_at ? String(data.active_session_last_seen_at) : null,
          activeSessionExpiresAt: data.active_session_expires_at ? String(data.active_session_expires_at) : null,
          updatedAt: String(data.updated_at)
        };
        this.memoryAdminAuth = rec;
        return rec;
      }
    } catch (err) {
      console.error("[AdminAuth] Read error:", err instanceof Error ? err.message : err);
    }
    return this.memoryAdminAuth;
  }
  async upsertAdminAuthRecord(record) {
    this.memoryAdminAuth = { ...record, id: "primary" };
    if (this.pgPool) {
      await this.ensureAdminAuthTable();
      await this.pgPool.query(
        `INSERT INTO admin_auth (
           id, username, password_hash, active_session_token_hash, active_session_id,
           active_session_device, active_session_started_at, active_session_last_seen_at,
           active_session_expires_at, updated_at
         )
         VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10)
         ON CONFLICT (id) DO UPDATE SET
           username = EXCLUDED.username,
           password_hash = EXCLUDED.password_hash,
           active_session_token_hash = EXCLUDED.active_session_token_hash,
           active_session_id = EXCLUDED.active_session_id,
           active_session_device = EXCLUDED.active_session_device,
           active_session_started_at = EXCLUDED.active_session_started_at,
           active_session_last_seen_at = EXCLUDED.active_session_last_seen_at,
           active_session_expires_at = EXCLUDED.active_session_expires_at,
           updated_at = EXCLUDED.updated_at`,
        [
          "primary",
          record.username,
          record.passwordHash,
          record.activeSessionTokenHash,
          record.activeSessionId,
          record.activeSessionDevice,
          record.activeSessionStartedAt,
          record.activeSessionLastSeenAt,
          record.activeSessionExpiresAt,
          record.updatedAt
        ]
      );
      return;
    }
    if (this.sbClient) {
      const { error } = await this.sbClient.from("admin_auth").upsert(
        {
          id: "primary",
          username: record.username,
          password_hash: record.passwordHash,
          active_session_token_hash: record.activeSessionTokenHash,
          active_session_id: record.activeSessionId,
          active_session_device: record.activeSessionDevice,
          active_session_started_at: record.activeSessionStartedAt,
          active_session_last_seen_at: record.activeSessionLastSeenAt,
          active_session_expires_at: record.activeSessionExpiresAt,
          updated_at: record.updatedAt
        },
        { onConflict: "id" }
      );
      if (error) throw new Error(error.message);
    }
  }
  async touchAdminSessionLastSeen(tokenHash, lastSeenAt, expiresAt) {
    if (!tokenHash) return;
    if (this.memoryAdminAuth && this.memoryAdminAuth.activeSessionTokenHash === tokenHash) {
      this.memoryAdminAuth.activeSessionLastSeenAt = lastSeenAt;
      this.memoryAdminAuth.activeSessionExpiresAt = expiresAt;
    }
    try {
      if (this.pgPool) {
        await this.ensureAdminAuthTable();
        await this.pgPool.query(
          `UPDATE admin_auth
              SET active_session_last_seen_at = $2,
                  active_session_expires_at = $3,
                  updated_at = $2
            WHERE id = 'primary' AND active_session_token_hash = $1`,
          [tokenHash, lastSeenAt, expiresAt]
        );
      } else if (this.sbClient) {
        await this.sbClient.from("admin_auth").update({
          active_session_last_seen_at: lastSeenAt,
          active_session_expires_at: expiresAt,
          updated_at: lastSeenAt
        }).eq("id", "primary").eq("active_session_token_hash", tokenHash);
      }
    } catch {
    }
  }
  async clearAdminActiveSession(expectedTokenHash) {
    const nowIso = (/* @__PURE__ */ new Date()).toISOString();
    if (this.memoryAdminAuth && (!expectedTokenHash || this.memoryAdminAuth.activeSessionTokenHash === expectedTokenHash)) {
      this.memoryAdminAuth.activeSessionTokenHash = null;
      this.memoryAdminAuth.activeSessionId = null;
      this.memoryAdminAuth.activeSessionDevice = null;
      this.memoryAdminAuth.activeSessionStartedAt = null;
      this.memoryAdminAuth.activeSessionLastSeenAt = null;
      this.memoryAdminAuth.activeSessionExpiresAt = null;
      this.memoryAdminAuth.updatedAt = nowIso;
    }
    try {
      if (this.pgPool) {
        await this.ensureAdminAuthTable();
        if (expectedTokenHash) {
          await this.pgPool.query(
            `UPDATE admin_auth
                SET active_session_token_hash = NULL,
                    active_session_id = NULL,
                    active_session_device = NULL,
                    active_session_started_at = NULL,
                    active_session_last_seen_at = NULL,
                    active_session_expires_at = NULL,
                    updated_at = $2
              WHERE id = 'primary' AND active_session_token_hash = $1`,
            [expectedTokenHash, nowIso]
          );
        } else {
          await this.pgPool.query(
            `UPDATE admin_auth
                SET active_session_token_hash = NULL,
                    active_session_id = NULL,
                    active_session_device = NULL,
                    active_session_started_at = NULL,
                    active_session_last_seen_at = NULL,
                    active_session_expires_at = NULL,
                    updated_at = $1
              WHERE id = 'primary'`,
            [nowIso]
          );
        }
      } else if (this.sbClient) {
        let query = this.sbClient.from("admin_auth").update({
          active_session_token_hash: null,
          active_session_id: null,
          active_session_device: null,
          active_session_started_at: null,
          active_session_last_seen_at: null,
          active_session_expires_at: null,
          updated_at: nowIso
        }).eq("id", "primary");
        if (expectedTokenHash) {
          query = query.eq("active_session_token_hash", expectedTokenHash);
        }
        await query;
      }
    } catch {
    }
  }
  async getTableStats() {
    if (!this.connected) return null;
    try {
      const stats = {};
      if (this.pgPool) {
        for (const t of STAT_TABLES) {
          const res = await this.pgPool.query(`SELECT COUNT(*)::text AS cnt FROM ${t}`);
          stats[t] = Number(res.rows[0]?.cnt || 0);
        }
        return stats;
      }
      if (this.sbClient) {
        for (const t of STAT_TABLES) {
          const { count } = await this.sbClient.from(t).select("*", { count: "exact", head: true });
          stats[t] = Number(count || 0);
        }
        return stats;
      }
    } catch {
      return null;
    }
    return null;
  }
  extractActiveProjectRef() {
    if (this.config?.dbUrl) {
      try {
        const parsed = new URL(this.config.dbUrl);
        const userParts = decodeURIComponent(parsed.username || "").split(".");
        if (userParts.length >= 2 && userParts[1]) {
          return userParts[1].trim();
        }
        const hostMatch = parsed.hostname.match(/^db\.([a-z0-9-]+)\.supabase\.co$/i);
        if (hostMatch?.[1]) {
          return hostMatch[1].trim();
        }
      } catch {
      }
    }
    if (this.config?.url) {
      try {
        const parsed = new URL(this.config.url);
        const hostMatch = parsed.hostname.match(/^([a-z0-9-]+)\.supabase\.co$/i);
        if (hostMatch?.[1]) return hostMatch[1].trim();
      } catch {
      }
    }
    return this.config?.projectRef || null;
  }
  /**
   * Probes the live Supabase REST API gateway heartbeat (anti-cache, strict HTTPS allowlist).
   */
  async probeSupabaseApiHeartbeat() {
    const started = Date.now();
    const checkedAt = (/* @__PURE__ */ new Date()).toISOString();
    const rawUrl = String(this.config?.url || "").trim();
    if (!rawUrl) {
      return {
        ok: false,
        endpointHost: null,
        httpStatus: null,
        latencyMs: Date.now() - started,
        checkedAt,
        error: "SUPABASE_URL is not configured."
      };
    }
    let endpoint;
    try {
      endpoint = new URL("/rest/v1/", rawUrl);
      if (endpoint.protocol !== "https:" || !endpoint.hostname.endsWith(".supabase.co")) {
        throw new Error("Supabase API URL must use HTTPS on a .supabase.co host.");
      }
    } catch (err) {
      return {
        ok: false,
        endpointHost: null,
        httpStatus: null,
        latencyMs: Date.now() - started,
        checkedAt,
        error: err instanceof Error ? err.message : "Invalid Supabase API URL."
      };
    }
    const headers = {
      Accept: "application/json",
      "Cache-Control": "no-cache"
    };
    const apiKey = this.config.serviceRoleKey || String(process.env.SUPABASE_ANON_KEY || "").trim();
    if (apiKey && !isPlaceholderSecret(apiKey)) {
      headers.apikey = apiKey;
    }
    try {
      const res = await fetch(endpoint.toString(), {
        method: "GET",
        headers,
        cache: "no-store",
        signal: AbortSignal.timeout(4e3)
      });
      const gatewayAlive = res.status >= 200 && res.status < 500;
      return {
        ok: gatewayAlive,
        endpointHost: endpoint.hostname,
        httpStatus: res.status,
        latencyMs: Date.now() - started,
        checkedAt,
        error: gatewayAlive ? null : `Supabase API gateway returned HTTP ${res.status}`
      };
    } catch (err) {
      return {
        ok: false,
        endpointHost: endpoint.hostname,
        httpStatus: null,
        latencyMs: Date.now() - started,
        checkedAt,
        error: err instanceof Error ? err.message : "Supabase API heartbeat timed out."
      };
    }
  }
  /**
   * Lists recent active Supabase customer sessions with masked token hashes (zero raw secrets).
   */
  async listActiveSessionSummaries(limit = 10) {
    const safeLimit = Math.max(1, Math.min(50, Math.floor(limit)));
    const nowMs = Date.now();
    const mask = (h) => h.length > 12 ? `sha256:${h.slice(0, 8)}...${h.slice(-4)}` : "sha256:****";
    try {
      if (this.pgPool) {
        const res = await this.pgPool.query(
          "SELECT token_hash, customer_id, guest_id, expires_at, last_seen_at FROM customer_sessions ORDER BY last_seen_at DESC LIMIT $1",
          [safeLimit]
        );
        return res.rows.map((r) => ({
          tokenHashMasked: mask(r.token_hash),
          customerId: r.customer_id,
          guestId: r.guest_id,
          expiresAt: r.expires_at,
          lastSeenAt: r.last_seen_at,
          active: Date.parse(r.expires_at) > nowMs
        }));
      }
      if (this.sbClient) {
        const { data } = await this.sbClient.from("customer_sessions").select("token_hash, customer_id, guest_id, expires_at, last_seen_at").order("last_seen_at", { ascending: false }).limit(safeLimit);
        return (data || []).map((r) => ({
          tokenHashMasked: mask(String(r.token_hash || "")),
          customerId: String(r.customer_id || ""),
          guestId: r.guest_id ? String(r.guest_id) : null,
          expiresAt: String(r.expires_at || ""),
          lastSeenAt: String(r.last_seen_at || ""),
          active: Date.parse(String(r.expires_at || "")) > nowMs
        }));
      }
    } catch {
      return [];
    }
    return [];
  }
  /**
   * Verifies live Supabase connectivity with a real non-cached round-trip query,
   * live remote DB clock & database identity, Supabase API heartbeat, and live table counts.
   */
  async pingConnectivity() {
    const started = Date.now();
    const currentMode = this.getStatus().mode;
    const expectedProjectRef = this.config?.projectRef || null;
    const activeProjectRef = this.extractActiveProjectRef();
    const apiHeartbeatPromise = this.probeSupabaseApiHeartbeat();
    if (!this.connected || !this.pgPool && !this.sbClient) {
      const apiHeartbeat2 = await apiHeartbeatPromise;
      return {
        reachable: false,
        mode: currentMode,
        projectRef: activeProjectRef,
        expectedProjectRef,
        databaseName: null,
        serverNowUtc: null,
        latencyMs: Date.now() - started,
        apiHeartbeat: apiHeartbeat2,
        tableCounts: null,
        error: this.lastError || "Supabase database client is not connected."
      };
    }
    try {
      if (this.pgPool) {
        const [res, apiHeartbeat2] = await Promise.all([
          this.pgPool.query(`
            SELECT
              1 AS ok,
              current_database() AS db_name,
              to_char(NOW() AT TIME ZONE 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"') AS server_now_utc,
              (SELECT COUNT(*)::text FROM orders) AS orders,
              (SELECT COUNT(*)::text FROM customers) AS customers,
              (SELECT COUNT(*)::text FROM customer_carts) AS customer_carts,
              (SELECT COUNT(*)::text FROM products) AS products,
              (SELECT COUNT(*)::text FROM customer_sessions) AS customer_sessions
          `),
          apiHeartbeatPromise
        ]);
        const row = res.rows[0];
        this.lastError = null;
        return {
          reachable: Number(row?.ok) === 1,
          mode: currentMode,
          projectRef: activeProjectRef,
          expectedProjectRef,
          databaseName: row?.db_name || null,
          serverNowUtc: row?.server_now_utc || (/* @__PURE__ */ new Date()).toISOString(),
          latencyMs: Date.now() - started,
          apiHeartbeat: apiHeartbeat2,
          tableCounts: {
            orders: Number(row?.orders || 0),
            customers: Number(row?.customers || 0),
            customer_carts: Number(row?.customer_carts || 0),
            products: Number(row?.products || 0),
            customer_sessions: Number(row?.customer_sessions || 0)
          },
          error: null
        };
      }
      if (this.sbClient) {
        const [ordersRes, customersRes, cartsRes, productsRes, sessionsRes, apiHeartbeat2] = await Promise.all([
          this.sbClient.from("orders").select("*", { count: "exact", head: true }),
          this.sbClient.from("customers").select("*", { count: "exact", head: true }),
          this.sbClient.from("customer_carts").select("*", { count: "exact", head: true }),
          this.sbClient.from("products").select("*", { count: "exact", head: true }),
          this.sbClient.from("customer_sessions").select("*", { count: "exact", head: true }),
          apiHeartbeatPromise
        ]);
        const firstErr = ordersRes.error || customersRes.error || cartsRes.error || productsRes.error || sessionsRes.error;
        if (firstErr) {
          throw new Error(firstErr.message);
        }
        this.lastError = null;
        return {
          reachable: true,
          mode: currentMode,
          projectRef: activeProjectRef,
          expectedProjectRef,
          databaseName: "postgres",
          serverNowUtc: (/* @__PURE__ */ new Date()).toISOString(),
          latencyMs: Date.now() - started,
          apiHeartbeat: apiHeartbeat2,
          tableCounts: {
            orders: Number(ordersRes.count || 0),
            customers: Number(customersRes.count || 0),
            customer_carts: Number(cartsRes.count || 0),
            products: Number(productsRes.count || 0),
            customer_sessions: Number(sessionsRes.count || 0)
          },
          error: null
        };
      }
    } catch (err) {
      const apiHeartbeat2 = await apiHeartbeatPromise.catch(() => null);
      const msg = err instanceof Error ? err.message : "Supabase ping failed";
      this.lastError = msg;
      return {
        reachable: false,
        mode: currentMode,
        projectRef: activeProjectRef,
        expectedProjectRef,
        databaseName: null,
        serverNowUtc: null,
        latencyMs: Date.now() - started,
        apiHeartbeat: apiHeartbeat2,
        tableCounts: null,
        error: msg
      };
    }
    const apiHeartbeat = await apiHeartbeatPromise.catch(() => null);
    return {
      reachable: false,
      mode: currentMode,
      projectRef: activeProjectRef,
      expectedProjectRef,
      databaseName: null,
      serverNowUtc: null,
      latencyMs: Date.now() - started,
      apiHeartbeat,
      tableCounts: null,
      error: "No active Supabase pool or client."
    };
  }
  /**
   * Executes a real end-to-end authenticated Supabase session + cart ('customer_carts') persistence test:
   * 1) Creates an authenticated session in public.customer_sessions (cryptographic random token -> SHA-256 hash)
   * 2) Immediately reads back and verifies the session in Supabase
   * 3) Writes an authenticated cart payload to public.customer_carts tied to that session's customer_id
   * 4) Immediately reads back the cart directly from Supabase and verifies exact items & coupon match
   * 5) Simulates a cross-refresh/new-session rehydration by resolving session -> customer_id -> live cart
   * 6) Guaranteed cleanup in finally so zero diagnostic session or cart rows remain
   */
  async runAuthenticatedCartSessionDiagnostic() {
    const started = Date.now();
    const checkedAt = (/* @__PURE__ */ new Date()).toISOString();
    const suffix = `${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
    const customerId = `diag-cart-sess-${suffix}`;
    const rawToken = crypto.randomBytes(24).toString("hex");
    const tokenHash = crypto.createHash("sha256").update(rawToken).digest("hex");
    const sessionIdMasked = `sha256:${tokenHash.slice(0, 8)}...${tokenHash.slice(-4)}`;
    if (!this.connected || !this.pgPool && !this.sbClient) {
      return {
        ok: false,
        sessionIdMasked,
        customerId,
        table: "public.customer_carts",
        sessionCreated: false,
        sessionVerified: false,
        cartWritten: false,
        cartReadBackVerified: false,
        rehydratedAcrossSession: false,
        cleanedUp: false,
        writtenItemCount: 0,
        readBackItemCount: 0,
        durationMs: Date.now() - started,
        checkedAt,
        error: this.lastError || "Supabase is not connected."
      };
    }
    const expiresAt = new Date(Date.now() + 10 * 60 * 1e3).toISOString();
    const diagnosticCart = {
      customerId,
      uid: customerId,
      lines: [
        {
          productId: "prod-coconut",
          variantId: "var-coconut-1l",
          qty: 2
        }
      ],
      appliedCoupon: "DIAG_PERSIST",
      updatedAt: checkedAt
    };
    return this.runSerializedWrite(async () => {
      let sessionCreated = false;
      let sessionVerified = false;
      let cartWritten = false;
      let cartReadBackVerified = false;
      let rehydratedAcrossSession = false;
      let cleanedUp = false;
      let readBackItemCount = 0;
      let errorMsg = null;
      try {
        await this.createCustomerSession({
          tokenHash,
          customerId,
          guestId: `diag-guest-${suffix}`,
          expiresAt,
          createdAt: checkedAt,
          lastSeenAt: checkedAt
        });
        sessionCreated = true;
        const verifiedSession = await this.getCustomerSessionByTokenHash(tokenHash);
        sessionVerified = Boolean(
          verifiedSession && verifiedSession.customerId === customerId && verifiedSession.tokenHash === tokenHash
        );
        if (!sessionVerified) {
          throw new Error("Created Supabase session could not be read back from public.customer_sessions.");
        }
        const itemsCount = diagnosticCart.lines.reduce((sum, l) => sum + Number(l.qty || 0), 0);
        if (this.pgPool) {
          await this.pgPool.query(
            `INSERT INTO customer_carts (customer_id, uid, items_count, updated_at, sort_order, payload_json)
             VALUES ($1, $2, $3, $4, 0, $5::jsonb)
             ON CONFLICT (customer_id) DO UPDATE
             SET uid = EXCLUDED.uid,
                 items_count = EXCLUDED.items_count,
                 updated_at = EXCLUDED.updated_at,
                 payload_json = EXCLUDED.payload_json`,
            [customerId, customerId, itemsCount, checkedAt, JSON.stringify(diagnosticCart)]
          );
        } else if (this.sbClient) {
          const { error: upsertErr } = await this.sbClient.from("customer_carts").upsert(
            {
              customer_id: customerId,
              uid: customerId,
              items_count: itemsCount,
              updated_at: checkedAt,
              sort_order: 0,
              payload_json: diagnosticCart
            },
            { onConflict: "customer_id" }
          );
          if (upsertErr) throw new Error(upsertErr.message);
        }
        cartWritten = true;
        const readBackCart = await this.getCustomerCartDirect(customerId);
        readBackItemCount = (readBackCart?.lines || []).reduce((sum, l) => sum + Number(l.qty || 0), 0);
        cartReadBackVerified = Boolean(
          readBackCart && readBackCart.customerId === customerId && readBackCart.appliedCoupon === "DIAG_PERSIST" && readBackItemCount === 2 && readBackCart.lines?.[0]?.productId === "prod-coconut"
        );
        const refreshedSession = await this.getCustomerSessionByTokenHash(tokenHash);
        const rehydratedCart = refreshedSession ? await this.getCustomerCartDirect(refreshedSession.customerId) : null;
        rehydratedAcrossSession = Boolean(
          refreshedSession && rehydratedCart && rehydratedCart.lines?.length === 1 && rehydratedCart.lines[0].qty === 2
        );
      } catch (err) {
        errorMsg = err instanceof Error ? err.message : "Authenticated cart session diagnostic failed.";
      } finally {
        let cartDeleted = !cartWritten;
        let sessionDeleted = !sessionCreated;
        try {
          if (this.pgPool) {
            if (cartWritten) {
              const delCart = await this.pgPool.query("DELETE FROM customer_carts WHERE customer_id = $1", [customerId]);
              cartDeleted = (delCart.rowCount || 0) >= 1;
            }
            if (sessionCreated) {
              const delSess = await this.pgPool.query("DELETE FROM customer_sessions WHERE token_hash = $1", [tokenHash]);
              sessionDeleted = (delSess.rowCount || 0) >= 1;
            }
          } else if (this.sbClient) {
            if (cartWritten) {
              const { error: e1 } = await this.sbClient.from("customer_carts").delete().eq("customer_id", customerId);
              cartDeleted = !e1;
            }
            if (sessionCreated) {
              const { error: e2 } = await this.sbClient.from("customer_sessions").delete().eq("token_hash", tokenHash);
              sessionDeleted = !e2;
            }
          }
          this.memorySessions.delete(tokenHash);
          cleanedUp = cartDeleted && sessionDeleted;
        } catch (cleanupErr) {
          const cMsg = cleanupErr instanceof Error ? cleanupErr.message : "Cleanup DELETE failed";
          errorMsg = errorMsg ? `${errorMsg}; cleanup failed: ${cMsg}` : `Cleanup failed: ${cMsg}`;
          cleanedUp = false;
        }
      }
      const ok = sessionCreated && sessionVerified && cartWritten && cartReadBackVerified && rehydratedAcrossSession && cleanedUp && !errorMsg;
      return {
        ok,
        sessionIdMasked,
        customerId,
        table: "public.customer_carts",
        sessionCreated,
        sessionVerified,
        cartWritten,
        cartReadBackVerified,
        rehydratedAcrossSession,
        cleanedUp,
        writtenItemCount: 2,
        readBackItemCount,
        durationMs: Date.now() - started,
        checkedAt,
        error: errorMsg
      };
    });
  }
  /**
   * Executes a real sanity test write operation to public.orders:
   * 1) INSERT a uniquely tagged synthetic diagnostic order
   * 2) SELECT read-back verification of the written row
   * 3) Guaranteed DELETE cleanup in finally so zero synthetic rows remain
   */
  async runOrdersTableSanityWrite() {
    const started = Date.now();
    const checkedAt = (/* @__PURE__ */ new Date()).toISOString();
    const suffix = `${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
    const orderId = `diag-sanity-${suffix}`;
    const orderNumber = `DIAG-SANITY-${suffix.toUpperCase()}`;
    const invoiceNumber = `INV-DIAG-${suffix.toUpperCase()}`;
    if (!this.connected || !this.pgPool && !this.sbClient) {
      return {
        ok: false,
        orderId,
        orderNumber,
        inserted: false,
        readBackVerified: false,
        cleanedUp: false,
        durationMs: Date.now() - started,
        checkedAt,
        error: this.lastError || "Supabase is not connected."
      };
    }
    const payloadJson = {
      id: orderId,
      orderNumber,
      invoiceNumber,
      customerId: "diag-sanity-probe",
      customerName: "Supabase Connectivity Sanity Probe",
      customerPhone: "",
      customerEmail: "",
      status: "cancelled",
      paymentMethod: "direct",
      paymentStatus: "none",
      totalPaise: 0,
      placedAt: checkedAt,
      updatedAt: checkedAt,
      diagnosticProbe: true
    };
    return this.runSerializedWrite(async () => {
      let inserted = false;
      let readBackVerified = false;
      let cleanedUp = false;
      let errorMsg = null;
      try {
        if (this.pgPool) {
          await this.pgPool.query(
            `INSERT INTO orders (
               id, order_number, invoice_number, customer_id, uid, customer_name,
               customer_phone, customer_email, status, payment_method, payment_status,
               subtotal_paise, shipping_paise, total_paise, courier_name, awb,
               placed_at, updated_at, sort_order, payload_json
             ) VALUES (
               $1, $2, $3, $4, NULL, $5,
               '', '', 'cancelled', 'direct', 'none',
               0, 0, 0, 'Diagnostic Probe', NULL,
               $6, $6, 999999, $7::jsonb
             )`,
            [
              orderId,
              orderNumber,
              invoiceNumber,
              "diag-sanity-probe",
              "Supabase Connectivity Sanity Probe",
              checkedAt,
              JSON.stringify(payloadJson)
            ]
          );
          inserted = true;
          const verifyRes = await this.pgPool.query(
            "SELECT id, order_number FROM orders WHERE id = $1 LIMIT 1",
            [orderId]
          );
          readBackVerified = verifyRes.rows.length === 1 && verifyRes.rows[0].id === orderId && verifyRes.rows[0].order_number === orderNumber;
        } else if (this.sbClient) {
          const { error: insErr } = await this.sbClient.from("orders").insert({
            id: orderId,
            order_number: orderNumber,
            invoice_number: invoiceNumber,
            customer_id: "diag-sanity-probe",
            uid: null,
            customer_name: "Supabase Connectivity Sanity Probe",
            customer_phone: "",
            customer_email: "",
            status: "cancelled",
            payment_method: "direct",
            payment_status: "none",
            subtotal_paise: 0,
            shipping_paise: 0,
            total_paise: 0,
            courier_name: "Diagnostic Probe",
            awb: null,
            placed_at: checkedAt,
            updated_at: checkedAt,
            sort_order: 999999,
            payload_json: payloadJson
          });
          if (insErr) throw new Error(insErr.message);
          inserted = true;
          const { data: readRow, error: selErr } = await this.sbClient.from("orders").select("id, order_number").eq("id", orderId).maybeSingle();
          if (selErr) throw new Error(selErr.message);
          readBackVerified = Boolean(readRow && readRow.id === orderId && readRow.order_number === orderNumber);
        }
      } catch (err) {
        errorMsg = err instanceof Error ? err.message : "Sanity write to public.orders failed";
      } finally {
        if (inserted) {
          try {
            if (this.pgPool) {
              const delRes = await this.pgPool.query("DELETE FROM orders WHERE id = $1", [orderId]);
              cleanedUp = (delRes.rowCount || 0) >= 1;
            } else if (this.sbClient) {
              const { error: delErr } = await this.sbClient.from("orders").delete().eq("id", orderId);
              cleanedUp = !delErr;
            }
          } catch (cleanupErr) {
            const cMsg = cleanupErr instanceof Error ? cleanupErr.message : "Cleanup DELETE failed";
            errorMsg = errorMsg ? `${errorMsg}; cleanup failed: ${cMsg}` : `Cleanup failed: ${cMsg}`;
          }
        }
      }
      const ok = inserted && readBackVerified && cleanedUp && !errorMsg;
      const durationMs = Date.now() - started;
      this.recordOrdersQueryLog({
        operation: "insert",
        table: "orders",
        query: "INSERT INTO orders (sanity check) -> SELECT read-back -> DELETE cleanup",
        durationMs,
        rowCount: ok ? 1 : 0,
        ok,
        error: errorMsg
      });
      return {
        ok,
        orderId,
        orderNumber,
        inserted,
        readBackVerified,
        cleanedUp,
        durationMs,
        checkedAt,
        error: errorMsg
      };
    });
  }
  getOrdersQueryLogs() {
    return [...this.ordersQueryLogs];
  }
  recordOrdersQueryLog(entry) {
    this.ordersQueryLogs.unshift({
      ...entry,
      id: `sql-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      executedAt: (/* @__PURE__ */ new Date()).toISOString()
    });
    if (this.ordersQueryLogs.length > 40) {
      this.ordersQueryLogs.length = 40;
    }
  }
  async inspectOrdersTableLive() {
    if (this.pgPool) {
      const tSchema = Date.now();
      let actualSqlColumns = [];
      try {
        const colSql = "SELECT column_name FROM information_schema.columns WHERE table_schema = 'public' AND table_name = 'orders' ORDER BY ordinal_position ASC";
        const colRes = await this.pgPool.query(colSql);
        actualSqlColumns = colRes.rows.map((r) => r.column_name);
        this.recordOrdersQueryLog({
          table: "orders",
          operation: "schema",
          query: colSql,
          durationMs: Date.now() - tSchema,
          rowCount: actualSqlColumns.length,
          ok: true,
          error: null
        });
      } catch (err) {
        const msg = err instanceof Error ? err.message : String(err);
        this.recordOrdersQueryLog({
          table: "orders",
          operation: "schema",
          query: "information_schema.columns(public.orders)",
          durationMs: Date.now() - tSchema,
          rowCount: 0,
          ok: false,
          error: msg
        });
      }
      const tOrders = Date.now();
      let rawOrders = [];
      try {
        const ordSql = "SELECT id, order_number, invoice_number, customer_id, uid, customer_name, customer_phone, customer_email, status, payment_method, payment_status, subtotal_paise, shipping_paise, total_paise, courier_name, awb, placed_at, updated_at, sort_order, payload_json FROM orders ORDER BY sort_order ASC";
        const ordRes = await this.pgPool.query(ordSql);
        rawOrders = ordRes.rows;
        this.recordOrdersQueryLog({
          table: "orders",
          operation: "select",
          query: ordSql,
          durationMs: Date.now() - tOrders,
          rowCount: rawOrders.length,
          ok: true,
          error: null
        });
      } catch (err) {
        const msg = err instanceof Error ? err.message : String(err);
        this.recordOrdersQueryLog({
          table: "orders",
          operation: "select",
          query: "SELECT * FROM orders ORDER BY sort_order ASC",
          durationMs: Date.now() - tOrders,
          rowCount: 0,
          ok: false,
          error: msg
        });
      }
      const tItems = Date.now();
      let rawOrderItems = [];
      try {
        const itemsSql = "SELECT id, order_id, variant_id, qty, sort_order, payload_json FROM order_items ORDER BY sort_order ASC";
        const itemsRes = await this.pgPool.query(itemsSql);
        rawOrderItems = itemsRes.rows;
        this.recordOrdersQueryLog({
          table: "order_items",
          operation: "select",
          query: itemsSql,
          durationMs: Date.now() - tItems,
          rowCount: rawOrderItems.length,
          ok: true,
          error: null
        });
      } catch (err) {
        const msg = err instanceof Error ? err.message : String(err);
        this.recordOrdersQueryLog({
          table: "order_items",
          operation: "select",
          query: "SELECT * FROM order_items ORDER BY sort_order ASC",
          durationMs: Date.now() - tItems,
          rowCount: 0,
          ok: false,
          error: msg
        });
      }
      const tRls = Date.now();
      let rlsPolicies = [];
      try {
        const rlsSql = "SELECT policyname, cmd, roles, qual FROM pg_policies WHERE schemaname = 'public' AND tablename = 'orders' ORDER BY policyname ASC";
        const rlsRes = await this.pgPool.query(rlsSql);
        rlsPolicies = rlsRes.rows.map((r) => ({
          policyName: r.policyname,
          cmd: r.cmd,
          roles: Array.isArray(r.roles) ? r.roles : String(r.roles || "").replace(/^\{|\}$/g, "").split(",").filter(Boolean),
          qual: r.qual || ""
        }));
        this.recordOrdersQueryLog({
          table: "orders",
          operation: "schema",
          query: rlsSql,
          durationMs: Date.now() - tRls,
          rowCount: rlsPolicies.length,
          ok: true,
          error: null
        });
      } catch (err) {
        const msg = err instanceof Error ? err.message : String(err);
        this.recordOrdersQueryLog({
          table: "orders",
          operation: "schema",
          query: "pg_policies(public.orders)",
          durationMs: Date.now() - tRls,
          rowCount: 0,
          ok: false,
          error: msg
        });
      }
      return {
        actualSqlColumns,
        rlsPolicies,
        rawOrders,
        rawOrderItems,
        queryLogs: this.getOrdersQueryLogs()
      };
    }
    if (this.sbClient) {
      const tOrders = Date.now();
      const { data: ordData, error: ordErr } = await this.sbClient.from("orders").select("*").order("sort_order", { ascending: true });
      const rawOrders = ordData || [];
      this.recordOrdersQueryLog({
        table: "orders",
        operation: "select",
        query: "supabase.from('orders').select('*').order('sort_order', { ascending: true })",
        durationMs: Date.now() - tOrders,
        rowCount: rawOrders.length,
        ok: !ordErr,
        error: ordErr ? ordErr.message : null
      });
      const tItems = Date.now();
      const { data: itemData, error: itemErr } = await this.sbClient.from("order_items").select("*").order("sort_order", { ascending: true });
      const rawOrderItems = itemData || [];
      this.recordOrdersQueryLog({
        table: "order_items",
        operation: "select",
        query: "supabase.from('order_items').select('*').order('sort_order', { ascending: true })",
        durationMs: Date.now() - tItems,
        rowCount: rawOrderItems.length,
        ok: !itemErr,
        error: itemErr ? itemErr.message : null
      });
      const actualSqlColumns = rawOrders[0] ? Object.keys(rawOrders[0]) : [];
      return {
        actualSqlColumns,
        rlsPolicies: [],
        rawOrders,
        rawOrderItems,
        queryLogs: this.getOrdersQueryLogs()
      };
    }
    return {
      actualSqlColumns: [],
      rlsPolicies: [],
      rawOrders: [],
      rawOrderItems: [],
      queryLogs: this.getOrdersQueryLogs()
    };
  }
  async loadFromPostgres() {
    if (!this.pgPool) return null;
    const countRes = await this.pgPool.query("SELECT COUNT(*)::text AS cnt FROM products");
    if (Number(countRes.rows[0]?.cnt || 0) === 0) return null;
    const q = async (sql, logTable) => {
      const started = Date.now();
      try {
        const res = await this.pgPool.query(sql);
        if (logTable) {
          this.recordOrdersQueryLog({
            table: logTable,
            operation: "select",
            query: sql,
            durationMs: Date.now() - started,
            rowCount: res.rows.length,
            ok: true,
            error: null
          });
        }
        return res.rows;
      } catch (err) {
        if (logTable) {
          this.recordOrdersQueryLog({
            table: logTable,
            operation: "select",
            query: sql,
            durationMs: Date.now() - started,
            rowCount: 0,
            ok: false,
            error: err instanceof Error ? err.message : String(err)
          });
        }
        throw err;
      }
    };
    const [
      products,
      product_variants,
      batches,
      customers,
      customer_carts,
      addresses,
      orders,
      order_items,
      stock_movements,
      stock_reservations,
      reviews,
      subscriptions,
      wholesale_enquiries,
      contact_enquiries,
      newsletter_subscribers,
      stock_alerts,
      staff_users,
      audit_logs,
      notifications,
      kv_store
    ] = await Promise.all([
      q("SELECT id, payload_json FROM products ORDER BY sort_order ASC"),
      q("SELECT id, product_id, payload_json FROM product_variants ORDER BY sort_order ASC"),
      q("SELECT payload_json FROM batches ORDER BY sort_order ASC"),
      q("SELECT payload_json FROM customers ORDER BY sort_order ASC"),
      q("SELECT payload_json FROM customer_carts ORDER BY sort_order ASC").catch(() => []),
      q("SELECT payload_json FROM addresses ORDER BY sort_order ASC"),
      q("SELECT id, order_number, invoice_number, customer_id, uid, customer_name, customer_phone, customer_email, status, payment_method, payment_status, subtotal_paise, shipping_paise, total_paise, courier_name, awb, placed_at, updated_at, sort_order, payload_json FROM orders ORDER BY placed_at DESC, sort_order ASC", "orders"),
      q("SELECT id, order_id, payload_json FROM order_items ORDER BY sort_order ASC", "order_items"),
      q("SELECT payload_json FROM stock_movements ORDER BY sort_order ASC"),
      q("SELECT payload_json FROM stock_reservations ORDER BY sort_order ASC"),
      q("SELECT payload_json FROM reviews ORDER BY sort_order ASC"),
      q("SELECT payload_json FROM subscriptions ORDER BY sort_order ASC"),
      q("SELECT payload_json FROM wholesale_enquiries ORDER BY sort_order ASC"),
      q("SELECT payload_json FROM contact_enquiries ORDER BY sort_order ASC"),
      q("SELECT phone, consent_at FROM newsletter_subscribers ORDER BY sort_order ASC"),
      q("SELECT id, variant_id, phone, created_at FROM stock_alerts ORDER BY sort_order ASC"),
      q("SELECT payload_json FROM staff_users ORDER BY sort_order ASC"),
      q("SELECT payload_json FROM audit_logs ORDER BY sort_order ASC"),
      q("SELECT payload_json FROM notifications ORDER BY sort_order ASC"),
      q("SELECT key, value_json FROM kv_store")
    ]);
    return reconstructAuraDatabaseFromRows({
      products,
      product_variants,
      batches,
      customers,
      customer_carts,
      addresses,
      orders,
      order_items,
      stock_movements,
      stock_reservations,
      reviews,
      subscriptions,
      wholesale_enquiries,
      contact_enquiries,
      newsletter_subscribers,
      stock_alerts,
      staff_users,
      audit_logs,
      notifications,
      kv_store
    });
  }
  async saveToPostgres(state) {
    if (!this.pgPool) return;
    const rows = buildNormalizedSqlRows(state);
    const client = await this.pgPool.connect();
    try {
      await client.query("BEGIN");
      const upsertRows = async (table, pkCol, list) => {
        if (list.length === 0) return;
        const cols = Object.keys(list[0]);
        const updateCols = cols.filter((c) => c !== pkCol);
        const onConflictSql = updateCols.length > 0 ? `ON CONFLICT (${pkCol}) DO UPDATE SET ${updateCols.map((c) => `${c} = EXCLUDED.${c}`).join(", ")}` : `ON CONFLICT (${pkCol}) DO NOTHING`;
        const chunkSize = 100;
        for (let offset = 0; offset < list.length; offset += chunkSize) {
          const chunk = list.slice(offset, offset + chunkSize);
          const values = [];
          const tuples = [];
          let paramIdx = 1;
          for (const row of chunk) {
            const placeholders = [];
            for (const c of cols) {
              const v = row[c];
              if (c === "payload_json" || c === "value_json") {
                values.push(JSON.stringify(v));
                placeholders.push(`$${paramIdx}::jsonb`);
              } else {
                values.push(v);
                placeholders.push(`$${paramIdx}`);
              }
              paramIdx += 1;
            }
            tuples.push(`(${placeholders.join(", ")})`);
          }
          await client.query(
            `INSERT INTO ${table} (${cols.join(", ")}) VALUES ${tuples.join(", ")} ${onConflictSql}`,
            values
          );
        }
      };
      await upsertRows("products", "id", rows.products);
      await upsertRows("product_variants", "id", rows.product_variants);
      await upsertRows("batches", "id", rows.batches);
      await upsertRows("customers", "id", rows.customers);
      await upsertRows("customer_carts", "customer_id", rows.customer_carts || []);
      await upsertRows("addresses", "id", rows.addresses);
      await upsertRows("orders", "id", rows.orders);
      await upsertRows("order_items", "id", rows.order_items);
      await upsertRows("stock_movements", "id", rows.stock_movements);
      await upsertRows("stock_reservations", "id", rows.stock_reservations);
      await upsertRows("reviews", "id", rows.reviews);
      await upsertRows("subscriptions", "id", rows.subscriptions);
      await upsertRows("wholesale_enquiries", "id", rows.wholesale_enquiries);
      await upsertRows("contact_enquiries", "id", rows.contact_enquiries);
      await upsertRows("newsletter_subscribers", "phone", rows.newsletter_subscribers);
      await upsertRows("stock_alerts", "id", rows.stock_alerts);
      await upsertRows("staff_users", "id", rows.staff_users);
      await upsertRows("audit_logs", "id", rows.audit_logs);
      await upsertRows("notifications", "id", rows.notifications);
      for (const kv of rows.kv_store) {
        await client.query(
          `INSERT INTO kv_store (key, value_json, updated_at) VALUES ($1, $2::jsonb, $3)
           ON CONFLICT (key) DO UPDATE SET value_json = EXCLUDED.value_json, updated_at = EXCLUDED.updated_at`,
          [kv.key, JSON.stringify(kv.value_json), kv.updated_at]
        );
      }
      await client.query("COMMIT");
    } catch (err) {
      await client.query("ROLLBACK").catch(() => {
      });
      throw err;
    } finally {
      client.release();
    }
  }
  async loadFromSupabaseApi() {
    if (!this.sbClient) return null;
    const sb = this.sbClient;
    const sel = async (table, orderBy) => {
      const query = orderBy ? sb.from(table).select("*").order(orderBy, { ascending: true }) : sb.from(table).select("*");
      const { data, error } = await query;
      if (error) throw new Error(`Supabase select ${table}: ${error.message}`);
      return data || [];
    };
    const products = await sel("products", "sort_order");
    if (products.length === 0) return null;
    const [
      product_variants,
      batches,
      customers,
      customer_carts,
      addresses,
      orders,
      order_items,
      stock_movements,
      stock_reservations,
      reviews,
      subscriptions,
      wholesale_enquiries,
      contact_enquiries,
      newsletter_subscribers,
      stock_alerts,
      staff_users,
      audit_logs,
      notifications,
      kv_store
    ] = await Promise.all([
      sel("product_variants", "sort_order"),
      sel("batches", "sort_order"),
      sel("customers", "sort_order"),
      sel("customer_carts", "sort_order").catch(() => []),
      sel("addresses", "sort_order"),
      sel("orders", "sort_order"),
      sel("order_items", "sort_order"),
      sel("stock_movements", "sort_order"),
      sel("stock_reservations", "sort_order"),
      sel("reviews", "sort_order"),
      sel("subscriptions", "sort_order"),
      sel("wholesale_enquiries", "sort_order"),
      sel("contact_enquiries", "sort_order"),
      sel("newsletter_subscribers", "sort_order"),
      sel("stock_alerts", "sort_order"),
      sel("staff_users", "sort_order"),
      sel("audit_logs", "sort_order"),
      sel("notifications", "sort_order"),
      sel("kv_store")
    ]);
    return reconstructAuraDatabaseFromRows({
      products,
      product_variants,
      batches,
      customers,
      customer_carts,
      addresses,
      orders,
      order_items,
      stock_movements,
      stock_reservations,
      reviews,
      subscriptions,
      wholesale_enquiries,
      contact_enquiries,
      newsletter_subscribers,
      stock_alerts,
      staff_users,
      audit_logs,
      notifications,
      kv_store
    });
  }
  async saveToSupabaseApi(state) {
    if (!this.sbClient) return;
    const sb = this.sbClient;
    const rows = buildNormalizedSqlRows(state);
    const upsertTable = async (table, pkCol, list) => {
      if (list.length === 0) return;
      const { error: insErr } = await sb.from(table).upsert(list, { onConflict: pkCol });
      if (insErr) throw new Error(`Supabase upsert ${table}: ${insErr.message}`);
    };
    await upsertTable("products", "id", rows.products);
    await upsertTable("product_variants", "id", rows.product_variants);
    await upsertTable("batches", "id", rows.batches);
    await upsertTable("customers", "id", rows.customers);
    await upsertTable("customer_carts", "customer_id", rows.customer_carts || []).catch(() => {
    });
    await upsertTable("addresses", "id", rows.addresses);
    await upsertTable("orders", "id", rows.orders);
    await upsertTable("order_items", "id", rows.order_items);
    await upsertTable("stock_movements", "id", rows.stock_movements);
    await upsertTable("stock_reservations", "id", rows.stock_reservations);
    await upsertTable("reviews", "id", rows.reviews);
    await upsertTable("subscriptions", "id", rows.subscriptions);
    await upsertTable("wholesale_enquiries", "id", rows.wholesale_enquiries);
    await upsertTable("contact_enquiries", "id", rows.contact_enquiries);
    await upsertTable("newsletter_subscribers", "phone", rows.newsletter_subscribers);
    await upsertTable("stock_alerts", "id", rows.stock_alerts);
    await upsertTable("staff_users", "id", rows.staff_users);
    await upsertTable("audit_logs", "id", rows.audit_logs);
    await upsertTable("notifications", "id", rows.notifications);
    const { error: kvErr } = await sb.from("kv_store").upsert(rows.kv_store, { onConflict: "key" });
    if (kvErr) throw new Error(`Supabase upsert kv_store: ${kvErr.message}`);
  }
};

// src/server/supabaseDiagnostics.ts
var LOCAL_OR_FALLBACK_MODES = /* @__PURE__ */ new Set([
  "sqlite_fallback",
  "sqlite",
  "local",
  "memory",
  "offline",
  "unavailable",
  "cache"
]);
function evaluateDatabaseInstance(params) {
  const normalizedMode = String(params.mode || "unavailable").trim().toLowerCase();
  const isLocalFallback = LOCAL_OR_FALLBACK_MODES.has(normalizedMode);
  const projectRef = params.projectRef ? params.projectRef.trim() : null;
  const expectedProjectRef = params.expectedProjectRef ? params.expectedProjectRef.trim() : projectRef;
  const databaseName = params.databaseName ? params.databaseName.trim() : null;
  const serverNowUtc = params.serverNowUtc || null;
  let isStaleCache = false;
  if (params.reachable && !isLocalFallback && serverNowUtc) {
    const parsedMs = Date.parse(serverNowUtc);
    if (!Number.isFinite(parsedMs) || Math.abs(Date.now() - parsedMs) > 5 * 60 * 1e3) {
      isStaleCache = true;
    }
  }
  const matchesExpectedRef = Boolean(projectRef) && (!expectedProjectRef || projectRef === expectedProjectRef);
  const isExpectedInstance = params.reachable && !isLocalFallback && matchesExpectedRef && !isStaleCache;
  let reason = "Connected to verified remote Supabase instance.";
  if (!params.reachable) {
    reason = "Supabase database instance is currently unreachable.";
  } else if (isLocalFallback) {
    reason = `App defaulted to local fallback mode (${normalizedMode}) instead of live Supabase.`;
  } else if (!projectRef) {
    reason = "Active Supabase project reference is missing.";
  } else if (expectedProjectRef && projectRef !== expectedProjectRef) {
    reason = `Connected to unexpected project (${projectRef}); expected ${expectedProjectRef}.`;
  } else if (isStaleCache) {
    reason = "Database heartbeat clock appears stale or out of sync.";
  }
  return {
    mode: normalizedMode,
    databaseName,
    projectRef,
    expectedProjectRef,
    isExpectedInstance,
    isLocalFallback,
    isStaleCache,
    serverNowUtc,
    reason
  };
}
function summarizeBackendHealth(report) {
  if (!report.reachable) return "unreachable";
  if (report.instance && (report.instance.isLocalFallback || !report.instance.isExpectedInstance || report.instance.isStaleCache)) {
    return "degraded";
  }
  if (report.apiHeartbeat && !report.apiHeartbeat.ok) return "degraded";
  if (report.ordersWriteCheck && !report.ordersWriteCheck.ok) return "degraded";
  if (report.cartSessionCheck && !report.cartSessionCheck.ok) return "degraded";
  return "reachable";
}
async function verifySupabaseConnectivityAndOrdersWrite(adapter, options = {}) {
  const checkedAt = (/* @__PURE__ */ new Date()).toISOString();
  let probe;
  try {
    probe = await adapter.pingConnectivity();
  } catch (err) {
    const msg = err instanceof Error ? err.message : "Supabase connectivity probe failed";
    const failedInstance = evaluateDatabaseInstance({
      mode: "unavailable",
      projectRef: null,
      expectedProjectRef: null,
      databaseName: null,
      serverNowUtc: null,
      reachable: false
    });
    return {
      health: "unreachable",
      reachable: false,
      mode: "unavailable",
      projectRef: null,
      latencyMs: 0,
      checkedAt,
      heartbeatSeq: options.heartbeatSeq,
      apiHeartbeat: null,
      instance: failedInstance,
      readCheck: { ok: false, latencyMs: 0, error: msg },
      ordersWriteCheck: options.cachedWriteResult || null,
      cartSessionCheck: options.cachedCartSessionResult || null,
      tableCounts: null,
      error: msg
    };
  }
  const instance = evaluateDatabaseInstance({
    mode: probe.mode,
    projectRef: probe.projectRef,
    expectedProjectRef: probe.expectedProjectRef ?? probe.projectRef,
    databaseName: probe.databaseName ?? null,
    serverNowUtc: probe.serverNowUtc ?? null,
    reachable: probe.reachable
  });
  let ordersWriteCheck = options.cachedWriteResult || null;
  if (options.includeWriteTest) {
    if (!probe.reachable) {
      ordersWriteCheck = {
        ok: false,
        orderId: "",
        orderNumber: "",
        inserted: false,
        readBackVerified: false,
        cleanedUp: false,
        durationMs: 0,
        checkedAt,
        error: probe.error || "Skipped orders sanity write because Supabase is unreachable."
      };
    } else {
      try {
        ordersWriteCheck = await adapter.runOrdersTableSanityWrite();
      } catch (err) {
        ordersWriteCheck = {
          ok: false,
          orderId: "",
          orderNumber: "",
          inserted: false,
          readBackVerified: false,
          cleanedUp: false,
          durationMs: 0,
          checkedAt,
          error: err instanceof Error ? err.message : "Orders table sanity write failed."
        };
      }
    }
  }
  let cartSessionCheck = options.cachedCartSessionResult || null;
  if (options.includeCartSessionTest) {
    if (!probe.reachable || !adapter.runAuthenticatedCartSessionDiagnostic) {
      cartSessionCheck = {
        ok: false,
        sessionIdMasked: "",
        customerId: "",
        table: "public.customer_carts",
        sessionCreated: false,
        sessionVerified: false,
        cartWritten: false,
        cartReadBackVerified: false,
        rehydratedAcrossSession: false,
        cleanedUp: false,
        writtenItemCount: 0,
        readBackItemCount: 0,
        durationMs: 0,
        checkedAt,
        error: probe.error || "Cart session persistence diagnostic is unavailable while Supabase is unreachable."
      };
    } else {
      try {
        cartSessionCheck = await adapter.runAuthenticatedCartSessionDiagnostic();
      } catch (err) {
        cartSessionCheck = {
          ok: false,
          sessionIdMasked: "",
          customerId: "",
          table: "public.customer_carts",
          sessionCreated: false,
          sessionVerified: false,
          cartWritten: false,
          cartReadBackVerified: false,
          rehydratedAcrossSession: false,
          cleanedUp: false,
          writtenItemCount: 0,
          readBackItemCount: 0,
          durationMs: 0,
          checkedAt,
          error: err instanceof Error ? err.message : "Authenticated cart session write failed."
        };
      }
    }
  }
  const apiHeartbeat = probe.apiHeartbeat ?? null;
  const health = summarizeBackendHealth({
    reachable: probe.reachable,
    instance,
    apiHeartbeat,
    ordersWriteCheck,
    cartSessionCheck
  });
  const derivedError = probe.error || (!instance.isExpectedInstance ? instance.reason : null) || (apiHeartbeat && !apiHeartbeat.ok ? apiHeartbeat.error : null) || (ordersWriteCheck && !ordersWriteCheck.ok ? ordersWriteCheck.error : null) || (cartSessionCheck && !cartSessionCheck.ok ? cartSessionCheck.error : null);
  return {
    health,
    reachable: probe.reachable,
    mode: probe.mode,
    projectRef: probe.projectRef,
    latencyMs: probe.latencyMs,
    checkedAt,
    heartbeatSeq: options.heartbeatSeq,
    apiHeartbeat,
    instance,
    readCheck: {
      ok: probe.reachable,
      latencyMs: probe.latencyMs,
      error: probe.error
    },
    ordersWriteCheck,
    cartSessionCheck,
    tableCounts: probe.tableCounts,
    error: derivedError
  };
}

// src/shared/ordersDiagnostics.ts
var EXPECTED_ORDERS_SQL_COLUMNS = [
  "id",
  "order_number",
  "invoice_number",
  "customer_id",
  "uid",
  "customer_name",
  "customer_phone",
  "customer_email",
  "status",
  "payment_method",
  "payment_status",
  "subtotal_paise",
  "shipping_paise",
  "total_paise",
  "courier_name",
  "awb",
  "placed_at",
  "updated_at",
  "sort_order",
  "payload_json"
];
var EXPECTED_ORDER_ENTITY_FIELDS = [
  "id",
  "orderNumber",
  "invoiceNumber",
  "customerId",
  "customerName",
  "customerPhone",
  "address",
  "status",
  "totalPaise",
  "items",
  "events",
  "packingChecklist",
  "placedAt",
  "updatedAt"
];
function runAdminOrdersDiagnostic(input) {
  const ordersQueryLogs = (input.queryLogs || []).filter(
    (entry) => entry.table === "orders" || entry.table === "order_items"
  );
  const failedLogs = ordersQueryLogs.filter((entry) => !entry.ok);
  const expectedSql = [...EXPECTED_ORDERS_SQL_COLUMNS];
  const actualSql = Array.from(new Set(input.actualSqlColumns || []));
  const missingSqlColumns = expectedSql.filter((col) => !actualSql.includes(col));
  const unexpectedSqlColumns = actualSql.filter((col) => !expectedSql.includes(col));
  const expectedEntityFields = [...EXPECTED_ORDER_ENTITY_FIELDS];
  const missingEntityFieldsByOrder = [];
  const rowAnomalies = [];
  for (const rawRow of input.apiOrders || []) {
    const row = rawRow;
    const orderId = String(row.id || "(missing id)");
    const orderNumber = String(row.orderNumber || row.order_number || orderId);
    const missingFields = expectedEntityFields.filter((field) => row[field] === void 0 || row[field] === null);
    const hasSnakeCaseMismatch = Boolean(
      "order_number" in row && !("orderNumber" in row) || "total_paise" in row && !("totalPaise" in row) || "customer_name" in row && !("customerName" in row)
    );
    if (missingFields.length > 0 || hasSnakeCaseMismatch) {
      missingEntityFieldsByOrder.push({
        orderId,
        orderNumber,
        missingFields,
        hasSnakeCaseMismatch
      });
    }
    const items = Array.isArray(row.items) ? row.items : [];
    const totalPaise = Number(row.totalPaise ?? 0);
    if (items.length === 0) {
      rowAnomalies.push({
        orderId,
        orderNumber,
        severity: "warning",
        issue: "Order has 0 linked rows in order_items (empty line items)."
      });
    }
    if (totalPaise <= 0) {
      rowAnomalies.push({
        orderId,
        orderNumber,
        severity: "warning",
        issue: `Order totalPaise is ${totalPaise} (\u20B90).`
      });
    }
    if (!row.address || typeof row.address !== "object") {
      rowAnomalies.push({
        orderId,
        orderNumber,
        severity: "error",
        issue: "Order is missing a structured address object."
      });
    }
  }
  const findings = [];
  if (!input.supabaseConnected) {
    findings.push({
      code: "SUPABASE_NOT_CONNECTED",
      severity: "error",
      title: "Supabase client is not connected",
      detail: input.supabaseLastError ? `Running in ${input.databaseMode} fallback mode. Last Supabase error: ${input.supabaseLastError}` : `Running in ${input.databaseMode} fallback mode. Configure SUPABASE_DB_URL or SUPABASE_SERVICE_ROLE_KEY.`
    });
  } else {
    findings.push({
      code: "SUPABASE_CONNECTED",
      severity: "ok",
      title: `Connected via ${input.databaseMode}`,
      detail: `Supabase returned ${input.rawSupabaseOrderRows.length} rows from public.orders and ${input.rawSupabaseOrderItemRows.length} rows from public.order_items.`
    });
  }
  if (failedLogs.length > 0) {
    findings.push({
      code: "ORDERS_QUERY_ERRORS",
      severity: "error",
      title: `${failedLogs.length} Supabase query error(s) on orders table`,
      detail: failedLogs.slice(0, 3).map((l) => `${l.table}.${l.operation}: ${l.error || "Unknown error"}`).join(" | ")
    });
  } else {
    findings.push({
      code: "ORDERS_QUERY_LOGS_OK",
      severity: "ok",
      title: `${ordersQueryLogs.length} Supabase orders query log(s) healthy`,
      detail: ordersQueryLogs.length > 0 ? `Latest query (${ordersQueryLogs[0].table}.${ordersQueryLogs[0].operation}) returned ${ordersQueryLogs[0].rowCount} row(s) in ${ordersQueryLogs[0].durationMs}ms.` : "No orders queries recorded yet in this process."
    });
  }
  if (actualSql.length > 0 && missingSqlColumns.length > 0) {
    findings.push({
      code: "SQL_SCHEMA_MISMATCH",
      severity: "error",
      title: `Supabase public.orders table is missing ${missingSqlColumns.length} expected column(s)`,
      detail: `Missing columns: ${missingSqlColumns.join(", ")}. Re-run supabase/schema.sql to align the schema.`
    });
  } else if (actualSql.length > 0) {
    findings.push({
      code: "SQL_SCHEMA_MATCH",
      severity: "ok",
      title: `Supabase public.orders SQL schema matches expected ${expectedSql.length} columns`,
      detail: `Verified all expected columns (${expectedSql.length}/${expectedSql.length}) on public.orders.`
    });
  }
  const rlsPolicies = input.rlsPolicies || [];
  if (input.supabaseConnected && input.rlsPolicies !== void 0) {
    const hasAdminSelectPolicy = rlsPolicies.some(
      (p) => (p.cmd === "SELECT" || p.cmd === "ALL") && (p.policyName.toLowerCase().includes("admin") || p.roles.includes("service_role") || p.roles.includes("authenticated"))
    );
    if (hasAdminSelectPolicy) {
      findings.push({
        code: "RLS_ADMIN_SELECT_OK",
        severity: "ok",
        title: `Supabase RLS policies verified on public.orders (${rlsPolicies.length} active)`,
        detail: `Policies: ${rlsPolicies.map((p) => `${p.policyName} (${p.cmd})`).join(", ")}.`
      });
    } else {
      findings.push({
        code: "RLS_MISSING_ADMIN_SELECT_POLICY",
        severity: "error",
        title: "Missing Admin SELECT RLS policy on public.orders",
        detail: "RLS is enabled on public.orders without an Admin SELECT policy, which causes empty queries in production."
      });
    }
  }
  const snakeMismatchCount = missingEntityFieldsByOrder.filter((m) => m.hasSnakeCaseMismatch).length;
  if (snakeMismatchCount > 0) {
    findings.push({
      code: "ENTITY_CASING_MISMATCH",
      severity: "error",
      title: "Raw snake_case Supabase columns returned without camelCase hydration",
      detail: `${snakeMismatchCount} order row(s) contain raw SQL keys (order_number/total_paise) instead of hydrated Order fields (orderNumber/totalPaise).`
    });
  } else if (missingEntityFieldsByOrder.length > 0) {
    findings.push({
      code: "ENTITY_FIELDS_MISSING",
      severity: "warning",
      title: `${missingEntityFieldsByOrder.length} order(s) have incomplete entity fields`,
      detail: missingEntityFieldsByOrder.map((m) => `${m.orderNumber}: missing ${m.missingFields.join(", ")}`).join(" | ")
    });
  }
  if (input.activeFilters.staffRole === "Content editor") {
    findings.push({
      code: "RBAC_ROLE_HIDES_ORDERS",
      severity: "error",
      title: 'Current Admin role ("Content editor") has no Orders permission',
      detail: "Switch the top Staff Role dropdown to Owner, Manager, or Packing to view orders."
    });
  } else if (input.rawSupabaseOrderRows.length > 0 && input.apiOrders.length === 0) {
    findings.push({
      code: "HYDRATION_DROPPED_ORDERS",
      severity: "error",
      title: "Supabase has orders rows, but the API returned 0 orders",
      detail: `Supabase public.orders has ${input.rawSupabaseOrderRows.length} row(s) while API returned 0. Check payload_json hydration or RBAC headers.`
    });
  } else if (input.apiOrders.length > 0 && input.activeFilters.visibleOrdersCount === 0) {
    findings.push({
      code: "UI_FILTER_HIDES_ORDERS",
      severity: "warning",
      title: "Orders exist in Supabase, but active UI filters hide them",
      detail: `API returned ${input.apiOrders.length} order(s), but statusTab="${input.activeFilters.statusTab}" and search="${input.activeFilters.searchQuery}" filtered visible rows to 0.`
    });
  } else if (input.rawSupabaseOrderRows.length === 0) {
    findings.push({
      code: "DATABASE_EMPTY",
      severity: "warning",
      title: "Supabase public.orders table currently has 0 rows",
      detail: "Place a storefront checkout order or create a Manual Phone/WhatsApp order to populate orders."
    });
  }
  if (rowAnomalies.length > 0) {
    findings.push({
      code: "ORDER_DATA_ANOMALIES",
      severity: "warning",
      title: `${rowAnomalies.length} order data anomaly(ies) detected`,
      detail: rowAnomalies.map((a) => `${a.orderNumber}: ${a.issue}`).join(" | ")
    });
  }
  const hasError = findings.some((f) => f.severity === "error");
  const hasWarning = findings.some((f) => f.severity === "warning");
  const status = hasError ? "error" : hasWarning ? "warning" : "healthy";
  const summary = hasError ? `Found blocking issue(s) affecting Admin orders (${findings.filter((f) => f.severity === "error").map((f) => f.code).join(", ")}).` : hasWarning ? `Supabase orders connection & schema are valid (${input.rawSupabaseOrderRows.length} DB rows, ${input.activeFilters.visibleOrdersCount} shown), with ${findings.filter((f) => f.severity === "warning").length} warning(s).` : `All checks passed: ${input.rawSupabaseOrderRows.length} Supabase orders match expected schema and ${input.activeFilters.visibleOrdersCount} are visible in Admin.`;
  return {
    checkedAt: (/* @__PURE__ */ new Date()).toISOString(),
    status,
    summary,
    counts: {
      supabaseOrdersTableRows: input.rawSupabaseOrderRows.length,
      supabaseOrderItemsRows: input.rawSupabaseOrderItemRows.length,
      apiOrdersReturned: input.apiOrders.length,
      uiVisibleOrders: input.activeFilters.visibleOrdersCount,
      ordersQueryLogsCount: ordersQueryLogs.length,
      failedOrdersQueries: failedLogs.length
    },
    schemaComparison: {
      expectedSqlColumns: expectedSql,
      actualSqlColumns: actualSql,
      missingSqlColumns,
      unexpectedSqlColumns,
      expectedEntityFields,
      missingEntityFieldsByOrder
    },
    rlsPolicies,
    rowAnomalies,
    findings,
    ordersQueryLogs
  };
}

// src/shared/orderStatusBadge.ts
var PENDING_STATUSES = /* @__PURE__ */ new Set(["pending", "pending_payment", "cod_pending_otp"]);
var PROCESSING_STATUSES = /* @__PURE__ */ new Set(["processing", "confirmed", "packed"]);
var SHIPPED_STATUSES = /* @__PURE__ */ new Set(["shipped", "out_for_delivery"]);
var DELIVERED_STATUSES = /* @__PURE__ */ new Set(["delivered"]);
var EXCEPTION_STATUSES = /* @__PURE__ */ new Set([
  "failed_delivery",
  "rto",
  "rto_received",
  "return_requested",
  "returned",
  "refunded"
]);
var CANCELLED_STATUSES = /* @__PURE__ */ new Set(["cancelled"]);
function matchesOrderStatusFilter(status, filterKey) {
  const key = String(filterKey || "all").trim().toLowerCase();
  if (key === "all" || !key) return true;
  const normalized = String(status || "").trim().toLowerCase();
  if (normalized === key) return true;
  if (key === "pending") return PENDING_STATUSES.has(normalized);
  if (key === "processing") return PROCESSING_STATUSES.has(normalized);
  if (key === "shipped") return SHIPPED_STATUSES.has(normalized);
  if (key === "delivered") return DELIVERED_STATUSES.has(normalized);
  if (key === "failed_delivery" || key === "exception") return EXCEPTION_STATUSES.has(normalized);
  if (key === "cancelled") return CANCELLED_STATUSES.has(normalized);
  return false;
}

// src/shared/checkoutVerification.ts
function verifyCheckoutInventoryAndPricing(input) {
  const verifiedAt = input.verifiedAt || (/* @__PURE__ */ new Date()).toISOString();
  const databaseMode = input.databaseMode || "supabase_postgres";
  const lines = Array.isArray(input.lines) ? input.lines : [];
  const items = [];
  const issues = [];
  if (lines.length === 0) {
    issues.push({
      code: "EMPTY_CART",
      severity: "error",
      message: "Your cart is empty. Add at least one product before submitting an order."
    });
    return {
      ok: false,
      canSubmit: false,
      verifiedAt,
      databaseMode,
      items,
      issues,
      priceChanged: false,
      priceDeltaPaise: 0,
      summary: "Cart is empty \u2014 cannot verify checkout."
    };
  }
  const ownReservedByVariant = /* @__PURE__ */ new Map();
  if (input.reservationId && Array.isArray(input.reservations)) {
    const activeResv = input.reservations.find(
      (r) => r.id === input.reservationId && r.status === "active"
    );
    if (activeResv) {
      for (const ri of activeResv.items || []) {
        ownReservedByVariant.set(
          ri.variantId,
          (ownReservedByVariant.get(ri.variantId) || 0) + Number(ri.qty || 0)
        );
      }
    }
  }
  const requestedByVariant = /* @__PURE__ */ new Map();
  for (const line of lines) {
    const qty = Math.max(1, Math.floor(Number(line.qty || 0)));
    const existing = requestedByVariant.get(line.variantId);
    if (existing) {
      existing.qty += qty;
    } else {
      requestedByVariant.set(line.variantId, {
        productId: line.productId,
        variantId: line.variantId,
        qty
      });
    }
  }
  for (const line of requestedByVariant.values()) {
    const product = input.products.find((p) => p.id === line.productId);
    const variant = product?.variants.find((v) => v.id === line.variantId);
    if (!product || !variant || product.status !== "live" || variant.isActive === false) {
      const msg = product ? `${product.nameEn}${variant ? ` (${variant.sizeLabel})` : ""} is currently unavailable.` : `Item (${line.variantId}) is no longer available in the catalog.`;
      items.push({
        productId: line.productId,
        variantId: line.variantId,
        productName: product?.nameEn || "Unavailable Product",
        sizeLabel: variant?.sizeLabel || "-",
        requestedQty: line.qty,
        liveOnHand: 0,
        reservedByOthers: 0,
        liveFefoBatchQty: 0,
        availableToOrder: 0,
        unitPricePaise: variant?.pricePaise || 0,
        lineTotalPaise: 0,
        allocatedBatches: [],
        status: "unavailable",
        message: msg
      });
      issues.push({
        code: "PRODUCT_UNAVAILABLE",
        severity: "error",
        variantId: line.variantId,
        requested: line.qty,
        available: 0,
        message: msg
      });
      continue;
    }
    const liveOnHand = Math.max(0, Number(variant.onHand || 0));
    const ownHeld = ownReservedByVariant.get(variant.id) || 0;
    const reservedByOthers = Math.max(0, Number(variant.reserved || 0) - ownHeld);
    const liveFefoBatchQty = input.batches.filter((b) => b.variantId === variant.id && b.status !== "exhausted").reduce((sum, b) => sum + Math.max(0, Number(b.qtyAvailable || 0)), 0);
    const fefo = allocateBatchesFEFO(input.batches, variant.id, line.qty);
    const variantNetAvailable = Math.max(0, liveOnHand - reservedByOthers);
    const availableToOrder = Math.min(variantNetAvailable, fefo.ok ? liveFefoBatchQty : fefo.available);
    const lineTotalPaise = variant.pricePaise * line.qty;
    if (availableToOrder < line.qty || !fefo.ok) {
      const msg = availableToOrder <= 0 ? `${product.nameEn} (${variant.sizeLabel}) just sold out in live inventory.` : `Only ${availableToOrder} left for ${product.nameEn} (${variant.sizeLabel}), but ${line.qty} requested.`;
      items.push({
        productId: product.id,
        variantId: variant.id,
        productName: product.nameEn,
        sizeLabel: variant.sizeLabel,
        requestedQty: line.qty,
        liveOnHand,
        reservedByOthers,
        liveFefoBatchQty,
        availableToOrder,
        unitPricePaise: variant.pricePaise,
        lineTotalPaise,
        allocatedBatches: [],
        status: "insufficient_stock",
        message: msg
      });
      issues.push({
        code: "INSUFFICIENT_STOCK",
        severity: "error",
        variantId: variant.id,
        requested: line.qty,
        available: availableToOrder,
        message: msg
      });
      continue;
    }
    const allocatedBatches = fefo.allocations.map((a) => a.batchNumber);
    const remainingAfterOrder = availableToOrder - line.qty;
    const isLow = remainingAfterOrder <= Math.max(2, Number(variant.minLevel || 0) > 0 ? 3 : 2);
    items.push({
      productId: product.id,
      variantId: variant.id,
      productName: product.nameEn,
      sizeLabel: variant.sizeLabel,
      requestedQty: line.qty,
      liveOnHand,
      reservedByOthers,
      liveFefoBatchQty,
      availableToOrder,
      unitPricePaise: variant.pricePaise,
      lineTotalPaise,
      allocatedBatches,
      status: isLow ? "low_stock" : "ok",
      message: isLow ? `Verified live (${availableToOrder} left \xB7 Batch ${allocatedBatches.join(", ")})` : `In stock (${availableToOrder} available \xB7 Batch ${allocatedBatches.join(", ")})`
    });
  }
  let priceChanged = false;
  let priceDeltaPaise = 0;
  if (typeof input.clientTotalPaise === "number" && typeof input.serverTotalPaise === "number" && input.clientTotalPaise !== input.serverTotalPaise) {
    priceChanged = true;
    priceDeltaPaise = input.serverTotalPaise - input.clientTotalPaise;
    const dir = priceDeltaPaise > 0 ? "increased" : "decreased";
    const rupees = (Math.abs(priceDeltaPaise) / 100).toFixed(2);
    issues.push({
      code: "PRICE_CHANGED",
      severity: "warning",
      message: `Live order total ${dir} by \u20B9${rupees} after recalculating with latest database pricing & shipping.`
    });
  }
  const hasBlockingError = issues.some((i) => i.severity === "error");
  const ok = !hasBlockingError;
  const summary = hasBlockingError ? issues.filter((i) => i.severity === "error").map((i) => i.message).join(" ") : priceChanged ? `All ${items.length} item(s) verified in live stock, and totals were updated to the latest server price.` : `All ${items.length} item(s) verified against live ${databaseMode} inventory.`;
  return {
    ok,
    canSubmit: ok,
    verifiedAt,
    databaseMode,
    items,
    issues,
    priceChanged,
    priceDeltaPaise,
    summary
  };
}

// src/shared/maduraiInvoice.ts
function escapeHtml(value) {
  return String(value ?? "").replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;").replace(/'/g, "&#39;");
}
var ONES = [
  "",
  "One",
  "Two",
  "Three",
  "Four",
  "Five",
  "Six",
  "Seven",
  "Eight",
  "Nine",
  "Ten",
  "Eleven",
  "Twelve",
  "Thirteen",
  "Fourteen",
  "Fifteen",
  "Sixteen",
  "Seventeen",
  "Eighteen",
  "Nineteen"
];
var TENS = ["", "", "Twenty", "Thirty", "Forty", "Fifty", "Sixty", "Seventy", "Eighty", "Ninety"];
function twoDigitWords(n) {
  if (n === 0) return "";
  if (n < 20) return ONES[n];
  const t = Math.floor(n / 10);
  const o = n % 10;
  return o ? `${TENS[t]} ${ONES[o]}` : TENS[t];
}
function threeDigitWords(n) {
  const h = Math.floor(n / 100);
  const rem = n % 100;
  if (h && rem) return `${ONES[h]} Hundred and ${twoDigitWords(rem)}`;
  if (h) return `${ONES[h]} Hundred`;
  return twoDigitWords(rem);
}
function amountToIndianWords(paise) {
  const safe = Math.max(0, Math.round(Number(paise) || 0));
  const rupees = Math.floor(safe / 100);
  const remPaise = safe % 100;
  if (rupees === 0 && remPaise === 0) {
    return "Rupees Zero Only";
  }
  const parts = [];
  const crore = Math.floor(rupees / 1e7);
  const lakh = Math.floor(rupees % 1e7 / 1e5);
  const thousand = Math.floor(rupees % 1e5 / 1e3);
  const hundred = rupees % 1e3;
  if (crore) parts.push(`${twoDigitWords(crore) || threeDigitWords(crore)} Crore`);
  if (lakh) parts.push(`${twoDigitWords(lakh)} Lakh`);
  if (thousand) parts.push(`${twoDigitWords(thousand)} Thousand`);
  if (hundred) parts.push(threeDigitWords(hundred));
  const rupeeStr = parts.length > 0 ? `Rupees ${parts.join(" ")}` : "Rupees Zero";
  if (remPaise > 0) {
    return `${rupeeStr} and ${twoDigitWords(remPaise)} Paise Only`;
  }
  return `${rupeeStr} Only`;
}
function renderMaduraiHeritageInvoiceHtml({
  order,
  settings,
  invoiceUrl,
  whatsappShareUrl
}) {
  const safeBiz = escapeHtml(settings.businessName || "Aura Chekku Oil Mill");
  const safeLegal = escapeHtml(settings.legalName || "Aura Chekku Oil Mill");
  const safeAddr = escapeHtml(settings.address || "Madurai, Tamil Nadu");
  const safeGstin = escapeHtml(settings.gstin || "");
  const safeFssai = escapeHtml(settings.fssaiNumber || "");
  const safePhone = escapeHtml(settings.supportPhone || settings.supportWhatsapp || "");
  const safeInvNo = escapeHtml(order.invoiceNumber);
  const safeOrdNo = escapeHtml(order.orderNumber);
  const placedDate = new Date(order.placedAt || Date.now()).toLocaleDateString("en-IN", {
    day: "2-digit",
    month: "short",
    year: "numeric"
  });
  const safeCustName = escapeHtml(order.customerName);
  const safeCustPhone = escapeHtml(order.customerPhone);
  const safeCustEmail = escapeHtml(order.customerEmail || "");
  const safeAddress = escapeHtml(
    [order.address?.line1, order.address?.city, order.address?.state].filter(Boolean).join(", ") + (order.address?.pincode ? ` - ${order.address.pincode}` : "")
  );
  const totalDiscountPaise = (order.comboDiscountPaise || 0) + (order.couponDiscountPaise || 0) + (order.walletUsedPaise || 0) + (order.pointsDiscountPaise || 0);
  const isTamilNadu = !order.address?.state || /tamil\s*nadu/i.test(order.address.state);
  const halfTaxPaise = Math.round((order.taxPaise || 0) / 2);
  const otherHalfTaxPaise = Math.max(0, (order.taxPaise || 0) - halfTaxPaise);
  const amountWords = escapeHtml(amountToIndianWords(order.totalPaise));
  const giftOrNoteRaw = (order.giftMessage || "").trim();
  const hasMalliGift = /malli gift|மதுரை மல்லி/i.test(giftOrNoteRaw);
  const itemRowsHtml = order.items.map((item, idx) => {
    const lineTotal = item.unitPricePaise * item.qty;
    return `
        <tr>
          <td class="idx-col">${idx + 1}</td>
          <td class="item-col">
            <div class="item-name">${escapeHtml(item.nameEn)}</div>
            <div class="item-sub">${item.nameTa ? `${escapeHtml(item.nameTa)} \xB7 ` : ""}${escapeHtml(item.sizeLabel)}</div>
          </td>
          <td class="mono-col">${escapeHtml(item.hsnCode || "1513")}</td>
          <td class="mono-col">${escapeHtml(item.batchNumber || "FRESH")}</td>
          <td class="num-col">${item.qty}</td>
          <td class="num-col">${escapeHtml(formatINR(item.unitPricePaise))}</td>
          <td class="num-col">${item.gstPercent}%</td>
          <td class="num-col amount-cell">${escapeHtml(formatINR(lineTotal))}</td>
        </tr>`;
  }).join("");
  const safeInvoiceUrlAttr = escapeHtml(invoiceUrl || "");
  const safeWhatsappHref = whatsappShareUrl ? escapeHtml(whatsappShareUrl) : "";
  return `<!doctype html>
<html lang="en">
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1" />
  <title>Madurai Heritage Tax Invoice ${safeInvNo} \xB7 ${safeBiz}</title>
  <style>
    :root {
      --temple-vermilion: #C8332B;
      --temple-crimson: #931F2D;
      --marigold: #F2A900;
      --turmeric: #FBD35B;
      --peacock-teal: #0D736B;
      --parrot-emerald: #178A47;
      --royal-indigo: #1D3B82;
      --lotus-pink: #D83E84;
      --malli-cream: #FFFDF6;
      --sandal-parchment: #FFF6E0;
      --ink: #221912;
      --muted: #5C4430;
    }

    * { box-sizing: border-box; }
    html, body {
      margin: 0;
      padding: 0;
      background: linear-gradient(135deg, #FBF0D9 0%, #F7E1BE 45%, #F0D9C8 100%);
      color: var(--ink);
      font-family: 'Segoe UI', system-ui, -apple-system, 'Noto Sans Tamil', sans-serif;
      -webkit-print-color-adjust: exact;
      print-color-adjust: exact;
    }

    .toolbar {
      max-width: 860px;
      margin: 18px auto 12px;
      padding: 12px 18px;
      border-radius: 16px;
      background: linear-gradient(90deg, #164935 0%, #0D736B 55%, #1D3B82 100%);
      color: #FFFDF6;
      display: flex;
      flex-wrap: wrap;
      align-items: center;
      justify-content: space-between;
      gap: 10px;
      box-shadow: 0 10px 26px rgba(29, 27, 22, 0.16);
    }

    .toolbar-title {
      font-weight: 700;
      font-size: 13px;
      letter-spacing: 0.02em;
    }

    .toolbar-actions {
      display: flex;
      flex-wrap: wrap;
      gap: 8px;
    }

    .tb-btn {
      appearance: none;
      border: none;
      border-radius: 999px;
      padding: 9px 16px;
      font-size: 12px;
      font-weight: 700;
      cursor: pointer;
      text-decoration: none;
      display: inline-flex;
      align-items: center;
      gap: 6px;
      transition: transform 0.12s ease, opacity 0.12s ease;
    }

    .tb-btn:hover { transform: translateY(-1px); }
    .tb-btn-gold { background: #F2A900; color: #1D1B16; }
    .tb-btn-wa { background: #25D366; color: #0B2E19; }
    .tb-btn-ghost { background: rgba(255,253,246,0.18); color: #FFFDF6; border: 1px solid rgba(255,253,246,0.35); }

    .invoice-shell {
      max-width: 860px;
      margin: 0 auto 32px;
      padding: 12px;
      border-radius: 26px;
      background: linear-gradient(135deg, #C8332B 0%, #F2A900 28%, #0D736B 55%, #D83E84 80%, #1D3B82 100%);
      box-shadow: 0 22px 54px rgba(75, 46, 26, 0.22);
    }

    .invoice-card {
      background: var(--malli-cream);
      border-radius: 18px;
      border: 3px double #C98A00;
      overflow: hidden;
      position: relative;
    }

    /* Kanjeevaram temple border ribbon */
    .zari-ribbon {
      height: 10px;
      background: repeating-linear-gradient(
        90deg,
        #C8332B 0 18px,
        #F2A900 18px 32px,
        #0D736B 32px 50px,
        #D83E84 50px 64px,
        #1D3B82 64px 82px,
        #FBD35B 82px 94px
      );
    }

    /* Hero Temple + Parrots + Malli Banner */
    .madurai-hero {
      background: linear-gradient(180deg, #FFF0C4 0%, #FFE4B5 38%, #FFF7E4 100%);
      border-bottom: 2px solid #E8B84B;
      padding: 14px 22px 10px;
      position: relative;
    }

    .auspicious-line {
      text-align: center;
      font-size: 12px;
      font-weight: 800;
      letter-spacing: 0.06em;
      color: var(--temple-crimson);
      margin-bottom: 4px;
    }

    .hero-artwork {
      width: 100%;
      display: block;
      max-height: 205px;
    }

    .brand-bar {
      display: flex;
      flex-wrap: wrap;
      justify-content: space-between;
      align-items: flex-start;
      gap: 16px;
      padding: 16px 26px;
      background: linear-gradient(90deg, rgba(255, 245, 214, 0.9) 0%, rgba(255, 253, 246, 1) 50%, rgba(231, 248, 243, 0.9) 100%);
      border-bottom: 1.5px dashed #D8A22E;
    }

    .brand-left h1 {
      margin: 0;
      font-size: 23px;
      font-weight: 900;
      color: #164935;
      letter-spacing: -0.01em;
    }

    .brand-ta {
      font-size: 13px;
      font-weight: 700;
      color: var(--temple-vermilion);
      margin-top: 2px;
    }

    .brand-meta {
      margin: 6px 0 0;
      font-size: 12px;
      line-height: 1.5;
      color: var(--muted);
    }

    .inv-badge-box {
      text-align: right;
      background: linear-gradient(135deg, #931F2D 0%, #C8332B 60%, #E05E22 100%);
      color: #FFFDF6;
      padding: 12px 18px;
      border-radius: 14px;
      border: 2px solid #FBD35B;
      min-width: 225px;
    }

    .inv-badge-label {
      font-size: 10px;
      letter-spacing: 0.14em;
      text-transform: uppercase;
      color: #FBD35B;
      font-weight: 800;
    }

    .inv-badge-no {
      font-size: 18px;
      font-weight: 900;
      font-family: ui-monospace, SFMono-Regular, Menlo, monospace;
      margin: 2px 0 6px;
    }

    .inv-badge-meta {
      font-size: 11px;
      opacity: 0.95;
      line-height: 1.45;
    }

    .content-body {
      padding: 18px 26px 22px;
    }

    .info-grid {
      display: grid;
      grid-template-columns: 1.35fr 1fr;
      gap: 14px;
      margin-bottom: 18px;
    }

    .info-box {
      border-radius: 14px;
      padding: 13px 15px;
      border: 1.5px solid #E6C77E;
      background: #FFFBF0;
    }

    .info-box.teal {
      background: #F0FAF7;
      border-color: #93D2C5;
    }

    .info-kicker {
      font-size: 10px;
      font-weight: 800;
      text-transform: uppercase;
      letter-spacing: 0.1em;
      color: var(--temple-crimson);
      margin-bottom: 5px;
    }

    .info-box.teal .info-kicker {
      color: var(--peacock-teal);
    }

    .info-strong {
      font-size: 15px;
      font-weight: 800;
      color: var(--ink);
    }

    .info-text {
      font-size: 12px;
      line-height: 1.5;
      color: var(--muted);
      margin-top: 3px;
    }

    .malli-gift-banner {
      margin-bottom: 16px;
      padding: 11px 16px;
      border-radius: 14px;
      background: linear-gradient(90deg, #FFF1F7 0%, #FFF8E1 52%, #E9FBF2 100%);
      border: 1.5px solid #E58BB5;
      display: flex;
      align-items: center;
      gap: 10px;
      font-size: 12.5px;
      color: #4A1931;
    }

    table.items-table {
      width: 100%;
      border-collapse: collapse;
      border-radius: 14px;
      overflow: hidden;
      border: 1.5px solid #D9B052;
      font-size: 12.5px;
    }

    table.items-table thead tr {
      background: linear-gradient(90deg, #164935 0%, #0D736B 55%, #1D3B82 100%);
      color: #FFFDF6;
    }

    table.items-table th {
      padding: 10px 9px;
      text-align: left;
      font-size: 11px;
      font-weight: 800;
      text-transform: uppercase;
      letter-spacing: 0.05em;
    }

    table.items-table td {
      padding: 10px 9px;
      border-bottom: 1px solid #EFE0B8;
      vertical-align: top;
    }

    table.items-table tbody tr:nth-child(even) {
      background: #FFF9EA;
    }

    .item-name { font-weight: 700; color: var(--ink); }
    .item-sub { font-size: 11px; color: var(--muted); margin-top: 2px; }
    .mono-col { font-family: ui-monospace, SFMono-Regular, Menlo, monospace; font-size: 11.5px; color: #3D2D1F; }
    .idx-col { text-align: center !important; font-variant-numeric: tabular-nums; }
    .num-col { text-align: right; font-variant-numeric: tabular-nums; white-space: nowrap; }
    .amount-cell { font-weight: 800; color: #164935; }

    .summary-row {
      display: grid;
      grid-template-columns: 1.15fr 1fr;
      gap: 18px;
      margin-top: 18px;
      align-items: stretch;
    }

    .words-and-seal {
      display: flex;
      flex-direction: column;
      justify-content: space-between;
      gap: 12px;
      background: linear-gradient(135deg, #FFF7E0 0%, #FDF2F8 100%);
      border: 1.5px solid #E5B95B;
      border-radius: 16px;
      padding: 14px 16px;
    }

    .words-title {
      font-size: 10px;
      font-weight: 800;
      text-transform: uppercase;
      letter-spacing: 0.1em;
      color: var(--temple-crimson);
    }

    .words-val {
      font-size: 13px;
      font-weight: 700;
      color: var(--ink);
      margin-top: 3px;
    }

    .seal-row {
      display: flex;
      align-items: center;
      gap: 12px;
      padding-top: 8px;
      border-top: 1px dashed #D9A73E;
    }

    .totals-box {
      border-radius: 16px;
      border: 1.5px solid #0D736B;
      background: #FFFFFF;
      overflow: hidden;
    }

    .totals-line {
      display: flex;
      justify-content: space-between;
      padding: 8px 15px;
      font-size: 12.5px;
      border-bottom: 1px solid #F3E8CE;
      font-variant-numeric: tabular-nums;
    }

    .totals-line.discount { color: #178A47; font-weight: 700; }
    .totals-line.muted { color: var(--muted); font-size: 11.5px; }

    .grand-total {
      display: flex;
      justify-content: space-between;
      align-items: center;
      padding: 13px 15px;
      background: linear-gradient(90deg, #C8332B 0%, #E06B14 55%, #F2A900 100%);
      color: #FFFDF6;
      font-size: 17px;
      font-weight: 900;
      font-variant-numeric: tabular-nums;
    }

    .footer-blessings {
      margin-top: 18px;
      padding: 14px 20px;
      border-radius: 16px;
      background: linear-gradient(90deg, #164935 0%, #0D736B 50%, #1D3B82 100%);
      color: #FFFDF6;
      display: flex;
      flex-wrap: wrap;
      align-items: center;
      justify-content: space-between;
      gap: 10px;
    }

    .footer-blessings .tamil-wish {
      font-size: 13.5px;
      font-weight: 800;
      color: #FBD35B;
    }

    .footer-blessings .sub-wish {
      font-size: 11px;
      opacity: 0.92;
      margin-top: 2px;
    }

    @media (max-width: 680px) {
      .info-grid, .summary-row { grid-template-columns: 1fr; }
      .inv-badge-box { text-align: left; width: 100%; }
      .brand-bar, .content-body { padding: 14px 15px; }
    }

    @media print {
      body { background: #FFFFFF !important; }
      .no-print { display: none !important; }
      .invoice-shell {
        margin: 0;
        padding: 6px;
        box-shadow: none;
        max-width: 100%;
      }
      .invoice-card { border-width: 2px; }
    }
  </style>
</head>
<body>
  <div class="toolbar no-print">
    <div class="toolbar-title">\u{1FA94} Madurai Heritage GST Invoice \xB7 ${safeInvNo}</div>
    <div class="toolbar-actions">
      <button type="button" class="tb-btn tb-btn-gold" onclick="window.print()">\u{1F5A8}\uFE0F Print / Save Colorful PDF</button>
      ${safeWhatsappHref ? `<a class="tb-btn tb-btn-wa" href="${safeWhatsappHref}" target="_blank" rel="noopener noreferrer">\u{1F4AC} Send Invoice on WhatsApp</a>` : ""}
      ${safeInvoiceUrlAttr ? `<button type="button" class="tb-btn tb-btn-ghost" onclick="navigator.clipboard&&navigator.clipboard.writeText('${safeInvoiceUrlAttr}').then(()=>{this.textContent='\u2713 Link Copied!'})">\u{1F517} Copy Invoice Link</button>` : ""}
    </div>
  </div>

  <div class="invoice-shell">
    <div class="invoice-card">
      <div class="zari-ribbon"></div>

      <!-- Vibrant Madurai Meenakshi Amman Temple Gopuram + Twin Green Parrots + Madurai Malli Garland -->
      <div class="madurai-hero">
        <div class="auspicious-line">\u273F \u0BB8\u0BCD\u0BB0\u0BC0 \u0BAE\u0BC0\u0BA9\u0BBE\u0B9F\u0BCD\u0B9A\u0BBF \u0B85\u0BAE\u0BCD\u0BAE\u0BA9\u0BCD \u0BA4\u0BC1\u0BA3\u0BC8 \xB7 MADURAI HERITAGE WOOD-PRESSED MILL \u273F</div>
        <svg class="hero-artwork" viewBox="0 0 820 198" xmlns="http://www.w3.org/2000/svg" role="img" aria-label="Madurai Meenakshi Amman Temple Gopuram flanked by sacred green parrots and Madurai Malli jasmine garland">
          <defs>
            <linearGradient id="skySun" x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%" stop-color="#FFE08A"/>
              <stop offset="55%" stop-color="#FFF2CC"/>
              <stop offset="100%" stop-color="#FFFDF5"/>
            </linearGradient>
            <radialGradient id="templeHalo" cx="50%" cy="62%" r="42%">
              <stop offset="0%" stop-color="#FBD35B" stop-opacity="0.9"/>
              <stop offset="55%" stop-color="#F6A732" stop-opacity="0.32"/>
              <stop offset="100%" stop-color="#F6A732" stop-opacity="0"/>
            </radialGradient>
            <linearGradient id="goldZari" x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%" stop-color="#FFE47A"/>
              <stop offset="50%" stop-color="#F2A900"/>
              <stop offset="100%" stop-color="#B86B00"/>
            </linearGradient>
            <linearGradient id="parrotWing" x1="0" y1="0" x2="1" y2="1">
              <stop offset="0%" stop-color="#22C55E"/>
              <stop offset="55%" stop-color="#15803D"/>
              <stop offset="100%" stop-color="#0D736B"/>
            </linearGradient>
            <linearGradient id="parrotBody" x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%" stop-color="#4ADE80"/>
              <stop offset="65%" stop-color="#16A34A"/>
              <stop offset="100%" stop-color="#15803D"/>
            </linearGradient>
            <!-- Reusable Madurai Malli Jasmine Blossom -->
            <g id="malliFlower">
              <circle cx="0" cy="-7" r="4.6" fill="#FFFFFF" stroke="#D8C9A3" stroke-width="0.7"/>
              <circle cx="6.5" cy="-2" r="4.6" fill="#FFFDF6" stroke="#D8C9A3" stroke-width="0.7"/>
              <circle cx="4.2" cy="5.8" r="4.6" fill="#FFFFFF" stroke="#D8C9A3" stroke-width="0.7"/>
              <circle cx="-4.2" cy="5.8" r="4.6" fill="#FFFDF6" stroke="#D8C9A3" stroke-width="0.7"/>
              <circle cx="-6.5" cy="-2" r="4.6" fill="#FFFFFF" stroke="#D8C9A3" stroke-width="0.7"/>
              <circle cx="0" cy="0" r="3.1" fill="#F2A900"/>
              <circle cx="0" cy="0" r="1.4" fill="#C8332B"/>
            </g>
            <!-- Reusable Green Parrot (Madurai Kili / \u0BAA\u0B9A\u0BCD\u0B9A\u0BC8\u0B95\u0BCD \u0B95\u0BBF\u0BB3\u0BBF) facing right -->
            <g id="maduraiParrot">
              <!-- Mango-leaf & jasmine perch -->
              <path d="M-38 42 Q 10 26 62 34" stroke="#6B3E1D" stroke-width="4.2" fill="none" stroke-linecap="round"/>
              <ellipse cx="-24" cy="40" rx="14" ry="5" transform="rotate(-18 -24 40)" fill="#16A34A"/>
              <ellipse cx="48" cy="36" rx="13" ry="4.5" transform="rotate(14 48 36)" fill="#15803D"/>
              <!-- Long vibrant tail feathers -->
              <path d="M-12 24 C-36 38 -58 58 -70 74 C-52 66 -28 50 -6 32 Z" fill="#0D736B"/>
              <path d="M-8 26 C-28 42 -48 64 -58 78 C-40 66 -18 48 0 32 Z" fill="#22C55E"/>
              <!-- Plump emerald body -->
              <path d="M-10 18 C-14 -6 4 -24 22 -22 C35 -20 42 -6 36 14 C30 30 6 38 -10 24 Z" fill="url(#parrotBody)"/>
              <!-- Layered turquoise & gold-tipped wing -->
              <path d="M-6 12 C-2 -6 14 -14 26 -6 C28 10 14 24 -4 22 Z" fill="url(#parrotWing)"/>
              <path d="M2 6 C8 -4 18 -6 22 2 C20 12 10 18 0 16 Z" fill="#34D399" opacity="0.55"/>
              <!-- Head -->
              <circle cx="27" cy="-21" r="14.5" fill="#22C55E"/>
              <!-- Rose-ringed neck collar (authentic Madurai Rose-Ringed Parakeet) -->
              <path d="M14 -13 Q26 -7 38 -15" stroke="#D83E84" stroke-width="3.2" fill="none" stroke-linecap="round"/>
              <path d="M16 -10 Q26 -5 36 -12" stroke="#1D1B16" stroke-width="1.3" fill="none" stroke-linecap="round"/>
              <!-- Curved coral-red beak -->
              <path d="M39 -26 C53 -26 57 -15 48 -8 C46 -13 42 -15 37 -15 Z" fill="#E11D48"/>
              <path d="M38 -16 C44 -14 47 -11 45 -8 C40 -9 38 -12 37 -15 Z" fill="#9F1239"/>
              <!-- Bright eye -->
              <circle cx="32" cy="-23" r="3.4" fill="#FFFDF6"/>
              <circle cx="33" cy="-23" r="1.9" fill="#1D1B16"/>
              <circle cx="33.6" cy="-23.7" r="0.6" fill="#FFFFFF"/>
              <!-- Jasmine bud held near beak -->
              <g transform="translate(55,-7) scale(0.72)">
                <use href="#malliFlower"/>
              </g>
              <!-- Claws gripping branch -->
              <path d="M10 30 L12 36 M16 29 L18 35" stroke="#D97706" stroke-width="2.4" stroke-linecap="round"/>
            </g>
          </defs>

          <!-- Radiant Madurai Sunrise Backdrop -->
          <rect x="0" y="0" width="820" height="198" rx="14" fill="url(#skySun)"/>
          <circle cx="410" cy="112" r="145" fill="url(#templeHalo)"/>

          <!-- Sunburst Temple Rays -->
          <g stroke="#F2A900" stroke-width="1.4" opacity="0.32">
            <line x1="410" y1="112" x2="220" y2="28"/>
            <line x1="410" y1="112" x2="275" y2="14"/>
            <line x1="410" y1="112" x2="340" y2="6"/>
            <line x1="410" y1="112" x2="480" y2="6"/>
            <line x1="410" y1="112" x2="545" y2="14"/>
            <line x1="410" y1="112" x2="600" y2="28"/>
          </g>

          <!-- Madurai Malli (Jasmine) Festive Top Thoranam Garland -->
          <path d="M18 14 Q115 44 212 18 Q310 44 410 14 Q510 44 608 18 Q705 44 802 14" stroke="#15803D" stroke-width="3.2" fill="none"/>
          <g>
            <use href="#malliFlower" transform="translate(46,21) scale(0.95)"/>
            <use href="#malliFlower" transform="translate(88,29) scale(1.05)"/>
            <use href="#malliFlower" transform="translate(132,30) scale(1.0)"/>
            <use href="#malliFlower" transform="translate(176,24) scale(0.95)"/>
            <use href="#malliFlower" transform="translate(216,19) scale(0.9)"/>
            <use href="#malliFlower" transform="translate(258,28) scale(0.95)"/>
            <use href="#malliFlower" transform="translate(302,31) scale(0.95)"/>
            <use href="#malliFlower" transform="translate(518,31) scale(0.95)"/>
            <use href="#malliFlower" transform="translate(562,28) scale(0.95)"/>
            <use href="#malliFlower" transform="translate(604,19) scale(0.9)"/>
            <use href="#malliFlower" transform="translate(644,24) scale(0.95)"/>
            <use href="#malliFlower" transform="translate(688,30) scale(1.0)"/>
            <use href="#malliFlower" transform="translate(732,29) scale(1.05)"/>
            <use href="#malliFlower" transform="translate(774,21) scale(0.95)"/>
          </g>
          <!-- Hanging Marigold & Lotus Tassels on Garland -->
          <g>
            <circle cx="110" cy="40" r="4.5" fill="#F2A900"/><circle cx="110" cy="48" r="3.5" fill="#D83E84"/>
            <circle cx="280" cy="40" r="4.2" fill="#F2A900"/><circle cx="280" cy="47" r="3.2" fill="#C8332B"/>
            <circle cx="540" cy="40" r="4.2" fill="#F2A900"/><circle cx="540" cy="47" r="3.2" fill="#C8332B"/>
            <circle cx="710" cy="40" r="4.5" fill="#F2A900"/><circle cx="710" cy="48" r="3.5" fill="#D83E84"/>
          </g>

          <!-- ===== MADURAI MEENAKSHI AMMAN TEMPLE POLYCHROME RAJAGOPURAM (CENTER) ===== -->
          <g id="meenakshiGopuram">
            <!-- Base Mandapam Platform -->
            <rect x="278" y="172" width="264" height="16" rx="3" fill="#931F2D"/>
            <rect x="286" y="166" width="248" height="8" fill="#F2A900"/>
            <!-- Main Entrance Gateway Arch -->
            <rect x="302" y="138" width="216" height="30" fill="#1D3B82"/>
            <rect x="312" y="142" width="196" height="24" fill="#C8332B"/>
            <!-- Sculpted Pillar Niche Dots (Base Tier) -->
            <g fill="#FBD35B">
              <rect x="318" y="146" width="10" height="18" rx="2"/>
              <rect x="334" y="146" width="10" height="18" rx="2"/>
              <rect x="350" y="146" width="10" height="18" rx="2"/>
              <rect x="460" y="146" width="10" height="18" rx="2"/>
              <rect x="476" y="146" width="10" height="18" rx="2"/>
              <rect x="492" y="146" width="10" height="18" rx="2"/>
            </g>
            <!-- Central Sanctum Portal -->
            <path d="M388 168 L388 144 Q410 132 432 144 L432 168 Z" fill="#1D1B16"/>
            <path d="M393 168 L393 147 Q410 138 427 147 L427 168 Z" fill="#F2A900" opacity="0.22"/>
            <!-- Sacred Oil Lamp Flame inside Portal -->
            <path d="M410 147 C414 152 414 157 410 159 C406 157 406 152 410 147 Z" fill="#FBD35B"/>
            <rect x="405" y="159" width="10" height="5" rx="1" fill="#F2A900"/>

            <!-- Tier 2 (Peacock Teal & Lotus Pink) -->
            <polygon points="310,138 510,138 500,118 320,118" fill="#0D736B"/>
            <rect x="318" y="115" width="184" height="5" fill="#F2A900"/>
            <g>
              <circle cx="332" cy="128" r="4" fill="#D83E84"/><circle cx="350" cy="128" r="4" fill="#FBD35B"/>
              <circle cx="368" cy="128" r="4" fill="#D83E84"/><circle cx="386" cy="128" r="4" fill="#FBD35B"/>
              <circle cx="410" cy="127" r="5" fill="#FFFDF6" stroke="#F2A900" stroke-width="1.5"/>
              <circle cx="434" cy="128" r="4" fill="#FBD35B"/><circle cx="452" cy="128" r="4" fill="#D83E84"/>
              <circle cx="470" cy="128" r="4" fill="#FBD35B"/><circle cx="488" cy="128" r="4" fill="#D83E84"/>
            </g>

            <!-- Tier 3 (Vermilion & Royal Indigo) -->
            <polygon points="324,115 496,115 486,96 334,96" fill="#C8332B"/>
            <rect x="332" y="93" width="156" height="5" fill="#FBD35B"/>
            <g>
              <rect x="342" y="100" width="9" height="11" rx="2" fill="#1D3B82"/>
              <rect x="358" y="100" width="9" height="11" rx="2" fill="#16A34A"/>
              <rect x="374" y="100" width="9" height="11" rx="2" fill="#FBD35B"/>
              <rect x="390" y="100" width="9" height="11" rx="2" fill="#D83E84"/>
              <rect x="405" y="99" width="10" height="13" rx="2" fill="#FFFDF6"/>
              <rect x="421" y="100" width="9" height="11" rx="2" fill="#D83E84"/>
              <rect x="437" y="100" width="9" height="11" rx="2" fill="#FBD35B"/>
              <rect x="453" y="100" width="9" height="11" rx="2" fill="#16A34A"/>
              <rect x="469" y="100" width="9" height="11" rx="2" fill="#1D3B82"/>
            </g>

            <!-- Tier 4 (Lotus Magenta & Emerald) -->
            <polygon points="338,93 482,93 473,75 347,75" fill="#D83E84"/>
            <rect x="345" y="72" width="130" height="5" fill="#F2A900"/>
            <g>
              <circle cx="358" cy="84" r="3.6" fill="#FBD35B"/>
              <circle cx="375" cy="84" r="3.6" fill="#22C55E"/>
              <circle cx="392" cy="84" r="3.6" fill="#FFFDF6"/>
              <circle cx="410" cy="84" r="4.2" fill="#1D3B82"/>
              <circle cx="428" cy="84" r="3.6" fill="#FFFDF6"/>
              <circle cx="445" cy="84" r="3.6" fill="#22C55E"/>
              <circle cx="462" cy="84" r="3.6" fill="#FBD35B"/>
            </g>

            <!-- Tier 5 (Royal Indigo & Marigold) -->
            <polygon points="352,72 468,72 460,55 360,55" fill="#1D3B82"/>
            <rect x="358" y="52" width="104" height="4.5" fill="#FBD35B"/>
            <g fill="#FBD35B">
              <circle cx="372" cy="63" r="3.2"/><circle cx="391" cy="63" r="3.2"/>
              <circle cx="410" cy="63" r="3.8" fill="#C8332B"/>
              <circle cx="429" cy="63" r="3.2"/><circle cx="448" cy="63" r="3.2"/>
            </g>

            <!-- Tier 6 (Emerald & Gold Crown Base) -->
            <polygon points="365,52 455,52 448,38 372,38" fill="#15803D"/>
            <rect x="370" y="35" width="80" height="4" fill="#F2A900"/>

            <!-- Barrel-Vaulted Shikhara Crown -->
            <path d="M368 35 C372 19 448 19 452 35 Z" fill="url(#goldZari)" stroke="#931F2D" stroke-width="1.4"/>
            <circle cx="372" cy="31" r="5" fill="#C8332B" stroke="#FBD35B" stroke-width="1.2"/>
            <circle cx="448" cy="31" r="5" fill="#C8332B" stroke="#FBD35B" stroke-width="1.2"/>

            <!-- 7 Sacred Golden Kalasams on Gopuram Crest -->
            <g fill="url(#goldZari)" stroke="#931F2D" stroke-width="0.6">
              <path d="M380 23 L382 14 L384 23 Z"/><circle cx="382" cy="14" r="1.8"/>
              <path d="M390 21 L392 11 L394 21 Z"/><circle cx="392" cy="11" r="2.0"/>
              <path d="M400 20 L402 9 L404 20 Z"/><circle cx="402" cy="9" r="2.1"/>
              <path d="M408 19 L410 6 L412 19 Z"/><circle cx="410" cy="6" r="2.5"/>
              <path d="M416 20 L418 9 L420 20 Z"/><circle cx="418" cy="9" r="2.1"/>
              <path d="M426 21 L428 11 L430 21 Z"/><circle cx="428" cy="11" r="2.0"/>
              <path d="M436 23 L438 14 L440 23 Z"/><circle cx="438" cy="14" r="1.8"/>
            </g>
          </g>

          <!-- ===== LEFT SACRED GREEN PARROT (\u0BAA\u0B9A\u0BCD\u0B9A\u0BC8\u0B95\u0BCD \u0B95\u0BBF\u0BB3\u0BBF) ===== -->
          <g transform="translate(152, 114) scale(1.06)">
            <use href="#maduraiParrot"/>
          </g>

          <!-- ===== RIGHT SACRED GREEN PARROT (MIRRORED FACING TEMPLE) ===== -->
          <g transform="translate(668, 114) scale(-1.06, 1.06)">
            <use href="#maduraiParrot"/>
          </g>

          <!-- Bottom Madurai Malli & Lotus Floral Border -->
          <g>
            <use href="#malliFlower" transform="translate(36,178) scale(0.9)"/>
            <use href="#malliFlower" transform="translate(238,178) scale(0.85)"/>
            <use href="#malliFlower" transform="translate(582,178) scale(0.85)"/>
            <use href="#malliFlower" transform="translate(784,178) scale(0.9)"/>
          </g>
        </svg>
      </div>

      <!-- Brand & Tax Invoice Header -->
      <div class="brand-bar">
        <div class="brand-left" style="display:flex;align-items:flex-start;gap:14px;">
          <div style="width:84px;height:62px;border-radius:12px;overflow:hidden;border:1.5px solid #c9a227;background:#f6f3ec;flex-shrink:0;">
            <img src="/assets/aistudio/auratm_16afcc77.jpg" alt="${safeBiz} Logo" style="width:100%;height:100%;object-fit:cover;transform:scale(1.36);" />
          </div>
          <div>
            <h1>${safeBiz}</h1>
            <div class="brand-ta">\u0B86\u0BB0\u0BBE \u0BAE\u0BB0\u0B9A\u0BCD\u0B9A\u0BC6\u0B95\u0BCD\u0B95\u0BC1 \u0B8E\u0BA3\u0BCD\u0BA3\u0BC6\u0BAF\u0BCD \u0B86\u0BB2\u0BC8 \xB7 \u0BA4\u0BC2\u0BAF \u0BAE\u0BA4\u0BC1\u0BB0\u0BC8 \u0BAE\u0BB0\u0B9A\u0BCD\u0B9A\u0BC6\u0B95\u0BCD\u0B95\u0BC1</div>
            <p class="brand-meta">
              ${safeAddr}<br/>
              <strong>GSTIN:</strong> ${safeGstin} &nbsp;\xB7&nbsp; <strong>FSSAI:</strong> ${safeFssai}<br/>
              <strong>WhatsApp &amp; Mill Desk:</strong> ${safePhone}
            </p>
          </div>
        </div>

        <div class="inv-badge-box">
          <div class="inv-badge-label">GST TAX INVOICE \xB7 \u0BB5\u0BB0\u0BBF \u0BB0\u0B9A\u0BC0\u0BA4\u0BC1</div>
          <div class="inv-badge-no">${safeInvNo}</div>
          <div class="inv-badge-meta">
            Order No: <strong>${safeOrdNo}</strong><br/>
            Date: <strong>${escapeHtml(placedDate)}</strong><br/>
            Mode: <strong>Direct Mill \xB7 WhatsApp</strong>
          </div>
        </div>
      </div>

      <!-- Main Invoice Body -->
      <div class="content-body">
        <div class="info-grid">
          <div class="info-box">
            <div class="info-kicker">Billed &amp; Delivered To \xB7 \u0BB5\u0BBE\u0B9F\u0BBF\u0B95\u0BCD\u0B95\u0BC8\u0BAF\u0BBE\u0BB3\u0BB0\u0BCD</div>
            <div class="info-strong">${safeCustName}</div>
            <div class="info-text">
              Phone: <strong>${safeCustPhone}</strong>${safeCustEmail ? ` \xB7 ${safeCustEmail}` : ""}<br/>
              ${safeAddress}
            </div>
          </div>

          <div class="info-box teal">
            <div class="info-kicker">Order &amp; Dispatch Details \xB7 \u0BB5\u0BBF\u0BA8\u0BBF\u0BAF\u0BCB\u0B95 \u0BB5\u0BBF\u0BAA\u0BB0\u0BAE\u0BCD</div>
            <div class="info-strong">Freshly Pressed \xB7 Madurai Mill</div>
            <div class="info-text">
              Status: <strong style="text-transform:uppercase;color:#0D736B;">${escapeHtml(order.status.replace(/_/g, " "))}</strong><br/>
              Place of Supply: <strong>${escapeHtml(order.address?.state || "Tamil Nadu")}</strong><br/>
              Delivery: <strong>Direct Mill / WhatsApp Coordination</strong>
            </div>
          </div>
        </div>

        ${giftOrNoteRaw ? `<div class="malli-gift-banner">
                <span style="font-size:18px;">${hasMalliGift ? "\u{1F338}" : "\u{1F4DD}"}</span>
                <div>
                  <strong>${hasMalliGift ? "Madurai Malli Gift &amp; Delivery Preference:" : "Customer Delivery Note:"}</strong>
                  ${escapeHtml(giftOrNoteRaw)}
                </div>
              </div>` : ""}

        <table class="items-table">
          <thead>
            <tr>
              <th class="idx-col" style="width:36px;">#</th>
              <th>Cold-Pressed Oil / Item</th>
              <th>HSN</th>
              <th>Batch</th>
              <th class="num-col">Qty</th>
              <th class="num-col">Rate</th>
              <th class="num-col">GST</th>
              <th class="num-col">Amount</th>
            </tr>
          </thead>
          <tbody>
            ${itemRowsHtml}
          </tbody>
        </table>

        <div class="summary-row">
          <div class="words-and-seal">
            <div>
              <div class="words-title">Amount In Words (INR)</div>
              <div class="words-val">${amountWords}</div>
            </div>

            <div class="seal-row">
              <!-- Madurai Malli Heritage Certified Seal -->
              <svg width="66" height="66" viewBox="0 0 80 80" xmlns="http://www.w3.org/2000/svg" aria-label="Aura Madurai Verified Stamp">
                <circle cx="40" cy="40" r="36" fill="#FFF8E1" stroke="#C8332B" stroke-width="2.5" stroke-dasharray="4 2"/>
                <circle cx="40" cy="40" r="29" fill="none" stroke="#164935" stroke-width="1.6"/>
                <text x="40" y="29" text-anchor="middle" font-size="7.5" font-weight="800" fill="#C8332B">MADURAI</text>
                <text x="40" y="42" text-anchor="middle" font-size="9" font-weight="900" fill="#164935">100% PURE</text>
                <text x="40" y="54" text-anchor="middle" font-size="7" font-weight="800" fill="#0D736B">CHEKKU OIL</text>
              </svg>
              <div style="font-size:11.5px;line-height:1.45;color:#4B2E1A;">
                <strong>For ${safeLegal}</strong><br/>
                100% Wood-Pressed \xB7 Zero Chemicals \xB7 Cold Extracted in Madurai.<br/>
                <span style="font-size:10.5px;color:#0D736B;font-weight:700;">Computer-generated GST Tax Invoice \xB7 Verified via Supabase</span>
              </div>
            </div>
          </div>

          <div class="totals-box">
            <div class="totals-line">
              <span>Subtotal</span>
              <span>${escapeHtml(formatINR(order.subtotalPaise))}</span>
            </div>
            ${totalDiscountPaise > 0 ? `<div class="totals-line discount">
                    <span>Savings / Discount${order.couponCode ? ` (${escapeHtml(order.couponCode)})` : ""}</span>
                    <span>-${escapeHtml(formatINR(totalDiscountPaise))}</span>
                  </div>` : ""}
            <div class="totals-line">
              <span>Delivery</span>
              <strong style="color:#178A47;">${order.shippingPaise === 0 ? "FREE (Direct Mill)" : escapeHtml(formatINR(order.shippingPaise))}</strong>
            </div>
            <div class="totals-line muted">
              <span>Taxable Value</span>
              <span>${escapeHtml(formatINR(order.taxableValuePaise))}</span>
            </div>
            ${isTamilNadu ? `<div class="totals-line muted">
                    <span>CGST (2.5%) + SGST (2.5%) Included</span>
                    <span>${escapeHtml(formatINR(halfTaxPaise))} + ${escapeHtml(formatINR(otherHalfTaxPaise))}</span>
                  </div>` : `<div class="totals-line muted">
                    <span>IGST (5%) Included</span>
                    <span>${escapeHtml(formatINR(order.taxPaise))}</span>
                  </div>`}
            <div class="grand-total">
              <span>Grand Total</span>
              <span>${escapeHtml(formatINR(order.totalPaise))}</span>
            </div>
          </div>
        </div>

        <div class="footer-blessings">
          <div style="flex:1;min-width:240px;">
            <div class="tamil-wish">\u{1F338} \u0BA8\u0BA9\u0BCD\u0BB1\u0BBF! \u0BAE\u0BC0\u0BA3\u0BCD\u0B9F\u0BC1\u0BAE\u0BCD \u0BB5\u0BB0\u0BC1\u0B95 \xB7 \u0BAE\u0BA4\u0BC1\u0BB0\u0BC8 \u0BAE\u0BB2\u0BCD\u0BB2\u0BBF \u0BAA\u0BCB\u0BB2\u0BCD \u0BAE\u0BA3\u0BAE\u0BCD \u0BB5\u0BC0\u0B9A\u0BC1\u0BAE\u0BCD \u0BA4\u0BC2\u0BAF \u0BAE\u0BB0\u0B9A\u0BCD\u0B9A\u0BC6\u0B95\u0BCD\u0B95\u0BC1 \u0B8E\u0BA3\u0BCD\u0BA3\u0BC6\u0BAF\u0BCD \u{1F99C}</div>
            <div class="sub-wish">Thank you for choosing ${safeBiz}, Madurai \xB7 Pure Vaagai Wood-Pressed Oils \xB7 Keep in a cool, dry place</div>
          </div>
          <div style="font-size:11px;font-weight:800;color:#FBD35B;text-align:right;white-space:nowrap;">
            MADURAI \xB7 TAMIL NADU
          </div>
        </div>
      </div>

      <div class="zari-ribbon"></div>
    </div>
  </div>
</body>
</html>`;
}

// src/shared/whatsappOrder.ts
var DEFAULT_MILL_WHATSAPP = "919943517648";
var DEFAULT_MILL_ADDRESS = "85, E Masi St, Kamarajar Salai, Madurai - 625001, Tamil Nadu";
var DELIVERY_SLOT_LABELS = {
  morning: "Morning Fresh (8 AM - 12 PM)",
  evening: "Evening Cool (4 PM - 8 PM)",
  anytime: "Anytime Today"
};
var PACKAGING_STYLE_LABELS = {
  standard: "Eco Mill Pack",
  malli_gift: "Madurai Malli Gift Wrap & Blessing Card"
};
function sanitizeWhatsappNumber(raw) {
  const digits = String(raw || "").replace(/\D/g, "");
  if (!digits) return DEFAULT_MILL_WHATSAPP;
  if (digits.length === 10) return `91${digits}`;
  if (digits.length === 11 && digits.startsWith("0")) return `91${digits.slice(1)}`;
  return digits;
}
function buildOrderInvoiceUrl(origin, orderNumberOrId) {
  const cleanOrigin = String(origin || "").replace(/\/+$/, "");
  const path5 = `/api/v1/orders/${encodeURIComponent(orderNumberOrId)}/invoice`;
  return cleanOrigin ? `${cleanOrigin}${path5}` : path5;
}
function buildOrderTrackUrl(origin, orderNumber) {
  const cleanOrigin = String(origin || "").replace(/\/+$/, "");
  const path5 = `/track?order=${encodeURIComponent(orderNumber)}`;
  return cleanOrigin ? `${cleanOrigin}${path5}` : path5;
}
function stripEmojis(text) {
  return text.replace(/[\p{Extended_Pictographic}\uFE0F]/gu, "").replace(/\s{2,}/g, " ").trim();
}
function padRight(str, width) {
  if (str.length >= width) return str.slice(0, width);
  return str + " ".repeat(width - str.length);
}
function padLeft(str, width) {
  if (str.length >= width) return str;
  return " ".repeat(width - str.length) + str;
}
function formatReceiptRow(label, value, width = 38) {
  const cleanLabel = label.trim();
  const cleanValue = value.trim();
  const gap = Math.max(1, width - cleanLabel.length - cleanValue.length);
  return `${cleanLabel}${" ".repeat(gap)}${cleanValue}`;
}
function formatOrderTimestamp(iso) {
  const date = iso ? new Date(iso) : /* @__PURE__ */ new Date();
  if (Number.isNaN(date.getTime())) return "";
  return date.toLocaleString("en-IN", {
    day: "2-digit",
    month: "short",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
    hour12: true,
    timeZone: "Asia/Kolkata"
  });
}
function buildWhatsappOrderMessage(input) {
  const businessTitle = stripEmojis(input.businessName || "AURA CHEKKU OIL MILL").toUpperCase();
  const millAddress = stripEmojis(input.millAddress || DEFAULT_MILL_ADDRESS);
  const cleanCustomerName = stripEmojis(input.customerName || "Customer");
  const cleanCustomerPhone = stripEmojis(input.customerPhone || "");
  const cleanNote = input.note ? stripEmojis(input.note) : "";
  const cleanCourier = stripEmojis(input.courierName || "Direct Mill / WhatsApp");
  const cleanStatus = stripEmojis((input.status || "confirmed").replace(/_/g, " ")).toUpperCase();
  const addressParts = [
    stripEmojis(input.address.line1 || ""),
    stripEmojis(input.address.city || ""),
    input.address.state ? stripEmojis(input.address.state) : ""
  ].filter(Boolean);
  const fullAddress = `${addressParts.join(", ")} - ${stripEmojis(input.address.pincode || "")}`;
  const deliveryLabel = input.shippingPaise === 0 ? "FREE (\u20B90)" : formatINR(input.shippingPaise);
  const totalQty = input.items.reduce((sum, item) => sum + Math.max(1, Number(item.qty || 1)), 0);
  const resolvedSlot = input.deliverySlot && input.deliverySlot in DELIVERY_SLOT_LABELS ? DELIVERY_SLOT_LABELS[input.deliverySlot] : input.deliverySlot ? stripEmojis(String(input.deliverySlot)) : void 0;
  const placedFormatted = input.placedAt ? formatOrderTimestamp(input.placedAt) : "";
  if (input.style === "express") {
    const compactItems = input.items.map(
      (item, idx) => `${idx + 1}. ${stripEmojis(item.nameEn)} (${stripEmojis(item.sizeLabel)}) x ${item.qty}  \u2014  *${formatINR(item.unitPricePaise * item.qty)}*`
    );
    const expressLines = [
      `*${businessTitle} \xB7 MADURAI*`,
      "\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500",
      `*ORDER:* ${input.orderNumber}${input.invoiceNumber ? `  |  *INV:* ${input.invoiceNumber}` : ""}`,
      "",
      "*ITEMS:*",
      ...compactItems,
      "\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500",
      `*TOTAL:* ${formatINR(input.totalPaise)}  (${totalQty} ${totalQty === 1 ? "unit" : "units"} \xB7 Delivery: ${deliveryLabel})`,
      "",
      `> *Customer:* ${cleanCustomerName} (${cleanCustomerPhone})`,
      `> *Address:* ${fullAddress}`
    ];
    if (resolvedSlot) expressLines.push(`> *Slot:* ${resolvedSlot}`);
    if (input.packagingStyle === "malli_gift") {
      expressLines.push(`> *Pack:* ${PACKAGING_STYLE_LABELS.malli_gift}`);
    }
    if (cleanNote) expressLines.push(`> *Note:* ${cleanNote}`);
    if (input.invoiceUrl || input.trackUrl) {
      expressLines.push("");
      expressLines.push("*LINKS:*");
      if (input.invoiceUrl) expressLines.push(`\u2022 Madurai GST Invoice: ${input.invoiceUrl}`);
      if (input.trackUrl) expressLines.push(`\u2022 Live Order Status: ${input.trackUrl}`);
    }
    return expressLines.join("\n");
  }
  const TABLE_W = 38;
  const ledgerLines = [
    "#  ITEM                     QTY    AMT",
    "--------------------------------------"
  ];
  input.items.forEach((item, idx) => {
    const numStr = padRight(String(idx + 1), 3);
    const nameClean = stripEmojis(item.nameEn);
    const shortName = nameClean.length > 22 ? `${nameClean.slice(0, 21)}.` : nameClean;
    const qtyStr = padLeft(`x${item.qty}`, 4);
    const amtStr = padLeft(formatINR(item.unitPricePaise * item.qty), 8);
    ledgerLines.push(`${numStr}${padRight(shortName, 23)}${qtyStr}${amtStr}`);
    const detailParts = [stripEmojis(item.sizeLabel)];
    if (item.batchNumber) detailParts.push(`Batch ${stripEmojis(item.batchNumber)}`);
    if (item.hsnCode) detailParts.push(`HSN ${stripEmojis(item.hsnCode)}`);
    ledgerLines.push(`   ${detailParts.join(" | ")}`);
  });
  ledgerLines.push("--------------------------------------");
  ledgerLines.push(formatReceiptRow(`Subtotal (${totalQty} ${totalQty === 1 ? "unit" : "units"})`, formatINR(input.subtotalPaise), TABLE_W));
  if (input.discountPaise && input.discountPaise > 0) {
    const discLabel = input.couponCode ? `Savings (${stripEmojis(input.couponCode)})` : "Savings / Discount";
    ledgerLines.push(formatReceiptRow(discLabel, `-${formatINR(input.discountPaise)}`, TABLE_W));
  }
  ledgerLines.push(formatReceiptRow("Delivery (Direct Mill)", deliveryLabel, TABLE_W));
  if (input.taxPaise && input.taxPaise > 0) {
    ledgerLines.push(formatReceiptRow("GST Included (5%)", formatINR(input.taxPaise), TABLE_W));
  }
  ledgerLines.push("======================================");
  ledgerLines.push(formatReceiptRow("GRAND TOTAL", formatINR(input.totalPaise), TABLE_W));
  const words = amountToIndianWords(input.totalPaise);
  const lines = [
    "\u250F\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2513",
    `  *${businessTitle} \xB7 MADURAI*`,
    "  _\u0B86\u0BB0\u0BBE \u0BAE\u0BB0\u0B9A\u0BCD\u0B9A\u0BC6\u0B95\u0BCD\u0B95\u0BC1 \u0B8E\u0BA3\u0BCD\u0BA3\u0BC6\u0BAF\u0BCD \u0B86\u0BB2\u0BC8_",
    "  _Sri Meenakshi Amman Thunai_",
    "\u2517\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u251B",
    "",
    "*VANAKKAM | \u0BB5\u0BA3\u0B95\u0BCD\u0B95\u0BAE\u0BCD*",
    "_Fresh Vaagai Wood-Pressed Direct Mill Order_",
    "",
    "*ORDER REFERENCE*",
    `> *Order No:* *${input.orderNumber}*`
  ];
  if (input.invoiceNumber) {
    lines.push(`> *Invoice No:* ${input.invoiceNumber}`);
  }
  if (placedFormatted) {
    lines.push(`> *Placed On:* ${placedFormatted} IST`);
  }
  lines.push(`> *Status:* ${cleanStatus}  |  *Dispatch:* ${cleanCourier}`);
  lines.push("");
  lines.push("*ORDER SUMMARY*");
  lines.push("```");
  lines.push(...ledgerLines);
  lines.push("```");
  lines.push(`_In Words: ${words}_`);
  lines.push("");
  lines.push("*DELIVERY & PACKING DETAILS*");
  lines.push(`> *Customer:* ${cleanCustomerName}`);
  lines.push(`> *Mobile:* ${cleanCustomerPhone}`);
  lines.push(`> *Address:* ${fullAddress}`);
  if (resolvedSlot) {
    lines.push(`> *Preferred Slot:* ${resolvedSlot}`);
  }
  if (input.packagingStyle === "malli_gift") {
    lines.push(`> *Mill Packing:* ${PACKAGING_STYLE_LABELS.malli_gift}`);
  }
  if (cleanNote) {
    lines.push(`> *Customer Note:* ${cleanNote}`);
  }
  if (input.invoiceUrl || input.trackUrl) {
    lines.push("");
    lines.push("*DIRECT LINKS*");
    if (input.invoiceUrl) {
      lines.push("\u2022 *Madurai Heritage GST Invoice (View / Print PDF):*");
      lines.push(`  ${input.invoiceUrl}`);
    }
    if (input.trackUrl) {
      lines.push("\u2022 *Track Live Order Status:*");
      lines.push(`  ${input.trackUrl}`);
    }
  }
  lines.push("");
  lines.push("\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501");
  lines.push("_Saved in Aura Supabase Ledger & Mill Admin Queue._");
  lines.push("_Please reply CONFIRM to schedule fresh dispatch._");
  lines.push(`_${millAddress}_`);
  return lines.join("\n");
}
function buildWhatsappOrderTemplateFromOrder(order, options) {
  const invoiceUrl = buildOrderInvoiceUrl(options?.origin, order.orderNumber);
  const trackUrl = buildOrderTrackUrl(options?.origin, order.orderNumber);
  const totalDiscountPaise = (order.comboDiscountPaise || 0) + (order.couponDiscountPaise || 0) + (order.walletUsedPaise || 0) + (order.pointsDiscountPaise || 0);
  const detectedMalliGift = options?.packagingStyle || (/malli gift|மதுரை மல்லி/i.test(order.giftMessage || "") ? "malli_gift" : void 0);
  const message = buildWhatsappOrderMessage({
    orderNumber: order.orderNumber,
    invoiceNumber: order.invoiceNumber,
    invoiceUrl,
    trackUrl,
    placedAt: order.placedAt,
    status: order.status,
    customerName: order.customerName,
    customerPhone: order.customerPhone,
    address: order.address,
    items: (order.items || []).map((item) => ({
      nameEn: item.nameEn,
      sizeLabel: item.sizeLabel,
      qty: item.qty,
      unitPricePaise: item.unitPricePaise,
      batchNumber: item.batchNumber,
      hsnCode: item.hsnCode
    })),
    subtotalPaise: order.subtotalPaise,
    discountPaise: totalDiscountPaise,
    shippingPaise: order.shippingPaise,
    taxPaise: order.taxPaise,
    totalPaise: order.totalPaise,
    couponCode: order.couponCode,
    courierName: order.courierName || "Direct Mill / WhatsApp",
    deliverySlot: options?.deliverySlot,
    packagingStyle: detectedMalliGift,
    note: order.giftMessage,
    businessName: options?.settings?.businessName,
    millAddress: options?.settings?.address,
    millPhone: options?.settings?.supportPhone,
    style: options?.style || "heritage"
  });
  const whatsappUrl = buildWhatsappOrderUrl(
    options?.millWhatsapp ?? options?.settings?.supportWhatsapp,
    message
  );
  return {
    orderNumber: order.orderNumber,
    invoiceNumber: order.invoiceNumber,
    invoiceUrl,
    trackUrl,
    whatsappUrl,
    message
  };
}
function buildWhatsappOrderUrl(millWhatsapp, message) {
  const digits = sanitizeWhatsappNumber(millWhatsapp);
  return `https://wa.me/${digits}?text=${encodeURIComponent(message)}`;
}

// src/server/supabaseWhatsappTemplate.ts
async function generateWhatsappTemplateFromSupabaseOrder(params) {
  const cleanId = String(params.orderNumberOrId || "").trim();
  if (!cleanId) {
    return {
      ok: false,
      code: "INVALID_IDENTIFIER",
      error: "Order number or ID is required."
    };
  }
  let source = "supabase";
  let order = await params.storage.getOrderDirectByNumberOrId(cleanId);
  if (!order && Array.isArray(params.fallbackOrders)) {
    const lower = cleanId.toLowerCase();
    order = params.fallbackOrders.find(
      (o) => o.id.toLowerCase() === lower || o.orderNumber.toLowerCase() === lower
    ) || null;
    if (order) source = "memory_fallback";
  }
  if (!order) {
    return {
      ok: false,
      code: "ORDER_NOT_FOUND",
      error: `Order ${cleanId} was not found in Supabase.`
    };
  }
  const generated = buildWhatsappOrderTemplateFromOrder(order, {
    origin: params.origin,
    settings: params.settings,
    deliverySlot: params.deliverySlot,
    packagingStyle: params.packagingStyle,
    style: params.style
  });
  return {
    ok: true,
    source,
    order,
    ...generated
  };
}

// src/services/whatsappInvoiceService.ts
var LEDGER_WIDTH = 42;
function stripAllEmojis(raw) {
  return String(raw ?? "").replace(/[\p{Extended_Pictographic}\uFE0F]/gu, "").replace(/\s{2,}/g, " ").trim();
}
function centerLine(text, width) {
  const clean = text.trim();
  if (clean.length >= width) return clean.slice(0, width);
  const left = Math.floor((width - clean.length) / 2);
  const right = width - clean.length - left;
  return `${" ".repeat(left)}${clean}${" ".repeat(right)}`;
}
function padRight2(text, width) {
  if (text.length >= width) return text.slice(0, width);
  return text + " ".repeat(width - text.length);
}
function padLeft2(text, width) {
  if (text.length >= width) return text;
  return " ".repeat(width - text.length) + text;
}
function kvLedgerRow(label, value, width = LEDGER_WIDTH - 4) {
  const cleanVal = value.trim();
  const maxLabelLen = Math.max(1, width - cleanVal.length - 1);
  const rawLabel = label.trim();
  const cleanLabel = rawLabel.length > maxLabelLen ? `${rawLabel.slice(0, Math.max(1, maxLabelLen - 1))}.` : rawLabel;
  const gap = Math.max(1, width - cleanLabel.length - cleanVal.length);
  return `\u2502 ${cleanLabel}${" ".repeat(gap)}${cleanVal} \u2502`;
}
function formatIssuedAt(iso) {
  const d = iso ? new Date(iso) : /* @__PURE__ */ new Date();
  if (Number.isNaN(d.getTime())) return "Recent";
  return `${d.toLocaleString("en-IN", {
    day: "2-digit",
    month: "short",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
    hour12: true,
    timeZone: "Asia/Kolkata"
  })} IST`;
}
function formatLuxuryWhatsappInvoiceText(order, options = {}) {
  const businessName = stripAllEmojis(options.settings?.businessName || "AURA CHEKKU OIL MILL").toUpperCase();
  const millAddress = stripAllEmojis(options.settings?.address || DEFAULT_MILL_ADDRESS);
  const gstin = stripAllEmojis(options.settings?.gstin || "33AABCA9842F1Z5");
  const fssai = stripAllEmojis(options.settings?.fssaiNumber || "12423008001942");
  const millPhone = stripAllEmojis(options.settings?.supportPhone || options.settings?.supportWhatsapp || "+91 99435 17648");
  const safeOrderNo = stripAllEmojis(order.orderNumber || order.id);
  const safeInvoiceNo = stripAllEmojis(order.invoiceNumber || `INV-${safeOrderNo}`);
  const safeCustomerName = stripAllEmojis(order.customerName || "Valued Customer");
  const safeCustomerPhone = stripAllEmojis(order.customerPhone || "");
  const safeStatus = stripAllEmojis((order.status || "confirmed").replace(/_/g, " ")).toUpperCase();
  const safeCourier = stripAllEmojis(order.courierName || "Direct Mill / WhatsApp");
  const safeNote = stripAllEmojis(order.giftMessage || "");
  const placeOfSupply = stripAllEmojis(order.address?.state || "Tamil Nadu");
  const isTamilNadu = /tamil\s*nadu/i.test(placeOfSupply);
  const fullAddress = [
    stripAllEmojis(order.address?.line1 || ""),
    stripAllEmojis(order.address?.city || ""),
    placeOfSupply
  ].filter(Boolean).join(", ") + (order.address?.pincode ? ` - ${stripAllEmojis(order.address.pincode)}` : "");
  const totalDiscountPaise = (order.comboDiscountPaise || 0) + (order.couponDiscountPaise || 0) + (order.walletUsedPaise || 0) + (order.pointsDiscountPaise || 0);
  const totalQty = (order.items || []).reduce((sum, item) => sum + Math.max(1, Number(item.qty || 1)), 0);
  const halfTaxPaise = Math.round((order.taxPaise || 0) / 2);
  const otherHalfTaxPaise = Math.max(0, (order.taxPaise || 0) - halfTaxPaise);
  const deliveryLabel = order.shippingPaise === 0 ? "FREE (\u20B90)" : formatINR(order.shippingPaise);
  const amountWords = amountToIndianWords(order.totalPaise);
  const innerW = LEDGER_WIDTH - 2;
  const crestPlaque = [
    "```",
    `\u2554${"\u2550".repeat(innerW)}\u2557`,
    `\u2551${centerLine("\xB7 \u2726 \u2571\u2572 \u2726 \xB7", innerW)}\u2551`,
    `\u2551${centerLine("\u2584\u2588\u2588\u2588\u2588\u2588\u2588\u2588\u2588\u2588\u2584", innerW)}\u2551`,
    `\u2551${centerLine("\u2584\u2588\u2588\u2588\u2588\u2588\u2588\u2588\u2588\u2588\u2588\u2588\u2588\u2588\u2584", innerW)}\u2551`,
    `\u2551${centerLine("\u2584\u2588\u2588\u2588\u2588\u2588\u2588\u2588\u2584\u2591\u2584\u2588\u2588\u2588\u2588\u2588\u2588\u2588\u2584", innerW)}\u2551`,
    `\u2551${centerLine(`\u25C8 ${businessName} \u25C8`, innerW)}\u2551`,
    `\u2551${centerLine("MADURAI \xB7 VAAGAI WOOD-PRESSED", innerW)}\u2551`,
    `\u2560${"\u2550".repeat(innerW)}\u2563`,
    `\u2551${centerLine("OFFICIAL GST TAX INVOICE", innerW)}\u2551`,
    `\u255A${"\u2550".repeat(innerW)}\u255D`,
    "```"
  ];
  const contentW = LEDGER_WIDTH - 4;
  const ledgerRows = [
    "```",
    `\u250C${"\u2500".repeat(innerW)}\u2510`,
    `\u2502 ${padRight2("#  ITEM", 25)}${padLeft2("QTY", 4)}${padLeft2("AMOUNT", 9)} \u2502`,
    `\u251C${"\u2500".repeat(innerW)}\u2524`
  ];
  (order.items || []).forEach((item, idx) => {
    const cleanName = stripAllEmojis(item.nameEn || "Cold-Pressed Oil");
    const shortName = cleanName.length > 22 ? `${cleanName.slice(0, 21)}.` : cleanName;
    const lineAmt = formatINR(item.unitPricePaise * item.qty);
    ledgerRows.push(
      `\u2502 ${padRight2(`${idx + 1}.`, 3)}${padRight2(shortName, 22)}${padLeft2(`x${item.qty}`, 4)}${padLeft2(lineAmt, 9)} \u2502`
    );
    const metaBits = [
      stripAllEmojis(item.sizeLabel || ""),
      `${formatINR(item.unitPricePaise)}/u`,
      `GST ${item.gstPercent}%`
    ].filter(Boolean);
    ledgerRows.push(`\u2502    ${padRight2(metaBits.join(" \xB7 "), contentW - 3)} \u2502`);
    const traceBits = [
      item.batchNumber ? `Batch ${stripAllEmojis(item.batchNumber)}` : "",
      item.hsnCode ? `HSN ${stripAllEmojis(item.hsnCode)}` : ""
    ].filter(Boolean);
    if (traceBits.length > 0) {
      ledgerRows.push(`\u2502    ${padRight2(traceBits.join(" | "), contentW - 3)} \u2502`);
    }
  });
  ledgerRows.push(`\u251C${"\u2500".repeat(innerW)}\u2524`);
  ledgerRows.push(kvLedgerRow(`Subtotal (${totalQty} ${totalQty === 1 ? "unit" : "units"})`, formatINR(order.subtotalPaise)));
  if (totalDiscountPaise > 0) {
    const discountLabel = order.couponCode ? `Savings (${stripAllEmojis(order.couponCode)})` : "Savings / Discount";
    ledgerRows.push(kvLedgerRow(discountLabel, `-${formatINR(totalDiscountPaise)}`));
  }
  ledgerRows.push(kvLedgerRow("Delivery (Direct Mill)", deliveryLabel));
  ledgerRows.push(kvLedgerRow("Taxable Value", formatINR(order.taxableValuePaise)));
  if (isTamilNadu) {
    ledgerRows.push(kvLedgerRow("CGST (2.5%)", formatINR(halfTaxPaise)));
    ledgerRows.push(kvLedgerRow("SGST (2.5%)", formatINR(otherHalfTaxPaise)));
  } else {
    ledgerRows.push(kvLedgerRow("IGST (5%) Included", formatINR(order.taxPaise)));
  }
  ledgerRows.push(`\u255E${"\u2550".repeat(innerW)}\u2561`);
  ledgerRows.push(kvLedgerRow("GRAND TOTAL (INR)", formatINR(order.totalPaise)));
  ledgerRows.push(`\u2514${"\u2500".repeat(innerW)}\u2518`);
  ledgerRows.push("```");
  const invoiceUrl = buildOrderInvoiceUrl(options.origin, safeOrderNo);
  const trackUrl = buildOrderTrackUrl(options.origin, safeOrderNo);
  const includeLinks = options.includeLinks !== false;
  const sections = [
    ...crestPlaque,
    "",
    "*\u2726 \u0BB8\u0BCD\u0BB0\u0BC0 \u0BAE\u0BC0\u0BA9\u0BBE\u0B9F\u0BCD\u0B9A\u0BBF \u0B85\u0BAE\u0BCD\u0BAE\u0BA9\u0BCD \u0BA4\u0BC1\u0BA3\u0BC8 \u2726*",
    "_\u0B86\u0BB0\u0BBE \u0BAE\u0BB0\u0B9A\u0BCD\u0B9A\u0BC6\u0B95\u0BCD\u0B95\u0BC1 \u0B8E\u0BA3\u0BCD\u0BA3\u0BC6\u0BAF\u0BCD \u0B86\u0BB2\u0BC8 \xB7 \u0BA4\u0BC2\u0BAF \u0BAE\u0BA4\u0BC1\u0BB0\u0BC8 \u0BAE\u0BB0\u0B9A\u0BCD\u0B9A\u0BC6\u0B95\u0BCD\u0B95\u0BC1_",
    "",
    "*\u2756 INVOICE & ORDER DETAILS*",
    `> \u25C8 *Invoice No:* ${safeInvoiceNo}`,
    `> \u25C8 *Order No:* *${safeOrderNo}*`,
    `> \u25C8 *Issued On:* ${formatIssuedAt(order.placedAt)}`,
    `> \u25C8 *Order Status:* ${safeStatus}`,
    `> \u25C8 *Dispatch Mode:* ${safeCourier}`,
    "",
    "*\u2756 BILLED & DELIVERED TO*",
    `> \u25C8 *Customer:* ${safeCustomerName}`,
    `> \u25C8 *Mobile:* ${safeCustomerPhone}`,
    `> \u25C8 *Address:* ${fullAddress}`,
    `> \u25C8 *Place of Supply:* ${placeOfSupply}`
  ];
  if (safeNote) {
    sections.push(`> \u25C8 *Preferences / Note:* ${safeNote}`);
  }
  sections.push("");
  sections.push("*\u2756 ITEMIZED TAX LEDGER*");
  sections.push(...ledgerRows);
  sections.push(`_In Words: ${amountWords}_`);
  sections.push("");
  sections.push("*\u2756 MILL CREDENTIALS & PURITY SEAL*");
  sections.push(`> \u25C7 *GSTIN:* ${gstin}  |  *FSSAI:* ${fssai}`);
  sections.push(`> \u25C7 *Mill Desk:* ${millPhone}`);
  sections.push(`> \u25C7 *Origin:* ${millAddress}`);
  sections.push("_\u2726 Cold-Pressed Below 42\xB0C \xB7 Unrefined \xB7 Zero Preservatives \u2726_");
  if (includeLinks) {
    sections.push("");
    sections.push("*\u2756 DIGITAL LINKS*");
    sections.push(`\u2022 *Colorful Madurai GST Invoice (Print / PDF):*`);
    sections.push(`  ${invoiceUrl}`);
    sections.push(`\u2022 *Track Live Order Status:*`);
    sections.push(`  ${trackUrl}`);
  }
  sections.push("");
  sections.push("\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501");
  sections.push("*\u0BA8\u0BA9\u0BCD\u0BB1\u0BBF! \u0BAE\u0BC0\u0BA3\u0BCD\u0B9F\u0BC1\u0BAE\u0BCD \u0BB5\u0BB0\u0BC1\u0B95 \xB7 THANK YOU FOR CHOOSING AURA*");
  sections.push("_Verified in Aura Supabase Ledger \xB7 Reply CONFIRM for fresh dispatch._");
  return sections.join("\n");
}
function generateLuxuryTextInvoice(order, options = {}) {
  const safeOrderNo = stripAllEmojis(order.orderNumber || order.id);
  const safeInvoiceNo = stripAllEmojis(order.invoiceNumber || `INV-${safeOrderNo}`);
  const invoiceUrl = buildOrderInvoiceUrl(options.origin, safeOrderNo);
  const trackUrl = buildOrderTrackUrl(options.origin, safeOrderNo);
  const textInvoice = formatLuxuryWhatsappInvoiceText(order, options);
  const whatsappUrl = buildWhatsappOrderUrl(
    options.millWhatsapp ?? options.settings?.supportWhatsapp,
    textInvoice
  );
  return {
    orderNumber: safeOrderNo,
    invoiceNumber: safeInvoiceNo,
    invoiceUrl,
    trackUrl,
    whatsappUrl,
    textInvoice
  };
}

// src/shared/seoProgrammaticData.ts
var PROGRAMMATIC_SEO_PAGES = [
  {
    slug: "wood-pressed-groundnut-oil-madurai",
    city: "Madurai",
    state: "Tamil Nadu",
    oilKey: "groundnut",
    productSlug: "wood-pressed-groundnut-oil",
    title: "Wood-Pressed Groundnut Oil in Madurai \u2014 Aura Mill",
    h1: "Pure Wood-Pressed Groundnut Oil in Madurai (Mara Chekku)",
    metaDescription: "Buy 100% pure rotary wooden Mara Chekku groundnut oil pressed fresh in East Masi Street, Madurai. Same-day Madurai delivery with NABL lab purity reports.",
    deliveryEta: "Same-day / 4\u20136 hours across Madurai",
    localAreas: ["East Masi Street", "KK Nagar", "Anna Nagar", "Simmakkal", "Tallakulam", "SS Colony", "Thirunagar"],
    highlightBenefit: "Cold-pressed below 42\xB0C from sun-dried Pollachi & Theni groundnut kernels with 0% solvent extraction.",
    cookingUses: ["Deep frying vadai & bajji without foaming", "Daily South Indian sambar & poriyal tempering", "Authentic Madurai Kari Dosa & Pongal"],
    faq: [
      {
        q: "How fast is groundnut oil delivered inside Madurai?",
        a: "Orders placed from Madurai pincodes (625001\u2013625020) are dispatched directly from our 85 East Masi Street mill within 4 to 6 hours."
      },
      {
        q: "Is Aura Chekku groundnut oil lab-tested for adulteration?",
        a: "Yes. Every batch carries a NABL lab purity report confirming 0% mineral oil, 0% argemone oil, and low Free Fatty Acid (FFA < 0.2%)."
      }
    ]
  },
  {
    slug: "wood-pressed-sesame-oil-madurai",
    city: "Madurai",
    state: "Tamil Nadu",
    oilKey: "sesame",
    productSlug: "wood-pressed-sesame-oil",
    title: "Wood-Pressed Gingelly Sesame Oil Madurai \u2014 Aura",
    h1: "Traditional Karuppu Ellu Nallennai (Sesame Oil) in Madurai",
    metaDescription: "Order pure palm-jaggery-infused wooden chekku black sesame oil (Nallennai) pressed fresh in Madurai. Ideal for idli podi, puliyodharai, and oil pulling.",
    deliveryEta: "Same-day / 4\u20136 hours across Madurai",
    localAreas: ["Madurai Main", "Goripalayam", "Koodal Nagar", "Bypass Road", "Arapalayam", "Vilangudi"],
    highlightBenefit: "Pressed from heirloom Tamil Nadu black sesame seeds with a touch of palm jaggery for authentic aroma and sesamol antioxidants.",
    cookingUses: ["Idli milagai podi & dosa drizzle", "Vatha kuzhambu, Kara kuzhambu & pickles", "Traditional Saturday oil bath & oil pulling"],
    faq: [
      {
        q: "Why does Aura Chekku add palm jaggery while pressing sesame oil?",
        a: "Traditional Madurai Mara Chekku pressing adds a tiny measure of pure Karupatti (palm jaggery) to bind moisture, preserve natural sesamol antioxidants, and deepen the nutty aroma."
      }
    ]
  },
  {
    slug: "wood-pressed-coconut-oil-madurai",
    city: "Madurai",
    state: "Tamil Nadu",
    oilKey: "coconut",
    productSlug: "wood-pressed-coconut-oil",
    title: "Wood-Pressed Coconut Oil in Madurai \u2014 Aura Mill",
    h1: "Pure Sulphur-Free Wood-Pressed Coconut Oil in Madurai",
    metaDescription: "Shop 100% edible wood-pressed coconut oil milled from sun-dried Pollachi copra in Madurai. Rich in lauric acid for cooking, hair care, and baby massage.",
    deliveryEta: "Same-day / 4\u20136 hours across Madurai",
    localAreas: ["East Masi Street", "KK Nagar", "Sellur", "Avaniyapuram", "Mattuthavani", "Pasumalai"],
    highlightBenefit: "Milled strictly from sulphur-free, sun-dried Pollachi ball copra at slow 12\u201314 RPM to keep lauric acid intact.",
    cookingUses: ["Avial, puttu & Kerala-style stir-fries", "Daily hair nourishment & scalp massage", "Gentle edible-grade skincare & baby massage"],
    faq: [
      {
        q: "Does pure wood-pressed coconut oil solidify in cool weather?",
        a: "Yes, pure unrefined coconut oil naturally solidifies below 24\xB0C \u2014 that is a natural purity indicator confirming zero mineral oil dilution."
      }
    ]
  },
  {
    slug: "cold-pressed-groundnut-oil-chennai",
    city: "Chennai",
    state: "Tamil Nadu",
    oilKey: "groundnut",
    productSlug: "wood-pressed-groundnut-oil",
    title: "Cold-Pressed Groundnut Oil in Chennai \u2014 Aura Mill",
    h1: "Fresh Madurai Wood-Pressed Groundnut Oil Delivered to Chennai",
    metaDescription: "Order fresh Madurai Mara Chekku groundnut oil delivered across Chennai in 24\u201348 hours. Unrefined, chemical-free, and FSSAI-certified with batch lab reports.",
    deliveryEta: "24\u201348 hours across Chennai",
    localAreas: ["Adyar", "Anna Nagar", "Velachery", "T. Nagar", "Mylapore", "OMR", "Tambaram", "Porur"],
    highlightBenefit: "Pressed to order in Madurai and shipped in leak-proof food-grade tins and bottles straight to Chennai kitchens.",
    cookingUses: ["High-heat crispy dosa & bajji frying", "Heart-healthy everyday Tamil cooking", "Zero chemical aftertaste or foam"],
    faq: [
      {
        q: "How is Aura Chekku oil packed for Chennai delivery?",
        a: "Every bottle and 5L tin is double-sealed with tamper-evident induction caps and cushioned corrugated sleeves so it reaches Chennai leak-free."
      }
    ]
  },
  {
    slug: "cold-pressed-sesame-oil-coimbatore",
    city: "Coimbatore",
    state: "Tamil Nadu",
    oilKey: "sesame",
    productSlug: "wood-pressed-sesame-oil",
    title: "Cold-Pressed Sesame Oil Coimbatore \u2014 Aura Chekku",
    h1: "Authentic Madurai Mara Chekku Sesame Oil in Coimbatore",
    metaDescription: "Get pure wooden chekku Nallennai (gingelly sesame oil) delivered to Coimbatore in 24\u201348 hours. Sun-dried seeds, slow wood-pressed, 100% lab-tested.",
    deliveryEta: "24\u201348 hours across Coimbatore",
    localAreas: ["RS Puram", "Race Course", "Peelamedu", "Saibaba Colony", "Gandhipuram", "Saravanampatti"],
    highlightBenefit: "Naturally filtered through cotton cloth and gravity sedimentation \u2014 zero bleaching, zero deodorizing.",
    cookingUses: ["Kongu-style gravies & thokku pickles", "Sesame oil pulling & traditional wellness", "Daily cooking rich in Vitamin E"],
    faq: [
      {
        q: "Do you supply bulk 5L and 15L tins to Coimbatore homes and restaurants?",
        a: "Yes, we ship 500ml, 1L, and 5L packs across Coimbatore and also provide GST-invoiced wholesale drums via our Wholesale Desk."
      }
    ]
  },
  {
    slug: "cold-pressed-coconut-oil-trichy",
    city: "Trichy",
    state: "Tamil Nadu",
    oilKey: "coconut",
    productSlug: "wood-pressed-coconut-oil",
    title: "Wood-Pressed Coconut Oil Trichy \u2014 Aura Oil Mill",
    h1: "Pure Wood-Pressed Coconut Oil Delivered to Trichy",
    metaDescription: "Order fresh Pollachi copra wood-pressed coconut oil from Aura Chekku Oil Mill to Trichy. Fast 24-hour dispatch from Madurai with lab purity certificates.",
    deliveryEta: "24\u201336 hours across Trichy",
    localAreas: ["Thillai Nagar", "Srirangam", "Woraiyur", "KK Nagar Trichy", "Cantonment"],
    highlightBenefit: "Single-press extraction with sweet natural coconut aroma and zero sulphur fumigation.",
    cookingUses: ["Traditional South Indian cooking & sweets", "Pure hair oil & natural skincare", "Oil pulling & Ayurvedic routines"],
    faq: [
      {
        q: "How fresh is the coconut oil dispatched to Trichy?",
        a: "Every bottle carries a pressed-on batch date milled within the last 7 days at our Madurai facility."
      }
    ]
  },
  {
    slug: "mara-chekku-groundnut-oil-bengaluru",
    city: "Bengaluru",
    state: "Karnataka",
    oilKey: "groundnut",
    productSlug: "wood-pressed-groundnut-oil",
    title: "Mara Chekku Groundnut Oil Bengaluru \u2014 Aura Mill",
    h1: "Authentic Madurai Mara Chekku Groundnut Oil in Bengaluru",
    metaDescription: "Shop direct-from-mill Madurai wooden chekku groundnut oil delivered to Bengaluru in 2\u20133 days. Unrefined, batch-tested, and rich in natural peanut aroma.",
    deliveryEta: "2\u20133 days across Bengaluru",
    localAreas: ["Indiranagar", "Koramangala", "Whitefield", "Jayanagar", "HSR Layout", "Electronic City", "Malleshwaram"],
    highlightBenefit: "Direct farm-to-mill-to-kitchen pricing without supermarket middlemen or refinery heat damage.",
    cookingUses: ["Daily tadka, sambar & dry sabzis", "Crispy snacks without oil absorption", "Clean replacement for refined vegetable oils"],
    faq: [
      {
        q: "Can Bengaluru families subscribe to monthly oil refills?",
        a: "Yes, you can add 15-day or 30-day recurring refill packs straight from your cart or WhatsApp desk."
      }
    ]
  },
  {
    slug: "wood-pressed-gingelly-oil-salem",
    city: "Salem",
    state: "Tamil Nadu",
    oilKey: "sesame",
    productSlug: "wood-pressed-sesame-oil",
    title: "Wood-Pressed Gingelly Oil Salem \u2014 Aura Chekku",
    h1: "Pure Wood-Pressed Gingelly Oil Delivered to Salem",
    metaDescription: "Buy 100% pure cold-pressed black sesame oil (Nallennai) milled in Madurai wooden chekku and delivered across Salem with NABL purity guarantee.",
    deliveryEta: "24\u201348 hours across Salem",
    localAreas: ["Fairlands", "Hasthampatti", "Alagapuram", "Ammapet", "Shevapet"],
    highlightBenefit: "Slow wooden mortar pressing retains natural lignans, Vitamin E, and healthy unsaturated fats.",
    cookingUses: ["Puliyodharai & sesame rice", "Homemade mango & garlic pickles", "Ayurvedic oil bath"],
    faq: [
      {
        q: "What is the shelf life of Aura wood-pressed gingelly oil?",
        a: "Stored in a cool, dry place away from direct sunlight, our pure sesame oil stays naturally fresh for 6 months without chemical preservatives."
      }
    ]
  },
  {
    slug: "cold-pressed-oils-thanjavur",
    city: "Thanjavur",
    state: "Tamil Nadu",
    oilKey: "all",
    title: "Cold-Pressed Chekku Oils Thanjavur \u2014 Aura Mill",
    h1: "Madurai Wood-Pressed Chekku Oils Delivered to Thanjavur",
    metaDescription: "Shop pure wood-pressed groundnut, sesame, and coconut oils plus sprouted kali mixes delivered directly from Madurai to Thanjavur in 24\u201348 hours.",
    deliveryEta: "24\u201348 hours across Thanjavur",
    localAreas: ["Medical College Road", "Membalam", "Srinivasapuram", "Kumbakonam", "Pattukkottai"],
    highlightBenefit: "Full Madurai chekku pantry \u2014 groundnut, sesame, coconut oils, sprouted ulundhu kali, and herbal jaggery.",
    cookingUses: ["Complete family cooking oil rotation", "Post-partum & children nutrition mixes", "Festive traditional sweets"],
    faq: [
      {
        q: "Can I order a family combo pack to Thanjavur?",
        a: "Yes, combine Groundnut, Sesame, and Coconut oils in one order for direct mill dispatch to Thanjavur."
      }
    ]
  },
  {
    slug: "wood-pressed-oils-tirunelveli",
    city: "Tirunelveli",
    state: "Tamil Nadu",
    oilKey: "all",
    title: "Wood-Pressed Oils Tirunelveli \u2014 Aura Chekku Mill",
    h1: "Pure Wood-Pressed Mara Chekku Oils in Tirunelveli",
    metaDescription: "Order fresh Madurai wood-pressed groundnut, gingelly, and coconut oils delivered to Tirunelveli and Palayamkottai within 24 hours.",
    deliveryEta: "24 hours across Tirunelveli",
    localAreas: ["Palayamkottai", "Vannarpettai", "Tirunelveli Town", "Melapalayam", "Tuticorin"],
    highlightBenefit: "Fast southern Tamil Nadu dispatch straight from our Madurai East Masi Street oil mill.",
    cookingUses: ["Tirunelveli traditional curries & snacks", "Daily wholesome family meals", "Direct WhatsApp repeat orders"],
    faq: [
      {
        q: "Do you support direct WhatsApp ordering for Tirunelveli customers?",
        a: "Yes! Build your cart online and send it in one tap to our Madurai WhatsApp order desk (+91 99435 17648)."
      }
    ]
  },
  {
    slug: "cold-pressed-groundnut-oil-erode",
    city: "Erode",
    state: "Tamil Nadu",
    oilKey: "groundnut",
    productSlug: "wood-pressed-groundnut-oil",
    title: "Cold-Pressed Groundnut Oil Erode \u2014 Aura Chekku",
    h1: "Pure Cold-Pressed Groundnut Oil Delivered to Erode",
    metaDescription: "Buy 100% pure unrefined wooden chekku groundnut oil delivered across Erode with transparent batch lab tests and direct mill pricing.",
    deliveryEta: "24\u201348 hours across Erode",
    localAreas: ["Perundurai Road", "Brough Road", "Veerappanchatram", "Gobichettipalayam", "Bhavani"],
    highlightBenefit: "Single-origin groundnuts slow-pressed in Vagai wood chekku for rich taste and zero cholesterol.",
    cookingUses: ["Daily cooking & stir frying", "Traditional Kongu festival snacks", "Healthy family nutrition"],
    faq: [
      {
        q: "How can I verify my oil batch purity report?",
        a: "Every bottle carries a batch code matching our NABL lab test values published on our Our Process page."
      }
    ]
  },
  {
    slug: "traditional-chekku-oils-hyderabad",
    city: "Hyderabad",
    state: "Telangana",
    oilKey: "all",
    title: "Traditional Chekku Oils Hyderabad \u2014 Aura Mill",
    h1: "Authentic Madurai Mara Chekku Oils Delivered to Hyderabad",
    metaDescription: "Order traditional Tamil Nadu wood-pressed groundnut, sesame, and coconut oils shipped fresh from Madurai to Hyderabad in 2\u20134 days.",
    deliveryEta: "2\u20134 days across Hyderabad",
    localAreas: ["Gachibowli", "HITEC City", "Banjara Hills", "Jubilee Hills", "Madhapur", "Kondapur", "Secunderabad"],
    highlightBenefit: "Authentic South Indian Mara Chekku aroma delivered pan-India in tamper-proof food-grade packaging.",
    cookingUses: ["Andhra & Telangana avakaya pickles (sesame oil)", "Crispy deep frying (groundnut oil)", "Pure edible & hair care (coconut oil)"],
    faq: [
      {
        q: "Is Aura wood-pressed sesame oil good for homemade Andhra pickles?",
        a: "Yes! Our unrefined karuppu ellu sesame oil has rich natural sesamol antioxidants that keep pickles aromatic and fresh for months."
      }
    ]
  }
];
var OIL_COMPARISON_ROWS = [
  {
    criterion: "Extraction Temperature",
    auraChekku: "Cool 36\xB0C\u201342\xB0C (Slow 12\u201314 RPM Vagai Wood)",
    refinedOil: "200\xB0C\u2013260\xB0C (High-heat refining & deodorizing)",
    steelExpeller: "85\xB0C\u2013120\xB0C (High friction metal screw)",
    winner: "aura"
  },
  {
    criterion: "Chemical Solvents (Hexane)",
    auraChekku: "0% \u2014 Strictly mechanical wooden pressing",
    refinedOil: "Uses petroleum-derived hexane solvent",
    steelExpeller: "0% solvent, but heat-degraded nutrients",
    winner: "aura"
  },
  {
    criterion: "Bleaching, Deodorizing & Anti-Foaming",
    auraChekku: "None \u2014 Naturally sun-settled & cloth-filtered",
    refinedOil: "Caustic soda, bleaching earth & TBHQ preservatives",
    steelExpeller: "Often hot-filtered with filter-aid powders",
    winner: "aura"
  },
  {
    criterion: "Natural Antioxidants (Vitamin E / Sesamol / Lauric Acid)",
    auraChekku: "100% preserved intact in raw oil",
    refinedOil: "Stripped during refining; synthetic vitamins added back",
    steelExpeller: "Partially oxidized by metal friction heat",
    winner: "aura"
  },
  {
    criterion: "Batch Lab Purity Transparency",
    auraChekku: "NABL lab report per batch (FFA, Peroxide, 0% Mineral Oil)",
    refinedOil: "Blended bulk tanker lots; no batch report",
    steelExpeller: "Rarely lab-tested per batch",
    winner: "aura"
  },
  {
    criterion: "Aroma, Taste & Kitchen Yield",
    auraChekku: "Rich natural aroma \u2014 uses 25\u201330% less oil per dish",
    refinedOil: "Odorless, bland, heavy absorption in fried food",
    steelExpeller: "Mild roasted smell; lighter nutrient density",
    winner: "aura"
  },
  {
    criterion: "Source Traceability",
    auraChekku: "Direct Madurai Mill (85 East Masi St, FSSAI 12423008001942)",
    refinedOil: "Anonymous multi-country commodity pools",
    steelExpeller: "Contract-packed reseller brands",
    winner: "aura"
  }
];
var COMPARISON_FAQ_ITEMS = [
  {
    q: "Why is Aura wood-pressed chekku oil slightly costlier than refined supermarket oil?",
    a: "It takes roughly 2.5 to 3 kg of high-grade sun-dried groundnuts or sesame seeds to cold-press 1 litre of pure Mara Chekku oil without chemical solvents. Because it is nutrient-dense and unblended, families typically use 25\u201330% less oil per meal."
  },
  {
    q: "Is cold-pressed groundnut oil safe for Indian deep frying?",
    a: "Yes! Unrefined wood-pressed groundnut oil has a high natural smoke point (~215\xB0C\u2013225\xB0C) and rich monounsaturated fats (MUFA), making it ideal for tadka, dosa, and deep-frying snacks without foaming."
  },
  {
    q: "What is the difference between steel expeller cold-pressed oil and wooden Mara Chekku oil?",
    a: 'Even "cold-pressed" steel expellers generate 85\xB0C\u2013110\xB0C friction heat inside metal barrels. Our traditional wooden Vagai Mara Chekku rotates slowly at 12\u201314 RPM, keeping the oil genuinely cool below 42\xB0C.'
  }
];

// src/shared/seoStructuredData.ts
var DEFAULT_MILL_SETTINGS = {
  businessName: "Aura Chekku Oil Mill",
  legalName: "Aura Chekku Oil Mill",
  gstin: "33AABCA9842F1Z5",
  fssaiNumber: "12423008001942",
  supportPhone: "+91 99441 63620",
  supportWhatsapp: "+919943517648",
  supportEmail: "care@aurachekku.in",
  address: "85, E Masi St, Kamarajar Salai, Madurai Main, Madurai, Tamil Nadu 625001"
};
var MADURAI_MILL_GEO = {
  latitude: 9.9195,
  longitude: 78.1193
};
var PUBLIC_INDEXABLE_STATIC_PATHS = [
  "/",
  "/shop",
  "/compare",
  "/our-process",
  "/about",
  "/wholesale",
  "/blog",
  "/offers",
  "/aura-drops",
  "/contact",
  "/policies"
];
function normalizeOrigin(origin) {
  const trimmed = (origin || "").trim();
  if (!trimmed) return "https://aurachekkuoilmill.in";
  return trimmed.replace(/\/+$/, "");
}
function normalizePathname(rawPath) {
  const withoutHash = (rawPath || "/").split("#")[0] || "/";
  const withoutQuery = withoutHash.split("?")[0] || "/";
  const collapsed = withoutQuery.replace(/\/{2,}/g, "/");
  if (!collapsed || collapsed === "/") return "/";
  const ensuredLeading = collapsed.startsWith("/") ? collapsed : `/${collapsed}`;
  return ensuredLeading.length > 1 ? ensuredLeading.replace(/\/+$/, "") : "/";
}
function resolveCanonicalUrl(origin, rawPath) {
  const base = normalizeOrigin(origin);
  const cleanPath = normalizePathname(rawPath);
  return cleanPath === "/" ? `${base}/` : `${base}${cleanPath}`;
}
function resolveAbsoluteAssetUrl(origin, assetPath) {
  const base = normalizeOrigin(origin);
  const trimmed = (assetPath || "").trim();
  if (!trimmed) return `${base}/pwa-512x512.png`;
  if (/^https?:\/\//i.test(trimmed)) return trimmed;
  if (trimmed.startsWith("/")) return `${base}${trimmed}`;
  return `${base}/${trimmed}`;
}
function escapeXml(value) {
  return value.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;").replace(/'/g, "&apos;");
}
function buildSitemapXml(origin, products, lastModDate = (/* @__PURE__ */ new Date()).toISOString().slice(0, 10)) {
  const base = normalizeOrigin(origin);
  const entries = PUBLIC_INDEXABLE_STATIC_PATHS.map((p) => ({
    loc: resolveCanonicalUrl(base, p),
    changefreq: p === "/" || p === "/shop" ? "daily" : "weekly",
    priority: p === "/" ? "1.0" : p === "/shop" ? "0.9" : p === "/compare" ? "0.85" : "0.7",
    ...p === "/" ? {
      imageUrl: resolveAbsoluteAssetUrl(base, "/assets/aistudio/image_321b9757.png"),
      imageTitle: "Aura Chekku Oil Mill Madurai Wooden Mara Chekku"
    } : {}
  }));
  for (const prod of products) {
    if (prod.status !== "live" || !prod.slug) continue;
    entries.push({
      loc: resolveCanonicalUrl(base, `/product/${prod.slug}`),
      changefreq: "weekly",
      priority: "0.85",
      imageUrl: prod.images?.[0] ? resolveAbsoluteAssetUrl(base, prod.images[0]) : void 0,
      imageTitle: prod.nameEn
    });
  }
  for (const prog of PROGRAMMATIC_SEO_PAGES) {
    entries.push({
      loc: resolveCanonicalUrl(base, `/oils/${prog.slug}`),
      changefreq: "weekly",
      priority: "0.8"
    });
  }
  const urlsXml = entries.map((entry) => {
    const hreflangXml = [
      `    <xhtml:link rel="alternate" hreflang="en-IN" href="${escapeXml(entry.loc)}" />`,
      `    <xhtml:link rel="alternate" hreflang="ta-IN" href="${escapeXml(entry.loc)}" />`,
      `    <xhtml:link rel="alternate" hreflang="x-default" href="${escapeXml(entry.loc)}" />`
    ].join("\n");
    const imageXml = entry.imageUrl ? `
    <image:image>
      <image:loc>${escapeXml(entry.imageUrl)}</image:loc>${entry.imageTitle ? `
      <image:title>${escapeXml(entry.imageTitle)}</image:title>` : ""}
    </image:image>` : "";
    return `  <url>
    <loc>${escapeXml(entry.loc)}</loc>
    <lastmod>${escapeXml(lastModDate)}</lastmod>
    <changefreq>${entry.changefreq}</changefreq>
    <priority>${entry.priority}</priority>
${hreflangXml}${imageXml}
  </url>`;
  }).join("\n");
  return `<?xml version="1.0" encoding="UTF-8"?>
<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9" xmlns:xhtml="http://www.w3.org/1999/xhtml" xmlns:image="http://www.google.com/schemas/sitemap-image/1.1">
${urlsXml}
</urlset>
`;
}
function buildRobotsTxt(origin) {
  const base = normalizeOrigin(origin);
  return [
    "User-agent: *",
    "Allow: /",
    "Disallow: /admin",
    "Disallow: /checkout",
    "Disallow: /order-success",
    "Disallow: /account",
    "Disallow: /login",
    "Disallow: /api/",
    "",
    "# AI Search & GEO Crawlers (Explicitly Allowed for Public Storefront)",
    "User-agent: GPTBot",
    "Allow: /",
    "Disallow: /admin",
    "Disallow: /api/",
    "",
    "User-agent: OAI-SearchBot",
    "Allow: /",
    "Disallow: /admin",
    "Disallow: /api/",
    "",
    "User-agent: PerplexityBot",
    "Allow: /",
    "Disallow: /admin",
    "Disallow: /api/",
    "",
    "User-agent: ClaudeBot",
    "Allow: /",
    "Disallow: /admin",
    "Disallow: /api/",
    "",
    `Sitemap: ${base}/sitemap.xml`,
    `# AI Search Discovery: ${base}/llms.txt`,
    ""
  ].join("\n");
}

// src/shared/seoSuite.ts
function buildLlmsTxt(origin, products, settings, full = false) {
  const base = normalizeOrigin(origin);
  const s = { ...DEFAULT_MILL_SETTINGS, ...settings || {} };
  const liveProducts = products.filter((p) => p.status === "live");
  const lines = [
    `# ${s.businessName}`,
    "",
    `> Traditional Madurai rotary wooden Mara Chekku oil mill crafting 100% pure, unrefined, NABL lab-tested cold-pressed groundnut, gingelly sesame, and coconut oils, traditional sprouted kali mixes, and herbal jaggery.`,
    "",
    "## Verified Business Identity (E-E-A-T & Local NAP)",
    `- Brand Name: ${s.businessName} (Tamil: \u0B86\u0BB0\u0BBE \u0BAE\u0BB0\u0B9A\u0BCD\u0B9A\u0BC6\u0B95\u0BCD\u0B95\u0BC1 \u0B8E\u0BA3\u0BCD\u0BA3\u0BC6\u0BAF\u0BCD \u0B86\u0BB2\u0BC8)`,
    `- Mill Address: ${s.address}`,
    `- Geo Coordinates: ${MADURAI_MILL_GEO.latitude}, ${MADURAI_MILL_GEO.longitude} (Madurai, Tamil Nadu, India)`,
    `- Phone: ${s.supportPhone}`,
    `- WhatsApp Order Desk: ${s.supportWhatsapp}`,
    `- Support Email: ${s.supportEmail}`,
    `- FSSAI License: ${s.fssaiNumber}`,
    `- GSTIN: ${s.gstin}`,
    `- Operating Hours: Monday\u2013Saturday, 09:00\u201320:30 IST`,
    `- Languages Supported: English (en-IN), Tamil (ta-IN)`,
    "",
    "## Core Storefront Pages",
    `- Home: ${base}/`,
    `- Shop All Products: ${base}/shop`,
    `- Wood-Pressed Chekku vs Refined Oil Comparison: ${base}/compare`,
    `- Our Wooden Chekku Process & Lab Reports: ${base}/our-process`,
    `- About Our Madurai Mill: ${base}/about`,
    `- Wholesale & Bulk Supply: ${base}/wholesale`,
    `- Oil Purity Journal & Recipes: ${base}/blog`,
    `- Contact & Madurai Store Map: ${base}/contact`,
    `- XML Sitemap: ${base}/sitemap.xml`,
    "",
    "## Live Product Catalog (Direct Mill Pricing in INR)"
  ];
  for (const prod of liveProducts) {
    const activeVars = prod.variants.filter((v) => v.isActive);
    const prices = activeVars.map((v) => `${v.sizeLabel}: \u20B9${(v.pricePaise / 100).toFixed(0)}`).join(", ");
    lines.push(`- [${prod.nameEn}](${base}/product/${prod.slug}): ${prod.descriptionEn}${prices ? ` | Packs: ${prices}` : ""}`);
  }
  lines.push("", "## City Delivery & Local Oil Guides");
  for (const page of PROGRAMMATIC_SEO_PAGES) {
    lines.push(`- [${page.h1}](${base}/oils/${page.slug}) \u2014 ${page.deliveryEta}`);
  }
  if (full) {
    lines.push("", "## Key Factual Answers (Citation-Ready for AI Search)");
    for (const row of OIL_COMPARISON_ROWS) {
      lines.push(`- **${row.criterion}**: Aura Chekku = ${row.auraChekku} vs Refined Oil = ${row.refinedOil}`);
    }
    lines.push("", "## Frequently Asked Questions");
    for (const item of COMPARISON_FAQ_ITEMS) {
      lines.push(`- **Q: ${item.q}**
  A: ${item.a}`);
    }
  }
  return `${lines.join("\n")}
`;
}

// src/server/firebaseTokenVerify.ts
import crypto2 from "node:crypto";
import fs3 from "node:fs";
import path3 from "node:path";

// firebase-applet-config.json
var firebase_applet_config_default = {
  projectId: "atomic-yolk-75v9p",
  appId: "1:775465786287:web:17d3a1bfa6aabcd1a1ad5a",
  apiKey: "AIzaSyBo_3MoeytJC0S4_q3VTsLPrtl6gPMVJ9k",
  authDomain: "atomic-yolk-75v9p.firebaseapp.com",
  firestoreDatabaseId: "ai-studio-aurachekkuoilmil-e43b0916-c426-42ef-849a-cbf5ef8c73a9",
  storageBucket: "atomic-yolk-75v9p.firebasestorage.app",
  messagingSenderId: "775465786287",
  measurementId: "",
  oAuthClientId: "775465786287-rr4mje4avmm26kbka9qkmd1l0tn78n3v.apps.googleusercontent.com",
  recaptchaSiteKey: ""
};

// src/server/firebaseTokenVerify.ts
var GOOGLE_SECURETOKEN_CERTS_URL = "https://www.googleapis.com/robot/v1/metadata/x509/securetoken@system.gserviceaccount.com";
var cachedCerts = null;
var cachedProjectId = null;
function loadFirebaseProjectId() {
  if (cachedProjectId) return cachedProjectId;
  const fromEnv = (process.env.FIREBASE_PROJECT_ID || process.env.VITE_FIREBASE_PROJECT_ID || "").trim();
  if (fromEnv) {
    cachedProjectId = fromEnv;
    return cachedProjectId;
  }
  try {
    const configPath = path3.resolve(process.cwd(), "firebase-applet-config.json");
    if (fs3.existsSync(configPath)) {
      const parsed = JSON.parse(fs3.readFileSync(configPath, "utf-8"));
      if (parsed.projectId && typeof parsed.projectId === "string") {
        cachedProjectId = parsed.projectId.trim();
        return cachedProjectId;
      }
    }
  } catch {
  }
  const bundledId = typeof firebase_applet_config_default?.projectId === "string" ? firebase_applet_config_default.projectId.trim() : "";
  if (bundledId) {
    cachedProjectId = bundledId;
    return cachedProjectId;
  }
  return "";
}
function base64UrlDecodeToBuffer(segment) {
  const padded = segment.replace(/-/g, "+").replace(/_/g, "/") + "=".repeat((4 - segment.length % 4) % 4);
  return Buffer.from(padded, "base64");
}
function parseMaxAgeSeconds(cacheControl) {
  if (!cacheControl) return 3600;
  const match = cacheControl.match(/max-age=(\d+)/i);
  if (!match) return 3600;
  const sec = Number(match[1]);
  return Number.isFinite(sec) && sec > 60 ? Math.min(sec, 86400) : 3600;
}
async function fetchGoogleSecureTokenCerts(forceRefresh = false) {
  const now = Date.now();
  if (!forceRefresh && cachedCerts && cachedCerts.expiresAtMs > now) {
    return cachedCerts.certs;
  }
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 8e3);
  try {
    const res = await fetch(GOOGLE_SECURETOKEN_CERTS_URL, {
      signal: controller.signal,
      headers: { Accept: "application/json" }
    });
    if (!res.ok) {
      throw new Error(`Failed to fetch Google SecureToken certificates (HTTP ${res.status})`);
    }
    const certs = await res.json();
    const maxAgeSec = parseMaxAgeSeconds(res.headers.get("cache-control"));
    cachedCerts = {
      certs,
      expiresAtMs: now + maxAgeSec * 1e3
    };
    return certs;
  } finally {
    clearTimeout(timeout);
  }
}
function verifyFirebaseJwtWithCerts(idToken, projectId, certs, nowEpochSeconds = Math.floor(Date.now() / 1e3)) {
  if (!projectId) {
    throw new Error("Firebase project ID is not configured on the server.");
  }
  const parts = String(idToken || "").trim().split(".");
  if (parts.length !== 3) {
    throw new Error("Malformed Firebase ID token.");
  }
  const [headerB64, payloadB64, sigB64] = parts;
  let header;
  let payload;
  try {
    header = JSON.parse(base64UrlDecodeToBuffer(headerB64).toString("utf-8"));
    payload = JSON.parse(base64UrlDecodeToBuffer(payloadB64).toString("utf-8"));
  } catch {
    throw new Error("Unable to parse Firebase ID token payload.");
  }
  if (header.alg !== "RS256") {
    throw new Error(`Unsupported Firebase token algorithm: ${String(header.alg || "none")}`);
  }
  if (!header.kid || !certs[header.kid]) {
    throw new Error("Unknown Firebase signing key ID (kid).");
  }
  const signingInput = `${headerB64}.${payloadB64}`;
  const signature = base64UrlDecodeToBuffer(sigB64);
  const verifier = crypto2.createVerify("RSA-SHA256");
  verifier.update(signingInput);
  verifier.end();
  const isSignatureValid = verifier.verify(certs[header.kid], signature);
  if (!isSignatureValid) {
    throw new Error("Invalid Firebase ID token signature.");
  }
  const expectedIssuer = `https://securetoken.google.com/${projectId}`;
  const aud = String(payload.aud || "");
  const iss = String(payload.iss || "");
  const sub = String(payload.sub || "").trim();
  const exp = Number(payload.exp || 0);
  const iat = Number(payload.iat || 0);
  const authTime = Number(payload.auth_time || iat || 0);
  if (aud !== projectId) {
    throw new Error("Firebase ID token audience mismatch.");
  }
  if (iss !== expectedIssuer) {
    throw new Error("Firebase ID token issuer mismatch.");
  }
  if (!sub || sub.length > 128) {
    throw new Error("Firebase ID token subject (uid) is missing or invalid.");
  }
  if (!Number.isFinite(exp) || exp <= nowEpochSeconds - 60) {
    throw new Error("Firebase ID token has expired. Please sign in again.");
  }
  if (!Number.isFinite(iat) || iat > nowEpochSeconds + 300) {
    throw new Error("Firebase ID token issued-at timestamp is invalid.");
  }
  if (authTime > nowEpochSeconds + 300) {
    throw new Error("Firebase ID token auth_time timestamp is invalid.");
  }
  const firebaseClaims = payload.firebase && typeof payload.firebase === "object" ? payload.firebase : {};
  return {
    uid: sub,
    email: typeof payload.email === "string" ? payload.email.trim().toLowerCase() : "",
    emailVerified: payload.email_verified === true,
    phoneNumber: typeof payload.phone_number === "string" ? payload.phone_number.trim() : "",
    name: typeof payload.name === "string" ? payload.name.trim() : "",
    picture: typeof payload.picture === "string" ? payload.picture.trim() : "",
    signInProvider: String(firebaseClaims.sign_in_provider || "firebase"),
    authTime,
    issuedAt: iat,
    expiresAt: exp
  };
}
async function verifyFirebaseIdToken(idToken, projectIdOverride) {
  const projectId = (projectIdOverride || loadFirebaseProjectId()).trim();
  const certs = await fetchGoogleSecureTokenCerts(false);
  try {
    return verifyFirebaseJwtWithCerts(idToken, projectId, certs);
  } catch (err) {
    if (err instanceof Error && err.message.includes("Unknown Firebase signing key ID")) {
      const freshCerts = await fetchGoogleSecureTokenCerts(true);
      return verifyFirebaseJwtWithCerts(idToken, projectId, freshCerts);
    }
    throw err;
  }
}

// src/shared/accountPersistence.ts
function sanitizeCartLines(rawLines) {
  if (!Array.isArray(rawLines)) return [];
  const byVariant = /* @__PURE__ */ new Map();
  for (const item of rawLines) {
    if (!item || typeof item !== "object") continue;
    const raw = item;
    const productId = String(raw.productId || "").trim();
    const variantId = String(raw.variantId || "").trim();
    const qty = Math.floor(Number(raw.qty || 0));
    if (!productId || !variantId || !Number.isFinite(qty) || qty <= 0) continue;
    const subscribeDays = raw.subscribeDays === 15 || raw.subscribeDays === 30 ? raw.subscribeDays : void 0;
    const existing = byVariant.get(variantId);
    if (existing) {
      existing.qty += qty;
      if (subscribeDays) existing.subscribeDays = subscribeDays;
    } else {
      byVariant.set(variantId, {
        productId,
        variantId,
        qty,
        ...subscribeDays ? { subscribeDays } : {}
      });
    }
  }
  return Array.from(byVariant.values());
}
function mergeCartLines(serverLines, localLines) {
  const cleanServer = sanitizeCartLines(serverLines);
  const cleanLocal = sanitizeCartLines(localLines);
  if (cleanServer.length === 0) return cleanLocal;
  if (cleanLocal.length === 0) return cleanServer;
  const merged = /* @__PURE__ */ new Map();
  for (const line of cleanServer) {
    merged.set(line.variantId, { ...line });
  }
  for (const line of cleanLocal) {
    const existing = merged.get(line.variantId);
    if (existing) {
      existing.qty = Math.max(existing.qty, line.qty);
      if (line.subscribeDays) existing.subscribeDays = line.subscribeDays;
    } else {
      merged.set(line.variantId, { ...line });
    }
  }
  return Array.from(merged.values());
}
function matchCustomerAccount(customers, query) {
  const cleanId = String(query.customerId || "").trim();
  const cleanUid = String(query.uid || "").trim();
  const cleanEmail = String(query.email || "").trim().toLowerCase();
  const normalizedPhone = query.phone ? normalizeIndianPhone(query.phone) : null;
  if (cleanId) {
    const byId = customers.find((c) => c.id === cleanId);
    if (byId) return byId;
  }
  if (cleanUid) {
    const byUid = customers.find((c) => Boolean(c.uid) && c.uid === cleanUid);
    if (byUid) return byUid;
  }
  if (cleanEmail) {
    const byEmail = customers.find(
      (c) => Boolean(c.email) && c.email.trim().toLowerCase() === cleanEmail
    );
    if (byEmail) return byEmail;
  }
  if (normalizedPhone) {
    const byPhone = customers.find((c) => {
      const custPhone = c.phone ? normalizeIndianPhone(c.phone) || c.phone.trim() : "";
      return Boolean(custPhone) && custPhone === normalizedPhone;
    });
    if (byPhone) return byPhone;
  }
  return void 0;
}
function filterOrdersForCustomer(orders, customer) {
  const cleanId = String(customer.id || "").trim();
  const cleanUid = String(customer.uid || "").trim();
  const cleanEmail = String(customer.email || "").trim().toLowerCase();
  const normalizedPhone = customer.phone ? normalizeIndianPhone(customer.phone) || customer.phone.trim() : "";
  return orders.filter((o) => {
    if (cleanId && o.customerId === cleanId) return true;
    if (cleanUid && o.uid && o.uid === cleanUid) return true;
    if (cleanEmail && o.customerEmail && o.customerEmail.trim().toLowerCase() === cleanEmail) return true;
    if (normalizedPhone) {
      const orderPhone = o.customerPhone ? normalizeIndianPhone(o.customerPhone) || o.customerPhone.trim() : "";
      if (orderPhone && orderPhone === normalizedPhone) return true;
    }
    return false;
  }).sort((a, b) => new Date(b.placedAt).getTime() - new Date(a.placedAt).getTime());
}
function upsertCustomerAddress(addresses, customerId, incoming) {
  const cleanCustomerId = String(customerId || "").trim();
  const normLine1 = String(incoming.line1 || "").trim().toLowerCase().replace(/\s+/g, " ");
  const normPin = String(incoming.pincode || "").replace(/\D/g, "").slice(0, 6);
  const existing = addresses.find(
    (a) => a.customerId === cleanCustomerId && a.line1.trim().toLowerCase().replace(/\s+/g, " ") === normLine1 && a.pincode.replace(/\D/g, "").slice(0, 6) === normPin
  );
  if (existing) {
    const updated = {
      ...existing,
      name: incoming.name || existing.name,
      phone: incoming.phone || existing.phone,
      city: incoming.city || existing.city,
      state: incoming.state || existing.state || "Tamil Nadu",
      line2: incoming.line2 ?? existing.line2,
      landmark: incoming.landmark ?? existing.landmark
    };
    const nextList2 = addresses.map((a) => a.id === existing.id ? updated : a);
    return { addresses: nextList2, savedAddress: updated, inserted: false };
  }
  const hasExistingForCustomer = addresses.some((a) => a.customerId === cleanCustomerId);
  const savedAddress = {
    id: incoming.id && !addresses.some((a) => a.id === incoming.id) ? incoming.id : `addr-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
    customerId: cleanCustomerId,
    name: incoming.name || "Customer",
    phone: incoming.phone || "",
    line1: incoming.line1.trim(),
    line2: incoming.line2 || "",
    landmark: incoming.landmark || "",
    city: incoming.city.trim(),
    state: (incoming.state || "Tamil Nadu").trim(),
    pincode: normPin || incoming.pincode.trim(),
    isDefault: incoming.isDefault ?? !hasExistingForCustomer
  };
  const nextList = savedAddress.isDefault ? [
    savedAddress,
    ...addresses.map((a) => a.customerId === cleanCustomerId ? { ...a, isDefault: false } : a)
  ] : [savedAddress, ...addresses];
  return { addresses: nextList, savedAddress, inserted: true };
}

// src/shared/supabaseAuth.ts
var SESSION_COOKIE_NAME = "aura_session";
var GUEST_COOKIE_NAME = "aura_guest_id";
function parseCookieHeader(cookieHeader) {
  const out = {};
  if (!cookieHeader || typeof cookieHeader !== "string") return out;
  for (const part of cookieHeader.split(";")) {
    const idx = part.indexOf("=");
    if (idx <= 0) continue;
    const key = part.slice(0, idx).trim();
    const rawVal = part.slice(idx + 1).trim();
    if (!key) continue;
    try {
      out[key] = decodeURIComponent(rawVal);
    } catch {
      out[key] = rawVal;
    }
  }
  return out;
}
function extractBearerToken(authHeader) {
  if (!authHeader || typeof authHeader !== "string") return null;
  const match = authHeader.trim().match(/^Bearer\s+(.+)$/i);
  const token = match?.[1]?.trim() || "";
  return token.length >= 16 ? token : null;
}
function normalizeEmail(raw) {
  return String(raw || "").trim().toLowerCase();
}
function buildGuestCartCustomerId(guestId) {
  const clean = String(guestId || "").trim().replace(/[^a-zA-Z0-9_-]/g, "").slice(0, 64);
  return clean ? `guest:${clean}` : "";
}
function sanitizeCustomerForClient(customer) {
  if (!customer) return null;
  const copy = { ...customer };
  delete copy.passwordHash;
  delete copy.password_hash;
  return copy;
}
function buildCookieHeaderValue(name, value, opts) {
  const parts = [
    `${name}=${encodeURIComponent(value)}`,
    "Path=/",
    `Max-Age=${Math.max(0, Math.floor(opts.maxAgeSeconds))}`
  ];
  if (opts.httpOnly !== false) parts.push("HttpOnly");
  if (opts.secure) {
    parts.push("SameSite=None", "Secure", "Partitioned");
  } else {
    parts.push("SameSite=Lax");
  }
  return parts.join("; ");
}

// src/server/authCrypto.ts
import crypto3 from "crypto";
var SCRYPT_KEYLEN = 64;
async function hashPassword(password) {
  const salt = crypto3.randomBytes(16).toString("hex");
  const derived = await new Promise((resolve, reject) => {
    crypto3.scrypt(password, salt, SCRYPT_KEYLEN, (err, key) => {
      if (err) reject(err);
      else resolve(key);
    });
  });
  return `scrypt:${salt}:${derived.toString("hex")}`;
}
async function verifyPassword(password, storedHash) {
  const parts = String(storedHash || "").split(":");
  if (parts.length !== 3 || parts[0] !== "scrypt") return false;
  const [, salt, expectedHex] = parts;
  if (!salt || !expectedHex) return false;
  try {
    const derived = await new Promise((resolve, reject) => {
      crypto3.scrypt(password, salt, SCRYPT_KEYLEN, (err, key) => {
        if (err) reject(err);
        else resolve(key);
      });
    });
    const expectedBuf = Buffer.from(expectedHex, "hex");
    if (derived.length !== expectedBuf.length) return false;
    return crypto3.timingSafeEqual(derived, expectedBuf);
  } catch {
    return false;
  }
}
function generateOpaqueToken(bytes = 32) {
  return crypto3.randomBytes(bytes).toString("base64url");
}
function hashSessionToken(token) {
  return crypto3.createHash("sha256").update(String(token || "")).digest("hex");
}

// src/shared/adminAuth.ts
var ADMIN_SESSION_COOKIE_NAME = "aura_admin_session";
var ADMIN_CSRF_HEADER_VALUE = "AuraAdmin";
var ADMIN_SESSION_TTL_MS = 12 * 60 * 60 * 1e3;
function normalizeAdminUsername(raw) {
  return String(raw || "").trim();
}
function usernamesMatch(a, b) {
  const cleanA = normalizeAdminUsername(a).toLowerCase();
  const cleanB = normalizeAdminUsername(b).toLowerCase();
  return cleanA.length > 0 && cleanA === cleanB;
}
function validateAdminCredentialsInput(username, password) {
  const cleanUser = normalizeAdminUsername(username);
  const cleanPass = String(password || "");
  if (cleanUser.length < 3 || cleanUser.length > 64) {
    return { ok: false, message: "Admin ID must be between 3 and 64 characters." };
  }
  if (cleanPass.length < 6 || cleanPass.length > 128) {
    return { ok: false, message: "Admin password must be between 6 and 128 characters." };
  }
  return { ok: true, username: cleanUser, password: cleanPass };
}
function isAdminSessionExpired(expiresAt, nowMs = Date.now()) {
  if (!expiresAt) return true;
  const ts = new Date(expiresAt).getTime();
  if (!Number.isFinite(ts)) return true;
  return ts <= nowMs;
}
function maskAdminSessionId(sessionId) {
  const raw = String(sessionId || "").trim();
  if (!raw) return null;
  if (raw.length <= 10) return raw;
  return `${raw.slice(0, 6)}\u2026${raw.slice(-4)}`;
}
function buildActiveInstanceInfo(record, nowMs = Date.now()) {
  if (!record || !record.activeSessionTokenHash || isAdminSessionExpired(record.activeSessionExpiresAt, nowMs)) {
    return {
      active: false,
      sessionIdMasked: null,
      deviceLabel: null,
      startedAt: null,
      lastSeenAt: null,
      expiresAt: null
    };
  }
  return {
    active: true,
    sessionIdMasked: maskAdminSessionId(record.activeSessionId),
    deviceLabel: record.activeSessionDevice || "Unknown browser",
    startedAt: record.activeSessionStartedAt,
    lastSeenAt: record.activeSessionLastSeenAt,
    expiresAt: record.activeSessionExpiresAt
  };
}
function evaluateSingleInstanceLock(params) {
  const nowMs = params.nowMs ?? Date.now();
  const hasLiveSession = Boolean(params.activeTokenHash) && !isAdminSessionExpired(params.activeExpiresAt, nowMs);
  if (!hasLiveSession) return "allow";
  if (params.callerTokenHash && params.callerTokenHash === params.activeTokenHash) {
    return "allow";
  }
  if (params.forceTakeover) return "replace";
  return "conflict";
}
function describeUserAgent(uaRaw) {
  const ua = String(uaRaw || "");
  if (!ua) return "Browser Session";
  let browser = "Browser";
  if (/Edg\//i.test(ua)) browser = "Edge";
  else if (/Chrome\//i.test(ua) && !/Chromium/i.test(ua)) browser = "Chrome";
  else if (/Firefox\//i.test(ua)) browser = "Firefox";
  else if (/Safari\//i.test(ua) && !/Chrome\//i.test(ua)) browser = "Safari";
  let os = "Desktop";
  if (/iPhone|iPad|iPod/i.test(ua)) os = "iOS";
  else if (/Android/i.test(ua)) os = "Android";
  else if (/Windows/i.test(ua)) os = "Windows";
  else if (/Mac OS X|Macintosh/i.test(ua)) os = "macOS";
  else if (/Linux/i.test(ua)) os = "Linux";
  return `${browser} on ${os}`;
}
function isCsrfSafeAdminMutation(params) {
  const m = String(params.method || "GET").toUpperCase();
  if (m === "GET" || m === "HEAD" || m === "OPTIONS") return true;
  if (params.hasBearerToken) return true;
  if (String(params.xRequestedWith || "").trim() === ADMIN_CSRF_HEADER_VALUE) return true;
  if (params.origin && params.host) {
    try {
      const originHost = new URL(params.origin).host.toLowerCase();
      const targetHost = String(params.host).split(",")[0].trim().toLowerCase();
      if (originHost && targetHost && originHost === targetHost) return true;
    } catch {
      return false;
    }
  }
  return false;
}

// server.ts
function resolveServerPort() {
  const args = process.argv.slice(2);
  for (let i = 0; i < args.length; i += 1) {
    const arg = args[i];
    if (arg === "--port" && args[i + 1]) {
      const parsed = Number(args[i + 1]);
      if (Number.isInteger(parsed) && parsed > 0) return parsed;
    } else if (arg.startsWith("--port=")) {
      const parsed = Number(arg.slice("--port=".length));
      if (Number.isInteger(parsed) && parsed > 0) return parsed;
    }
  }
  if (process.env.NODE_ENV !== "production") {
    return 3e3;
  }
  const envPort = Number(process.env.PORT);
  return Number.isInteger(envPort) && envPort > 0 ? envPort : 3e3;
}
var PORT = resolveServerPort();
var IS_VERCEL = Boolean(process.env.VERCEL);
var DB_DIR = IS_VERCEL ? "/tmp/aura-chekku-data" : path4.resolve(process.cwd(), "data");
var LEGACY_JSON_DB_FILE = path4.join(DB_DIR, "aura-db.json");
var SQL_DB_FILE = process.env.SQL_DB_PATH ? path4.resolve(process.env.SQL_DB_PATH) : path4.join(DB_DIR, "aura-chekku.db");
var BACKUP_DIR = path4.join(DB_DIR, "backups");
var sqlDb = null;
if (!IS_VERCEL) {
  try {
    fs4.mkdirSync(DB_DIR, { recursive: true });
    fs4.mkdirSync(BACKUP_DIR, { recursive: true });
    sqlDb = openSqlDatabase(SQL_DB_FILE);
    initSqlSchema(sqlDb);
  } catch (err) {
    console.warn("[SQLite] Local mirror unavailable, running in Supabase-only mode:", err instanceof Error ? err.message : err);
    sqlDb = null;
  }
}
var BROCHURE_PRODUCT_IDS = /* @__PURE__ */ new Set([
  "prod-coconut",
  "prod-groundnut",
  "prod-sesame",
  "prod-ulundhu-kali",
  "prod-kavuni-kali",
  "prod-ragi-malt",
  "prod-vendaya-kali",
  "prod-herbal-jaggery",
  "prod-health-mix"
]);
function ensureProductVariantBatches(targetDb, product) {
  let changed = false;
  const todayIso = (/* @__PURE__ */ new Date()).toISOString().slice(0, 10);
  const bestBeforeIso = new Date(Date.now() + (product.shelfLifeDays || 180) * 864e5).toISOString().slice(0, 10);
  for (const v of product.variants || []) {
    if (v.productId !== product.id) {
      v.productId = product.id;
      changed = true;
    }
    const existingBatches = (targetDb.batches || []).filter((b) => b.variantId === v.id && b.status !== "exhausted");
    const batchSum = existingBatches.reduce((sum, b) => sum + Math.max(0, b.qtyAvailable), 0);
    const desiredOnHand = Math.max(0, Number(v.onHand ?? 0));
    if (existingBatches.length === 0 && desiredOnHand > 0) {
      const batchNo = `MILL-${(v.sku || "AU").replace(/[^A-Z0-9]/gi, "").toUpperCase()}-${todayIso.replace(/-/g, "").slice(2)}`;
      targetDb.batches.unshift({
        id: `batch-auto-${v.id}`,
        batchNumber: batchNo,
        productId: product.id,
        productNameEn: product.nameEn,
        variantId: v.id,
        sizeLabel: v.sizeLabel,
        pressedOn: todayIso,
        bestBefore: bestBeforeIso,
        seedSource: "Pollachi Farms, TN",
        qtyMade: desiredOnHand,
        qtyAvailable: desiredOnHand,
        labReportUrl: `/api/v1/batches/${batchNo}/report`,
        labSummary: {
          ffaPercent: "0.16%",
          peroxideValue: "0.9 meq/kg",
          moisturePercent: "0.03%",
          adulterationTest: "Passed \u2014 0% Mineral/Argemone Oil",
          testedLab: "Coimbatore NABL Certified Food Lab"
        },
        status: "active"
      });
      changed = true;
    } else if (existingBatches.length > 0 && desiredOnHand > 0 && batchSum !== desiredOnHand) {
      existingBatches[0].qtyAvailable = Math.max(0, desiredOnHand - (batchSum - existingBatches[0].qtyAvailable));
      existingBatches[0].qtyMade = Math.max(existingBatches[0].qtyMade, existingBatches[0].qtyAvailable);
      existingBatches[0].status = existingBatches[0].qtyAvailable > 0 ? "active" : "exhausted";
      changed = true;
    }
  }
  return changed;
}
function loadDatabase() {
  try {
    let parsed = sqlDb ? loadAuraDatabaseFromSql(sqlDb) : null;
    let migratedFromLegacyJson = false;
    if (!parsed && !IS_VERCEL && fs4.existsSync(LEGACY_JSON_DB_FILE)) {
      const raw = fs4.readFileSync(LEGACY_JSON_DB_FILE, "utf-8");
      parsed = JSON.parse(raw);
      migratedFromLegacyJson = true;
    }
    if (parsed) {
      const hasCoreBrochureCatalog = Array.isArray(parsed.products) && Array.from(BROCHURE_PRODUCT_IDS).every((id) => parsed.products.some((p) => p.id === id));
      if (hasCoreBrochureCatalog) {
        let dirty = migratedFromLegacyJson;
        const fresh = createSeedDatabase();
        const freshBySku = new Map(fresh.products.flatMap((p) => p.variants.map((v) => [v.sku, v])));
        for (const prod of parsed.products) {
          if (BROCHURE_PRODUCT_IDS.has(prod.id)) {
            for (const v of prod.variants) {
              const target = freshBySku.get(v.sku);
              if (target && (v.pricePaise !== target.pricePaise || v.mrpPaise !== target.mrpPaise)) {
                v.pricePaise = target.pricePaise;
                v.mrpPaise = target.mrpPaise;
                v.costPaise = target.costPaise;
                dirty = true;
              }
            }
          }
          if (ensureProductVariantBatches(parsed, prod)) {
            dirty = true;
          }
        }
        if (parsed.siteConfig) {
          for (const fsItem of parsed.siteConfig.flashSales || []) {
            if (fsItem.id === "flash-1" && fsItem.isActive) {
              fsItem.isActive = false;
              dirty = true;
            }
          }
          for (const cbItem of parsed.siteConfig.combos || []) {
            if (cbItem.id === "combo-1" && (cbItem.autoApply || cbItem.isActive)) {
              cbItem.autoApply = false;
              cbItem.isActive = false;
              dirty = true;
            }
          }
        }
        const hasLegacyFakeData = !parsed.cleanMigrationV2 || parsed.customers?.some((c) => c.email?.endsWith("@example.in")) || parsed.orders?.some((o) => ["ord-1041", "ord-1042", "ord-1043", "ord-1044", "ord-1045"].includes(o.id)) || parsed.settings?.address?.includes("Pollachi") || parsed.settings?.supportPhone?.includes("98940");
        if (hasLegacyFakeData) {
          const fakeCustomerIds = new Set(
            (parsed.customers || []).filter((c) => c.email?.endsWith("@example.in")).map((c) => c.id)
          );
          const fakeOrderIds = /* @__PURE__ */ new Set(["ord-1041", "ord-1042", "ord-1043", "ord-1044", "ord-1045"]);
          parsed.customers = (parsed.customers || []).filter((c) => !fakeCustomerIds.has(c.id));
          parsed.addresses = (parsed.addresses || []).filter((a) => !fakeCustomerIds.has(a.customerId));
          parsed.orders = (parsed.orders || []).filter((o) => !fakeOrderIds.has(o.id));
          parsed.shipments = (parsed.shipments || []).filter((s) => !["ship-1", "ship-2", "ship-3"].includes(s.id));
          parsed.codRemittances = (parsed.codRemittances || []).filter((r) => !["rem-1", "rem-2"].includes(r.id));
          parsed.claims = (parsed.claims || []).filter((c) => c.id !== "clm-1");
          parsed.tickets = (parsed.tickets || []).filter((t) => t.id !== "tkt-1");
          parsed.subscriptions = (parsed.subscriptions || []).filter((s) => !["sub-1", "sub-2"].includes(s.id));
          parsed.stockMovements = (parsed.stockMovements || []).filter((m) => !["sm-1", "sm-2", "sm-3"].includes(m.id));
          parsed.auditLogs = (parsed.auditLogs || []).filter((a) => !["aud-1", "aud-2"].includes(a.id));
          parsed.notifications = (parsed.notifications || []).filter((n) => !["not-1", "not-2", "not-3", "not-4"].includes(n.id));
          parsed.promotionVersions = (parsed.promotionVersions || []).filter((pv) => pv.id !== "pv-1");
          for (const prod of parsed.products) {
            prod.salesLast30Days = 0;
          }
          if (parsed.poll) {
            parsed.poll.options = parsed.poll.options.map((opt) => ({ ...opt, votes: parsed.poll.votedPhones?.length ? opt.votes : 0 }));
          }
          if (parsed.siteConfig) {
            parsed.siteConfig.adSpends = [];
            parsed.siteConfig.messageCampaigns = [];
            parsed.siteConfig.heroSlides = parsed.siteConfig.heroSlides.map((s) => ({
              ...s,
              views: 0,
              clicks: 0,
              ordersCount: 0
            }));
            parsed.siteConfig.popups = parsed.siteConfig.popups.map((p) => ({ ...p, showCount: 0, signupCount: 0 }));
            parsed.siteConfig.flashSales = parsed.siteConfig.flashSales.map((f) => ({ ...f, soldCount: 0 }));
            parsed.siteConfig.coupons = parsed.siteConfig.coupons.map((c) => ({ ...c, usedCount: 0, revenuePaise: 0 }));
            parsed.siteConfig.landingPages = parsed.siteConfig.landingPages.map((l) => ({ ...l, visits: 0, orders: 0 }));
          }
          if (Array.isArray(parsed.courierPartners)) {
            parsed.courierPartners = parsed.courierPartners.map((cp) => ({
              ...cp,
              name: cp.code === "local" ? "Madurai & South TN Same-Day" : cp.name,
              pickupAddress: "85, E Masi St, Kamarajar Salai, Madurai Main, Madurai, TN 625001",
              pickupPincode: "625001",
              walletBalancePaise: 0,
              failureRatePercent: 0,
              damageRatePercent: 0
            }));
          }
          parsed.settings = {
            ...fresh.settings,
            ...parsed.settings,
            businessName: "Aura Chekku Oil Mill",
            legalName: "Aura Chekku Oil Mill",
            address: "85, E Masi St, Kamarajar Salai, Madurai Main, Madurai, Tamil Nadu 625001",
            supportPhone: "+91 99441 63620",
            supportWhatsapp: "+919943517648"
          };
          parsed.cleanMigrationV2 = true;
          dirty = true;
        }
        if (parsed.siteConfig?.announcements) {
          for (const ann of parsed.siteConfig.announcements) {
            if (/delhivery|shiprocket|courier/i.test(ann.textEn || "")) {
              ann.textEn = "Fresh Wood-Pressed Chekku Oils from Madurai \xB7 Order Direct from Cart via WhatsApp!";
              ann.textTa = "\u0BAE\u0BA4\u0BC1\u0BB0\u0BC8 \u0B9A\u0BC1\u0BA4\u0BCD\u0BA4\u0BAE\u0BBE\u0BA9 \u0BAE\u0BB0\u0B9A\u0BCD\u0B9A\u0BC6\u0B95\u0BCD\u0B95\u0BC1 \u0B8E\u0BA3\u0BCD\u0BA3\u0BC6\u0BAF\u0BCD\u0B95\u0BB3\u0BCD \xB7 \u0B95\u0BC2\u0B9F\u0BC8\u0BAF\u0BBF\u0BB2\u0BBF\u0BB0\u0BC1\u0BA8\u0BCD\u0BA4\u0BC1 \u0BA8\u0BC7\u0BB0\u0B9F\u0BBF\u0BAF\u0BBE\u0B95 \u0BB5\u0BBE\u0B9F\u0BCD\u0BB8\u0BCD\u0B85\u0BAA\u0BCD \u0B86\u0BB0\u0BCD\u0B9F\u0BB0\u0BCD!";
              dirty = true;
            }
          }
        }
        if (dirty && sqlDb) {
          saveAuraDatabaseToSql(sqlDb, parsed);
        }
        return parsed;
      }
      console.info("Migrating SQL database to brochure-only 9-product catalog...");
    }
  } catch (err) {
    console.error("Failed to load existing SQL database, seeding fresh:", err);
  }
  const seeded = createSeedDatabase();
  seeded.cleanMigrationV2 = true;
  if (sqlDb) {
    try {
      saveAuraDatabaseToSql(sqlDb, seeded);
    } catch (saveErr) {
      console.warn("[SQLite] Corrupted local mirror detected, recreating clean mirror:", saveErr instanceof Error ? saveErr.message : saveErr);
      try {
        sqlDb.close();
      } catch {
      }
      try {
        for (const suffix of ["", "-wal", "-shm"]) {
          const p = `${SQL_DB_FILE}${suffix}`;
          if (fs4.existsSync(p)) fs4.unlinkSync(p);
        }
        sqlDb = openSqlDatabase(SQL_DB_FILE);
        initSqlSchema(sqlDb);
        saveAuraDatabaseToSql(sqlDb, seeded);
      } catch (recreateErr) {
        console.warn("[SQLite] Disabling local mirror, continuing in Supabase-only mode:", recreateErr instanceof Error ? recreateErr.message : recreateErr);
        sqlDb = null;
      }
    }
  }
  return seeded;
}
var db = loadDatabase();
var supabaseStorage = new SupabaseStorageManager();
var supabaseHydratePromise = null;
var lastSupabaseReloadMs = 0;
function ensureSupabaseHydrated() {
  if (supabaseHydratePromise) return supabaseHydratePromise;
  supabaseHydratePromise = (async () => {
    try {
      const hydrated = await supabaseStorage.hydrate(db);
      if (hydrated) {
        db = hydrated;
        if (sqlDb) {
          try {
            saveAuraDatabaseToSql(sqlDb, hydrated);
          } catch (mirrorErr) {
            console.warn("[SQLite] Skipping mirror write after Supabase hydration:", mirrorErr instanceof Error ? mirrorErr.message : mirrorErr);
          }
        }
      }
      if (supabaseStorage.config.mode !== "sqlite_fallback" && !supabaseStorage.getStatus().connected) {
        supabaseHydratePromise = null;
        return;
      }
      lastSupabaseReloadMs = Date.now();
    } catch (err) {
      console.error("[Supabase] Hydration error, will retry on next request:", err);
      supabaseHydratePromise = null;
    }
  })();
  return supabaseHydratePromise;
}
async function refreshFromSupabaseIfNeeded(force = false) {
  await ensureSupabaseHydrated();
  const shouldForce = force || IS_VERCEL;
  if (!shouldForce && Date.now() - lastSupabaseReloadMs < 5e3) return;
  if (supabaseStorage.hasPendingWrites()) return;
  const fresh = await supabaseStorage.reloadFromSupabase();
  if (fresh) {
    db = fresh;
    if (sqlDb) {
      try {
        saveAuraDatabaseToSql(sqlDb, fresh);
      } catch (e) {
        console.error("SQL mirror refresh error:", e);
      }
    }
    lastSupabaseReloadMs = Date.now();
  }
}
async function persistDbNow() {
  if (sqlDb) {
    try {
      saveAuraDatabaseToSql(sqlDb, db);
    } catch (e) {
      console.error("SQL persist error:", e);
    }
  }
  const res = await supabaseStorage.saveNow(db);
  if (!res.ok && supabaseStorage.config.mode !== "sqlite_fallback") {
    throw new Error(res.error || "Failed to persist changes to Supabase");
  }
  if (res.ok) {
    lastSupabaseReloadMs = Date.now();
  }
}
function persistDb() {
  if (sqlDb) {
    try {
      saveAuraDatabaseToSql(sqlDb, db);
    } catch (e) {
      console.error("SQL persist error:", e);
    }
  }
  supabaseStorage.queueSave(db);
}
var idempotencyStore = /* @__PURE__ */ new Map();
var eventBuffer = [];
var ROLE_PERMISSIONS = {
  Owner: { dashboard: ["full"], orders: ["full"], shipping: ["full"], products: ["full"], stock: ["full"], customers: ["full"], promotions: ["full"], claims: ["full"], refunds: ["full"], reports: ["full"], staff: ["full"], settings: ["full"] },
  Manager: { dashboard: ["full"], orders: ["full"], shipping: ["full"], products: ["edit"], stock: ["full"], customers: ["full"], promotions: ["approve"], claims: ["full"], refunds: ["limit"], reports: ["view"], staff: [], settings: ["view"] },
  Packing: { dashboard: ["tasks"], orders: ["pack"], shipping: ["create"], products: [], stock: ["adjust"], customers: [], promotions: [], claims: ["view"], refunds: [], reports: [], staff: [], settings: [] },
  Marketing: { dashboard: ["ads"], orders: ["view"], shipping: [], products: ["view"], stock: [], customers: ["view"], promotions: ["create"], claims: [], refunds: [], reports: ["ads"], staff: [], settings: [] },
  Support: { dashboard: ["tasks"], orders: ["notes"], shipping: ["view"], products: ["view"], stock: ["view"], customers: ["edit"], promotions: [], claims: ["full"], refunds: ["request"], reports: ["support"], staff: [], settings: [] },
  Accountant: { dashboard: ["money"], orders: ["view"], shipping: ["cod"], products: ["view"], stock: ["view"], customers: ["view"], promotions: ["view"], claims: ["view"], refunds: ["view"], reports: ["full"], staff: [], settings: ["taxes"] },
  "Content editor": { dashboard: [], orders: [], shipping: [], products: ["edit_text"], stock: [], customers: [], promotions: ["banners_text"], claims: [], refunds: [], reports: [], staff: [], settings: [] }
};
function hasPerm(role, module) {
  return (ROLE_PERMISSIONS[role]?.[module]?.length ?? 0) > 0;
}
function getStaffFromReq(req) {
  const authed = req.adminAuth;
  return { name: authed?.username || "Aurasanjith", role: "Owner" };
}
function requireRole(module) {
  return (req, res, next) => {
    const authed = req.adminAuth;
    if (!authed) {
      res.status(401).json({
        code: "ADMIN_AUTH_REQUIRED",
        message: "Single-admin sign-in is required.",
        request_id: `req_${Date.now()}`
      });
      return;
    }
    const staff = getStaffFromReq(req);
    if (!hasPerm(staff.role, module)) {
      res.status(403).json({
        code: "FORBIDDEN",
        message: `Role '${staff.role}' does not have access to ${module}.`,
        request_id: `req_${Date.now()}`
      });
      return;
    }
    next();
  };
}
function writeAudit(staff, action, entity, entityId, before, after, req) {
  db.auditLogs.unshift({
    id: `aud-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
    staffName: staff.name,
    role: staff.role,
    action,
    entity,
    entityId,
    before: typeof before === "string" ? before : JSON.stringify(before),
    after: typeof after === "string" ? after : JSON.stringify(after),
    ip: req?.ip || "127.0.0.1",
    createdAt: (/* @__PURE__ */ new Date()).toISOString()
  });
  if (db.auditLogs.length > 500) db.auditLogs.length = 500;
}
function createApiApp(broadcastRealtime) {
  const app2 = express();
  app2.use(express.json({ limit: "5mb" }));
  app2.use("/api", async (_req, res, next) => {
    res.setHeader("Cache-Control", "no-store, no-cache, must-revalidate");
    if (IS_VERCEL) {
      const origJson = res.json.bind(res);
      res.json = ((body) => {
        if (supabaseStorage.hasPendingWrites()) {
          void supabaseStorage.flushPendingWrites().catch((err) => console.error("[Vercel] Pending Supabase write flush error:", err)).finally(() => {
            origJson(body);
          });
          return res;
        }
        return origJson(body);
      });
    }
    res.setHeader("X-Robots-Tag", "noindex, nofollow");
    if (_req.path === "/v1/health") {
      await Promise.race([
        ensureSupabaseHydrated(),
        new Promise((resolve) => setTimeout(resolve, 1500))
      ]);
      next();
      return;
    }
    await ensureSupabaseHydrated();
    next();
  });
  function emitRealtime(type, room, payload) {
    db.eventSeq += 1;
    const evt = {
      eventId: db.eventSeq,
      type,
      room,
      payload,
      createdAt: (/* @__PURE__ */ new Date()).toISOString()
    };
    eventBuffer.push(evt);
    if (eventBuffer.length > 200) eventBuffer.shift();
    broadcastRealtime?.(evt);
  }
  function syncVariantStockFromBatches(variantId) {
    const total = db.batches.filter((b) => b.variantId === variantId && b.status !== "exhausted").reduce((s, b) => s + b.qtyAvailable, 0);
    for (const p of db.products) {
      const v = p.variants.find((vr) => vr.id === variantId);
      if (v) {
        v.onHand = total;
        break;
      }
    }
  }
  function getCustomerCartRecord(customerId, uid) {
    const list = db.customerCarts || (db.customerCarts = []);
    return list.find((c) => c.customerId === customerId) || (uid ? list.find((c) => Boolean(c.uid) && c.uid === uid) : void 0) || null;
  }
  function saveCustomerCartRecord(customerId, uid, rawLines, appliedCoupon) {
    const list = db.customerCarts || (db.customerCarts = []);
    const cleanLines = sanitizeCartLines(rawLines);
    const cleanCoupon = String(appliedCoupon || "").trim().toUpperCase() || void 0;
    const record = {
      customerId,
      ...uid ? { uid } : {},
      lines: cleanLines,
      ...cleanCoupon ? { appliedCoupon: cleanCoupon } : {},
      updatedAt: (/* @__PURE__ */ new Date()).toISOString()
    };
    const existingIdx = list.findIndex(
      (c) => c.customerId === customerId || Boolean(uid) && c.uid === uid
    );
    if (existingIdx >= 0) {
      list[existingIdx] = record;
    } else {
      list.unshift(record);
    }
    return record;
  }
  function clearCustomerCartRecord(customerId, uid) {
    saveCustomerCartRecord(customerId, uid, [], "");
  }
  function removeCustomerCartRecord(customerId) {
    if (!customerId || !Array.isArray(db.customerCarts)) return;
    db.customerCarts = db.customerCarts.filter((c) => c.customerId !== customerId);
  }
  function isSecureReq(req) {
    const xfProto = String(req.headers["x-forwarded-proto"] || "").split(",")[0].trim().toLowerCase();
    return Boolean(req.secure || xfProto === "https");
  }
  function appendSetCookie(res, cookieHeader) {
    const existing = res.getHeader("Set-Cookie");
    if (!existing) {
      res.setHeader("Set-Cookie", [cookieHeader]);
    } else if (Array.isArray(existing)) {
      res.setHeader("Set-Cookie", [...existing, cookieHeader]);
    } else {
      res.setHeader("Set-Cookie", [String(existing), cookieHeader]);
    }
  }
  function getOrCreateGuestId(req, res) {
    const cookies = parseCookieHeader(req.header("cookie"));
    const rawHeaderGuest = String(req.header("x-guest-id") || "").trim();
    const rawCookieGuest = String(cookies[GUEST_COOKIE_NAME] || "").trim();
    const candidate = (rawCookieGuest || rawHeaderGuest).replace(/[^a-zA-Z0-9_-]/g, "").slice(0, 64);
    if (candidate && candidate.length >= 8) {
      if (!rawCookieGuest) {
        appendSetCookie(
          res,
          buildCookieHeaderValue(GUEST_COOKIE_NAME, candidate, {
            maxAgeSeconds: 90 * 86400,
            secure: isSecureReq(req),
            httpOnly: true
          })
        );
      }
      return candidate;
    }
    const generated = generateOpaqueToken(16);
    appendSetCookie(
      res,
      buildCookieHeaderValue(GUEST_COOKIE_NAME, generated, {
        maxAgeSeconds: 90 * 86400,
        secure: isSecureReq(req),
        httpOnly: true
      })
    );
    return generated;
  }
  async function issueCustomerSession(req, res, customer, guestId) {
    const token = generateOpaqueToken(32);
    const tokenHash = hashSessionToken(token);
    const nowIso = (/* @__PURE__ */ new Date()).toISOString();
    const expiresAt = new Date(Date.now() + 30 * 86400 * 1e3).toISOString();
    await supabaseStorage.createCustomerSession({
      tokenHash,
      customerId: customer.id,
      guestId: guestId || null,
      expiresAt,
      createdAt: nowIso,
      lastSeenAt: nowIso
    });
    appendSetCookie(
      res,
      buildCookieHeaderValue(SESSION_COOKIE_NAME, token, {
        maxAgeSeconds: 30 * 86400,
        secure: isSecureReq(req),
        httpOnly: true
      })
    );
    return token;
  }
  async function resolveSession(req) {
    const bearer = extractBearerToken(req.header("authorization"));
    const cookies = parseCookieHeader(req.header("cookie"));
    const token = bearer || cookies[SESSION_COOKIE_NAME] || "";
    if (!token || token.length < 16) return null;
    const tokenHash = hashSessionToken(token);
    const session = await supabaseStorage.getCustomerSessionByTokenHash(tokenHash);
    if (!session) return null;
    let customer = db.customers.find((c) => c.id === session.customerId);
    if (!customer) {
      const fresh = await supabaseStorage.reloadFromSupabase().catch(() => null);
      if (fresh) {
        db = fresh;
        lastSupabaseReloadMs = Date.now();
        customer = db.customers.find((c) => c.id === session.customerId);
      }
    }
    if (!customer) return null;
    return { customer, tokenHash, guestId: session.guestId };
  }
  async function mergeGuestAndLocalCartIntoCustomer(customer, guestId, localCart, appliedCoupon) {
    const guestCartKey = buildGuestCartCustomerId(guestId);
    const guestCart = (guestCartKey ? await supabaseStorage.getCustomerCartDirect(guestCartKey) : null) || (guestCartKey ? getCustomerCartRecord(guestCartKey) : null);
    const existingCart = await supabaseStorage.getCustomerCartDirect(customer.id) || getCustomerCartRecord(customer.id, customer.uid);
    const preLoginMap = /* @__PURE__ */ new Map();
    for (const line of guestCart?.lines || []) {
      const key = `${line.productId}::${line.variantId}`;
      preLoginMap.set(key, { productId: line.productId, variantId: line.variantId, qty: line.qty });
    }
    for (const line of localCart || []) {
      const key = `${line.productId}::${line.variantId}`;
      const prev = preLoginMap.get(key);
      preLoginMap.set(key, {
        productId: line.productId,
        variantId: line.variantId,
        qty: prev ? Math.max(prev.qty, line.qty) : line.qty
      });
    }
    const preLoginCart = Array.from(preLoginMap.values());
    const mergedLines = mergeCartLines(existingCart?.lines || [], preLoginCart);
    const effectiveCoupon = String(appliedCoupon || existingCart?.appliedCoupon || guestCart?.appliedCoupon || "").trim().toUpperCase();
    const mutated = preLoginCart.length > 0 || !existingCart || Boolean(guestCart && guestCart.lines.length > 0);
    const cartRecord = saveCustomerCartRecord(customer.id, customer.uid, mergedLines, effectiveCoupon);
    await supabaseStorage.upsertCustomerCartDirect(cartRecord);
    if (guestCartKey) {
      removeCustomerCartRecord(guestCartKey);
      await supabaseStorage.deleteCustomerCartDirect(guestCartKey);
    }
    return { cartRecord, mutated };
  }
  let lastOrdersWriteSanityCheck = null;
  let lastCartSessionCheck = null;
  let supabaseHeartbeatSeq = 0;
  app2.get("/api/v1/health", async (_req, res) => {
    const supabaseStatus = supabaseStorage.getStatus();
    const remoteTables = supabaseStatus.connected ? await supabaseStorage.getTableStats() : null;
    res.json({
      ok: true,
      database: supabaseStatus.connected ? supabaseStatus.mode : sqlDb ? "sqlite" : "unconfigured",
      runtime: IS_VERCEL ? "vercel_serverless" : "node_server",
      supabase: supabaseStatus,
      sqlTables: remoteTables || (sqlDb ? getSqlTableStats(sqlDb) : {}),
      eventSeq: db.eventSeq,
      productsCount: db.products.length,
      customersCount: db.customers.length
    });
  });
  const adminLoginAttempts = /* @__PURE__ */ new Map();
  let lastAdminTouchMs = 0;
  function isPlaceholderEnvValue(val) {
    const clean = String(val || "").trim();
    return !clean || /^(MY_|YOUR_|REPLACE_|<)/i.test(clean);
  }
  function getEnvAdminCredentials() {
    const rawPass = process.env.ADMIN_PASSWORD;
    if (isPlaceholderEnvValue(rawPass)) return null;
    const rawUser = isPlaceholderEnvValue(process.env.ADMIN_USERNAME) ? "Aurasanjith" : String(process.env.ADMIN_USERNAME).trim();
    return { username: rawUser, password: String(rawPass) };
  }
  function timingSafeStringEqual(a, b) {
    const hashA = crypto4.createHash("sha256").update(String(a)).digest();
    const hashB = crypto4.createHash("sha256").update(String(b)).digest();
    return crypto4.timingSafeEqual(hashA, hashB);
  }
  function extractAdminToken(req) {
    const bearer = extractBearerToken(req.header("authorization"));
    if (bearer) return { token: bearer, viaBearer: true };
    const cookies = parseCookieHeader(req.header("cookie"));
    const cookieToken = String(cookies[ADMIN_SESSION_COOKIE_NAME] || "").trim();
    if (cookieToken.length >= 16) return { token: cookieToken, viaBearer: false };
    return { token: "", viaBearer: false };
  }
  function setAdminSessionCookie(req, res, token) {
    appendSetCookie(
      res,
      buildCookieHeaderValue(ADMIN_SESSION_COOKIE_NAME, token, {
        maxAgeSeconds: Math.floor(ADMIN_SESSION_TTL_MS / 1e3),
        secure: isSecureReq(req),
        httpOnly: true
      })
    );
  }
  function clearAdminSessionCookie(req, res) {
    appendSetCookie(
      res,
      buildCookieHeaderValue(ADMIN_SESSION_COOKIE_NAME, "", {
        maxAgeSeconds: 0,
        secure: isSecureReq(req),
        httpOnly: true
      })
    );
  }
  async function verifyAdminCredentials(usernameInput, passwordInput) {
    const envCreds = getEnvAdminCredentials();
    const dbRecord = await supabaseStorage.getAdminAuthRecord();
    if (envCreds) {
      const ok = usernamesMatch(usernameInput, envCreds.username) && timingSafeStringEqual(passwordInput, envCreds.password);
      return { ok, canonicalUsername: envCreds.username, dbRecord, source: "env" };
    }
    if (dbRecord && dbRecord.passwordHash) {
      const userOk = usernamesMatch(usernameInput, dbRecord.username);
      const passOk = userOk ? await verifyPassword(passwordInput, dbRecord.passwordHash) : false;
      return { ok: userOk && passOk, canonicalUsername: dbRecord.username, dbRecord, source: "db" };
    }
    return { ok: false, canonicalUsername: "", dbRecord: null, source: "none" };
  }
  async function resolveActiveAdminSession(req) {
    const { token, viaBearer } = extractAdminToken(req);
    const record = await supabaseStorage.getAdminAuthRecord();
    if (!token) {
      return {
        ok: false,
        code: "ADMIN_AUTH_REQUIRED",
        message: "Sign in with the single Admin account to access the operations console.",
        record
      };
    }
    const tokenHash = hashSessionToken(token);
    if (!record || !record.activeSessionTokenHash || isAdminSessionExpired(record.activeSessionExpiresAt)) {
      return {
        ok: false,
        code: "ADMIN_AUTH_REQUIRED",
        message: "Your admin session has expired. Please sign in again.",
        record
      };
    }
    if (record.activeSessionTokenHash !== tokenHash) {
      return {
        ok: false,
        code: "ADMIN_SESSION_REPLACED",
        message: `Signed out because ${record.username} signed in from ${record.activeSessionDevice || "another browser"}. Only 1 active admin instance is allowed at a time.`,
        record
      };
    }
    return {
      ok: true,
      viaBearer,
      record,
      context: {
        username: record.username,
        sessionId: record.activeSessionId || "ADM-ACTIVE",
        tokenHash
      }
    };
  }
  app2.get("/api/v1/admin/auth/status", async (req, res) => {
    res.setHeader("Cache-Control", "no-store, no-cache, must-revalidate");
    try {
      const envCreds = getEnvAdminCredentials();
      const dbRecord = await supabaseStorage.getAdminAuthRecord();
      const configured = Boolean(envCreds || dbRecord && dbRecord.passwordHash);
      const resolved = await resolveActiveAdminSession(req);
      const activeInstance = buildActiveInstanceInfo(dbRecord);
      if (resolved.ok) {
        res.json({
          ok: true,
          authenticated: true,
          configured,
          needsClaim: false,
          adminUsername: resolved.context.username,
          sessionId: resolved.context.sessionId,
          activeInstance
        });
        return;
      }
      res.json({
        ok: true,
        authenticated: false,
        configured,
        needsClaim: !configured,
        reasonCode: resolved.code,
        message: resolved.code === "ADMIN_SESSION_REPLACED" ? resolved.message : void 0,
        activeInstance
      });
    } catch (err) {
      console.error("[AdminAuth] Status error:", err);
      res.status(500).json({ ok: false, authenticated: false, message: "Unable to check admin status." });
    }
  });
  app2.post("/api/v1/admin/auth/claim", async (req, res) => {
    res.setHeader("Cache-Control", "no-store");
    try {
      const envCreds = getEnvAdminCredentials();
      const existing = await supabaseStorage.getAdminAuthRecord();
      if (envCreds || existing && existing.passwordHash) {
        res.status(409).json({
          code: "ADMIN_ALREADY_CONFIGURED",
          message: "Single Admin account is already configured. Please sign in."
        });
        return;
      }
      const { username, password } = req.body;
      const validated = validateAdminCredentialsInput(username || "", password || "");
      if (!validated.ok) {
        res.status(400).json({ code: "INVALID_CREDENTIALS", message: validated.message });
        return;
      }
      const nowIso = (/* @__PURE__ */ new Date()).toISOString();
      const expiresAt = new Date(Date.now() + ADMIN_SESSION_TTL_MS).toISOString();
      const passwordHash = await hashPassword(validated.password);
      const sessionToken = generateOpaqueToken(32);
      const tokenHash = hashSessionToken(sessionToken);
      const sessionId = `ADM-${Date.now().toString(36).toUpperCase()}`;
      const deviceLabel = describeUserAgent(req.header("user-agent"));
      const rec = {
        id: "primary",
        username: validated.username,
        passwordHash,
        activeSessionTokenHash: tokenHash,
        activeSessionId: sessionId,
        activeSessionDevice: deviceLabel,
        activeSessionStartedAt: nowIso,
        activeSessionLastSeenAt: nowIso,
        activeSessionExpiresAt: expiresAt,
        updatedAt: nowIso
      };
      await supabaseStorage.upsertAdminAuthRecord(rec);
      setAdminSessionCookie(req, res, sessionToken);
      res.json({
        ok: true,
        authenticated: true,
        adminUsername: rec.username,
        sessionId,
        sessionToken,
        activeInstance: buildActiveInstanceInfo(rec)
      });
    } catch (err) {
      console.error("[AdminAuth] Claim error:", err);
      res.status(500).json({ code: "ADMIN_CLAIM_FAILED", message: "Failed to initialize single Admin account." });
    }
  });
  app2.post("/api/v1/admin/auth/login", async (req, res) => {
    res.setHeader("Cache-Control", "no-store");
    try {
      const ipKey = String(req.headers["x-forwarded-for"] || req.ip || "local").split(",")[0].trim();
      const now = Date.now();
      const bucket = adminLoginAttempts.get(ipKey);
      if (bucket && bucket.resetAt > now && bucket.count >= 8) {
        res.status(429).json({
          code: "TOO_MANY_ATTEMPTS",
          message: "Too many failed admin sign-in attempts. Please wait 15 minutes and try again."
        });
        return;
      }
      const { username, password, forceTakeover } = req.body;
      const validated = validateAdminCredentialsInput(username || "", password || "");
      if (!validated.ok) {
        res.status(400).json({ code: "INVALID_INPUT", message: validated.message });
        return;
      }
      const verified = await verifyAdminCredentials(validated.username, validated.password);
      if (verified.source === "none") {
        res.status(409).json({
          code: "ADMIN_SETUP_REQUIRED",
          message: "No single Admin account configured yet. Complete first-run setup."
        });
        return;
      }
      if (!verified.ok) {
        const nextCount = bucket && bucket.resetAt > now ? bucket.count + 1 : 1;
        adminLoginAttempts.set(ipKey, { count: nextCount, resetAt: now + 15 * 60 * 1e3 });
        res.status(401).json({
          code: "INVALID_ADMIN_CREDENTIALS",
          message: "Incorrect Admin ID or password."
        });
        return;
      }
      adminLoginAttempts.delete(ipKey);
      const { token: callerToken } = extractAdminToken(req);
      const callerTokenHash = callerToken ? hashSessionToken(callerToken) : null;
      const decision = evaluateSingleInstanceLock({
        activeTokenHash: verified.dbRecord?.activeSessionTokenHash,
        activeExpiresAt: verified.dbRecord?.activeSessionExpiresAt,
        callerTokenHash,
        forceTakeover: Boolean(forceTakeover),
        nowMs: now
      });
      if (decision === "conflict") {
        res.status(409).json({
          code: "ADMIN_SESSION_ACTIVE",
          message: "Admin is already signed in on another browser or device. Only 1 active admin instance is allowed at a time.",
          activeInstance: buildActiveInstanceInfo(verified.dbRecord, now)
        });
        return;
      }
      const nowIso = new Date(now).toISOString();
      const expiresAt = new Date(now + ADMIN_SESSION_TTL_MS).toISOString();
      const sessionToken = generateOpaqueToken(32);
      const tokenHash = hashSessionToken(sessionToken);
      const sessionId = `ADM-${now.toString(36).toUpperCase()}`;
      const deviceLabel = describeUserAgent(req.header("user-agent"));
      const passwordHashToStore = verified.dbRecord?.passwordHash || await hashPassword(validated.password);
      const nextRecord = {
        id: "primary",
        username: verified.canonicalUsername,
        passwordHash: passwordHashToStore,
        activeSessionTokenHash: tokenHash,
        activeSessionId: sessionId,
        activeSessionDevice: deviceLabel,
        activeSessionStartedAt: nowIso,
        activeSessionLastSeenAt: nowIso,
        activeSessionExpiresAt: expiresAt,
        updatedAt: nowIso
      };
      await supabaseStorage.upsertAdminAuthRecord(nextRecord);
      setAdminSessionCookie(req, res, sessionToken);
      if (decision === "replace") {
        emitRealtime("admin.session_revoked", "admin", {
          newSessionId: sessionId,
          deviceLabel,
          replacedAt: nowIso
        });
      }
      writeAudit(
        { name: nextRecord.username, role: "Owner" },
        decision === "replace" ? "ADMIN_TAKEOVER_LOGIN" : "ADMIN_LOGIN",
        "AdminInstance",
        sessionId,
        decision === "replace" ? verified.dbRecord?.activeSessionDevice || "previous" : "-",
        deviceLabel,
        req
      );
      persistDb();
      res.json({
        ok: true,
        authenticated: true,
        replacedPrevious: decision === "replace",
        adminUsername: nextRecord.username,
        sessionId,
        sessionToken,
        activeInstance: buildActiveInstanceInfo(nextRecord, now)
      });
    } catch (err) {
      console.error("[AdminAuth] Login error:", err);
      res.status(500).json({ code: "ADMIN_LOGIN_FAILED", message: "Unable to complete admin sign-in right now." });
    }
  });
  app2.use("/api/v1/admin", async (req, res, next) => {
    const resolved = await resolveActiveAdminSession(req);
    if (!resolved.ok) {
      if (resolved.code === "ADMIN_SESSION_REPLACED") {
        clearAdminSessionCookie(req, res);
      }
      res.status(401).json({
        code: resolved.code,
        message: resolved.message,
        activeInstance: buildActiveInstanceInfo(resolved.record)
      });
      return;
    }
    const hostHeader = String(req.header("x-forwarded-host") || req.header("host") || "");
    const csrfOk = isCsrfSafeAdminMutation({
      method: req.method,
      hasBearerToken: resolved.viaBearer,
      origin: req.header("origin"),
      host: hostHeader,
      xRequestedWith: req.header("x-requested-with")
    });
    if (!csrfOk) {
      res.status(403).json({
        code: "CSRF_ORIGIN_MISMATCH",
        message: "Cross-site admin mutation blocked."
      });
      return;
    }
    req.adminAuth = resolved.context;
    const nowMs = Date.now();
    if (nowMs - lastAdminTouchMs > 3e4) {
      lastAdminTouchMs = nowMs;
      void supabaseStorage.touchAdminSessionLastSeen(
        resolved.context.tokenHash,
        new Date(nowMs).toISOString(),
        new Date(nowMs + ADMIN_SESSION_TTL_MS).toISOString()
      );
    }
    next();
  });
  app2.post("/api/v1/admin/auth/logout", async (req, res) => {
    res.setHeader("Cache-Control", "no-store");
    try {
      const authed = req.adminAuth;
      if (authed?.tokenHash) {
        await supabaseStorage.clearAdminActiveSession(authed.tokenHash);
        writeAudit(
          { name: authed.username, role: "Owner" },
          "ADMIN_LOGOUT",
          "AdminInstance",
          authed.sessionId,
          "active",
          "signed_out",
          req
        );
        persistDb();
      }
      clearAdminSessionCookie(req, res);
      res.json({ ok: true });
    } catch {
      clearAdminSessionCookie(req, res);
      res.json({ ok: true });
    }
  });
  app2.post("/api/v1/admin/auth/change-password", async (req, res) => {
    res.setHeader("Cache-Control", "no-store");
    try {
      const authed = req.adminAuth;
      const { currentPassword, newPassword } = req.body;
      if (!currentPassword || !newPassword || newPassword.length < 8) {
        res.status(400).json({
          code: "INVALID_PASSWORD",
          message: "Enter your current password and a new password of at least 8 characters."
        });
        return;
      }
      const verified = await verifyAdminCredentials(authed.username, currentPassword);
      if (!verified.ok) {
        res.status(401).json({ code: "WRONG_PASSWORD", message: "Current admin password is incorrect." });
        return;
      }
      const existing = await supabaseStorage.getAdminAuthRecord();
      const nextHash = await hashPassword(newPassword);
      const nowIso = (/* @__PURE__ */ new Date()).toISOString();
      await supabaseStorage.upsertAdminAuthRecord({
        id: "primary",
        username: existing?.username || authed.username,
        passwordHash: nextHash,
        activeSessionTokenHash: existing?.activeSessionTokenHash || authed.tokenHash,
        activeSessionId: existing?.activeSessionId || authed.sessionId,
        activeSessionDevice: existing?.activeSessionDevice || describeUserAgent(req.header("user-agent")),
        activeSessionStartedAt: existing?.activeSessionStartedAt || nowIso,
        activeSessionLastSeenAt: nowIso,
        activeSessionExpiresAt: existing?.activeSessionExpiresAt || new Date(Date.now() + ADMIN_SESSION_TTL_MS).toISOString(),
        updatedAt: nowIso
      });
      writeAudit(
        { name: authed.username, role: "Owner" },
        "ADMIN_PASSWORD_CHANGED",
        "AdminAuth",
        "primary",
        "***",
        "updated",
        req
      );
      persistDb();
      const envOverrideActive = Boolean(getEnvAdminCredentials());
      res.json({
        ok: true,
        envOverrideActive,
        message: envOverrideActive ? "Saved in Supabase. Note: ADMIN_PASSWORD environment variable currently takes precedence until updated in host secrets." : "Admin password updated securely in Supabase."
      });
    } catch (err) {
      console.error("[AdminAuth] Password change error:", err);
      res.status(500).json({ code: "PASSWORD_CHANGE_FAILED", message: "Could not update admin password." });
    }
  });
  app2.get("/api/v1/admin/supabase-status", async (_req, res) => {
    res.setHeader("Cache-Control", "no-store, no-cache, must-revalidate");
    res.setHeader("Pragma", "no-cache");
    supabaseHeartbeatSeq += 1;
    const report = await verifySupabaseConnectivityAndOrdersWrite(supabaseStorage, {
      includeWriteTest: false,
      cachedWriteResult: lastOrdersWriteSanityCheck,
      cachedCartSessionResult: lastCartSessionCheck,
      heartbeatSeq: supabaseHeartbeatSeq
    });
    res.status(report.reachable ? 200 : 503).json({
      ok: report.reachable && report.instance.isExpectedInstance,
      ...report
    });
  });
  app2.get("/api/v1/admin/supabase-heartbeat", async (_req, res) => {
    res.setHeader("Cache-Control", "no-store, no-cache, must-revalidate");
    res.setHeader("Pragma", "no-cache");
    supabaseHeartbeatSeq += 1;
    const ping = await supabaseStorage.pingSelectOne();
    res.status(ping.ok ? 200 : 503).json({
      ...ping,
      seq: supabaseHeartbeatSeq
    });
  });
  app2.post("/api/v1/admin/supabase-diagnostics/test-write", async (_req, res) => {
    res.setHeader("Cache-Control", "no-store, no-cache, must-revalidate");
    res.setHeader("Pragma", "no-cache");
    supabaseHeartbeatSeq += 1;
    const report = await verifySupabaseConnectivityAndOrdersWrite(supabaseStorage, {
      includeWriteTest: true,
      cachedCartSessionResult: lastCartSessionCheck,
      heartbeatSeq: supabaseHeartbeatSeq
    });
    if (report.ordersWriteCheck) {
      lastOrdersWriteSanityCheck = report.ordersWriteCheck;
    }
    res.status(report.health === "reachable" ? 200 : 503).json({
      ok: report.health === "reachable",
      ...report
    });
  });
  app2.post("/api/v1/admin/supabase-diagnostics/test-cart-session", async (_req, res) => {
    res.setHeader("Cache-Control", "no-store, no-cache, must-revalidate");
    res.setHeader("Pragma", "no-cache");
    supabaseHeartbeatSeq += 1;
    const report = await verifySupabaseConnectivityAndOrdersWrite(supabaseStorage, {
      includeWriteTest: false,
      includeCartSessionTest: true,
      cachedWriteResult: lastOrdersWriteSanityCheck,
      heartbeatSeq: supabaseHeartbeatSeq
    });
    if (report.cartSessionCheck) {
      lastCartSessionCheck = report.cartSessionCheck;
    }
    res.status(report.health === "reachable" ? 200 : 503).json({
      ok: report.health === "reachable",
      ...report
    });
  });
  app2.get("/api/v1/home", (_req, res) => {
    res.setHeader("Cache-Control", "no-store");
    const supabaseStatus = supabaseStorage.getStatus();
    res.json({
      siteConfig: db.siteConfig,
      products: db.products.filter((p) => p.status === "live"),
      reviews: db.reviews.filter((r) => r.status === "approved"),
      poll: db.poll,
      blogPosts: db.blogPosts,
      batches: db.batches.slice(0, 16),
      settings: {
        businessName: db.settings.businessName,
        legalName: db.settings.legalName,
        gstin: db.settings.gstin,
        fssaiNumber: db.settings.fssaiNumber,
        supportPhone: db.settings.supportPhone,
        supportWhatsapp: db.settings.supportWhatsapp,
        supportEmail: db.settings.supportEmail,
        address: db.settings.address,
        grievanceOfficer: db.settings.grievanceOfficer
      },
      shippingRule: db.shippingRule,
      backendHealth: {
        databaseMode: supabaseStatus.mode,
        supabaseConnected: supabaseStatus.connected,
        isLocalFallback: supabaseStorage.config.mode === "sqlite_fallback"
      }
    });
  });
  let cachedStoreGeo = null;
  app2.get("/api/v1/maps/config", (_req, res) => {
    const apiKey = (process.env.VITE_GOOGLE_MAPS_API_KEY || process.env.GOOGLE_MAPS_API_KEY || "").trim();
    res.json({
      configured: Boolean(apiKey && apiKey !== "MY_GOOGLE_MAPS_API_KEY"),
      apiKey: apiKey && apiKey !== "MY_GOOGLE_MAPS_API_KEY" ? apiKey : ""
    });
  });
  app2.get("/api/v1/store-location", async (_req, res) => {
    const address = db.settings.address;
    const apiKey = (process.env.GOOGLE_MAPS_API_KEY || process.env.VITE_GOOGLE_MAPS_API_KEY || "").trim();
    const hasKey = Boolean(apiKey && apiKey !== "MY_GOOGLE_MAPS_API_KEY");
    if (cachedStoreGeo && cachedStoreGeo.address === address && Date.now() - cachedStoreGeo.fetchedAt < 36e5) {
      res.json({
        ok: true,
        businessName: db.settings.businessName,
        address,
        supportPhone: db.settings.supportPhone,
        supportWhatsapp: db.settings.supportWhatsapp,
        location: { lat: cachedStoreGeo.lat, lng: cachedStoreGeo.lng },
        formattedAddress: cachedStoreGeo.formattedAddress,
        placeId: cachedStoreGeo.placeId || null,
        directionsUrl: `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(`${db.settings.businessName}, ${address}`)}`
      });
      return;
    }
    if (!hasKey) {
      res.status(200).json({
        ok: false,
        code: "MAPS_KEY_MISSING",
        businessName: db.settings.businessName,
        address,
        supportPhone: db.settings.supportPhone,
        supportWhatsapp: db.settings.supportWhatsapp,
        location: { lat: 9.9195, lng: 78.1193 },
        formattedAddress: address,
        placeId: null,
        directionsUrl: `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(`${db.settings.businessName}, ${address}`)}`
      });
      return;
    }
    try {
      const geocodeUrl = new URL("https://maps.googleapis.com/maps/api/geocode/json");
      geocodeUrl.searchParams.set("address", address);
      geocodeUrl.searchParams.set("region", "in");
      geocodeUrl.searchParams.set("key", apiKey);
      const geoRes = await fetch(geocodeUrl.toString());
      const geoData = await geoRes.json().catch(() => ({}));
      if (geoRes.status === 429 || geoData.status === "OVER_QUERY_LIMIT" || geoData.status === "OVER_DAILY_LIMIT") {
        res.status(429).json({
          ok: false,
          quotaExceeded: true,
          code: "QUOTA_EXCEEDED",
          message: geoData.error_message || "Google Maps Geocoding quota exceeded.",
          businessName: db.settings.businessName,
          address,
          supportPhone: db.settings.supportPhone,
          supportWhatsapp: db.settings.supportWhatsapp,
          directionsUrl: `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(`${db.settings.businessName}, ${address}`)}`
        });
        return;
      }
      const top = geoData.results?.[0];
      const loc = top?.geometry?.location;
      if (geoData.status !== "OK" || !loc) {
        res.status(502).json({
          ok: false,
          code: geoData.status || "GEOCODE_ERROR",
          message: geoData.error_message || "Unable to geocode store address via Google Maps API.",
          businessName: db.settings.businessName,
          address,
          supportPhone: db.settings.supportPhone,
          supportWhatsapp: db.settings.supportWhatsapp,
          directionsUrl: `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(`${db.settings.businessName}, ${address}`)}`
        });
        return;
      }
      cachedStoreGeo = {
        address,
        lat: loc.lat,
        lng: loc.lng,
        formattedAddress: top.formatted_address || address,
        placeId: top.place_id,
        fetchedAt: Date.now()
      };
      res.json({
        ok: true,
        businessName: db.settings.businessName,
        address,
        supportPhone: db.settings.supportPhone,
        supportWhatsapp: db.settings.supportWhatsapp,
        location: { lat: loc.lat, lng: loc.lng },
        formattedAddress: cachedStoreGeo.formattedAddress,
        placeId: cachedStoreGeo.placeId || null,
        directionsUrl: cachedStoreGeo.placeId ? `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(`${db.settings.businessName}, ${address}`)}&query_place_id=${encodeURIComponent(cachedStoreGeo.placeId)}` : `https://www.google.com/maps/search/?api=1&query=${loc.lat},${loc.lng}`
      });
    } catch {
      res.status(502).json({
        ok: false,
        code: "GEOCODE_NETWORK_ERROR",
        message: "Failed to reach Google Maps Geocoding API.",
        businessName: db.settings.businessName,
        address,
        supportPhone: db.settings.supportPhone,
        supportWhatsapp: db.settings.supportWhatsapp,
        directionsUrl: `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(`${db.settings.businessName}, ${address}`)}`
      });
    }
  });
  app2.get("/api/v1/products", (req, res) => {
    res.setHeader("Cache-Control", "no-store");
    const q = String(req.query.q || "").trim();
    const use = String(req.query.use || "");
    const category = String(req.query.category || "");
    const size = String(req.query.size || "");
    const offerOnly = req.query.offer === "true";
    const sort = String(req.query.sort || "popular");
    let list = db.products.filter((p) => p.status === "live");
    if (q) list = fuzzyMatchProducts(list, q);
    if (use && use !== "all") list = list.filter((p) => p.useType === use);
    if (category && category !== "all") list = list.filter((p) => p.categorySlug === category);
    if (size && size !== "all") list = list.filter((p) => p.variants.some((v) => v.sizeLabel === size && v.isActive));
    if (offerOnly) list = list.filter((p) => p.badges.includes("offer") || db.siteConfig.flashSales.some((f) => f.isActive && f.productIds.includes(p.id)));
    if (sort === "price_asc") {
      list = [...list].sort((a, b) => (a.variants[0]?.pricePaise || 0) - (b.variants[0]?.pricePaise || 0));
    } else if (sort === "price_desc") {
      list = [...list].sort((a, b) => (b.variants[0]?.pricePaise || 0) - (a.variants[0]?.pricePaise || 0));
    } else if (sort === "rating") {
      list = [...list].sort((a, b) => b.rating - a.rating);
    } else {
      list = [...list].sort((a, b) => b.salesLast30Days - a.salesLast30Days);
    }
    res.json({ products: list, total: list.length });
  });
  app2.get("/api/v1/products/:slug", (req, res) => {
    res.setHeader("Cache-Control", "no-store");
    const product = db.products.find((p) => p.slug === req.params.slug || p.id === req.params.slug);
    if (!product) {
      res.status(404).json({ code: "NOT_FOUND", message: "Product not found" });
      return;
    }
    const productBatches = db.batches.filter((b) => b.productId === product.id && b.qtyAvailable > 0).sort((a, b) => a.bestBefore.localeCompare(b.bestBefore));
    const productReviews = db.reviews.filter((r) => r.productId === product.id && r.status === "approved");
    const related = db.products.filter((p) => p.id !== product.id && p.status === "live").slice(0, 4);
    res.json({ product, batches: productBatches, reviews: productReviews, related });
  });
  app2.get("/api/v1/batches/:batchNumber", (req, res) => {
    const bn = req.params.batchNumber.trim().toUpperCase();
    const batch = db.batches.find((b) => b.batchNumber.toUpperCase() === bn);
    if (!batch) {
      res.status(404).json({ code: "NOT_FOUND", message: `Batch ${bn} not found` });
      return;
    }
    res.json({ batch });
  });
  app2.get("/api/v1/batches/:batchNumber/report", (req, res) => {
    const bn = req.params.batchNumber.trim().toUpperCase();
    const batch = db.batches.find((b) => b.batchNumber.toUpperCase() === bn);
    if (!batch) {
      res.status(404).send("<h1>Batch Lab Report Not Found</h1>");
      return;
    }
    res.setHeader("Content-Type", "text/html; charset=utf-8");
    res.send(`<!doctype html><html><head><title>Lab Report ${batch.batchNumber}</title>
      <style>body{font-family:system-ui,sans-serif;max-width:720px;margin:40px auto;padding:24px;background:#FFF6DE;color:#1D1B16}
      .card{background:#fff;border:2px solid #4B2E1A;border-radius:16px;padding:24px}
      table{width:100%;border-collapse:collapse;margin-top:16px}td,th{border:1px solid #E5D4AA;padding:10px;text-align:left}</style></head>
      <body><div class="card"><h1>NABL Batch Purity Certificate</h1>
      <p><strong>${db.settings.businessName}</strong> \xB7 FSSAI: ${db.settings.fssaiNumber}</p>
      <table>
        <tr><th>Batch Number</th><td>${batch.batchNumber}</td></tr>
        <tr><th>Product</th><td>${batch.productNameEn} (${batch.sizeLabel})</td></tr>
        <tr><th>Seed Origin</th><td>${batch.seedSource}</td></tr>
        <tr><th>Pressed On</th><td>${batch.pressedOn}</td></tr>
        <tr><th>Best Before</th><td>${batch.bestBefore}</td></tr>
        <tr><th>Free Fatty Acid (FFA)</th><td>${batch.labSummary.ffaPercent} (Limit &lt; 0.5%)</td></tr>
        <tr><th>Peroxide Value</th><td>${batch.labSummary.peroxideValue} (Limit &lt; 2.0)</td></tr>
        <tr><th>Moisture</th><td>${batch.labSummary.moisturePercent}</td></tr>
        <tr><th>Adulteration Screening</th><td><strong>${batch.labSummary.adulterationTest}</strong></td></tr>
        <tr><th>Tested By</th><td>${batch.labSummary.testedLab}</td></tr>
      </table>
      <p style="margin-top:20px"><button onclick="window.print()">Print / Save PDF</button></p></div></body></html>`);
  });
  app2.post("/api/v1/polls/:id/vote", (req, res) => {
    const { optionId, phone } = req.body;
    const voterKey = phone ? normalizeIndianPhone(phone) || phone : req.ip || "anon";
    if (db.poll.votedPhones.includes(voterKey)) {
      res.status(409).json({ code: "ALREADY_VOTED", message: "You have already voted from this phone/device!", poll: db.poll });
      return;
    }
    const opt = db.poll.options.find((o) => o.id === optionId);
    if (!opt) {
      res.status(400).json({ code: "INVALID_OPTION", message: "Invalid poll option" });
      return;
    }
    opt.votes += 1;
    db.poll.votedPhones.push(voterKey);
    persistDb();
    emitRealtime("poll.updated", "public", db.poll);
    res.json({ poll: db.poll });
  });
  app2.post("/api/v1/stock-alerts", (req, res) => {
    const { variantId, phone } = req.body;
    const normalized = normalizeIndianPhone(phone || "");
    if (!normalized) {
      res.status(400).json({ code: "INVALID_PHONE", message: "Enter a valid 10-digit Indian mobile number." });
      return;
    }
    db.stockAlerts.push({ id: `sa-${Date.now()}`, variantId, phone: normalized, createdAt: (/* @__PURE__ */ new Date()).toISOString() });
    persistDb();
    res.json({ ok: true, message: "We will WhatsApp you the moment this batch is pressed!" });
  });
  app2.post("/api/v1/newsletter", (req, res) => {
    const { phone } = req.body;
    const normalized = normalizeIndianPhone(phone || "");
    if (!normalized) {
      res.status(400).json({ code: "INVALID_PHONE", message: "Enter a valid 10-digit mobile number." });
      return;
    }
    if (!db.newsletterSubscribers.some((s) => s.phone === normalized)) {
      db.newsletterSubscribers.push({ phone: normalized, consentAt: (/* @__PURE__ */ new Date()).toISOString() });
      persistDb();
    }
    res.json({ ok: true, phone: normalized });
  });
  app2.get("/api/v1/wholesale/catalog", (_req, res) => {
    res.json({
      edition: "2026-27",
      brochureUrl: WHOLESALE_BROCHURE_URL,
      highlights: WHOLESALE_HIGHLIGHTS,
      skus: WHOLESALE_CATALOG_SKUS,
      bulkTinSlabs: BULK_TIN_SLABS
    });
  });
  app2.get("/api/v1/admin/wholesale-enquiries", requireRole("customers"), (_req, res) => {
    res.json({ items: db.wholesaleEnquiries });
  });
  app2.post("/api/v1/wholesale-enquiry", (req, res) => {
    const { businessName, gstNumber, email, address, product, qty, estimatedTotalInr, phone } = req.body;
    const normalizedPhone = normalizeIndianPhone(String(phone || ""));
    if (!String(businessName || "").trim() || !normalizedPhone) {
      res.status(400).json({ code: "VALIDATION_ERROR", message: "Business / store name and a valid 10-digit Indian phone are required." });
      return;
    }
    const entry = {
      id: `wh-${Date.now()}`,
      businessName: String(businessName).trim(),
      gstNumber: String(gstNumber || "").trim(),
      email: String(email || "").trim(),
      address: String(address || "").trim(),
      product: String(product || "Assorted Aura 2026-27 Catalogue Cases").trim(),
      qty: String(qty || "1+ cases").trim(),
      estimatedTotalInr: Number(estimatedTotalInr) || void 0,
      phone: normalizedPhone,
      createdAt: (/* @__PURE__ */ new Date()).toISOString()
    };
    db.wholesaleEnquiries.unshift(entry);
    db.notifications.unshift({
      id: `not-${Date.now()}`,
      group: "Customers",
      title: `New Trade Partner Enquiry: ${entry.businessName}`,
      body: `${entry.qty} \xB7 ${entry.phone}`,
      link: "/admin/customers",
      read: false,
      whatsappEnabled: true,
      createdAt: (/* @__PURE__ */ new Date()).toISOString()
    });
    persistDb();
    res.json({ ok: true, enquiry: entry });
  });
  app2.post("/api/v1/contact-enquiry", (req, res) => {
    const { name, phone, message } = req.body;
    if (!name || !phone || !message) {
      res.status(400).json({ code: "VALIDATION_ERROR", message: "Name, phone, and message are required." });
      return;
    }
    db.contactEnquiries.unshift({ id: `ce-${Date.now()}`, name, phone, message, createdAt: (/* @__PURE__ */ new Date()).toISOString() });
    persistDb();
    res.json({ ok: true });
  });
  app2.get("/api/v1/chat/roles", (_req, res) => {
    res.json({ roles: Object.values(CHAT_ROLES) });
  });
  app2.post("/api/v1/chat", async (req, res) => {
    const { message, history = [], roleId = "concierge", lang = "en" } = req.body;
    const trimmed = String(message || "").trim();
    if (!trimmed) {
      res.status(400).json({ code: "EMPTY_MESSAGE", message: "Please type a question before sending." });
      return;
    }
    try {
      const result = await runGeminiChatTurn({
        db,
        message: trimmed,
        history,
        roleId,
        lang
      });
      res.json({ ok: true, ...result });
    } catch (err) {
      const mapped = mapGeminiError(err, resolveChatRole(roleId).model);
      const httpStatus = toProxySafeErrorStatus(mapped.status);
      res.status(httpStatus).json({
        ok: false,
        code: mapped.code,
        message: mapped.message,
        upstreamStatus: mapped.status
      });
    }
  });
  app2.post("/api/v1/chat/stream", async (req, res) => {
    const { message, history = [], roleId = "concierge", lang = "en" } = req.body;
    const trimmed = String(message || "").trim();
    if (!trimmed) {
      res.status(400).json({ code: "EMPTY_MESSAGE", message: "Please type a question before sending." });
      return;
    }
    res.setHeader("Content-Type", "text/event-stream; charset=utf-8");
    res.setHeader("Cache-Control", "no-cache, no-transform");
    res.setHeader("Connection", "keep-alive");
    res.flushHeaders?.();
    res.write(": connected\n\n");
    let closed = false;
    req.on("close", () => {
      closed = true;
    });
    try {
      const result = await streamGeminiChatTurn(
        { db, message: trimmed, history, roleId, lang },
        (chunkText) => {
          if (!closed) {
            res.write(`data: ${JSON.stringify({ chunk: chunkText })}

`);
          }
        }
      );
      if (!closed) {
        res.write(`data: ${JSON.stringify({ done: true, model: result.model, roleId: result.roleId })}

`);
        res.end();
      }
    } catch (err) {
      const mapped = mapGeminiError(err, resolveChatRole(roleId).model);
      if (!closed) {
        res.write(`data: ${JSON.stringify({ error: true, code: mapped.code, status: mapped.status, message: mapped.message })}

`);
        res.end();
      }
    }
  });
  app2.get("/api/v1/session", async (req, res) => {
    res.setHeader("Cache-Control", "no-store");
    try {
      await refreshFromSupabaseIfNeeded(true);
      const guestId = getOrCreateGuestId(req, res);
      const resolved = await resolveSession(req);
      if (resolved) {
        const { customer } = resolved;
        const liveCart = await supabaseStorage.getCustomerCartDirect(customer.id) || getCustomerCartRecord(customer.id, customer.uid) || {
          customerId: customer.id,
          lines: [],
          updatedAt: (/* @__PURE__ */ new Date()).toISOString()
        };
        const orders = filterOrdersForCustomer(db.orders, customer);
        const addresses = db.addresses.filter((a) => a.customerId === customer.id);
        const subscriptions = db.subscriptions.filter((s) => s.customerId === customer.id);
        const claims = db.claims.filter((c) => c.customerId === customer.id);
        res.json({
          ok: true,
          authenticated: true,
          guestId,
          customer: sanitizeCustomerForClient(customer),
          cart: liveCart,
          orders,
          addresses,
          subscriptions,
          claims
        });
        return;
      }
      const guestCartKey = buildGuestCartCustomerId(guestId);
      const guestCart = (guestCartKey ? await supabaseStorage.getCustomerCartDirect(guestCartKey) : null) || (guestCartKey ? getCustomerCartRecord(guestCartKey) : null) || {
        customerId: guestCartKey,
        lines: [],
        updatedAt: (/* @__PURE__ */ new Date()).toISOString()
      };
      res.json({
        ok: true,
        authenticated: false,
        guestId,
        customer: null,
        cart: guestCart,
        orders: [],
        addresses: [],
        subscriptions: [],
        claims: []
      });
    } catch (err) {
      console.error("[Session] Error loading session:", err);
      res.status(500).json({ ok: false, code: "SESSION_ERROR", message: "Unable to load session from Supabase." });
    }
  });
  app2.get("/api/v1/cart", async (req, res) => {
    res.setHeader("Cache-Control", "no-store");
    try {
      await ensureSupabaseHydrated();
      const guestId = getOrCreateGuestId(req, res);
      const resolved = await resolveSession(req);
      const targetId = resolved ? resolved.customer.id : buildGuestCartCustomerId(guestId);
      const liveCart = await supabaseStorage.getCustomerCartDirect(targetId) || getCustomerCartRecord(targetId, resolved?.customer.uid) || {
        customerId: targetId,
        lines: [],
        updatedAt: (/* @__PURE__ */ new Date()).toISOString()
      };
      res.json({ ok: true, guestId, authenticated: Boolean(resolved), cart: liveCart });
    } catch (err) {
      console.error("[Cart] GET error:", err);
      res.status(500).json({ ok: false, code: "CART_LOAD_ERROR", message: "Unable to load cart from Supabase." });
    }
  });
  app2.put("/api/v1/cart", async (req, res) => {
    res.setHeader("Cache-Control", "no-store");
    try {
      await ensureSupabaseHydrated();
      const guestId = getOrCreateGuestId(req, res);
      const resolved = await resolveSession(req);
      const { lines = [], appliedCoupon } = req.body;
      const targetId = resolved ? resolved.customer.id : buildGuestCartCustomerId(guestId);
      const record = saveCustomerCartRecord(targetId, resolved?.customer.uid, lines, appliedCoupon);
      if (sqlDb) {
        try {
          saveAuraDatabaseToSql(sqlDb, db);
        } catch (e) {
          console.error("SQL cart mirror error:", e);
        }
      }
      const saveRes = await supabaseStorage.upsertCustomerCartDirect(record);
      if (!saveRes.ok && supabaseStorage.config.mode !== "sqlite_fallback") {
        res.status(500).json({ ok: false, code: "CART_SAVE_ERROR", message: saveRes.error || "Failed to save cart to Supabase." });
        return;
      }
      if (resolved) {
        emitRealtime("cart.updated", `customer:${resolved.customer.id}`, {
          customerId: resolved.customer.id,
          lines: record.lines,
          appliedCoupon: record.appliedCoupon || ""
        });
      }
      res.json({ ok: true, guestId, authenticated: Boolean(resolved), cart: record });
    } catch (err) {
      console.error("[Cart] PUT error:", err);
      res.status(500).json({ ok: false, code: "CART_SAVE_ERROR", message: "Unable to save cart to Supabase." });
    }
  });
  app2.post("/api/v1/auth/firebase", async (req, res) => {
    res.setHeader("Cache-Control", "no-store");
    try {
      await refreshFromSupabaseIfNeeded(true);
      const guestId = getOrCreateGuestId(req, res);
      const { idToken, name, phone, localCart, appliedCoupon } = req.body;
      if (!idToken || typeof idToken !== "string" || idToken.trim().length < 20) {
        res.status(400).json({ code: "MISSING_TOKEN", message: "Firebase ID token is required." });
        return;
      }
      let verified;
      try {
        verified = await verifyFirebaseIdToken(idToken);
      } catch (verifyErr) {
        const message = verifyErr instanceof Error ? verifyErr.message : "Invalid Firebase authentication token.";
        res.status(401).json({ code: "INVALID_FIREBASE_TOKEN", message });
        return;
      }
      if (verified.signInProvider !== "google.com") {
        res.status(403).json({
          code: "GOOGLE_ONLY_AUTH",
          message: "Please continue with Google to sign in or create an account."
        });
        return;
      }
      const verifiedPhone = normalizeIndianPhone(verified.phoneNumber || phone || "") || verified.phoneNumber || "";
      const cleanEmail = verified.email ? normalizeEmail(verified.email) : "";
      const preferredName = String(name || verified.name || "").trim().slice(0, 120);
      let customer = matchCustomerAccount(db.customers, {
        uid: verified.uid,
        email: cleanEmail || void 0,
        phone: verifiedPhone || void 0
      });
      let isNew = false;
      let mutated = false;
      const nowIso = (/* @__PURE__ */ new Date()).toISOString();
      if (!customer) {
        isNew = true;
        mutated = true;
        customer = {
          id: `cust-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
          uid: verified.uid,
          photoURL: verified.picture || void 0,
          name: preferredName || (cleanEmail ? cleanEmail.split("@")[0] : "Aura Customer"),
          phone: verifiedPhone,
          email: cleanEmail,
          language: "en",
          group: "Regular",
          walletPaise: 0,
          auraPoints: 50,
          referralCode: `AURA${Math.floor(1e3 + Math.random() * 9e3)}`,
          totalOrders: 0,
          totalSpentPaise: 0,
          failedCodCount: 0,
          codAllowed: true,
          marketingConsent: true,
          consentAt: nowIso,
          blocked: false,
          notes: `Verified via Firebase (${verified.signInProvider})`,
          city: "Madurai",
          pincode: "625001",
          createdAt: nowIso
        };
        db.customers.unshift(customer);
      } else {
        if (customer.uid !== verified.uid) {
          customer.uid = verified.uid;
          mutated = true;
        }
        if (verified.picture && customer.photoURL !== verified.picture) {
          customer.photoURL = verified.picture;
          mutated = true;
        }
        if (cleanEmail && !customer.email) {
          customer.email = cleanEmail;
          mutated = true;
        }
        if (verifiedPhone && !customer.phone) {
          customer.phone = verifiedPhone;
          mutated = true;
        }
        if (preferredName && (!customer.name || customer.name === "Valued Customer" || customer.name === "Aura Customer")) {
          customer.name = preferredName;
          mutated = true;
        }
      }
      await supabaseStorage.upsertCustomerAuthAccount({
        customerId: customer.id,
        email: customer.email || "",
        phone: customer.phone || "",
        passwordHash: "",
        provider: verified.signInProvider === "google.com" ? "google" : verified.signInProvider === "phone" ? "phone" : "email",
        createdAt: customer.createdAt || nowIso,
        updatedAt: nowIso
      });
      const cleanLocalCart = sanitizeCartLines(localCart);
      const merged = await mergeGuestAndLocalCartIntoCustomer(customer, guestId, cleanLocalCart, appliedCoupon);
      if (mutated || merged.mutated) {
        await persistDbNow();
      }
      const guestCartKey = buildGuestCartCustomerId(guestId);
      if (guestCartKey) await supabaseStorage.deleteCustomerCartDirect(guestCartKey);
      const sessionToken = await issueCustomerSession(req, res, customer, guestId);
      const addresses = db.addresses.filter((a) => a.customerId === customer.id);
      const orders = filterOrdersForCustomer(db.orders, customer);
      const safeCustomer = sanitizeCustomerForClient(customer);
      emitRealtime("customer.synced", `customer:${customer.id}`, {
        customer: safeCustomer,
        cart: merged.cartRecord
      });
      res.json({
        ok: true,
        isNew,
        provider: verified.signInProvider,
        guestId,
        sessionToken,
        customer: safeCustomer,
        addresses,
        orders,
        cart: merged.cartRecord
      });
    } catch (err) {
      console.error("[Auth] Firebase token exchange error:", err);
      res.status(500).json({ code: "FIREBASE_AUTH_FAILED", message: "Unable to complete sign-in right now." });
    }
  });
  const rejectNonGoogleCustomerAuth = (_req, res) => {
    res.setHeader("Cache-Control", "no-store");
    res.status(403).json({
      code: "GOOGLE_ONLY_AUTH",
      message: "Please continue with Google to sign in or create an account."
    });
  };
  app2.post("/api/v1/auth/signup", rejectNonGoogleCustomerAuth);
  app2.post("/api/v1/auth/signin", rejectNonGoogleCustomerAuth);
  app2.post("/api/v1/auth/reset-password", rejectNonGoogleCustomerAuth);
  app2.post("/api/v1/auth/otp/send", rejectNonGoogleCustomerAuth);
  app2.post("/api/v1/auth/otp/verify", rejectNonGoogleCustomerAuth);
  app2.post("/api/v1/auth/signout", async (req, res) => {
    res.setHeader("Cache-Control", "no-store");
    try {
      const bearer = extractBearerToken(req.header("authorization"));
      const cookies = parseCookieHeader(req.header("cookie"));
      const token = bearer || cookies[SESSION_COOKIE_NAME] || "";
      if (token && token.length >= 16) {
        await supabaseStorage.deleteCustomerSessionByTokenHash(hashSessionToken(token));
      }
      appendSetCookie(
        res,
        buildCookieHeaderValue(SESSION_COOKIE_NAME, "", {
          maxAgeSeconds: 0,
          secure: isSecureReq(req),
          httpOnly: true
        })
      );
      res.json({ ok: true });
    } catch {
      res.json({ ok: true });
    }
  });
  app2.post("/api/v1/cart/calculate", (req, res) => {
    res.setHeader("Cache-Control", "no-store");
    const {
      lines = [],
      couponCode,
      customerId,
      useWalletPaise = 0,
      usePoints = 0,
      selectedShippingPaise,
      pincode,
      city,
      isCod = false,
      stateCode = "Tamil Nadu"
    } = req.body;
    const customer = customerId ? db.customers.find((c) => c.id === customerId) : null;
    const breakdown = calculatePriceAndDiscounts({
      lines,
      products: db.products,
      flashSales: db.siteConfig.flashSales,
      combos: db.siteConfig.combos,
      coupons: db.siteConfig.coupons,
      couponCode,
      customer,
      useWalletPaise,
      usePoints,
      pointValuePaise: db.settings.pointValuePaise,
      shippingRule: db.shippingRule,
      selectedShippingPaise,
      pincode,
      city,
      isCod,
      stateCode,
      roundOffTotal: db.settings.roundOffTotal
    });
    res.json({ breakdown });
  });
  app2.post("/api/v1/checkout/verify", async (req, res) => {
    res.setHeader("Cache-Control", "no-store, no-cache, must-revalidate");
    await refreshFromSupabaseIfNeeded(true);
    const nowMs = Date.now();
    for (const resv of db.stockReservations) {
      if (resv.status === "active" && new Date(resv.expiresAt).getTime() < nowMs) {
        resv.status = "released";
        for (const item of resv.items) {
          const prod = db.products.find((p) => p.variants.some((v) => v.id === item.variantId));
          const variant = prod?.variants.find((v) => v.id === item.variantId);
          if (variant) variant.reserved = Math.max(0, variant.reserved - item.qty);
        }
      }
    }
    const {
      lines = [],
      reservationId,
      customerId,
      couponCode,
      useWalletPaise = 0,
      usePoints = 0,
      selectedShippingPaise,
      pincode,
      city,
      stateCode = "Tamil Nadu",
      clientTotalPaise
    } = req.body;
    const customer = customerId ? db.customers.find((c) => c.id === customerId) : null;
    const breakdown = calculatePriceAndDiscounts({
      lines,
      products: db.products,
      flashSales: db.siteConfig.flashSales,
      combos: db.siteConfig.combos,
      coupons: db.siteConfig.coupons,
      couponCode,
      customer,
      useWalletPaise,
      usePoints,
      pointValuePaise: db.settings.pointValuePaise,
      shippingRule: db.shippingRule,
      selectedShippingPaise,
      pincode,
      city,
      isCod: false,
      stateCode,
      roundOffTotal: db.settings.roundOffTotal
    });
    const supabaseStatus = supabaseStorage.getStatus();
    const databaseMode = supabaseStatus.connected ? supabaseStatus.mode : "sqlite";
    const verification = verifyCheckoutInventoryAndPricing({
      lines,
      products: db.products,
      batches: db.batches,
      reservations: db.stockReservations,
      reservationId,
      clientTotalPaise,
      serverTotalPaise: breakdown.totalPaise,
      databaseMode
    });
    res.status(verification.canSubmit ? 200 : 409).json({
      ok: verification.canSubmit,
      verification,
      breakdown,
      databaseMode,
      supabaseConnected: supabaseStatus.connected,
      serverTime: (/* @__PURE__ */ new Date()).toISOString()
    });
  });
  app2.post("/api/v1/checkout/start", async (req, res) => {
    res.setHeader("Cache-Control", "no-store");
    await refreshFromSupabaseIfNeeded(true);
    const idempKey = req.header("Idempotency-Key");
    if (idempKey && idempotencyStore.has(idempKey)) {
      const cached = idempotencyStore.get(idempKey);
      res.status(cached.status).json(cached.body);
      return;
    }
    const { lines = [], cartToken = `cart-${Date.now()}` } = req.body;
    if (!lines.length) {
      res.status(400).json({ code: "EMPTY_CART", message: "Your cart is empty." });
      return;
    }
    if (supabaseStorage.config.mode === "sqlite_fallback") {
      res.status(503).json({
        code: "SUPABASE_NOT_CONFIGURED",
        message: "Live Supabase database is not connected in this deployment environment (SUPABASE_DB_URL missing). Orders cannot be placed until Supabase is configured on this host."
      });
      return;
    }
    const reservedItems = [];
    for (const line of lines) {
      const prod = db.products.find((p) => p.id === line.productId);
      const variant = prod?.variants.find((v) => v.id === line.variantId);
      if (!prod || !variant) {
        res.status(400).json({ code: "INVALID_ITEM", message: "One or more products no longer exist." });
        return;
      }
      const available = variant.onHand - variant.reserved;
      if (available < line.qty) {
        res.status(409).json({
          code: "OUT_OF_STOCK",
          message: `Only ${available} left for ${prod.nameEn} (${variant.sizeLabel}).`,
          variantId: variant.id,
          available
        });
        return;
      }
      const fefo = allocateBatchesFEFO(db.batches, variant.id, line.qty);
      if (!fefo.ok) {
        res.status(409).json({
          code: "OUT_OF_STOCK",
          message: `Insufficient batch stock for ${prod.nameEn} (${variant.sizeLabel}).`,
          variantId: variant.id,
          available: fefo.available
        });
        return;
      }
      for (const alloc of fefo.allocations) {
        reservedItems.push({ variantId: variant.id, batchId: alloc.batchId, qty: alloc.qty });
      }
    }
    for (const line of lines) {
      const prod = db.products.find((p) => p.id === line.productId);
      const variant = prod.variants.find((v) => v.id === line.variantId);
      variant.reserved += line.qty;
    }
    const reservationId = `resv-${Date.now()}`;
    const expiresAt = new Date(Date.now() + db.settings.stockReservationMinutes * 6e4).toISOString();
    db.stockReservations.push({
      id: reservationId,
      cartToken,
      items: reservedItems,
      expiresAt,
      status: "active"
    });
    try {
      await persistDbNow();
    } catch (err) {
      console.error("[Checkout/Start] Supabase persist error:", err);
      res.status(500).json({ code: "PERSIST_FAILED", message: "Unable to reserve stock in Supabase. Please retry." });
      return;
    }
    emitRealtime("stock.changed", "public", { reason: "checkout_reserved" });
    const body = { ok: true, reservationId, expiresAt };
    if (idempKey) idempotencyStore.set(idempKey, { status: 200, body, createdAt: Date.now() });
    res.json(body);
  });
  app2.post("/api/v1/checkout/confirm", async (req, res) => {
    res.setHeader("Cache-Control", "no-store");
    await refreshFromSupabaseIfNeeded(true);
    const idempKey = req.header("Idempotency-Key");
    if (idempKey && idempotencyStore.has(idempKey)) {
      const cached = idempotencyStore.get(idempKey);
      res.status(cached.status).json(cached.body);
      return;
    }
    const {
      reservationId,
      lines = [],
      customerId,
      uid,
      customerEmail,
      phone,
      customerName,
      address,
      couponCode,
      useWalletPaise = 0,
      usePoints = 0,
      selectedCourierName,
      selectedShippingPaise,
      deliverySlot,
      packagingStyle,
      giftMessage,
      source,
      utmSource,
      utmCampaign
    } = req.body;
    if (!Array.isArray(lines) || lines.length === 0) {
      res.status(400).json({ code: "EMPTY_CART", message: "Your cart is empty. Please add at least one product before confirming." });
      return;
    }
    const normalizedPhone = normalizeIndianPhone(phone || address?.phone || "");
    if (!normalizedPhone) {
      res.status(400).json({ code: "INVALID_PHONE", message: "Valid 10-digit Indian mobile number is required." });
      return;
    }
    if (supabaseStorage.config.mode === "sqlite_fallback") {
      res.status(503).json({
        code: "SUPABASE_NOT_CONFIGURED",
        message: "Live Supabase database is not connected in this deployment environment. Order was NOT placed\u2014please configure SUPABASE_DB_URL."
      });
      return;
    }
    const supabaseStatus = supabaseStorage.getStatus();
    const preCheck = verifyCheckoutInventoryAndPricing({
      lines,
      products: db.products,
      batches: db.batches,
      reservations: db.stockReservations,
      reservationId,
      databaseMode: supabaseStatus.connected ? supabaseStatus.mode : "sqlite"
    });
    if (!preCheck.canSubmit) {
      res.status(409).json({
        code: "INVENTORY_VERIFICATION_FAILED",
        message: preCheck.summary,
        verification: preCheck
      });
      return;
    }
    const guestId = getOrCreateGuestId(req, res);
    const resolvedSession = await resolveSession(req);
    const cleanEmail = String(customerEmail || resolvedSession?.customer.email || "").trim().toLowerCase();
    let customer = resolvedSession?.customer || matchCustomerAccount(db.customers, {
      customerId,
      uid,
      email: cleanEmail,
      phone: normalizedPhone
    });
    if (!customer) {
      customer = {
        id: customerId && customerId.trim() ? customerId.trim() : `cust-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
        uid: uid || void 0,
        name: customerName || address.name || "Customer",
        phone: normalizedPhone,
        email: cleanEmail,
        language: "en",
        group: "Regular",
        walletPaise: 0,
        auraPoints: 50,
        referralCode: `AURA${Math.floor(1e3 + Math.random() * 9e3)}`,
        totalOrders: 0,
        totalSpentPaise: 0,
        failedCodCount: 0,
        codAllowed: true,
        marketingConsent: true,
        consentAt: (/* @__PURE__ */ new Date()).toISOString(),
        blocked: false,
        notes: "",
        city: address.city,
        pincode: address.pincode,
        createdAt: (/* @__PURE__ */ new Date()).toISOString()
      };
      db.customers.unshift(customer);
    } else {
      if (uid && !customer.uid) customer.uid = uid;
      if (cleanEmail && !customer.email) customer.email = cleanEmail;
      if (normalizedPhone && !customer.phone) customer.phone = normalizedPhone;
      if (customerName && customerName.trim() && (!customer.name || customer.name === "Valued Customer" || customer.name === "Customer" || customer.name.startsWith("Customer "))) {
        customer.name = customerName.trim();
      }
      if (address.city) customer.city = address.city;
      if (address.pincode) customer.pincode = address.pincode;
    }
    let savedCheckoutAddress = {
      ...address,
      customerId: customer.id,
      phone: normalizedPhone,
      id: address.id || `addr-${Date.now()}`
    };
    if (address?.line1 && address?.pincode) {
      const addrResult = upsertCustomerAddress(db.addresses, customer.id, {
        ...address,
        name: address.name || customer.name,
        phone: normalizedPhone
      });
      db.addresses = addrResult.addresses;
      savedCheckoutAddress = addrResult.savedAddress;
    }
    const breakdown = calculatePriceAndDiscounts({
      lines,
      products: db.products,
      flashSales: db.siteConfig.flashSales,
      combos: db.siteConfig.combos,
      coupons: db.siteConfig.coupons,
      couponCode,
      customer,
      useWalletPaise,
      usePoints,
      pointValuePaise: db.settings.pointValuePaise,
      shippingRule: db.shippingRule,
      selectedShippingPaise: 0,
      pincode: address.pincode,
      city: address.city,
      isCod: false,
      stateCode: address.state || "Tamil Nadu",
      roundOffTotal: db.settings.roundOffTotal
    });
    const resv = reservationId ? db.stockReservations.find((r) => r.id === reservationId && r.status === "active") : void 0;
    const orderItems = [];
    const mutatedBatchesMap = /* @__PURE__ */ new Map();
    const mutatedVariantsMap = /* @__PURE__ */ new Map();
    const createdMovements = [];
    const createdSubscriptions = [];
    const maxOrderSeq = db.orders.reduce((max, o) => {
      const m = String(o.orderNumber || "").match(/(\d+)$/);
      return m ? Math.max(max, Number(m[1])) : max;
    }, 1045);
    const orderSeq = maxOrderSeq + 1;
    const orderNumber = `AURA-2026-${orderSeq}`;
    const invoiceNumber = `${db.settings.invoicePrefix}${String(orderSeq).padStart(5, "0")}`;
    const orderId = `ord-${Date.now()}`;
    for (const line of lines) {
      const prod = db.products.find((p) => p.id === line.productId);
      const variant = prod?.variants.find((v) => v.id === line.variantId);
      if (!prod || !variant) {
        res.status(400).json({ code: "INVALID_ITEM", message: "Invalid product in cart." });
        return;
      }
      if (resv) {
        variant.reserved = Math.max(0, variant.reserved - line.qty);
      }
      const fefo = allocateBatchesFEFO(db.batches, variant.id, line.qty);
      if (!fefo.ok) {
        res.status(409).json({ code: "OUT_OF_STOCK", message: `Insufficient stock for ${prod.nameEn} (${variant.sizeLabel}).` });
        return;
      }
      for (const alloc of fefo.allocations) {
        const batch = db.batches.find((b) => b.id === alloc.batchId);
        batch.qtyAvailable = Math.max(0, batch.qtyAvailable - alloc.qty);
        if (batch.qtyAvailable === 0) batch.status = "exhausted";
        mutatedBatchesMap.set(batch.id, batch);
        const movement = {
          id: `sm-${Date.now()}-${Math.random().toString(36).slice(2, 5)}`,
          variantId: variant.id,
          sku: variant.sku,
          productName: `${prod.nameEn} (${variant.sizeLabel})`,
          batchNumber: batch.batchNumber,
          type: "order",
          qty: -alloc.qty,
          reason: `Order ${orderNumber}`,
          orderId,
          staffName: "System",
          createdAt: (/* @__PURE__ */ new Date()).toISOString()
        };
        db.stockMovements.unshift(movement);
        createdMovements.push(movement);
      }
      syncVariantStockFromBatches(variant.id);
      mutatedVariantsMap.set(variant.id, { productId: prod.id, variant });
      if (line.subscribeDays) {
        const sub = {
          id: `sub-${Date.now()}`,
          customerId: customer.id,
          customerName: customer.name,
          productId: prod.id,
          variantId: variant.id,
          productNameEn: prod.nameEn,
          sizeLabel: variant.sizeLabel,
          qty: line.qty,
          frequencyDays: line.subscribeDays,
          discountPercent: 5,
          nextRunAt: new Date(Date.now() + line.subscribeDays * 864e5).toISOString().slice(0, 10),
          status: "active",
          addressId: address.id || "addr-new",
          skipNext: false
        };
        db.subscriptions.unshift(sub);
        createdSubscriptions.push(sub);
      }
      const firstBatch = fefo.allocations[0];
      const lineTotal = variant.pricePaise * line.qty;
      const lineTax = Math.round(lineTotal * prod.gstPercent / (100 + prod.gstPercent));
      orderItems.push({
        id: `oi-${Date.now()}-${variant.id}`,
        productId: prod.id,
        variantId: variant.id,
        batchId: firstBatch.batchId,
        batchNumber: firstBatch.batchNumber,
        nameEn: prod.nameEn,
        nameTa: prod.nameTa,
        sizeLabel: variant.sizeLabel,
        image: prod.images[0],
        qty: line.qty,
        unitPricePaise: variant.pricePaise,
        costPaise: variant.costPaise,
        hsnCode: prod.hsnCode,
        gstPercent: prod.gstPercent,
        taxPaise: lineTax
      });
    }
    if (resv) resv.status = "converted";
    if (breakdown.walletUsedPaise > 0) customer.walletPaise = Math.max(0, customer.walletPaise - breakdown.walletUsedPaise);
    if (breakdown.pointsUsed > 0) customer.auraPoints = Math.max(0, customer.auraPoints - breakdown.pointsUsed);
    const earnedPoints = Math.floor(breakdown.totalPaise / 1e3) * db.settings.pointsPer10Rupees;
    customer.auraPoints += earnedPoints;
    customer.totalOrders += 1;
    customer.totalSpentPaise += breakdown.totalPaise;
    customer.lastOrderDate = (/* @__PURE__ */ new Date()).toISOString();
    if (breakdown.appliedCouponCode) {
      const cp = db.siteConfig.coupons.find((c) => c.code === breakdown.appliedCouponCode);
      if (cp) {
        cp.usedCount += 1;
        cp.revenuePaise += breakdown.totalPaise;
      }
    }
    const nowIso = (/* @__PURE__ */ new Date()).toISOString();
    const newOrder = {
      id: orderId,
      orderNumber,
      invoiceNumber,
      customerId: customer.id,
      uid: uid || customer.uid,
      customerName: customer.name,
      customerEmail: customerEmail || customer.email || "",
      customerPhone: customer.phone,
      address: savedCheckoutAddress,
      status: "confirmed",
      paymentStatus: "none",
      paymentMethod: "direct",
      subtotalPaise: breakdown.subtotalPaise,
      comboDiscountPaise: breakdown.comboDiscountPaise,
      couponDiscountPaise: breakdown.couponDiscountPaise,
      walletUsedPaise: breakdown.walletUsedPaise,
      pointsUsed: breakdown.pointsUsed,
      pointsDiscountPaise: breakdown.pointsDiscountPaise,
      shippingPaise: 0,
      codFeePaise: 0,
      taxableValuePaise: breakdown.taxableValuePaise,
      taxPaise: breakdown.taxPaise,
      roundOffPaise: breakdown.roundOffPaise,
      totalPaise: breakdown.totalPaise,
      couponCode: breakdown.appliedCouponCode,
      source: source === "phone" || source === "website" ? source : "whatsapp",
      utmSource: utmSource || "whatsapp_direct",
      utmCampaign: utmCampaign || void 0,
      giftMessage: giftMessage || void 0,
      notes: giftMessage ? `Customer note: ${giftMessage}` : "",
      courierName: "Direct Mill / WhatsApp",
      packingChecklist: { rightItems: false, leakProofSeal: false, packingPhotoUrl: "", invoiceInside: false },
      items: orderItems,
      events: [
        { id: `ev-${Date.now()}-1`, type: "placed", message: "Direct WhatsApp order placed from storefront cart", actor: "customer", actorName: customer.name, createdAt: nowIso },
        { id: `ev-${Date.now()}-2`, type: "confirmed", message: "Order saved to Supabase & queued in Admin for fresh packing", actor: "system", actorName: "Aura Mill", createdAt: nowIso }
      ],
      placedAt: nowIso,
      updatedAt: nowIso
    };
    db.orders.unshift(newOrder);
    clearCustomerCartRecord(customer.id, customer.uid);
    const guestCartKey = buildGuestCartCustomerId(guestId);
    if (guestCartKey) removeCustomerCartRecord(guestCartKey);
    const createdNotification = {
      id: `not-${Date.now()}`,
      group: "Orders",
      title: `New Order ${orderNumber} (${formatINR(newOrder.totalPaise)})`,
      body: `${customer.name} \xB7 ${orderItems.map((i) => `${i.qty}x ${i.sizeLabel}`).join(", ")}`,
      link: "/admin/orders",
      read: false,
      whatsappEnabled: true,
      createdAt: nowIso
    };
    db.notifications.unshift(createdNotification);
    const txRes = await supabaseStorage.persistOrderTransactionDirect({
      order: newOrder,
      customer,
      address: savedCheckoutAddress,
      updatedBatches: Array.from(mutatedBatchesMap.values()),
      updatedVariants: Array.from(mutatedVariantsMap.values()),
      stockMovements: createdMovements,
      reservation: resv || null,
      subscriptions: createdSubscriptions,
      notification: createdNotification,
      clearCartCustomerIds: [customer.id, guestCartKey].filter(Boolean)
    });
    if (!txRes.ok || !txRes.verifiedInSupabase) {
      console.error("[Checkout/Confirm] Atomic Supabase PostgreSQL persist failed:", txRes.error);
      const rollbackState = await supabaseStorage.reloadFromSupabase().catch(() => null);
      if (rollbackState) db = rollbackState;
      res.status(503).json({
        code: "PERSIST_FAILED",
        message: txRes.error || "Could not persist and verify your order in Supabase PostgreSQL. Please retry."
      });
      return;
    }
    if (sqlDb) {
      try {
        saveAuraDatabaseToSql(sqlDb, db);
      } catch (e) {
        console.error("SQL mirror error after order TX:", e);
      }
    }
    if (breakdown.appliedCouponCode) {
      supabaseStorage.queueSave(db);
    }
    lastSupabaseReloadMs = Date.now();
    let sessionToken;
    if (!resolvedSession || resolvedSession.customer.id !== customer.id) {
      try {
        sessionToken = await issueCustomerSession(req, res, customer, guestId);
      } catch (err) {
        console.error("[Checkout/Confirm] Session creation warning:", err);
      }
    }
    emitRealtime("order.created", "admin", newOrder);
    emitRealtime("stock.changed", "public", { reason: "order_confirmed", orderNumber });
    emitRealtime("notification.new", "admin", createdNotification);
    const customerAddresses = db.addresses.filter((a) => a.customerId === customer.id);
    const reqProto = String(req.headers["x-forwarded-proto"] || req.protocol || "https").split(",")[0].trim();
    const reqHost = String(req.headers["x-forwarded-host"] || req.get("host") || "").split(",")[0].trim();
    const requestOrigin = reqHost ? `${reqProto}://${reqHost}` : "";
    const waTemplate = buildWhatsappOrderTemplateFromOrder(newOrder, {
      origin: requestOrigin,
      settings: db.settings,
      deliverySlot,
      packagingStyle
    });
    const body = {
      ok: true,
      verifiedInSupabase: true,
      order: newOrder,
      invoiceUrl: waTemplate.invoiceUrl,
      trackUrl: waTemplate.trackUrl,
      whatsappMessage: waTemplate.message,
      whatsappUrl: waTemplate.whatsappUrl,
      earnedPoints,
      customer: sanitizeCustomerForClient(customer),
      addresses: customerAddresses,
      ...sessionToken ? { sessionToken } : {}
    };
    if (idempKey) idempotencyStore.set(idempKey, { status: 200, body, createdAt: Date.now() });
    res.json(body);
  });
  app2.get("/api/v1/orders/:number/track", async (req, res) => {
    res.setHeader("Cache-Control", "no-store");
    const orderNum = req.params.number.trim().toUpperCase();
    const phone = String(req.query.phone || "").trim();
    let order = await supabaseStorage.getOrderDirectByNumberOrId(orderNum);
    if (!order) {
      await refreshFromSupabaseIfNeeded(true);
      order = db.orders.find((o) => o.orderNumber.toUpperCase() === orderNum) || null;
    }
    if (!order) {
      res.status(404).json({ code: "NOT_FOUND", message: `Order ${orderNum} not found in Supabase.` });
      return;
    }
    if (phone) {
      const normalized = normalizeIndianPhone(phone);
      if (normalized && order.customerPhone !== normalized && !order.customerPhone.endsWith(phone.slice(-4))) {
        res.status(403).json({ code: "PHONE_MISMATCH", message: "Phone number does not match this order." });
        return;
      }
    }
    res.json({ ok: true, verifiedInSupabase: true, order });
  });
  app2.get("/api/v1/orders/:id/invoice", async (req, res) => {
    res.setHeader("Cache-Control", "no-store");
    let order = await supabaseStorage.getOrderDirectByNumberOrId(req.params.id);
    if (!order) {
      await refreshFromSupabaseIfNeeded(true);
      order = db.orders.find((o) => o.id === req.params.id || o.orderNumber === req.params.id) || null;
    }
    if (!order) {
      res.status(404).send("Invoice not found");
      return;
    }
    const reqProto = String(req.headers["x-forwarded-proto"] || req.protocol || "https").split(",")[0].trim();
    const reqHost = String(req.headers["x-forwarded-host"] || req.get("host") || "").split(",")[0].trim();
    const requestOrigin = reqHost ? `${reqProto}://${reqHost}` : "";
    const waTemplate = buildWhatsappOrderTemplateFromOrder(order, {
      origin: requestOrigin,
      settings: db.settings
    });
    res.setHeader("Content-Type", "text/html; charset=utf-8");
    res.send(
      renderMaduraiHeritageInvoiceHtml({
        order,
        settings: db.settings,
        invoiceUrl: waTemplate.invoiceUrl,
        whatsappShareUrl: waTemplate.whatsappUrl
      })
    );
  });
  app2.get("/api/v1/orders/:id/whatsapp-template", async (req, res) => {
    res.setHeader("Cache-Control", "no-store");
    const reqProto = String(req.headers["x-forwarded-proto"] || req.protocol || "https").split(",")[0].trim();
    const reqHost = String(req.headers["x-forwarded-host"] || req.get("host") || "").split(",")[0].trim();
    const requestOrigin = reqHost ? `${reqProto}://${reqHost}` : "";
    const styleParam = req.query.style === "express" ? "express" : "heritage";
    const result = await generateWhatsappTemplateFromSupabaseOrder({
      orderNumberOrId: req.params.id,
      storage: supabaseStorage,
      origin: requestOrigin,
      settings: db.settings,
      style: styleParam,
      fallbackOrders: db.orders
    });
    if (!result.ok) {
      res.status(result.code === "INVALID_IDENTIFIER" ? 400 : 404).json({
        ok: false,
        code: result.code,
        message: result.error
      });
      return;
    }
    res.json({
      ok: true,
      source: result.source,
      orderNumber: result.orderNumber,
      invoiceNumber: result.invoiceNumber,
      invoiceUrl: result.invoiceUrl,
      trackUrl: result.trackUrl,
      whatsappUrl: result.whatsappUrl,
      message: result.message
    });
  });
  app2.get("/api/v1/orders/:id/text-invoice", async (req, res) => {
    res.setHeader("Cache-Control", "no-store");
    const identifier = String(req.params.id || "").trim();
    if (!identifier) {
      res.status(400).json({ ok: false, code: "INVALID_IDENTIFIER", message: "Order ID or order number is required" });
      return;
    }
    let source = "supabase";
    let order = await supabaseStorage.getOrderDirectByNumberOrId(identifier);
    if (!order) {
      await refreshFromSupabaseIfNeeded(true);
      order = db.orders.find((o) => o.id === identifier || o.orderNumber === identifier) || null;
      source = "memory_fallback";
    }
    if (!order) {
      res.status(404).json({ ok: false, code: "NOT_FOUND", message: `Order "${identifier}" not found` });
      return;
    }
    const reqProto = String(req.headers["x-forwarded-proto"] || req.protocol || "https").split(",")[0].trim();
    const reqHost = String(req.headers["x-forwarded-host"] || req.get("host") || "").split(",")[0].trim();
    const requestOrigin = reqHost ? `${reqProto}://${reqHost}` : "";
    const includeLinks = req.query.links !== "false";
    const result = generateLuxuryTextInvoice(order, {
      origin: requestOrigin,
      settings: db.settings,
      includeLinks
    });
    if (req.query.format === "text") {
      res.setHeader("Content-Type", "text/plain; charset=utf-8");
      res.send(result.textInvoice);
      return;
    }
    res.json({
      ok: true,
      source,
      ...result
    });
  });
  app2.post("/api/v1/orders/:id/cancel", async (req, res) => {
    res.setHeader("Cache-Control", "no-store");
    await refreshFromSupabaseIfNeeded(true);
    const order = db.orders.find((o) => o.id === req.params.id || o.orderNumber === req.params.id);
    if (!order) {
      res.status(404).json({ code: "NOT_FOUND", message: "Order not found" });
      return;
    }
    if (!["pending_payment", "cod_pending_otp", "confirmed"].includes(order.status)) {
      res.status(400).json({ code: "CANNOT_CANCEL", message: "Orders already packed or shipped cannot be cancelled here." });
      return;
    }
    order.status = "cancelled";
    order.updatedAt = (/* @__PURE__ */ new Date()).toISOString();
    order.events.push({
      id: `ev-${Date.now()}`,
      type: "cancelled",
      message: `Cancelled by customer: ${req.body.reason || "Changed mind"}`,
      actor: "customer",
      actorName: order.customerName,
      createdAt: order.updatedAt
    });
    for (const item of order.items) {
      const batch = db.batches.find((b) => b.id === item.batchId);
      if (batch) {
        batch.qtyAvailable += item.qty;
        batch.status = "active";
      }
      syncVariantStockFromBatches(item.variantId);
      db.stockMovements.unshift({
        id: `sm-${Date.now()}-${item.id}`,
        variantId: item.variantId,
        sku: item.variantId,
        productName: item.nameEn,
        batchNumber: item.batchNumber,
        type: "cancel",
        qty: item.qty,
        reason: `Customer cancelled ${order.orderNumber}`,
        orderId: order.id,
        staffName: "System",
        createdAt: order.updatedAt
      });
    }
    await persistDbNow();
    emitRealtime("order.status_changed", "admin", order);
    emitRealtime("order.status_changed", `order:${order.orderNumber}`, order);
    emitRealtime("stock.changed", "public", { reason: "order_cancelled" });
    res.json({ ok: true, order });
  });
  app2.get("/api/v1/customers/:id/account", async (req, res) => {
    res.setHeader("Cache-Control", "no-store");
    await refreshFromSupabaseIfNeeded(true);
    const uid = String(req.query.uid || "").trim() || void 0;
    const email = String(req.query.email || "").trim().toLowerCase() || void 0;
    const phone = String(req.query.phone || "").trim() || void 0;
    const customer = matchCustomerAccount(db.customers, {
      customerId: req.params.id,
      uid: uid || req.params.id,
      email,
      phone
    });
    if (!customer) {
      res.json({ customer: null, orders: [], addresses: [], subscriptions: [], claims: [], cart: null });
      return;
    }
    const orders = filterOrdersForCustomer(db.orders, customer);
    const addresses = db.addresses.filter((a) => a.customerId === customer.id);
    const subscriptions = db.subscriptions.filter((s) => s.customerId === customer.id);
    const claims = db.claims.filter((c) => c.customerId === customer.id);
    const cart = getCustomerCartRecord(customer.id, customer.uid);
    res.json({ customer, orders, addresses, subscriptions, claims, cart });
  });
  app2.get("/api/v1/customers/:id/cart", async (req, res) => {
    res.setHeader("Cache-Control", "no-store");
    await refreshFromSupabaseIfNeeded(true);
    const uid = String(req.query.uid || "").trim() || void 0;
    const customer = matchCustomerAccount(db.customers, {
      customerId: req.params.id,
      uid: uid || req.params.id
    });
    const cart = getCustomerCartRecord(customer?.id || req.params.id, customer?.uid || uid);
    res.json({
      ok: true,
      cart: cart || {
        customerId: customer?.id || req.params.id,
        uid: customer?.uid || uid,
        lines: [],
        updatedAt: (/* @__PURE__ */ new Date()).toISOString()
      }
    });
  });
  app2.put("/api/v1/customers/:id/cart", async (req, res) => {
    res.setHeader("Cache-Control", "no-store");
    try {
      await ensureSupabaseHydrated();
      const { lines = [], uid, appliedCoupon } = req.body;
      const customer = matchCustomerAccount(db.customers, {
        customerId: req.params.id,
        uid: uid || req.params.id
      });
      const targetCustomerId = customer?.id || req.params.id;
      const targetUid = customer?.uid || (uid ? String(uid).trim() : void 0);
      const cart = saveCustomerCartRecord(targetCustomerId, targetUid, lines, appliedCoupon);
      if (sqlDb) {
        try {
          saveAuraDatabaseToSql(sqlDb, db);
        } catch (e) {
          console.error("SQL cart mirror error:", e);
        }
      }
      const saveRes = await supabaseStorage.upsertCustomerCartDirect(cart);
      if (!saveRes.ok && supabaseStorage.config.mode !== "sqlite_fallback") {
        res.status(500).json({ ok: false, code: "CART_SAVE_ERROR", message: saveRes.error || "Failed to persist cart to Supabase." });
        return;
      }
      res.json({ ok: true, cart });
    } catch (err) {
      console.error("[Customer Cart] PUT error:", err);
      res.status(500).json({ ok: false, code: "CART_SAVE_ERROR", message: "Unable to save customer cart to Supabase." });
    }
  });
  app2.post("/api/v1/customers/:id/addresses", async (req, res) => {
    res.setHeader("Cache-Control", "no-store");
    await refreshFromSupabaseIfNeeded(true);
    const { addresses: nextAddresses, savedAddress } = upsertCustomerAddress(db.addresses, req.params.id, {
      name: req.body.name || "Customer",
      phone: req.body.phone || "",
      line1: req.body.line1 || "",
      line2: req.body.line2 || "",
      landmark: req.body.landmark || "",
      city: req.body.city || "Madurai",
      state: req.body.state || "Tamil Nadu",
      pincode: req.body.pincode || "625001",
      isDefault: Boolean(req.body.isDefault)
    });
    db.addresses = nextAddresses;
    await persistDbNow();
    res.json({ ok: true, address: savedAddress });
  });
  app2.post("/api/v1/customers/:id/redeem", async (req, res) => {
    res.setHeader("Cache-Control", "no-store");
    await refreshFromSupabaseIfNeeded(true);
    const customer = matchCustomerAccount(db.customers, { customerId: req.params.id });
    if (!customer) {
      res.status(404).json({ code: "NOT_FOUND", message: "Customer not found" });
      return;
    }
    const points = Number(req.body.points || 100);
    if (customer.auraPoints < points) {
      res.status(400).json({ code: "INSUFFICIENT_POINTS", message: "Not enough Aura Drops to redeem this reward." });
      return;
    }
    customer.auraPoints -= points;
    customer.walletPaise += points * db.settings.pointValuePaise;
    await persistDbNow();
    res.json({ ok: true, customer });
  });
  app2.patch("/api/v1/subscriptions/:id", (req, res) => {
    const sub = db.subscriptions.find((s) => s.id === req.params.id);
    if (!sub) {
      res.status(404).json({ code: "NOT_FOUND", message: "Subscription not found" });
      return;
    }
    if (req.body.status) sub.status = req.body.status;
    if (typeof req.body.skipNext === "boolean") sub.skipNext = req.body.skipNext;
    if (req.body.frequencyDays) sub.frequencyDays = req.body.frequencyDays;
    if (req.body.qty) sub.qty = req.body.qty;
    persistDb();
    res.json({ ok: true, subscription: sub });
  });
  app2.get("/api/v1/admin/bootstrap", async (req, res) => {
    res.setHeader("Cache-Control", "no-store");
    const forceFresh = req.query.fresh !== "0" && req.query.fresh !== "false";
    await refreshFromSupabaseIfNeeded(forceFresh);
    const staff = getStaffFromReq(req);
    const toIstDateKey = (iso) => {
      const ts = Date.parse(iso);
      if (Number.isNaN(ts)) return iso.slice(0, 10);
      return new Date(ts + 330 * 6e4).toISOString().slice(0, 10);
    };
    const todayKey = toIstDateKey((/* @__PURE__ */ new Date()).toISOString());
    const todayOrdersList = db.orders.filter((o) => toIstDateKey(o.placedAt || "") === todayKey);
    const todayOrders = todayOrdersList.length;
    const todaySalesPaise = todayOrdersList.filter((o) => o.status !== "cancelled").reduce((s, o) => s + o.totalPaise, 0);
    const toPack = db.orders.filter((o) => o.status === "confirmed").length;
    const toShip = db.orders.filter((o) => o.status === "packed").length;
    const lowStockCount = db.products.reduce((acc, p) => acc + p.variants.filter((v) => v.onHand - v.reserved <= v.minLevel).length, 0);
    const failedDeliveries = db.orders.filter((o) => o.status === "failed_delivery" || o.status === "rto").length;
    const salesMap = computeProduct30dSalesMap(db.orders);
    const productsWithRealSales = db.products.map((p) => ({
      ...p,
      salesLast30Days: salesMap[p.id] || 0
    }));
    res.json({
      currentStaff: staff,
      permissions: ROLE_PERMISSIONS[staff.role],
      kpis: { todayOrders, todaySalesPaise, toPack, toShip, lowStockCount, failedDeliveries },
      orders: hasPerm(staff.role, "orders") ? db.orders : [],
      products: productsWithRealSales,
      batches: db.batches,
      stockMovements: db.stockMovements.slice(0, 60),
      courierPartners: db.courierPartners,
      shippingRule: db.shippingRule,
      shipments: db.shipments,
      codRemittances: db.codRemittances,
      claims: db.claims,
      tickets: db.tickets,
      siteConfig: db.siteConfig,
      promotionVersions: db.promotionVersions,
      staff: hasPerm(staff.role, "staff") ? db.staff : [],
      auditLogs: db.auditLogs.slice(0, 100),
      notifications: db.notifications,
      settings: db.settings,
      customersTotal: db.customers.length,
      wholesaleEnquiriesCount: db.wholesaleEnquiries.length,
      contactEnquiriesCount: db.contactEnquiries.length,
      newsletterCount: db.newsletterSubscribers.length,
      stockAlertsCount: db.stockAlerts.length
    });
  });
  app2.post("/api/v1/admin/notifications/read-all", (_req, res) => {
    db.notifications.forEach((n) => {
      n.read = true;
    });
    persistDb();
    res.json({ ok: true, notifications: db.notifications });
  });
  app2.patch("/api/v1/admin/notifications/:id/read", (req, res) => {
    const item = db.notifications.find((n) => n.id === req.params.id);
    if (item) {
      item.read = true;
      persistDb();
    }
    res.json({ ok: true, notifications: db.notifications });
  });
  app2.get("/api/v1/admin/enquiries", requireRole("customers"), (_req, res) => {
    res.json({
      wholesaleEnquiries: db.wholesaleEnquiries,
      contactEnquiries: db.contactEnquiries,
      newsletterSubscribers: db.newsletterSubscribers,
      stockAlerts: db.stockAlerts
    });
  });
  app2.patch("/api/v1/admin/customers/:id", requireRole("customers"), (req, res) => {
    const staff = getStaffFromReq(req);
    const cust = db.customers.find((c) => c.id === req.params.id);
    if (!cust) {
      res.status(404).json({ code: "NOT_FOUND", message: "Customer not found" });
      return;
    }
    const prevSummary = `${cust.group} | COD:${cust.codAllowed} | Blocked:${cust.blocked}`;
    const { name, group, codAllowed, blocked, notes, city, pincode } = req.body;
    if (typeof name === "string" && name.trim()) cust.name = name.trim();
    if (group && ["Regular", "Wholesale", "VIP", "Inactive"].includes(group)) cust.group = group;
    if (typeof codAllowed === "boolean") cust.codAllowed = codAllowed;
    if (typeof blocked === "boolean") cust.blocked = blocked;
    if (typeof notes === "string") cust.notes = notes;
    if (typeof city === "string" && city.trim()) cust.city = city.trim();
    if (typeof pincode === "string" && pincode.trim()) cust.pincode = pincode.trim();
    const nextSummary = `${cust.group} | COD:${cust.codAllowed} | Blocked:${cust.blocked}`;
    writeAudit(staff, "UPDATE_CUSTOMER", "Customer", cust.phone, prevSummary, nextSummary, req);
    persistDb();
    res.json({ ok: true, customer: cust });
  });
  app2.get("/api/v1/admin/customers", requireRole("customers"), async (req, res) => {
    res.setHeader("Cache-Control", "no-store");
    await refreshFromSupabaseIfNeeded(true);
    const search = String(req.query.q || "").toLowerCase();
    const segment = String(req.query.segment || "all");
    const page = Math.max(1, Number(req.query.page || 1));
    const limit = Math.min(100, Math.max(10, Number(req.query.limit || 25)));
    let list = db.customers;
    if (search) {
      list = list.filter((c) => c.name.toLowerCase().includes(search) || c.phone.includes(search) || c.city.toLowerCase().includes(search));
    }
    if (segment === "Loyal") list = list.filter((c) => c.totalOrders >= 5);
    else if (segment === "Big spenders") list = list.filter((c) => c.totalSpentPaise >= 3e5);
    else if (segment === "At risk") list = list.filter((c) => c.group === "Inactive");
    else if (segment === "Wholesale") list = list.filter((c) => c.group === "Wholesale");
    else if (segment === "Subscribers") list = list.filter((c) => c.isSubscriber);
    else if (segment === "Complainers") list = list.filter((c) => c.hasComplaint);
    else if (segment === "VIP") list = list.filter((c) => c.group === "VIP");
    const total = list.length;
    const items = list.slice((page - 1) * limit, page * limit);
    res.json({ items, total, page, limit, totalPages: Math.ceil(total / limit) });
  });
  app2.post("/api/v1/admin/customers/import", requireRole("customers"), (req, res) => {
    const staff = getStaffFromReq(req);
    const rows = Array.isArray(req.body.rows) ? req.body.rows : [];
    let imported = 0;
    let skipped = 0;
    for (const r of rows) {
      const phone = normalizeIndianPhone(String(r.phone || ""));
      if (!phone || !r.name) {
        skipped += 1;
        continue;
      }
      if (!db.customers.some((c) => c.phone === phone)) {
        db.customers.unshift({
          id: `cust-imp-${Date.now()}-${imported}`,
          name: String(r.name),
          phone,
          email: String(r.email || ""),
          language: "en",
          group: r.group || "Regular",
          walletPaise: 0,
          auraPoints: 0,
          referralCode: `AURA${Math.floor(1e3 + Math.random() * 9e3)}`,
          totalOrders: Number(r.totalOrders || 0),
          totalSpentPaise: 0,
          failedCodCount: 0,
          codAllowed: true,
          marketingConsent: false,
          // DPDP Act rule: import as no consent unless proof
          blocked: false,
          notes: String(r.notes || ""),
          city: String(r.city || "Chennai"),
          pincode: String(r.pincode || "600001"),
          createdAt: (/* @__PURE__ */ new Date()).toISOString()
        });
        imported += 1;
      } else {
        skipped += 1;
      }
    }
    writeAudit(staff, "IMPORT_CUSTOMERS", "Customer", "bulk", "-", `Imported ${imported}, skipped ${skipped}`, req);
    persistDb();
    res.json({ ok: true, imported, skipped, totalCustomers: db.customers.length });
  });
  app2.get("/api/v1/admin/orders", requireRole("orders"), async (req, res) => {
    const forceFresh = req.query.fresh !== "0" && req.query.fresh !== "false";
    await refreshFromSupabaseIfNeeded(forceFresh);
    const staff = getStaffFromReq(req);
    const statusFilter = String(req.query.status || "all").trim();
    const searchQuery = String(req.query.q || "").trim();
    const filtered = db.orders.filter((o) => {
      if (!matchesOrderStatusFilter(o.status, statusFilter)) return false;
      if (searchQuery) {
        const hay = `${o.orderNumber} ${o.invoiceNumber} ${o.customerName} ${o.customerPhone} ${o.awbNumber || ""}`.toLowerCase();
        if (!hay.includes(searchQuery.toLowerCase())) return false;
      }
      return true;
    });
    const supabaseStatus = supabaseStorage.getStatus();
    res.setHeader("Cache-Control", "no-store");
    res.json({
      ok: true,
      fetchedAt: (/* @__PURE__ */ new Date()).toISOString(),
      databaseMode: supabaseStatus.connected ? supabaseStatus.mode : "sqlite",
      supabase: supabaseStatus,
      queryParams: {
        status: statusFilter,
        q: searchQuery,
        fresh: forceFresh,
        staffRole: staff.role
      },
      totalInDatabase: db.orders.length,
      filteredCount: filtered.length,
      orders: filtered,
      ordersQueryLogs: supabaseStorage.getOrdersQueryLogs().slice(0, 15)
    });
  });
  app2.get("/api/v1/admin/orders/diagnostics", requireRole("orders"), async (req, res) => {
    await refreshFromSupabaseIfNeeded(true);
    const staff = getStaffFromReq(req);
    const statusFilter = String(req.query.status || "all").trim();
    const searchQuery = String(req.query.q || "").trim();
    const supabaseStatus = supabaseStorage.getStatus();
    const liveInspection = await supabaseStorage.inspectOrdersTableLive();
    const visibleOrders = db.orders.filter((o) => {
      if (!matchesOrderStatusFilter(o.status, statusFilter)) return false;
      if (searchQuery) {
        const hay = `${o.orderNumber} ${o.invoiceNumber} ${o.customerName} ${o.customerPhone} ${o.awbNumber || ""}`.toLowerCase();
        if (!hay.includes(searchQuery.toLowerCase())) return false;
      }
      return true;
    });
    const report = runAdminOrdersDiagnostic({
      databaseMode: supabaseStatus.connected ? supabaseStatus.mode : "sqlite",
      supabaseConnected: supabaseStatus.connected,
      supabaseLastError: supabaseStatus.lastError,
      actualSqlColumns: liveInspection.actualSqlColumns,
      rlsPolicies: liveInspection.rlsPolicies,
      rawSupabaseOrderRows: liveInspection.rawOrders,
      rawSupabaseOrderItemRows: liveInspection.rawOrderItems,
      apiOrders: db.orders,
      queryLogs: liveInspection.queryLogs,
      activeFilters: {
        statusTab: statusFilter,
        searchQuery,
        staffRole: staff.role,
        visibleOrdersCount: visibleOrders.length
      }
    });
    res.setHeader("Cache-Control", "no-store");
    res.json({
      ok: true,
      supabase: supabaseStatus,
      liveInspection: {
        actualSqlColumns: liveInspection.actualSqlColumns,
        rlsPolicies: liveInspection.rlsPolicies,
        rawOrdersCount: liveInspection.rawOrders.length,
        rawOrderItemsCount: liveInspection.rawOrderItems.length,
        rawOrdersSample: liveInspection.rawOrders.slice(0, 5).map(({ payload_json: _ignored, ...cols }) => cols)
      },
      diagnostic: report
    });
  });
  app2.patch("/api/v1/admin/orders/:id/status", requireRole("orders"), async (req, res) => {
    res.setHeader("Cache-Control", "no-store");
    await refreshFromSupabaseIfNeeded(true);
    const staff = getStaffFromReq(req);
    const order = db.orders.find((o) => o.id === req.params.id);
    if (!order) {
      res.status(404).json({ code: "NOT_FOUND", message: "Order not found" });
      return;
    }
    const nextStatus = req.body.status;
    if (!canTransitionOrderStatus(order.status, nextStatus)) {
      res.status(400).json({ code: "ILLEGAL_TRANSITION", message: `Cannot move order from ${order.status} to ${nextStatus}.` });
      return;
    }
    if (nextStatus === "packed" && req.body.checklist) {
      order.packingChecklist = { ...req.body.checklist, completedBy: staff.name, completedAt: (/* @__PURE__ */ new Date()).toISOString() };
    }
    const prevStatus = order.status;
    order.status = nextStatus;
    order.updatedAt = (/* @__PURE__ */ new Date()).toISOString();
    order.events.push({
      id: `ev-${Date.now()}`,
      type: nextStatus,
      message: req.body.note || `Marked as ${nextStatus.replace(/_/g, " ")}`,
      actor: "staff",
      actorName: staff.name,
      createdAt: order.updatedAt
    });
    if (nextStatus === "cancelled") {
      for (const item of order.items) {
        const b = db.batches.find((bt) => bt.id === item.batchId);
        if (b) {
          b.qtyAvailable += item.qty;
          b.status = "active";
        }
        syncVariantStockFromBatches(item.variantId);
      }
      emitRealtime("stock.changed", "public", { reason: "admin_cancelled" });
    }
    writeAudit(staff, "ORDER_STATUS", "Order", order.orderNumber, prevStatus, nextStatus, req);
    await persistDbNow();
    emitRealtime("order.status_changed", "admin", order);
    emitRealtime("order.status_changed", `order:${order.orderNumber}`, order);
    res.json({ ok: true, order });
  });
  app2.patch("/api/v1/admin/orders/bulk-status", requireRole("orders"), async (req, res) => {
    res.setHeader("Cache-Control", "no-store");
    await refreshFromSupabaseIfNeeded(true);
    const staff = getStaffFromReq(req);
    const { orderIds = [], status: nextStatus } = req.body;
    if (!Array.isArray(orderIds) || orderIds.length === 0 || !nextStatus) {
      res.status(400).json({ code: "VALIDATION_ERROR", message: "Select orders and target status." });
      return;
    }
    let updatedCount = 0;
    const nowIso = (/* @__PURE__ */ new Date()).toISOString();
    for (const oid of orderIds) {
      const order = db.orders.find((o) => o.id === oid);
      if (!order || !canTransitionOrderStatus(order.status, nextStatus)) continue;
      if (nextStatus === "packed") {
        order.packingChecklist = {
          rightItems: true,
          leakProofSeal: true,
          packingPhotoUrl: order.packingChecklist.packingPhotoUrl || "bulk-verified.jpg",
          invoiceInside: true,
          completedBy: staff.name,
          completedAt: nowIso
        };
      }
      const prevStatus = order.status;
      order.status = nextStatus;
      order.updatedAt = nowIso;
      order.events.push({
        id: `ev-${Date.now()}-${oid}`,
        type: nextStatus,
        message: `Bulk updated to ${nextStatus.replace(/_/g, " ")}`,
        actor: "staff",
        actorName: staff.name,
        createdAt: nowIso
      });
      writeAudit(staff, "BULK_ORDER_STATUS", "Order", order.orderNumber, prevStatus, nextStatus, req);
      updatedCount += 1;
    }
    await persistDbNow();
    emitRealtime("order.status_changed", "admin", { bulk: true, updatedCount });
    res.json({ ok: true, updatedCount });
  });
  app2.post("/api/v1/admin/orders/manual", requireRole("orders"), async (req, res) => {
    res.setHeader("Cache-Control", "no-store");
    await refreshFromSupabaseIfNeeded(true);
    const staff = getStaffFromReq(req);
    const {
      customerName,
      phone,
      city,
      state = "Tamil Nadu",
      pincode,
      addressLine1,
      items,
      paymentMethod,
      source = "whatsapp",
      notes = ""
    } = req.body;
    const normalized = normalizeIndianPhone(String(phone || ""));
    if (!normalized || !customerName || !items?.length) {
      res.status(400).json({ code: "VALIDATION_ERROR", message: "Customer name, valid phone, and at least one oil item are required." });
      return;
    }
    let customer = db.customers.find((c) => c.phone === normalized);
    if (!customer) {
      customer = {
        id: `cust-${Date.now()}`,
        name: String(customerName).trim(),
        phone: normalized,
        email: "",
        language: "en",
        group: "Regular",
        walletPaise: 0,
        auraPoints: 0,
        referralCode: `AURA${Math.floor(1e3 + Math.random() * 9e3)}`,
        totalOrders: 0,
        totalSpentPaise: 0,
        failedCodCount: 0,
        codAllowed: true,
        marketingConsent: true,
        consentAt: (/* @__PURE__ */ new Date()).toISOString(),
        blocked: false,
        notes: "Created from manual admin order",
        city: city || "Madurai",
        pincode: pincode || "625001",
        createdAt: (/* @__PURE__ */ new Date()).toISOString()
      };
      db.customers.unshift(customer);
    }
    const addr = {
      id: `addr-${Date.now()}`,
      customerId: customer.id,
      name: String(customerName).trim(),
      phone: normalized,
      line1: addressLine1 || "Phone order address",
      city: city || "Madurai",
      state: state || "Tamil Nadu",
      pincode: pincode || "625001",
      isDefault: true
    };
    const breakdown = calculatePriceAndDiscounts({
      lines: items,
      products: db.products,
      flashSales: db.siteConfig.flashSales,
      combos: db.siteConfig.combos,
      coupons: db.siteConfig.coupons,
      pointValuePaise: db.settings.pointValuePaise,
      shippingRule: db.shippingRule,
      selectedShippingPaise: 0,
      pincode: addr.pincode,
      city: addr.city,
      isCod: false,
      stateCode: state || "Tamil Nadu",
      roundOffTotal: db.settings.roundOffTotal
    });
    const maxManualOrderSeq = db.orders.reduce((max, o) => {
      const m = String(o.orderNumber || "").match(/(\d+)$/);
      return m ? Math.max(max, Number(m[1])) : max;
    }, 1045);
    const orderSeq = maxManualOrderSeq + 1;
    const orderNumber = `AURA-2026-${orderSeq}`;
    const orderItems = [];
    for (const line of items) {
      const prod = db.products.find((p) => p.id === line.productId);
      const variant = prod?.variants.find((v) => v.id === line.variantId);
      if (!prod || !variant || line.qty <= 0) {
        res.status(400).json({ code: "INVALID_ITEM", message: "Invalid product or quantity selected." });
        return;
      }
      const fefo = allocateBatchesFEFO(db.batches, variant.id, line.qty);
      if (!fefo.ok) {
        res.status(409).json({ code: "OUT_OF_STOCK", message: `Not enough stock for ${prod.nameEn} (${variant.sizeLabel})` });
        return;
      }
      for (const alloc of fefo.allocations) {
        const b = db.batches.find((bt) => bt.id === alloc.batchId);
        b.qtyAvailable -= alloc.qty;
        db.stockMovements.unshift({
          id: `sm-${Date.now()}-${alloc.batchId}`,
          variantId: variant.id,
          sku: variant.sku,
          productName: `${prod.nameEn} (${variant.sizeLabel})`,
          batchNumber: alloc.batchNumber,
          type: "order",
          qty: -alloc.qty,
          reason: `Manual order ${orderNumber}`,
          staffName: staff.name,
          createdAt: (/* @__PURE__ */ new Date()).toISOString()
        });
      }
      syncVariantStockFromBatches(variant.id);
      orderItems.push({
        id: `oi-${Date.now()}-${variant.id}`,
        productId: prod.id,
        variantId: variant.id,
        batchId: fefo.allocations[0].batchId,
        batchNumber: fefo.allocations[0].batchNumber,
        nameEn: prod.nameEn,
        nameTa: prod.nameTa,
        sizeLabel: variant.sizeLabel,
        image: getVariantImage(prod, variant),
        qty: line.qty,
        unitPricePaise: variant.pricePaise,
        costPaise: variant.costPaise,
        hsnCode: prod.hsnCode,
        gstPercent: prod.gstPercent,
        taxPaise: Math.round(variant.pricePaise * line.qty * prod.gstPercent / (100 + prod.gstPercent))
      });
    }
    const nowIso = (/* @__PURE__ */ new Date()).toISOString();
    const order = {
      id: `ord-${Date.now()}`,
      orderNumber,
      invoiceNumber: `${db.settings.invoicePrefix}${String(orderSeq).padStart(5, "0")}`,
      customerId: customer.id,
      uid: customer.uid,
      customerName: String(customerName).trim(),
      customerEmail: customer.email || "",
      customerPhone: normalized,
      address: addr,
      status: "confirmed",
      paymentStatus: "none",
      paymentMethod: "direct",
      subtotalPaise: breakdown.subtotalPaise,
      comboDiscountPaise: breakdown.comboDiscountPaise,
      couponDiscountPaise: 0,
      walletUsedPaise: 0,
      pointsUsed: 0,
      pointsDiscountPaise: 0,
      shippingPaise: 0,
      codFeePaise: 0,
      taxableValuePaise: breakdown.taxableValuePaise,
      taxPaise: breakdown.taxPaise,
      roundOffPaise: breakdown.roundOffPaise,
      totalPaise: breakdown.totalPaise,
      source,
      courierName: "Direct Mill / WhatsApp",
      notes: notes ? String(notes).trim() : `Manual ${source} order created by ${staff.name}`,
      packingChecklist: { rightItems: false, leakProofSeal: false, packingPhotoUrl: "", invoiceInside: false },
      items: orderItems,
      events: [{ id: `ev-${Date.now()}`, type: "placed", message: `Manual ${source} order entered by ${staff.name}`, actor: "staff", actorName: staff.name, createdAt: nowIso }],
      placedAt: nowIso,
      updatedAt: nowIso
    };
    customer.totalOrders += 1;
    customer.totalSpentPaise += order.totalPaise;
    customer.lastOrderDate = nowIso;
    customer.city = addr.city;
    customer.pincode = addr.pincode;
    db.orders.unshift(order);
    writeAudit(staff, "CREATE_MANUAL_ORDER", "Order", orderNumber, "-", formatINR(order.totalPaise), req);
    await persistDbNow();
    emitRealtime("order.created", "admin", order);
    emitRealtime("stock.changed", "public", { reason: "manual_order" });
    res.json({ ok: true, order });
  });
  app2.put("/api/v1/admin/products/:id", requireRole("products"), (req, res) => {
    const staff = getStaffFromReq(req);
    const idx = db.products.findIndex((p) => p.id === req.params.id);
    if (idx < 0) {
      res.status(404).json({ code: "NOT_FOUND", message: "Product not found" });
      return;
    }
    const prev = db.products[idx];
    const updatedProduct = {
      ...prev,
      ...req.body,
      id: prev.id,
      images: req.body.images?.length ? req.body.images : prev.images?.length ? prev.images : [IMAGES.groundnut]
    };
    db.products[idx] = updatedProduct;
    ensureProductVariantBatches(db, updatedProduct);
    for (const v of updatedProduct.variants || []) {
      syncVariantStockFromBatches(v.id);
    }
    writeAudit(staff, "UPDATE_PRODUCT", "Product", prev.id, prev.nameEn, db.products[idx].nameEn, req);
    persistDb();
    emitRealtime("price.changed", "public", { productId: prev.id });
    res.json({ ok: true, product: db.products[idx] });
  });
  app2.post("/api/v1/admin/products", requireRole("products"), (req, res) => {
    const staff = getStaffFromReq(req);
    const rawId = String(req.body.id || `prod-${Date.now()}`).replace(/[^a-zA-Z0-9_-]/g, "-");
    const prodId = db.products.some((existing) => existing.id === rawId) ? `${rawId}-${Date.now().toString().slice(-4)}` : rawId;
    const rawVariants = Array.isArray(req.body.variants) ? req.body.variants : [];
    const normalizedVariants = rawVariants.map((v, i) => ({
      ...v,
      id: v.id || `${prodId}-v${i + 1}`,
      productId: prodId,
      onHand: Math.max(0, Number(v.onHand ?? 48)),
      reserved: Math.max(0, Number(v.reserved ?? 0)),
      minLevel: Math.max(1, Number(v.minLevel ?? 10)),
      isActive: v.isActive !== false
    }));
    const p = {
      ...req.body,
      id: prodId,
      images: req.body.images?.length ? req.body.images : [IMAGES.groundnut],
      variants: normalizedVariants,
      rating: Number(req.body.rating ?? 5),
      reviewCount: Number(req.body.reviewCount ?? 0),
      salesLast30Days: Number(req.body.salesLast30Days ?? 0)
    };
    db.products.unshift(p);
    ensureProductVariantBatches(db, p);
    for (const v of p.variants) {
      syncVariantStockFromBatches(v.id);
    }
    writeAudit(staff, "CREATE_PRODUCT", "Product", p.id, "-", p.nameEn, req);
    persistDb();
    emitRealtime("price.changed", "public", { productId: p.id });
    res.json({ ok: true, product: p });
  });
  app2.delete("/api/v1/admin/products/:id", requireRole("products"), (req, res) => {
    const staff = getStaffFromReq(req);
    const targetId = req.params.id;
    if (BROCHURE_PRODUCT_IDS.has(targetId)) {
      res.status(400).json({ code: "CORE_PRODUCT", message: "Core brochure products cannot be deleted (set status to hidden instead)." });
      return;
    }
    const idx = db.products.findIndex((p) => p.id === targetId);
    if (idx < 0) {
      res.status(404).json({ code: "NOT_FOUND", message: "Product not found" });
      return;
    }
    const [removed] = db.products.splice(idx, 1);
    db.batches = db.batches.filter((b) => b.productId !== targetId);
    writeAudit(staff, "DELETE_PRODUCT", "Product", removed.id, removed.nameEn, "deleted", req);
    persistDb();
    emitRealtime("price.changed", "public", { productId: removed.id });
    res.json({ ok: true, deletedId: removed.id });
  });
  app2.post("/api/v1/admin/stock/adjust", requireRole("stock"), (req, res) => {
    const staff = getStaffFromReq(req);
    const { batchId, deltaQty, reason, type = "adjust" } = req.body;
    if (!reason || !String(reason).trim()) {
      res.status(400).json({ code: "REASON_REQUIRED", message: "A reason is mandatory for stock adjustments." });
      return;
    }
    const batch = db.batches.find((b) => b.id === batchId);
    if (!batch) {
      res.status(404).json({ code: "NOT_FOUND", message: "Batch not found" });
      return;
    }
    const prevQty = batch.qtyAvailable;
    const nextQty = Math.max(0, prevQty + Number(deltaQty));
    batch.qtyAvailable = nextQty;
    batch.status = nextQty === 0 ? "exhausted" : "active";
    syncVariantStockFromBatches(batch.variantId);
    db.stockMovements.unshift({
      id: `sm-${Date.now()}`,
      variantId: batch.variantId,
      sku: batch.variantId,
      productName: `${batch.productNameEn} (${batch.sizeLabel})`,
      batchNumber: batch.batchNumber,
      type,
      qty: nextQty - prevQty,
      reason,
      staffName: staff.name,
      createdAt: (/* @__PURE__ */ new Date()).toISOString()
    });
    writeAudit(staff, "ADJUST_STOCK", "Batch", batch.batchNumber, `${prevQty}`, `${nextQty} (${reason})`, req);
    persistDb();
    emitRealtime("stock.changed", "public", { batchId: batch.id, variantId: batch.variantId });
    res.json({ ok: true, batch, products: db.products, stockMovements: db.stockMovements.slice(0, 60) });
  });
  app2.post("/api/v1/admin/batches", requireRole("stock"), (req, res) => {
    const staff = getStaffFromReq(req);
    const { productId, variantId, batchNumber, pressedOn, bestBefore, seedSource, qtyMade } = req.body;
    const prod = db.products.find((p) => p.id === productId);
    const variant = prod?.variants.find((v) => v.id === variantId);
    if (!prod || !variant) {
      res.status(400).json({ code: "INVALID_VARIANT", message: "Select a valid product and size variant." });
      return;
    }
    const batch = {
      id: `batch-${Date.now()}`,
      batchNumber: String(batchNumber).toUpperCase(),
      productId: prod.id,
      productNameEn: prod.nameEn,
      variantId: variant.id,
      sizeLabel: variant.sizeLabel,
      pressedOn,
      bestBefore,
      seedSource: seedSource || "Pollachi Farms, TN",
      qtyMade: Number(qtyMade),
      qtyAvailable: Number(qtyMade),
      labReportUrl: `/api/v1/batches/${String(batchNumber).toUpperCase()}/report`,
      labSummary: {
        ffaPercent: "0.16%",
        peroxideValue: "0.9 meq/kg",
        moisturePercent: "0.03%",
        adulterationTest: "Passed \u2014 0% Mineral/Argemone Oil",
        testedLab: "Coimbatore NABL Certified Food Lab"
      },
      status: "active"
    };
    db.batches.unshift(batch);
    syncVariantStockFromBatches(variant.id);
    db.stockMovements.unshift({
      id: `sm-${Date.now()}`,
      variantId: variant.id,
      sku: variant.sku,
      productName: `${prod.nameEn} (${variant.sizeLabel})`,
      batchNumber: batch.batchNumber,
      type: "in",
      qty: batch.qtyMade,
      reason: "New mill batch logged",
      staffName: staff.name,
      createdAt: (/* @__PURE__ */ new Date()).toISOString()
    });
    writeAudit(staff, "CREATE_BATCH", "Batch", batch.batchNumber, "-", `${batch.qtyMade} units`, req);
    persistDb();
    emitRealtime("stock.changed", "public", { batchId: batch.id });
    res.json({ ok: true, batch, batches: db.batches, products: db.products });
  });
  app2.put("/api/v1/admin/promotions/config", requireRole("promotions"), (req, res) => {
    const staff = getStaffFromReq(req);
    const { nextConfig, summary = "Updated promotions config", tool = "Ads Studio", checkDiscountPercent } = req.body;
    if (typeof checkDiscountPercent === "number" && checkDiscountPercent > 0) {
      const refVariant = db.products[0]?.variants[0];
      if (refVariant) {
        const check = validatePromotionMargin({
          costPaise: refVariant.costPaise,
          sellPaise: refVariant.pricePaise,
          discountPercent: checkDiscountPercent,
          minMarginPercent: db.settings.minProfitMarginPercent,
          approvalLimitPercent: db.settings.discountApprovalLimitPercent
        });
        if (!check.allowed) {
          res.status(400).json({ code: "MARGIN_BLOCKED", message: check.message });
          return;
        }
        if (check.needsOwnerApproval && staff.role !== "Owner" && staff.role !== "Manager") {
          res.status(403).json({ code: "APPROVAL_REQUIRED", message: check.message });
          return;
        }
      }
    }
    db.promotionVersions.unshift({
      id: `pv-${Date.now()}`,
      tool,
      summary,
      changedBy: `${staff.name} (${staff.role})`,
      createdAt: (/* @__PURE__ */ new Date()).toISOString(),
      snapshot: JSON.parse(JSON.stringify(db.siteConfig))
    });
    if (db.promotionVersions.length > 30) db.promotionVersions.length = 30;
    db.siteConfig = { ...db.siteConfig, ...nextConfig, version: db.siteConfig.version + 1 };
    writeAudit(staff, "UPDATE_PROMOTIONS", tool, `v${db.siteConfig.version}`, "-", summary, req);
    persistDb();
    emitRealtime("promotion.changed", "public", db.siteConfig);
    res.json({ ok: true, siteConfig: db.siteConfig, promotionVersions: db.promotionVersions });
  });
  app2.post("/api/v1/admin/promotions/restore/:versionId", requireRole("promotions"), (req, res) => {
    const staff = getStaffFromReq(req);
    const ver = db.promotionVersions.find((v) => v.id === req.params.versionId);
    if (!ver) {
      res.status(404).json({ code: "NOT_FOUND", message: "Version not found" });
      return;
    }
    db.siteConfig = { ...db.siteConfig, ...ver.snapshot, version: db.siteConfig.version + 1 };
    writeAudit(staff, "RESTORE_PROMOTION_VERSION", "SiteConfig", ver.id, "-", ver.summary, req);
    persistDb();
    emitRealtime("promotion.changed", "public", db.siteConfig);
    res.json({ ok: true, siteConfig: db.siteConfig });
  });
  app2.put("/api/v1/admin/settings", requireRole("settings"), (req, res) => {
    const staff = getStaffFromReq(req);
    db.settings = { ...db.settings, ...req.body };
    writeAudit(staff, "UPDATE_SETTINGS", "Settings", "store", "-", "Settings updated", req);
    persistDb();
    res.json({ ok: true, settings: db.settings });
  });
  app2.post("/api/v1/admin/backups/create", requireRole("settings"), (req, res) => {
    const staff = getStaffFromReq(req);
    const fname = `backup-${Date.now()}.db`;
    if (sqlDb) {
      backupSqlDatabase(sqlDb, path4.join(BACKUP_DIR, fname));
    }
    writeAudit(staff, "CREATE_BACKUP", "Backup", fname, "-", sqlDb ? "SQL snapshot saved" : "Supabase snapshot logged (serverless)", req);
    persistDb();
    res.json({ ok: true, filename: fname });
  });
  app2.post("/api/v1/admin/database/sync-supabase", requireRole("settings"), async (req, res) => {
    const staff = getStaffFromReq(req);
    await ensureSupabaseHydrated();
    const preStatus = supabaseStorage.getStatus();
    writeAudit(staff, "SYNC_SUPABASE", "Database", preStatus.projectRef, "-", `Synced all 22 tables via ${preStatus.mode}`, req);
    const result = await supabaseStorage.saveNow(db);
    const status = supabaseStorage.getStatus();
    if (!result.ok) {
      db.auditLogs.shift();
      res.status(400).json({
        ok: false,
        code: "SUPABASE_SYNC_UNAVAILABLE",
        message: result.error || "Supabase sync failed",
        supabase: status
      });
      return;
    }
    if (sqlDb) {
      try {
        saveAuraDatabaseToSql(sqlDb, db);
      } catch (e) {
        console.error("SQL mirror persist error:", e);
      }
    }
    res.json({
      ok: true,
      supabase: status,
      sqlTables: await supabaseStorage.getTableStats() || (sqlDb ? getSqlTableStats(sqlDb) : {})
    });
  });
  app2.patch("/api/v1/admin/staff/:id", requireRole("staff"), (req, res) => {
    const staff = getStaffFromReq(req);
    if (staff.role !== "Owner") {
      res.status(403).json({ code: "OWNER_ONLY", message: "Only Owner can modify staff roles or access." });
      return;
    }
    const member = db.staff.find((s) => s.id === req.params.id);
    if (!member) {
      res.status(404).json({ code: "NOT_FOUND", message: "Staff member not found" });
      return;
    }
    const { role: nextRole, isActive, twoFactorEnabled } = req.body;
    const activeOwners = db.staff.filter((s) => s.role === "Owner" && s.isActive);
    if (member.role === "Owner" && (nextRole && nextRole !== "Owner" || isActive === false) && activeOwners.length <= 1) {
      res.status(400).json({ code: "LAST_OWNER", message: "Cannot disable or demote the last active Owner." });
      return;
    }
    const prev = `${member.role}|active:${member.isActive}|2fa:${member.twoFactorEnabled}`;
    if (nextRole) member.role = nextRole;
    if (typeof isActive === "boolean") member.isActive = isActive;
    if (typeof twoFactorEnabled === "boolean") member.twoFactorEnabled = twoFactorEnabled;
    const next = `${member.role}|active:${member.isActive}|2fa:${member.twoFactorEnabled}`;
    writeAudit(staff, "UPDATE_STAFF", "StaffUser", member.name, prev, next, req);
    persistDb();
    res.json({ ok: true, member, staff: db.staff });
  });
  app2.get("/api/v1/admin/reports/export", requireRole("reports"), (req, res) => {
    const format = String(req.query.format || "csv");
    if (format === "tally") {
      res.setHeader("Content-Type", "application/xml");
      res.setHeader("Content-Disposition", 'attachment; filename="aura-tally-vouchers.xml"');
      const vouchers = db.orders.map(
        (o) => `<VOUCHER VCHTYPE="Sales" ACTION="Create"><DATE>${o.placedAt.slice(0, 10).replace(/-/g, "")}</DATE><VOUCHERNUMBER>${o.invoiceNumber}</VOUCHERNUMBER><PARTYLEDGERNAME>${o.customerName}</PARTYLEDGERNAME><AMOUNT>${(o.totalPaise / 100).toFixed(2)}</AMOUNT></VOUCHER>`
      ).join("\n");
      res.send(`<?xml version="1.0"?><ENVELOPE><BODY><IMPORTDATA><REQUESTDATA>${vouchers}</REQUESTDATA></IMPORTDATA></BODY></ENVELOPE>`);
      return;
    }
    res.setHeader("Content-Type", "text/csv");
    res.setHeader("Content-Disposition", 'attachment; filename="aura-sales-gst-report.csv"');
    const lines = [
      "OrderNumber,InvoiceNumber,Date,Customer,Phone,Status,Source,TaxableINR,GST_INR,ShippingINR,TotalINR",
      ...db.orders.map(
        (o) => `${o.orderNumber},${o.invoiceNumber},${o.placedAt.slice(0, 10)},"${o.customerName}",${o.customerPhone},${o.status},${o.source},${(o.taxableValuePaise / 100).toFixed(2)},${(o.taxPaise / 100).toFixed(2)},${(o.shippingPaise / 100).toFixed(2)},${(o.totalPaise / 100).toFixed(2)}`
      )
    ];
    res.send(lines.join("\n"));
  });
  const resolvePublicOrigin = (req) => {
    const configured = (process.env.APP_URL || "").trim();
    if (configured && /^https?:\/\//i.test(configured)) {
      return normalizeOrigin(configured);
    }
    const rawProto = String(req.headers["x-forwarded-proto"] || req.protocol || "https").split(",")[0].trim();
    const proto = rawProto === "http" || rawProto === "https" ? rawProto : "https";
    const rawHost = String(req.headers["x-forwarded-host"] || req.headers.host || `localhost:${PORT}`).split(",")[0].trim().replace(/[^a-zA-Z0-9.:-]/g, "");
    return normalizeOrigin(`${proto}://${rawHost || `localhost:${PORT}`}`);
  };
  app2.get("/robots.txt", (req, res) => {
    res.setHeader("Content-Type", "text/plain; charset=utf-8");
    res.setHeader("Cache-Control", "public, max-age=3600");
    res.send(buildRobotsTxt(resolvePublicOrigin(req)));
  });
  app2.get("/sitemap.xml", (req, res) => {
    res.setHeader("Content-Type", "application/xml; charset=utf-8");
    res.setHeader("Cache-Control", "public, max-age=1800");
    res.send(buildSitemapXml(resolvePublicOrigin(req), db.products));
  });
  app2.get("/llms.txt", (req, res) => {
    res.setHeader("Content-Type", "text/plain; charset=utf-8");
    res.setHeader("Cache-Control", "public, max-age=1800");
    res.send(buildLlmsTxt(resolvePublicOrigin(req), db.products, db.settings, false));
  });
  app2.get("/llms-full.txt", (req, res) => {
    res.setHeader("Content-Type", "text/plain; charset=utf-8");
    res.setHeader("Cache-Control", "public, max-age=1800");
    res.send(buildLlmsTxt(resolvePublicOrigin(req), db.products, db.settings, true));
  });
  app2.all("/api/*", (_req, res) => {
    res.setHeader("Cache-Control", "no-store");
    res.status(404).json({ code: "API_ROUTE_NOT_FOUND", message: "API route not found." });
  });
  return app2;
}
async function startServer() {
  const clients = /* @__PURE__ */ new Set();
  const broadcastRealtime = (evt) => {
    const raw = JSON.stringify(evt);
    for (const c of clients) {
      if (c.ws.readyState === WebSocket.OPEN && (c.rooms.has(evt.room) || c.rooms.has("all") || evt.room === "public")) {
        c.ws.send(raw);
      }
    }
  };
  const app2 = createApiApp(broadcastRealtime);
  void ensureSupabaseHydrated();
  const server = http.createServer(app2);
  const wss = new WebSocketServer({ noServer: true });
  server.on("upgrade", (req, socket, head) => {
    try {
      const url = new URL(req.url || "/", `http://localhost:${PORT}`);
      if (url.pathname === "/ws") {
        wss.handleUpgrade(req, socket, head, (ws) => {
          wss.emit("connection", ws, req);
        });
      } else {
        socket.destroy();
      }
    } catch {
      socket.destroy();
    }
  });
  wss.on("connection", async (ws, req) => {
    const url = new URL(req.url || "/", `http://localhost:${PORT}`);
    const lastEventId = Number(url.searchParams.get("lastEventId") || 0);
    const roomParam = url.searchParams.get("rooms") || "public";
    const requestedRooms = roomParam.split(",").map((r) => r.trim()).filter(Boolean);
    let isVerifiedAdminWs = false;
    let verifiedCustomerId = null;
    const cookies = parseCookieHeader(req.headers.cookie);
    if (requestedRooms.includes("admin") || requestedRooms.includes("all")) {
      try {
        const cookieTok = String(cookies[ADMIN_SESSION_COOKIE_NAME] || "").trim();
        if (cookieTok.length >= 16) {
          const rec = await supabaseStorage.getAdminAuthRecord();
          if (rec && rec.activeSessionTokenHash && !isAdminSessionExpired(rec.activeSessionExpiresAt) && rec.activeSessionTokenHash === hashSessionToken(cookieTok)) {
            isVerifiedAdminWs = true;
          }
        }
      } catch {
        isVerifiedAdminWs = false;
      }
    }
    try {
      const custToken = String(cookies[SESSION_COOKIE_NAME] || url.searchParams.get("sessionToken") || "").trim();
      if (custToken.length >= 16) {
        const sessionRec = await supabaseStorage.getCustomerSessionByTokenHash(hashSessionToken(custToken));
        if (sessionRec && sessionRec.customerId && new Date(sessionRec.expiresAt).getTime() > Date.now()) {
          verifiedCustomerId = sessionRec.customerId;
        }
      }
    } catch {
      verifiedCustomerId = null;
    }
    const grantedRooms = requestedRooms.filter((r) => {
      if (r === "admin" || r === "all") return isVerifiedAdminWs;
      if (r.startsWith("customer:")) {
        return isVerifiedAdminWs || verifiedCustomerId !== null && r === `customer:${verifiedCustomerId}`;
      }
      return r === "public";
    });
    if (grantedRooms.length === 0) grantedRooms.push("public");
    const meta = {
      ws,
      rooms: new Set(grantedRooms)
    };
    clients.add(meta);
    if (lastEventId > 0) {
      for (const evt of eventBuffer) {
        if (evt.eventId > lastEventId && (meta.rooms.has(evt.room) || evt.room === "public")) {
          ws.send(JSON.stringify(evt));
        }
      }
    }
    ws.on("message", (msg) => {
      try {
        const parsed = JSON.parse(msg.toString());
        if (parsed.type === "subscribe" && Array.isArray(parsed.rooms)) {
          parsed.rooms.forEach((r) => {
            if ((r === "admin" || r === "all") && !isVerifiedAdminWs) return;
            if (r.startsWith("customer:") && !isVerifiedAdminWs && r !== `customer:${verifiedCustomerId || ""}`) return;
            meta.rooms.add(r);
          });
        } else if (parsed.type === "ping") {
          if (ws.readyState === WebSocket.OPEN) {
            ws.send(JSON.stringify({ type: "pong", ts: Date.now() }));
          }
        }
      } catch {
      }
    });
    ws.on("close", () => clients.delete(meta));
    ws.on("error", () => clients.delete(meta));
  });
  setInterval(() => {
    for (const c of clients) {
      if (c.ws.readyState === WebSocket.OPEN) {
        try {
          c.ws.ping();
        } catch {
          clients.delete(c);
        }
      } else if (c.ws.readyState === WebSocket.CLOSED || c.ws.readyState === WebSocket.CLOSING) {
        clients.delete(c);
      }
    }
  }, 25e3);
  setInterval(() => {
    const now = Date.now();
    let changed = false;
    for (const resv of db.stockReservations) {
      if (resv.status === "active" && new Date(resv.expiresAt).getTime() <= now) {
        resv.status = "released";
        for (const item of resv.items) {
          const prod = db.products.find((p) => p.variants.some((v) => v.id === item.variantId));
          const variant = prod?.variants.find((v) => v.id === item.variantId);
          if (variant) {
            variant.reserved = Math.max(0, variant.reserved - item.qty);
            changed = true;
          }
        }
      }
    }
    if (changed) {
      persistDb();
      db.eventSeq += 1;
      const evt = {
        eventId: db.eventSeq,
        type: "stock.changed",
        room: "public",
        payload: { reason: "reservation_expired" },
        createdAt: (/* @__PURE__ */ new Date()).toISOString()
      };
      eventBuffer.push(evt);
      if (eventBuffer.length > 200) eventBuffer.shift();
      broadcastRealtime(evt);
    }
  }, 3e4);
  const resolvePublicOrigin = (req) => {
    const configured = (process.env.APP_URL || "").trim();
    if (configured && /^https?:\/\//i.test(configured)) {
      return normalizeOrigin(configured);
    }
    const rawProto = String(req.headers["x-forwarded-proto"] || req.protocol || "https").split(",")[0].trim();
    const proto = rawProto === "http" || rawProto === "https" ? rawProto : "https";
    const rawHost = String(req.headers["x-forwarded-host"] || req.headers.host || `localhost:${PORT}`).split(",")[0].trim().replace(/[^a-zA-Z0-9.:-]/g, "");
    return normalizeOrigin(`${proto}://${rawHost || `localhost:${PORT}`}`);
  };
  if (process.env.NODE_ENV === "production") {
    const distDir = path4.resolve(process.cwd(), "dist");
    const distIndexPath = path4.join(distDir, "index.html");
    const cachedDistIndexHtml = fs4.existsSync(distIndexPath) ? fs4.readFileSync(distIndexPath, "utf-8") : null;
    app2.use(
      express.static(distDir, {
        index: false,
        setHeaders: (res, filePath) => {
          if (filePath.endsWith("index.html") || filePath.endsWith("sw.js") || filePath.endsWith("registerSW.js") || filePath.endsWith("manifest.webmanifest")) {
            res.setHeader("Cache-Control", "no-store, no-cache, must-revalidate");
          }
        }
      })
    );
    app2.get("*", (req, res) => {
      res.setHeader("Cache-Control", "no-store, no-cache, must-revalidate");
      if (cachedDistIndexHtml) {
        const canonical = resolveCanonicalUrl(resolvePublicOrigin(req), req.path || "/");
        const safeCanonical = canonical.replace(/"/g, "&quot;");
        const hydratedHtml = cachedDistIndexHtml.replace(
          /<link rel="canonical" href="[^"]*"\s*\/?>/i,
          `<link rel="canonical" href="${safeCanonical}" />`
        ).replace(
          /<meta property="og:url" content="[^"]*"\s*\/?>/i,
          `<meta property="og:url" content="${safeCanonical}" />`
        );
        res.setHeader("Content-Type", "text/html; charset=utf-8");
        res.send(hydratedHtml);
        return;
      }
      res.sendFile(distIndexPath);
    });
    server.listen(PORT, "0.0.0.0", () => {
      console.log(`Aura Chekku Oil Mill server running at http://localhost:${PORT}`);
    });
  } else {
    server.on("error", (err) => {
      console.error("[Server] Listen error:", err);
    });
    server.listen(PORT, "0.0.0.0", () => {
      console.log(`Aura Chekku Oil Mill server running at http://localhost:${PORT}`);
    });
    let activeViteServer = null;
    const vitePromise = import("vite").then(
      ({ createServer: createViteServer }) => createViteServer({
        server: {
          middlewareMode: true,
          allowedHosts: true,
          hmr: false,
          ws: false,
          watch: null
        },
        appType: "spa"
      })
    );
    vitePromise.then((vite) => {
      activeViteServer = vite;
    }).catch((err) => {
      console.error("[Vite] Failed to initialize dev middleware:", err);
    });
    app2.use(async (req, res, next) => {
      try {
        const vite = await vitePromise;
        vite.middlewares(req, res, next);
      } catch (err) {
        next(err);
      }
    });
    const closeVite = () => {
      try {
        void activeViteServer?.close();
      } catch {
      }
    };
    process.once("SIGTERM", closeVite);
    process.once("SIGINT", closeVite);
  }
  const gracefulShutdown = () => {
    try {
      server.close();
    } catch {
    }
    try {
      sqlDb?.pragma("wal_checkpoint(TRUNCATE)");
      sqlDb?.close();
    } catch {
    }
    process.exit(0);
  };
  process.once("SIGTERM", gracefulShutdown);
  process.once("SIGINT", gracefulShutdown);
}
if (!IS_VERCEL && process.env.DISABLE_SERVER_AUTOSTART !== "true") {
  startServer();
}

// src/server/vercelUrl.ts
var ROOT_SEO_PATHS = /* @__PURE__ */ new Set(["/robots.txt", "/sitemap.xml", "/llms.txt", "/llms-full.txt"]);
function normalizeVercelRequestUrl(rawUrl) {
  const url = String(rawUrl || "/");
  const qIdx = url.indexOf("?");
  const pathname = qIdx >= 0 ? url.slice(0, qIdx) : url;
  const query = qIdx >= 0 ? url.slice(qIdx) : "";
  if (ROOT_SEO_PATHS.has(pathname)) {
    return `${pathname}${query}`;
  }
  if (pathname === "/api" || pathname.startsWith("/api/")) {
    return `${pathname}${query}`;
  }
  const normalizedPath = pathname.startsWith("/") ? pathname : `/${pathname}`;
  return `/api${normalizedPath}${query}`;
}

// src/server/vercelEntry.ts
var app = createApiApp();
function handler(req, res) {
  try {
    req.url = normalizeVercelRequestUrl(req.url);
    return app(req, res);
  } catch (err) {
    console.error("[Vercel API Handler] Uncaught error:", err);
    if (!res.headersSent) {
      res.statusCode = 500;
      res.setHeader("Content-Type", "application/json");
      res.setHeader("Cache-Control", "no-store");
      res.end(
        JSON.stringify({
          code: "SERVERLESS_HANDLER_ERROR",
          message: err instanceof Error ? err.message : "Unexpected server error."
        })
      );
    }
  }
}
export {
  handler as default,
  normalizeVercelRequestUrl
};
