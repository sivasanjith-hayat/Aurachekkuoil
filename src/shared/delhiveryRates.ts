/**
 * Scraped Delhivery Business Shipment Rate Card & Madurai Free Delivery Engine
 * Source: https://www.delhivery.com/rate-calculator/business-shipment
 * Origin: Aura Chekku Oil Mill, 85 E Masi St, Kamarajar Salai, Madurai Main, TN 625001
 */

export const DELHIVERY_ORIGIN = {
  pincode: '625001',
  address: '85, E Masi St, Kamarajar Salai, Madurai Main, Madurai, Tamil Nadu 625001',
  city: 'Madurai',
  district: 'Madurai',
  state: 'Tamil Nadu',
  stateCode: 'TN',
  volumetricDivisor: 5000,
  gstPercent: 18,
  codMinPaise: 4000, // Flat ₹40
  codPercent: 2, // or 2% of COD value with Free next day remittance
  endpoints: {
    getLocation: 'https://ucp-app-gateway.delhivery.com/open/api/landing_page/get_location',
    pincodeServiceability: 'https://ucp-app-gateway.delhivery.com/open/api/landing_page/get_pincode_serviceability',
    expectedTat: 'https://ucp-app-gateway.delhivery.com/open/api/landing_page/expected_tat',
    publicPriceV2: 'https://thunderbolt-api.delhivery.com/public/v2/price',
  },
} as const;

export type DelhiveryZoneCode =
  | 'madurai_local'
  | 'zone_b_regional'
  | 'zone_cd_national'
  | 'zone_e_special';

export interface DelhiveryWeightSlabRow {
  slabLabel: string;
  packageType: 'extra_small' | 'small' | 'medium' | 'large';
  maxWeightGrams: number;
  zoneBBaseInr: number;
  zoneBGstInr: number;
  zoneBTotalPaise: number;
  zoneCDBaseInr: number;
  zoneCDGstInr: number;
  zoneCDTotalPaise: number;
  zoneEBaseInr: number;
  zoneEGstInr: number;
  zoneETotalPaise: number;
  zoneEExpressTotalPaise: number;
}

/**
 * Verbatim scraped rate slabs from Delhivery Business Rate Calculator
 * Origin: 625001 (Madurai, Tamil Nadu)
 */
export const DELHIVERY_SCRAPED_RATE_CARD: DelhiveryWeightSlabRow[] = [
  {
    slabLabel: 'XS · Up to 500 g',
    packageType: 'extra_small',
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
    zoneEExpressTotalPaise: 19400,
  },
  {
    slabLabel: 'S · 501 g – 2 kg',
    packageType: 'small',
    maxWeightGrams: 2000,
    zoneBBaseInr: 109,
    zoneBGstInr: 19.62,
    zoneBTotalPaise: 12900,
    zoneCDBaseInr: 182,
    zoneCDGstInr: 32.76,
    zoneCDTotalPaise: 21500,
    zoneEBaseInr: 235,
    zoneEGstInr: 42.3,
    zoneETotalPaise: 27700,
    zoneEExpressTotalPaise: 36100,
  },
  {
    slabLabel: 'M · 2.01 kg – 3 kg',
    packageType: 'medium',
    maxWeightGrams: 3000,
    zoneBBaseInr: 173,
    zoneBGstInr: 31.14,
    zoneBTotalPaise: 20400,
    zoneCDBaseInr: 273,
    zoneCDGstInr: 49.14,
    zoneCDTotalPaise: 32200,
    zoneEBaseInr: 361,
    zoneEGstInr: 64.98,
    zoneETotalPaise: 42600,
    zoneEExpressTotalPaise: 55300,
  },
  {
    slabLabel: 'M · 3.01 kg – 4 kg',
    packageType: 'medium',
    maxWeightGrams: 4000,
    zoneBBaseInr: 237,
    zoneBGstInr: 42.66,
    zoneBTotalPaise: 28000,
    zoneCDBaseInr: 364,
    zoneCDGstInr: 65.52,
    zoneCDTotalPaise: 43000,
    zoneEBaseInr: 487,
    zoneEGstInr: 87.66,
    zoneETotalPaise: 57500,
    zoneEExpressTotalPaise: 74700,
  },
  {
    slabLabel: 'M · 4.01 kg – 5 kg',
    packageType: 'medium',
    maxWeightGrams: 5000,
    zoneBBaseInr: 268,
    zoneBGstInr: 48.24,
    zoneBTotalPaise: 31600,
    zoneCDBaseInr: 395,
    zoneCDGstInr: 71.1,
    zoneCDTotalPaise: 46600,
    zoneEBaseInr: 540,
    zoneEGstInr: 97.2,
    zoneETotalPaise: 63700,
    zoneEExpressTotalPaise: 82800,
  },
  {
    slabLabel: 'L · 5.01 kg – 10 kg',
    packageType: 'large',
    maxWeightGrams: 10000,
    zoneBBaseInr: 319,
    zoneBGstInr: 57.42,
    zoneBTotalPaise: 37600,
    zoneCDBaseInr: 536,
    zoneCDGstInr: 96.48,
    zoneCDTotalPaise: 63200,
    zoneEBaseInr: 755,
    zoneEGstInr: 135.9,
    zoneETotalPaise: 89100,
    zoneEExpressTotalPaise: 115900,
  },
];

