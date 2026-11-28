import crypto from 'crypto';
import fs from 'fs';
import path from 'path';
import { Pool } from 'pg';
import { createClient, type SupabaseClient } from '@supabase/supabase-js';
import type {
  Address,
  AuditLogEntry,
  Batch,
  BlogPost,
  CodRemittance,
  CourierPartner,
  Customer,
  NotificationItem,
  Order,
  OrderItem,
  Poll,
  Product,
  ProductVariant,
  PromotionVersion,
  ReturnClaim,
  Review,
  Shipment,
  ShippingRule,
  SiteConfig,
  StaffUser,
  StockMovement,
  StockReservation,
  StoreSettings,
  Subscription,
  SupportTicket,
} from '../shared/types.ts';
import type { AuraDatabase } from './seedData.ts';
import type { PersistedAuraDatabase } from './sqlDb.ts';
import type {
  OrdersRlsPolicySummary,
  SupabaseOrdersQueryLogEntry,
} from '../shared/ordersDiagnostics.ts';
import type { CustomerCartRecord } from '../shared/accountPersistence.ts';
import type { AdminAuthRecord } from '../shared/adminAuth.ts';
import type {
  AuthenticatedCartSessionCheckResult,
  OrdersWriteSanityCheckResult,
  SupabaseApiHeartbeat,
  SupabaseConnectivityProbe,
} from './supabaseDiagnostics.ts';

export type SupabaseBackendMode = 'supabase_postgres' | 'supabase_api' | 'sqlite_fallback';

export interface SupabaseConfig {
  projectRef: string;
  url: string;
  dbUrl: string;
  serviceRoleKey: string;
  mode: SupabaseBackendMode;
}

export interface SupabaseStorageStatus {
  mode: SupabaseBackendMode;
  projectRef: string;
  url: string;
  connected: boolean;
  lastSyncedAt: string | null;
  lastError: string | null;
}

export interface NormalizedAuraTableRows {
  products: Array<Record<string, unknown>>;
  product_variants: Array<Record<string, unknown>>;
  batches: Array<Record<string, unknown>>;
  customers: Array<Record<string, unknown>>;
  customer_carts?: Array<Record<string, unknown>>;
  addresses: Array<Record<string, unknown>>;
  orders: Array<Record<string, unknown>>;
  order_items: Array<Record<string, unknown>>;
  stock_movements: Array<Record<string, unknown>>;
  stock_reservations: Array<Record<string, unknown>>;
  reviews: Array<Record<string, unknown>>;
  subscriptions: Array<Record<string, unknown>>;
  wholesale_enquiries: Array<Record<string, unknown>>;
  contact_enquiries: Array<Record<string, unknown>>;
  newsletter_subscribers: Array<Record<string, unknown>>;
  stock_alerts: Array<Record<string, unknown>>;
  staff_users: Array<Record<string, unknown>>;
  audit_logs: Array<Record<string, unknown>>;
  notifications: Array<Record<string, unknown>>;
  kv_store: Array<Record<string, unknown>>;
}

const DEFAULT_DIRECT_SHIPPING_RULE: ShippingRule = {
  freeAbovePaise: 0,
  flatLocalPaise: 0,
  flatNationalPaise: 0,
  codEnabled: false,
  codFeePaise: 0,
  codMaxOrderPaise: 0,
  codAllowedPincodePrefixes: [],
  blockedPincodes: [],
  selectionStrategy: 'cheapest',
};

function isPlaceholderSecret(val: string): boolean {
  return !val || /^(MY_|YOUR_|REPLACE_|<)/i.test(val.trim());
}

/**
 * Strips query parameters like sslmode=require or supa=base-pooler.x injected by
 * Vercel's Supabase Marketplace integration so node-postgres (`pg`) uses our explicit
 * `ssl: { rejectUnauthorized: false }` config without throwing SELF_SIGNED_CERT_IN_CHAIN.
 */
