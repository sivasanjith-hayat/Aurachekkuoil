import type { Order, Shipment, StoreSettings } from '../shared/types.ts';
import { DELHIVERY_ORIGIN } from '../shared/delhiveryRates.ts';

export type DelhiveryEnv = 'production' | 'staging';
export type DelhiveryShippingMode = 'Surface' | 'Express';
export type DelhiveryNdrAction = 'RE-ATTEMPT' | 'DEFER_DLV' | 'EDIT_DETAILS';

export interface DelhiveryConfig {
  token: string;
  env: DelhiveryEnv;
  baseUrl: string;
  clientName: string;
  warehouseName: string;
  webhookSecret: string;
  isConfigured: boolean;
}

export interface DelhiveryServiceabilityResult {
  pincode: string;
  serviceable: boolean;
  city: string;
  district: string;
  stateCode: string;
  prepaid: boolean;
  cod: boolean;
  pickup: boolean;
  repl: boolean;
  isOda: boolean;
  maxAmount: number;
  maxWeight: number;
  remarks: string;
  source: 'delhivery_live' | 'fallback_rate_card';
}

export interface DelhiveryExpectedTatResult {
  originPin: string;
  destinationPin: string;
  mode: DelhiveryShippingMode;
  expectedDeliveryDate: string;
  tatDays: number;
  source: 'delhivery_live' | 'fallback_rate_card';
}

export interface DelhiveryChargeQuote {
  originPin: string;
  destinationPin: string;
  mode: DelhiveryShippingMode;
  chargedWeightGrams: number;
  totalAmountPaise: number;
  grossAmountPaise: number;
  taxPaise: number;
  zone: string;
  source: 'delhivery_live' | 'fallback_rate_card';
  raw?: unknown;
}

export interface DelhiveryTrackingScan {
  status: string;
  statusType: string;
  location: string;
  instructions: string;
  timestamp: string;
}

export interface DelhiveryTrackingResult {
  waybill: string;
  orderNumber?: string;
  currentStatus: string;
  statusType: string;
  mappedShipmentStatus: Shipment['status'];
  mappedOrderStatus: Order['status'];
  location: string;
  expectedDeliveryDate?: string;
  instructions: string;
  scans: DelhiveryTrackingScan[];
  source: 'delhivery_live' | 'local_sql';
}

export interface DelhiveryWarehousePayload {
  name: string;
  registered_name: string;
  phone: string;
  email: string;
  address: string;
  city: string;
  pin: string;
  country: string;
  return_address: string;
  return_city: string;
  return_pin: string;
  return_state: string;
  return_country: string;
}

export interface DelhiveryPickupPayload {
  pickup_location: string;
  pickup_date: string; // YYYY-MM-DD
  pickup_time: string; // HH:mm:ss
  expected_package_count: number;
}

export interface DelhiveryNdrPayload {
  waybill: string;
  act: DelhiveryNdrAction;
  deferred_date?: string; // YYYY-MM-DD (for DEFER_DLV)
  name?: string; // for EDIT_DETAILS
  phone?: string; // for EDIT_DETAILS
  add?: string; // for EDIT_DETAILS
}

export function getDelhiveryBaseUrl(env: DelhiveryEnv): string {
  return env === 'staging'
    ? 'https://staging-express.delhivery.com'
    : 'https://track.delhivery.com';
}

export function getDelhiveryConfig(envSource: NodeJS.ProcessEnv = process.env): DelhiveryConfig {
  const rawEnv = String(envSource.DELHIVERY_ENV || 'production').trim().toLowerCase();
  const env: DelhiveryEnv = rawEnv === 'staging' ? 'staging' : 'production';
  const token = String(envSource.DELHIVERY_API_TOKEN || '').trim();
  const clientName = String(envSource.DELHIVERY_CLIENT_NAME || 'Aura Chekku Oil Mill').trim();
  const warehouseName = String(envSource.DELHIVERY_WAREHOUSE_NAME || 'Aura Chekku Madurai Mill').trim();
  const webhookSecret = String(envSource.DELHIVERY_WEBHOOK_SECRET || '').trim();

  return {
    token,
    env,
    baseUrl: getDelhiveryBaseUrl(env),
    clientName,
    warehouseName,
    webhookSecret,
    isConfigured: Boolean(token && !/^MY_DELHIVERY/i.test(token)),
  };
}

function authHeaders(cfg: DelhiveryConfig, extra: Record<string, string> = {}): Record<string, string> {
  return {
    Authorization: `Token ${cfg.token}`,
    Accept: 'application/json',
    ...extra,
  };
}

