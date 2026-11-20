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
  addresses: Array<Record<string, unknown>>;
  orders: Array<Record<string, unknown>>;
  order_items: Array<Record<string, unknown>>;
  shipments: Array<Record<string, unknown>>;
  stock_movements: Array<Record<string, unknown>>;
  stock_reservations: Array<Record<string, unknown>>;
  reviews: Array<Record<string, unknown>>;
  claims: Array<Record<string, unknown>>;
  tickets: Array<Record<string, unknown>>;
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

function isPlaceholderSecret(val: string): boolean {
  return !val || /^(MY_|YOUR_|REPLACE_|<)/i.test(val.trim());
}

export function getSupabaseConfig(envSource: NodeJS.ProcessEnv = process.env): SupabaseConfig {
  const projectRef = String(envSource.SUPABASE_PROJECT_REF || 'tephtuujjqezokvvxjlu').trim();
  const url = String(envSource.SUPABASE_URL || `https://${projectRef}.supabase.co`).trim();
  const rawDbUrl = String(envSource.SUPABASE_DB_URL || envSource.DATABASE_URL || '').trim();
  const rawServiceKey = String(envSource.SUPABASE_SERVICE_ROLE_KEY || '').trim();

  const dbUrl = isPlaceholderSecret(rawDbUrl) ? '' : rawDbUrl;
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

  const shipments = (data.shipments || []).map((s, idx) => ({
    id: s.id,
    order_id: s.orderId || '',
    order_number: s.orderNumber || '',
    courier_code: s.courierCode || '',
    courier_name: s.courierName || '',
    awb: s.awb || '',
    status: s.status || 'pickup_scheduled',
    created_at: s.pickupDate || s.lastUpdateAt || nowIso,
    sort_order: idx,
    payload_json: s,
  }));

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

  const claims = (data.claims || []).map((c, idx) => ({
    id: c.id,
    order_id: c.orderId || '',
    status: c.status || 'open',
    created_at: c.createdAt || nowIso,
    sort_order: idx,
    payload_json: c,
  }));

  const tickets = (data.tickets || []).map((t, idx) => ({
    id: t.id,
    status: t.status || 'open',
    created_at: t.createdAt || nowIso,
    sort_order: idx,
    payload_json: t,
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
    ['courierPartners', data.courierPartners || []],
    ['shippingRule', data.shippingRule],
    ['codRemittances', data.codRemittances || []],
    ['poll', data.poll],
    ['blogPosts', data.blogPosts || []],
    ['siteConfig', data.siteConfig],
    ['promotionVersions', data.promotionVersions || []],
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
    kv_store,
  };
}

function unwrapJson<T>(val: unknown): T {
  if (typeof val === 'string') return JSON.parse(val) as T;
  return val as T;
}

export function reconstructAuraDatabaseFromRows(rows: NormalizedAuraTableRows): PersistedAuraDatabase | null {
  if (!rows.products || rows.products.length === 0) return null;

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
    addresses: (rows.addresses || []).map((r) => unwrapJson<Address>(r.payload_json)),
    orders,
    courierPartners: (kv.get('courierPartners') as CourierPartner[]) || [],
    shippingRule: kv.get('shippingRule') as ShippingRule,
    shipments: (rows.shipments || []).map((r) => unwrapJson<Shipment>(r.payload_json)),
    codRemittances: (kv.get('codRemittances') as CodRemittance[]) || [],
    claims: (rows.claims || []).map((r) => unwrapJson<ReturnClaim>(r.payload_json)),
    tickets: (rows.tickets || []).map((r) => unwrapJson<SupportTicket>(r.payload_json)),
    subscriptions: (rows.subscriptions || []).map((r) => unwrapJson<Subscription>(r.payload_json)),
    reviews: (rows.reviews || []).map((r) => unwrapJson<Review>(r.payload_json)),
    poll: kv.get('poll') as Poll,
    blogPosts: (kv.get('blogPosts') as BlogPost[]) || [],
    siteConfig: kv.get('siteConfig') as SiteConfig,
    promotionVersions: (kv.get('promotionVersions') as PromotionVersion[]) || [],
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
  'addresses',
  'shipments',
  'stock_movements',
  'stock_reservations',
  'reviews',
  'claims',
  'tickets',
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
  'addresses',
  'orders',
  'order_items',
  'shipments',
  'reviews',
  'staff_users',
  'kv_store',
] as const;

export class SupabaseStorageManager {
  public readonly config: SupabaseConfig;
  private pgPool: Pool | null = null;
  private sbClient: SupabaseClient | null = null;
  private connected = false;
  private lastSyncedAt: string | null = null;
  private lastError: string | null = null;
  private writeChain: Promise<void> = Promise.resolve();
  private pendingState: PersistedAuraDatabase | null = null;
  private ordersQueryLogs: SupabaseOrdersQueryLogEntry[] = [];

  constructor(envSource: NodeJS.ProcessEnv = process.env) {
    this.config = getSupabaseConfig(envSource);
    if (this.config.mode === 'supabase_postgres') {
      this.pgPool = new Pool({
        connectionString: this.config.dbUrl,
        ssl: { rejectUnauthorized: false },
        max: 5,
        connectionTimeoutMillis: 8000,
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

  public async hydrate(fallbackState: PersistedAuraDatabase): Promise<PersistedAuraDatabase | null> {
    if (this.config.mode === 'sqlite_fallback') return null;

    try {
      if (this.pgPool) {
        const schemaPath = path.resolve(process.cwd(), 'supabase', 'schema.sql');
        if (fs.existsSync(schemaPath)) {
          const schemaSql = fs.readFileSync(schemaPath, 'utf-8');
          await this.pgPool.query(schemaSql);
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
    return this.pendingState !== null;
  }

  public async reloadFromSupabase(): Promise<PersistedAuraDatabase | null> {
    if (this.config.mode === 'sqlite_fallback' || this.pendingState !== null) return null;
    try {
      await this.writeChain;
      if (this.pendingState !== null) return null;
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

  public queueSave(state: PersistedAuraDatabase): void {
    if (!this.connected || this.config.mode === 'sqlite_fallback') return;
    this.pendingState = JSON.parse(JSON.stringify(state)) as PersistedAuraDatabase;
    this.writeChain = this.writeChain
      .then(async () => {
        const snapshot = this.pendingState;
        this.pendingState = null;
        if (!snapshot) return;
        await this.saveNow(snapshot);
      })
      .catch((err) => {
        this.lastError = err instanceof Error ? err.message : String(err);
        console.error('[Supabase] Background persist error:', this.lastError);
      });
  }

  public async saveNow(state: PersistedAuraDatabase): Promise<{ ok: boolean; error?: string }> {
    if (this.config.mode === 'sqlite_fallback') {
      return { ok: false, error: 'Set SUPABASE_DB_URL or SUPABASE_SERVICE_ROLE_KEY in .env to enable Supabase sync.' };
    }
    try {
      if (this.pgPool) {
        await this.saveToPostgres(state);
      } else if (this.sbClient) {
        await this.saveToSupabaseApi(state);
      }
      this.connected = true;
      this.lastSyncedAt = new Date().toISOString();
      this.lastError = null;
      return { ok: true };
    } catch (err) {
      this.lastError = err instanceof Error ? err.message : String(err);
      return { ok: false, error: this.lastError };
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
      kv_store,
    ] = await Promise.all([
      q('SELECT id, payload_json FROM products ORDER BY sort_order ASC'),
      q('SELECT id, product_id, payload_json FROM product_variants ORDER BY sort_order ASC'),
      q('SELECT payload_json FROM batches ORDER BY sort_order ASC'),
      q('SELECT payload_json FROM customers ORDER BY sort_order ASC'),
      q('SELECT payload_json FROM addresses ORDER BY sort_order ASC'),
      q('SELECT id, order_number, invoice_number, customer_id, uid, customer_name, customer_phone, customer_email, status, payment_method, payment_status, subtotal_paise, shipping_paise, total_paise, courier_name, awb, placed_at, updated_at, sort_order, payload_json FROM orders ORDER BY sort_order ASC', 'orders'),
      q('SELECT id, order_id, payload_json FROM order_items ORDER BY sort_order ASC', 'order_items'),
      q('SELECT payload_json FROM shipments ORDER BY sort_order ASC'),
      q('SELECT payload_json FROM stock_movements ORDER BY sort_order ASC'),
      q('SELECT payload_json FROM stock_reservations ORDER BY sort_order ASC'),
      q('SELECT payload_json FROM reviews ORDER BY sort_order ASC'),
      q('SELECT payload_json FROM claims ORDER BY sort_order ASC'),
      q('SELECT payload_json FROM tickets ORDER BY sort_order ASC'),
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
      kv_store,
    });
  }

  private async saveToPostgres(state: PersistedAuraDatabase): Promise<void> {
    if (!this.pgPool) return;
    const rows = buildNormalizedSqlRows(state);
    const client = await this.pgPool.connect();
    try {
      await client.query('BEGIN');
      for (const table of PG_TABLES_CLEAR_ORDER) {
        await client.query(`DELETE FROM ${table}`);
      }

      const insertRows = async (table: string, list: Array<Record<string, unknown>>) => {
        for (const row of list) {
          const cols = Object.keys(row);
          const placeholders = cols.map((_, i) => `$${i + 1}`).join(', ');
          const values = cols.map((c) => {
            const v = row[c];
            if (c === 'payload_json' || c === 'value_json') return JSON.stringify(v);
            return v;
          });
          await client.query(`INSERT INTO ${table} (${cols.join(', ')}) VALUES (${placeholders})`, values);
        }
      };

      await insertRows('products', rows.products);
      await insertRows('product_variants', rows.product_variants);
      await insertRows('batches', rows.batches);
      await insertRows('customers', rows.customers);
      await insertRows('addresses', rows.addresses);
      await insertRows('orders', rows.orders);
      await insertRows('order_items', rows.order_items);
      await insertRows('shipments', rows.shipments);
      await insertRows('stock_movements', rows.stock_movements);
      await insertRows('stock_reservations', rows.stock_reservations);
      await insertRows('reviews', rows.reviews);
      await insertRows('claims', rows.claims);
      await insertRows('tickets', rows.tickets);
      await insertRows('subscriptions', rows.subscriptions);
      await insertRows('wholesale_enquiries', rows.wholesale_enquiries);
      await insertRows('contact_enquiries', rows.contact_enquiries);
      await insertRows('newsletter_subscribers', rows.newsletter_subscribers);
      await insertRows('stock_alerts', rows.stock_alerts);
      await insertRows('staff_users', rows.staff_users);
      await insertRows('audit_logs', rows.audit_logs);
      await insertRows('notifications', rows.notifications);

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
      kv_store,
    ] = await Promise.all([
      sel('product_variants', 'sort_order'),
      sel('batches', 'sort_order'),
      sel('customers', 'sort_order'),
      sel('addresses', 'sort_order'),
      sel('orders', 'sort_order'),
      sel('order_items', 'sort_order'),
      sel('shipments', 'sort_order'),
      sel('stock_movements', 'sort_order'),
      sel('stock_reservations', 'sort_order'),
      sel('reviews', 'sort_order'),
      sel('claims', 'sort_order'),
      sel('tickets', 'sort_order'),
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
      kv_store,
    });
  }

  private async saveToSupabaseApi(state: PersistedAuraDatabase): Promise<void> {
    if (!this.sbClient) return;
    const sb = this.sbClient;
    const rows = buildNormalizedSqlRows(state);

    const syncTable = async (table: string, pkCol: string, list: Array<Record<string, unknown>>) => {
      const { error: delErr } = await sb.from(table).delete().neq(pkCol, '__never__');
      if (delErr) throw new Error(`Supabase clear ${table}: ${delErr.message}`);
      if (list.length > 0) {
        const { error: insErr } = await sb.from(table).upsert(list, { onConflict: pkCol });
        if (insErr) throw new Error(`Supabase upsert ${table}: ${insErr.message}`);
      }
    };

    // Clear children before parents for foreign-key safety
    await sb.from('order_items').delete().neq('id', '__never__');
    await sb.from('product_variants').delete().neq('id', '__never__');

    await syncTable('products', 'id', rows.products);
    if (rows.product_variants.length > 0) {
      const { error } = await sb.from('product_variants').upsert(rows.product_variants, { onConflict: 'id' });
      if (error) throw new Error(`Supabase upsert product_variants: ${error.message}`);
    }
    await syncTable('batches', 'id', rows.batches);
    await syncTable('customers', 'id', rows.customers);
    await syncTable('addresses', 'id', rows.addresses);
    await syncTable('orders', 'id', rows.orders);
    if (rows.order_items.length > 0) {
      const { error } = await sb.from('order_items').upsert(rows.order_items, { onConflict: 'id' });
      if (error) throw new Error(`Supabase upsert order_items: ${error.message}`);
    }
    await syncTable('shipments', 'id', rows.shipments);
    await syncTable('stock_movements', 'id', rows.stock_movements);
    await syncTable('stock_reservations', 'id', rows.stock_reservations);
    await syncTable('reviews', 'id', rows.reviews);
    await syncTable('claims', 'id', rows.claims);
    await syncTable('tickets', 'id', rows.tickets);
    await syncTable('subscriptions', 'id', rows.subscriptions);
    await syncTable('wholesale_enquiries', 'id', rows.wholesale_enquiries);
    await syncTable('contact_enquiries', 'id', rows.contact_enquiries);
    await syncTable('newsletter_subscribers', 'phone', rows.newsletter_subscribers);
    await syncTable('stock_alerts', 'id', rows.stock_alerts);
    await syncTable('staff_users', 'id', rows.staff_users);
    await syncTable('audit_logs', 'id', rows.audit_logs);
    await syncTable('notifications', 'id', rows.notifications);
    const { error: kvErr } = await sb.from('kv_store').upsert(rows.kv_store, { onConflict: 'key' });
    if (kvErr) throw new Error(`Supabase upsert kv_store: ${kvErr.message}`);
  }
}