export function normalizeSupabasePostgresUrl(rawUrl: string): string {
  const trimmed = String(rawUrl || '').trim();
  if (!trimmed || !/^postgres(ql)?:\/\//i.test(trimmed)) return trimmed;
  try {
    const parsed = new URL(trimmed);
    parsed.searchParams.delete('sslmode');
    parsed.searchParams.delete('supa');
    return parsed.toString();
  } catch {
    return trimmed;
  }
}

function extractProjectRefFromUrl(url: string): string {
  const m = String(url || '').match(/^https?:\/\/([a-z0-9-]+)\.supabase\.co/i);
  return m ? m[1] : '';
}

export function getSupabaseConfig(envSource: NodeJS.ProcessEnv = process.env): SupabaseConfig {
  const explicitUrl = String(
    envSource.SUPABASE_URL ||
      envSource.NEXT_PUBLIC_SUPABASE_URL ||
      envSource.STORAGE_SUPABASE_URL ||
      ''
  ).trim();
  const inferredRef = extractProjectRefFromUrl(explicitUrl);
  const projectRef = String(
    envSource.SUPABASE_PROJECT_REF || inferredRef || 'tephtuujjqezokvvxjlu'
  ).trim();
  const url = explicitUrl || `https://${projectRef}.supabase.co`;
  const rawDbUrl = String(
    envSource.SUPABASE_DB_URL ||
      envSource.DATABASE_URL ||
      envSource.POSTGRES_URL ||
      envSource.POSTGRES_PRISMA_URL ||
      envSource.POSTGRES_URL_NON_POOLING ||
      envSource.SUPABASE_POSTGRES_URL ||
      envSource.SUPABASE_POSTGRES_PRISMA_URL ||
      envSource.STORAGE_POSTGRES_URL ||
      envSource.STORAGE_POSTGRES_PRISMA_URL ||
      ''
  ).trim();
  const rawServiceKey = String(
    envSource.SUPABASE_SERVICE_ROLE_KEY ||
      envSource.SUPABASE_SECRET_KEY ||
      envSource.STORAGE_SUPABASE_SERVICE_ROLE_KEY ||
      ''
  ).trim();

  const dbUrl = isPlaceholderSecret(rawDbUrl) ? '' : normalizeSupabasePostgresUrl(rawDbUrl);
  const serviceRoleKey = isPlaceholderSecret(rawServiceKey) ? '' : rawServiceKey;

  let mode: SupabaseBackendMode = 'sqlite_fallback';
  if (dbUrl && /^postgres(ql)?:\/\//i.test(dbUrl)) {
    mode = 'supabase_postgres';
  } else if (url && serviceRoleKey) {
    mode = 'supabase_api';
  }

  return {
    projectRef,
    url,
    dbUrl,
    serviceRoleKey,
    mode,
  };
}

export function buildNormalizedSqlRows(data: PersistedAuraDatabase, nowIso = new Date().toISOString()): NormalizedAuraTableRows {
  const products: Array<Record<string, unknown>> = [];
  const product_variants: Array<Record<string, unknown>> = [];
  (data.products || []).forEach((p, idx) => {
    const { variants, ...prodMeta } = p;
    products.push({
      id: p.id,
      slug: p.slug,
      category_slug: p.categorySlug,
      name_en: p.nameEn,
      name_ta: p.nameTa,
      status: p.status || 'live',
      sales_last_30_days: Number(p.salesLast30Days || 0),
      sort_order: idx,
      payload_json: prodMeta,
      updated_at: nowIso,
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
        payload_json: v,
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
    status: b.status || 'active',
    sort_order: idx,
    payload_json: b,
  }));

  const customers = (data.customers || []).map((c, idx) => ({
    id: c.id,
    uid: c.uid || null,
    name: c.name || 'Customer',
    phone: c.phone || '',
    email: c.email || '',
    city: c.city || '',
    pincode: c.pincode || '',
    customer_group: c.group || 'Regular',
    aura_points: Number(c.auraPoints || 0),
    wallet_paise: Number(c.walletPaise || 0),
    total_orders: Number(c.totalOrders || 0),
    total_spent_paise: Number(c.totalSpentPaise || 0),
    blocked: Boolean(c.blocked),
    created_at: c.createdAt || nowIso,
    sort_order: idx,
    payload_json: c,
  }));

  const customer_carts = (data.customerCarts || []).map((cartRec, idx) => ({
    customer_id: cartRec.customerId,
    uid: cartRec.uid || null,
    items_count: (cartRec.lines || []).reduce((s, l) => s + Number(l.qty || 0), 0),
    updated_at: cartRec.updatedAt || nowIso,
    sort_order: idx,
    payload_json: cartRec,
  }));

  const addresses = (data.addresses || []).map((a, idx) => ({
    id: a.id,
    customer_id: a.customerId,
    name: a.name || '',
    phone: a.phone || '',
    line1: a.line1 || '',
    city: a.city || '',
    state: a.state || '',
    pincode: a.pincode || '',
    is_default: Boolean(a.isDefault),
    sort_order: idx,
    payload_json: a,
  }));

  const orders: Array<Record<string, unknown>> = [];
  const order_items: Array<Record<string, unknown>> = [];
  (data.orders || []).forEach((o, idx) => {
    const { items, ...orderMeta } = o;
    orders.push({
      id: o.id,
      order_number: o.orderNumber,
      invoice_number: o.invoiceNumber || `INV-${o.orderNumber}`,
      customer_id: o.customerId || '',
      uid: o.uid || null,
      customer_name: o.customerName || 'Customer',
      customer_phone: o.customerPhone || '',
      customer_email: o.customerEmail || '',
      status: o.status || 'confirmed',
      payment_method: o.paymentMethod || 'direct',
      payment_status: o.paymentStatus || 'none',
      subtotal_paise: Number(o.subtotalPaise || 0),
      shipping_paise: Number(o.shippingPaise || 0),
      total_paise: Number(o.totalPaise || 0),
      courier_name: o.courierName || '',
      awb: o.awbNumber || null,
      placed_at: o.placedAt || nowIso,
      updated_at: o.updatedAt || nowIso,
      sort_order: idx,
      payload_json: orderMeta,
    });
    (items || []).forEach((it, iIdx) => {
      order_items.push({
        id: it.id || `${o.id}-item-${iIdx}`,
        order_id: o.id,
        product_id: it.productId || '',
        variant_id: it.variantId || '',
        name_en: it.nameEn || '',
        size_label: it.sizeLabel || '',
        qty: Number(it.qty || 1),
        unit_price_paise: Number(it.unitPricePaise || 0),
        sort_order: iIdx,
        payload_json: it,
      });
    });
  });

  const stock_movements = (data.stockMovements || []).map((m, idx) => ({
    id: m.id,
    variant_id: m.variantId || '',
    batch_id: m.batchNumber || null,
    delta_qty: Number(m.qty || 0),
    reason: m.reason || '',
    created_at: m.createdAt || nowIso,
    sort_order: idx,
    payload_json: m,
  }));

  const stock_reservations = (data.stockReservations || []).map((r, idx) => ({
    id: r.id,
    expires_at: r.expiresAt || nowIso,
    sort_order: idx,
    payload_json: r,
  }));

  const reviews = (data.reviews || []).map((r, idx) => ({
    id: r.id,
    product_id: r.productId || '',
    rating: Number(r.rating || 5),
    status: r.status || 'approved',
    created_at: r.createdAt || nowIso,
    sort_order: idx,
    payload_json: r,
  }));

  const subscriptions = (data.subscriptions || []).map((s, idx) => ({
    id: s.id,
    customer_id: s.customerId || '',
    status: s.status || 'active',
    sort_order: idx,
    payload_json: s,
  }));

  const wholesale_enquiries = (data.wholesaleEnquiries || []).map((w, idx) => ({
    id: w.id,
    business_name: w.businessName || '',
    phone: w.phone || '',
    created_at: w.createdAt || nowIso,
    sort_order: idx,
    payload_json: w,
  }));

  const contact_enquiries = (data.contactEnquiries || []).map((c, idx) => ({
    id: c.id,
    name: c.name || '',
    phone: c.phone || '',
    created_at: c.createdAt || nowIso,
    sort_order: idx,
    payload_json: c,
  }));

  const newsletter_subscribers = (data.newsletterSubscribers || []).map((n, idx) => ({
    phone: n.phone,
    consent_at: n.consentAt || nowIso,
    sort_order: idx,
  }));

  const stock_alerts = (data.stockAlerts || []).map((a, idx) => ({
    id: a.id,
    variant_id: a.variantId,
    phone: a.phone,
    created_at: a.createdAt || nowIso,
    sort_order: idx,
  }));

  const staff_users = (data.staff || []).map((s, idx) => ({
    id: s.id,
    name: s.name || '',
    role: s.role || 'Packer',
    is_active: s.isActive !== false,
    sort_order: idx,
    payload_json: s,
  }));

  const audit_logs = (data.auditLogs || []).map((a, idx) => ({
    id: a.id,
    action: a.action || '',
    entity: a.entity || '',
    created_at: a.createdAt || nowIso,
    sort_order: idx,
    payload_json: a,
  }));

  const notifications = (data.notifications || []).map((n, idx) => ({
    id: n.id,
    is_read: Boolean(n.read),
    created_at: n.createdAt || nowIso,
    sort_order: idx,
    payload_json: n,
  }));

  const kvEntries: Array<[string, unknown]> = [
    ['poll', data.poll],
    ['blogPosts', data.blogPosts || []],
    ['siteConfig', data.siteConfig],
    ['settings', data.settings],
    ['eventSeq', Number(data.eventSeq || 0)],
    ['cleanMigrationV2', Boolean(data.cleanMigrationV2 ?? true)],
  ];
  const kv_store = kvEntries.map(([key, value_json]) => ({
    key,
    value_json,
    updated_at: nowIso,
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
    kv_store,
  };
}

function unwrapJson<T>(val: unknown): T {
  if (typeof val === 'string') return JSON.parse(val) as T;
  return val as T;
}

export function reconstructAuraDatabaseFromRows(rows: NormalizedAuraTableRows): PersistedAuraDatabase | null {
  if ((!rows.products || rows.products.length === 0) && (!rows.orders || rows.orders.length === 0)) {
    return null;
  }

  const variantsByProduct = new Map<string, ProductVariant[]>();
  for (const vr of rows.product_variants || []) {
    const pid = String(vr.product_id);
    const list = variantsByProduct.get(pid) || [];
    list.push(unwrapJson<ProductVariant>(vr.payload_json));
    variantsByProduct.set(pid, list);
  }
  const products: Product[] = rows.products.map((pr) => ({
    ...unwrapJson<Omit<Product, 'variants'>>(pr.payload_json),
    variants: variantsByProduct.get(String(pr.id)) || [],
  }));

  const itemsByOrder = new Map<string, OrderItem[]>();
  for (const oi of rows.order_items || []) {
    const oid = String(oi.order_id);
    const list = itemsByOrder.get(oid) || [];
    list.push(unwrapJson<OrderItem>(oi.payload_json));
    itemsByOrder.set(oid, list);
  }
  const orders: Order[] = (rows.orders || []).map((or) => {
    const raw = unwrapJson<Partial<Omit<Order, 'items'>>>(or.payload_json) || {};
    const fallbackNow = String(or.placed_at || new Date().toISOString());
    const id = String(raw.id || or.id);
    const orderNumber = String(raw.orderNumber || or.order_number || id);
    return {
      id,
      orderNumber,
      invoiceNumber: String(raw.invoiceNumber || or.invoice_number || `INV-${orderNumber}`),
      customerId: String(raw.customerId || or.customer_id || ''),
      uid: raw.uid || (or.uid ? String(or.uid) : undefined),
      customerName: String(raw.customerName || or.customer_name || 'Customer'),
      customerEmail: String(raw.customerEmail || or.customer_email || ''),
      customerPhone: String(raw.customerPhone || or.customer_phone || ''),
      address: raw.address || {
        id: `addr-${id}`,
        customerId: String(raw.customerId || or.customer_id || ''),
        name: String(raw.customerName || or.customer_name || 'Customer'),
        phone: String(raw.customerPhone || or.customer_phone || ''),
        line1: '',
        city: 'Madurai',
        state: 'Tamil Nadu',
        pincode: '625001',
        isDefault: true,
      },
      isInsideMadurai: raw.isInsideMadurai,
      delhiveryZone: raw.delhiveryZone,
      status: (raw.status || or.status || 'confirmed') as Order['status'],
      paymentStatus: (raw.paymentStatus || or.payment_status || 'none') as Order['paymentStatus'],
      paymentMethod: (raw.paymentMethod || or.payment_method || 'direct') as Order['paymentMethod'],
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
      source: raw.source || 'website',
      utmSource: raw.utmSource,
      utmCampaign: raw.utmCampaign,
      giftMessage: raw.giftMessage,
      notes: raw.notes || '',
      awbNumber: raw.awbNumber || (or.awb ? String(or.awb) : or.awb_number ? String(or.awb_number) : undefined),
      courierName: raw.courierName || (or.courier_name ? String(or.courier_name) : undefined),
      packingChecklist: raw.packingChecklist || {
        rightItems: false,
        leakProofSeal: false,
        packingPhotoUrl: '',
        invoiceInside: false,
      },
      items: itemsByOrder.get(id) || [],
      events: Array.isArray(raw.events) ? raw.events : [],
      placedAt: String(raw.placedAt || fallbackNow),
      updatedAt: String(raw.updatedAt || or.updated_at || fallbackNow),
    };
  });

  const kv = new Map<string, unknown>();
  for (const r of rows.kv_store || []) {
    kv.set(String(r.key), unwrapJson(r.value_json));
  }

  return {
    products,
    batches: (rows.batches || []).map((r) => unwrapJson<Batch>(r.payload_json)),
    stockMovements: (rows.stock_movements || []).map((r) => unwrapJson<StockMovement>(r.payload_json)),
    stockReservations: (rows.stock_reservations || []).map((r) => unwrapJson<StockReservation>(r.payload_json)),
    customers: (rows.customers || []).map((r) => unwrapJson<Customer>(r.payload_json)),
    customerCarts: (rows.customer_carts || []).map((r) => unwrapJson<CustomerCartRecord>(r.payload_json)),
    addresses: (rows.addresses || []).map((r) => unwrapJson<Address>(r.payload_json)),
    orders,
    courierPartners: [],
    shippingRule: (kv.get('shippingRule') as ShippingRule) || DEFAULT_DIRECT_SHIPPING_RULE,
    shipments: [],
    codRemittances: [],
    claims: [],
    tickets: [],
    subscriptions: (rows.subscriptions || []).map((r) => unwrapJson<Subscription>(r.payload_json)),
    reviews: (rows.reviews || []).map((r) => unwrapJson<Review>(r.payload_json)),
    poll: kv.get('poll') as Poll,
    blogPosts: (kv.get('blogPosts') as BlogPost[]) || [],
    siteConfig: kv.get('siteConfig') as SiteConfig,
    promotionVersions: [],
    staff: (rows.staff_users || []).map((r) => unwrapJson<StaffUser>(r.payload_json)),
    auditLogs: (rows.audit_logs || []).map((r) => unwrapJson<AuditLogEntry>(r.payload_json)),
    notifications: (rows.notifications || []).map((r) => unwrapJson<NotificationItem>(r.payload_json)),
    settings: kv.get('settings') as StoreSettings,
    stockAlerts: (rows.stock_alerts || []).map((a) => ({
      id: String(a.id),
      variantId: String(a.variant_id),
      phone: String(a.phone),
      createdAt: String(a.created_at),
    })),
    newsletterSubscribers: (rows.newsletter_subscribers || []).map((n) => ({
      phone: String(n.phone),
      consentAt: String(n.consent_at),
    })),
    wholesaleEnquiries: (rows.wholesale_enquiries || []).map((r) =>
      unwrapJson<AuraDatabase['wholesaleEnquiries'][number]>(r.payload_json)
    ),
    contactEnquiries: (rows.contact_enquiries || []).map((r) =>
      unwrapJson<AuraDatabase['contactEnquiries'][number]>(r.payload_json)
    ),
    eventSeq: Number(kv.get('eventSeq') || 0),
    cleanMigrationV2: Boolean(kv.get('cleanMigrationV2') ?? true),
  };
}

const PG_TABLES_CLEAR_ORDER = [
  'order_items',
  'orders',
  'product_variants',
  'products',
  'batches',
  'customers',
  'customer_carts',
  'addresses',
  'stock_movements',
  'stock_reservations',
  'reviews',
  'subscriptions',
  'wholesale_enquiries',
  'contact_enquiries',
  'newsletter_subscribers',
  'stock_alerts',
  'staff_users',
  'audit_logs',
  'notifications',
] as const;

const STAT_TABLES = [
  'products',
  'product_variants',
  'batches',
  'customers',
  'customer_carts',
  'addresses',
  'orders',
  'order_items',
  'reviews',
  'staff_users',
  'kv_store',
] as const;

export interface CustomerAuthAccountRow {
  customerId: string;
  email: string;
  phone: string;
  passwordHash: string;
  provider: string;
  createdAt: string;
  updatedAt: string;
}

export interface CustomerSessionRow {
  tokenHash: string;
  customerId: string;
  guestId?: string | null;
  expiresAt: string;
  createdAt: string;
  lastSeenAt: string;
}

export interface SupabaseSelectOnePingResult {
  ok: boolean;
  status: 'online' | 'offline';
  query: 'SELECT 1';
  result: number | null;
  latencyMs: number;
  checkedAt: string;
  projectRef: string;
  mode: SupabaseConfig['mode'];
  error: string | null;
}

export class SupabaseStorageManager {
  public readonly config: SupabaseConfig;
  private pgPool: Pool | null = null;
  private sbClient: SupabaseClient | null = null;
  private connected = false;
  private lastSyncedAt: string | null = null;
  private lastError: string | null = null;
  private writeChain: Promise<void> = Promise.resolve();
  private writeMutex: Promise<void> = Promise.resolve();
  private pendingState: PersistedAuraDatabase | null = null;
  private inFlightWrites = 0;
  private ordersQueryLogs: SupabaseOrdersQueryLogEntry[] = [];
  private memoryAuthAccounts = new Map<string, CustomerAuthAccountRow>();
  private memorySessions = new Map<string, CustomerSessionRow>();
  private memoryAdminAuth: AdminAuthRecord | null = null;
  private adminAuthTableEnsured = false;

  constructor(envSource: NodeJS.ProcessEnv = process.env) {
    this.config = getSupabaseConfig(envSource);
    const isServerless = Boolean(envSource.VERCEL || envSource.AWS_LAMBDA_FUNCTION_NAME);
    if (this.config.mode === 'supabase_postgres') {
      this.pgPool = new Pool({
        connectionString: this.config.dbUrl,
        ssl: { rejectUnauthorized: false },
        max: isServerless ? 3 : 8,
        connectionTimeoutMillis: 10000,
        idleTimeoutMillis: isServerless ? 5000 : 30000,
        allowExitOnIdle: isServerless,
      });
    } else if (this.config.mode === 'supabase_api') {
      this.sbClient = createClient(this.config.url, this.config.serviceRoleKey, {
        auth: { persistSession: false, autoRefreshToken: false },
      });
    }
  }

  public getStatus(): SupabaseStorageStatus {
    return {
      mode: this.connected ? this.config.mode : 'sqlite_fallback',
      projectRef: this.config.projectRef,
      url: this.config.url,
      connected: this.connected,
      lastSyncedAt: this.lastSyncedAt,
      lastError: this.lastError,
    };
  }

  public async pingSelectOne(): Promise<SupabaseSelectOnePingResult> {
    const startedAt = Date.now();
    const checkedAt = new Date(startedAt).toISOString();

    if (this.config.mode !== 'supabase_postgres' || !this.pgPool) {
      return {
        ok: false,
        status: 'offline',
        query: 'SELECT 1',
        result: null,
        latencyMs: 0,
        checkedAt,
        projectRef: this.config.projectRef,
        mode: this.config.mode,
        error: 'Supabase PostgreSQL connection is not configured',
      };
    }

    try {
      const res = await this.pgPool.query<{ alive: number }>('SELECT 1 AS alive');
      const latencyMs = Math.max(0, Date.now() - startedAt);
      const aliveValue = Number(res.rows?.[0]?.alive);
      if (aliveValue === 1) {
        this.connected = true;
        this.lastError = null;
        return {
          ok: true,
          status: 'online',
          query: 'SELECT 1',
          result: 1,
          latencyMs,
          checkedAt,
          projectRef: this.config.projectRef,
          mode: this.config.mode,
          error: null,
        };
      }
      this.connected = false;
      return {
        ok: false,
        status: 'offline',
        query: 'SELECT 1',
        result: Number.isFinite(aliveValue) ? aliveValue : null,
        latencyMs,
        checkedAt,
        projectRef: this.config.projectRef,
        mode: this.config.mode,
        error: 'Unexpected response from Supabase SELECT 1 check',
      };
    } catch (err) {
      const latencyMs = Math.max(0, Date.now() - startedAt);
      this.connected = false;
      this.lastError = err instanceof Error ? err.message : String(err);
      console.warn('[SupabaseHeartbeat] SELECT 1 query failed:', this.lastError);
      return {
        ok: false,
        status: 'offline',
        query: 'SELECT 1',
        result: null,
        latencyMs,
        checkedAt,
        projectRef: this.config.projectRef,
        mode: this.config.mode,
        error: 'Unable to reach Supabase instance',
      };
    }
  }

  public async hydrate(fallbackState: PersistedAuraDatabase): Promise<PersistedAuraDatabase | null> {
    if (this.config.mode === 'sqlite_fallback') return null;

    try {
      if (this.pgPool) {
        // Fast cold-start path: only execute full schema DDL if core tables are missing
        const tableCheck = await this.pgPool
          .query(`SELECT to_regclass('public.orders') AS orders_tbl, to_regclass('public.customer_sessions') AS sessions_tbl, to_regclass('public.admin_auth') AS admin_auth_tbl`)
          .catch(() => ({ rows: [{ orders_tbl: null, sessions_tbl: null, admin_auth_tbl: null }] }));
        const hasCoreTables = Boolean(
          tableCheck.rows[0]?.orders_tbl &&
            tableCheck.rows[0]?.sessions_tbl &&
            tableCheck.rows[0]?.admin_auth_tbl
        );
        if (tableCheck.rows[0]?.admin_auth_tbl) {
          this.adminAuthTableEnsured = true;
        }
        if (!hasCoreTables) {
          const schemaPath = path.resolve(process.cwd(), 'supabase', 'schema.sql');
          if (fs.existsSync(schemaPath)) {
            const schemaSql = fs.readFileSync(schemaPath, 'utf-8');
            await this.pgPool.query(schemaSql);
            this.adminAuthTableEnsured = true;
          }
        }
        const loaded = await this.loadFromPostgres();
        this.connected = true;
        this.lastError = null;
        if (loaded) {
          this.lastSyncedAt = new Date().toISOString();
          console.info(`[Supabase PostgreSQL] Hydrated ${loaded.products.length} products & ${loaded.orders.length} orders from ${this.config.projectRef}`);
          return loaded;
        }
        await this.saveToPostgres(fallbackState);
        this.lastSyncedAt = new Date().toISOString();
        console.info(`[Supabase PostgreSQL] Initialized schema & migrated ${fallbackState.products.length} products to ${this.config.projectRef}`);
        return null;
      }

      if (this.sbClient) {
        const loaded = await this.loadFromSupabaseApi();
        this.connected = true;
        this.lastError = null;
        if (loaded) {
          this.lastSyncedAt = new Date().toISOString();
          console.info(`[Supabase API] Hydrated ${loaded.products.length} products & ${loaded.orders.length} orders from ${this.config.url}`);
          return loaded;
        }
        await this.saveToSupabaseApi(fallbackState);
        this.lastSyncedAt = new Date().toISOString();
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

  public hasPendingWrites(): boolean {
    return this.pendingState !== null || this.inFlightWrites > 0;
  }

  public async flushPendingWrites(): Promise<void> {
    if (this.config.mode === 'sqlite_fallback') return;
    await this.writeChain;
    await this.writeMutex;
  }

  public async reloadFromSupabase(): Promise<PersistedAuraDatabase | null> {
    if (this.config.mode === 'sqlite_fallback' || this.hasPendingWrites()) return null;
    try {
      await this.writeChain;
      await this.writeMutex;
      if (this.hasPendingWrites()) return null;
      let loaded: PersistedAuraDatabase | null = null;
      if (this.pgPool) {
        loaded = await this.loadFromPostgres();
      } else if (this.sbClient) {
        loaded = await this.loadFromSupabaseApi();
      }
      if (loaded) {
        this.connected = true;
        this.lastError = null;
        this.lastSyncedAt = new Date().toISOString();
      }
      return loaded;
    } catch (err) {
      this.lastError = err instanceof Error ? err.message : String(err);
      console.error('[Supabase] Live reload failed:', this.lastError);
      return null;
    }
  }

  private runSerializedWrite<T>(task: () => Promise<T>): Promise<T> {
    const next = this.writeMutex.then(task, task);
    this.writeMutex = next.then(
      () => undefined,
      () => undefined
    );
    return next;
  }

  public queueSave(state: PersistedAuraDatabase): void {
    if (!this.connected || this.config.mode === 'sqlite_fallback') return;
    this.pendingState = JSON.parse(JSON.stringify(state)) as PersistedAuraDatabase;
    this.writeChain = this.writeChain
      .then(async () => {
        const snapshot = this.pendingState;
        this.pendingState = null;
        if (!snapshot) return;
        const res = await this.saveNow(snapshot);
        if (!res.ok) {
          console.error('[Supabase] Background persist failed:', res.error);
        }
      })
      .catch((err) => {
        this.lastError = err instanceof Error ? err.message : String(err);
        console.error('[Supabase] Background persist error:', this.lastError);
      });
  }

  public async saveNow(state: PersistedAuraDatabase): Promise<{ ok: boolean; error?: string }> {
    if (this.config.mode === 'sqlite_fallback' || (!this.pgPool && !this.sbClient)) {
      return { ok: false, error: 'Supabase PostgreSQL is not configured in this deployment environment (missing SUPABASE_DB_URL / DATABASE_URL).' };
    }
    const snapshot = JSON.parse(JSON.stringify(state)) as PersistedAuraDatabase;
    this.inFlightWrites += 1;
    try {
      return await this.runSerializedWrite(async () => {
        try {
          if (this.pgPool) {
            await this.saveToPostgres(snapshot);
          } else if (this.sbClient) {
            await this.saveToSupabaseApi(snapshot);
          } else {
            return { ok: false, error: 'No active Supabase connection handle.' };
          }
          this.connected = true;
          this.lastSyncedAt = new Date().toISOString();
          this.lastError = null;
          return { ok: true };
        } catch (err) {
          this.lastError = err instanceof Error ? err.message : String(err);
          console.error('[Supabase] saveNow failed:', this.lastError);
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
  public async persistOrderTransactionDirect(params: {
    order: Order;
    customer: Customer;
    address?: Address | null;
    updatedBatches?: Batch[];
    updatedVariants?: Array<{ productId: string; variant: ProductVariant }>;
    stockMovements?: StockMovement[];
    reservation?: StockReservation | null;
    subscriptions?: Subscription[];
    notification?: NotificationItem | null;
    clearCartCustomerIds?: string[];
  }): Promise<{ ok: boolean; verifiedInSupabase: boolean; error?: string }> {
    if (this.config.mode === 'sqlite_fallback' || (!this.pgPool && !this.sbClient)) {
      return {
        ok: false,
        verifiedInSupabase: false,
        error: 'Supabase PostgreSQL is not configured in this deployment environment (missing SUPABASE_DB_URL / DATABASE_URL).',
      };
    }

    const started = Date.now();
    const nowIso = new Date().toISOString();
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
      clearCartCustomerIds = [],
    } = params;
    const { items: orderItems, ...orderMeta } = order;

    this.inFlightWrites += 1;
    try {
      return await this.runSerializedWrite(async () => {
        if (this.pgPool) {
          const client = await this.pgPool.connect();
          try {
            await client.query('BEGIN');

            // 1. Upsert customer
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
                customer.name || 'Customer',
                customer.phone || '',
                customer.email || '',
                customer.city || '',
                customer.pincode || '',
                customer.group || 'Regular',
                Number(customer.auraPoints || 0),
                Number(customer.walletPaise || 0),
                Number(customer.totalOrders || 0),
                Number(customer.totalSpentPaise || 0),
                Boolean(customer.blocked),
                customer.createdAt || nowIso,
                JSON.stringify(customer),
              ]
            );

            // 2. Upsert delivery address if provided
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
                  address.name || '',
                  address.phone || '',
                  address.line1 || '',
                  address.city || '',
                  address.state || '',
                  address.pincode || '',
                  Boolean(address.isDefault),
                  JSON.stringify(address),
                ]
              );
            }

            // 3. Upsert order row into public.orders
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
                order.customerName || customer.name || 'Customer',
                order.customerPhone || customer.phone || '',
                order.customerEmail || customer.email || '',
                order.status || 'confirmed',
                order.paymentMethod || 'direct',
                order.paymentStatus || 'none',
                Number(order.subtotalPaise || 0),
                Number(order.shippingPaise || 0),
                Number(order.totalPaise || 0),
                order.courierName || '',
                order.awbNumber || null,
                order.placedAt || nowIso,
                order.updatedAt || nowIso,
                JSON.stringify(orderMeta),
              ]
            );

            // 4. Upsert order_items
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
                  it.productId || '',
                  it.variantId || '',
                  it.nameEn || '',
                  it.sizeLabel || '',
                  Number(it.qty || 1),
                  Number(it.unitPricePaise || 0),
                  idx,
                  JSON.stringify(it),
                ]
              );
            }

            // 5. Update mutated batches & product_variants
            for (const b of updatedBatches) {
              await client.query(
                `UPDATE batches SET qty_available = $1, status = $2, payload_json = $3::jsonb WHERE id = $4`,
                [Number(b.qtyAvailable || 0), b.status || 'active', JSON.stringify(b), b.id]
              );
            }
            for (const { variant } of updatedVariants) {
              await client.query(
                `UPDATE product_variants SET on_hand = $1, reserved = $2, payload_json = $3::jsonb WHERE id = $4`,
                [Number(variant.onHand || 0), Number(variant.reserved || 0), JSON.stringify(variant), variant.id]
              );
            }

            // 6. Insert stock_movements
            for (const sm of stockMovements) {
              await client.query(
                `INSERT INTO stock_movements (id, variant_id, batch_id, delta_qty, reason, created_at, sort_order, payload_json)
                 VALUES ($1,$2,$3,$4,$5,$6,0,$7::jsonb)
                 ON CONFLICT (id) DO NOTHING`,
                [sm.id, sm.variantId || '', sm.batchNumber || null, Number(sm.qty || 0), sm.reason || `Order ${order.orderNumber}`, sm.createdAt || nowIso, JSON.stringify(sm)]
              );
            }

            // 7. Update stock reservation if converted
            if (reservation && reservation.id) {
              await client.query(
                `INSERT INTO stock_reservations (id, expires_at, sort_order, payload_json)
                 VALUES ($1,$2,0,$3::jsonb)
                 ON CONFLICT (id) DO UPDATE SET expires_at = EXCLUDED.expires_at, payload_json = EXCLUDED.payload_json`,
                [reservation.id, reservation.expiresAt || nowIso, JSON.stringify(reservation)]
              );
            }

            // 8. Insert subscriptions if any
            for (const sub of subscriptions) {
              await client.query(
                `INSERT INTO subscriptions (id, customer_id, status, sort_order, payload_json)
                 VALUES ($1,$2,$3,0,$4::jsonb)
                 ON CONFLICT (id) DO UPDATE SET status = EXCLUDED.status, payload_json = EXCLUDED.payload_json`,
                [sub.id, sub.customerId || customer.id, sub.status || 'active', JSON.stringify(sub)]
              );
            }

            // 9. Insert admin notification
            if (notification && notification.id) {
              await client.query(
                `INSERT INTO notifications (id, is_read, created_at, sort_order, payload_json)
                 VALUES ($1,$2,$3,0,$4::jsonb)
                 ON CONFLICT (id) DO NOTHING`,
                [notification.id, Boolean(notification.read), notification.createdAt || nowIso, JSON.stringify(notification)]
              );
            }

            // 10. Clear customer & guest cart rows
            for (const cid of clearCartCustomerIds) {
              if (cid) {
                await client.query('DELETE FROM customer_carts WHERE customer_id = $1', [cid]);
              }
            }

            // 11. Mandatory SELECT read-back verification before COMMIT
            const verifyRes = await client.query<{ id: string; order_number: string }>(
              'SELECT id, order_number FROM orders WHERE id = $1 LIMIT 1',
              [order.id]
            );
            const verified =
              verifyRes.rows.length === 1 &&
              verifyRes.rows[0].id === order.id &&
              verifyRes.rows[0].order_number === order.orderNumber;
            if (!verified) {
              throw new Error(`PostgreSQL read-back verification failed for order ${order.orderNumber}`);
            }

            await client.query('COMMIT');
            this.connected = true;
            this.lastSyncedAt = new Date().toISOString();
            this.lastError = null;
            this.recordOrdersQueryLog({
              table: 'orders',
              operation: 'insert',
              query: `ATOMIC TX INSERT INTO orders (${order.orderNumber}) + SELECT read-back COMMIT`,
              durationMs: Date.now() - started,
              rowCount: 1,
              ok: true,
              error: null,
            });
            return { ok: true, verifiedInSupabase: true };
          } catch (err) {
            await client.query('ROLLBACK').catch(() => {});
            const msg = err instanceof Error ? err.message : String(err);
            this.lastError = msg;
            this.recordOrdersQueryLog({
              table: 'orders',
              operation: 'insert',
              query: `ATOMIC TX INSERT INTO orders (${order.orderNumber})`,
              durationMs: Date.now() - started,
              rowCount: 0,
              ok: false,
              error: msg,
            });
            console.error('[Supabase] persistOrderTransactionDirect failed:', msg);
            return { ok: false, verifiedInSupabase: false, error: msg };
          } finally {
            client.release();
          }
        }

        if (this.sbClient) {
          try {
            const sb = this.sbClient;
            const { error: custErr } = await sb.from('customers').upsert(
              {
                id: customer.id,
                uid: customer.uid || null,
                name: customer.name || 'Customer',
                phone: customer.phone || '',
                email: customer.email || '',
                city: customer.city || '',
                pincode: customer.pincode || '',
                customer_group: customer.group || 'Regular',
                aura_points: Number(customer.auraPoints || 0),
                wallet_paise: Number(customer.walletPaise || 0),
                total_orders: Number(customer.totalOrders || 0),
                total_spent_paise: Number(customer.totalSpentPaise || 0),
                blocked: Boolean(customer.blocked),
                created_at: customer.createdAt || nowIso,
                sort_order: 0,
                payload_json: customer,
              },
              { onConflict: 'id' }
            );
            if (custErr) throw new Error(custErr.message);

            if (address && address.id) {
              const { error: addrErr } = await sb.from('addresses').upsert(
                {
                  id: address.id,
                  customer_id: address.customerId || customer.id,
                  name: address.name || '',
                  phone: address.phone || '',
                  line1: address.line1 || '',
                  city: address.city || '',
                  state: address.state || '',
                  pincode: address.pincode || '',
                  is_default: Boolean(address.isDefault),
                  sort_order: 0,
                  payload_json: address,
                },
                { onConflict: 'id' }
              );
              if (addrErr) throw new Error(addrErr.message);
            }

            const { error: ordErr } = await sb.from('orders').upsert(
              {
                id: order.id,
                order_number: order.orderNumber,
                invoice_number: order.invoiceNumber || `INV-${order.orderNumber}`,
                customer_id: order.customerId || customer.id,
                uid: order.uid || null,
                customer_name: order.customerName || customer.name || 'Customer',
                customer_phone: order.customerPhone || customer.phone || '',
                customer_email: order.customerEmail || customer.email || '',
                status: order.status || 'confirmed',
                payment_method: order.paymentMethod || 'direct',
                payment_status: order.paymentStatus || 'none',
                subtotal_paise: Number(order.subtotalPaise || 0),
                shipping_paise: Number(order.shippingPaise || 0),
                total_paise: Number(order.totalPaise || 0),
                courier_name: order.courierName || '',
                awb: order.awbNumber || null,
                placed_at: order.placedAt || nowIso,
                updated_at: order.updatedAt || nowIso,
                sort_order: 0,
                payload_json: orderMeta,
              },
              { onConflict: 'id' }
            );
            if (ordErr) throw new Error(ordErr.message);

            if (orderItems.length > 0) {
              const { error: itemsErr } = await sb.from('order_items').upsert(
                orderItems.map((it, idx) => ({
                  id: it.id || `${order.id}-item-${idx}`,
                  order_id: order.id,
                  product_id: it.productId || '',
                  variant_id: it.variantId || '',
                  name_en: it.nameEn || '',
                  size_label: it.sizeLabel || '',
                  qty: Number(it.qty || 1),
                  unit_price_paise: Number(it.unitPricePaise || 0),
                  sort_order: idx,
                  payload_json: it,
                })),
                { onConflict: 'id' }
              );
              if (itemsErr) throw new Error(itemsErr.message);
            }

            for (const cid of clearCartCustomerIds) {
              if (cid) await sb.from('customer_carts').delete().eq('customer_id', cid);
            }

            const { data: verifyRow, error: verifyErr } = await sb
              .from('orders')
              .select('id, order_number')
              .eq('id', order.id)
              .maybeSingle();
            if (verifyErr || !verifyRow || verifyRow.id !== order.id) {
              throw new Error(verifyErr?.message || `Supabase API read-back failed for ${order.orderNumber}`);
            }

            this.connected = true;
            this.lastSyncedAt = new Date().toISOString();
            this.lastError = null;
            return { ok: true, verifiedInSupabase: true };
          } catch (err) {
            const msg = err instanceof Error ? err.message : String(err);
            this.lastError = msg;
            return { ok: false, verifiedInSupabase: false, error: msg };
          }
        }

        return { ok: false, verifiedInSupabase: false, error: 'No active Supabase connection handle.' };
      });
    } finally {
      this.inFlightWrites = Math.max(0, this.inFlightWrites - 1);
    }
  }

  /**
   * Reads a single order + its items directly from Supabase PostgreSQL / API by order number or id,
   * guaranteeing fresh reads across refreshes and multiple server instances.
   */
  public async getOrderDirectByNumberOrId(identifier: string): Promise<Order | null> {
    const clean = String(identifier || '').trim();
    if (!clean) return null;
    try {
      if (this.pgPool) {
        const ordRes = await this.pgPool.query<Record<string, unknown>>(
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
        const itemsRes = await this.pgPool.query<Record<string, unknown>>(
          'SELECT id, order_id, payload_json FROM order_items WHERE order_id = $1 ORDER BY sort_order ASC',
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
          kv_store: [],
        });
        return reconstructed?.orders[0] || null;
      }

      if (this.sbClient) {
        const { data: ordRows } = await this.sbClient
          .from('orders')
          .select('*')
          .or(`order_number.ilike.${clean},id.eq.${clean}`)
          .limit(1);
        const or = (ordRows && ordRows[0]) as Record<string, unknown> | undefined;
        if (!or) return null;
        const { data: itemRows } = await this.sbClient
          .from('order_items')
          .select('*')
          .eq('order_id', String(or.id))
          .order('sort_order', { ascending: true });
        const reconstructed = reconstructAuraDatabaseFromRows({
          products: [],
          product_variants: [],
          batches: [],
          customers: [],
          customer_carts: [],
          addresses: [],
          orders: [or],
          order_items: (itemRows || []) as Array<Record<string, unknown>>,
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
          kv_store: [],
        });
        return reconstructed?.orders[0] || null;
      }
    } catch (err) {
      console.error('[Supabase] getOrderDirectByNumberOrId failed:', err instanceof Error ? err.message : err);
    }
    return null;
  }

  public async upsertCustomerCartDirect(record: CustomerCartRecord): Promise<{ ok: boolean; error?: string }> {
    const itemsCount = (record.lines || []).reduce((s, l) => s + Number(l.qty || 0), 0);
    const updatedAt = record.updatedAt || new Date().toISOString();
    if (this.config.mode === 'sqlite_fallback') return { ok: true };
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
            const { error } = await this.sbClient.from('customer_carts').upsert(
              {
                customer_id: record.customerId,
                uid: record.uid || null,
                items_count: itemsCount,
                updated_at: updatedAt,
                sort_order: 0,
                payload_json: record,
              },
              { onConflict: 'customer_id' }
            );
            if (error) throw new Error(error.message);
          }
          this.connected = true;
          this.lastSyncedAt = new Date().toISOString();
          return { ok: true };
        } catch (err) {
          const msg = err instanceof Error ? err.message : String(err);
          console.error('[Supabase] upsertCustomerCartDirect failed:', msg);
          return { ok: false, error: msg };
        }
      });
    } finally {
      this.inFlightWrites = Math.max(0, this.inFlightWrites - 1);
    }
  }

  public async getCustomerCartDirect(customerId: string): Promise<CustomerCartRecord | null> {
    if (!customerId) return null;
    try {
      if (this.pgPool) {
        const res = await this.pgPool.query<{ payload_json: unknown }>(
          'SELECT payload_json FROM customer_carts WHERE customer_id = $1 LIMIT 1',
          [customerId]
        );
        if (res.rows[0]?.payload_json) {
          return unwrapJson<CustomerCartRecord>(res.rows[0].payload_json);
        }
        return null;
      }
      if (this.sbClient) {
        const { data } = await this.sbClient
          .from('customer_carts')
          .select('payload_json')
          .eq('customer_id', customerId)
          .maybeSingle();
        if (data?.payload_json) return unwrapJson<CustomerCartRecord>(data.payload_json);
      }
    } catch (err) {
      console.error('[Supabase] getCustomerCartDirect error:', err instanceof Error ? err.message : err);
    }
    return null;
  }

  public async deleteCustomerCartDirect(customerId: string): Promise<void> {
    if (!customerId) return;
    try {
      await this.runSerializedWrite(async () => {
        if (this.pgPool) {
          await this.pgPool.query('DELETE FROM customer_carts WHERE customer_id = $1', [customerId]);
        } else if (this.sbClient) {
          await this.sbClient.from('customer_carts').delete().eq('customer_id', customerId);
        }
      });
    } catch (err) {
      console.error('[Supabase] deleteCustomerCartDirect error:', err instanceof Error ? err.message : err);
    }
  }

  public async upsertCustomerAuthAccount(acct: CustomerAuthAccountRow): Promise<void> {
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
      const { error } = await this.sbClient.from('customer_auth_accounts').upsert(
        {
          customer_id: acct.customerId,
          email: acct.email,
          phone: acct.phone,
          password_hash: acct.passwordHash,
          provider: acct.provider,
          created_at: acct.createdAt,
          updated_at: acct.updatedAt,
        },
        { onConflict: 'customer_id' }
      );
      if (error) throw new Error(error.message);
    }
  }

  public async findCustomerAuthAccountByEmail(email: string): Promise<CustomerAuthAccountRow | null> {
    const clean = email.trim().toLowerCase();
    if (!clean) return null;
    if (this.pgPool) {
      const res = await this.pgPool.query<{
        customer_id: string;
        email: string;
        phone: string;
        password_hash: string;
        provider: string;
        created_at: string;
        updated_at: string;
      }>('SELECT customer_id, email, phone, password_hash, provider, created_at, updated_at FROM customer_auth_accounts WHERE lower(email) = $1 LIMIT 1', [clean]);
      const row = res.rows[0];
      if (!row) return null;
      return {
        customerId: row.customer_id,
        email: row.email,
        phone: row.phone,
        passwordHash: row.password_hash,
        provider: row.provider,
        createdAt: row.created_at,
        updatedAt: row.updated_at,
      };
    }
    if (this.sbClient) {
      const { data } = await this.sbClient
        .from('customer_auth_accounts')
        .select('*')
        .ilike('email', clean)
        .maybeSingle();
      if (!data) return null;
      return {
        customerId: String(data.customer_id),
        email: String(data.email || ''),
        phone: String(data.phone || ''),
        passwordHash: String(data.password_hash || ''),
        provider: String(data.provider || 'email'),
        createdAt: String(data.created_at || ''),
        updatedAt: String(data.updated_at || ''),
      };
    }
    for (const acct of this.memoryAuthAccounts.values()) {
      if (acct.email.toLowerCase() === clean) return acct;
    }
    return null;
  }

  public async updateCustomerPasswordHash(customerId: string, passwordHash: string): Promise<void> {
    const nowIso = new Date().toISOString();
    const existing = this.memoryAuthAccounts.get(customerId);
    if (existing) {
      existing.passwordHash = passwordHash;
      existing.updatedAt = nowIso;
    }
    if (this.pgPool) {
      await this.pgPool.query(
        'UPDATE customer_auth_accounts SET password_hash = $1, updated_at = $2 WHERE customer_id = $3',
        [passwordHash, nowIso, customerId]
      );
    } else if (this.sbClient) {
      await this.sbClient
        .from('customer_auth_accounts')
        .update({ password_hash: passwordHash, updated_at: nowIso })
        .eq('customer_id', customerId);
    }
  }

  public async createCustomerSession(session: CustomerSessionRow): Promise<void> {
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
      const { error } = await this.sbClient.from('customer_sessions').upsert(
        {
          token_hash: session.tokenHash,
          customer_id: session.customerId,
          guest_id: session.guestId || null,
          expires_at: session.expiresAt,
          created_at: session.createdAt,
          last_seen_at: session.lastSeenAt,
        },
        { onConflict: 'token_hash' }
      );
      if (error) throw new Error(error.message);
    }
  }

  public async getCustomerSessionByTokenHash(tokenHash: string): Promise<CustomerSessionRow | null> {
    if (!tokenHash) return null;
    if (this.pgPool) {
      const res = await this.pgPool.query<{
        token_hash: string;
        customer_id: string;
        guest_id: string | null;
        expires_at: string;
        created_at: string;
        last_seen_at: string;
      }>(
        'SELECT token_hash, customer_id, guest_id, expires_at, created_at, last_seen_at FROM customer_sessions WHERE token_hash = $1 LIMIT 1',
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
        lastSeenAt: row.last_seen_at,
      };
    }
    if (this.sbClient) {
      const { data } = await this.sbClient
        .from('customer_sessions')
        .select('*')
        .eq('token_hash', tokenHash)
        .maybeSingle();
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
        lastSeenAt: String(data.last_seen_at),
      };
    }
    const mem = this.memorySessions.get(tokenHash);
    if (!mem || Date.parse(mem.expiresAt) < Date.now()) return null;
    return mem;
  }

  public async deleteCustomerSessionByTokenHash(tokenHash: string): Promise<void> {
    if (!tokenHash) return;
    this.memorySessions.delete(tokenHash);
    try {
      if (this.pgPool) {
        await this.pgPool.query('DELETE FROM customer_sessions WHERE token_hash = $1', [tokenHash]);
      } else if (this.sbClient) {
        await this.sbClient.from('customer_sessions').delete().eq('token_hash', tokenHash);
      }
    } catch {
      // ignore cleanup failure
    }
  }

  private async ensureAdminAuthTable(): Promise<void> {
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

  public async getAdminAuthRecord(): Promise<AdminAuthRecord | null> {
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
        const rec: AdminAuthRecord = {
          id: String(r.id),
          username: String(r.username),
          passwordHash: String(r.password_hash),
          activeSessionTokenHash: r.active_session_token_hash ? String(r.active_session_token_hash) : null,
          activeSessionId: r.active_session_id ? String(r.active_session_id) : null,
          activeSessionDevice: r.active_session_device ? String(r.active_session_device) : null,
          activeSessionStartedAt: r.active_session_started_at ? String(r.active_session_started_at) : null,
          activeSessionLastSeenAt: r.active_session_last_seen_at ? String(r.active_session_last_seen_at) : null,
          activeSessionExpiresAt: r.active_session_expires_at ? String(r.active_session_expires_at) : null,
          updatedAt: String(r.updated_at),
        };
        this.memoryAdminAuth = rec;
        return rec;
      }
      if (this.sbClient) {
        const { data } = await this.sbClient
          .from('admin_auth')
          .select('*')
          .eq('id', 'primary')
          .maybeSingle();
        if (!data) return null;
        const rec: AdminAuthRecord = {
          id: String(data.id),
          username: String(data.username),
          passwordHash: String(data.password_hash),
          activeSessionTokenHash: data.active_session_token_hash ? String(data.active_session_token_hash) : null,
          activeSessionId: data.active_session_id ? String(data.active_session_id) : null,
          activeSessionDevice: data.active_session_device ? String(data.active_session_device) : null,
          activeSessionStartedAt: data.active_session_started_at ? String(data.active_session_started_at) : null,
          activeSessionLastSeenAt: data.active_session_last_seen_at ? String(data.active_session_last_seen_at) : null,
          activeSessionExpiresAt: data.active_session_expires_at ? String(data.active_session_expires_at) : null,
          updatedAt: String(data.updated_at),
        };
        this.memoryAdminAuth = rec;
        return rec;
      }
    } catch (err) {
      console.error('[AdminAuth] Read error:', err instanceof Error ? err.message : err);
    }
    return this.memoryAdminAuth;
  }

  public async upsertAdminAuthRecord(record: AdminAuthRecord): Promise<void> {
    this.memoryAdminAuth = { ...record, id: 'primary' };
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
          'primary',
          record.username,
          record.passwordHash,
          record.activeSessionTokenHash,
          record.activeSessionId,
          record.activeSessionDevice,
          record.activeSessionStartedAt,
          record.activeSessionLastSeenAt,
          record.activeSessionExpiresAt,
          record.updatedAt,
        ]
      );
      return;
    }
    if (this.sbClient) {
      const { error } = await this.sbClient.from('admin_auth').upsert(
        {
          id: 'primary',
          username: record.username,
          password_hash: record.passwordHash,
          active_session_token_hash: record.activeSessionTokenHash,
          active_session_id: record.activeSessionId,
          active_session_device: record.activeSessionDevice,
          active_session_started_at: record.activeSessionStartedAt,
          active_session_last_seen_at: record.activeSessionLastSeenAt,
          active_session_expires_at: record.activeSessionExpiresAt,
          updated_at: record.updatedAt,
        },
        { onConflict: 'id' }
      );
      if (error) throw new Error(error.message);
    }
  }

  public async touchAdminSessionLastSeen(
    tokenHash: string,
    lastSeenAt: string,
    expiresAt: string
  ): Promise<void> {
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
        await this.sbClient
          .from('admin_auth')
          .update({
            active_session_last_seen_at: lastSeenAt,
            active_session_expires_at: expiresAt,
            updated_at: lastSeenAt,
          })
          .eq('id', 'primary')
          .eq('active_session_token_hash', tokenHash);
      }
    } catch {
      // non-fatal heartbeat update
    }
  }

  public async clearAdminActiveSession(expectedTokenHash?: string): Promise<void> {
    const nowIso = new Date().toISOString();
    if (
      this.memoryAdminAuth &&
      (!expectedTokenHash || this.memoryAdminAuth.activeSessionTokenHash === expectedTokenHash)
    ) {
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
        let query = this.sbClient
          .from('admin_auth')
          .update({
            active_session_token_hash: null,
            active_session_id: null,
            active_session_device: null,
            active_session_started_at: null,
            active_session_last_seen_at: null,
            active_session_expires_at: null,
            updated_at: nowIso,
          })
          .eq('id', 'primary');
        if (expectedTokenHash) {
          query = query.eq('active_session_token_hash', expectedTokenHash);
        }
        await query;
      }
    } catch {
      // ignore cleanup error
    }
  }

  public async getTableStats(): Promise<Record<string, number> | null> {
    if (!this.connected) return null;
    try {
      const stats: Record<string, number> = {};
      if (this.pgPool) {
        for (const t of STAT_TABLES) {
          const res = await this.pgPool.query<{ cnt: string }>(`SELECT COUNT(*)::text AS cnt FROM ${t}`);
          stats[t] = Number(res.rows[0]?.cnt || 0);
        }
        return stats;
      }
      if (this.sbClient) {
        for (const t of STAT_TABLES) {
          const { count } = await this.sbClient.from(t).select('*', { count: 'exact', head: true });
          stats[t] = Number(count || 0);
        }
        return stats;
      }
    } catch {
      return null;
    }
    return null;
  }

  private extractActiveProjectRef(): string | null {
    // Prefer extracting the actual project ref embedded in the live DB connection string
    // (e.g. postgres.<projectRef>@...pooler.supabase.com or db.<projectRef>.supabase.co)
    if (this.config?.dbUrl) {
      try {
        const parsed = new URL(this.config.dbUrl);
        const userParts = decodeURIComponent(parsed.username || '').split('.');
        if (userParts.length >= 2 && userParts[1]) {
          return userParts[1].trim();
        }
        const hostMatch = parsed.hostname.match(/^db\.([a-z0-9-]+)\.supabase\.co$/i);
        if (hostMatch?.[1]) {
          return hostMatch[1].trim();
        }
      } catch {
        // ignore URL parse error and fall back to config projectRef
      }
    }
    if (this.config?.url) {
      try {
        const parsed = new URL(this.config.url);
        const hostMatch = parsed.hostname.match(/^([a-z0-9-]+)\.supabase\.co$/i);
        if (hostMatch?.[1]) return hostMatch[1].trim();
      } catch {
        // ignore
      }
    }
    return this.config?.projectRef || null;
  }

  /**
   * Probes the live Supabase REST API gateway heartbeat (anti-cache, strict HTTPS allowlist).
   */
  public async probeSupabaseApiHeartbeat(): Promise<SupabaseApiHeartbeat> {
    const started = Date.now();
    const checkedAt = new Date().toISOString();
    const rawUrl = String(this.config?.url || '').trim();
    if (!rawUrl) {
      return {
        ok: false,
        endpointHost: null,
        httpStatus: null,
        latencyMs: Date.now() - started,
        checkedAt,
        error: 'SUPABASE_URL is not configured.',
      };
    }

    let endpoint: URL;
    try {
      endpoint = new URL('/rest/v1/', rawUrl);
      if (endpoint.protocol !== 'https:' || !endpoint.hostname.endsWith('.supabase.co')) {
        throw new Error('Supabase API URL must use HTTPS on a .supabase.co host.');
      }
    } catch (err) {
      return {
        ok: false,
        endpointHost: null,
        httpStatus: null,
        latencyMs: Date.now() - started,
        checkedAt,
        error: err instanceof Error ? err.message : 'Invalid Supabase API URL.',
      };
    }

    const headers: Record<string, string> = {
      Accept: 'application/json',
      'Cache-Control': 'no-cache',
    };
    const apiKey = this.config.serviceRoleKey || String(process.env.SUPABASE_ANON_KEY || '').trim();
    if (apiKey && !isPlaceholderSecret(apiKey)) {
      headers.apikey = apiKey;
    }

    try {
      const res = await fetch(endpoint.toString(), {
        method: 'GET',
        headers,
        cache: 'no-store',
        signal: AbortSignal.timeout(4000),
      });
      // HTTP 200 (with apikey) or HTTP 401 (PostgREST gateway responding without apikey) both confirm
      // the live remote Supabase API endpoint is reachable and healthy (non-5xx).
      const gatewayAlive = res.status >= 200 && res.status < 500;
      return {
        ok: gatewayAlive,
        endpointHost: endpoint.hostname,
        httpStatus: res.status,
        latencyMs: Date.now() - started,
        checkedAt,
        error: gatewayAlive ? null : `Supabase API gateway returned HTTP ${res.status}`,
      };
    } catch (err) {
      return {
        ok: false,
        endpointHost: endpoint.hostname,
        httpStatus: null,
        latencyMs: Date.now() - started,
        checkedAt,
        error: err instanceof Error ? err.message : 'Supabase API heartbeat timed out.',
      };
    }
  }

  /**
   * Lists recent active Supabase customer sessions with masked token hashes (zero raw secrets).
   */
  public async listActiveSessionSummaries(limit = 10): Promise<
    Array<{
      tokenHashMasked: string;
      customerId: string;
      guestId: string | null;
      expiresAt: string;
      lastSeenAt: string;
      active: boolean;
    }>
  > {
    const safeLimit = Math.max(1, Math.min(50, Math.floor(limit)));
    const nowMs = Date.now();
    const mask = (h: string) => (h.length > 12 ? `sha256:${h.slice(0, 8)}...${h.slice(-4)}` : 'sha256:****');
    try {
      if (this.pgPool) {
        const res = await this.pgPool.query<{
          token_hash: string;
          customer_id: string;
          guest_id: string | null;
          expires_at: string;
          last_seen_at: string;
        }>(
          'SELECT token_hash, customer_id, guest_id, expires_at, last_seen_at FROM customer_sessions ORDER BY last_seen_at DESC LIMIT $1',
          [safeLimit]
        );
        return res.rows.map((r) => ({
          tokenHashMasked: mask(r.token_hash),
          customerId: r.customer_id,
          guestId: r.guest_id,
          expiresAt: r.expires_at,
          lastSeenAt: r.last_seen_at,
          active: Date.parse(r.expires_at) > nowMs,
        }));
      }
      if (this.sbClient) {
        const { data } = await this.sbClient
          .from('customer_sessions')
          .select('token_hash, customer_id, guest_id, expires_at, last_seen_at')
          .order('last_seen_at', { ascending: false })
          .limit(safeLimit);
        return (data || []).map((r: Record<string, unknown>) => ({
          tokenHashMasked: mask(String(r.token_hash || '')),
          customerId: String(r.customer_id || ''),
          guestId: r.guest_id ? String(r.guest_id) : null,
          expiresAt: String(r.expires_at || ''),
          lastSeenAt: String(r.last_seen_at || ''),
          active: Date.parse(String(r.expires_at || '')) > nowMs,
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
  public async pingConnectivity(): Promise<SupabaseConnectivityProbe> {
    const started = Date.now();
    const currentMode = this.getStatus().mode;
    const expectedProjectRef = this.config?.projectRef || null;
    const activeProjectRef = this.extractActiveProjectRef();

    const apiHeartbeatPromise = this.probeSupabaseApiHeartbeat();

    if (!this.connected || (!this.pgPool && !this.sbClient)) {
      const apiHeartbeat = await apiHeartbeatPromise;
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
        error: this.lastError || 'Supabase database client is not connected.',
      };
    }

    try {
      if (this.pgPool) {
        const [res, apiHeartbeat] = await Promise.all([
          this.pgPool.query<{
            ok: number;
            db_name: string;
            server_now_utc: string;
            orders: string;
            customers: string;
            customer_carts: string;
            products: string;
            customer_sessions: string;
          }>(`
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
          apiHeartbeatPromise,
        ]);
        const row = res.rows[0];
        this.lastError = null;
        return {
          reachable: Number(row?.ok) === 1,
          mode: currentMode,
          projectRef: activeProjectRef,
          expectedProjectRef,
          databaseName: row?.db_name || null,
          serverNowUtc: row?.server_now_utc || new Date().toISOString(),
          latencyMs: Date.now() - started,
          apiHeartbeat,
          tableCounts: {
            orders: Number(row?.orders || 0),
            customers: Number(row?.customers || 0),
            customer_carts: Number(row?.customer_carts || 0),
            products: Number(row?.products || 0),
            customer_sessions: Number(row?.customer_sessions || 0),
          },
          error: null,
        };
      }

      if (this.sbClient) {
        const [ordersRes, customersRes, cartsRes, productsRes, sessionsRes, apiHeartbeat] = await Promise.all([
          this.sbClient.from('orders').select('*', { count: 'exact', head: true }),
          this.sbClient.from('customers').select('*', { count: 'exact', head: true }),
          this.sbClient.from('customer_carts').select('*', { count: 'exact', head: true }),
          this.sbClient.from('products').select('*', { count: 'exact', head: true }),
          this.sbClient.from('customer_sessions').select('*', { count: 'exact', head: true }),
          apiHeartbeatPromise,
        ]);
        const firstErr =
          ordersRes.error || customersRes.error || cartsRes.error || productsRes.error || sessionsRes.error;
        if (firstErr) {
          throw new Error(firstErr.message);
        }
        this.lastError = null;
        return {
          reachable: true,
          mode: currentMode,
          projectRef: activeProjectRef,
          expectedProjectRef,
          databaseName: 'postgres',
          serverNowUtc: new Date().toISOString(),
          latencyMs: Date.now() - started,
          apiHeartbeat,
          tableCounts: {
            orders: Number(ordersRes.count || 0),
            customers: Number(customersRes.count || 0),
            customer_carts: Number(cartsRes.count || 0),
            products: Number(productsRes.count || 0),
            customer_sessions: Number(sessionsRes.count || 0),
          },
          error: null,
        };
      }
    } catch (err) {
      const apiHeartbeat = await apiHeartbeatPromise.catch(() => null);
      const msg = err instanceof Error ? err.message : 'Supabase ping failed';
      this.lastError = msg;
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
        error: msg,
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
      error: 'No active Supabase pool or client.',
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
  public async runAuthenticatedCartSessionDiagnostic(): Promise<AuthenticatedCartSessionCheckResult> {
    const started = Date.now();
    const checkedAt = new Date().toISOString();
    const suffix = `${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
    const customerId = `diag-cart-sess-${suffix}`;
    const rawToken = crypto.randomBytes(24).toString('hex');
    const tokenHash = crypto.createHash('sha256').update(rawToken).digest('hex');
    const sessionIdMasked = `sha256:${tokenHash.slice(0, 8)}...${tokenHash.slice(-4)}`;

    if (!this.connected || (!this.pgPool && !this.sbClient)) {
      return {
        ok: false,
        sessionIdMasked,
        customerId,
        table: 'public.customer_carts',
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
        error: this.lastError || 'Supabase is not connected.',
      };
    }

    const expiresAt = new Date(Date.now() + 10 * 60 * 1000).toISOString();
    const diagnosticCart: CustomerCartRecord = {
      customerId,
      uid: customerId,
      lines: [
        {
          productId: 'prod-coconut',
          variantId: 'var-coconut-1l',
          qty: 2,
        },
      ],
      appliedCoupon: 'DIAG_PERSIST',
      updatedAt: checkedAt,
    };

    return this.runSerializedWrite(async () => {
      let sessionCreated = false;
      let sessionVerified = false;
      let cartWritten = false;
      let cartReadBackVerified = false;
      let rehydratedAcrossSession = false;
      let cleanedUp = false;
      let readBackItemCount = 0;
      let errorMsg: string | null = null;

      try {
        // Step 1: Create authenticated session in public.customer_sessions
        await this.createCustomerSession({
          tokenHash,
          customerId,
          guestId: `diag-guest-${suffix}`,
          expiresAt,
          createdAt: checkedAt,
          lastSeenAt: checkedAt,
        });
        sessionCreated = true;

        // Step 2: Immediately read back session from Supabase
        const verifiedSession = await this.getCustomerSessionByTokenHash(tokenHash);
        sessionVerified = Boolean(
          verifiedSession &&
            verifiedSession.customerId === customerId &&
            verifiedSession.tokenHash === tokenHash
        );
        if (!sessionVerified) {
          throw new Error('Created Supabase session could not be read back from public.customer_sessions.');
        }

        // Step 3: Authenticated write to public.customer_carts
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
          const { error: upsertErr } = await this.sbClient.from('customer_carts').upsert(
            {
              customer_id: customerId,
              uid: customerId,
              items_count: itemsCount,
              updated_at: checkedAt,
              sort_order: 0,
              payload_json: diagnosticCart,
            },
            { onConflict: 'customer_id' }
          );
          if (upsertErr) throw new Error(upsertErr.message);
        }
        cartWritten = true;

        // Step 4: Immediate read-back from public.customer_carts
        const readBackCart = await this.getCustomerCartDirect(customerId);
        readBackItemCount = (readBackCart?.lines || []).reduce((sum, l) => sum + Number(l.qty || 0), 0);
        cartReadBackVerified = Boolean(
          readBackCart &&
            readBackCart.customerId === customerId &&
            readBackCart.appliedCoupon === 'DIAG_PERSIST' &&
            readBackItemCount === 2 &&
            readBackCart.lines?.[0]?.productId === 'prod-coconut'
        );

        // Step 5: Simulate cross-session / page-refresh rehydration (resolve tokenHash -> customerId -> live cart)
        const refreshedSession = await this.getCustomerSessionByTokenHash(tokenHash);
        const rehydratedCart = refreshedSession
          ? await this.getCustomerCartDirect(refreshedSession.customerId)
          : null;
        rehydratedAcrossSession = Boolean(
          refreshedSession &&
            rehydratedCart &&
            rehydratedCart.lines?.length === 1 &&
            rehydratedCart.lines[0].qty === 2
        );
      } catch (err) {
        errorMsg = err instanceof Error ? err.message : 'Authenticated cart session diagnostic failed.';
      } finally {
        let cartDeleted = !cartWritten;
        let sessionDeleted = !sessionCreated;
        try {
          if (this.pgPool) {
            if (cartWritten) {
              const delCart = await this.pgPool.query('DELETE FROM customer_carts WHERE customer_id = $1', [customerId]);
              cartDeleted = (delCart.rowCount || 0) >= 1;
            }
            if (sessionCreated) {
              const delSess = await this.pgPool.query('DELETE FROM customer_sessions WHERE token_hash = $1', [tokenHash]);
              sessionDeleted = (delSess.rowCount || 0) >= 1;
            }
          } else if (this.sbClient) {
            if (cartWritten) {
              const { error: e1 } = await this.sbClient.from('customer_carts').delete().eq('customer_id', customerId);
              cartDeleted = !e1;
            }
            if (sessionCreated) {
              const { error: e2 } = await this.sbClient.from('customer_sessions').delete().eq('token_hash', tokenHash);
              sessionDeleted = !e2;
            }
          }
          this.memorySessions.delete(tokenHash);
          cleanedUp = cartDeleted && sessionDeleted;
        } catch (cleanupErr) {
          const cMsg = cleanupErr instanceof Error ? cleanupErr.message : 'Cleanup DELETE failed';
          errorMsg = errorMsg ? `${errorMsg}; cleanup failed: ${cMsg}` : `Cleanup failed: ${cMsg}`;
          cleanedUp = false;
        }
      }

      const ok =
        sessionCreated &&
        sessionVerified &&
        cartWritten &&
        cartReadBackVerified &&
        rehydratedAcrossSession &&
        cleanedUp &&
        !errorMsg;

      return {
        ok,
        sessionIdMasked,
        customerId,
        table: 'public.customer_carts',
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
        error: errorMsg,
      };
    });
  }

  /**
   * Executes a real sanity test write operation to public.orders:
   * 1) INSERT a uniquely tagged synthetic diagnostic order
   * 2) SELECT read-back verification of the written row
   * 3) Guaranteed DELETE cleanup in finally so zero synthetic rows remain
   */
  public async runOrdersTableSanityWrite(): Promise<OrdersWriteSanityCheckResult> {
    const started = Date.now();
    const checkedAt = new Date().toISOString();
    const suffix = `${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
    const orderId = `diag-sanity-${suffix}`;
    const orderNumber = `DIAG-SANITY-${suffix.toUpperCase()}`;
    const invoiceNumber = `INV-DIAG-${suffix.toUpperCase()}`;

    if (!this.connected || (!this.pgPool && !this.sbClient)) {
      return {
        ok: false,
        orderId,
        orderNumber,
        inserted: false,
        readBackVerified: false,
        cleanedUp: false,
        durationMs: Date.now() - started,
        checkedAt,
        error: this.lastError || 'Supabase is not connected.',
      };
    }

    const payloadJson = {
      id: orderId,
      orderNumber,
      invoiceNumber,
      customerId: 'diag-sanity-probe',
      customerName: 'Supabase Connectivity Sanity Probe',
      customerPhone: '',
      customerEmail: '',
      status: 'cancelled',
      paymentMethod: 'direct',
      paymentStatus: 'none',
      totalPaise: 0,
      placedAt: checkedAt,
      updatedAt: checkedAt,
      diagnosticProbe: true,
    };

    return this.runSerializedWrite(async () => {
      let inserted = false;
      let readBackVerified = false;
      let cleanedUp = false;
      let errorMsg: string | null = null;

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
              'diag-sanity-probe',
              'Supabase Connectivity Sanity Probe',
              checkedAt,
              JSON.stringify(payloadJson),
            ]
          );
          inserted = true;

          const verifyRes = await this.pgPool.query<{ id: string; order_number: string }>(
            'SELECT id, order_number FROM orders WHERE id = $1 LIMIT 1',
            [orderId]
          );
          readBackVerified =
            verifyRes.rows.length === 1 &&
            verifyRes.rows[0].id === orderId &&
            verifyRes.rows[0].order_number === orderNumber;
        } else if (this.sbClient) {
          const { error: insErr } = await this.sbClient.from('orders').insert({
            id: orderId,
            order_number: orderNumber,
            invoice_number: invoiceNumber,
            customer_id: 'diag-sanity-probe',
            uid: null,
            customer_name: 'Supabase Connectivity Sanity Probe',
            customer_phone: '',
            customer_email: '',
            status: 'cancelled',
            payment_method: 'direct',
            payment_status: 'none',
            subtotal_paise: 0,
            shipping_paise: 0,
            total_paise: 0,
            courier_name: 'Diagnostic Probe',
            awb: null,
            placed_at: checkedAt,
            updated_at: checkedAt,
            sort_order: 999999,
            payload_json: payloadJson,
          });
          if (insErr) throw new Error(insErr.message);
          inserted = true;

          const { data: readRow, error: selErr } = await this.sbClient
            .from('orders')
            .select('id, order_number')
            .eq('id', orderId)
            .maybeSingle();
          if (selErr) throw new Error(selErr.message);
          readBackVerified = Boolean(readRow && readRow.id === orderId && readRow.order_number === orderNumber);
        }
      } catch (err) {
        errorMsg = err instanceof Error ? err.message : 'Sanity write to public.orders failed';
      } finally {
        if (inserted) {
          try {
            if (this.pgPool) {
              const delRes = await this.pgPool.query('DELETE FROM orders WHERE id = $1', [orderId]);
              cleanedUp = (delRes.rowCount || 0) >= 1;
            } else if (this.sbClient) {
              const { error: delErr } = await this.sbClient.from('orders').delete().eq('id', orderId);
              cleanedUp = !delErr;
            }
          } catch (cleanupErr) {
            const cMsg = cleanupErr instanceof Error ? cleanupErr.message : 'Cleanup DELETE failed';
            errorMsg = errorMsg ? `${errorMsg}; cleanup failed: ${cMsg}` : `Cleanup failed: ${cMsg}`;
          }
        }
      }

      const ok = inserted && readBackVerified && cleanedUp && !errorMsg;
      const durationMs = Date.now() - started;
      this.recordOrdersQueryLog({
        operation: 'insert',
        table: 'orders',
        query: 'INSERT INTO orders (sanity check) -> SELECT read-back -> DELETE cleanup',
        durationMs,
        rowCount: ok ? 1 : 0,
        ok,
        error: errorMsg,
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
        error: errorMsg,
      };
    });
  }

  public getOrdersQueryLogs(): SupabaseOrdersQueryLogEntry[] {
    return [...this.ordersQueryLogs];
  }

  private recordOrdersQueryLog(entry: Omit<SupabaseOrdersQueryLogEntry, 'id' | 'executedAt'>): void {
    this.ordersQueryLogs.unshift({
      ...entry,
      id: `sql-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      executedAt: new Date().toISOString(),
    });
    if (this.ordersQueryLogs.length > 40) {
      this.ordersQueryLogs.length = 40;
    }
  }

  public async inspectOrdersTableLive(): Promise<{
    actualSqlColumns: string[];
    rlsPolicies: OrdersRlsPolicySummary[];
    rawOrders: Array<Record<string, unknown>>;
    rawOrderItems: Array<Record<string, unknown>>;
    queryLogs: SupabaseOrdersQueryLogEntry[];
  }> {
    if (this.pgPool) {
      const tSchema = Date.now();
      let actualSqlColumns: string[] = [];
      try {
        const colSql =
          "SELECT column_name FROM information_schema.columns WHERE table_schema = 'public' AND table_name = 'orders' ORDER BY ordinal_position ASC";
        const colRes = await this.pgPool.query<{ column_name: string }>(colSql);
        actualSqlColumns = colRes.rows.map((r) => r.column_name);
        this.recordOrdersQueryLog({
          table: 'orders',
          operation: 'schema',
          query: colSql,
          durationMs: Date.now() - tSchema,
          rowCount: actualSqlColumns.length,
          ok: true,
          error: null,
        });
      } catch (err) {
        const msg = err instanceof Error ? err.message : String(err);
        this.recordOrdersQueryLog({
          table: 'orders',
          operation: 'schema',
          query: 'information_schema.columns(public.orders)',
          durationMs: Date.now() - tSchema,
          rowCount: 0,
          ok: false,
          error: msg,
        });
      }

      const tOrders = Date.now();
      let rawOrders: Array<Record<string, unknown>> = [];
      try {
        const ordSql =
          'SELECT id, order_number, invoice_number, customer_id, uid, customer_name, customer_phone, customer_email, status, payment_method, payment_status, subtotal_paise, shipping_paise, total_paise, courier_name, awb, placed_at, updated_at, sort_order, payload_json FROM orders ORDER BY sort_order ASC';
        const ordRes = await this.pgPool.query(ordSql);
        rawOrders = ordRes.rows as Array<Record<string, unknown>>;
        this.recordOrdersQueryLog({
          table: 'orders',
          operation: 'select',
          query: ordSql,
          durationMs: Date.now() - tOrders,
          rowCount: rawOrders.length,
          ok: true,
          error: null,
        });
      } catch (err) {
        const msg = err instanceof Error ? err.message : String(err);
        this.recordOrdersQueryLog({
          table: 'orders',
          operation: 'select',
          query: 'SELECT * FROM orders ORDER BY sort_order ASC',
          durationMs: Date.now() - tOrders,
          rowCount: 0,
          ok: false,
          error: msg,
        });
      }

      const tItems = Date.now();
      let rawOrderItems: Array<Record<string, unknown>> = [];
      try {
        const itemsSql = 'SELECT id, order_id, variant_id, qty, sort_order, payload_json FROM order_items ORDER BY sort_order ASC';
        const itemsRes = await this.pgPool.query(itemsSql);
        rawOrderItems = itemsRes.rows as Array<Record<string, unknown>>;
        this.recordOrdersQueryLog({
          table: 'order_items',
          operation: 'select',
          query: itemsSql,
          durationMs: Date.now() - tItems,
          rowCount: rawOrderItems.length,
          ok: true,
          error: null,
        });
      } catch (err) {
        const msg = err instanceof Error ? err.message : String(err);
        this.recordOrdersQueryLog({
          table: 'order_items',
          operation: 'select',
          query: 'SELECT * FROM order_items ORDER BY sort_order ASC',
          durationMs: Date.now() - tItems,
          rowCount: 0,
          ok: false,
          error: msg,
        });
      }

      const tRls = Date.now();
      let rlsPolicies: OrdersRlsPolicySummary[] = [];
      try {
        const rlsSql =
          "SELECT policyname, cmd, roles, qual FROM pg_policies WHERE schemaname = 'public' AND tablename = 'orders' ORDER BY policyname ASC";
        const rlsRes = await this.pgPool.query<{
          policyname: string;
          cmd: string;
          roles: string[] | string;
          qual: string | null;
        }>(rlsSql);
        rlsPolicies = rlsRes.rows.map((r) => ({
          policyName: r.policyname,
          cmd: r.cmd,
          roles: Array.isArray(r.roles)
            ? r.roles
            : String(r.roles || '')
                .replace(/^\{|\}$/g, '')
                .split(',')
                .filter(Boolean),
          qual: r.qual || '',
        }));
        this.recordOrdersQueryLog({
          table: 'orders',
          operation: 'schema',
          query: rlsSql,
          durationMs: Date.now() - tRls,
          rowCount: rlsPolicies.length,
          ok: true,
          error: null,
        });
      } catch (err) {
        const msg = err instanceof Error ? err.message : String(err);
        this.recordOrdersQueryLog({
          table: 'orders',
          operation: 'schema',
          query: 'pg_policies(public.orders)',
          durationMs: Date.now() - tRls,
          rowCount: 0,
          ok: false,
          error: msg,
        });
      }

      return {
        actualSqlColumns,
        rlsPolicies,
        rawOrders,
        rawOrderItems,
        queryLogs: this.getOrdersQueryLogs(),
      };
    }

    if (this.sbClient) {
      const tOrders = Date.now();
      const { data: ordData, error: ordErr } = await this.sbClient
        .from('orders')
        .select('*')
        .order('sort_order', { ascending: true });
      const rawOrders = (ordData || []) as Array<Record<string, unknown>>;
      this.recordOrdersQueryLog({
        table: 'orders',
        operation: 'select',
        query: "supabase.from('orders').select('*').order('sort_order', { ascending: true })",
        durationMs: Date.now() - tOrders,
        rowCount: rawOrders.length,
        ok: !ordErr,
        error: ordErr ? ordErr.message : null,
      });

      const tItems = Date.now();
      const { data: itemData, error: itemErr } = await this.sbClient
        .from('order_items')
        .select('*')
        .order('sort_order', { ascending: true });
      const rawOrderItems = (itemData || []) as Array<Record<string, unknown>>;
      this.recordOrdersQueryLog({
        table: 'order_items',
        operation: 'select',
        query: "supabase.from('order_items').select('*').order('sort_order', { ascending: true })",
        durationMs: Date.now() - tItems,
        rowCount: rawOrderItems.length,
        ok: !itemErr,
        error: itemErr ? itemErr.message : null,
      });

      const actualSqlColumns = rawOrders[0] ? Object.keys(rawOrders[0]) : [];
      return {
        actualSqlColumns,
        rlsPolicies: [],
        rawOrders,
        rawOrderItems,
        queryLogs: this.getOrdersQueryLogs(),
      };
    }

    return {
      actualSqlColumns: [],
      rlsPolicies: [],
      rawOrders: [],
      rawOrderItems: [],
      queryLogs: this.getOrdersQueryLogs(),
    };
  }

  private async loadFromPostgres(): Promise<PersistedAuraDatabase | null> {
    if (!this.pgPool) return null;
    const countRes = await this.pgPool.query<{ cnt: string }>('SELECT COUNT(*)::text AS cnt FROM products');
    if (Number(countRes.rows[0]?.cnt || 0) === 0) return null;

    const q = async (sql: string, logTable?: 'orders' | 'order_items') => {
      const started = Date.now();
      try {
        const res = await this.pgPool!.query(sql);
        if (logTable) {
          this.recordOrdersQueryLog({
            table: logTable,
            operation: 'select',
            query: sql,
            durationMs: Date.now() - started,
            rowCount: res.rows.length,
            ok: true,
            error: null,
          });
        }
        return res.rows as Array<Record<string, unknown>>;
      } catch (err) {
        if (logTable) {
          this.recordOrdersQueryLog({
            table: logTable,
            operation: 'select',
            query: sql,
            durationMs: Date.now() - started,
            rowCount: 0,
            ok: false,
            error: err instanceof Error ? err.message : String(err),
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
      kv_store,
    ] = await Promise.all([
      q('SELECT id, payload_json FROM products ORDER BY sort_order ASC'),
      q('SELECT id, product_id, payload_json FROM product_variants ORDER BY sort_order ASC'),
      q('SELECT payload_json FROM batches ORDER BY sort_order ASC'),
      q('SELECT payload_json FROM customers ORDER BY sort_order ASC'),
      q('SELECT payload_json FROM customer_carts ORDER BY sort_order ASC').catch(() => []),
      q('SELECT payload_json FROM addresses ORDER BY sort_order ASC'),
      q('SELECT id, order_number, invoice_number, customer_id, uid, customer_name, customer_phone, customer_email, status, payment_method, payment_status, subtotal_paise, shipping_paise, total_paise, courier_name, awb, placed_at, updated_at, sort_order, payload_json FROM orders ORDER BY placed_at DESC, sort_order ASC', 'orders'),
      q('SELECT id, order_id, payload_json FROM order_items ORDER BY sort_order ASC', 'order_items'),
      q('SELECT payload_json FROM stock_movements ORDER BY sort_order ASC'),
      q('SELECT payload_json FROM stock_reservations ORDER BY sort_order ASC'),
      q('SELECT payload_json FROM reviews ORDER BY sort_order ASC'),
      q('SELECT payload_json FROM subscriptions ORDER BY sort_order ASC'),
      q('SELECT payload_json FROM wholesale_enquiries ORDER BY sort_order ASC'),
      q('SELECT payload_json FROM contact_enquiries ORDER BY sort_order ASC'),
      q('SELECT phone, consent_at FROM newsletter_subscribers ORDER BY sort_order ASC'),
      q('SELECT id, variant_id, phone, created_at FROM stock_alerts ORDER BY sort_order ASC'),
      q('SELECT payload_json FROM staff_users ORDER BY sort_order ASC'),
      q('SELECT payload_json FROM audit_logs ORDER BY sort_order ASC'),
      q('SELECT payload_json FROM notifications ORDER BY sort_order ASC'),
      q('SELECT key, value_json FROM kv_store'),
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
      kv_store,
    });
  }

  private async saveToPostgres(state: PersistedAuraDatabase): Promise<void> {
    if (!this.pgPool) return;
    const rows = buildNormalizedSqlRows(state);
    const client = await this.pgPool.connect();
    try {
      await client.query('BEGIN');

      // Non-destructive transactional UPSERT: never executes blanket DELETE FROM on
      // orders, order_items, customers, customer_carts, or addresses so concurrent
      // requests or multi-instance timers can NEVER wipe orders placed elsewhere.
      const upsertRows = async (table: string, pkCol: string, list: Array<Record<string, unknown>>) => {
        if (list.length === 0) return;
        const cols = Object.keys(list[0]);
        const updateCols = cols.filter((c) => c !== pkCol);
        const onConflictSql =
          updateCols.length > 0
            ? `ON CONFLICT (${pkCol}) DO UPDATE SET ${updateCols.map((c) => `${c} = EXCLUDED.${c}`).join(', ')}`
            : `ON CONFLICT (${pkCol}) DO NOTHING`;
        const chunkSize = 100;
        for (let offset = 0; offset < list.length; offset += chunkSize) {
          const chunk = list.slice(offset, offset + chunkSize);
          const values: unknown[] = [];
          const tuples: string[] = [];
          let paramIdx = 1;
          for (const row of chunk) {
            const placeholders: string[] = [];
            for (const c of cols) {
              const v = row[c];
              if (c === 'payload_json' || c === 'value_json') {
                values.push(JSON.stringify(v));
                placeholders.push(`$${paramIdx}::jsonb`);
              } else {
                values.push(v);
                placeholders.push(`$${paramIdx}`);
              }
              paramIdx += 1;
            }
            tuples.push(`(${placeholders.join(', ')})`);
          }
          await client.query(
            `INSERT INTO ${table} (${cols.join(', ')}) VALUES ${tuples.join(', ')} ${onConflictSql}`,
            values
          );
        }
      };

      await upsertRows('products', 'id', rows.products);
      await upsertRows('product_variants', 'id', rows.product_variants);
      await upsertRows('batches', 'id', rows.batches);
      await upsertRows('customers', 'id', rows.customers);
      await upsertRows('customer_carts', 'customer_id', rows.customer_carts || []);
      await upsertRows('addresses', 'id', rows.addresses);
      await upsertRows('orders', 'id', rows.orders);
      await upsertRows('order_items', 'id', rows.order_items);
      await upsertRows('stock_movements', 'id', rows.stock_movements);
      await upsertRows('stock_reservations', 'id', rows.stock_reservations);
      await upsertRows('reviews', 'id', rows.reviews);
      await upsertRows('subscriptions', 'id', rows.subscriptions);
      await upsertRows('wholesale_enquiries', 'id', rows.wholesale_enquiries);
      await upsertRows('contact_enquiries', 'id', rows.contact_enquiries);
      await upsertRows('newsletter_subscribers', 'phone', rows.newsletter_subscribers);
      await upsertRows('stock_alerts', 'id', rows.stock_alerts);
      await upsertRows('staff_users', 'id', rows.staff_users);
      await upsertRows('audit_logs', 'id', rows.audit_logs);
      await upsertRows('notifications', 'id', rows.notifications);

      for (const kv of rows.kv_store) {
        await client.query(
          `INSERT INTO kv_store (key, value_json, updated_at) VALUES ($1, $2::jsonb, $3)
           ON CONFLICT (key) DO UPDATE SET value_json = EXCLUDED.value_json, updated_at = EXCLUDED.updated_at`,
          [kv.key, JSON.stringify(kv.value_json), kv.updated_at]
        );
      }

      await client.query('COMMIT');
    } catch (err) {
      await client.query('ROLLBACK').catch(() => {});
      throw err;
    } finally {
      client.release();
    }
  }

  private async loadFromSupabaseApi(): Promise<PersistedAuraDatabase | null> {
    if (!this.sbClient) return null;
    const sb = this.sbClient;
    const sel = async (table: string, orderBy?: string) => {
      const query = orderBy ? sb.from(table).select('*').order(orderBy, { ascending: true }) : sb.from(table).select('*');
      const { data, error } = await query;
      if (error) throw new Error(`Supabase select ${table}: ${error.message}`);
      return (data || []) as Array<Record<string, unknown>>;
    };

    const products = await sel('products', 'sort_order');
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
      kv_store,
    ] = await Promise.all([
      sel('product_variants', 'sort_order'),
      sel('batches', 'sort_order'),
      sel('customers', 'sort_order'),
      sel('customer_carts', 'sort_order').catch(() => []),
      sel('addresses', 'sort_order'),
      sel('orders', 'sort_order'),
      sel('order_items', 'sort_order'),
      sel('stock_movements', 'sort_order'),
      sel('stock_reservations', 'sort_order'),
      sel('reviews', 'sort_order'),
      sel('subscriptions', 'sort_order'),
      sel('wholesale_enquiries', 'sort_order'),
      sel('contact_enquiries', 'sort_order'),
      sel('newsletter_subscribers', 'sort_order'),
      sel('stock_alerts', 'sort_order'),
      sel('staff_users', 'sort_order'),
      sel('audit_logs', 'sort_order'),
      sel('notifications', 'sort_order'),
      sel('kv_store'),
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
      kv_store,
    });
  }

  private async saveToSupabaseApi(state: PersistedAuraDatabase): Promise<void> {
    if (!this.sbClient) return;
    const sb = this.sbClient;
    const rows = buildNormalizedSqlRows(state);

    // Non-destructive upsert only — never runs blanket delete on transactional tables
    const upsertTable = async (table: string, pkCol: string, list: Array<Record<string, unknown>>) => {
      if (list.length === 0) return;
      const { error: insErr } = await sb.from(table).upsert(list, { onConflict: pkCol });
      if (insErr) throw new Error(`Supabase upsert ${table}: ${insErr.message}`);
    };

    await upsertTable('products', 'id', rows.products);
    await upsertTable('product_variants', 'id', rows.product_variants);
    await upsertTable('batches', 'id', rows.batches);
    await upsertTable('customers', 'id', rows.customers);
    await upsertTable('customer_carts', 'customer_id', rows.customer_carts || []).catch(() => {});
    await upsertTable('addresses', 'id', rows.addresses);
    await upsertTable('orders', 'id', rows.orders);
    await upsertTable('order_items', 'id', rows.order_items);
    await upsertTable('stock_movements', 'id', rows.stock_movements);
    await upsertTable('stock_reservations', 'id', rows.stock_reservations);
    await upsertTable('reviews', 'id', rows.reviews);
    await upsertTable('subscriptions', 'id', rows.subscriptions);
    await upsertTable('wholesale_enquiries', 'id', rows.wholesale_enquiries);
    await upsertTable('contact_enquiries', 'id', rows.contact_enquiries);
    await upsertTable('newsletter_subscribers', 'phone', rows.newsletter_subscribers);
    await upsertTable('stock_alerts', 'id', rows.stock_alerts);
    await upsertTable('staff_users', 'id', rows.staff_users);
    await upsertTable('audit_logs', 'id', rows.audit_logs);
    await upsertTable('notifications', 'id', rows.notifications);
    const { error: kvErr } = await sb.from('kv_store').upsert(rows.kv_store, { onConflict: 'key' });
    if (kvErr) throw new Error(`Supabase upsert kv_store: ${kvErr.message}`);
  }
}