async function fetchWithTimeout(url: string, init: RequestInit = {}, timeoutMs = 8000): Promise<globalThis.Response> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    return await fetch(url, { ...init, signal: controller.signal });
  } finally {
    clearTimeout(timer);
  }
}

function cleanPhone10(phone: string): string {
  const digits = String(phone || '').replace(/\D/g, '');
  if (digits.length >= 10) return digits.slice(-10);
  return digits || '9894012345';
}

/**
 * 1. Pincode Serviceability API
 * GET /c/api/pin-codes/json/?filter_codes=<pincode>
 */
export function parseDelhiveryServiceabilityResponse(
  pincode: string,
  payload: unknown
): DelhiveryServiceabilityResult {
  const data = payload as {
    delivery_codes?: Array<{
      postal_code?: {
        pin?: number | string;
        city?: string;
        district?: string;
        state_code?: string;
        pre_paid?: string;
        cod?: string;
        pickup?: string;
        repl?: string;
        is_oda?: string;
        max_amount?: number;
        max_weight?: number;
        remarks?: string;
      };
    }>;
  };
  const pc = data?.delivery_codes?.[0]?.postal_code;
  if (!pc) {
    return {
      pincode,
      serviceable: false,
      city: '',
      district: '',
      stateCode: '',
      prepaid: false,
      cod: false,
      pickup: false,
      repl: false,
      isOda: false,
      maxAmount: 0,
      maxWeight: 0,
      remarks: 'NSZ — Non-Serviceable Pincode',
      source: 'delhivery_live',
    };
  }
  const prepaid = String(pc.pre_paid || '').toUpperCase() === 'Y';
  const cod = String(pc.cod || '').toUpperCase() === 'Y';
  const pickup = String(pc.pickup || '').toUpperCase() === 'Y';
  const repl = String(pc.repl || '').toUpperCase() === 'Y';
  const isOda = String(pc.is_oda || '').toUpperCase() === 'Y';
  const remarks = String(pc.remarks || '').trim();
  const blockedRemark = /NSZ|EMB|EMBARGO/i.test(remarks);

  return {
    pincode: String(pc.pin || pincode),
    serviceable: (prepaid || pickup) && !blockedRemark,
    city: String(pc.city || pc.district || ''),
    district: String(pc.district || pc.city || ''),
    stateCode: String(pc.state_code || ''),
    prepaid,
    cod,
    pickup,
    repl,
    isOda,
    maxAmount: Number(pc.max_amount || 0),
    maxWeight: Number(pc.max_weight || 0),
    remarks: remarks || (isOda ? 'ODA (Out of Delivery Area)' : 'Serviceable'),
    source: 'delhivery_live',
  };
}

export async function checkDelhiveryServiceability(
  pincode: string,
  cfg: DelhiveryConfig = getDelhiveryConfig()
): Promise<DelhiveryServiceabilityResult | null> {
  if (!cfg.isConfigured) return null;
  const cleanPin = String(pincode || '').trim();
  const url = `${cfg.baseUrl}/c/api/pin-codes/json/?filter_codes=${encodeURIComponent(cleanPin)}`;
  const res = await fetchWithTimeout(url, { headers: authHeaders(cfg) });
  if (!res.ok) throw new Error(`Delhivery serviceability HTTP ${res.status}`);
  const json = await res.json();
  return parseDelhiveryServiceabilityResponse(cleanPin, json);
}

/**
 * 2. Expected TAT API
 * GET /api/dc/expected_tat?origin_pin=...&destination_pin=...&mot=S|E&pdt=B2C&expected_pickup_date=...
 */