/**
 * Checks whether a pincode or city falls inside Madurai district.
 * Madurai postal index numbers span 625001–625999 (prefix "625").
 */
export function isMaduraiPincode(pincode?: string | null, city?: string | null): boolean {
  const cleanPin = String(pincode || '').trim();
  if (/^625\d{3}$/.test(cleanPin)) {
    return true;
  }
  const cleanCity = String(city || '').trim().toLowerCase();
  if (cleanCity === 'madurai' || cleanCity.startsWith('madurai ')) {
    // Only treat as Madurai if pincode is empty or also starts with 625
    if (!cleanPin || cleanPin.startsWith('625')) {
      return true;
    }
  }
  return false;
}

const SPECIAL_ZONE_E_PREFIXES_3 = ['744', '682'];
const SPECIAL_ZONE_E_PREFIXES_2 = ['17', '18', '19', '78', '79'];
const SOUTH_REGIONAL_PREFIXES_2 = [
  '60', '61', '62', '63', '64', '65', '66', '67', '68', '69', // Tamil Nadu, Puducherry, Kerala
  '56', '57', '58', '59', // Karnataka
  '51', '52', '53', // Andhra Pradesh
];

export interface DelhiveryZoneMeta {
  zoneCode: DelhiveryZoneCode;
  zoneLabel: string;
  regionExamples: string;
  surfaceTatDays: number;
  expressTatDays: number;
  deliveryWindowDays: [number, number];
}

export function classifyDelhiveryZone(pincode: string, city?: string): DelhiveryZoneMeta {
  const clean = String(pincode || '').trim();
  if (isMaduraiPincode(clean, city)) {
    return {
      zoneCode: 'madurai_local',
      zoneLabel: 'Zone A · Inside Madurai (Free Local Mill Delivery)',
      regionExamples: 'Madurai Main, Anna Nagar, KK Nagar, Thirunagar, Mattuthavani (625xxx)',
      surfaceTatDays: 1,
      expressTatDays: 1,
      deliveryWindowDays: [1, 1],
    };
  }

  const p3 = clean.slice(0, 3);
  const p2 = clean.slice(0, 2);

  if (SPECIAL_ZONE_E_PREFIXES_3.includes(p3) || SPECIAL_ZONE_E_PREFIXES_2.includes(p2)) {
    return {
      zoneCode: 'zone_e_special',
      zoneLabel: 'Zone E · North-East, J&K, Himachal & Islands',
      regionExamples: 'Guwahati, Srinagar, Shimla, Shillong, Port Blair',
      surfaceTatDays: 8,
      expressTatDays: 6,
      deliveryWindowDays: [8, 10],
    };
  }

  if (SOUTH_REGIONAL_PREFIXES_2.includes(p2)) {
    return {
      zoneCode: 'zone_b_regional',
      zoneLabel: 'Zone B · Tamil Nadu & South India Regional',
      regionExamples: 'Chennai, Coimbatore, Trichy, Salem, Tirunelveli, Bengaluru, Kochi',
      surfaceTatDays: 3,
      expressTatDays: 2,
      deliveryWindowDays: [3, 5],
    };
  }

  return {
    zoneCode: 'zone_cd_national',
    zoneLabel: 'Zone C/D · National Metro & Rest of India',
    regionExamples: 'Hyderabad, Mumbai, Delhi NCR, Pune, Kolkata, Ahmedabad, Jaipur',
    surfaceTatDays: 6,
    expressTatDays: 4,
    deliveryWindowDays: [5, 8],
  };
}

