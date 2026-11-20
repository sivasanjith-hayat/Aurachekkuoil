import Database from 'better-sqlite3';
import fs from 'fs';
import path from 'path';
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

export type PersistedAuraDatabase = AuraDatabase & { cleanMigrationV2?: boolean };

export function openSqlDatabase(dbPath: string): Database.Database {
  if (dbPath !== ':memory:') {
    fs.mkdirSync(path.dirname(dbPath), { recursive: true });
  }
  const initConnection = () => {
    const sqlite = new Database(dbPath);
    sqlite.pragma('journal_mode = WAL');
    sqlite.pragma('foreign_keys = ON');
    sqlite.pragma('synchronous = NORMAL');
    return sqlite;
  };
  try {
    return initConnection();
  } catch (err) {
    const code = (err as { code?: string } | null)?.code || '';
    const message = err instanceof Error ? err.message : String(err);
    const isCorrupt = code === 'SQLITE_CORRUPT' || /malformed|corrupt/i.test(message);
    if (!isCorrupt || dbPath === ':memory:') throw err;
    const stamp = Date.now();
    for (const suffix of ['', '-wal', '-shm']) {
      const target = `${dbPath}${suffix}`;
      if (fs.existsSync(target)) {
        try {
          if (suffix === '') {
            fs.renameSync(target, `${dbPath}.corrupt-${stamp}`);
          } else {
            fs.unlinkSync(target);
          }
        } catch {
          // Ignore best-effort cleanup errors
        }
      }
    }
    console.warn(`[SQLite] Recovered from malformed local mirror (${dbPath}); rehydrating cleanly from Supabase.`);
    return initConnection();
  }
}