export async function fetchDelhiveryExpectedTat(params: {
  originPin?: string;
  destinationPin: string;
  mode?: DelhiveryShippingMode;
  expectedPickupDate?: string;
  cfg?: DelhiveryConfig;
}): Promise<DelhiveryExpectedTatResult | null> {
  const cfg = params.cfg || getDelhiveryConfig();
  if (!cfg.isConfigured) return null;

  const originPin = params.originPin || DELHIVERY_ORIGIN.pincode;
  const mode: DelhiveryShippingMode = params.mode || 'Surface';
  const mot = mode === 'Express' ? 'E' : 'S';
  const pickupDate = params.expectedPickupDate || new Date().toISOString().slice(0, 10);

  const qs = new URLSearchParams({
    origin_pin: originPin,
    destination_pin: params.destinationPin,
    mot,
    pdt: 'B2C',
    expected_pickup_date: `${pickupDate} 16:00`,
  });

  const url = `${cfg.baseUrl}/api/dc/expected_tat?${qs.toString()}`;
  const res = await fetchWithTimeout(url, { headers: authHeaders(cfg) });
  if (!res.ok) throw new Error(`Delhivery expected TAT HTTP ${res.status}`);
  const json = (await res.json()) as {
    data?: { tat?: number; expected_delivery_date?: string };
    tat?: number;
    expected_delivery_date?: string;
  };
  const tatDays = Number(json?.data?.tat ?? json?.tat ?? 4);
  const edd =
    json?.data?.expected_delivery_date ||
    json?.expected_delivery_date ||
    new Date(Date.now() + Math.max(1, tatDays) * 86400000).toISOString().slice(0, 10);

  return {
    originPin,
    destinationPin: params.destinationPin,
    mode,
    expectedDeliveryDate: String(edd).slice(0, 10),
    tatDays: Math.max(1, Math.round(tatDays)),
    source: 'delhivery_live',
  };
}

/**
 * 3. Calculate Shipping Cost API (Kinko Invoice Charges)
 * GET /api/kinko/v1/invoice/charges/.json?md=S|E&ss=Delivered&d_pin=...&o_pin=...&cgm=...&pt=Pre-paid&cl=...
 */
export function buildDelhiveryChargesUrl(params: {
  originPin?: string;
  destinationPin: string;
  weightGrams: number;
  mode?: DelhiveryShippingMode;
  status?: 'Delivered' | 'RTO' | 'DTO';
  cfg?: DelhiveryConfig;
}): string {
  const cfg = params.cfg || getDelhiveryConfig();
  const qs = new URLSearchParams({
    md: params.mode === 'Express' ? 'E' : 'S',
    ss: params.status || 'Delivered',
    d_pin: String(params.destinationPin).trim(),
    o_pin: String(params.originPin || DELHIVERY_ORIGIN.pincode).trim(),
    cgm: String(Math.max(100, Math.round(params.weightGrams))),
    pt: 'Pre-paid',
  });
  if (cfg.clientName) qs.set('cl', cfg.clientName);
  return `${cfg.baseUrl}/api/kinko/v1/invoice/charges/.json?${qs.toString()}`;
}

export function parseDelhiveryChargesResponse(params: {
  originPin: string;
  destinationPin: string;
  mode: DelhiveryShippingMode;
  weightGrams: number;
  payload: unknown;
}): DelhiveryChargeQuote | null {
  const list = Array.isArray(params.payload) ? params.payload : [params.payload];
  const first = list[0] as
    | {
        total_amount?: number;
        gross_amount?: number;
        tax_data?: { CGST?: number; SGST?: number; IGST?: number };
        charged_weight?: number;
        zone?: string;
      }
    | undefined;
  if (!first || typeof first.total_amount !== 'number') return null;

  const totalRupees = Number(first.total_amount || 0);
  const grossRupees = Number(first.gross_amount || totalRupees);
  const taxRupees =
    Number(first.tax_data?.CGST || 0) +
    Number(first.tax_data?.SGST || 0) +
    Number(first.tax_data?.IGST || 0);

  return {
    originPin: params.originPin,
    destinationPin: params.destinationPin,
    mode: params.mode,
    chargedWeightGrams: Number(first.charged_weight || params.weightGrams),
    totalAmountPaise: Math.round(totalRupees * 100),
    grossAmountPaise: Math.round(grossRupees * 100),
    taxPaise: Math.round(taxRupees * 100),
    zone: String(first.zone || ''),
    source: 'delhivery_live',
    raw: first,
  };
}

export async function fetchDelhiveryShippingCharges(params: {
  originPin?: string;
  destinationPin: string;
  weightGrams: number;
  mode?: DelhiveryShippingMode;
  status?: 'Delivered' | 'RTO' | 'DTO';
  cfg?: DelhiveryConfig;
}): Promise<DelhiveryChargeQuote | null> {
  const cfg = params.cfg || getDelhiveryConfig();
  if (!cfg.isConfigured) return null;
  const originPin = params.originPin || DELHIVERY_ORIGIN.pincode;
  const mode: DelhiveryShippingMode = params.mode || 'Surface';
  const url = buildDelhiveryChargesUrl({ ...params, originPin, mode, cfg });
  const res = await fetchWithTimeout(url, { headers: authHeaders(cfg) });
  if (!res.ok) throw new Error(`Delhivery Kinko charges HTTP ${res.status}`);
  const json = await res.json();
  return parseDelhiveryChargesResponse({
    originPin,
    destinationPin: params.destinationPin,
    mode,
    weightGrams: params.weightGrams,
    payload: json,
  });
}