/**
 * Calculates Delhivery COD handling fee:
 * "+ Flat ₹40 or 2% of COD value with Free next day remittance"
 */
export function computeDelhiveryCodFeePaise(orderSubtotalPaise: number, isInsideMadurai = false): number {
  if (isInsideMadurai) return 0;
  const twoPercent = Math.round(Math.max(0, orderSubtotalPaise) * (DELHIVERY_ORIGIN.codPercent / 100));
  return Math.max(DELHIVERY_ORIGIN.codMinPaise, twoPercent);
}

export interface DelhiveryShipmentQuote {
  isInsideMadurai: boolean;
  zoneCode: DelhiveryZoneCode;
  zoneLabel: string;
  slabLabel: string;
  packageType: 'extra_small' | 'small' | 'medium' | 'large' | 'extra_large';
  chargeableWeightGrams: number;
  surfaceBasePaise: number;
  surfaceGstPaise: number;
  surfaceTotalPaise: number;
  surfaceTatDays: number;
  expressTotalPaise: number;
  expressTatDays: number;
  codFeePaise: number;
}

export function calculateDelhiveryQuote(params: {
  pincode: string;
  city?: string;
  weightGrams: number;
  subtotalPaise?: number;
  isCod?: boolean;
}): DelhiveryShipmentQuote {
  const { pincode, city, weightGrams, subtotalPaise = 0, isCod = false } = params;
  const safeWeight = Math.max(100, Math.ceil(weightGrams));
  const zoneMeta = classifyDelhiveryZone(pincode, city);

  if (zoneMeta.zoneCode === 'madurai_local') {
    return {
      isInsideMadurai: true,
      zoneCode: 'madurai_local',
      zoneLabel: zoneMeta.zoneLabel,
      slabLabel: 'Madurai Local Mill Van · Free Delivery',
      packageType: safeWeight <= 500 ? 'extra_small' : safeWeight <= 2000 ? 'small' : safeWeight <= 5000 ? 'medium' : 'large',
      chargeableWeightGrams: safeWeight,
      surfaceBasePaise: 0,
      surfaceGstPaise: 0,
      surfaceTotalPaise: 0,
      surfaceTatDays: 1,
      expressTotalPaise: 0,
      expressTatDays: 1,
      codFeePaise: 0,
    };
  }

  const matchedSlab =
    DELHIVERY_SCRAPED_RATE_CARD.find((s) => safeWeight <= s.maxWeightGrams) ||
    DELHIVERY_SCRAPED_RATE_CARD[DELHIVERY_SCRAPED_RATE_CARD.length - 1];

  const extraKgAbove10 = safeWeight > 10000 ? Math.ceil((safeWeight - 10000) / 1000) : 0;

  let surfaceTotalPaise = 0;
  let surfaceBasePaise = 0;
  let expressTotalPaise = 0;

  if (zoneMeta.zoneCode === 'zone_b_regional') {
    surfaceTotalPaise = matchedSlab.zoneBTotalPaise + extraKgAbove10 * 3200;
    surfaceBasePaise = Math.round(matchedSlab.zoneBBaseInr * 100) + extraKgAbove10 * 2712;
    expressTotalPaise = Math.round((surfaceTotalPaise * 1.3) / 100) * 100;
  } else if (zoneMeta.zoneCode === 'zone_cd_national') {
    surfaceTotalPaise = matchedSlab.zoneCDTotalPaise + extraKgAbove10 * 5000;
    surfaceBasePaise = Math.round(matchedSlab.zoneCDBaseInr * 100) + extraKgAbove10 * 4237;
    expressTotalPaise = Math.round((surfaceTotalPaise * 1.3) / 100) * 100;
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
    slabLabel: safeWeight > 10000 ? `XL · ${Math.ceil(safeWeight / 1000)} kg` : matchedSlab.slabLabel,
    packageType: safeWeight > 10000 ? 'extra_large' : matchedSlab.packageType,
    chargeableWeightGrams: safeWeight,
    surfaceBasePaise,
    surfaceGstPaise,
    surfaceTotalPaise,
    surfaceTatDays: zoneMeta.surfaceTatDays,
    expressTotalPaise,
    expressTatDays: zoneMeta.expressTatDays,
    codFeePaise,
  };
}
