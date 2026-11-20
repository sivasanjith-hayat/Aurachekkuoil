-- Aura Chekku Oil Mill — Normalized Relational PostgreSQL Schema for Supabase
-- Project Ref: tephtuujjqezokvvxjlu (https://tephtuujjqezokvvxjlu.supabase.co)
-- Run once in Supabase SQL Editor if using SUPABASE_SERVICE_ROLE_KEY mode;
-- auto-executed on server startup when SUPABASE_DB_URL (PostgreSQL connection string) is configured.

CREATE TABLE IF NOT EXISTS products (
  id TEXT PRIMARY KEY,
  slug TEXT NOT NULL UNIQUE,
  category_slug TEXT NOT NULL,
  name_en TEXT NOT NULL,
  name_ta TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'live',
  sales_last_30_days INTEGER NOT NULL DEFAULT 0,
  sort_order INTEGER NOT NULL DEFAULT 0,
  payload_json JSONB NOT NULL,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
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
  is_active BOOLEAN NOT NULL DEFAULT TRUE,
  sort_order INTEGER NOT NULL DEFAULT 0,
  payload_json JSONB NOT NULL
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
  payload_json JSONB NOT NULL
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
  blocked BOOLEAN NOT NULL DEFAULT FALSE,
  created_at TEXT NOT NULL,
  sort_order INTEGER NOT NULL DEFAULT 0,
  payload_json JSONB NOT NULL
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
  is_default BOOLEAN NOT NULL DEFAULT FALSE,
  sort_order INTEGER NOT NULL DEFAULT 0,
  payload_json JSONB NOT NULL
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
  payload_json JSONB NOT NULL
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
  payload_json JSONB NOT NULL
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
  payload_json JSONB NOT NULL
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
  payload_json JSONB NOT NULL
);

CREATE TABLE IF NOT EXISTS stock_reservations (
  id TEXT PRIMARY KEY,
  expires_at TEXT NOT NULL,
  sort_order INTEGER NOT NULL DEFAULT 0,
  payload_json JSONB NOT NULL
);

CREATE TABLE IF NOT EXISTS reviews (
  id TEXT PRIMARY KEY,
  product_id TEXT NOT NULL,
  rating INTEGER NOT NULL,
  status TEXT NOT NULL DEFAULT 'approved',
  created_at TEXT NOT NULL,
  sort_order INTEGER NOT NULL DEFAULT 0,
  payload_json JSONB NOT NULL
);

CREATE TABLE IF NOT EXISTS claims (
  id TEXT PRIMARY KEY,
  order_id TEXT NOT NULL,
  status TEXT NOT NULL,
  created_at TEXT NOT NULL,
  sort_order INTEGER NOT NULL DEFAULT 0,
  payload_json JSONB NOT NULL
);

CREATE TABLE IF NOT EXISTS tickets (
  id TEXT PRIMARY KEY,
  status TEXT NOT NULL,
  created_at TEXT NOT NULL,
  sort_order INTEGER NOT NULL DEFAULT 0,
  payload_json JSONB NOT NULL
);

CREATE TABLE IF NOT EXISTS subscriptions (
  id TEXT PRIMARY KEY,
  customer_id TEXT NOT NULL,
  status TEXT NOT NULL,
  sort_order INTEGER NOT NULL DEFAULT 0,
  payload_json JSONB NOT NULL
);

CREATE TABLE IF NOT EXISTS wholesale_enquiries (
  id TEXT PRIMARY KEY,
  business_name TEXT NOT NULL,
  phone TEXT NOT NULL,
  created_at TEXT NOT NULL,
  sort_order INTEGER NOT NULL DEFAULT 0,
  payload_json JSONB NOT NULL
);

CREATE TABLE IF NOT EXISTS contact_enquiries (
  id TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  phone TEXT NOT NULL,
  created_at TEXT NOT NULL,
  sort_order INTEGER NOT NULL DEFAULT 0,
  payload_json JSONB NOT NULL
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
  is_active BOOLEAN NOT NULL DEFAULT TRUE,
  sort_order INTEGER NOT NULL DEFAULT 0,
  payload_json JSONB NOT NULL
);

CREATE TABLE IF NOT EXISTS audit_logs (
  id TEXT PRIMARY KEY,
  action TEXT NOT NULL,
  entity TEXT NOT NULL,
  created_at TEXT NOT NULL,
  sort_order INTEGER NOT NULL DEFAULT 0,
  payload_json JSONB NOT NULL
);

CREATE TABLE IF NOT EXISTS notifications (
  id TEXT PRIMARY KEY,
  is_read BOOLEAN NOT NULL DEFAULT FALSE,
  created_at TEXT NOT NULL,
  sort_order INTEGER NOT NULL DEFAULT 0,
  payload_json JSONB NOT NULL
);

CREATE TABLE IF NOT EXISTS kv_store (
  key TEXT PRIMARY KEY,
  value_json JSONB NOT NULL,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- Enable Row Level Security across all tables (server uses service_role or direct PostgreSQL connection)
ALTER TABLE products ENABLE ROW LEVEL SECURITY;
ALTER TABLE product_variants ENABLE ROW LEVEL SECURITY;
ALTER TABLE batches ENABLE ROW LEVEL SECURITY;
ALTER TABLE customers ENABLE ROW LEVEL SECURITY;
ALTER TABLE addresses ENABLE ROW LEVEL SECURITY;
ALTER TABLE orders ENABLE ROW LEVEL SECURITY;
ALTER TABLE order_items ENABLE ROW LEVEL SECURITY;
ALTER TABLE shipments ENABLE ROW LEVEL SECURITY;
ALTER TABLE stock_movements ENABLE ROW LEVEL SECURITY;
ALTER TABLE stock_reservations ENABLE ROW LEVEL SECURITY;
ALTER TABLE reviews ENABLE ROW LEVEL SECURITY;
ALTER TABLE claims ENABLE ROW LEVEL SECURITY;
ALTER TABLE tickets ENABLE ROW LEVEL SECURITY;
ALTER TABLE subscriptions ENABLE ROW LEVEL SECURITY;
ALTER TABLE wholesale_enquiries ENABLE ROW LEVEL SECURITY;
ALTER TABLE contact_enquiries ENABLE ROW LEVEL SECURITY;
ALTER TABLE newsletter_subscribers ENABLE ROW LEVEL SECURITY;
ALTER TABLE stock_alerts ENABLE ROW LEVEL SECURITY;
ALTER TABLE staff_users ENABLE ROW LEVEL SECURITY;
ALTER TABLE audit_logs ENABLE ROW LEVEL SECURITY;
ALTER TABLE notifications ENABLE ROW LEVEL SECURITY;
ALTER TABLE kv_store ENABLE ROW LEVEL SECURITY;

-- Row Level Security Policies for public.orders & public.order_items
-- Ensures Admin roles (Owner, Manager, Packing, admin) and service_role have SELECT access
-- while authenticated customers can only SELECT their own orders.
DROP POLICY IF EXISTS admin_select_orders ON public.orders;
CREATE POLICY admin_select_orders
  ON public.orders
  FOR SELECT
  TO authenticated, service_role
  USING (
    auth.role() = 'service_role'
    OR lower(coalesce(auth.jwt() -> 'app_metadata' ->> 'role', auth.jwt() -> 'user_metadata' ->> 'role', auth.jwt() ->> 'role', '')) IN ('admin', 'owner', 'manager', 'packing')
    OR lower(coalesce(current_setting('app.staff_role', true), '')) IN ('admin', 'owner', 'manager', 'packing')
    OR EXISTS (
      SELECT 1
      FROM public.staff_users s
      WHERE s.is_active = TRUE
        AND lower(s.role) IN ('owner', 'manager', 'packing', 'admin')
        AND lower(coalesce(s.payload_json ->> 'email', '')) = lower(coalesce(auth.jwt() ->> 'email', ''))
        AND coalesce(auth.jwt() ->> 'email', '') <> ''
    )
  );

DROP POLICY IF EXISTS admin_manage_orders ON public.orders;
CREATE POLICY admin_manage_orders
  ON public.orders
  FOR ALL
  TO service_role
  USING (true)
  WITH CHECK (true);

DROP POLICY IF EXISTS customer_select_own_orders ON public.orders;
CREATE POLICY customer_select_own_orders
  ON public.orders
  FOR SELECT
  TO authenticated
  USING (
    (uid IS NOT NULL AND coalesce(auth.jwt() ->> 'sub', '') = uid)
    OR (
      coalesce(customer_email, '') <> ''
      AND lower(customer_email) = lower(coalesce(auth.jwt() ->> 'email', ''))
    )
  );

DROP POLICY IF EXISTS admin_select_order_items ON public.order_items;
CREATE POLICY admin_select_order_items
  ON public.order_items
  FOR SELECT
  TO authenticated, service_role
  USING (
    auth.role() = 'service_role'
    OR lower(coalesce(auth.jwt() -> 'app_metadata' ->> 'role', auth.jwt() -> 'user_metadata' ->> 'role', auth.jwt() ->> 'role', '')) IN ('admin', 'owner', 'manager', 'packing')
    OR lower(coalesce(current_setting('app.staff_role', true), '')) IN ('admin', 'owner', 'manager', 'packing')
    OR EXISTS (
      SELECT 1
      FROM public.staff_users s
      WHERE s.is_active = TRUE
        AND lower(s.role) IN ('owner', 'manager', 'packing', 'admin')
        AND lower(coalesce(s.payload_json ->> 'email', '')) = lower(coalesce(auth.jwt() ->> 'email', ''))
        AND coalesce(auth.jwt() ->> 'email', '') <> ''
    )
  );

DROP POLICY IF EXISTS admin_manage_order_items ON public.order_items;
CREATE POLICY admin_manage_order_items
  ON public.order_items
  FOR ALL
  TO service_role
  USING (true)
  WITH CHECK (true);

DROP POLICY IF EXISTS customer_select_own_order_items ON public.order_items;
CREATE POLICY customer_select_own_order_items
  ON public.order_items
  FOR SELECT
  TO authenticated
  USING (
    EXISTS (
      SELECT 1
      FROM public.orders o
      WHERE o.id = order_items.order_id
        AND (
          (o.uid IS NOT NULL AND coalesce(auth.jwt() ->> 'sub', '') = o.uid)
          OR (
            coalesce(o.customer_email, '') <> ''
            AND lower(o.customer_email) = lower(coalesce(auth.jwt() ->> 'email', ''))
          )
        )
    )
  );