/**
 * 4. Fetch Bulk / Single Waybill (AWB) API
 * GET /waybill/api/bulk/json/?count=<count>&token=<token>&cl=<client>
 */
export async function fetchDelhiveryWaybills(
  count = 1,
  cfg: DelhiveryConfig = getDelhiveryConfig()
): Promise<{ ok: boolean; waybills: string[]; source: 'delhivery_live' | 'not_configured'; message?: string }> {
  const safeCount = Math.min(100, Math.max(1, Math.round(count)));
  if (!cfg.isConfigured) {
    return {
      ok: false,
      waybills: [],
      source: 'not_configured',
      message: 'Set DELHIVERY_API_TOKEN on the server to fetch live Delhivery waybills.',
    };
  }
  const qs = new URLSearchParams({
    count: String(safeCount),
    cl: cfg.clientName,
    token: cfg.token,
  });
  const endpoint = safeCount === 1 ? '/waybill/api/fetch/json/' : '/waybill/api/bulk/json/';
  const res = await fetchWithTimeout(`${cfg.baseUrl}${endpoint}?${qs.toString()}`, {
    headers: authHeaders(cfg),
  });
  if (!res.ok) throw new Error(`Delhivery waybill fetch HTTP ${res.status}`);
  const text = (await res.text()).trim();
  let parsed: unknown = text;
  try {
    parsed = JSON.parse(text);
  } catch {
    // Delhivery occasionally returns plain comma-separated or quoted string
  }
  const rawStr = typeof parsed === 'string' ? parsed : Array.isArray(parsed) ? parsed.join(',') : String(parsed || '');
  const waybills = rawStr
    .replace(/^"+|"+$/g, '')
    .split(/[\s,]+/)
    .map((s) => s.trim())
    .filter(Boolean);
  return { ok: waybills.length > 0, waybills, source: 'delhivery_live' };
}

/**
 * 5. Shipment Creation / Manifestation (CMU) API
 * POST /api/cmu/create.json (format=json&data={...})
 */
export function buildDelhiveryCmuPayload(params: {
  order: Order;
  settings: StoreSettings;
  weightGrams: number;
  boxSize?: string;
  shippingMode?: DelhiveryShippingMode;
  waybill?: string;
  warehouseName?: string;
}): {
  pickup_location: {
    name: string;
    add: string;
    city: string;
    pin_code: string;
    country: string;
    phone: string;
  };
  shipments: Array<Record<string, unknown>>;
} {
  const { order, settings, weightGrams } = params;
  const dims = String(params.boxSize || '12x12x28')
    .replace(/[^0-9xX.]/g, '')
    .split(/[xX]/)
    .map((n) => Number(n) || 12);
  const [length = 12, breadth = 12, height = 28] = dims;
  const totalInr = Number((order.totalPaise / 100).toFixed(2));
  const totalQty = order.items.reduce((sum, i) => sum + Math.max(1, i.qty), 0);
  const productsDesc = order.items
    .map((i) => `${i.nameEn} (${i.sizeLabel}) x${i.qty}`)
    .join(', ')
    .slice(0, 240);
  const primaryHsn = order.items[0]?.hsnCode || '1513';
  const warehouseName = params.warehouseName || getDelhiveryConfig().warehouseName;

  return {
    pickup_location: {
      name: warehouseName,
      add: settings.address || DELHIVERY_ORIGIN.address,
      city: DELHIVERY_ORIGIN.city,
      pin_code: DELHIVERY_ORIGIN.pincode,
      country: 'India',
      phone: cleanPhone10(settings.supportPhone),
    },
    shipments: [
      {
        name: order.address.name || order.customerName,
        add: [order.address.line1, order.address.line2, order.address.landmark].filter(Boolean).join(', '),
        pin: String(order.address.pincode || '').trim(),
        city: order.address.city || '',
        state: order.address.state || 'Tamil Nadu',
        country: 'India',
        phone: cleanPhone10(order.address.phone || order.customerPhone),
        order: order.orderNumber,
        payment_mode: 'Prepaid',
        return_pin: DELHIVERY_ORIGIN.pincode,
        return_city: DELHIVERY_ORIGIN.city,
        return_phone: cleanPhone10(settings.supportPhone),
        return_add: settings.address || DELHIVERY_ORIGIN.address,
        return_state: DELHIVERY_ORIGIN.state,
        return_country: 'India',
        products_desc: productsDesc || 'Aura Chekku Cold-Pressed Oil',
        hsn_code: primaryHsn,
        cod_amount: 0,
        order_date: order.placedAt,
        total_amount: totalInr,
        seller_add: settings.address || DELHIVERY_ORIGIN.address,
        seller_name: settings.businessName || 'Aura Chekku Oil Mill',
        seller_inv: order.invoiceNumber,
        seller_gst_tin: settings.gstin || '',
        quantity: String(totalQty),
        waybill: params.waybill || '',
        shipment_width: String(breadth),
        shipment_height: String(height),
        shipment_length: String(length),
        weight: String(Math.max(100, Math.round(weightGrams))),
        shipping_mode: params.shippingMode || 'Surface',
        address_type: 'home',
      },
    ],
  };
}