export function initSqlSchema(sqlite: Database.Database): void {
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

export function hasSqlSeededData(sqlite: Database.Database): boolean {
  const row = sqlite.prepare('SELECT COUNT(*) AS cnt FROM products').get() as { cnt: number } | undefined;
  return Boolean(row && row.cnt > 0);
}

export function saveAuraDatabaseToSql(sqlite: Database.Database, state: PersistedAuraDatabase): void {
  const nowIso = new Date().toISOString();

  const tx = sqlite.transaction((data: PersistedAuraDatabase) => {
    // Clear relational tables cleanly inside a single ACID transaction before writing normalized rows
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
        p.categorySlug || 'chekku-oils',
        p.nameEn,
        p.nameTa || p.nameEn,
        p.status || 'live',
        Number(p.salesLast30Days || 0),
        idx,
        JSON.stringify(prodMeta),
        nowIso
      );
      (variants || []).forEach((v, vIdx) => {
        insVariant.run(
          v.id,
          p.id,
          v.sku || '',
          v.sizeLabel || '',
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
        b.status || 'active',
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
        c.name || 'Aura Customer',
        c.phone || '',
        c.email || '',
        c.city || '',
        c.pincode || '',
        c.group || 'Regular',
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
        a.customerId || '',
        a.name || '',
        a.phone || '',
        a.line1 || '',
        a.city || '',
        a.state || 'Tamil Nadu',
        a.pincode || '',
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
        o.customerId || '',
        o.uid || null,
        o.customerName || 'Customer',
        o.customerPhone || '',
        o.customerEmail || '',
        o.status || 'confirmed',
        o.paymentMethod || 'direct',
        o.paymentStatus || 'none',
        Number(o.subtotalPaise || 0),
        Number(o.shippingPaise || 0),
        Number(o.totalPaise || 0),
        o.courierName || '',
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
          it.productId || '',
          it.variantId || '',
          it.nameEn || '',
          it.sizeLabel || '',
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
        s.orderId || '',
        s.orderNumber || '',
        s.courierCode || '',
        s.courierName || '',
        s.awb || '',
        s.status || 'label_created',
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
        m.variantId || '',
        m.batchNumber || null,
        Number(m.qty || 0),
        m.reason || '',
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
        r.productId || '',
        Number(r.rating || 5),
        r.status || 'approved',
        r.createdAt || nowIso,
        idx,
        JSON.stringify(r)
      );
    });

    const insClaim = sqlite.prepare(
      `INSERT INTO claims (id, order_id, status, created_at, sort_order, payload_json) VALUES (?, ?, ?, ?, ?, ?)`
    );
    (data.claims || []).forEach((c, idx) => {
      insClaim.run(c.id, c.orderId || '', c.status || 'open', c.createdAt || nowIso, idx, JSON.stringify(c));
    });

    const insTicket = sqlite.prepare(
      `INSERT INTO tickets (id, status, created_at, sort_order, payload_json) VALUES (?, ?, ?, ?, ?)`
    );
    (data.tickets || []).forEach((t, idx) => {
      insTicket.run(t.id, t.status || 'open', t.createdAt || nowIso, idx, JSON.stringify(t));
    });

    const insSub = sqlite.prepare(
      `INSERT INTO subscriptions (id, customer_id, status, sort_order, payload_json) VALUES (?, ?, ?, ?, ?)`
    );
    (data.subscriptions || []).forEach((s, idx) => {
      insSub.run(s.id, s.customerId || '', s.status || 'active', idx, JSON.stringify(s));
    });

    const insWholesale = sqlite.prepare(
      `INSERT INTO wholesale_enquiries (id, business_name, phone, created_at, sort_order, payload_json) VALUES (?, ?, ?, ?, ?, ?)`
    );
    (data.wholesaleEnquiries || []).forEach((w, idx) => {
      insWholesale.run(w.id, w.businessName || '', w.phone || '', w.createdAt || nowIso, idx, JSON.stringify(w));
    });

    const insContact = sqlite.prepare(
      `INSERT INTO contact_enquiries (id, name, phone, created_at, sort_order, payload_json) VALUES (?, ?, ?, ?, ?, ?)`
    );
    (data.contactEnquiries || []).forEach((c, idx) => {
      insContact.run(c.id, c.name || '', c.phone || '', c.createdAt || nowIso, idx, JSON.stringify(c));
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
      insAlert.run(a.id, a.variantId || '', a.phone || '', a.createdAt || nowIso, idx);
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
      insAudit.run(a.id, a.action || '', a.entity || '', a.createdAt || nowIso, idx, JSON.stringify(a));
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
    for (const [k, v] of kvEntries) {
      upsertKv.run(k, JSON.stringify(v), nowIso);
    }
  });

  tx(state);
}

export function loadAuraDatabaseFromSql(sqlite: Database.Database): PersistedAuraDatabase | null {
  if (!hasSqlSeededData(sqlite)) return null;

  const parseRows = <T>(sql: string): T[] => {
    const rows = sqlite.prepare(sql).all() as Array<{ payload_json: string }>;
    return rows.map((r) => JSON.parse(r.payload_json) as T);
  };

  // Reconstruct normalized products + product_variants
  const productRows = sqlite
    .prepare('SELECT id, payload_json FROM products ORDER BY sort_order ASC')
    .all() as Array<{ id: string; payload_json: string }>;
  const variantRows = sqlite
    .prepare('SELECT product_id, payload_json FROM product_variants ORDER BY sort_order ASC')
    .all() as Array<{ product_id: string; payload_json: string }>;
  const variantsByProduct = new Map<string, ProductVariant[]>();
  for (const vr of variantRows) {
    const list = variantsByProduct.get(vr.product_id) || [];
    list.push(JSON.parse(vr.payload_json) as ProductVariant);
    variantsByProduct.set(vr.product_id, list);
  }
  const products: Product[] = productRows.map((pr) => ({
    ...(JSON.parse(pr.payload_json) as Omit<Product, 'variants'>),
    variants: variantsByProduct.get(pr.id) || [],
  }));

  // Reconstruct normalized orders + order_items
  const orderRows = sqlite
    .prepare('SELECT id, payload_json FROM orders ORDER BY sort_order ASC')
    .all() as Array<{ id: string; payload_json: string }>;
  const orderItemRows = sqlite
    .prepare('SELECT order_id, payload_json FROM order_items ORDER BY sort_order ASC')
    .all() as Array<{ order_id: string; payload_json: string }>;
  const itemsByOrder = new Map<string, OrderItem[]>();
  for (const ir of orderItemRows) {
    const list = itemsByOrder.get(ir.order_id) || [];
    list.push(JSON.parse(ir.payload_json) as OrderItem);
    itemsByOrder.set(ir.order_id, list);
  }
  const orders: Order[] = orderRows.map((or) => ({
    ...(JSON.parse(or.payload_json) as Omit<Order, 'items'>),
    items: itemsByOrder.get(or.id) || [],
  }));

  const kvRows = sqlite.prepare('SELECT key, value_json FROM kv_store').all() as Array<{
    key: string;
    value_json: string;
  }>;
  const kv = new Map<string, unknown>();
  for (const row of kvRows) {
    kv.set(row.key, JSON.parse(row.value_json));
  }

  const newsletterRows = sqlite
    .prepare('SELECT phone, consent_at FROM newsletter_subscribers ORDER BY sort_order ASC')
    .all() as Array<{ phone: string; consent_at: string }>;
  const alertRows = sqlite
    .prepare('SELECT id, variant_id, phone, created_at FROM stock_alerts ORDER BY sort_order ASC')
    .all() as Array<{ id: string; variant_id: string; phone: string; created_at: string }>;

  return {
    products,
    batches: parseRows<Batch>('SELECT payload_json FROM batches ORDER BY sort_order ASC'),
    stockMovements: parseRows<StockMovement>('SELECT payload_json FROM stock_movements ORDER BY sort_order ASC'),
    stockReservations: parseRows<StockReservation>('SELECT payload_json FROM stock_reservations ORDER BY sort_order ASC'),
    customers: parseRows<Customer>('SELECT payload_json FROM customers ORDER BY sort_order ASC'),
    addresses: parseRows<Address>('SELECT payload_json FROM addresses ORDER BY sort_order ASC'),
    orders,
    courierPartners: (kv.get('courierPartners') as CourierPartner[]) || [],
    shippingRule: kv.get('shippingRule') as ShippingRule,
    shipments: parseRows<Shipment>('SELECT payload_json FROM shipments ORDER BY sort_order ASC'),
    codRemittances: (kv.get('codRemittances') as CodRemittance[]) || [],
    claims: parseRows<ReturnClaim>('SELECT payload_json FROM claims ORDER BY sort_order ASC'),
    tickets: parseRows<SupportTicket>('SELECT payload_json FROM tickets ORDER BY sort_order ASC'),
    subscriptions: parseRows<Subscription>('SELECT payload_json FROM subscriptions ORDER BY sort_order ASC'),
    reviews: parseRows<Review>('SELECT payload_json FROM reviews ORDER BY sort_order ASC'),
    poll: kv.get('poll') as Poll,
    blogPosts: (kv.get('blogPosts') as BlogPost[]) || [],
    siteConfig: kv.get('siteConfig') as SiteConfig,
    promotionVersions: (kv.get('promotionVersions') as PromotionVersion[]) || [],
    staff: parseRows<StaffUser>('SELECT payload_json FROM staff_users ORDER BY sort_order ASC'),
    auditLogs: parseRows<AuditLogEntry>('SELECT payload_json FROM audit_logs ORDER BY sort_order ASC'),
    notifications: parseRows<NotificationItem>('SELECT payload_json FROM notifications ORDER BY sort_order ASC'),
    settings: kv.get('settings') as StoreSettings,
    stockAlerts: alertRows.map((a) => ({
      id: a.id,
      variantId: a.variant_id,
      phone: a.phone,
      createdAt: a.created_at,
    })),
    newsletterSubscribers: newsletterRows.map((n) => ({
      phone: n.phone,
      consentAt: n.consent_at,
    })),
    wholesaleEnquiries: parseRows<AuraDatabase['wholesaleEnquiries'][number]>(
      'SELECT payload_json FROM wholesale_enquiries ORDER BY sort_order ASC'
    ),
    contactEnquiries: parseRows<AuraDatabase['contactEnquiries'][number]>(
      'SELECT payload_json FROM contact_enquiries ORDER BY sort_order ASC'
    ),
    eventSeq: Number(kv.get('eventSeq') || 0),
    cleanMigrationV2: Boolean(kv.get('cleanMigrationV2') ?? true),
  };
}

export function getSqlTableStats(sqlite: Database.Database): Record<string, number> {
  const tables = [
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
  ];
  const stats: Record<string, number> = {};
  for (const t of tables) {
    const row = sqlite.prepare(`SELECT COUNT(*) AS cnt FROM ${t}`).get() as { cnt: number };
    stats[t] = row.cnt;
  }
  return stats;
}

export function backupSqlDatabase(sqlite: Database.Database, destPath: string): void {
  fs.mkdirSync(path.dirname(destPath), { recursive: true });
  sqlite.exec(`VACUUM INTO '${destPath.replace(/'/g, "''")}'`);
}
