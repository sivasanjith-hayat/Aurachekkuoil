// server.ts
import "dotenv/config";
import express from "express";
import http from "http";
import fs3 from "fs";
import path3 from "path";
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
function calculateCourierRates(params) {
  const { partners, rule, pincode, city, weightGrams, subtotalAfterDiscountsPaise, isCod, now = /* @__PURE__ */ new Date() } = params;
  if (!isValidPincode(pincode)) {
    return {
      serviceable: false,
      codAvailable: false,
      isInsideMadurai: false,
      reason: "Please enter a valid 6-digit Indian pincode.",
      options: []
    };
  }
  if (rule.blockedPincodes.includes(pincode)) {
    return {
      serviceable: false,
      codAvailable: false,
      isInsideMadurai: false,
      reason: "Sorry, delivery is currently unavailable to this pincode.",
      options: []
    };
  }
  const delhiveryQuote = calculateDelhiveryQuote({
    pincode,
    city,
    weightGrams,
    subtotalPaise: subtotalAfterDiscountsPaise,
    isCod
  });
  const codPrefixMatch = rule.codAllowedPincodePrefixes.length === 0 || delhiveryQuote.isInsideMadurai || rule.codAllowedPincodePrefixes.some((p) => pincode.startsWith(p));
  const codAvailable = rule.codEnabled && codPrefixMatch && subtotalAfterDiscountsPaise <= rule.codMaxOrderPaise;
  if (delhiveryQuote.isInsideMadurai) {
    const est = new Date(now.getTime() + 1 * 24 * 60 * 60 * 1e3);
    const estStr = est.toLocaleDateString("en-IN", { day: "numeric", month: "short" });
    const maduraiOption = {
      partnerId: "cour-local-madurai",
      code: "local",
      name: "Madurai Local Mill Delivery (FREE)",
      ratePaise: 0,
      baseFreightPaise: 0,
      gstPaise: 0,
      estimatedDays: 1,
      estimatedDate: estStr,
      zoneLabel: delhiveryQuote.zoneLabel,
      slabLabel: delhiveryQuote.slabLabel,
      isCheapest: true,
      isFastest: true
    };
    return {
      serviceable: true,
      codAvailable,
      isInsideMadurai: true,
      delhiveryQuote,
      options: [maduraiOption]
    };
  }
  const isTamilNadu = pincode.startsWith("6");
  const activePartners = partners.filter((p) => p.isActive && p.code !== "local").sort((a, b) => a.priority - b.priority);
  const weightUnits = Math.max(1, Math.ceil(weightGrams / 500));
  const options = activePartners.map((p) => {
    if (p.code === "delhivery") {
      const days2 = delhiveryQuote.surfaceTatDays;
      const est2 = new Date(now.getTime() + days2 * 24 * 60 * 60 * 1e3);
      return {
        partnerId: p.id,
        code: p.code,
        name: "Delhivery Surface (Business Rate)",
        ratePaise: delhiveryQuote.surfaceTotalPaise,
        baseFreightPaise: delhiveryQuote.surfaceBasePaise,
        gstPaise: delhiveryQuote.surfaceGstPaise,
        estimatedDays: days2,
        estimatedDate: est2.toLocaleDateString("en-IN", { day: "numeric", month: "short" }),
        zoneLabel: delhiveryQuote.zoneLabel,
        slabLabel: delhiveryQuote.slabLabel
      };
    }
    const zoneExtra = isTamilNadu ? 0 : 3500;
    const rawRate = p.baseRatePaise + (weightUnits - 1) * p.per500gPaise + zoneExtra;
    const ratePaise = p.code === "dtdc" ? delhiveryQuote.expressTotalPaise : rawRate;
    const days = p.code === "dtdc" ? delhiveryQuote.expressTatDays : isTamilNadu ? Math.max(1, p.avgDeliveryDays - 1) : p.avgDeliveryDays + 1;
    const est = new Date(now.getTime() + days * 24 * 60 * 60 * 1e3);
    return {
      partnerId: p.id,
      code: p.code,
      name: p.code === "dtdc" ? "Delhivery Express Air" : p.name,
      ratePaise,
      estimatedDays: days,
      estimatedDate: est.toLocaleDateString("en-IN", { day: "numeric", month: "short" }),
      zoneLabel: delhiveryQuote.zoneLabel,
      slabLabel: delhiveryQuote.slabLabel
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
      options
    };
  }
  return {
    serviceable: true,
    codAvailable,
    isInsideMadurai: false,
    delhiveryQuote,
    options
  };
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
        textEn: "FREE Delivery Inside Madurai (625xxx) \xB7 Pan-India Delhivery Business Shipping Outside Madurai!",
        textTa: "\u0BAE\u0BA4\u0BC1\u0BB0\u0BC8\u0B95\u0BCD\u0B95\u0BC1\u0BB3\u0BCD (625xxx) \u0B87\u0BB2\u0BB5\u0B9A \u0B9F\u0BC6\u0BB2\u0BBF\u0BB5\u0BB0\u0BBF! \u0BB5\u0BC6\u0BB3\u0BBF\u0BAF\u0BBF\u0B9F\u0B99\u0BCD\u0B95\u0BB3\u0BC1\u0B95\u0BCD\u0B95\u0BC1 Delhivery \u0B95\u0BC2\u0BB0\u0BBF\u0BAF\u0BB0\u0BCD \u0B9A\u0BC7\u0BB5\u0BC8.",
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
    { id: "st-owner", name: "Sivasanjith R.", email: "owner@aurachekku.in", phone: "+919944163620", role: "Owner", isActive: true, twoFactorEnabled: true, lastLoginAt: staffTimestamp },
    { id: "st-manager", name: "Kaviyarasan M.", email: "manager@aurachekku.in", phone: "+919943517648", role: "Manager", isActive: true, twoFactorEnabled: true, lastLoginAt: staffTimestamp },
    { id: "st-packing", name: "Selvam K.", email: "packing@aurachekku.in", phone: "+919944163621", role: "Packing", isActive: true, twoFactorEnabled: false, lastLoginAt: staffTimestamp },
    { id: "st-marketing", name: "Divya Bharathi", email: "marketing@aurachekku.in", phone: "+919944163622", role: "Marketing", isActive: true, twoFactorEnabled: false, lastLoginAt: staffTimestamp },
    { id: "st-support", name: "Arun Kumar", email: "support@aurachekku.in", phone: "+919943517649", role: "Support", isActive: true, twoFactorEnabled: false, lastLoginAt: staffTimestamp },
    { id: "st-accountant", name: "Natarajan S.", email: "accounts@aurachekku.in", phone: "+919944163623", role: "Accountant", isActive: true, twoFactorEnabled: false, lastLoginAt: staffTimestamp },
    { id: "st-editor", name: "Tamilselvi P.", email: "content@aurachekku.in", phone: "+919944163624", role: "Content editor", isActive: true, twoFactorEnabled: false, lastLoginAt: staffTimestamp }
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
      timeout: 2e4,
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
function mapGeminiError(err) {
  const rawMsg = err instanceof Error ? err.message : String(err || "Unknown Gemini API error");
  const statusFromErr = err?.status;
  if (rawMsg.includes("API_KEY_INVALID") || rawMsg.includes("PERMISSION_DENIED") || statusFromErr === 403 || statusFromErr === 401) {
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
  if (rawMsg.includes("UNAVAILABLE") || rawMsg.includes("high demand") || rawMsg.includes("timed out") || statusFromErr === 503) {
    return {
      status: 503,
      code: "GEMINI_HIGH_DEMAND",
      message: "This Gemini model is experiencing temporary high demand. Tap Retry or switch to Quick Mill Support (gemini-3.1-flash-lite)."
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
async function withRetry(fn, maxAttempts = 2) {
  let lastErr;
  for (let attempt = 1; attempt <= maxAttempts; attempt++) {
    try {
      return await fn();
    } catch (err) {
      lastErr = err;
      const mapped = mapGeminiError(err);
      if (mapped.status === 403 || mapped.status === 404 || attempt === maxAttempts) {
        throw err;
      }
      await new Promise((r) => setTimeout(r, 350 * attempt));
    }
  }
  throw lastErr;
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
  const cleanHistory = sanitizeChatHistory(input.history);
  const systemInstruction = buildSystemInstruction(roleCfg.id, lang, buildGroundingFromDb(input.db));
  const chat = ai.chats.create({
    model: roleCfg.model,
    history: cleanHistory.map((h) => ({
      role: h.role,
      parts: [{ text: h.text }]
    })),
    config: {
      systemInstruction,
      ...roleCfg.model === "gemini-4-hydrogen" ? { thinkingConfig: { thinkingLevel: ThinkingLevel.LOW } } : {}
    }
  });
  const response = await withRetry(
    () => chat.sendMessage({ message: input.message.trim() })
  );
  return {
    reply: (response.text || "").trim(),
    model: roleCfg.model,
    roleId: roleCfg.id
  };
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
  const cleanHistory = sanitizeChatHistory(input.history);
  const systemInstruction = buildSystemInstruction(roleCfg.id, lang, buildGroundingFromDb(input.db));
  const chat = ai.chats.create({
    model: roleCfg.model,
    history: cleanHistory.map((h) => ({
      role: h.role,
      parts: [{ text: h.text }]
    })),
    config: {
      systemInstruction,
      ...roleCfg.model === "gemini-4-hydrogen" ? { thinkingConfig: { thinkingLevel: ThinkingLevel.LOW } } : {}
    }
  });
  const stream = await withRetry(
    () => chat.sendMessageStream({ message: input.message.trim() })
  );
  let fullText = "";
  for await (const chunk of stream) {
    const c = chunk;
    const textPart = c.text || "";
    if (textPart) {
      fullText += textPart;
      onChunk(textPart);
    }
  }
  return {
    model: roleCfg.model,
    roleId: roleCfg.id,
    fullText
  };
}

// src/server/sqlDb.ts
import Database from "better-sqlite3";
import fs from "fs";
import path from "path";
function openSqlDatabase(dbPath) {
  if (dbPath !== ":memory:") {
    fs.mkdirSync(path.dirname(dbPath), { recursive: true });
  }
  const sqlite = new Database(dbPath);
  sqlite.pragma("journal_mode = WAL");
  sqlite.pragma("foreign_keys = ON");
  sqlite.pragma("synchronous = NORMAL");
  return sqlite;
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

    CREATE TABLE IF NOT EXISTS shipments (
      id TEXT PRIMARY KEY,
      order_id TEXT NOT NULL,
      order_number TEXT NOT NULL,
      courier_code TEXT NOT NULL,
      courier_name TEXT NOT NULL,
      awb TEXT NOT NULL,
      status TEXT NOT NULL,
      created_at TEXT NOT NULL,
      sort_order INTEGER NOT NULL DEFAULT 0,
      payload_json TEXT NOT NULL
    );
    CREATE INDEX IF NOT EXISTS idx_shipments_order ON shipments(order_id);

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

    CREATE TABLE IF NOT EXISTS claims (
      id TEXT PRIMARY KEY,
      order_id TEXT NOT NULL,
      status TEXT NOT NULL,
      created_at TEXT NOT NULL,
      sort_order INTEGER NOT NULL DEFAULT 0,
      payload_json TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS tickets (
      id TEXT PRIMARY KEY,
      status TEXT NOT NULL,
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
      DELETE FROM addresses;
      DELETE FROM shipments;
      DELETE FROM stock_movements;
      DELETE FROM stock_reservations;
      DELETE FROM reviews;
      DELETE FROM claims;
      DELETE FROM tickets;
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
    const insShipment = sqlite.prepare(
      `INSERT INTO shipments (id, order_id, order_number, courier_code, courier_name, awb, status, created_at, sort_order, payload_json)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
    );
    (data.shipments || []).forEach((s, idx) => {
      insShipment.run(
        s.id,
        s.orderId || "",
        s.orderNumber || "",
        s.courierCode || "",
        s.courierName || "",
        s.awb || "",
        s.status || "label_created",
        s.pickupDate || s.lastUpdateAt || nowIso,
        idx,
        JSON.stringify(s)
      );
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
    const insClaim = sqlite.prepare(
      `INSERT INTO claims (id, order_id, status, created_at, sort_order, payload_json) VALUES (?, ?, ?, ?, ?, ?)`
    );
    (data.claims || []).forEach((c, idx) => {
      insClaim.run(c.id, c.orderId || "", c.status || "open", c.createdAt || nowIso, idx, JSON.stringify(c));
    });
    const insTicket = sqlite.prepare(
      `INSERT INTO tickets (id, status, created_at, sort_order, payload_json) VALUES (?, ?, ?, ?, ?)`
    );
    (data.tickets || []).forEach((t, idx) => {
      insTicket.run(t.id, t.status || "open", t.createdAt || nowIso, idx, JSON.stringify(t));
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
      ["courierPartners", data.courierPartners || []],
      ["shippingRule", data.shippingRule],
      ["codRemittances", data.codRemittances || []],
      ["poll", data.poll],
      ["blogPosts", data.blogPosts || []],
      ["siteConfig", data.siteConfig],
      ["promotionVersions", data.promotionVersions || []],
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
    addresses: parseRows("SELECT payload_json FROM addresses ORDER BY sort_order ASC"),
    orders,
    courierPartners: kv.get("courierPartners") || [],
    shippingRule: kv.get("shippingRule"),
    shipments: parseRows("SELECT payload_json FROM shipments ORDER BY sort_order ASC"),
    codRemittances: kv.get("codRemittances") || [],
    claims: parseRows("SELECT payload_json FROM claims ORDER BY sort_order ASC"),
    tickets: parseRows("SELECT payload_json FROM tickets ORDER BY sort_order ASC"),
    subscriptions: parseRows("SELECT payload_json FROM subscriptions ORDER BY sort_order ASC"),
    reviews: parseRows("SELECT payload_json FROM reviews ORDER BY sort_order ASC"),
    poll: kv.get("poll"),
    blogPosts: kv.get("blogPosts") || [],
    siteConfig: kv.get("siteConfig"),
    promotionVersions: kv.get("promotionVersions") || [],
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
    "shipments",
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
import fs2 from "fs";
import path2 from "path";
import { Pool } from "pg";
import { createClient } from "@supabase/supabase-js";
function isPlaceholderSecret(val) {
  return !val || /^(MY_|YOUR_|REPLACE_|<)/i.test(val.trim());
}
function getSupabaseConfig(envSource = process.env) {
  const projectRef = String(envSource.SUPABASE_PROJECT_REF || "tephtuujjqezokvvxjlu").trim();
  const url = String(envSource.SUPABASE_URL || `https://${projectRef}.supabase.co`).trim();
  const rawDbUrl = String(envSource.SUPABASE_DB_URL || envSource.DATABASE_URL || "").trim();
  const rawServiceKey = String(envSource.SUPABASE_SERVICE_ROLE_KEY || "").trim();
  const dbUrl = isPlaceholderSecret(rawDbUrl) ? "" : rawDbUrl;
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
  const shipments = (data.shipments || []).map((s, idx) => ({
    id: s.id,
    order_id: s.orderId || "",
    order_number: s.orderNumber || "",
    courier_code: s.courierCode || "",
    courier_name: s.courierName || "",
    awb: s.awb || "",
    status: s.status || "pickup_scheduled",
    created_at: s.pickupDate || s.lastUpdateAt || nowIso,
    sort_order: idx,
    payload_json: s
  }));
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
  const claims = (data.claims || []).map((c, idx) => ({
    id: c.id,
    order_id: c.orderId || "",
    status: c.status || "open",
    created_at: c.createdAt || nowIso,
    sort_order: idx,
    payload_json: c
  }));
  const tickets = (data.tickets || []).map((t, idx) => ({
    id: t.id,
    status: t.status || "open",
    created_at: t.createdAt || nowIso,
    sort_order: idx,
    payload_json: t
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
    ["courierPartners", data.courierPartners || []],
    ["shippingRule", data.shippingRule],
    ["codRemittances", data.codRemittances || []],
    ["poll", data.poll],
    ["blogPosts", data.blogPosts || []],
    ["siteConfig", data.siteConfig],
    ["promotionVersions", data.promotionVersions || []],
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
    addresses,
    orders,
    order_items,
    shipments,
    stock_movements,
    stock_reservations,
    reviews,
    claims,
    tickets,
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
  if (!rows.products || rows.products.length === 0) return null;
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
      invoiceNumber: String(raw.invoiceNumber || orderNumber),
      customerId: String(raw.customerId || or.customer_id || ""),
      uid: raw.uid,
      customerName: String(raw.customerName || or.customer_name || "Customer"),
      customerEmail: raw.customerEmail || "",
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
      paymentStatus: raw.paymentStatus || "none",
      paymentMethod: raw.paymentMethod || "direct",
      subtotalPaise: Number(raw.subtotalPaise ?? or.total_paise ?? 0),
      comboDiscountPaise: Number(raw.comboDiscountPaise ?? 0),
      couponDiscountPaise: Number(raw.couponDiscountPaise ?? 0),
      walletUsedPaise: Number(raw.walletUsedPaise ?? 0),
      pointsUsed: Number(raw.pointsUsed ?? 0),
      pointsDiscountPaise: Number(raw.pointsDiscountPaise ?? 0),
      shippingPaise: Number(raw.shippingPaise ?? 0),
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
      awbNumber: raw.awbNumber || (or.awb_number ? String(or.awb_number) : void 0),
      courierName: raw.courierName,
      packingChecklist: raw.packingChecklist || {
        rightItems: false,
        leakProofSeal: false,
        packingPhotoUrl: "",
        invoiceInside: false
      },
      items: itemsByOrder.get(id) || [],
      events: Array.isArray(raw.events) ? raw.events : [],
      placedAt: String(raw.placedAt || fallbackNow),
      updatedAt: String(raw.updatedAt || fallbackNow)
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
    addresses: (rows.addresses || []).map((r) => unwrapJson(r.payload_json)),
    orders,
    courierPartners: kv.get("courierPartners") || [],
    shippingRule: kv.get("shippingRule"),
    shipments: (rows.shipments || []).map((r) => unwrapJson(r.payload_json)),
    codRemittances: kv.get("codRemittances") || [],
    claims: (rows.claims || []).map((r) => unwrapJson(r.payload_json)),
    tickets: (rows.tickets || []).map((r) => unwrapJson(r.payload_json)),
    subscriptions: (rows.subscriptions || []).map((r) => unwrapJson(r.payload_json)),
    reviews: (rows.reviews || []).map((r) => unwrapJson(r.payload_json)),
    poll: kv.get("poll"),
    blogPosts: kv.get("blogPosts") || [],
    siteConfig: kv.get("siteConfig"),
    promotionVersions: kv.get("promotionVersions") || [],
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
var PG_TABLES_CLEAR_ORDER = [
  "order_items",
  "orders",
  "product_variants",
  "products",
  "batches",
  "customers",
  "addresses",
  "shipments",
  "stock_movements",
  "stock_reservations",
  "reviews",
  "claims",
  "tickets",
  "subscriptions",
  "wholesale_enquiries",
  "contact_enquiries",
  "newsletter_subscribers",
  "stock_alerts",
  "staff_users",
  "audit_logs",
  "notifications"
];
var STAT_TABLES = [
  "products",
  "product_variants",
  "batches",
  "customers",
  "addresses",
  "orders",
  "order_items",
  "shipments",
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
    this.pendingState = null;
    this.config = getSupabaseConfig(envSource);
    if (this.config.mode === "supabase_postgres") {
      this.pgPool = new Pool({
        connectionString: this.config.dbUrl,
        ssl: { rejectUnauthorized: false },
        max: 5,
        connectionTimeoutMillis: 8e3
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
  async hydrate(fallbackState) {
    if (this.config.mode === "sqlite_fallback") return null;
    try {
      if (this.pgPool) {
        const schemaPath = path2.resolve(process.cwd(), "supabase", "schema.sql");
        if (fs2.existsSync(schemaPath)) {
          const schemaSql = fs2.readFileSync(schemaPath, "utf-8");
          await this.pgPool.query(schemaSql);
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
    return this.pendingState !== null;
  }
  async reloadFromSupabase() {
    if (this.config.mode === "sqlite_fallback" || this.pendingState !== null) return null;
    try {
      await this.writeChain;
      if (this.pendingState !== null) return null;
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
  queueSave(state) {
    if (!this.connected || this.config.mode === "sqlite_fallback") return;
    this.pendingState = JSON.parse(JSON.stringify(state));
    this.writeChain = this.writeChain.then(async () => {
      const snapshot = this.pendingState;
      this.pendingState = null;
      if (!snapshot) return;
      await this.saveNow(snapshot);
    }).catch((err) => {
      this.lastError = err instanceof Error ? err.message : String(err);
      console.error("[Supabase] Background persist error:", this.lastError);
    });
  }
  async saveNow(state) {
    if (this.config.mode === "sqlite_fallback") {
      return { ok: false, error: "Set SUPABASE_DB_URL or SUPABASE_SERVICE_ROLE_KEY in .env to enable Supabase sync." };
    }
    try {
      if (this.pgPool) {
        await this.saveToPostgres(state);
      } else if (this.sbClient) {
        await this.saveToSupabaseApi(state);
      }
      this.connected = true;
      this.lastSyncedAt = (/* @__PURE__ */ new Date()).toISOString();
      this.lastError = null;
      return { ok: true };
    } catch (err) {
      this.lastError = err instanceof Error ? err.message : String(err);
      return { ok: false, error: this.lastError };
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
  async loadFromPostgres() {
    if (!this.pgPool) return null;
    const countRes = await this.pgPool.query("SELECT COUNT(*)::text AS cnt FROM products");
    if (Number(countRes.rows[0]?.cnt || 0) === 0) return null;
    const q = async (sql) => (await this.pgPool.query(sql)).rows;
    const [
      products,
      product_variants,
      batches,
      customers,
      addresses,
      orders,
      order_items,
      shipments,
      stock_movements,
      stock_reservations,
      reviews,
      claims,
      tickets,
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
      q("SELECT payload_json FROM addresses ORDER BY sort_order ASC"),
      q("SELECT id, payload_json FROM orders ORDER BY sort_order ASC"),
      q("SELECT id, order_id, payload_json FROM order_items ORDER BY sort_order ASC"),
      q("SELECT payload_json FROM shipments ORDER BY sort_order ASC"),
      q("SELECT payload_json FROM stock_movements ORDER BY sort_order ASC"),
      q("SELECT payload_json FROM stock_reservations ORDER BY sort_order ASC"),
      q("SELECT payload_json FROM reviews ORDER BY sort_order ASC"),
      q("SELECT payload_json FROM claims ORDER BY sort_order ASC"),
      q("SELECT payload_json FROM tickets ORDER BY sort_order ASC"),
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
      addresses,
      orders,
      order_items,
      shipments,
      stock_movements,
      stock_reservations,
      reviews,
      claims,
      tickets,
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
      for (const table of PG_TABLES_CLEAR_ORDER) {
        await client.query(`DELETE FROM ${table}`);
      }
      const insertRows = async (table, list) => {
        for (const row of list) {
          const cols = Object.keys(row);
          const placeholders = cols.map((_, i) => `$${i + 1}`).join(", ");
          const values = cols.map((c) => {
            const v = row[c];
            if (c === "payload_json" || c === "value_json") return JSON.stringify(v);
            return v;
          });
          await client.query(`INSERT INTO ${table} (${cols.join(", ")}) VALUES (${placeholders})`, values);
        }
      };
      await insertRows("products", rows.products);
      await insertRows("product_variants", rows.product_variants);
      await insertRows("batches", rows.batches);
      await insertRows("customers", rows.customers);
      await insertRows("addresses", rows.addresses);
      await insertRows("orders", rows.orders);
      await insertRows("order_items", rows.order_items);
      await insertRows("shipments", rows.shipments);
      await insertRows("stock_movements", rows.stock_movements);
      await insertRows("stock_reservations", rows.stock_reservations);
      await insertRows("reviews", rows.reviews);
      await insertRows("claims", rows.claims);
      await insertRows("tickets", rows.tickets);
      await insertRows("subscriptions", rows.subscriptions);
      await insertRows("wholesale_enquiries", rows.wholesale_enquiries);
      await insertRows("contact_enquiries", rows.contact_enquiries);
      await insertRows("newsletter_subscribers", rows.newsletter_subscribers);
      await insertRows("stock_alerts", rows.stock_alerts);
      await insertRows("staff_users", rows.staff_users);
      await insertRows("audit_logs", rows.audit_logs);
      await insertRows("notifications", rows.notifications);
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
      addresses,
      orders,
      order_items,
      shipments,
      stock_movements,
      stock_reservations,
      reviews,
      claims,
      tickets,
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
      sel("addresses", "sort_order"),
      sel("orders", "sort_order"),
      sel("order_items", "sort_order"),
      sel("shipments", "sort_order"),
      sel("stock_movements", "sort_order"),
      sel("stock_reservations", "sort_order"),
      sel("reviews", "sort_order"),
      sel("claims", "sort_order"),
      sel("tickets", "sort_order"),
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
      addresses,
      orders,
      order_items,
      shipments,
      stock_movements,
      stock_reservations,
      reviews,
      claims,
      tickets,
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
    const syncTable = async (table, pkCol, list) => {
      const { error: delErr } = await sb.from(table).delete().neq(pkCol, "__never__");
      if (delErr) throw new Error(`Supabase clear ${table}: ${delErr.message}`);
      if (list.length > 0) {
        const { error: insErr } = await sb.from(table).upsert(list, { onConflict: pkCol });
        if (insErr) throw new Error(`Supabase upsert ${table}: ${insErr.message}`);
      }
    };
    await sb.from("order_items").delete().neq("id", "__never__");
    await sb.from("product_variants").delete().neq("id", "__never__");
    await syncTable("products", "id", rows.products);
    if (rows.product_variants.length > 0) {
      const { error } = await sb.from("product_variants").upsert(rows.product_variants, { onConflict: "id" });
      if (error) throw new Error(`Supabase upsert product_variants: ${error.message}`);
    }
    await syncTable("batches", "id", rows.batches);
    await syncTable("customers", "id", rows.customers);
    await syncTable("addresses", "id", rows.addresses);
    await syncTable("orders", "id", rows.orders);
    if (rows.order_items.length > 0) {
      const { error } = await sb.from("order_items").upsert(rows.order_items, { onConflict: "id" });
      if (error) throw new Error(`Supabase upsert order_items: ${error.message}`);
    }
    await syncTable("shipments", "id", rows.shipments);
    await syncTable("stock_movements", "id", rows.stock_movements);
    await syncTable("stock_reservations", "id", rows.stock_reservations);
    await syncTable("reviews", "id", rows.reviews);
    await syncTable("claims", "id", rows.claims);
    await syncTable("tickets", "id", rows.tickets);
    await syncTable("subscriptions", "id", rows.subscriptions);
    await syncTable("wholesale_enquiries", "id", rows.wholesale_enquiries);
    await syncTable("contact_enquiries", "id", rows.contact_enquiries);
    await syncTable("newsletter_subscribers", "phone", rows.newsletter_subscribers);
    await syncTable("stock_alerts", "id", rows.stock_alerts);
    await syncTable("staff_users", "id", rows.staff_users);
    await syncTable("audit_logs", "id", rows.audit_logs);
    await syncTable("notifications", "id", rows.notifications);
    const { error: kvErr } = await sb.from("kv_store").upsert(rows.kv_store, { onConflict: "key" });
    if (kvErr) throw new Error(`Supabase upsert kv_store: ${kvErr.message}`);
  }
};

// src/server/delhiveryApi.ts
function getDelhiveryBaseUrl(env) {
  return env === "staging" ? "https://staging-express.delhivery.com" : "https://track.delhivery.com";
}
function getDelhiveryConfig(envSource = process.env) {
  const rawEnv = String(envSource.DELHIVERY_ENV || "production").trim().toLowerCase();
  const env = rawEnv === "staging" ? "staging" : "production";
  const token = String(envSource.DELHIVERY_API_TOKEN || "").trim();
  const clientName = String(envSource.DELHIVERY_CLIENT_NAME || "Aura Chekku Oil Mill").trim();
  const warehouseName = String(envSource.DELHIVERY_WAREHOUSE_NAME || "Aura Chekku Madurai Mill").trim();
  const webhookSecret = String(envSource.DELHIVERY_WEBHOOK_SECRET || "").trim();
  return {
    token,
    env,
    baseUrl: getDelhiveryBaseUrl(env),
    clientName,
    warehouseName,
    webhookSecret,
    isConfigured: Boolean(token && !/^MY_DELHIVERY/i.test(token))
  };
}
function authHeaders(cfg, extra = {}) {
  return {
    Authorization: `Token ${cfg.token}`,
    Accept: "application/json",
    ...extra
  };
}
async function fetchWithTimeout(url, init = {}, timeoutMs = 8e3) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    return await fetch(url, { ...init, signal: controller.signal });
  } finally {
    clearTimeout(timer);
  }
}
function cleanPhone10(phone) {
  const digits = String(phone || "").replace(/\D/g, "");
  if (digits.length >= 10) return digits.slice(-10);
  return digits || "9894012345";
}
function parseDelhiveryServiceabilityResponse(pincode, payload) {
  const data = payload;
  const pc = data?.delivery_codes?.[0]?.postal_code;
  if (!pc) {
    return {
      pincode,
      serviceable: false,
      city: "",
      district: "",
      stateCode: "",
      prepaid: false,
      cod: false,
      pickup: false,
      repl: false,
      isOda: false,
      maxAmount: 0,
      maxWeight: 0,
      remarks: "NSZ \u2014 Non-Serviceable Pincode",
      source: "delhivery_live"
    };
  }
  const prepaid = String(pc.pre_paid || "").toUpperCase() === "Y";
  const cod = String(pc.cod || "").toUpperCase() === "Y";
  const pickup = String(pc.pickup || "").toUpperCase() === "Y";
  const repl = String(pc.repl || "").toUpperCase() === "Y";
  const isOda = String(pc.is_oda || "").toUpperCase() === "Y";
  const remarks = String(pc.remarks || "").trim();
  const blockedRemark = /NSZ|EMB|EMBARGO/i.test(remarks);
  return {
    pincode: String(pc.pin || pincode),
    serviceable: (prepaid || pickup) && !blockedRemark,
    city: String(pc.city || pc.district || ""),
    district: String(pc.district || pc.city || ""),
    stateCode: String(pc.state_code || ""),
    prepaid,
    cod,
    pickup,
    repl,
    isOda,
    maxAmount: Number(pc.max_amount || 0),
    maxWeight: Number(pc.max_weight || 0),
    remarks: remarks || (isOda ? "ODA (Out of Delivery Area)" : "Serviceable"),
    source: "delhivery_live"
  };
}
async function checkDelhiveryServiceability(pincode, cfg = getDelhiveryConfig()) {
  if (!cfg.isConfigured) return null;
  const cleanPin = String(pincode || "").trim();
  const url = `${cfg.baseUrl}/c/api/pin-codes/json/?filter_codes=${encodeURIComponent(cleanPin)}`;
  const res = await fetchWithTimeout(url, { headers: authHeaders(cfg) });
  if (!res.ok) throw new Error(`Delhivery serviceability HTTP ${res.status}`);
  const json = await res.json();
  return parseDelhiveryServiceabilityResponse(cleanPin, json);
}
async function fetchDelhiveryExpectedTat(params) {
  const cfg = params.cfg || getDelhiveryConfig();
  if (!cfg.isConfigured) return null;
  const originPin = params.originPin || DELHIVERY_ORIGIN.pincode;
  const mode = params.mode || "Surface";
  const mot = mode === "Express" ? "E" : "S";
  const pickupDate = params.expectedPickupDate || (/* @__PURE__ */ new Date()).toISOString().slice(0, 10);
  const qs = new URLSearchParams({
    origin_pin: originPin,
    destination_pin: params.destinationPin,
    mot,
    pdt: "B2C",
    expected_pickup_date: `${pickupDate} 16:00`
  });
  const url = `${cfg.baseUrl}/api/dc/expected_tat?${qs.toString()}`;
  const res = await fetchWithTimeout(url, { headers: authHeaders(cfg) });
  if (!res.ok) throw new Error(`Delhivery expected TAT HTTP ${res.status}`);
  const json = await res.json();
  const tatDays = Number(json?.data?.tat ?? json?.tat ?? 4);
  const edd = json?.data?.expected_delivery_date || json?.expected_delivery_date || new Date(Date.now() + Math.max(1, tatDays) * 864e5).toISOString().slice(0, 10);
  return {
    originPin,
    destinationPin: params.destinationPin,
    mode,
    expectedDeliveryDate: String(edd).slice(0, 10),
    tatDays: Math.max(1, Math.round(tatDays)),
    source: "delhivery_live"
  };
}
function buildDelhiveryChargesUrl(params) {
  const cfg = params.cfg || getDelhiveryConfig();
  const qs = new URLSearchParams({
    md: params.mode === "Express" ? "E" : "S",
    ss: params.status || "Delivered",
    d_pin: String(params.destinationPin).trim(),
    o_pin: String(params.originPin || DELHIVERY_ORIGIN.pincode).trim(),
    cgm: String(Math.max(100, Math.round(params.weightGrams))),
    pt: "Pre-paid"
  });
  if (cfg.clientName) qs.set("cl", cfg.clientName);
  return `${cfg.baseUrl}/api/kinko/v1/invoice/charges/.json?${qs.toString()}`;
}
function parseDelhiveryChargesResponse(params) {
  const list = Array.isArray(params.payload) ? params.payload : [params.payload];
  const first = list[0];
  if (!first || typeof first.total_amount !== "number") return null;
  const totalRupees = Number(first.total_amount || 0);
  const grossRupees = Number(first.gross_amount || totalRupees);
  const taxRupees = Number(first.tax_data?.CGST || 0) + Number(first.tax_data?.SGST || 0) + Number(first.tax_data?.IGST || 0);
  return {
    originPin: params.originPin,
    destinationPin: params.destinationPin,
    mode: params.mode,
    chargedWeightGrams: Number(first.charged_weight || params.weightGrams),
    totalAmountPaise: Math.round(totalRupees * 100),
    grossAmountPaise: Math.round(grossRupees * 100),
    taxPaise: Math.round(taxRupees * 100),
    zone: String(first.zone || ""),
    source: "delhivery_live",
    raw: first
  };
}
async function fetchDelhiveryShippingCharges(params) {
  const cfg = params.cfg || getDelhiveryConfig();
  if (!cfg.isConfigured) return null;
  const originPin = params.originPin || DELHIVERY_ORIGIN.pincode;
  const mode = params.mode || "Surface";
  const url = buildDelhiveryChargesUrl({ ...params, originPin, mode, cfg });
  const res = await fetchWithTimeout(url, { headers: authHeaders(cfg) });
  if (!res.ok) throw new Error(`Delhivery Kinko charges HTTP ${res.status}`);
  const json = await res.json();
  return parseDelhiveryChargesResponse({
    originPin,
    destinationPin: params.destinationPin,
    mode,
    weightGrams: params.weightGrams,
    payload: json
  });
}
async function fetchDelhiveryWaybills(count = 1, cfg = getDelhiveryConfig()) {
  const safeCount = Math.min(100, Math.max(1, Math.round(count)));
  if (!cfg.isConfigured) {
    return {
      ok: false,
      waybills: [],
      source: "not_configured",
      message: "Set DELHIVERY_API_TOKEN on the server to fetch live Delhivery waybills."
    };
  }
  const qs = new URLSearchParams({
    count: String(safeCount),
    cl: cfg.clientName,
    token: cfg.token
  });
  const endpoint = safeCount === 1 ? "/waybill/api/fetch/json/" : "/waybill/api/bulk/json/";
  const res = await fetchWithTimeout(`${cfg.baseUrl}${endpoint}?${qs.toString()}`, {
    headers: authHeaders(cfg)
  });
  if (!res.ok) throw new Error(`Delhivery waybill fetch HTTP ${res.status}`);
  const text = (await res.text()).trim();
  let parsed = text;
  try {
    parsed = JSON.parse(text);
  } catch {
  }
  const rawStr = typeof parsed === "string" ? parsed : Array.isArray(parsed) ? parsed.join(",") : String(parsed || "");
  const waybills = rawStr.replace(/^"+|"+$/g, "").split(/[\s,]+/).map((s) => s.trim()).filter(Boolean);
  return { ok: waybills.length > 0, waybills, source: "delhivery_live" };
}
function buildDelhiveryCmuPayload(params) {
  const { order, settings, weightGrams } = params;
  const dims = String(params.boxSize || "12x12x28").replace(/[^0-9xX.]/g, "").split(/[xX]/).map((n) => Number(n) || 12);
  const [length = 12, breadth = 12, height = 28] = dims;
  const totalInr = Number((order.totalPaise / 100).toFixed(2));
  const totalQty = order.items.reduce((sum, i) => sum + Math.max(1, i.qty), 0);
  const productsDesc = order.items.map((i) => `${i.nameEn} (${i.sizeLabel}) x${i.qty}`).join(", ").slice(0, 240);
  const primaryHsn = order.items[0]?.hsnCode || "1513";
  const warehouseName = params.warehouseName || getDelhiveryConfig().warehouseName;
  return {
    pickup_location: {
      name: warehouseName,
      add: settings.address || DELHIVERY_ORIGIN.address,
      city: DELHIVERY_ORIGIN.city,
      pin_code: DELHIVERY_ORIGIN.pincode,
      country: "India",
      phone: cleanPhone10(settings.supportPhone)
    },
    shipments: [
      {
        name: order.address.name || order.customerName,
        add: [order.address.line1, order.address.line2, order.address.landmark].filter(Boolean).join(", "),
        pin: String(order.address.pincode || "").trim(),
        city: order.address.city || "",
        state: order.address.state || "Tamil Nadu",
        country: "India",
        phone: cleanPhone10(order.address.phone || order.customerPhone),
        order: order.orderNumber,
        payment_mode: "Prepaid",
        return_pin: DELHIVERY_ORIGIN.pincode,
        return_city: DELHIVERY_ORIGIN.city,
        return_phone: cleanPhone10(settings.supportPhone),
        return_add: settings.address || DELHIVERY_ORIGIN.address,
        return_state: DELHIVERY_ORIGIN.state,
        return_country: "India",
        products_desc: productsDesc || "Aura Chekku Cold-Pressed Oil",
        hsn_code: primaryHsn,
        cod_amount: 0,
        order_date: order.placedAt,
        total_amount: totalInr,
        seller_add: settings.address || DELHIVERY_ORIGIN.address,
        seller_name: settings.businessName || "Aura Chekku Oil Mill",
        seller_inv: order.invoiceNumber,
        seller_gst_tin: settings.gstin || "",
        quantity: String(totalQty),
        waybill: params.waybill || "",
        shipment_width: String(breadth),
        shipment_height: String(height),
        shipment_length: String(length),
        weight: String(Math.max(100, Math.round(weightGrams))),
        shipping_mode: params.shippingMode || "Surface",
        address_type: "home"
      }
    ]
  };
}
function encodeDelhiveryCmuFormBody(cmuPayload) {
  return `format=json&data=${encodeURIComponent(JSON.stringify(cmuPayload))}`;
}
async function createDelhiveryShipment(params) {
  const cfg = params.cfg || getDelhiveryConfig();
  if (!cfg.isConfigured) {
    return {
      ok: false,
      source: "not_configured",
      remarks: "DELHIVERY_API_TOKEN is not configured; using local AWB generation."
    };
  }
  const cmu = buildDelhiveryCmuPayload({
    ...params,
    warehouseName: cfg.warehouseName
  });
  const body = encodeDelhiveryCmuFormBody(cmu);
  const res = await fetchWithTimeout(`${cfg.baseUrl}/api/cmu/create.json`, {
    method: "POST",
    headers: authHeaders(cfg, { "Content-Type": "application/x-www-form-urlencoded" }),
    body
  });
  const json = await res.json().catch(() => ({}));
  const pkg = json.packages?.[0];
  const waybill = pkg?.waybill;
  const ok = Boolean(res.ok && json.success !== false && waybill && pkg?.status !== "Fail");
  return {
    ok,
    source: "delhivery_live",
    waybill,
    uploadWbn: json.upload_wbn,
    remarks: (pkg?.remarks || []).join("; ") || json.rmk || (ok ? "Manifested on Delhivery One" : "Delhivery manifestation failed"),
    raw: json
  };
}
async function fetchDelhiveryPackingSlip(params) {
  const cfg = params.cfg || getDelhiveryConfig();
  if (!cfg.isConfigured) {
    return {
      ok: false,
      source: "not_configured",
      message: "DELHIVERY_API_TOKEN is not configured; use the built-in printable label."
    };
  }
  const qs = new URLSearchParams({
    wbns: params.waybill,
    pdf: String(params.pdf ?? true),
    pdf_size: params.pdfSize || "4R"
  });
  const res = await fetchWithTimeout(`${cfg.baseUrl}/api/p/packing_slip?${qs.toString()}`, {
    headers: authHeaders(cfg)
  });
  if (!res.ok) throw new Error(`Delhivery packing slip HTTP ${res.status}`);
  const json = await res.json();
  return {
    ok: true,
    source: "delhivery_live",
    pdfUrl: json.packages?.[0]?.pdf_download_link,
    packages: json.packages || []
  };
}
async function createDelhiveryPickupRequest(payload, cfg = getDelhiveryConfig()) {
  if (!cfg.isConfigured) {
    return {
      ok: false,
      source: "not_configured",
      message: "Set DELHIVERY_API_TOKEN on the server to schedule a live Delhivery pickup request."
    };
  }
  const res = await fetchWithTimeout(`${cfg.baseUrl}/fm/request/new/`, {
    method: "POST",
    headers: authHeaders(cfg, { "Content-Type": "application/json" }),
    body: JSON.stringify({
      pickup_location: payload.pickup_location || cfg.warehouseName,
      pickup_date: payload.pickup_date,
      pickup_time: payload.pickup_time,
      expected_package_count: Math.max(1, Number(payload.expected_package_count || 1))
    })
  });
  const json = await res.json().catch(() => ({}));
  if (!res.ok || json.error) {
    return {
      ok: false,
      source: "delhivery_live",
      message: json.error?.message || json.message || `Pickup request failed (HTTP ${res.status})`,
      raw: json
    };
  }
  return {
    ok: true,
    source: "delhivery_live",
    pickupId: json.pickup_id,
    message: json.pickup_id ? `Delhivery Pickup #${json.pickup_id} scheduled for ${payload.pickup_date} ${payload.pickup_time}` : "Delhivery pickup request accepted.",
    raw: json
  };
}
function mapDelhiveryStatusToInternal(statusText, statusType = "") {
  const s = String(statusText || "").toLowerCase();
  const t = String(statusType || "").toUpperCase();
  if (t === "DL" || s.includes("delivered") && !s.includes("undelivered") && !s.includes("not delivered")) {
    return { shipmentStatus: "delivered", orderStatus: "delivered" };
  }
  if (s.includes("returned") || s.includes("rto delivered") || t === "RT") {
    if (s.includes("delivered") || s.includes("received") || s.includes("returned")) {
      return { shipmentStatus: "rto_received", orderStatus: "rto_received" };
    }
    return { shipmentStatus: "rto", orderStatus: "rto" };
  }
  if (s.includes("rto")) {
    return { shipmentStatus: "rto", orderStatus: "rto" };
  }
  if (s.includes("undelivered") || s.includes("pending") || s.includes("failed") || s.includes("ndr")) {
    return { shipmentStatus: "failed_delivery", orderStatus: "failed_delivery" };
  }
  if (s.includes("out for delivery") || s.includes("dispatched")) {
    return { shipmentStatus: "out_for_delivery", orderStatus: "out_for_delivery" };
  }
  if (s.includes("in transit") || s.includes("picked up")) {
    return { shipmentStatus: "in_transit", orderStatus: "shipped" };
  }
  return { shipmentStatus: "pickup_scheduled", orderStatus: "shipped" };
}
function parseDelhiveryTrackingResponse(payload) {
  const data = payload;
  const results = [];
  for (const entry of data?.ShipmentData || []) {
    const sh = entry?.Shipment;
    if (!sh?.AWB) continue;
    const st = sh.Status || {};
    const statusText = String(st.Status || "Manifested");
    const statusType = String(st.StatusType || "");
    const mapped = mapDelhiveryStatusToInternal(statusText, statusType);
    const scans = (sh.Scans || []).map((sc) => ({
      status: String(sc.ScanDetail?.Scan || ""),
      statusType: String(sc.ScanDetail?.ScanType || ""),
      location: String(sc.ScanDetail?.ScannedLocation || ""),
      instructions: String(sc.ScanDetail?.Instructions || ""),
      timestamp: String(sc.ScanDetail?.ScanDateTime || "")
    }));
    results.push({
      waybill: String(sh.AWB),
      orderNumber: sh.ReferenceNo ? String(sh.ReferenceNo) : void 0,
      currentStatus: statusText,
      statusType,
      mappedShipmentStatus: mapped.shipmentStatus,
      mappedOrderStatus: mapped.orderStatus,
      location: String(st.StatusLocation || ""),
      expectedDeliveryDate: sh.ExpectedDeliveryDate ? String(sh.ExpectedDeliveryDate).slice(0, 10) : void 0,
      instructions: String(st.Instructions || ""),
      scans,
      source: "delhivery_live"
    });
  }
  return results;
}
async function trackDelhiveryShipments(waybills, cfg = getDelhiveryConfig()) {
  const cleanWbns = waybills.map((w) => w.trim()).filter(Boolean);
  if (cleanWbns.length === 0) return { ok: false, source: "delhivery_live", results: [], message: "No AWB provided" };
  if (!cfg.isConfigured) {
    return {
      ok: false,
      source: "not_configured",
      results: [],
      message: "Set DELHIVERY_API_TOKEN on the server to pull live Delhivery tracking scans."
    };
  }
  const url = `${cfg.baseUrl}/api/v1/packages/json/?waybill=${encodeURIComponent(cleanWbns.join(","))}`;
  const res = await fetchWithTimeout(url, { headers: authHeaders(cfg) });
  if (!res.ok) throw new Error(`Delhivery tracking HTTP ${res.status}`);
  const json = await res.json();
  return {
    ok: true,
    source: "delhivery_live",
    results: parseDelhiveryTrackingResponse(json)
  };
}
async function editOrCancelDelhiveryShipment(params, cfg = getDelhiveryConfig()) {
  if (!cfg.isConfigured) {
    return {
      ok: false,
      source: "not_configured",
      message: "DELHIVERY_API_TOKEN not configured; updated local shipment record only."
    };
  }
  const body = { waybill: params.waybill };
  if (params.cancellation) {
    body.cancellation = true;
  } else {
    if (params.name) body.name = params.name;
    if (params.phone) body.phone = cleanPhone10(params.phone);
    if (params.add) body.add = params.add;
    if (params.gm) body.gm = Math.round(params.gm);
  }
  const res = await fetchWithTimeout(`${cfg.baseUrl}/api/p/edit`, {
    method: "POST",
    headers: authHeaders(cfg, { "Content-Type": "application/json" }),
    body: JSON.stringify(body)
  });
  const json = await res.json().catch(() => ({}));
  const ok = Boolean(res.ok && json.status !== false && !json.error);
  return {
    ok,
    source: "delhivery_live",
    message: json.remark || json.error || (params.cancellation ? "Shipment cancelled on Delhivery One" : "Shipment updated on Delhivery One"),
    raw: json
  };
}
function buildDelhiveryNdrPayload(input) {
  const item = {
    waybill: input.waybill.trim(),
    act: input.act
  };
  if (input.act === "DEFER_DLV" && input.deferred_date) {
    item.deferred_date = input.deferred_date.trim();
  }
  if (input.act === "EDIT_DETAILS") {
    if (input.name) item.name = input.name.trim();
    if (input.phone) item.phone = cleanPhone10(input.phone);
    if (input.add) item.add = input.add.trim();
  }
  return { data: [item] };
}
async function submitDelhiveryNdrAction(input, cfg = getDelhiveryConfig()) {
  if (!cfg.isConfigured) {
    return {
      ok: false,
      source: "not_configured",
      message: `Recorded NDR action (${input.act}) locally; configure DELHIVERY_API_TOKEN to push to Delhivery One.`
    };
  }
  const payload = buildDelhiveryNdrPayload(input);
  const res = await fetchWithTimeout(`${cfg.baseUrl}/api/p/update`, {
    method: "POST",
    headers: authHeaders(cfg, { "Content-Type": "application/json" }),
    body: JSON.stringify(payload)
  });
  const json = await res.json().catch(() => ({}));
  const ok = Boolean(res.ok && !json.error);
  return {
    ok,
    source: "delhivery_live",
    requestId: json.request_id,
    message: json.message || json.error || `Delhivery NDR action ${input.act} submitted.`,
    raw: json
  };
}
function buildDelhiveryWarehousePayload(settings, overrides, cfg = getDelhiveryConfig()) {
  const addr = overrides?.address || settings.address || DELHIVERY_ORIGIN.address;
  const phone = cleanPhone10(overrides?.phone || settings.supportPhone);
  return {
    name: overrides?.name || cfg.warehouseName,
    registered_name: overrides?.registered_name || settings.legalName || settings.businessName || "Aura Chekku Oil Mill",
    phone,
    email: overrides?.email || settings.supportEmail || "care@aurachekku.in",
    address: addr,
    city: overrides?.city || DELHIVERY_ORIGIN.city,
    pin: overrides?.pin || DELHIVERY_ORIGIN.pincode,
    country: "India",
    return_address: overrides?.return_address || addr,
    return_city: overrides?.return_city || DELHIVERY_ORIGIN.city,
    return_pin: overrides?.return_pin || DELHIVERY_ORIGIN.pincode,
    return_state: overrides?.return_state || DELHIVERY_ORIGIN.state,
    return_country: "India"
  };
}
async function registerOrUpdateDelhiveryWarehouse(payload, mode = "create", cfg = getDelhiveryConfig()) {
  if (!cfg.isConfigured) {
    return {
      ok: false,
      source: "not_configured",
      message: "Set DELHIVERY_API_TOKEN on the server to register or edit your pickup warehouse in Delhivery One."
    };
  }
  const endpoint = mode === "edit" ? "/api/backend/clientwarehouse/edit/" : "/api/backend/clientwarehouse/create/";
  const res = await fetchWithTimeout(`${cfg.baseUrl}${endpoint}`, {
    method: "POST",
    headers: authHeaders(cfg, { "Content-Type": "application/json" }),
    body: JSON.stringify(payload)
  });
  const json = await res.json().catch(() => ({}));
  const ok = Boolean(res.ok && json.success !== false);
  return {
    ok,
    source: "delhivery_live",
    message: json.message || (Array.isArray(json.error) ? json.error.join("; ") : "") || (ok ? `Warehouse "${payload.name}" synced with Delhivery One` : `Warehouse ${mode} failed`),
    raw: json
  };
}

// server.ts
var PORT = Number(process.env.PORT || 3e3);
var IS_VERCEL = Boolean(process.env.VERCEL);
var DB_DIR = IS_VERCEL ? "/tmp/aura-chekku-data" : path3.resolve(process.cwd(), "data");
var LEGACY_JSON_DB_FILE = path3.join(DB_DIR, "aura-db.json");
var SQL_DB_FILE = process.env.SQL_DB_PATH ? path3.resolve(process.env.SQL_DB_PATH) : path3.join(DB_DIR, "aura-chekku.db");
var BACKUP_DIR = path3.join(DB_DIR, "backups");
fs3.mkdirSync(DB_DIR, { recursive: true });
fs3.mkdirSync(BACKUP_DIR, { recursive: true });
var sqlDb = openSqlDatabase(SQL_DB_FILE);
initSqlSchema(sqlDb);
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
    let parsed = loadAuraDatabaseFromSql(sqlDb);
    let migratedFromLegacyJson = false;
    if (!parsed && fs3.existsSync(LEGACY_JSON_DB_FILE)) {
      const raw = fs3.readFileSync(LEGACY_JSON_DB_FILE, "utf-8");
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
        const hasDelhiveryPrimary = parsed.courierPartners?.[0]?.code === "delhivery" && parsed.courierPartners.some((c) => c.name.includes("FREE"));
        if (!hasDelhiveryPrimary) {
          parsed.courierPartners = fresh.courierPartners;
          parsed.shippingRule = { ...fresh.shippingRule, ...parsed.shippingRule, codAllowedPincodePrefixes: fresh.shippingRule.codAllowedPincodePrefixes };
          if (parsed.siteConfig?.announcements?.[0]) {
            parsed.siteConfig.announcements[0].textEn = "FREE Delivery Inside Madurai (625xxx) \xB7 Pan-India Delhivery Business Shipping Outside Madurai!";
            parsed.siteConfig.announcements[0].textTa = "\u0BAE\u0BA4\u0BC1\u0BB0\u0BC8\u0B95\u0BCD\u0B95\u0BC1\u0BB3\u0BCD (625xxx) \u0B87\u0BB2\u0BB5\u0B9A \u0B9F\u0BC6\u0BB2\u0BBF\u0BB5\u0BB0\u0BBF! \u0BB5\u0BC6\u0BB3\u0BBF\u0BAF\u0BBF\u0B9F\u0B99\u0BCD\u0B95\u0BB3\u0BC1\u0B95\u0BCD\u0B95\u0BC1 Delhivery \u0B95\u0BC2\u0BB0\u0BBF\u0BAF\u0BB0\u0BCD \u0B9A\u0BC7\u0BB5\u0BC8.";
          }
          dirty = true;
        }
        if (dirty) {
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
  saveAuraDatabaseToSql(sqlDb, seeded);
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
        saveAuraDatabaseToSql(sqlDb, hydrated);
      }
      lastSupabaseReloadMs = Date.now();
    } catch (err) {
      console.error("[Supabase] Hydration error, keeping SQLite fallback active:", err);
    }
  })();
  return supabaseHydratePromise;
}
async function refreshFromSupabaseIfNeeded(force = false) {
  await ensureSupabaseHydrated();
  if (!force && Date.now() - lastSupabaseReloadMs < 5e3) return;
  if (supabaseStorage.hasPendingWrites()) return;
  const fresh = await supabaseStorage.reloadFromSupabase();
  if (fresh) {
    db = fresh;
    try {
      saveAuraDatabaseToSql(sqlDb, fresh);
    } catch (e) {
      console.error("SQL mirror refresh error:", e);
    }
    lastSupabaseReloadMs = Date.now();
  }
}
async function persistDbNow() {
  try {
    saveAuraDatabaseToSql(sqlDb, db);
  } catch (e) {
    console.error("SQL persist error:", e);
  }
  const res = await supabaseStorage.saveNow(db);
  if (res.ok) {
    lastSupabaseReloadMs = Date.now();
  }
}
function persistDb() {
  try {
    saveAuraDatabaseToSql(sqlDb, db);
  } catch (e) {
    console.error("SQL persist error:", e);
  }
  supabaseStorage.queueSave(db);
}
var otpStore = /* @__PURE__ */ new Map();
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
  const roleHeader = req.header("x-staff-role") || "Owner";
  const validRole = ROLE_PERMISSIONS[roleHeader] ? roleHeader : "Owner";
  const matched = db.staff.find((s) => s.role === validRole);
  return { name: matched?.name || "Sivasanjith R.", role: validRole };
}
function requireRole(module) {
  return (req, res, next) => {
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
  app2.use("/api", async (_req, _res, next) => {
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
  app2.get("/api/v1/health", async (_req, res) => {
    const supabaseStatus = supabaseStorage.getStatus();
    const remoteTables = supabaseStatus.connected ? await supabaseStorage.getTableStats() : null;
    res.json({
      ok: true,
      database: supabaseStatus.connected ? supabaseStatus.mode : "sqlite",
      supabase: supabaseStatus,
      sqlTables: remoteTables || getSqlTableStats(sqlDb),
      eventSeq: db.eventSeq,
      productsCount: db.products.length,
      customersCount: db.customers.length
    });
  });
  app2.get("/api/v1/home", (_req, res) => {
    res.setHeader("Cache-Control", "no-store");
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
      shippingRule: db.shippingRule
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
      const mapped = mapGeminiError(err);
      res.status(mapped.status).json({ ok: false, code: mapped.code, message: mapped.message });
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
      const mapped = mapGeminiError(err);
      if (!closed) {
        res.write(`data: ${JSON.stringify({ error: true, code: mapped.code, status: mapped.status, message: mapped.message })}

`);
        res.end();
      }
    }
  });
  app2.post("/api/v1/auth/otp/send", (req, res) => {
    const normalized = normalizeIndianPhone(String(req.body.phone || ""));
    if (!normalized) {
      res.status(400).json({ code: "INVALID_PHONE", message: "Please enter a valid 10-digit Indian mobile number." });
      return;
    }
    const code = String(Math.floor(1e5 + Math.random() * 9e5));
    otpStore.set(normalized, { code, expiresAt: Date.now() + 5 * 60 * 1e3, attempts: 0 });
    res.json({ ok: true, phone: normalized, provider: "firebase-phone-auth" });
  });
  app2.post("/api/v1/auth/otp/verify", (req, res) => {
    const normalized = normalizeIndianPhone(String(req.body.phone || ""));
    const otp = String(req.body.otp || "").trim();
    const name = String(req.body.name || "").trim();
    if (!normalized) {
      res.status(400).json({ code: "INVALID_PHONE", message: "Invalid phone number." });
      return;
    }
    const record = otpStore.get(normalized);
    if (!record || record.expiresAt < Date.now()) {
      res.status(400).json({ code: "OTP_EXPIRED", message: "OTP expired or not requested. Please resend." });
      return;
    }
    if (record.attempts >= 3) {
      res.status(429).json({ code: "OTP_LOCKED", message: "Too many wrong attempts. Locked for 15 minutes." });
      return;
    }
    if (record.code !== otp) {
      record.attempts += 1;
      res.status(400).json({ code: "INVALID_OTP", message: `Wrong OTP. ${3 - record.attempts} tries remaining.`, triesRemaining: 3 - record.attempts });
      return;
    }
    otpStore.delete(normalized);
    let customer = db.customers.find((c) => c.phone === normalized);
    let isNew = false;
    if (!customer) {
      isNew = true;
      customer = {
        id: `cust-${Date.now()}`,
        name: name || "Valued Customer",
        phone: normalized,
        email: "",
        language: "en",
        group: "Regular",
        walletPaise: 0,
        auraPoints: 50,
        // Welcome bonus
        referralCode: `AURA${Math.floor(1e3 + Math.random() * 9e3)}`,
        totalOrders: 0,
        totalSpentPaise: 0,
        failedCodCount: 0,
        codAllowed: true,
        marketingConsent: true,
        consentAt: (/* @__PURE__ */ new Date()).toISOString(),
        blocked: false,
        notes: "",
        city: "Chennai",
        pincode: "600001",
        createdAt: (/* @__PURE__ */ new Date()).toISOString()
      };
      db.customers.unshift(customer);
      persistDb();
    } else if (name && customer.name === "Valued Customer") {
      customer.name = name;
      persistDb();
    }
    const addresses = db.addresses.filter((a) => a.customerId === customer.id);
    const orders = db.orders.filter((o) => o.customerId === customer.id || o.customerPhone === customer.phone);
    res.json({ ok: true, isNew, customer, addresses, orders });
  });
  const handleFirebaseAuthSync = (req, res) => {
    const { uid, email, name, photoURL, phone, provider } = req.body;
    const cleanUid = String(uid || "").trim();
    const cleanEmail = String(email || "").trim().toLowerCase();
    const normalizedPhone = phone ? normalizeIndianPhone(phone) : null;
    if (!cleanUid && !cleanEmail && !normalizedPhone) {
      res.status(400).json({ code: "INVALID_FIREBASE_USER", message: "Firebase user UID, email, or phone number is required." });
      return;
    }
    let customer = db.customers.find(
      (c) => cleanUid && c.uid === cleanUid || cleanEmail && c.email?.toLowerCase() === cleanEmail || normalizedPhone && c.phone === normalizedPhone
    );
    let isNew = false;
    if (!customer) {
      isNew = true;
      const defaultName = String(name || "").trim() || (cleanEmail ? cleanEmail.split("@")[0] : "") || (normalizedPhone ? `Customer ${normalizedPhone.slice(-4)}` : "Valued Customer");
      customer = {
        id: `cust-fb-${cleanUid.slice(0, 12) || Date.now()}`,
        uid: cleanUid || void 0,
        photoURL: photoURL || void 0,
        name: defaultName,
        phone: normalizedPhone || "",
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
        notes: `Signed in via Firebase (${provider || "auth"})`,
        city: "Madurai",
        pincode: "625001",
        createdAt: (/* @__PURE__ */ new Date()).toISOString()
      };
      db.customers.unshift(customer);
      persistDb();
    } else {
      if (cleanUid) customer.uid = cleanUid;
      if (cleanEmail) customer.email = cleanEmail;
      if (photoURL) customer.photoURL = photoURL;
      if (name && String(name).trim() && (!customer.name || customer.name === "Valued Customer" || customer.name.startsWith("Customer "))) {
        customer.name = String(name).trim();
      }
      if (normalizedPhone) customer.phone = normalizedPhone;
      persistDb();
    }
    const addresses = db.addresses.filter((a) => a.customerId === customer.id);
    const orders = db.orders.filter(
      (o) => o.customerId === customer.id || cleanUid && o.uid === cleanUid || cleanEmail && o.customerEmail?.toLowerCase() === cleanEmail || customer.phone && o.customerPhone === customer.phone
    );
    res.json({ ok: true, isNew, customer, addresses, orders });
  };
  app2.post("/api/v1/auth/google", handleFirebaseAuthSync);
  app2.post("/api/v1/auth/firebase", handleFirebaseAuthSync);
  app2.get("/api/v1/shipping/delhivery-rate-card", (_req, res) => {
    res.json({
      ok: true,
      origin: DELHIVERY_ORIGIN,
      rateCard: DELHIVERY_SCRAPED_RATE_CARD
    });
  });
  app2.get("/api/v1/shipping/delhivery/serviceability", async (req, res) => {
    const cleanPin = String(req.query.pincode || "").trim();
    if (!/^[1-9]\d{5}$/.test(cleanPin)) {
      res.status(400).json({ code: "INVALID_PINCODE", message: "Enter a valid 6-digit Indian pincode." });
      return;
    }
    if (isMaduraiPincode(cleanPin)) {
      res.json({
        ok: true,
        pincode: cleanPin,
        serviceable: true,
        isInsideMadurai: true,
        city: "Madurai",
        district: "Madurai",
        stateCode: "TN",
        prepaid: true,
        cod: false,
        pickup: true,
        repl: true,
        isOda: false,
        remarks: "Inside Madurai \u2014 FREE Local Mill Delivery (\u20B90)",
        source: "local_madurai"
      });
      return;
    }
    try {
      const live = await checkDelhiveryServiceability(cleanPin);
      if (live) {
        res.json({ ok: true, isInsideMadurai: false, ...live });
        return;
      }
    } catch (err) {
      console.warn("Delhivery live serviceability fallback:", err instanceof Error ? err.message : err);
    }
    const zone = classifyDelhiveryZone(cleanPin);
    const isBlocked = db.shippingRule.blockedPincodes.includes(cleanPin);
    res.json({
      ok: true,
      pincode: cleanPin,
      serviceable: !isBlocked,
      isInsideMadurai: false,
      city: zone.zoneLabel,
      district: zone.zoneLabel,
      stateCode: "",
      prepaid: !isBlocked,
      cod: false,
      pickup: !isBlocked,
      repl: false,
      isOda: zone.zoneCode === "zone_e_special",
      remarks: isBlocked ? "Blocked by store rule" : `${zone.zoneLabel} (${zone.surfaceTatDays}d Surface / ${zone.expressTatDays}d Air)`,
      source: "fallback_rate_card"
    });
  });
  app2.get("/api/v1/shipping/delhivery/tat", async (req, res) => {
    const destinationPin = String(req.query.destinationPin || req.query.pincode || "").trim();
    const mode = String(req.query.mode || "Surface").toLowerCase() === "express" ? "Express" : "Surface";
    if (!/^[1-9]\d{5}$/.test(destinationPin)) {
      res.status(400).json({ code: "INVALID_PINCODE", message: "Enter a valid 6-digit destination pincode." });
      return;
    }
    if (isMaduraiPincode(destinationPin)) {
      const edd = new Date(Date.now() + 864e5).toISOString().slice(0, 10);
      res.json({
        ok: true,
        originPin: DELHIVERY_ORIGIN.pincode,
        destinationPin,
        mode: "Local",
        expectedDeliveryDate: edd,
        tatDays: 1,
        source: "local_madurai"
      });
      return;
    }
    try {
      const liveTat = await fetchDelhiveryExpectedTat({ destinationPin, mode });
      if (liveTat) {
        res.json({ ok: true, ...liveTat });
        return;
      }
    } catch (err) {
      console.warn("Delhivery expected TAT fallback:", err instanceof Error ? err.message : err);
    }
    const zone = classifyDelhiveryZone(destinationPin);
    const tatDays = mode === "Express" ? zone.expressTatDays : zone.surfaceTatDays;
    res.json({
      ok: true,
      originPin: DELHIVERY_ORIGIN.pincode,
      destinationPin,
      mode,
      expectedDeliveryDate: new Date(Date.now() + tatDays * 864e5).toISOString().slice(0, 10),
      tatDays,
      source: "fallback_rate_card"
    });
  });
  app2.post("/api/v1/webhooks/delhivery", (req, res) => {
    const cfg = getDelhiveryConfig();
    if (cfg.webhookSecret) {
      const incomingSecret = String(
        req.headers["x-delhivery-webhook-secret"] || req.headers["x-webhook-secret"] || req.query.secret || ""
      ).trim();
      if (incomingSecret !== cfg.webhookSecret) {
        res.status(401).json({ ok: false, code: "INVALID_WEBHOOK_SECRET", message: "Invalid webhook secret." });
        return;
      }
    }
    const body = req.body;
    const awb = String(body.Shipment?.AWB || body.waybill || "").trim();
    const statusText = String(body.Shipment?.Status?.Status || body.status || "").trim();
    const statusType = String(body.Shipment?.Status?.StatusType || body.statusType || "").trim();
    const location = String(body.Shipment?.Status?.StatusLocation || body.location || "").trim();
    const instructions = String(body.Shipment?.Status?.Instructions || body.instructions || "").trim();
    if (!awb) {
      res.status(400).json({ ok: false, code: "MISSING_AWB", message: "Webhook payload missing AWB/waybill." });
      return;
    }
    const ship = db.shipments.find((s) => s.awb === awb);
    const order = db.orders.find((o) => o.awbNumber === awb || ship && o.id === ship.orderId);
    if (!ship && !order) {
      res.json({ ok: true, matched: false, message: `No local shipment found for AWB ${awb}` });
      return;
    }
    const mapped = mapDelhiveryStatusToInternal(statusText, statusType);
    const nowIso = (/* @__PURE__ */ new Date()).toISOString();
    if (ship) {
      ship.status = mapped.shipmentStatus;
      ship.lastUpdateAt = nowIso;
      if (mapped.shipmentStatus === "failed_delivery") {
        ship.attemptCount += 1;
        ship.failureReason = instructions || statusText || "Delivery attempt failed";
      }
    }
    if (order) {
      order.status = mapped.orderStatus;
      order.updatedAt = nowIso;
      order.events.push({
        id: `ev-${Date.now()}`,
        type: mapped.orderStatus,
        message: `Delhivery Scan: ${statusText || mapped.shipmentStatus}${location ? ` (${location})` : ""}${instructions ? ` \u2014 ${instructions}` : ""}`,
        actor: "courier",
        actorName: "Delhivery One Webhook",
        createdAt: nowIso
      });
      if (mapped.shipmentStatus === "rto_received" && ship && !ship.rtoRestored) {
        ship.rtoRestored = true;
        for (const item of order.items) {
          const b = db.batches.find((bt) => bt.id === item.batchId);
          if (b) {
            b.qtyAvailable += item.qty;
            b.status = "active";
          }
          syncVariantStockFromBatches(item.variantId);
        }
        emitRealtime("stock.changed", "public", { reason: "delhivery_rto_restored" });
      }
    }
    persistDb();
    if (ship) emitRealtime("shipment.updated", "admin", ship);
    if (order) emitRealtime("order.status_changed", `order:${order.orderNumber}`, order);
    res.json({ ok: true, matched: true, awb, shipmentStatus: mapped.shipmentStatus, orderStatus: mapped.orderStatus });
  });
  app2.post("/api/v1/shipping/rates", async (req, res) => {
    const { pincode, city, lines = [], subtotalPaise = 0, isCod = false } = req.body;
    let weightGrams = 0;
    for (const line of lines) {
      const prod = db.products.find((p) => p.id === line.productId);
      const variant = prod?.variants.find((v) => v.id === line.variantId);
      if (variant) {
        weightGrams += computeBillableWeightGrams(variant.weightGrams, variant.boxDimensionsCm, line.qty);
      }
    }
    if (weightGrams === 0) weightGrams = 1060;
    const cleanPin = String(pincode || "").trim();
    let liveLocation = null;
    let liveDelhiverySurfacePaise = null;
    let liveDelhiveryExpressPaise = null;
    let liveDelhiveryServiceable = null;
    if (/^[1-9]\d{5}$/.test(cleanPin) && !isMaduraiPincode(cleanPin, city)) {
      const delhCfg = getDelhiveryConfig();
      if (delhCfg.isConfigured) {
        try {
          const [svc, surfCharge, expCharge] = await Promise.all([
            checkDelhiveryServiceability(cleanPin, delhCfg).catch(() => null),
            fetchDelhiveryShippingCharges({ destinationPin: cleanPin, weightGrams, mode: "Surface", cfg: delhCfg }).catch(() => null),
            fetchDelhiveryShippingCharges({ destinationPin: cleanPin, weightGrams, mode: "Express", cfg: delhCfg }).catch(() => null)
          ]);
          if (svc) {
            liveDelhiveryServiceable = svc.serviceable;
            liveLocation = { city: svc.city, district: svc.district, state: svc.stateCode };
          }
          if (surfCharge && surfCharge.totalAmountPaise > 0) liveDelhiverySurfacePaise = surfCharge.totalAmountPaise;
          if (expCharge && expCharge.totalAmountPaise > 0) liveDelhiveryExpressPaise = expCharge.totalAmountPaise;
        } catch {
        }
      }
      if (!liveLocation) {
        try {
          const ctrl = new AbortController();
          const timer = setTimeout(() => ctrl.abort(), 1800);
          const locRes = await fetch(`${DELHIVERY_ORIGIN.endpoints.getLocation}?pincode=${cleanPin}`, {
            signal: ctrl.signal,
            headers: { Accept: "application/json" }
          });
          clearTimeout(timer);
          if (locRes.ok) {
            const locJson = await locRes.json();
            if (locJson?.data?.[0]) {
              liveLocation = locJson.data[0];
            }
          }
        } catch {
        }
      }
    }
    const result = calculateCourierRates({
      partners: db.courierPartners,
      rule: db.shippingRule,
      pincode: cleanPin,
      city: city || liveLocation?.district || liveLocation?.city,
      weightGrams,
      subtotalAfterDiscountsPaise: subtotalPaise,
      isCod
    });
    if (liveDelhiveryServiceable === false) {
      result.serviceable = false;
      result.reason = `Delhivery One reports pincode ${cleanPin} is currently non-serviceable (NSZ).`;
      result.options = [];
    } else if (result.serviceable && (liveDelhiverySurfacePaise || liveDelhiveryExpressPaise)) {
      result.options = result.options.map((opt) => {
        if ((opt.code === "delhivery" || /delhivery/i.test(opt.name)) && opt.ratePaise > 0) {
          const isExpress = /air|express/i.test(opt.name);
          const override = isExpress ? liveDelhiveryExpressPaise : liveDelhiverySurfacePaise;
          return override ? { ...opt, ratePaise: override } : opt;
        }
        return opt;
      });
    }
    res.json({
      ...result,
      weightGrams,
      origin: DELHIVERY_ORIGIN,
      liveLocation,
      delhiveryLiveApiUsed: Boolean(liveDelhiverySurfacePaise || liveDelhiveryExpressPaise || liveDelhiveryServiceable !== null)
    });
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
  app2.post("/api/v1/checkout/start", (req, res) => {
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
    persistDb();
    emitRealtime("stock.changed", "public", { reason: "checkout_reserved" });
    const body = { ok: true, reservationId, expiresAt };
    if (idempKey) idempotencyStore.set(idempKey, { status: 200, body, createdAt: Date.now() });
    res.json(body);
  });
  app2.post("/api/v1/checkout/confirm", async (req, res) => {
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
      giftMessage,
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
    let customer = customerId && db.customers.find((c) => c.id === customerId) || uid && db.customers.find((c) => c.uid === uid) || db.customers.find((c) => c.phone === normalizedPhone);
    if (!customer) {
      customer = {
        id: `cust-${Date.now()}`,
        uid: uid || void 0,
        name: customerName || address.name || "Customer",
        phone: normalizedPhone,
        email: customerEmail || "",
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
        notes: "",
        city: address.city,
        pincode: address.pincode,
        createdAt: (/* @__PURE__ */ new Date()).toISOString()
      };
      db.customers.unshift(customer);
    } else {
      if (uid) customer.uid = uid;
      if (customerEmail) customer.email = customerEmail;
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
      selectedShippingPaise,
      pincode: address.pincode,
      city: address.city,
      isCod: false,
      stateCode: address.state || "Tamil Nadu",
      roundOffTotal: db.settings.roundOffTotal
    });
    const resv = reservationId ? db.stockReservations.find((r) => r.id === reservationId && r.status === "active") : void 0;
    const orderItems = [];
    const orderSeq = 1046 + db.orders.length;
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
        db.stockMovements.unshift({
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
        });
      }
      syncVariantStockFromBatches(variant.id);
      if (line.subscribeDays) {
        db.subscriptions.unshift({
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
        });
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
    const insideMaduraiOrder = isMaduraiPincode(address.pincode, address.city);
    const zoneMetaOrder = classifyDelhiveryZone(address.pincode, address.city);
    const newOrder = {
      id: orderId,
      orderNumber,
      invoiceNumber,
      customerId: customer.id,
      uid: uid || customer.uid,
      customerName: customer.name,
      customerEmail: customerEmail || customer.email || "",
      customerPhone: customer.phone,
      address: { ...address, customerId: customer.id, id: address.id || `addr-${Date.now()}` },
      isInsideMadurai: insideMaduraiOrder,
      delhiveryZone: zoneMetaOrder.zoneLabel,
      status: "confirmed",
      paymentStatus: "none",
      paymentMethod: "direct",
      subtotalPaise: breakdown.subtotalPaise,
      comboDiscountPaise: breakdown.comboDiscountPaise,
      couponDiscountPaise: breakdown.couponDiscountPaise,
      walletUsedPaise: breakdown.walletUsedPaise,
      pointsUsed: breakdown.pointsUsed,
      pointsDiscountPaise: breakdown.pointsDiscountPaise,
      shippingPaise: breakdown.shippingPaise,
      codFeePaise: 0,
      taxableValuePaise: breakdown.taxableValuePaise,
      taxPaise: breakdown.taxPaise,
      roundOffPaise: breakdown.roundOffPaise,
      totalPaise: breakdown.totalPaise,
      couponCode: breakdown.appliedCouponCode,
      source: "website",
      utmSource: utmSource || "direct",
      utmCampaign: utmCampaign || void 0,
      giftMessage: giftMessage || void 0,
      notes: giftMessage ? `Gift note: ${giftMessage}` : "",
      courierName: insideMaduraiOrder ? "Madurai Local Mill Delivery (FREE)" : selectedCourierName || "Delhivery Surface (Business Rate)",
      packingChecklist: { rightItems: false, leakProofSeal: false, packingPhotoUrl: "", invoiceInside: false },
      items: orderItems,
      events: [
        { id: `ev-${Date.now()}-1`, type: "placed", message: "Order placed directly on storefront", actor: "customer", actorName: customer.name, createdAt: nowIso },
        { id: `ev-${Date.now()}-2`, type: "confirmed", message: "Order confirmed & queued for fresh packing", actor: "system", actorName: "Aura Mill", createdAt: nowIso }
      ],
      placedAt: nowIso,
      updatedAt: nowIso
    };
    db.orders.unshift(newOrder);
    db.notifications.unshift({
      id: `not-${Date.now()}`,
      group: "Orders",
      title: `New Order ${orderNumber} (${formatINR(newOrder.totalPaise)})`,
      body: `${customer.name} \xB7 ${orderItems.map((i) => `${i.qty}x ${i.sizeLabel}`).join(", ")}`,
      link: "/admin/orders",
      read: false,
      whatsappEnabled: true,
      createdAt: nowIso
    });
    await persistDbNow();
    emitRealtime("order.created", "admin", newOrder);
    emitRealtime("stock.changed", "public", { reason: "order_confirmed", orderNumber });
    emitRealtime("notification.new", "admin", db.notifications[0]);
    const body = { ok: true, order: newOrder, earnedPoints, customer };
    if (idempKey) idempotencyStore.set(idempKey, { status: 200, body, createdAt: Date.now() });
    res.json(body);
  });
  app2.get("/api/v1/orders/:number/track", (req, res) => {
    const orderNum = req.params.number.trim().toUpperCase();
    const phone = String(req.query.phone || "").trim();
    const order = db.orders.find((o) => o.orderNumber.toUpperCase() === orderNum);
    if (!order) {
      res.status(404).json({ code: "NOT_FOUND", message: `Order ${orderNum} not found.` });
      return;
    }
    if (phone) {
      const normalized = normalizeIndianPhone(phone);
      if (normalized && order.customerPhone !== normalized && !order.customerPhone.endsWith(phone.slice(-4))) {
        res.status(403).json({ code: "PHONE_MISMATCH", message: "Phone number does not match this order." });
        return;
      }
    }
    res.json({ order });
  });
  app2.get("/api/v1/orders/:id/invoice", (req, res) => {
    const order = db.orders.find((o) => o.id === req.params.id || o.orderNumber === req.params.id);
    if (!order) {
      res.status(404).send("Invoice not found");
      return;
    }
    res.setHeader("Content-Type", "text/html; charset=utf-8");
    res.send(`<!doctype html><html><head><title>Tax Invoice ${order.invoiceNumber}</title>
      <style>body{font-family:system-ui,sans-serif;max-width:780px;margin:32px auto;padding:24px;color:#1D1B16}
      .hdr{display:flex;justify-content:space-between;border-bottom:2px solid #1F4D36;padding-bottom:16px}
      table{width:100%;border-collapse:collapse;margin-top:20px}th,td{border:1px solid #ddd;padding:10px;text-align:left}
      th{background:#FFF6DE}</style></head>
      <body>
        <div class="hdr">
          <div><h2>${db.settings.businessName}</h2><p>${db.settings.address}</p><p>GSTIN: ${db.settings.gstin} \xB7 FSSAI: ${db.settings.fssaiNumber}</p></div>
          <div style="text-align:right"><h3>TAX INVOICE</h3><p><strong>${order.invoiceNumber}</strong></p><p>Order: ${order.orderNumber}</p><p>Date: ${new Date(order.placedAt).toLocaleDateString("en-IN")}</p></div>
        </div>
        <p style="margin-top:16px"><strong>Billed & Shipped To:</strong> ${order.customerName} (${order.customerPhone})<br/>
        ${order.address.line1}, ${order.address.city}, ${order.address.state} - ${order.address.pincode}</p>
        <table>
          <thead><tr><th>Item</th><th>HSN</th><th>Batch</th><th>Qty</th><th>Rate</th><th>GST %</th><th>Amount</th></tr></thead>
          <tbody>
            ${order.items.map((i) => `<tr><td>${i.nameEn} (${i.sizeLabel})</td><td>${i.hsnCode}</td><td>${i.batchNumber}</td><td>${i.qty}</td><td>${formatINR(i.unitPricePaise)}</td><td>${i.gstPercent}%</td><td>${formatINR(i.unitPricePaise * i.qty)}</td></tr>`).join("")}
          </tbody>
        </table>
        <div style="margin-top:20px;text-align:right">
          <p>Subtotal: ${formatINR(order.subtotalPaise)}</p>
          ${order.couponDiscountPaise > 0 ? `<p>Discount: -${formatINR(order.couponDiscountPaise)}</p>` : ""}
          <p>Shipping: ${order.shippingPaise === 0 ? "FREE" : formatINR(order.shippingPaise)}</p>
          <p>Taxable Value: ${formatINR(order.taxableValuePaise)} | GST Included: ${formatINR(order.taxPaise)}</p>
          <h2>Total: ${formatINR(order.totalPaise)}</h2>
        </div>
        <p style="margin-top:24px;font-size:12px;color:#555">System-generated GST invoice \xB7 ${db.settings.legalName}</p>
        <button onclick="window.print()">Print / Save PDF</button>
      </body></html>`);
  });
  app2.post("/api/v1/orders/:id/cancel", (req, res) => {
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
    persistDb();
    emitRealtime("order.status_changed", "admin", order);
    emitRealtime("order.status_changed", `order:${order.orderNumber}`, order);
    emitRealtime("stock.changed", "public", { reason: "order_cancelled" });
    res.json({ ok: true, order });
  });
  app2.get("/api/v1/customers/:id/account", (req, res) => {
    const customer = db.customers.find((c) => c.id === req.params.id);
    if (!customer) {
      res.json({ customer: null, orders: [], addresses: [], subscriptions: [], claims: [] });
      return;
    }
    const orders = db.orders.filter((o) => o.customerId === customer.id || o.customerPhone === customer.phone);
    const addresses = db.addresses.filter((a) => a.customerId === customer.id);
    const subscriptions = db.subscriptions.filter((s) => s.customerId === customer.id);
    const claims = db.claims.filter((c) => c.customerId === customer.id);
    res.json({ customer, orders, addresses, subscriptions, claims });
  });
  app2.post("/api/v1/customers/:id/addresses", (req, res) => {
    const addr = {
      id: `addr-${Date.now()}`,
      customerId: req.params.id,
      name: req.body.name,
      phone: req.body.phone,
      line1: req.body.line1,
      line2: req.body.line2 || "",
      landmark: req.body.landmark || "",
      city: req.body.city,
      state: req.body.state || "Tamil Nadu",
      pincode: req.body.pincode,
      isDefault: Boolean(req.body.isDefault)
    };
    if (addr.isDefault) {
      db.addresses.filter((a) => a.customerId === req.params.id).forEach((a) => a.isDefault = false);
    }
    db.addresses.unshift(addr);
    persistDb();
    res.json({ ok: true, address: addr });
  });
  app2.post("/api/v1/customers/:id/redeem", (req, res) => {
    const customer = db.customers.find((c) => c.id === req.params.id);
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
    persistDb();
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
  app2.post("/api/v1/orders/:id/claims", (req, res) => {
    const order = db.orders.find((o) => o.id === req.params.id || o.orderNumber === req.params.id);
    if (!order) {
      res.status(404).json({ code: "NOT_FOUND", message: "Order not found" });
      return;
    }
    const claim = {
      id: `clm-${Date.now()}`,
      orderId: order.id,
      orderNumber: order.orderNumber,
      customerId: order.customerId,
      customerName: order.customerName,
      customerPhone: order.customerPhone,
      type: req.body.type || "leak",
      description: req.body.description || "Leakage or bottle damage reported",
      photos: req.body.photos?.length ? req.body.photos : [IMAGES.groundnut],
      batchNumber: order.items[0]?.batchNumber,
      status: "open",
      courierClaimStatus: "raised",
      createdAt: (/* @__PURE__ */ new Date()).toISOString()
    };
    db.claims.unshift(claim);
    db.notifications.unshift({
      id: `not-${Date.now()}`,
      group: "Customers",
      title: `New Claim on ${order.orderNumber}`,
      body: claim.description,
      link: "/admin/claims",
      read: false,
      whatsappEnabled: true,
      createdAt: claim.createdAt
    });
    persistDb();
    emitRealtime("claim.new", "admin", claim);
    emitRealtime("notification.new", "admin", db.notifications[0]);
    res.json({ ok: true, claim });
  });
  app2.get("/api/v1/admin/bootstrap", async (req, res) => {
    const forceFresh = req.query.fresh === "1" || req.query.fresh === "true";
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
  app2.get("/api/v1/admin/customers", requireRole("customers"), (req, res) => {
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
  app2.patch("/api/v1/admin/orders/:id/status", requireRole("orders"), (req, res) => {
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
    persistDb();
    emitRealtime("order.status_changed", "admin", order);
    emitRealtime("order.status_changed", `order:${order.orderNumber}`, order);
    res.json({ ok: true, order });
  });
  app2.patch("/api/v1/admin/orders/bulk-status", requireRole("orders"), (req, res) => {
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
    persistDb();
    emitRealtime("order.status_changed", "admin", { bulk: true, updatedCount });
    res.json({ ok: true, updatedCount });
  });
  app2.post("/api/v1/admin/orders/manual", requireRole("orders"), async (req, res) => {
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
      pincode: addr.pincode,
      city: addr.city,
      isCod: false,
      stateCode: state || "Tamil Nadu",
      roundOffTotal: db.settings.roundOffTotal
    });
    const orderSeq = 1046 + db.orders.length;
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
    const insideMaduraiManual = isMaduraiPincode(addr.pincode, addr.city);
    const zoneMetaManual = classifyDelhiveryZone(addr.pincode, addr.city);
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
      isInsideMadurai: insideMaduraiManual,
      delhiveryZone: zoneMetaManual.zoneLabel,
      status: "confirmed",
      paymentStatus: "none",
      paymentMethod: "direct",
      subtotalPaise: breakdown.subtotalPaise,
      comboDiscountPaise: breakdown.comboDiscountPaise,
      couponDiscountPaise: 0,
      walletUsedPaise: 0,
      pointsUsed: 0,
      pointsDiscountPaise: 0,
      shippingPaise: breakdown.shippingPaise,
      codFeePaise: 0,
      taxableValuePaise: breakdown.taxableValuePaise,
      taxPaise: breakdown.taxPaise,
      roundOffPaise: breakdown.roundOffPaise,
      totalPaise: breakdown.totalPaise,
      source,
      courierName: insideMaduraiManual ? "Madurai Local Mill Delivery (FREE)" : "Delhivery Surface (Business Rate)",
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
  app2.post("/api/v1/admin/shipping/create", requireRole("shipping"), async (req, res) => {
    const staff = getStaffFromReq(req);
    const { orderId, courierCode, weightGrams, boxSize, shippingMode = "Surface", waybill: preferredWaybill } = req.body;
    const order = db.orders.find((o) => o.id === orderId);
    if (!order) {
      res.status(404).json({ code: "NOT_FOUND", message: "Order not found" });
      return;
    }
    const partner = db.courierPartners.find((c) => c.code === courierCode) || db.courierPartners[0];
    const safeWeight = Number(weightGrams || 1060);
    const delhiveryQuote = calculateDelhiveryQuote({
      pincode: order.address.pincode,
      city: order.address.city,
      weightGrams: safeWeight,
      subtotalPaise: order.totalPaise,
      isCod: false
    });
    const computedShippingCost = delhiveryQuote.isInsideMadurai ? 0 : partner.code === "delhivery" ? shippingMode === "Express" ? delhiveryQuote.expressTotalPaise : delhiveryQuote.surfaceTotalPaise : partner.code === "dtdc" ? delhiveryQuote.expressTotalPaise : partner.baseRatePaise;
    let awb = String(preferredWaybill || "").trim();
    let delhiveryManifestInfo = null;
    if (!delhiveryQuote.isInsideMadurai && partner.code === "delhivery") {
      try {
        const manifestRes = await createDelhiveryShipment({
          order,
          settings: db.settings,
          weightGrams: safeWeight,
          boxSize: boxSize || "12x12x28 cm",
          shippingMode,
          waybill: awb || void 0
        });
        delhiveryManifestInfo = {
          source: manifestRes.source,
          uploadWbn: manifestRes.uploadWbn,
          remarks: manifestRes.remarks
        };
        if (manifestRes.source === "delhivery_live") {
          if (!manifestRes.ok || !manifestRes.waybill) {
            res.status(400).json({
              code: "DELHIVERY_MANIFEST_FAILED",
              message: manifestRes.remarks || "Delhivery One rejected shipment manifestation.",
              raw: manifestRes.raw
            });
            return;
          }
          awb = manifestRes.waybill;
        }
      } catch (err) {
        res.status(502).json({
          code: "DELHIVERY_API_ERROR",
          message: err instanceof Error ? err.message : "Failed to connect to Delhivery One CMU API."
        });
        return;
      }
    }
    if (!awb) {
      awb = `${partner.code.slice(0, 2).toUpperCase()}${Math.floor(1e7 + Math.random() * 89999999)}`;
    }
    const nowIso = (/* @__PURE__ */ new Date()).toISOString();
    const shipment = {
      id: `ship-${Date.now()}`,
      orderId: order.id,
      orderNumber: order.orderNumber,
      customerName: order.customerName,
      customerPhone: order.customerPhone,
      pincode: order.address.pincode,
      courierCode: delhiveryQuote.isInsideMadurai ? "local" : partner.code,
      courierName: delhiveryQuote.isInsideMadurai ? "Madurai Local Mill Delivery (FREE)" : partner.code === "delhivery" ? `Delhivery ${shippingMode} (One B2C)` : partner.name,
      awb,
      labelUrl: !delhiveryQuote.isInsideMadurai && partner.code === "delhivery" ? `/api/v1/admin/shipping/delhivery/packing-slip/${encodeURIComponent(awb)}` : `/api/v1/orders/${order.id}/invoice`,
      status: "pickup_scheduled",
      weightGrams: safeWeight,
      boxSize: boxSize || "12x12x28 cm",
      shippingCostPaise: computedShippingCost,
      codAmountPaise: 0,
      attemptCount: 0,
      pickupDate: nowIso,
      lastUpdateAt: nowIso,
      daysInTransit: 0
    };
    db.shipments.unshift(shipment);
    order.status = "shipped";
    order.courierName = shipment.courierName;
    order.awbNumber = awb;
    order.trackingUrl = partner.code === "delhivery" ? `https://www.delhivery.com/track/package/${awb}` : `https://${partner.code}.track.in/${awb}`;
    order.updatedAt = nowIso;
    order.events.push({
      id: `ev-${Date.now()}`,
      type: "shipped",
      message: `Shipment created via ${shipment.courierName} (AWB: ${awb})${delhiveryManifestInfo?.source === "delhivery_live" ? " \xB7 Manifested on Delhivery One" : ""}`,
      actor: "staff",
      actorName: staff.name,
      createdAt: nowIso
    });
    writeAudit(staff, "CREATE_SHIPMENT", "Shipment", awb, "packed", `shipped (${shipment.courierName})`, req);
    persistDb();
    emitRealtime("shipment.updated", "admin", shipment);
    emitRealtime("order.status_changed", `order:${order.orderNumber}`, order);
    res.json({ ok: true, shipment, order, delhivery: delhiveryManifestInfo });
  });
  app2.post("/api/v1/admin/shipping/couriers/:id/toggle", requireRole("shipping"), (req, res) => {
    const partner = db.courierPartners.find((c) => c.id === req.params.id);
    if (!partner) {
      res.status(404).json({ code: "NOT_FOUND", message: "Courier not found" });
      return;
    }
    partner.isActive = !partner.isActive;
    persistDb();
    res.json({ ok: true, courierPartners: db.courierPartners });
  });
  app2.post("/api/v1/admin/shipping/shipments/:id/action", requireRole("shipping"), (req, res) => {
    const staff = getStaffFromReq(req);
    const ship = db.shipments.find((s) => s.id === req.params.id);
    if (!ship) {
      res.status(404).json({ code: "NOT_FOUND", message: "Shipment not found" });
      return;
    }
    const action = req.body.action;
    const order = db.orders.find((o) => o.id === ship.orderId);
    const nowIso = (/* @__PURE__ */ new Date()).toISOString();
    if (action === "reattempt") {
      ship.status = "out_for_delivery";
      ship.attemptCount += 1;
      if (order) {
        order.status = "out_for_delivery";
        order.events.push({ id: `ev-${Date.now()}`, type: "out_for_delivery", message: "Re-attempt scheduled with courier", actor: "staff", actorName: staff.name, createdAt: nowIso });
      }
    } else if (action === "rto_received") {
      ship.status = "rto_received";
      if (!ship.rtoRestored && order) {
        ship.rtoRestored = true;
        order.status = "rto_received";
        for (const item of order.items) {
          const b = db.batches.find((bt) => bt.id === item.batchId);
          if (b) {
            b.qtyAvailable += item.qty;
            b.status = "active";
          }
          syncVariantStockFromBatches(item.variantId);
        }
        order.events.push({ id: `ev-${Date.now()}`, type: "rto_received", message: "RTO parcel inspected & stock restored", actor: "staff", actorName: staff.name, createdAt: nowIso });
        emitRealtime("stock.changed", "public", { reason: "rto_restored" });
      }
    } else if (action === "deliver") {
      ship.status = "delivered";
      if (order) {
        order.status = "delivered";
        order.events.push({ id: `ev-${Date.now()}`, type: "delivered", message: "Delivered to customer", actor: "courier", actorName: ship.courierName, createdAt: nowIso });
      }
    }
    ship.lastUpdateAt = nowIso;
    persistDb();
    emitRealtime("shipment.updated", "admin", ship);
    if (order) emitRealtime("order.status_changed", `order:${order.orderNumber}`, order);
    res.json({ ok: true, shipment: ship, order });
  });
  app2.put("/api/v1/admin/shipping/rules", requireRole("shipping"), (req, res) => {
    const staff = getStaffFromReq(req);
    const body = req.body;
    db.shippingRule = {
      ...db.shippingRule,
      freeAbovePaise: Number(body.freeAbovePaise ?? db.shippingRule.freeAbovePaise),
      flatLocalPaise: Number(body.flatLocalPaise ?? db.shippingRule.flatLocalPaise),
      flatNationalPaise: Number(body.flatNationalPaise ?? db.shippingRule.flatNationalPaise),
      codEnabled: typeof body.codEnabled === "boolean" ? body.codEnabled : db.shippingRule.codEnabled,
      codFeePaise: Number(body.codFeePaise ?? db.shippingRule.codFeePaise),
      codMaxOrderPaise: Number(body.codMaxOrderPaise ?? db.shippingRule.codMaxOrderPaise),
      codAllowedPincodePrefixes: Array.isArray(body.codAllowedPincodePrefixes) ? body.codAllowedPincodePrefixes : db.shippingRule.codAllowedPincodePrefixes,
      blockedPincodes: Array.isArray(body.blockedPincodes) ? body.blockedPincodes : db.shippingRule.blockedPincodes,
      selectionStrategy: body.selectionStrategy || db.shippingRule.selectionStrategy
    };
    writeAudit(staff, "UPDATE_SHIPPING_RULES", "ShippingRule", "global", "-", `Free>${formatINR(db.shippingRule.freeAbovePaise)}`, req);
    persistDb();
    res.json({ ok: true, shippingRule: db.shippingRule });
  });
  app2.post("/api/v1/admin/shipping/test-rates", requireRole("shipping"), async (req, res) => {
    const { pincode = "600001", weightGrams = 1e3, subtotalPaise = 5e4, isCod = false } = req.body;
    const cleanPin = String(pincode).trim();
    const safeWeight = Number(weightGrams || 1e3);
    const result = calculateCourierRates({
      partners: db.courierPartners,
      rule: db.shippingRule,
      pincode: cleanPin,
      weightGrams: safeWeight,
      subtotalAfterDiscountsPaise: Number(subtotalPaise || 0),
      isCod: Boolean(isCod)
    });
    let liveKinkoSurface = null;
    let liveKinkoExpress = null;
    let liveTat = null;
    if (!isMaduraiPincode(cleanPin) && getDelhiveryConfig().isConfigured) {
      [liveKinkoSurface, liveKinkoExpress, liveTat] = await Promise.all([
        fetchDelhiveryShippingCharges({ destinationPin: cleanPin, weightGrams: safeWeight, mode: "Surface" }).catch(() => null),
        fetchDelhiveryShippingCharges({ destinationPin: cleanPin, weightGrams: safeWeight, mode: "Express" }).catch(() => null),
        fetchDelhiveryExpectedTat({ destinationPin: cleanPin, mode: "Surface" }).catch(() => null)
      ]);
    }
    res.json({ ok: true, ...result, liveKinkoSurface, liveKinkoExpress, liveTat });
  });
  app2.get("/api/v1/admin/shipping/delhivery/config", requireRole("shipping"), (_req, res) => {
    const cfg = getDelhiveryConfig();
    res.json({
      ok: true,
      env: cfg.env,
      baseUrl: cfg.baseUrl,
      clientName: cfg.clientName,
      warehouseName: cfg.warehouseName,
      isConfigured: cfg.isConfigured,
      originPincode: DELHIVERY_ORIGIN.pincode,
      webhookPath: "/api/v1/webhooks/delhivery",
      endpoints: [
        { name: "Pincode Serviceability", method: "GET", path: "/c/api/pin-codes/json/" },
        { name: "Expected TAT", method: "GET", path: "/api/dc/expected_tat" },
        { name: "Shipping Cost (Kinko)", method: "GET", path: "/api/kinko/v1/invoice/charges/.json" },
        { name: "Fetch Waybills (AWB)", method: "GET", path: "/waybill/api/bulk/json/" },
        { name: "Shipment Manifest (CMU)", method: "POST", path: "/api/cmu/create.json" },
        { name: "Packing Slip / Label", method: "GET", path: "/api/p/packing_slip" },
        { name: "Pickup Request", method: "POST", path: "/fm/request/new/" },
        { name: "Shipment Tracking", method: "GET", path: "/api/v1/packages/json/" },
        { name: "Edit / Cancel Shipment", method: "POST", path: "/api/p/edit" },
        { name: "NDR Re-Attempt / Update", method: "POST", path: "/api/p/update" },
        { name: "Client Warehouse Sync", method: "POST", path: "/api/backend/clientwarehouse/create/" }
      ]
    });
  });
  app2.post("/api/v1/admin/shipping/delhivery/waybills", requireRole("shipping"), async (req, res) => {
    const count = Number(req.body?.count || 5);
    try {
      const result = await fetchDelhiveryWaybills(count);
      res.status(result.ok ? 200 : 400).json(result);
    } catch (err) {
      res.status(502).json({ ok: false, message: err instanceof Error ? err.message : "Waybill fetch failed" });
    }
  });
  app2.post("/api/v1/admin/shipping/delhivery/pickup", requireRole("shipping"), async (req, res) => {
    const staff = getStaffFromReq(req);
    const { pickupLocation, pickupDate, pickupTime, expectedPackageCount } = req.body;
    const safeDate = pickupDate || (/* @__PURE__ */ new Date()).toISOString().slice(0, 10);
    const safeTime = pickupTime || "16:00:00";
    const safeCount = Math.max(1, Number(expectedPackageCount || 1));
    try {
      const result = await createDelhiveryPickupRequest({
        pickup_location: pickupLocation || getDelhiveryConfig().warehouseName,
        pickup_date: safeDate,
        pickup_time: safeTime,
        expected_package_count: safeCount
      });
      writeAudit(staff, "DELHIVERY_PICKUP_REQUEST", "Pickup", `${safeDate} ${safeTime}`, "-", result.message, req);
      persistDb();
      res.status(result.ok ? 200 : 400).json(result);
    } catch (err) {
      res.status(502).json({ ok: false, message: err instanceof Error ? err.message : "Pickup request failed" });
    }
  });
  app2.post("/api/v1/admin/shipping/delhivery/warehouse", requireRole("shipping"), async (req, res) => {
    const staff = getStaffFromReq(req);
    const { mode = "create", name, phone, email, address, city, pin } = req.body;
    const payload = buildDelhiveryWarehousePayload(db.settings, { name, phone, email, address, city, pin });
    try {
      const result = await registerOrUpdateDelhiveryWarehouse(payload, mode === "edit" ? "edit" : "create");
      writeAudit(staff, "DELHIVERY_WAREHOUSE_SYNC", "Warehouse", payload.name, "-", result.message, req);
      persistDb();
      res.status(result.ok ? 200 : 400).json({ ...result, payload });
    } catch (err) {
      res.status(502).json({ ok: false, message: err instanceof Error ? err.message : "Warehouse sync failed" });
    }
  });
  app2.post("/api/v1/admin/shipping/delhivery/track", requireRole("shipping"), async (req, res) => {
    const waybills = Array.isArray(req.body?.waybills) ? req.body.waybills : req.body?.waybill ? [String(req.body.waybill)] : db.shipments.filter((s) => s.courierCode === "delhivery" && s.status !== "delivered").map((s) => s.awb);
    try {
      const tracked = await trackDelhiveryShipments(waybills);
      if (tracked.ok && tracked.results.length > 0) {
        const nowIso = (/* @__PURE__ */ new Date()).toISOString();
        for (const tr of tracked.results) {
          const ship = db.shipments.find((s) => s.awb === tr.waybill);
          const order = db.orders.find((o) => o.awbNumber === tr.waybill || ship && o.id === ship.orderId);
          if (ship) {
            ship.status = tr.mappedShipmentStatus;
            ship.lastUpdateAt = nowIso;
          }
          if (order && order.status !== tr.mappedOrderStatus) {
            order.status = tr.mappedOrderStatus;
            order.updatedAt = nowIso;
            order.events.push({
              id: `ev-${Date.now()}-${Math.floor(Math.random() * 999)}`,
              type: tr.mappedOrderStatus,
              message: `Delhivery Sync: ${tr.currentStatus}${tr.location ? ` (${tr.location})` : ""}`,
              actor: "courier",
              actorName: "Delhivery One API",
              createdAt: nowIso
            });
          }
        }
        persistDb();
      }
      res.status(tracked.ok ? 200 : 400).json(tracked);
    } catch (err) {
      res.status(502).json({ ok: false, message: err instanceof Error ? err.message : "Tracking fetch failed" });
    }
  });
  app2.get("/api/v1/admin/shipping/delhivery/packing-slip/:awb", requireRole("shipping"), async (req, res) => {
    const awb = String(req.params.awb || "").trim();
    const format = String(req.query.format || "html");
    const ship = db.shipments.find((s) => s.awb === awb);
    const order = db.orders.find((o) => o.awbNumber === awb || ship && o.id === ship.orderId);
    if (getDelhiveryConfig().isConfigured && format === "json") {
      try {
        const slip = await fetchDelhiveryPackingSlip({ waybill: awb, pdf: true, pdfSize: "4R" });
        res.json(slip);
        return;
      } catch (err) {
        res.status(502).json({ ok: false, message: err instanceof Error ? err.message : "Packing slip fetch failed" });
        return;
      }
    }
    if (!order && !ship) {
      res.status(404).send("Shipment / AWB not found");
      return;
    }
    const html = `<!doctype html><html><head><meta charset="utf-8"/><title>Delhivery Shipping Label \u2014 ${awb}</title>
      <style>
        body { font-family: system-ui, -apple-system, sans-serif; background: #f8f5ee; padding: 24px; color: #1d1b16; }
        .label { width: 420px; margin: 0 auto; background: #fff; border: 2px solid #1d1b16; padding: 16px; }
        .row { display: flex; justify-content: space-between; align-items: center; border-bottom: 1px solid #1d1b16; padding-bottom: 8px; margin-bottom: 10px; }
        .awb { font-family: monospace; font-size: 20px; font-weight: 800; letter-spacing: 2px; text-align: center; padding: 10px; border: 1px dashed #1d1b16; margin: 10px 0; }
        .sec { margin-bottom: 10px; font-size: 12px; line-height: 1.45; }
        .title { font-size: 10px; font-weight: 700; text-transform: uppercase; letter-spacing: 0.08em; color: #555; }
        table { width: 100%; border-collapse: collapse; font-size: 11px; margin-top: 6px; }
        th, td { border: 1px solid #ccc; padding: 4px 6px; text-align: left; }
        @media print { body { background: #fff; padding: 0; } .no-print { display: none; } }
      </style></head><body>
      <div class="label">
        <div class="row">
          <div><strong>DELHIVERY ONE B2C</strong><div style="font-size:11px">PREPAID \xB7 SURFACE</div></div>
          <div style="text-align:right"><strong>${db.settings.businessName}</strong><div style="font-size:11px">PIN ${DELHIVERY_ORIGIN.pincode}</div></div>
        </div>
        <div class="awb">AWB: ${awb}</div>
        <div class="sec">
          <div class="title">Ship To (Consignee)</div>
          <strong>${order?.address.name || ship?.customerName || ""}</strong><br/>
          ${order ? [order.address.line1, order.address.line2, order.address.landmark].filter(Boolean).join(", ") : ""}<br/>
          ${order ? `${order.address.city}, ${order.address.state} \u2014 <strong>${order.address.pincode}</strong>` : `PIN: ${ship?.pincode || ""}`}<br/>
          Phone: ${order?.customerPhone || ship?.customerPhone || ""}
        </div>
        <div class="sec">
          <div class="title">Order &amp; Parcel Details</div>
          Order: <strong>${order?.orderNumber || ship?.orderNumber || ""}</strong> \xB7 Invoice: ${order?.invoiceNumber || "-"}<br/>
          Weight: <strong>${ship?.weightGrams || 1060}g</strong> \xB7 Box: ${ship?.boxSize || "12x12x28 cm"} \xB7 GSTIN: ${db.settings.gstin}
        </div>
        ${order ? `<table><thead><tr><th>Item</th><th>HSN</th><th>Qty</th><th>Amount</th></tr></thead><tbody>${order.items.map(
      (it) => `<tr><td>${it.nameEn} (${it.sizeLabel})</td><td>${it.hsnCode}</td><td>${it.qty}</td><td>${formatINR(it.unitPricePaise * it.qty)}</td></tr>`
    ).join("")}</tbody></table>` : ""}
        <div class="sec" style="margin-top:10px;border-top:1px solid #1d1b16;padding-top:8px;">
          <div class="title">Return / Pickup Warehouse</div>
          ${db.settings.businessName}, ${db.settings.address} \xB7 Tel: ${db.settings.supportPhone}
        </div>
      </div>
      <div class="no-print" style="text-align:center;margin-top:14px;">
        <button onclick="window.print()" style="padding:8px 16px;font-weight:700;cursor:pointer;">Print 4\xD76 Label</button>
      </div>
    </body></html>`;
    res.setHeader("Content-Type", "text/html; charset=utf-8");
    res.send(html);
  });
  app2.post("/api/v1/admin/shipping/delhivery/edit-cancel", requireRole("shipping"), async (req, res) => {
    const staff = getStaffFromReq(req);
    const { shipmentId, waybill, cancellation, name, phone, add, gm } = req.body;
    const ship = db.shipments.find((s) => shipmentId && s.id === shipmentId || waybill && s.awb === waybill);
    const targetAwb = waybill || ship?.awb || "";
    if (!targetAwb) {
      res.status(400).json({ ok: false, message: "Shipment ID or AWB is required." });
      return;
    }
    try {
      const apiRes = await editOrCancelDelhiveryShipment({
        waybill: targetAwb,
        cancellation: Boolean(cancellation),
        name,
        phone,
        add,
        gm
      });
      const order = db.orders.find((o) => o.awbNumber === targetAwb || ship && o.id === ship.orderId);
      const nowIso = (/* @__PURE__ */ new Date()).toISOString();
      if (cancellation) {
        if (ship) {
          ship.status = "rto";
          ship.failureReason = "Cancelled prior to pickup";
          ship.lastUpdateAt = nowIso;
        }
        if (order && order.status !== "delivered") {
          order.status = "cancelled";
          order.updatedAt = nowIso;
          order.events.push({
            id: `ev-${Date.now()}`,
            type: "cancelled",
            message: `Delhivery shipment ${targetAwb} cancelled by ${staff.name}`,
            actor: "staff",
            actorName: staff.name,
            createdAt: nowIso
          });
        }
      } else if (order) {
        if (name) order.address.name = name;
        if (phone) order.address.phone = phone;
        if (add) order.address.line1 = add;
        order.updatedAt = nowIso;
      }
      writeAudit(
        staff,
        cancellation ? "DELHIVERY_CANCEL_SHIPMENT" : "DELHIVERY_EDIT_SHIPMENT",
        "Shipment",
        targetAwb,
        "-",
        apiRes.message,
        req
      );
      persistDb();
      if (ship) emitRealtime("shipment.updated", "admin", ship);
      if (order) emitRealtime("order.status_changed", `order:${order.orderNumber}`, order);
      res.json({ ok: true, apiRes, shipment: ship, order });
    } catch (err) {
      res.status(502).json({ ok: false, message: err instanceof Error ? err.message : "Delhivery edit/cancel failed" });
    }
  });
  app2.post("/api/v1/admin/shipping/delhivery/ndr", requireRole("shipping"), async (req, res) => {
    const staff = getStaffFromReq(req);
    const { shipmentId, waybill, act, deferredDate, name, phone, add } = req.body;
    const ship = db.shipments.find((s) => shipmentId && s.id === shipmentId || waybill && s.awb === waybill);
    const targetAwb = waybill || ship?.awb || "";
    if (!targetAwb || !act) {
      res.status(400).json({ ok: false, message: "AWB and NDR action (RE-ATTEMPT | DEFER_DLV | EDIT_DETAILS) are required." });
      return;
    }
    try {
      const ndrRes = await submitDelhiveryNdrAction({
        waybill: targetAwb,
        act,
        deferred_date: deferredDate,
        name,
        phone,
        add
      });
      const order = db.orders.find((o) => o.awbNumber === targetAwb || ship && o.id === ship.orderId);
      const nowIso = (/* @__PURE__ */ new Date()).toISOString();
      if (ship) {
        if (act === "RE-ATTEMPT") {
          ship.status = "out_for_delivery";
          ship.attemptCount += 1;
        }
        ship.lastUpdateAt = nowIso;
      }
      if (order) {
        if (act === "EDIT_DETAILS") {
          if (name) order.address.name = name;
          if (phone) order.address.phone = phone;
          if (add) order.address.line1 = add;
        }
        order.events.push({
          id: `ev-${Date.now()}`,
          type: "ndr_update",
          message: `Delhivery NDR (${act}) submitted for AWB ${targetAwb}${deferredDate ? ` \xB7 Deferred to ${deferredDate}` : ""}`,
          actor: "staff",
          actorName: staff.name,
          createdAt: nowIso
        });
        order.updatedAt = nowIso;
      }
      writeAudit(staff, "DELHIVERY_NDR_ACTION", "Shipment", targetAwb, "-", `${act}: ${ndrRes.message}`, req);
      persistDb();
      if (ship) emitRealtime("shipment.updated", "admin", ship);
      if (order) emitRealtime("order.status_changed", `order:${order.orderNumber}`, order);
      res.json({ ok: true, ndr: ndrRes, shipment: ship, order });
    } catch (err) {
      res.status(502).json({ ok: false, message: err instanceof Error ? err.message : "Delhivery NDR submission failed" });
    }
  });
  app2.post("/api/v1/admin/claims/:id/resolve", requireRole("claims"), (req, res) => {
    const staff = getStaffFromReq(req);
    const claim = db.claims.find((c) => c.id === req.params.id);
    if (!claim) {
      res.status(404).json({ code: "NOT_FOUND", message: "Claim not found" });
      return;
    }
    claim.status = req.body.status;
    claim.resolutionNote = req.body.note || "";
    writeAudit(staff, "RESOLVE_CLAIM", "Claim", claim.id, "open", claim.status, req);
    persistDb();
    res.json({ ok: true, claim });
  });
  app2.post("/api/v1/admin/tickets/:id/reply", requireRole("claims"), (req, res) => {
    const staff = getStaffFromReq(req);
    const tkt = db.tickets.find((t) => t.id === req.params.id);
    if (!tkt) {
      res.status(404).json({ code: "NOT_FOUND", message: "Ticket not found" });
      return;
    }
    tkt.messages.push({
      id: `tm-${Date.now()}`,
      sender: "staff",
      senderName: staff.name,
      text: req.body.text,
      createdAt: (/* @__PURE__ */ new Date()).toISOString()
    });
    if (req.body.status) tkt.status = req.body.status;
    persistDb();
    res.json({ ok: true, ticket: tkt });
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
    backupSqlDatabase(sqlDb, path3.join(BACKUP_DIR, fname));
    writeAudit(staff, "CREATE_BACKUP", "Backup", fname, "-", "SQL snapshot saved", req);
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
    try {
      saveAuraDatabaseToSql(sqlDb, db);
    } catch (e) {
      console.error("SQL mirror persist error:", e);
    }
    res.json({
      ok: true,
      supabase: status,
      sqlTables: await supabaseStorage.getTableStats() || getSqlTableStats(sqlDb)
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
      }
    } catch {
      socket.destroy();
    }
  });
  wss.on("connection", (ws, req) => {
    const url = new URL(req.url || "/", `http://localhost:${PORT}`);
    const lastEventId = Number(url.searchParams.get("lastEventId") || 0);
    const roomParam = url.searchParams.get("rooms") || "public";
    const meta = {
      ws,
      rooms: new Set(roomParam.split(",").map((r) => r.trim()).filter(Boolean))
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
          parsed.rooms.forEach((r) => meta.rooms.add(r));
        }
      } catch {
      }
    });
    ws.on("close", () => clients.delete(meta));
  });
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
  if (process.env.NODE_ENV === "production") {
    const distDir = path3.resolve(process.cwd(), "dist");
    app2.use(express.static(distDir));
    app2.get("*", (_req, res) => {
      res.sendFile(path3.join(distDir, "index.html"));
    });
    server.listen(PORT, "0.0.0.0", () => {
      console.log(`Aura Chekku Oil Mill server running at http://localhost:${PORT}`);
    });
  } else {
    server.listen(PORT, "0.0.0.0", () => {
      console.log(`Aura Chekku Oil Mill server running at http://localhost:${PORT}`);
    });
    const vitePromise = import("vite").then(
      ({ createServer: createViteServer }) => createViteServer({
        server: { middlewareMode: true, hmr: false },
        appType: "spa"
      })
    );
    app2.use(async (req, res, next) => {
      try {
        const vite = await vitePromise;
        vite.middlewares(req, res, next);
      } catch (err) {
        next(err);
      }
    });
  }
}
if (!IS_VERCEL && process.env.DISABLE_SERVER_AUTOSTART !== "true") {
  startServer();
}

// src/server/vercelEntry.ts
var app = createApiApp();
function handler(req, res) {
  if (req.url && !req.url.startsWith("/api")) {
    req.url = `/api${req.url.startsWith("/") ? "" : "/"}${req.url}`;
  }
  return app(req, res);
}
export {
  handler as default
};