export function encodeDelhiveryCmuFormBody(cmuPayload: Record<string, unknown>): string {
  return `format=json&data=${encodeURIComponent(JSON.stringify(cmuPayload))}`;
}

export async function createDelhiveryShipment(params: {
  order: Order;
  settings: StoreSettings;
  weightGrams: number;
  boxSize?: string;
  shippingMode?: DelhiveryShippingMode;
  waybill?: string;
  cfg?: DelhiveryConfig;
}): Promise<{
  ok: boolean;
  source: 'delhivery_live' | 'not_configured';
  waybill?: string;
  uploadWbn?: string;
  remarks?: string;
  raw?: unknown;
}> {
  const cfg = params.cfg || getDelhiveryConfig();
  if (!cfg.isConfigured) {
    return {
      ok: false,
      source: 'not_configured',
      remarks: 'DELHIVERY_API_TOKEN is not configured; using local AWB generation.',
    };
  }
  const cmu = buildDelhiveryCmuPayload({
    ...params,
    warehouseName: cfg.warehouseName,
  });
  const body = encodeDelhiveryCmuFormBody(cmu);
  const res = await fetchWithTimeout(`${cfg.baseUrl}/api/cmu/create.json`, {
    method: 'POST',
    headers: authHeaders(cfg, { 'Content-Type': 'application/x-www-form-urlencoded' }),
    body,
  });
  const json = (await res.json().catch(() => ({}))) as {
    success?: boolean;
    upload_wbn?: string;
    rmk?: string;
    packages?: Array<{ waybill?: string; status?: string; remarks?: string[] }>;
  };
  const pkg = json.packages?.[0];
  const waybill = pkg?.waybill;
  const ok = Boolean(res.ok && json.success !== false && waybill && pkg?.status !== 'Fail');
  return {
    ok,
    source: 'delhivery_live',
    waybill,
    uploadWbn: json.upload_wbn,
    remarks: (pkg?.remarks || []).join('; ') || json.rmk || (ok ? 'Manifested on Delhivery One' : 'Delhivery manifestation failed'),
    raw: json,
  };
}

/**
 * 6. Packing Slip / Shipping Label API
 * GET /api/p/packing_slip?wbns=<waybill>&pdf=true&pdf_size=4R
 */
export async function fetchDelhiveryPackingSlip(params: {
  waybill: string;
  pdf?: boolean;
  pdfSize?: '4R' | 'A4';
  cfg?: DelhiveryConfig;
}): Promise<{
  ok: boolean;
  source: 'delhivery_live' | 'not_configured';
  pdfUrl?: string;
  packages?: unknown[];
  message?: string;
}> {
  const cfg = params.cfg || getDelhiveryConfig();
  if (!cfg.isConfigured) {
    return {
      ok: false,
      source: 'not_configured',
      message: 'DELHIVERY_API_TOKEN is not configured; use the built-in printable label.',
    };
  }
  const qs = new URLSearchParams({
    wbns: params.waybill,
    pdf: String(params.pdf ?? true),
    pdf_size: params.pdfSize || '4R',
  });
  const res = await fetchWithTimeout(`${cfg.baseUrl}/api/p/packing_slip?${qs.toString()}`, {
    headers: authHeaders(cfg),
  });
  if (!res.ok) throw new Error(`Delhivery packing slip HTTP ${res.status}`);
  const json = (await res.json()) as {
    packages?: Array<{ pdf_download_link?: string }>;
  };
  return {
    ok: true,
    source: 'delhivery_live',
    pdfUrl: json.packages?.[0]?.pdf_download_link,
    packages: json.packages || [],
  };
}

/**
 * 7. Pickup Request Creation API
 * POST /fm/request/new/
 */
export async function createDelhiveryPickupRequest(
  payload: DelhiveryPickupPayload,
  cfg: DelhiveryConfig = getDelhiveryConfig()
): Promise<{
  ok: boolean;
  source: 'delhivery_live' | 'not_configured';
  pickupId?: string | number;
  message: string;
  raw?: unknown;
}> {
  if (!cfg.isConfigured) {
    return {
      ok: false,
      source: 'not_configured',
      message: 'Set DELHIVERY_API_TOKEN on the server to schedule a live Delhivery pickup request.',
    };
  }
  const res = await fetchWithTimeout(`${cfg.baseUrl}/fm/request/new/`, {
    method: 'POST',
    headers: authHeaders(cfg, { 'Content-Type': 'application/json' }),
    body: JSON.stringify({
      pickup_location: payload.pickup_location || cfg.warehouseName,
      pickup_date: payload.pickup_date,
      pickup_time: payload.pickup_time,
      expected_package_count: Math.max(1, Number(payload.expected_package_count || 1)),
    }),
  });
  const json = (await res.json().catch(() => ({}))) as {
    pickup_id?: string | number;
    pr_exist?: boolean;
    error?: { message?: string };
    message?: string;
  };
  if (!res.ok || json.error) {
    return {
      ok: false,
      source: 'delhivery_live',
      message: json.error?.message || json.message || `Pickup request failed (HTTP ${res.status})`,
      raw: json,
    };
  }
  return {
    ok: true,
    source: 'delhivery_live',
    pickupId: json.pickup_id,
    message: json.pickup_id
      ? `Delhivery Pickup #${json.pickup_id} scheduled for ${payload.pickup_date} ${payload.pickup_time}`
      : 'Delhivery pickup request accepted.',
    raw: json,
  };
}

/**
 * 8. Shipment Tracking API (Single or Bulk AWBs)
 * GET /api/v1/packages/json/?waybill=<awb>
 */
export function mapDelhiveryStatusToInternal(
  statusText: string,
  statusType = ''
): { shipmentStatus: Shipment['status']; orderStatus: Order['status'] } {
  const s = String(statusText || '').toLowerCase();
  const t = String(statusType || '').toUpperCase();

  if (t === 'DL' || (s.includes('delivered') && !s.includes('undelivered') && !s.includes('not delivered'))) {
    return { shipmentStatus: 'delivered', orderStatus: 'delivered' };
  }
  if (s.includes('returned') || s.includes('rto delivered') || t === 'RT') {
    if (s.includes('delivered') || s.includes('received') || s.includes('returned')) {
      return { shipmentStatus: 'rto_received', orderStatus: 'rto_received' };
    }
    return { shipmentStatus: 'rto', orderStatus: 'rto' };
  }
  if (s.includes('rto')) {
    return { shipmentStatus: 'rto', orderStatus: 'rto' };
  }
  if (s.includes('undelivered') || s.includes('pending') || s.includes('failed') || s.includes('ndr')) {
    return { shipmentStatus: 'failed_delivery', orderStatus: 'failed_delivery' };
  }
  if (s.includes('out for delivery') || s.includes('dispatched')) {
    return { shipmentStatus: 'out_for_delivery', orderStatus: 'out_for_delivery' };
  }
  if (s.includes('in transit') || s.includes('picked up')) {
    return { shipmentStatus: 'in_transit', orderStatus: 'shipped' };
  }
  return { shipmentStatus: 'pickup_scheduled', orderStatus: 'shipped' };
}

export function parseDelhiveryTrackingResponse(payload: unknown): DelhiveryTrackingResult[] {
  const data = payload as {
    ShipmentData?: Array<{
      Shipment?: {
        AWB?: string;
        ReferenceNo?: string;
        ExpectedDeliveryDate?: string;
        Status?: {
          Status?: string;
          StatusType?: string;
          StatusLocation?: string;
          Instructions?: string;
          StatusDateTime?: string;
        };
        Scans?: Array<{
          ScanDetail?: {
            Scan?: string;
            ScanType?: string;
            ScannedLocation?: string;
            Instructions?: string;
            ScanDateTime?: string;
          };
        }>;
      };
    }>;
  };
  const results: DelhiveryTrackingResult[] = [];
  for (const entry of data?.ShipmentData || []) {
    const sh = entry?.Shipment;
    if (!sh?.AWB) continue;
    const st = sh.Status || {};
    const statusText = String(st.Status || 'Manifested');
    const statusType = String(st.StatusType || '');
    const mapped = mapDelhiveryStatusToInternal(statusText, statusType);
    const scans: DelhiveryTrackingScan[] = (sh.Scans || []).map((sc) => ({
      status: String(sc.ScanDetail?.Scan || ''),
      statusType: String(sc.ScanDetail?.ScanType || ''),
      location: String(sc.ScanDetail?.ScannedLocation || ''),
      instructions: String(sc.ScanDetail?.Instructions || ''),
      timestamp: String(sc.ScanDetail?.ScanDateTime || ''),
    }));
    results.push({
      waybill: String(sh.AWB),
      orderNumber: sh.ReferenceNo ? String(sh.ReferenceNo) : undefined,
      currentStatus: statusText,
      statusType,
      mappedShipmentStatus: mapped.shipmentStatus,
      mappedOrderStatus: mapped.orderStatus,
      location: String(st.StatusLocation || ''),
      expectedDeliveryDate: sh.ExpectedDeliveryDate ? String(sh.ExpectedDeliveryDate).slice(0, 10) : undefined,
      instructions: String(st.Instructions || ''),
      scans,
      source: 'delhivery_live',
    });
  }
  return results;
}

export async function trackDelhiveryShipments(
  waybills: string[],
  cfg: DelhiveryConfig = getDelhiveryConfig()
): Promise<{
  ok: boolean;
  source: 'delhivery_live' | 'not_configured';
  results: DelhiveryTrackingResult[];
  message?: string;
}> {
  const cleanWbns = waybills.map((w) => w.trim()).filter(Boolean);
  if (cleanWbns.length === 0) return { ok: false, source: 'delhivery_live', results: [], message: 'No AWB provided' };
  if (!cfg.isConfigured) {
    return {
      ok: false,
      source: 'not_configured',
      results: [],
      message: 'Set DELHIVERY_API_TOKEN on the server to pull live Delhivery tracking scans.',
    };
  }
  const url = `${cfg.baseUrl}/api/v1/packages/json/?waybill=${encodeURIComponent(cleanWbns.join(','))}`;
  const res = await fetchWithTimeout(url, { headers: authHeaders(cfg) });
  if (!res.ok) throw new Error(`Delhivery tracking HTTP ${res.status}`);
  const json = await res.json();
  return {
    ok: true,
    source: 'delhivery_live',
    results: parseDelhiveryTrackingResponse(json),
  };
}

/**
 * 9. Edit or Cancel Shipment API
 * POST /api/p/edit
 */
export async function editOrCancelDelhiveryShipment(
  params: {
    waybill: string;
    cancellation?: boolean;
    name?: string;
    phone?: string;
    add?: string;
    gm?: number;
  },
  cfg: DelhiveryConfig = getDelhiveryConfig()
): Promise<{
  ok: boolean;
  source: 'delhivery_live' | 'not_configured';
  message: string;
  raw?: unknown;
}> {
  if (!cfg.isConfigured) {
    return {
      ok: false,
      source: 'not_configured',
      message: 'DELHIVERY_API_TOKEN not configured; updated local shipment record only.',
    };
  }
  const body: Record<string, unknown> = { waybill: params.waybill };
  if (params.cancellation) {
    body.cancellation = true;
  } else {
    if (params.name) body.name = params.name;
    if (params.phone) body.phone = cleanPhone10(params.phone);
    if (params.add) body.add = params.add;
    if (params.gm) body.gm = Math.round(params.gm);
  }
  const res = await fetchWithTimeout(`${cfg.baseUrl}/api/p/edit`, {
    method: 'POST',
    headers: authHeaders(cfg, { 'Content-Type': 'application/json' }),
    body: JSON.stringify(body),
  });
  const json = (await res.json().catch(() => ({}))) as { status?: boolean | string; error?: string; remark?: string };
  const ok = Boolean(res.ok && json.status !== false && !json.error);
  return {
    ok,
    source: 'delhivery_live',
    message: json.remark || json.error || (params.cancellation ? 'Shipment cancelled on Delhivery One' : 'Shipment updated on Delhivery One'),
    raw: json,
  };
}

/**
 * 10. Asynchronous NDR Action API
 * POST /api/p/update
 */
export function buildDelhiveryNdrPayload(input: DelhiveryNdrPayload): { data: Array<Record<string, string>> } {
  const item: Record<string, string> = {
    waybill: input.waybill.trim(),
    act: input.act,
  };
  if (input.act === 'DEFER_DLV' && input.deferred_date) {
    item.deferred_date = input.deferred_date.trim();
  }
  if (input.act === 'EDIT_DETAILS') {
    if (input.name) item.name = input.name.trim();
    if (input.phone) item.phone = cleanPhone10(input.phone);
    if (input.add) item.add = input.add.trim();
  }
  return { data: [item] };
}

export async function submitDelhiveryNdrAction(
  input: DelhiveryNdrPayload,
  cfg: DelhiveryConfig = getDelhiveryConfig()
): Promise<{
  ok: boolean;
  source: 'delhivery_live' | 'not_configured';
  requestId?: string;
  message: string;
  raw?: unknown;
}> {
  if (!cfg.isConfigured) {
    return {
      ok: false,
      source: 'not_configured',
      message: `Recorded NDR action (${input.act}) locally; configure DELHIVERY_API_TOKEN to push to Delhivery One.`,
    };
  }
  const payload = buildDelhiveryNdrPayload(input);
  const res = await fetchWithTimeout(`${cfg.baseUrl}/api/p/update`, {
    method: 'POST',
    headers: authHeaders(cfg, { 'Content-Type': 'application/json' }),
    body: JSON.stringify(payload),
  });
  const json = (await res.json().catch(() => ({}))) as { request_id?: string; message?: string; error?: string };
  const ok = Boolean(res.ok && !json.error);
  return {
    ok,
    source: 'delhivery_live',
    requestId: json.request_id,
    message: json.message || json.error || `Delhivery NDR action ${input.act} submitted.`,
    raw: json,
  };
}

/**
 * 11. Client Warehouse Registration / Update API
 * POST /api/backend/clientwarehouse/create/  |  /api/backend/clientwarehouse/edit/
 */
export function buildDelhiveryWarehousePayload(
  settings: StoreSettings,
  overrides?: Partial<DelhiveryWarehousePayload>,
  cfg: DelhiveryConfig = getDelhiveryConfig()
): DelhiveryWarehousePayload {
  const addr = overrides?.address || settings.address || DELHIVERY_ORIGIN.address;
  const phone = cleanPhone10(overrides?.phone || settings.supportPhone);
  return {
    name: overrides?.name || cfg.warehouseName,
    registered_name: overrides?.registered_name || settings.legalName || settings.businessName || 'Aura Chekku Oil Mill',
    phone,
    email: overrides?.email || settings.supportEmail || 'care@aurachekku.in',
    address: addr,
    city: overrides?.city || DELHIVERY_ORIGIN.city,
    pin: overrides?.pin || DELHIVERY_ORIGIN.pincode,
    country: 'India',
    return_address: overrides?.return_address || addr,
    return_city: overrides?.return_city || DELHIVERY_ORIGIN.city,
    return_pin: overrides?.return_pin || DELHIVERY_ORIGIN.pincode,
    return_state: overrides?.return_state || DELHIVERY_ORIGIN.state,
    return_country: 'India',
  };
}

export async function registerOrUpdateDelhiveryWarehouse(
  payload: DelhiveryWarehousePayload,
  mode: 'create' | 'edit' = 'create',
  cfg: DelhiveryConfig = getDelhiveryConfig()
): Promise<{
  ok: boolean;
  source: 'delhivery_live' | 'not_configured';
  message: string;
  raw?: unknown;
}> {
  if (!cfg.isConfigured) {
    return {
      ok: false,
      source: 'not_configured',
      message: 'Set DELHIVERY_API_TOKEN on the server to register or edit your pickup warehouse in Delhivery One.',
    };
  }
  const endpoint =
    mode === 'edit' ? '/api/backend/clientwarehouse/edit/' : '/api/backend/clientwarehouse/create/';
  const res = await fetchWithTimeout(`${cfg.baseUrl}${endpoint}`, {
    method: 'POST',
    headers: authHeaders(cfg, { 'Content-Type': 'application/json' }),
    body: JSON.stringify(payload),
  });
  const json = (await res.json().catch(() => ({}))) as {
    success?: boolean;
    error?: string[];
    message?: string;
  };
  const ok = Boolean(res.ok && json.success !== false);
  return {
    ok,
    source: 'delhivery_live',
    message:
      json.message ||
      (Array.isArray(json.error) ? json.error.join('; ') : '') ||
      (ok ? `Warehouse "${payload.name}" synced with Delhivery One` : `Warehouse ${mode} failed`),
    raw: json,
  };
}
