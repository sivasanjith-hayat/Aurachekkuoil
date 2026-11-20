import 'dotenv/config';
import express, { type Request, type Response, type NextFunction } from 'express';
import http from 'http';
import fs from 'fs';
import path from 'path';
import { WebSocketServer, WebSocket } from 'ws';
import {
  allocateBatchesFEFO,
  calculateCourierRates,
  calculateDelhiveryQuote,
  calculatePriceAndDiscounts,
  canTransitionOrderStatus,
  classifyDelhiveryZone,
  computeBillableWeightGrams,
  computeProduct30dSalesMap,
  DELHIVERY_ORIGIN,
  DELHIVERY_SCRAPED_RATE_CARD,
  formatINR,
  fuzzyMatchProducts,
  getVariantImage,
  isMaduraiPincode,
  normalizeIndianPhone,
  validatePromotionMargin,
} from './src/shared/businessRules.ts';
import type {
  Address,
  Batch,
  CartLineInput,
  Customer,
  Order,
  OrderItem,
  OrderStatus,
  PaymentMethod,
  Product,
  StaffRole,
} from './src/shared/types.ts';
import { createSeedDatabase, IMAGES, type AuraDatabase } from './src/server/seedData.ts';
import {
  BULK_TIN_SLABS,
  WHOLESALE_BROCHURE_URL,
  WHOLESALE_CATALOG_SKUS,
  WHOLESALE_HIGHLIGHTS,
} from './src/shared/wholesaleCatalog.ts';
import { CHAT_ROLES } from './src/shared/chatRoles.ts';
import { mapGeminiError, runGeminiChatTurn, streamGeminiChatTurn } from './src/server/geminiChat.ts';
import {
  backupSqlDatabase,
  getSqlTableStats,
  initSqlSchema,
  loadAuraDatabaseFromSql,
  openSqlDatabase,
  saveAuraDatabaseToSql,
  type PersistedAuraDatabase,
} from './src/server/sqlDb.ts';
import { SupabaseStorageManager } from './src/server/supabaseDb.ts';
import { runAdminOrdersDiagnostic } from './src/shared/ordersDiagnostics.ts';
import { matchesOrderStatusFilter } from './src/shared/orderStatusBadge.ts';
import {
  buildDelhiveryWarehousePayload,
  checkDelhiveryServiceability,
  createDelhiveryPickupRequest,
  createDelhiveryShipment,
  editOrCancelDelhiveryShipment,
  fetchDelhiveryExpectedTat,
  fetchDelhiveryPackingSlip,
  fetchDelhiveryShippingCharges,
  fetchDelhiveryWaybills,
  getDelhiveryConfig,
  mapDelhiveryStatusToInternal,
  registerOrUpdateDelhiveryWarehouse,
  submitDelhiveryNdrAction,
  trackDelhiveryShipments,
  type DelhiveryNdrAction,
  type DelhiveryShippingMode,
} from './src/server/delhiveryApi.ts';

const PORT = Number(process.env.PORT || 3000);
const IS_VERCEL = Boolean(process.env.VERCEL);
const DB_DIR = IS_VERCEL ? '/tmp/aura-chekku-data' : path.resolve(process.cwd(), 'data');
const LEGACY_JSON_DB_FILE = path.join(DB_DIR, 'aura-db.json');
const SQL_DB_FILE = process.env.SQL_DB_PATH
  ? path.resolve(process.env.SQL_DB_PATH)
  : path.join(DB_DIR, 'aura-chekku.db');
const BACKUP_DIR = path.join(DB_DIR, 'backups');

fs.mkdirSync(DB_DIR, { recursive: true });
fs.mkdirSync(BACKUP_DIR, { recursive: true });

const sqlDb = openSqlDatabase(SQL_DB_FILE);
initSqlSchema(sqlDb);

const BROCHURE_PRODUCT_IDS = new Set([
  'prod-coconut',
  'prod-groundnut',
  'prod-sesame',
  'prod-ulundhu-kali',
  'prod-kavuni-kali',
  'prod-ragi-malt',
  'prod-vendaya-kali',
  'prod-herbal-jaggery',
  'prod-health-mix',
]);

function ensureProductVariantBatches(targetDb: AuraDatabase, product: Product): boolean {
  let changed = false;
  const todayIso = new Date().toISOString().slice(0, 10);
  const bestBeforeIso = new Date(Date.now() + (product.shelfLifeDays || 180) * 86400000).toISOString().slice(0, 10);

  for (const v of product.variants || []) {
    if (v.productId !== product.id) {
      v.productId = product.id;
      changed = true;
    }
    const existingBatches = (targetDb.batches || []).filter((b) => b.variantId === v.id && b.status !== 'exhausted');
    const batchSum = existingBatches.reduce((sum, b) => sum + Math.max(0, b.qtyAvailable), 0);
    const desiredOnHand = Math.max(0, Number(v.onHand ?? 0));

    if (existingBatches.length === 0 && desiredOnHand > 0) {
      const batchNo = `MILL-${(v.sku || 'AU').replace(/[^A-Z0-9]/gi, '').toUpperCase()}-${todayIso.replace(/-/g, '').slice(2)}`;
      targetDb.batches.unshift({
        id: `batch-auto-${v.id}`,
        batchNumber: batchNo,
        productId: product.id,
        productNameEn: product.nameEn,
        variantId: v.id,
        sizeLabel: v.sizeLabel,
        pressedOn: todayIso,
        bestBefore: bestBeforeIso,
        seedSource: 'Pollachi Farms, TN',
        qtyMade: desiredOnHand,
        qtyAvailable: desiredOnHand,
        labReportUrl: `/api/v1/batches/${batchNo}/report`,
        labSummary: {
          ffaPercent: '0.16%',
          peroxideValue: '0.9 meq/kg',
          moisturePercent: '0.03%',
          adulterationTest: 'Passed — 0% Mineral/Argemone Oil',
          testedLab: 'Coimbatore NABL Certified Food Lab',
        },
        status: 'active',
      });
      changed = true;
    } else if (existingBatches.length > 0 && desiredOnHand > 0 && batchSum !== desiredOnHand) {
      existingBatches[0].qtyAvailable = Math.max(0, desiredOnHand - (batchSum - existingBatches[0].qtyAvailable));
      existingBatches[0].qtyMade = Math.max(existingBatches[0].qtyMade, existingBatches[0].qtyAvailable);
      existingBatches[0].status = existingBatches[0].qtyAvailable > 0 ? 'active' : 'exhausted';
      changed = true;
    }
  }
  return changed;
}

function loadDatabase(): AuraDatabase {
  try {
    let parsed: PersistedAuraDatabase | null = loadAuraDatabaseFromSql(sqlDb);
    let migratedFromLegacyJson = false;
    if (!parsed && fs.existsSync(LEGACY_JSON_DB_FILE)) {
      const raw = fs.readFileSync(LEGACY_JSON_DB_FILE, 'utf-8');
      parsed = JSON.parse(raw) as PersistedAuraDatabase;
      migratedFromLegacyJson = true;
    }
    if (parsed) {
      const hasCoreBrochureCatalog =
        Array.isArray(parsed.products) &&
        Array.from(BROCHURE_PRODUCT_IDS).every((id) => parsed!.products.some((p) => p.id === id));
      if (hasCoreBrochureCatalog) {
        let dirty = migratedFromLegacyJson;
        const fresh = createSeedDatabase();
        const freshBySku = new Map(fresh.products.flatMap((p) => p.variants.map((v) => [v.sku, v] as const)));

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
            if (fsItem.id === 'flash-1' && fsItem.isActive) {
              fsItem.isActive = false;
              dirty = true;
            }
          }
          for (const cbItem of parsed.siteConfig.combos || []) {
            if (cbItem.id === 'combo-1' && (cbItem.autoApply || cbItem.isActive)) {
              cbItem.autoApply = false;
              cbItem.isActive = false;
              dirty = true;
            }
          }
        }

        const hasLegacyFakeData =
          !parsed.cleanMigrationV2 ||
          parsed.customers?.some((c) => c.email?.endsWith('@example.in')) ||
          parsed.orders?.some((o) => ['ord-1041', 'ord-1042', 'ord-1043', 'ord-1044', 'ord-1045'].includes(o.id)) ||
          parsed.settings?.address?.includes('Pollachi') ||
          parsed.settings?.supportPhone?.includes('98940');

        if (hasLegacyFakeData) {
          const fakeCustomerIds = new Set(
            (parsed.customers || []).filter((c) => c.email?.endsWith('@example.in')).map((c) => c.id)
          );
          const fakeOrderIds = new Set(['ord-1041', 'ord-1042', 'ord-1043', 'ord-1044', 'ord-1045']);
          parsed.customers = (parsed.customers || []).filter((c) => !fakeCustomerIds.has(c.id));
          parsed.addresses = (parsed.addresses || []).filter((a) => !fakeCustomerIds.has(a.customerId));
          parsed.orders = (parsed.orders || []).filter((o) => !fakeOrderIds.has(o.id));
          parsed.shipments = (parsed.shipments || []).filter((s) => !['ship-1', 'ship-2', 'ship-3'].includes(s.id));
          parsed.codRemittances = (parsed.codRemittances || []).filter((r) => !['rem-1', 'rem-2'].includes(r.id));
          parsed.claims = (parsed.claims || []).filter((c) => c.id !== 'clm-1');
          parsed.tickets = (parsed.tickets || []).filter((t) => t.id !== 'tkt-1');
          parsed.subscriptions = (parsed.subscriptions || []).filter((s) => !['sub-1', 'sub-2'].includes(s.id));
          parsed.stockMovements = (parsed.stockMovements || []).filter((m) => !['sm-1', 'sm-2', 'sm-3'].includes(m.id));
          parsed.auditLogs = (parsed.auditLogs || []).filter((a) => !['aud-1', 'aud-2'].includes(a.id));
          parsed.notifications = (parsed.notifications || []).filter((n) => !['not-1', 'not-2', 'not-3', 'not-4'].includes(n.id));
          parsed.promotionVersions = (parsed.promotionVersions || []).filter((pv) => pv.id !== 'pv-1');

          // Reset synthetic seeded counters while preserving real store catalog & siteConfig edits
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
              ordersCount: 0,
            }));
            parsed.siteConfig.popups = parsed.siteConfig.popups.map((p) => ({ ...p, showCount: 0, signupCount: 0 }));
            parsed.siteConfig.flashSales = parsed.siteConfig.flashSales.map((f) => ({ ...f, soldCount: 0 }));
            parsed.siteConfig.coupons = parsed.siteConfig.coupons.map((c) => ({ ...c, usedCount: 0, revenuePaise: 0 }));
            parsed.siteConfig.landingPages = parsed.siteConfig.landingPages.map((l) => ({ ...l, visits: 0, orders: 0 }));
          }

          if (Array.isArray(parsed.courierPartners)) {
            parsed.courierPartners = parsed.courierPartners.map((cp) => ({
              ...cp,
              name: cp.code === 'local' ? 'Madurai & South TN Same-Day' : cp.name,
              pickupAddress: '85, E Masi St, Kamarajar Salai, Madurai Main, Madurai, TN 625001',
              pickupPincode: '625001',
              walletBalancePaise: 0,
              failureRatePercent: 0,
              damageRatePercent: 0,
            }));
          }

          parsed.settings = {
            ...fresh.settings,
            ...parsed.settings,
            businessName: 'Aura Chekku Oil Mill',
            legalName: 'Aura Chekku Oil Mill',
            address: '85, E Masi St, Kamarajar Salai, Madurai Main, Madurai, Tamil Nadu 625001',
            supportPhone: '+91 99441 63620',
            supportWhatsapp: '+919943517648',
          };
          parsed.cleanMigrationV2 = true;
          dirty = true;
        }

        // Upgrade courierPartners & announcement to Delhivery Business Rate Card + Madurai Free Delivery
        const hasDelhiveryPrimary = parsed.courierPartners?.[0]?.code === 'delhivery' && parsed.courierPartners.some((c) => c.name.includes('FREE'));
        if (!hasDelhiveryPrimary) {
          parsed.courierPartners = fresh.courierPartners;
          parsed.shippingRule = { ...fresh.shippingRule, ...parsed.shippingRule, codAllowedPincodePrefixes: fresh.shippingRule.codAllowedPincodePrefixes };
          if (parsed.siteConfig?.announcements?.[0]) {
            parsed.siteConfig.announcements[0].textEn =
              'FREE Delivery Inside Madurai (625xxx) · Pan-India Delhivery Business Shipping Outside Madurai!';
            parsed.siteConfig.announcements[0].textTa =
              'மதுரைக்குள் (625xxx) இலவச டெலிவரி! வெளியிடங்களுக்கு Delhivery கூரியர் சேவை.';
          }
          dirty = true;
        }

        if (dirty) {
          saveAuraDatabaseToSql(sqlDb, parsed);
        }
        return parsed;
      }
      console.info('Migrating SQL database to brochure-only 9-product catalog...');
    }
  } catch (err) {
    console.error('Failed to load existing SQL database, seeding fresh:', err);
  }
  const seeded = createSeedDatabase() as PersistedAuraDatabase;
  seeded.cleanMigrationV2 = true;
  saveAuraDatabaseToSql(sqlDb, seeded);
  return seeded;
}

let db: AuraDatabase = loadDatabase();
const supabaseStorage = new SupabaseStorageManager();
let supabaseHydratePromise: Promise<void> | null = null;
let lastSupabaseReloadMs = 0;

function ensureSupabaseHydrated(): Promise<void> {
  if (supabaseHydratePromise) return supabaseHydratePromise;
  supabaseHydratePromise = (async () => {
    try {
      const hydrated = await supabaseStorage.hydrate(db as PersistedAuraDatabase);
      if (hydrated) {
        db = hydrated;
        saveAuraDatabaseToSql(sqlDb, hydrated);
      }
      lastSupabaseReloadMs = Date.now();
    } catch (err) {
      console.error('[Supabase] Hydration error, keeping SQLite fallback active:', err);
    }
  })();
  return supabaseHydratePromise;
}

async function refreshFromSupabaseIfNeeded(force = false): Promise<void> {
  await ensureSupabaseHydrated();
  if (!force && Date.now() - lastSupabaseReloadMs < 5000) return;
  if (supabaseStorage.hasPendingWrites()) return;
  const fresh = await supabaseStorage.reloadFromSupabase();
  if (fresh) {
    db = fresh;
    try {
      saveAuraDatabaseToSql(sqlDb, fresh);
    } catch (e) {
      console.error('SQL mirror refresh error:', e);
    }
    lastSupabaseReloadMs = Date.now();
  }
}

async function persistDbNow(): Promise<void> {
  try {
    saveAuraDatabaseToSql(sqlDb, db as PersistedAuraDatabase);
  } catch (e) {
    console.error('SQL persist error:', e);
  }
  const res = await supabaseStorage.saveNow(db as PersistedAuraDatabase);
  if (res.ok) {
    lastSupabaseReloadMs = Date.now();
  }
}

function persistDb() {
  try {
    saveAuraDatabaseToSql(sqlDb, db as PersistedAuraDatabase);
  } catch (e) {
    console.error('SQL persist error:', e);
  }
  supabaseStorage.queueSave(db as PersistedAuraDatabase);
}

// OTP store (rate limited, 5 min TTL, max 3 tries)
const otpStore = new Map<string, { code: string; expiresAt: number; attempts: number }>();
// Idempotency cache
const idempotencyStore = new Map<string, { status: number; body: unknown; createdAt: number }>();
// Event history buffer for WebSocket reconnect catch-up
interface RealtimeEvent {
  eventId: number;
  type: string;
  room: string;
  payload: unknown;
  createdAt: string;
}
const eventBuffer: RealtimeEvent[] = [];

// Staff RBAC Matrix (Section 17.5)
const ROLE_PERMISSIONS: Record<StaffRole, Record<string, string[]>> = {
  Owner: { dashboard: ['full'], orders: ['full'], shipping: ['full'], products: ['full'], stock: ['full'], customers: ['full'], promotions: ['full'], claims: ['full'], refunds: ['full'], reports: ['full'], staff: ['full'], settings: ['full'] },
  Manager: { dashboard: ['full'], orders: ['full'], shipping: ['full'], products: ['edit'], stock: ['full'], customers: ['full'], promotions: ['approve'], claims: ['full'], refunds: ['limit'], reports: ['view'], staff: [], settings: ['view'] },
  Packing: { dashboard: ['tasks'], orders: ['pack'], shipping: ['create'], products: [], stock: ['adjust'], customers: [], promotions: [], claims: ['view'], refunds: [], reports: [], staff: [], settings: [] },
  Marketing: { dashboard: ['ads'], orders: ['view'], shipping: [], products: ['view'], stock: [], customers: ['view'], promotions: ['create'], claims: [], refunds: [], reports: ['ads'], staff: [], settings: [] },
  Support: { dashboard: ['tasks'], orders: ['notes'], shipping: ['view'], products: ['view'], stock: ['view'], customers: ['edit'], promotions: [], claims: ['full'], refunds: ['request'], reports: ['support'], staff: [], settings: [] },
  Accountant: { dashboard: ['money'], orders: ['view'], shipping: ['cod'], products: ['view'], stock: ['view'], customers: ['view'], promotions: ['view'], claims: ['view'], refunds: ['view'], reports: ['full'], staff: [], settings: ['taxes'] },
  'Content editor': { dashboard: [], orders: [], shipping: [], products: ['edit_text'], stock: [], customers: [], promotions: ['banners_text'], claims: [], refunds: [], reports: [], staff: [], settings: [] },
};

function hasPerm(role: StaffRole, module: string): boolean {
  return (ROLE_PERMISSIONS[role]?.[module]?.length ?? 0) > 0;
}

function getStaffFromReq(req: Request): { name: string; role: StaffRole } {
  const roleHeader = (req.header('x-staff-role') || 'Owner') as StaffRole;
  const validRole: StaffRole = ROLE_PERMISSIONS[roleHeader] ? roleHeader : 'Owner';
  const matched = db.staff.find((s) => s.role === validRole);
  return { name: matched?.name || 'Sivasanjith R.', role: validRole };
}

function requireRole(module: string) {
  return (req: Request, res: Response, next: NextFunction) => {
    const staff = getStaffFromReq(req);
    if (!hasPerm(staff.role, module)) {
      res.status(403).json({
        code: 'FORBIDDEN',
        message: `Role '${staff.role}' does not have access to ${module}.`,
        request_id: `req_${Date.now()}`,
      });
      return;
    }
    next();
  };
}

function writeAudit(staff: { name: string; role: StaffRole }, action: string, entity: string, entityId: string, before: unknown, after: unknown, req?: Request) {
  db.auditLogs.unshift({
    id: `aud-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
    staffName: staff.name,
    role: staff.role,
    action,
    entity,
    entityId,
    before: typeof before === 'string' ? before : JSON.stringify(before),
    after: typeof after === 'string' ? after : JSON.stringify(after),
    ip: req?.ip || '127.0.0.1',
    createdAt: new Date().toISOString(),
  });
  if (db.auditLogs.length > 500) db.auditLogs.length = 500;
}

export function createApiApp(broadcastRealtime?: (evt: RealtimeEvent) => void): express.Express {
  const app = express();
  app.use(express.json({ limit: '5mb' }));
  app.use('/api', async (_req, _res, next) => {
    await ensureSupabaseHydrated();
    next();
  });

  function emitRealtime(type: string, room: string, payload: unknown) {
    db.eventSeq += 1;
    const evt: RealtimeEvent = {
      eventId: db.eventSeq,
      type,
      room,
      payload,
      createdAt: new Date().toISOString(),
    };
    eventBuffer.push(evt);
    if (eventBuffer.length > 200) eventBuffer.shift();
    broadcastRealtime?.(evt);
  }

  // Sync product variant onHand from active batches helper
  function syncVariantStockFromBatches(variantId: string) {
    const total = db.batches
      .filter((b) => b.variantId === variantId && b.status !== 'exhausted')
      .reduce((s, b) => s + b.qtyAvailable, 0);
    for (const p of db.products) {
      const v = p.variants.find((vr) => vr.id === variantId);
      if (v) {
        v.onHand = total;
        break;
      }
    }
  }

  // ==================== PUBLIC & CUSTOMER API ====================

  app.get('/api/v1/health', async (_req, res) => {
    const supabaseStatus = supabaseStorage.getStatus();
    const remoteTables = supabaseStatus.connected ? await supabaseStorage.getTableStats() : null;
    res.json({
      ok: true,
      database: supabaseStatus.connected ? supabaseStatus.mode : 'sqlite',
      supabase: supabaseStatus,
      sqlTables: remoteTables || getSqlTableStats(sqlDb),
      eventSeq: db.eventSeq,
      productsCount: db.products.length,
      customersCount: db.customers.length,
    });
  });

  app.get('/api/v1/home', (_req, res) => {
    res.setHeader('Cache-Control', 'no-store');
    res.json({
      siteConfig: db.siteConfig,
      products: db.products.filter((p) => p.status === 'live'),
      reviews: db.reviews.filter((r) => r.status === 'approved'),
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
        grievanceOfficer: db.settings.grievanceOfficer,
      },
      shippingRule: db.shippingRule,
    });
  });

  // Google Maps Platform configuration & server-side Geocoding proxy
  let cachedStoreGeo: {
    address: string;
    lat: number;
    lng: number;
    formattedAddress: string;
    placeId?: string;
    fetchedAt: number;
  } | null = null;

  app.get('/api/v1/maps/config', (_req, res) => {
    const apiKey = (process.env.VITE_GOOGLE_MAPS_API_KEY || process.env.GOOGLE_MAPS_API_KEY || '').trim();
    res.json({
      configured: Boolean(apiKey && apiKey !== 'MY_GOOGLE_MAPS_API_KEY'),
      apiKey: apiKey && apiKey !== 'MY_GOOGLE_MAPS_API_KEY' ? apiKey : '',
    });
  });

  app.get('/api/v1/store-location', async (_req, res) => {
    const address = db.settings.address;
    const apiKey = (process.env.GOOGLE_MAPS_API_KEY || process.env.VITE_GOOGLE_MAPS_API_KEY || '').trim();
    const hasKey = Boolean(apiKey && apiKey !== 'MY_GOOGLE_MAPS_API_KEY');

    if (cachedStoreGeo && cachedStoreGeo.address === address && Date.now() - cachedStoreGeo.fetchedAt < 3600000) {
      res.json({
        ok: true,
        businessName: db.settings.businessName,
        address,
        supportPhone: db.settings.supportPhone,
        supportWhatsapp: db.settings.supportWhatsapp,
        location: { lat: cachedStoreGeo.lat, lng: cachedStoreGeo.lng },
        formattedAddress: cachedStoreGeo.formattedAddress,
        placeId: cachedStoreGeo.placeId || null,
        directionsUrl: `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(`${db.settings.businessName}, ${address}`)}`,
      });
      return;
    }

    if (!hasKey) {
      res.status(200).json({
        ok: false,
        code: 'MAPS_KEY_MISSING',
        businessName: db.settings.businessName,
        address,
        supportPhone: db.settings.supportPhone,
        supportWhatsapp: db.settings.supportWhatsapp,
        location: { lat: 9.9195, lng: 78.1193 },
        formattedAddress: address,
        placeId: null,
        directionsUrl: `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(`${db.settings.businessName}, ${address}`)}`,
      });
      return;
    }

    try {
      const geocodeUrl = new URL('https://maps.googleapis.com/maps/api/geocode/json');
      geocodeUrl.searchParams.set('address', address);
      geocodeUrl.searchParams.set('region', 'in');
      geocodeUrl.searchParams.set('key', apiKey);

      const geoRes = await fetch(geocodeUrl.toString());
      const geoData = (await geoRes.json().catch(() => ({}))) as {
        status?: string;
        error_message?: string;
        results?: Array<{
          formatted_address?: string;
          place_id?: string;
          geometry?: { location?: { lat: number; lng: number } };
        }>;
      };

      if (geoRes.status === 429 || geoData.status === 'OVER_QUERY_LIMIT' || geoData.status === 'OVER_DAILY_LIMIT') {
        res.status(429).json({
          ok: false,
          quotaExceeded: true,
          code: 'QUOTA_EXCEEDED',
          message: geoData.error_message || 'Google Maps Geocoding quota exceeded.',
          businessName: db.settings.businessName,
          address,
          supportPhone: db.settings.supportPhone,
          supportWhatsapp: db.settings.supportWhatsapp,
          directionsUrl: `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(`${db.settings.businessName}, ${address}`)}`,
        });
        return;
      }

      const top = geoData.results?.[0];
      const loc = top?.geometry?.location;
      if (geoData.status !== 'OK' || !loc) {
        res.status(502).json({
          ok: false,
          code: geoData.status || 'GEOCODE_ERROR',
          message: geoData.error_message || 'Unable to geocode store address via Google Maps API.',
          businessName: db.settings.businessName,
          address,
          supportPhone: db.settings.supportPhone,
          supportWhatsapp: db.settings.supportWhatsapp,
          directionsUrl: `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(`${db.settings.businessName}, ${address}`)}`,
        });
        return;
      }

      cachedStoreGeo = {
        address,
        lat: loc.lat,
        lng: loc.lng,
        formattedAddress: top.formatted_address || address,
        placeId: top.place_id,
        fetchedAt: Date.now(),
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
        directionsUrl: cachedStoreGeo.placeId
          ? `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(`${db.settings.businessName}, ${address}`)}&query_place_id=${encodeURIComponent(cachedStoreGeo.placeId)}`
          : `https://www.google.com/maps/search/?api=1&query=${loc.lat},${loc.lng}`,
      });
    } catch {
      res.status(502).json({
        ok: false,
        code: 'GEOCODE_NETWORK_ERROR',
        message: 'Failed to reach Google Maps Geocoding API.',
        businessName: db.settings.businessName,
        address,
        supportPhone: db.settings.supportPhone,
        supportWhatsapp: db.settings.supportWhatsapp,
        directionsUrl: `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(`${db.settings.businessName}, ${address}`)}`,
      });
    }
  });

  app.get('/api/v1/products', (req, res) => {
    res.setHeader('Cache-Control', 'no-store');
    const q = String(req.query.q || '').trim();
    const use = String(req.query.use || '');
    const category = String(req.query.category || '');
    const size = String(req.query.size || '');
    const offerOnly = req.query.offer === 'true';
    const sort = String(req.query.sort || 'popular');

    let list = db.products.filter((p) => p.status === 'live');
    if (q) list = fuzzyMatchProducts(list, q);
    if (use && use !== 'all') list = list.filter((p) => p.useType === use);
    if (category && category !== 'all') list = list.filter((p) => p.categorySlug === category);
    if (size && size !== 'all') list = list.filter((p) => p.variants.some((v) => v.sizeLabel === size && v.isActive));
    if (offerOnly) list = list.filter((p) => p.badges.includes('offer') || db.siteConfig.flashSales.some((f) => f.isActive && f.productIds.includes(p.id)));

    if (sort === 'price_asc') {
      list = [...list].sort((a, b) => (a.variants[0]?.pricePaise || 0) - (b.variants[0]?.pricePaise || 0));
    } else if (sort === 'price_desc') {
      list = [...list].sort((a, b) => (b.variants[0]?.pricePaise || 0) - (a.variants[0]?.pricePaise || 0));
    } else if (sort === 'rating') {
      list = [...list].sort((a, b) => b.rating - a.rating);
    } else {
      list = [...list].sort((a, b) => b.salesLast30Days - a.salesLast30Days);
    }

    res.json({ products: list, total: list.length });
  });

  app.get('/api/v1/products/:slug', (req, res) => {
    res.setHeader('Cache-Control', 'no-store');
    const product = db.products.find((p) => p.slug === req.params.slug || p.id === req.params.slug);
    if (!product) {
      res.status(404).json({ code: 'NOT_FOUND', message: 'Product not found' });
      return;
    }
    const productBatches = db.batches
      .filter((b) => b.productId === product.id && b.qtyAvailable > 0)
      .sort((a, b) => a.bestBefore.localeCompare(b.bestBefore));
    const productReviews = db.reviews.filter((r) => r.productId === product.id && r.status === 'approved');
    const related = db.products.filter((p) => p.id !== product.id && p.status === 'live').slice(0, 4);
    res.json({ product, batches: productBatches, reviews: productReviews, related });
  });

  app.get('/api/v1/batches/:batchNumber', (req, res) => {
    const bn = req.params.batchNumber.trim().toUpperCase();
    const batch = db.batches.find((b) => b.batchNumber.toUpperCase() === bn);
    if (!batch) {
      res.status(404).json({ code: 'NOT_FOUND', message: `Batch ${bn} not found` });
      return;
    }
    res.json({ batch });
  });

  app.get('/api/v1/batches/:batchNumber/report', (req, res) => {
    const bn = req.params.batchNumber.trim().toUpperCase();
    const batch = db.batches.find((b) => b.batchNumber.toUpperCase() === bn);
    if (!batch) {
      res.status(404).send('<h1>Batch Lab Report Not Found</h1>');
      return;
    }
    res.setHeader('Content-Type', 'text/html; charset=utf-8');
    res.send(`<!doctype html><html><head><title>Lab Report ${batch.batchNumber}</title>
      <style>body{font-family:system-ui,sans-serif;max-width:720px;margin:40px auto;padding:24px;background:#FFF6DE;color:#1D1B16}
      .card{background:#fff;border:2px solid #4B2E1A;border-radius:16px;padding:24px}
      table{width:100%;border-collapse:collapse;margin-top:16px}td,th{border:1px solid #E5D4AA;padding:10px;text-align:left}</style></head>
      <body><div class="card"><h1>NABL Batch Purity Certificate</h1>
      <p><strong>${db.settings.businessName}</strong> · FSSAI: ${db.settings.fssaiNumber}</p>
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

  app.post('/api/v1/polls/:id/vote', (req, res) => {
    const { optionId, phone } = req.body as { optionId: string; phone?: string };
    const voterKey = phone ? normalizeIndianPhone(phone) || phone : req.ip || 'anon';
    if (db.poll.votedPhones.includes(voterKey)) {
      res.status(409).json({ code: 'ALREADY_VOTED', message: 'You have already voted from this phone/device!', poll: db.poll });
      return;
    }
    const opt = db.poll.options.find((o) => o.id === optionId);
    if (!opt) {
      res.status(400).json({ code: 'INVALID_OPTION', message: 'Invalid poll option' });
      return;
    }
    opt.votes += 1;
    db.poll.votedPhones.push(voterKey);
    persistDb();
    emitRealtime('poll.updated', 'public', db.poll);
    res.json({ poll: db.poll });
  });

  app.post('/api/v1/stock-alerts', (req, res) => {
    const { variantId, phone } = req.body as { variantId: string; phone: string };
    const normalized = normalizeIndianPhone(phone || '');
    if (!normalized) {
      res.status(400).json({ code: 'INVALID_PHONE', message: 'Enter a valid 10-digit Indian mobile number.' });
      return;
    }
    db.stockAlerts.push({ id: `sa-${Date.now()}`, variantId, phone: normalized, createdAt: new Date().toISOString() });
    persistDb();
    res.json({ ok: true, message: 'We will WhatsApp you the moment this batch is pressed!' });
  });

  app.post('/api/v1/newsletter', (req, res) => {
    const { phone } = req.body as { phone: string };
    const normalized = normalizeIndianPhone(phone || '');
    if (!normalized) {
      res.status(400).json({ code: 'INVALID_PHONE', message: 'Enter a valid 10-digit mobile number.' });
      return;
    }
    if (!db.newsletterSubscribers.some((s) => s.phone === normalized)) {
      db.newsletterSubscribers.push({ phone: normalized, consentAt: new Date().toISOString() });
      persistDb();
    }
    res.json({ ok: true, phone: normalized });
  });

  app.get('/api/v1/wholesale/catalog', (_req, res) => {
    res.json({
      edition: '2026-27',
      brochureUrl: WHOLESALE_BROCHURE_URL,
      highlights: WHOLESALE_HIGHLIGHTS,
      skus: WHOLESALE_CATALOG_SKUS,
      bulkTinSlabs: BULK_TIN_SLABS,
    });
  });

  app.get('/api/v1/admin/wholesale-enquiries', requireRole('customers'), (_req, res) => {
    res.json({ items: db.wholesaleEnquiries });
  });

  app.post('/api/v1/wholesale-enquiry', (req, res) => {
    const { businessName, gstNumber, email, address, product, qty, estimatedTotalInr, phone } = req.body;
    const normalizedPhone = normalizeIndianPhone(String(phone || ''));
    if (!String(businessName || '').trim() || !normalizedPhone) {
      res.status(400).json({ code: 'VALIDATION_ERROR', message: 'Business / store name and a valid 10-digit Indian phone are required.' });
      return;
    }
    const entry = {
      id: `wh-${Date.now()}`,
      businessName: String(businessName).trim(),
      gstNumber: String(gstNumber || '').trim(),
      email: String(email || '').trim(),
      address: String(address || '').trim(),
      product: String(product || 'Assorted Aura 2026-27 Catalogue Cases').trim(),
      qty: String(qty || '1+ cases').trim(),
      estimatedTotalInr: Number(estimatedTotalInr) || undefined,
      phone: normalizedPhone,
      createdAt: new Date().toISOString(),
    };
    db.wholesaleEnquiries.unshift(entry);
    db.notifications.unshift({
      id: `not-${Date.now()}`,
      group: 'Customers',
      title: `New Trade Partner Enquiry: ${entry.businessName}`,
      body: `${entry.qty} · ${entry.phone}`,
      link: '/admin/customers',
      read: false,
      whatsappEnabled: true,
      createdAt: new Date().toISOString(),
    });
    persistDb();
    res.json({ ok: true, enquiry: entry });
  });

  app.post('/api/v1/contact-enquiry', (req, res) => {
    const { name, phone, message } = req.body;
    if (!name || !phone || !message) {
      res.status(400).json({ code: 'VALIDATION_ERROR', message: 'Name, phone, and message are required.' });
      return;
    }
    db.contactEnquiries.unshift({ id: `ce-${Date.now()}`, name, phone, message, createdAt: new Date().toISOString() });
    persistDb();
    res.json({ ok: true });
  });

  // Multi-turn Gemini AI Concierge & Wholesale Planner Chat
  app.get('/api/v1/chat/roles', (_req, res) => {
    res.json({ roles: Object.values(CHAT_ROLES) });
  });

  app.post('/api/v1/chat', async (req, res) => {
    const { message, history = [], roleId = 'concierge', lang = 'en' } = req.body as {
      message?: string;
      history?: unknown;
      roleId?: string;
      lang?: 'en' | 'ta';
    };
    const trimmed = String(message || '').trim();
    if (!trimmed) {
      res.status(400).json({ code: 'EMPTY_MESSAGE', message: 'Please type a question before sending.' });
      return;
    }
    try {
      const result = await runGeminiChatTurn({
        db,
        message: trimmed,
        history,
        roleId,
        lang,
      });
      res.json({ ok: true, ...result });
    } catch (err) {
      const mapped = mapGeminiError(err);
      res.status(mapped.status).json({ ok: false, code: mapped.code, message: mapped.message });
    }
  });

  app.post('/api/v1/chat/stream', async (req, res) => {
    const { message, history = [], roleId = 'concierge', lang = 'en' } = req.body as {
      message?: string;
      history?: unknown;
      roleId?: string;
      lang?: 'en' | 'ta';
    };
    const trimmed = String(message || '').trim();
    if (!trimmed) {
      res.status(400).json({ code: 'EMPTY_MESSAGE', message: 'Please type a question before sending.' });
      return;
    }

    res.setHeader('Content-Type', 'text/event-stream; charset=utf-8');
    res.setHeader('Cache-Control', 'no-cache, no-transform');
    res.setHeader('Connection', 'keep-alive');
    res.flushHeaders?.();
    res.write(': connected\n\n');

    let closed = false;
    req.on('close', () => {
      closed = true;
    });

    try {
      const result = await streamGeminiChatTurn(
        { db, message: trimmed, history, roleId, lang },
        (chunkText) => {
          if (!closed) {
            res.write(`data: ${JSON.stringify({ chunk: chunkText })}\n\n`);
          }
        }
      );
      if (!closed) {
        res.write(`data: ${JSON.stringify({ done: true, model: result.model, roleId: result.roleId })}\n\n`);
        res.end();
      }
    } catch (err) {
      const mapped = mapGeminiError(err);
      if (!closed) {
        res.write(`data: ${JSON.stringify({ error: true, code: mapped.code, status: mapped.status, message: mapped.message })}\n\n`);
        res.end();
      }
    }
  });

  // Auth: Mobile +91 OTP
  app.post('/api/v1/auth/otp/send', (req, res) => {
    const normalized = normalizeIndianPhone(String(req.body.phone || ''));
    if (!normalized) {
      res.status(400).json({ code: 'INVALID_PHONE', message: 'Please enter a valid 10-digit Indian mobile number.' });
      return;
    }
    const code = String(Math.floor(100000 + Math.random() * 900000));
    otpStore.set(normalized, { code, expiresAt: Date.now() + 5 * 60 * 1000, attempts: 0 });
    res.json({ ok: true, phone: normalized, provider: 'firebase-phone-auth' });
  });

  app.post('/api/v1/auth/otp/verify', (req, res) => {
    const normalized = normalizeIndianPhone(String(req.body.phone || ''));
    const otp = String(req.body.otp || '').trim();
    const name = String(req.body.name || '').trim();
    if (!normalized) {
      res.status(400).json({ code: 'INVALID_PHONE', message: 'Invalid phone number.' });
      return;
    }
    const record = otpStore.get(normalized);
    if (!record || record.expiresAt < Date.now()) {
      res.status(400).json({ code: 'OTP_EXPIRED', message: 'OTP expired or not requested. Please resend.' });
      return;
    }
    if (record.attempts >= 3) {
      res.status(429).json({ code: 'OTP_LOCKED', message: 'Too many wrong attempts. Locked for 15 minutes.' });
      return;
    }
    if (record.code !== otp) {
      record.attempts += 1;
      res.status(400).json({ code: 'INVALID_OTP', message: `Wrong OTP. ${3 - record.attempts} tries remaining.`, triesRemaining: 3 - record.attempts });
      return;
    }
    otpStore.delete(normalized);

    let customer = db.customers.find((c) => c.phone === normalized);
    let isNew = false;
    if (!customer) {
      isNew = true;
      customer = {
        id: `cust-${Date.now()}`,
        name: name || 'Valued Customer',
        phone: normalized,
        email: '',
        language: 'en',
        group: 'Regular',
        walletPaise: 0,
        auraPoints: 50, // Welcome bonus
        referralCode: `AURA${Math.floor(1000 + Math.random() * 9000)}`,
        totalOrders: 0,
        totalSpentPaise: 0,
        failedCodCount: 0,
        codAllowed: true,
        marketingConsent: true,
        consentAt: new Date().toISOString(),
        blocked: false,
        notes: '',
        city: 'Chennai',
        pincode: '600001',
        createdAt: new Date().toISOString(),
      };
      db.customers.unshift(customer);
      persistDb();
    } else if (name && customer.name === 'Valued Customer') {
      customer.name = name;
      persistDb();
    }

    const addresses = db.addresses.filter((a) => a.customerId === customer!.id);
    const orders = db.orders.filter((o) => o.customerId === customer!.id || o.customerPhone === customer!.phone);
    res.json({ ok: true, isNew, customer, addresses, orders });
  });

  // Auth: Real-Time Firebase Auth Sync (Google, Email/Password & Phone SMS -> Express Customer & Orders)
  const handleFirebaseAuthSync = (req: express.Request, res: express.Response) => {
    const { uid, email, name, photoURL, phone, provider } = req.body as {
      uid?: string;
      email?: string;
      name?: string;
      photoURL?: string;
      phone?: string;
      provider?: string;
    };
    const cleanUid = String(uid || '').trim();
    const cleanEmail = String(email || '').trim().toLowerCase();
    const normalizedPhone = phone ? normalizeIndianPhone(phone) : null;

    if (!cleanUid && !cleanEmail && !normalizedPhone) {
      res.status(400).json({ code: 'INVALID_FIREBASE_USER', message: 'Firebase user UID, email, or phone number is required.' });
      return;
    }

    let customer = db.customers.find(
      (c) =>
        (cleanUid && c.uid === cleanUid) ||
        (cleanEmail && c.email?.toLowerCase() === cleanEmail) ||
        (normalizedPhone && c.phone === normalizedPhone)
    );

    let isNew = false;
    if (!customer) {
      isNew = true;
      const defaultName =
        String(name || '').trim() ||
        (cleanEmail ? cleanEmail.split('@')[0] : '') ||
        (normalizedPhone ? `Customer ${normalizedPhone.slice(-4)}` : 'Valued Customer');
      customer = {
        id: `cust-fb-${cleanUid.slice(0, 12) || Date.now()}`,
        uid: cleanUid || undefined,
        photoURL: photoURL || undefined,
        name: defaultName,
        phone: normalizedPhone || '',
        email: cleanEmail,
        language: 'en',
        group: 'Regular',
        walletPaise: 0,
        auraPoints: 50,
        referralCode: `AURA${Math.floor(1000 + Math.random() * 9000)}`,
        totalOrders: 0,
        totalSpentPaise: 0,
        failedCodCount: 0,
        codAllowed: true,
        marketingConsent: true,
        consentAt: new Date().toISOString(),
        blocked: false,
        notes: `Signed in via Firebase (${provider || 'auth'})`,
        city: 'Madurai',
        pincode: '625001',
        createdAt: new Date().toISOString(),
      };
      db.customers.unshift(customer);
      persistDb();
    } else {
      if (cleanUid) customer.uid = cleanUid;
      if (cleanEmail) customer.email = cleanEmail;
      if (photoURL) customer.photoURL = photoURL;
      if (name && String(name).trim() && (!customer.name || customer.name === 'Valued Customer' || customer.name.startsWith('Customer '))) {
        customer.name = String(name).trim();
      }
      if (normalizedPhone) customer.phone = normalizedPhone;
      persistDb();
    }

    const addresses = db.addresses.filter((a) => a.customerId === customer!.id);
    const orders = db.orders.filter(
      (o) =>
        o.customerId === customer!.id ||
        (cleanUid && o.uid === cleanUid) ||
        (cleanEmail && o.customerEmail?.toLowerCase() === cleanEmail) ||
        (customer!.phone && o.customerPhone === customer!.phone)
    );
    res.json({ ok: true, isNew, customer, addresses, orders });
  };

  app.post('/api/v1/auth/google', handleFirebaseAuthSync);
  app.post('/api/v1/auth/firebase', handleFirebaseAuthSync);

  // Scraped Delhivery Business Rate Card & Origin metadata
  app.get('/api/v1/shipping/delhivery-rate-card', (_req, res) => {
    res.json({
      ok: true,
      origin: DELHIVERY_ORIGIN,
      rateCard: DELHIVERY_SCRAPED_RATE_CARD,
    });
  });

  // Delhivery One B2C: Live Pincode Serviceability API (/c/api/pin-codes/json/)
  app.get('/api/v1/shipping/delhivery/serviceability', async (req, res) => {
    const cleanPin = String(req.query.pincode || '').trim();
    if (!/^[1-9]\d{5}$/.test(cleanPin)) {
      res.status(400).json({ code: 'INVALID_PINCODE', message: 'Enter a valid 6-digit Indian pincode.' });
      return;
    }
    if (isMaduraiPincode(cleanPin)) {
      res.json({
        ok: true,
        pincode: cleanPin,
        serviceable: true,
        isInsideMadurai: true,
        city: 'Madurai',
        district: 'Madurai',
        stateCode: 'TN',
        prepaid: true,
        cod: false,
        pickup: true,
        repl: true,
        isOda: false,
        remarks: 'Inside Madurai — FREE Local Mill Delivery (₹0)',
        source: 'local_madurai',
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
      console.warn('Delhivery live serviceability fallback:', err instanceof Error ? err.message : err);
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
      stateCode: '',
      prepaid: !isBlocked,
      cod: false,
      pickup: !isBlocked,
      repl: false,
      isOda: zone.zoneCode === 'zone_e_special',
      remarks: isBlocked ? 'Blocked by store rule' : `${zone.zoneLabel} (${zone.surfaceTatDays}d Surface / ${zone.expressTatDays}d Air)`,
      source: 'fallback_rate_card',
    });
  });

  // Delhivery One B2C: Expected TAT API (/api/dc/expected_tat)
  app.get('/api/v1/shipping/delhivery/tat', async (req, res) => {
    const destinationPin = String(req.query.destinationPin || req.query.pincode || '').trim();
    const mode: DelhiveryShippingMode = String(req.query.mode || 'Surface').toLowerCase() === 'express' ? 'Express' : 'Surface';
    if (!/^[1-9]\d{5}$/.test(destinationPin)) {
      res.status(400).json({ code: 'INVALID_PINCODE', message: 'Enter a valid 6-digit destination pincode.' });
      return;
    }
    if (isMaduraiPincode(destinationPin)) {
      const edd = new Date(Date.now() + 86400000).toISOString().slice(0, 10);
      res.json({
        ok: true,
        originPin: DELHIVERY_ORIGIN.pincode,
        destinationPin,
        mode: 'Local',
        expectedDeliveryDate: edd,
        tatDays: 1,
        source: 'local_madurai',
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
      console.warn('Delhivery expected TAT fallback:', err instanceof Error ? err.message : err);
    }
    const zone = classifyDelhiveryZone(destinationPin);
    const tatDays = mode === 'Express' ? zone.expressTatDays : zone.surfaceTatDays;
    res.json({
      ok: true,
      originPin: DELHIVERY_ORIGIN.pincode,
      destinationPin,
      mode,
      expectedDeliveryDate: new Date(Date.now() + tatDays * 86400000).toISOString().slice(0, 10),
      tatDays,
      source: 'fallback_rate_card',
    });
  });

  // Delhivery One B2C: Real-Time Tracking Push Webhook (/api/v1/webhooks/delhivery)
  app.post('/api/v1/webhooks/delhivery', (req, res) => {
    const cfg = getDelhiveryConfig();
    if (cfg.webhookSecret) {
      const incomingSecret = String(
        req.headers['x-delhivery-webhook-secret'] || req.headers['x-webhook-secret'] || req.query.secret || ''
      ).trim();
      if (incomingSecret !== cfg.webhookSecret) {
        res.status(401).json({ ok: false, code: 'INVALID_WEBHOOK_SECRET', message: 'Invalid webhook secret.' });
        return;
      }
    }
    const body = req.body as {
      Shipment?: {
        AWB?: string;
        ReferenceNo?: string;
        Status?: { Status?: string; StatusType?: string; StatusLocation?: string; Instructions?: string };
      };
      waybill?: string;
      status?: string;
      statusType?: string;
      location?: string;
      instructions?: string;
    };
    const awb = String(body.Shipment?.AWB || body.waybill || '').trim();
    const statusText = String(body.Shipment?.Status?.Status || body.status || '').trim();
    const statusType = String(body.Shipment?.Status?.StatusType || body.statusType || '').trim();
    const location = String(body.Shipment?.Status?.StatusLocation || body.location || '').trim();
    const instructions = String(body.Shipment?.Status?.Instructions || body.instructions || '').trim();

    if (!awb) {
      res.status(400).json({ ok: false, code: 'MISSING_AWB', message: 'Webhook payload missing AWB/waybill.' });
      return;
    }

    const ship = db.shipments.find((s) => s.awb === awb);
    const order = db.orders.find((o) => o.awbNumber === awb || (ship && o.id === ship.orderId));
    if (!ship && !order) {
      res.json({ ok: true, matched: false, message: `No local shipment found for AWB ${awb}` });
      return;
    }

    const mapped = mapDelhiveryStatusToInternal(statusText, statusType);
    const nowIso = new Date().toISOString();
    if (ship) {
      ship.status = mapped.shipmentStatus;
      ship.lastUpdateAt = nowIso;
      if (mapped.shipmentStatus === 'failed_delivery') {
        ship.attemptCount += 1;
        ship.failureReason = instructions || statusText || 'Delivery attempt failed';
      }
    }
    if (order) {
      order.status = mapped.orderStatus;
      order.updatedAt = nowIso;
      order.events.push({
        id: `ev-${Date.now()}`,
        type: mapped.orderStatus,
        message: `Delhivery Scan: ${statusText || mapped.shipmentStatus}${location ? ` (${location})` : ''}${instructions ? ` — ${instructions}` : ''}`,
        actor: 'courier',
        actorName: 'Delhivery One Webhook',
        createdAt: nowIso,
      });
      if (mapped.shipmentStatus === 'rto_received' && ship && !ship.rtoRestored) {
        ship.rtoRestored = true;
        for (const item of order.items) {
          const b = db.batches.find((bt) => bt.id === item.batchId);
          if (b) {
            b.qtyAvailable += item.qty;
            b.status = 'active';
          }
          syncVariantStockFromBatches(item.variantId);
        }
        emitRealtime('stock.changed', 'public', { reason: 'delhivery_rto_restored' });
      }
    }
    persistDb();
    if (ship) emitRealtime('shipment.updated', 'admin', ship);
    if (order) emitRealtime('order.status_changed', `order:${order.orderNumber}`, order);
    res.json({ ok: true, matched: true, awb, shipmentStatus: mapped.shipmentStatus, orderStatus: mapped.orderStatus });
  });

  // Shipping serviceability & live Delhivery rates
  app.post('/api/v1/shipping/rates', async (req, res) => {
    const { pincode, city, lines = [], subtotalPaise = 0, isCod = false } = req.body as {
      pincode: string;
      city?: string;
      lines: CartLineInput[];
      subtotalPaise: number;
      isCod?: boolean;
    };
    let weightGrams = 0;
    for (const line of lines) {
      const prod = db.products.find((p) => p.id === line.productId);
      const variant = prod?.variants.find((v) => v.id === line.variantId);
      if (variant) {
        weightGrams += computeBillableWeightGrams(variant.weightGrams, variant.boxDimensionsCm, line.qty);
      }
    }
    if (weightGrams === 0) weightGrams = 1060;

    const cleanPin = String(pincode || '').trim();
    let liveLocation: { city?: string; district?: string; state?: string; zone?: string } | null = null;
    let liveDelhiverySurfacePaise: number | null = null;
    let liveDelhiveryExpressPaise: number | null = null;
    let liveDelhiveryServiceable: boolean | null = null;

    if (/^[1-9]\d{5}$/.test(cleanPin) && !isMaduraiPincode(cleanPin, city)) {
      const delhCfg = getDelhiveryConfig();
      if (delhCfg.isConfigured) {
        try {
          const [svc, surfCharge, expCharge] = await Promise.all([
            checkDelhiveryServiceability(cleanPin, delhCfg).catch(() => null),
            fetchDelhiveryShippingCharges({ destinationPin: cleanPin, weightGrams, mode: 'Surface', cfg: delhCfg }).catch(() => null),
            fetchDelhiveryShippingCharges({ destinationPin: cleanPin, weightGrams, mode: 'Express', cfg: delhCfg }).catch(() => null),
          ]);
          if (svc) {
            liveDelhiveryServiceable = svc.serviceable;
            liveLocation = { city: svc.city, district: svc.district, state: svc.stateCode };
          }
          if (surfCharge && surfCharge.totalAmountPaise > 0) liveDelhiverySurfacePaise = surfCharge.totalAmountPaise;
          if (expCharge && expCharge.totalAmountPaise > 0) liveDelhiveryExpressPaise = expCharge.totalAmountPaise;
        } catch {
          // Fallback to rate card below
        }
      }

      if (!liveLocation) {
        try {
          const ctrl = new AbortController();
          const timer = setTimeout(() => ctrl.abort(), 1800);
          const locRes = await fetch(`${DELHIVERY_ORIGIN.endpoints.getLocation}?pincode=${cleanPin}`, {
            signal: ctrl.signal,
            headers: { Accept: 'application/json' },
          });
          clearTimeout(timer);
          if (locRes.ok) {
            const locJson = (await locRes.json()) as {
              data?: Array<{ city?: string; district?: string; state?: string; zone?: string }>;
            };
            if (locJson?.data?.[0]) {
              liveLocation = locJson.data[0];
            }
          }
        } catch {
          // Fallback to deterministic scraped Delhivery zone table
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
      isCod,
    });

    if (liveDelhiveryServiceable === false) {
      result.serviceable = false;
      result.reason = `Delhivery One reports pincode ${cleanPin} is currently non-serviceable (NSZ).`;
      result.options = [];
    } else if (result.serviceable && (liveDelhiverySurfacePaise || liveDelhiveryExpressPaise)) {
      result.options = result.options.map((opt) => {
        if ((opt.code === 'delhivery' || /delhivery/i.test(opt.name)) && opt.ratePaise > 0) {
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
      delhiveryLiveApiUsed: Boolean(liveDelhiverySurfacePaise || liveDelhiveryExpressPaise || liveDelhiveryServiceable !== null),
    });
  });

  // Cart price recalculation (Section 17.7)
  app.post('/api/v1/cart/calculate', (req, res) => {
    res.setHeader('Cache-Control', 'no-store');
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
      stateCode = 'Tamil Nadu',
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
      roundOffTotal: db.settings.roundOffTotal,
    });
    res.json({ breakdown });
  });

  // Checkout start -> atomic stock reservation (10 mins)
  app.post('/api/v1/checkout/start', (req, res) => {
    const idempKey = req.header('Idempotency-Key');
    if (idempKey && idempotencyStore.has(idempKey)) {
      const cached = idempotencyStore.get(idempKey)!;
      res.status(cached.status).json(cached.body);
      return;
    }

    const { lines = [], cartToken = `cart-${Date.now()}` } = req.body as { lines: CartLineInput[]; cartToken?: string };
    if (!lines.length) {
      res.status(400).json({ code: 'EMPTY_CART', message: 'Your cart is empty.' });
      return;
    }

    // Check stock availability atomically
    const reservedItems: Array<{ variantId: string; batchId: string; qty: number }> = [];
    for (const line of lines) {
      const prod = db.products.find((p) => p.id === line.productId);
      const variant = prod?.variants.find((v) => v.id === line.variantId);
      if (!prod || !variant) {
        res.status(400).json({ code: 'INVALID_ITEM', message: 'One or more products no longer exist.' });
        return;
      }
      const available = variant.onHand - variant.reserved;
      if (available < line.qty) {
        res.status(409).json({
          code: 'OUT_OF_STOCK',
          message: `Only ${available} left for ${prod.nameEn} (${variant.sizeLabel}).`,
          variantId: variant.id,
          available,
        });
        return;
      }
      const fefo = allocateBatchesFEFO(db.batches, variant.id, line.qty);
      if (!fefo.ok) {
        res.status(409).json({
          code: 'OUT_OF_STOCK',
          message: `Insufficient batch stock for ${prod.nameEn} (${variant.sizeLabel}).`,
          variantId: variant.id,
          available: fefo.available,
        });
        return;
      }
      for (const alloc of fefo.allocations) {
        reservedItems.push({ variantId: variant.id, batchId: alloc.batchId, qty: alloc.qty });
      }
    }

    // Apply reservations
    for (const line of lines) {
      const prod = db.products.find((p) => p.id === line.productId)!;
      const variant = prod.variants.find((v) => v.id === line.variantId)!;
      variant.reserved += line.qty;
    }

    const reservationId = `resv-${Date.now()}`;
    const expiresAt = new Date(Date.now() + db.settings.stockReservationMinutes * 60000).toISOString();
    db.stockReservations.push({
      id: reservationId,
      cartToken,
      items: reservedItems,
      expiresAt,
      status: 'active',
    });
    persistDb();
    emitRealtime('stock.changed', 'public', { reason: 'checkout_reserved' });

    const body = { ok: true, reservationId, expiresAt };
    if (idempKey) idempotencyStore.set(idempKey, { status: 200, body, createdAt: Date.now() });
    res.json(body);
  });

  // Checkout confirm -> convert reservation, deduct FEFO batches, create order & GST invoice
  app.post('/api/v1/checkout/confirm', async (req, res) => {
    const idempKey = req.header('Idempotency-Key');
    if (idempKey && idempotencyStore.has(idempKey)) {
      const cached = idempotencyStore.get(idempKey)!;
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
      utmCampaign,
    } = req.body as {
      reservationId?: string;
      lines: CartLineInput[];
      customerId?: string;
      uid?: string;
      customerEmail?: string;
      phone: string;
      customerName: string;
      address: Address;
      paymentMethod?: PaymentMethod;
      couponCode?: string;
      useWalletPaise?: number;
      usePoints?: number;
      selectedCourierName?: string;
      selectedShippingPaise?: number;
      giftMessage?: string;
      utmSource?: string;
      utmCampaign?: string;
    };

    if (!Array.isArray(lines) || lines.length === 0) {
      res.status(400).json({ code: 'EMPTY_CART', message: 'Your cart is empty. Please add at least one product before confirming.' });
      return;
    }

    const normalizedPhone = normalizeIndianPhone(phone || address?.phone || '');
    if (!normalizedPhone) {
      res.status(400).json({ code: 'INVALID_PHONE', message: 'Valid 10-digit Indian mobile number is required.' });
      return;
    }

    // Find or create customer
    let customer =
      (customerId && db.customers.find((c) => c.id === customerId)) ||
      (uid && db.customers.find((c) => c.uid === uid)) ||
      db.customers.find((c) => c.phone === normalizedPhone);
    if (!customer) {
      customer = {
        id: `cust-${Date.now()}`,
        uid: uid || undefined,
        name: customerName || address.name || 'Customer',
        phone: normalizedPhone,
        email: customerEmail || '',
        language: 'en',
        group: 'Regular',
        walletPaise: 0,
        auraPoints: 0,
        referralCode: `AURA${Math.floor(1000 + Math.random() * 9000)}`,
        totalOrders: 0,
        totalSpentPaise: 0,
        failedCodCount: 0,
        codAllowed: true,
        marketingConsent: true,
        consentAt: new Date().toISOString(),
        blocked: false,
        notes: '',
        city: address.city,
        pincode: address.pincode,
        createdAt: new Date().toISOString(),
      };
      db.customers.unshift(customer);
    } else {
      if (uid) customer.uid = uid;
      if (customerEmail) customer.email = customerEmail;
    }

    // Server-side recalculation (with Madurai Free Delivery + Delhivery Rate Card)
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
      stateCode: address.state || 'Tamil Nadu',
      roundOffTotal: db.settings.roundOffTotal,
    });

    // Deduct stock via FEFO batches
    const resv = reservationId ? db.stockReservations.find((r) => r.id === reservationId && r.status === 'active') : undefined;
    const orderItems: OrderItem[] = [];
    const orderSeq = 1046 + db.orders.length;
    const orderNumber = `AURA-2026-${orderSeq}`;
    const invoiceNumber = `${db.settings.invoicePrefix}${String(orderSeq).padStart(5, '0')}`;
    const orderId = `ord-${Date.now()}`;

    for (const line of lines) {
      const prod = db.products.find((p) => p.id === line.productId);
      const variant = prod?.variants.find((v) => v.id === line.variantId);
      if (!prod || !variant) {
        res.status(400).json({ code: 'INVALID_ITEM', message: 'Invalid product in cart.' });
        return;
      }

      if (resv) {
        variant.reserved = Math.max(0, variant.reserved - line.qty);
      }
      const fefo = allocateBatchesFEFO(db.batches, variant.id, line.qty);
      if (!fefo.ok) {
        res.status(409).json({ code: 'OUT_OF_STOCK', message: `Insufficient stock for ${prod.nameEn} (${variant.sizeLabel}).` });
        return;
      }

      for (const alloc of fefo.allocations) {
        const batch = db.batches.find((b) => b.id === alloc.batchId)!;
        batch.qtyAvailable = Math.max(0, batch.qtyAvailable - alloc.qty);
        if (batch.qtyAvailable === 0) batch.status = 'exhausted';
        db.stockMovements.unshift({
          id: `sm-${Date.now()}-${Math.random().toString(36).slice(2, 5)}`,
          variantId: variant.id,
          sku: variant.sku,
          productName: `${prod.nameEn} (${variant.sizeLabel})`,
          batchNumber: batch.batchNumber,
          type: 'order',
          qty: -alloc.qty,
          reason: `Order ${orderNumber}`,
          orderId,
          staffName: 'System',
          createdAt: new Date().toISOString(),
        });
      }
      syncVariantStockFromBatches(variant.id);

      // Handle subscription creation if selected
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
          nextRunAt: new Date(Date.now() + line.subscribeDays * 86400000).toISOString().slice(0, 10),
          status: 'active',
          addressId: address.id || 'addr-new',
          skipNext: false,
        });
      }

      const firstBatch = fefo.allocations[0];
      const lineTotal = variant.pricePaise * line.qty;
      const lineTax = Math.round((lineTotal * prod.gstPercent) / (100 + prod.gstPercent));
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
        taxPaise: lineTax,
      });
    }

    if (resv) resv.status = 'converted';

    // Deduct wallet & points; credit coupon usage
    if (breakdown.walletUsedPaise > 0) customer.walletPaise = Math.max(0, customer.walletPaise - breakdown.walletUsedPaise);
    if (breakdown.pointsUsed > 0) customer.auraPoints = Math.max(0, customer.auraPoints - breakdown.pointsUsed);
    const earnedPoints = Math.floor(breakdown.totalPaise / 1000) * db.settings.pointsPer10Rupees;
    customer.auraPoints += earnedPoints;
    customer.totalOrders += 1;
    customer.totalSpentPaise += breakdown.totalPaise;
    customer.lastOrderDate = new Date().toISOString();

    if (breakdown.appliedCouponCode) {
      const cp = db.siteConfig.coupons.find((c) => c.code === breakdown.appliedCouponCode);
      if (cp) {
        cp.usedCount += 1;
        cp.revenuePaise += breakdown.totalPaise;
      }
    }

    const nowIso = new Date().toISOString();
    const insideMaduraiOrder = isMaduraiPincode(address.pincode, address.city);
    const zoneMetaOrder = classifyDelhiveryZone(address.pincode, address.city);
    const newOrder: Order = {
      id: orderId,
      orderNumber,
      invoiceNumber,
      customerId: customer.id,
      uid: uid || customer.uid,
      customerName: customer.name,
      customerEmail: customerEmail || customer.email || '',
      customerPhone: customer.phone,
      address: { ...address, customerId: customer.id, id: address.id || `addr-${Date.now()}` },
      isInsideMadurai: insideMaduraiOrder,
      delhiveryZone: zoneMetaOrder.zoneLabel,
      status: 'confirmed',
      paymentStatus: 'none',
      paymentMethod: 'direct',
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
      source: 'website',
      utmSource: utmSource || 'direct',
      utmCampaign: utmCampaign || undefined,
      giftMessage: giftMessage || undefined,
      notes: giftMessage ? `Gift note: ${giftMessage}` : '',
      courierName: insideMaduraiOrder
        ? 'Madurai Local Mill Delivery (FREE)'
        : selectedCourierName || 'Delhivery Surface (Business Rate)',
      packingChecklist: { rightItems: false, leakProofSeal: false, packingPhotoUrl: '', invoiceInside: false },
      items: orderItems,
      events: [
        { id: `ev-${Date.now()}-1`, type: 'placed', message: 'Order placed directly on storefront', actor: 'customer', actorName: customer.name, createdAt: nowIso },
        { id: `ev-${Date.now()}-2`, type: 'confirmed', message: 'Order confirmed & queued for fresh packing', actor: 'system', actorName: 'Aura Mill', createdAt: nowIso },
      ],
      placedAt: nowIso,
      updatedAt: nowIso,
    };

    db.orders.unshift(newOrder);
    db.notifications.unshift({
      id: `not-${Date.now()}`,
      group: 'Orders',
      title: `New Order ${orderNumber} (${formatINR(newOrder.totalPaise)})`,
      body: `${customer.name} · ${orderItems.map((i) => `${i.qty}x ${i.sizeLabel}`).join(', ')}`,
      link: '/admin/orders',
      read: false,
      whatsappEnabled: true,
      createdAt: nowIso,
    });

    await persistDbNow();
    emitRealtime('order.created', 'admin', newOrder);
    emitRealtime('stock.changed', 'public', { reason: 'order_confirmed', orderNumber });
    emitRealtime('notification.new', 'admin', db.notifications[0]);

    const body = { ok: true, order: newOrder, earnedPoints, customer };
    if (idempKey) idempotencyStore.set(idempKey, { status: 200, body, createdAt: Date.now() });
    res.json(body);
  });

  // Track order (requires orderNumber + phone or customerId)
  app.get('/api/v1/orders/:number/track', (req, res) => {
    const orderNum = req.params.number.trim().toUpperCase();
    const phone = String(req.query.phone || '').trim();
    const order = db.orders.find((o) => o.orderNumber.toUpperCase() === orderNum);
    if (!order) {
      res.status(404).json({ code: 'NOT_FOUND', message: `Order ${orderNum} not found.` });
      return;
    }
    if (phone) {
      const normalized = normalizeIndianPhone(phone);
      if (normalized && order.customerPhone !== normalized && !order.customerPhone.endsWith(phone.slice(-4))) {
        res.status(403).json({ code: 'PHONE_MISMATCH', message: 'Phone number does not match this order.' });
        return;
      }
    }
    res.json({ order });
  });

  // Printable GST Invoice
  app.get('/api/v1/orders/:id/invoice', (req, res) => {
    const order = db.orders.find((o) => o.id === req.params.id || o.orderNumber === req.params.id);
    if (!order) {
      res.status(404).send('Invoice not found');
      return;
    }
    res.setHeader('Content-Type', 'text/html; charset=utf-8');
    res.send(`<!doctype html><html><head><title>Tax Invoice ${order.invoiceNumber}</title>
      <style>body{font-family:system-ui,sans-serif;max-width:780px;margin:32px auto;padding:24px;color:#1D1B16}
      .hdr{display:flex;justify-content:space-between;border-bottom:2px solid #1F4D36;padding-bottom:16px}
      table{width:100%;border-collapse:collapse;margin-top:20px}th,td{border:1px solid #ddd;padding:10px;text-align:left}
      th{background:#FFF6DE}</style></head>
      <body>
        <div class="hdr">
          <div><h2>${db.settings.businessName}</h2><p>${db.settings.address}</p><p>GSTIN: ${db.settings.gstin} · FSSAI: ${db.settings.fssaiNumber}</p></div>
          <div style="text-align:right"><h3>TAX INVOICE</h3><p><strong>${order.invoiceNumber}</strong></p><p>Order: ${order.orderNumber}</p><p>Date: ${new Date(order.placedAt).toLocaleDateString('en-IN')}</p></div>
        </div>
        <p style="margin-top:16px"><strong>Billed & Shipped To:</strong> ${order.customerName} (${order.customerPhone})<br/>
        ${order.address.line1}, ${order.address.city}, ${order.address.state} - ${order.address.pincode}</p>
        <table>
          <thead><tr><th>Item</th><th>HSN</th><th>Batch</th><th>Qty</th><th>Rate</th><th>GST %</th><th>Amount</th></tr></thead>
          <tbody>
            ${order.items.map((i) => `<tr><td>${i.nameEn} (${i.sizeLabel})</td><td>${i.hsnCode}</td><td>${i.batchNumber}</td><td>${i.qty}</td><td>${formatINR(i.unitPricePaise)}</td><td>${i.gstPercent}%</td><td>${formatINR(i.unitPricePaise * i.qty)}</td></tr>`).join('')}
          </tbody>
        </table>
        <div style="margin-top:20px;text-align:right">
          <p>Subtotal: ${formatINR(order.subtotalPaise)}</p>
          ${order.couponDiscountPaise > 0 ? `<p>Discount: -${formatINR(order.couponDiscountPaise)}</p>` : ''}
          <p>Shipping: ${order.shippingPaise === 0 ? 'FREE' : formatINR(order.shippingPaise)}</p>
          <p>Taxable Value: ${formatINR(order.taxableValuePaise)} | GST Included: ${formatINR(order.taxPaise)}</p>
          <h2>Total: ${formatINR(order.totalPaise)}</h2>
        </div>
        <p style="margin-top:24px;font-size:12px;color:#555">System-generated GST invoice · ${db.settings.legalName}</p>
        <button onclick="window.print()">Print / Save PDF</button>
      </body></html>`);
  });

  // Customer cancel before packing
  app.post('/api/v1/orders/:id/cancel', (req, res) => {
    const order = db.orders.find((o) => o.id === req.params.id || o.orderNumber === req.params.id);
    if (!order) {
      res.status(404).json({ code: 'NOT_FOUND', message: 'Order not found' });
      return;
    }
    if (!['pending_payment', 'cod_pending_otp', 'confirmed'].includes(order.status)) {
      res.status(400).json({ code: 'CANNOT_CANCEL', message: 'Orders already packed or shipped cannot be cancelled here.' });
      return;
    }
    order.status = 'cancelled';
    order.updatedAt = new Date().toISOString();
    order.events.push({
      id: `ev-${Date.now()}`,
      type: 'cancelled',
      message: `Cancelled by customer: ${req.body.reason || 'Changed mind'}`,
      actor: 'customer',
      actorName: order.customerName,
      createdAt: order.updatedAt,
    });
    // Restore batch stock
    for (const item of order.items) {
      const batch = db.batches.find((b) => b.id === item.batchId);
      if (batch) {
        batch.qtyAvailable += item.qty;
        batch.status = 'active';
      }
      syncVariantStockFromBatches(item.variantId);
      db.stockMovements.unshift({
        id: `sm-${Date.now()}-${item.id}`,
        variantId: item.variantId,
        sku: item.variantId,
        productName: item.nameEn,
        batchNumber: item.batchNumber,
        type: 'cancel',
        qty: item.qty,
        reason: `Customer cancelled ${order.orderNumber}`,
        orderId: order.id,
        staffName: 'System',
        createdAt: order.updatedAt,
      });
    }
    persistDb();
    emitRealtime('order.status_changed', 'admin', order);
    emitRealtime('order.status_changed', `order:${order.orderNumber}`, order);
    emitRealtime('stock.changed', 'public', { reason: 'order_cancelled' });
    res.json({ ok: true, order });
  });

  // Customer Account data
  app.get('/api/v1/customers/:id/account', (req, res) => {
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

  app.post('/api/v1/customers/:id/addresses', (req, res) => {
    const addr: Address = {
      id: `addr-${Date.now()}`,
      customerId: req.params.id,
      name: req.body.name,
      phone: req.body.phone,
      line1: req.body.line1,
      line2: req.body.line2 || '',
      landmark: req.body.landmark || '',
      city: req.body.city,
      state: req.body.state || 'Tamil Nadu',
      pincode: req.body.pincode,
      isDefault: Boolean(req.body.isDefault),
    };
    if (addr.isDefault) {
      db.addresses.filter((a) => a.customerId === req.params.id).forEach((a) => (a.isDefault = false));
    }
    db.addresses.unshift(addr);
    persistDb();
    res.json({ ok: true, address: addr });
  });

  app.post('/api/v1/customers/:id/redeem', (req, res) => {
    const customer = db.customers.find((c) => c.id === req.params.id);
    if (!customer) {
      res.status(404).json({ code: 'NOT_FOUND', message: 'Customer not found' });
      return;
    }
    const points = Number(req.body.points || 100);
    if (customer.auraPoints < points) {
      res.status(400).json({ code: 'INSUFFICIENT_POINTS', message: 'Not enough Aura Drops to redeem this reward.' });
      return;
    }
    customer.auraPoints -= points;
    customer.walletPaise += points * db.settings.pointValuePaise;
    persistDb();
    res.json({ ok: true, customer });
  });

  app.patch('/api/v1/subscriptions/:id', (req, res) => {
    const sub = db.subscriptions.find((s) => s.id === req.params.id);
    if (!sub) {
      res.status(404).json({ code: 'NOT_FOUND', message: 'Subscription not found' });
      return;
    }
    if (req.body.status) sub.status = req.body.status;
    if (typeof req.body.skipNext === 'boolean') sub.skipNext = req.body.skipNext;
    if (req.body.frequencyDays) sub.frequencyDays = req.body.frequencyDays;
    if (req.body.qty) sub.qty = req.body.qty;
    persistDb();
    res.json({ ok: true, subscription: sub });
  });

  app.post('/api/v1/orders/:id/claims', (req, res) => {
    const order = db.orders.find((o) => o.id === req.params.id || o.orderNumber === req.params.id);
    if (!order) {
      res.status(404).json({ code: 'NOT_FOUND', message: 'Order not found' });
      return;
    }
    const claim = {
      id: `clm-${Date.now()}`,
      orderId: order.id,
      orderNumber: order.orderNumber,
      customerId: order.customerId,
      customerName: order.customerName,
      customerPhone: order.customerPhone,
      type: req.body.type || 'leak',
      description: req.body.description || 'Leakage or bottle damage reported',
      photos: req.body.photos?.length ? req.body.photos : [IMAGES.groundnut],
      batchNumber: order.items[0]?.batchNumber,
      status: 'open' as const,
      courierClaimStatus: 'raised' as const,
      createdAt: new Date().toISOString(),
    };
    db.claims.unshift(claim);
    db.notifications.unshift({
      id: `not-${Date.now()}`,
      group: 'Customers',
      title: `New Claim on ${order.orderNumber}`,
      body: claim.description,
      link: '/admin/claims',
      read: false,
      whatsappEnabled: true,
      createdAt: claim.createdAt,
    });
    persistDb();
    emitRealtime('claim.new', 'admin', claim);
    emitRealtime('notification.new', 'admin', db.notifications[0]);
    res.json({ ok: true, claim });
  });

  // ==================== ADMIN API (SERVER-SIDE RBAC) ====================

  app.get('/api/v1/admin/bootstrap', async (req, res) => {
    const forceFresh = req.query.fresh === '1' || req.query.fresh === 'true';
    await refreshFromSupabaseIfNeeded(forceFresh);
    const staff = getStaffFromReq(req);
    const toIstDateKey = (iso: string) => {
      const ts = Date.parse(iso);
      if (Number.isNaN(ts)) return iso.slice(0, 10);
      return new Date(ts + 330 * 60000).toISOString().slice(0, 10);
    };
    const todayKey = toIstDateKey(new Date().toISOString());
    const todayOrdersList = db.orders.filter((o) => toIstDateKey(o.placedAt || '') === todayKey);
    const todayOrders = todayOrdersList.length;
    const todaySalesPaise = todayOrdersList.filter((o) => o.status !== 'cancelled').reduce((s, o) => s + o.totalPaise, 0);
    const toPack = db.orders.filter((o) => o.status === 'confirmed').length;
    const toShip = db.orders.filter((o) => o.status === 'packed').length;
    const lowStockCount = db.products.reduce((acc, p) => acc + p.variants.filter((v) => v.onHand - v.reserved <= v.minLevel).length, 0);
    const failedDeliveries = db.orders.filter((o) => o.status === 'failed_delivery' || o.status === 'rto').length;

    const salesMap = computeProduct30dSalesMap(db.orders);
    const productsWithRealSales = db.products.map((p) => ({
      ...p,
      salesLast30Days: salesMap[p.id] || 0,
    }));

    res.json({
      currentStaff: staff,
      permissions: ROLE_PERMISSIONS[staff.role],
      kpis: { todayOrders, todaySalesPaise, toPack, toShip, lowStockCount, failedDeliveries },
      orders: hasPerm(staff.role, 'orders') ? db.orders : [],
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
      staff: hasPerm(staff.role, 'staff') ? db.staff : [],
      auditLogs: db.auditLogs.slice(0, 100),
      notifications: db.notifications,
      settings: db.settings,
      customersTotal: db.customers.length,
      wholesaleEnquiriesCount: db.wholesaleEnquiries.length,
      contactEnquiriesCount: db.contactEnquiries.length,
      newsletterCount: db.newsletterSubscribers.length,
      stockAlertsCount: db.stockAlerts.length,
    });
  });

  // Notifications Read State
  app.post('/api/v1/admin/notifications/read-all', (_req, res) => {
    db.notifications.forEach((n) => {
      n.read = true;
    });
    persistDb();
    res.json({ ok: true, notifications: db.notifications });
  });

  app.patch('/api/v1/admin/notifications/:id/read', (req, res) => {
    const item = db.notifications.find((n) => n.id === req.params.id);
    if (item) {
      item.read = true;
      persistDb();
    }
    res.json({ ok: true, notifications: db.notifications });
  });

  // Admin Enquiries & Leads Bundle
  app.get('/api/v1/admin/enquiries', requireRole('customers'), (_req, res) => {
    res.json({
      wholesaleEnquiries: db.wholesaleEnquiries,
      contactEnquiries: db.contactEnquiries,
      newsletterSubscribers: db.newsletterSubscribers,
      stockAlerts: db.stockAlerts,
    });
  });

  // Update Customer Profile (Group, COD toggle, Block, Notes, City/Pincode)
  app.patch('/api/v1/admin/customers/:id', requireRole('customers'), (req, res) => {
    const staff = getStaffFromReq(req);
    const cust = db.customers.find((c) => c.id === req.params.id);
    if (!cust) {
      res.status(404).json({ code: 'NOT_FOUND', message: 'Customer not found' });
      return;
    }
    const prevSummary = `${cust.group} | COD:${cust.codAllowed} | Blocked:${cust.blocked}`;
    const { name, group, codAllowed, blocked, notes, city, pincode } = req.body as Partial<Customer>;
    if (typeof name === 'string' && name.trim()) cust.name = name.trim();
    if (group && ['Regular', 'Wholesale', 'VIP', 'Inactive'].includes(group)) cust.group = group;
    if (typeof codAllowed === 'boolean') cust.codAllowed = codAllowed;
    if (typeof blocked === 'boolean') cust.blocked = blocked;
    if (typeof notes === 'string') cust.notes = notes;
    if (typeof city === 'string' && city.trim()) cust.city = city.trim();
    if (typeof pincode === 'string' && pincode.trim()) cust.pincode = pincode.trim();

    const nextSummary = `${cust.group} | COD:${cust.codAllowed} | Blocked:${cust.blocked}`;
    writeAudit(staff, 'UPDATE_CUSTOMER', 'Customer', cust.phone, prevSummary, nextSummary, req);
    persistDb();
    res.json({ ok: true, customer: cust });
  });

  // Paginated Customers CRM (1,000+ rows server-side)
  app.get('/api/v1/admin/customers', requireRole('customers'), (req, res) => {
    const search = String(req.query.q || '').toLowerCase();
    const segment = String(req.query.segment || 'all');
    const page = Math.max(1, Number(req.query.page || 1));
    const limit = Math.min(100, Math.max(10, Number(req.query.limit || 25)));

    let list = db.customers;
    if (search) {
      list = list.filter((c) => c.name.toLowerCase().includes(search) || c.phone.includes(search) || c.city.toLowerCase().includes(search));
    }
    if (segment === 'Loyal') list = list.filter((c) => c.totalOrders >= 5);
    else if (segment === 'Big spenders') list = list.filter((c) => c.totalSpentPaise >= 300000);
    else if (segment === 'At risk') list = list.filter((c) => c.group === 'Inactive');
    else if (segment === 'Wholesale') list = list.filter((c) => c.group === 'Wholesale');
    else if (segment === 'Subscribers') list = list.filter((c) => c.isSubscriber);
    else if (segment === 'Complainers') list = list.filter((c) => c.hasComplaint);
    else if (segment === 'VIP') list = list.filter((c) => c.group === 'VIP');

    const total = list.length;
    const items = list.slice((page - 1) * limit, page * limit);
    res.json({ items, total, page, limit, totalPages: Math.ceil(total / limit) });
  });

  app.post('/api/v1/admin/customers/import', requireRole('customers'), (req, res) => {
    const staff = getStaffFromReq(req);
    const rows = Array.isArray(req.body.rows) ? req.body.rows : [];
    let imported = 0;
    let skipped = 0;
    for (const r of rows) {
      const phone = normalizeIndianPhone(String(r.phone || ''));
      if (!phone || !r.name) {
        skipped += 1;
        continue;
      }
      if (!db.customers.some((c) => c.phone === phone)) {
        db.customers.unshift({
          id: `cust-imp-${Date.now()}-${imported}`,
          name: String(r.name),
          phone,
          email: String(r.email || ''),
          language: 'en',
          group: (r.group as Customer['group']) || 'Regular',
          walletPaise: 0,
          auraPoints: 0,
          referralCode: `AURA${Math.floor(1000 + Math.random() * 9000)}`,
          totalOrders: Number(r.totalOrders || 0),
          totalSpentPaise: 0,
          failedCodCount: 0,
          codAllowed: true,
          marketingConsent: false, // DPDP Act rule: import as no consent unless proof
          blocked: false,
          notes: String(r.notes || ''),
          city: String(r.city || 'Chennai'),
          pincode: String(r.pincode || '600001'),
          createdAt: new Date().toISOString(),
        });
        imported += 1;
      } else {
        skipped += 1;
      }
    }
    writeAudit(staff, 'IMPORT_CUSTOMERS', 'Customer', 'bulk', '-', `Imported ${imported}, skipped ${skipped}`, req);
    persistDb();
    res.json({ ok: true, imported, skipped, totalCustomers: db.customers.length });
  });

  // Admin: Dedicated Orders Query & Live Supabase Diagnostics API
  app.get('/api/v1/admin/orders', requireRole('orders'), async (req, res) => {
    const forceFresh = req.query.fresh === '1' || req.query.fresh === 'true';
    await refreshFromSupabaseIfNeeded(forceFresh);
    const staff = getStaffFromReq(req);
    const statusFilter = String(req.query.status || 'all').trim();
    const searchQuery = String(req.query.q || '').trim();

    const filtered = db.orders.filter((o) => {
      if (!matchesOrderStatusFilter(o.status, statusFilter)) return false;
      if (searchQuery) {
        const hay = `${o.orderNumber} ${o.invoiceNumber} ${o.customerName} ${o.customerPhone} ${o.awbNumber || ''}`.toLowerCase();
        if (!hay.includes(searchQuery.toLowerCase())) return false;
      }
      return true;
    });

    const supabaseStatus = supabaseStorage.getStatus();
    res.setHeader('Cache-Control', 'no-store');
    res.json({
      ok: true,
      fetchedAt: new Date().toISOString(),
      databaseMode: supabaseStatus.connected ? supabaseStatus.mode : 'sqlite',
      supabase: supabaseStatus,
      queryParams: {
        status: statusFilter,
        q: searchQuery,
        fresh: forceFresh,
        staffRole: staff.role,
      },
      totalInDatabase: db.orders.length,
      filteredCount: filtered.length,
      orders: filtered,
      ordersQueryLogs: supabaseStorage.getOrdersQueryLogs().slice(0, 15),
    });
  });

  app.get('/api/v1/admin/orders/diagnostics', requireRole('orders'), async (req, res) => {
    await refreshFromSupabaseIfNeeded(true);
    const staff = getStaffFromReq(req);
    const statusFilter = String(req.query.status || 'all').trim();
    const searchQuery = String(req.query.q || '').trim();
    const supabaseStatus = supabaseStorage.getStatus();
    const liveInspection = await supabaseStorage.inspectOrdersTableLive();

    const visibleOrders = db.orders.filter((o) => {
      if (!matchesOrderStatusFilter(o.status, statusFilter)) return false;
      if (searchQuery) {
        const hay = `${o.orderNumber} ${o.invoiceNumber} ${o.customerName} ${o.customerPhone} ${o.awbNumber || ''}`.toLowerCase();
        if (!hay.includes(searchQuery.toLowerCase())) return false;
      }
      return true;
    });

    const report = runAdminOrdersDiagnostic({
      databaseMode: supabaseStatus.connected ? supabaseStatus.mode : 'sqlite',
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
        visibleOrdersCount: visibleOrders.length,
      },
    });

    res.setHeader('Cache-Control', 'no-store');
    res.json({
      ok: true,
      supabase: supabaseStatus,
      liveInspection: {
        actualSqlColumns: liveInspection.actualSqlColumns,
        rlsPolicies: liveInspection.rlsPolicies,
        rawOrdersCount: liveInspection.rawOrders.length,
        rawOrderItemsCount: liveInspection.rawOrderItems.length,
        rawOrdersSample: liveInspection.rawOrders.slice(0, 5).map(({ payload_json: _ignored, ...cols }) => cols),
      },
      diagnostic: report,
    });
  });

  // Admin: Order status transition & packing checklist
  app.patch('/api/v1/admin/orders/:id/status', requireRole('orders'), (req, res) => {
    const staff = getStaffFromReq(req);
    const order = db.orders.find((o) => o.id === req.params.id);
    if (!order) {
      res.status(404).json({ code: 'NOT_FOUND', message: 'Order not found' });
      return;
    }
    const nextStatus = req.body.status as OrderStatus;
    if (!canTransitionOrderStatus(order.status, nextStatus)) {
      res.status(400).json({ code: 'ILLEGAL_TRANSITION', message: `Cannot move order from ${order.status} to ${nextStatus}.` });
      return;
    }
    if (nextStatus === 'packed' && req.body.checklist) {
      order.packingChecklist = { ...req.body.checklist, completedBy: staff.name, completedAt: new Date().toISOString() };
    }
    const prevStatus = order.status;
    order.status = nextStatus;
    order.updatedAt = new Date().toISOString();
    order.events.push({
      id: `ev-${Date.now()}`,
      type: nextStatus,
      message: req.body.note || `Marked as ${nextStatus.replace(/_/g, ' ')}`,
      actor: 'staff',
      actorName: staff.name,
      createdAt: order.updatedAt,
    });

    if (nextStatus === 'cancelled') {
      for (const item of order.items) {
        const b = db.batches.find((bt) => bt.id === item.batchId);
        if (b) {
          b.qtyAvailable += item.qty;
          b.status = 'active';
        }
        syncVariantStockFromBatches(item.variantId);
      }
      emitRealtime('stock.changed', 'public', { reason: 'admin_cancelled' });
    }

    writeAudit(staff, 'ORDER_STATUS', 'Order', order.orderNumber, prevStatus, nextStatus, req);
    persistDb();
    emitRealtime('order.status_changed', 'admin', order);
    emitRealtime('order.status_changed', `order:${order.orderNumber}`, order);
    res.json({ ok: true, order });
  });

  // Admin: Bulk Order Status Transition
  app.patch('/api/v1/admin/orders/bulk-status', requireRole('orders'), (req, res) => {
    const staff = getStaffFromReq(req);
    const { orderIds = [], status: nextStatus } = req.body as { orderIds?: string[]; status?: OrderStatus };
    if (!Array.isArray(orderIds) || orderIds.length === 0 || !nextStatus) {
      res.status(400).json({ code: 'VALIDATION_ERROR', message: 'Select orders and target status.' });
      return;
    }
    let updatedCount = 0;
    const nowIso = new Date().toISOString();
    for (const oid of orderIds) {
      const order = db.orders.find((o) => o.id === oid);
      if (!order || !canTransitionOrderStatus(order.status, nextStatus)) continue;
      if (nextStatus === 'packed') {
        order.packingChecklist = {
          rightItems: true,
          leakProofSeal: true,
          packingPhotoUrl: order.packingChecklist.packingPhotoUrl || 'bulk-verified.jpg',
          invoiceInside: true,
          completedBy: staff.name,
          completedAt: nowIso,
        };
      }
      const prevStatus = order.status;
      order.status = nextStatus;
      order.updatedAt = nowIso;
      order.events.push({
        id: `ev-${Date.now()}-${oid}`,
        type: nextStatus,
        message: `Bulk updated to ${nextStatus.replace(/_/g, ' ')}`,
        actor: 'staff',
        actorName: staff.name,
        createdAt: nowIso,
      });
      writeAudit(staff, 'BULK_ORDER_STATUS', 'Order', order.orderNumber, prevStatus, nextStatus, req);
      updatedCount += 1;
    }
    persistDb();
    emitRealtime('order.status_changed', 'admin', { bulk: true, updatedCount });
    res.json({ ok: true, updatedCount });
  });

  // Admin: Manual Order Entry (Phone / WhatsApp)
  app.post('/api/v1/admin/orders/manual', requireRole('orders'), async (req, res) => {
    const staff = getStaffFromReq(req);
    const {
      customerName,
      phone,
      city,
      state = 'Tamil Nadu',
      pincode,
      addressLine1,
      items,
      paymentMethod,
      source = 'whatsapp',
      notes = '',
    } = req.body;
    const normalized = normalizeIndianPhone(String(phone || ''));
    if (!normalized || !customerName || !items?.length) {
      res.status(400).json({ code: 'VALIDATION_ERROR', message: 'Customer name, valid phone, and at least one oil item are required.' });
      return;
    }

    // Upsert / link customer in directory
    let customer = db.customers.find((c) => c.phone === normalized);
    if (!customer) {
      customer = {
        id: `cust-${Date.now()}`,
        name: String(customerName).trim(),
        phone: normalized,
        email: '',
        language: 'en',
        group: 'Regular',
        walletPaise: 0,
        auraPoints: 0,
        referralCode: `AURA${Math.floor(1000 + Math.random() * 9000)}`,
        totalOrders: 0,
        totalSpentPaise: 0,
        failedCodCount: 0,
        codAllowed: true,
        marketingConsent: true,
        consentAt: new Date().toISOString(),
        blocked: false,
        notes: 'Created from manual admin order',
        city: city || 'Madurai',
        pincode: pincode || '625001',
        createdAt: new Date().toISOString(),
      };
      db.customers.unshift(customer);
    }

    const addr: Address = {
      id: `addr-${Date.now()}`,
      customerId: customer.id,
      name: String(customerName).trim(),
      phone: normalized,
      line1: addressLine1 || 'Phone order address',
      city: city || 'Madurai',
      state: state || 'Tamil Nadu',
      pincode: pincode || '625001',
      isDefault: true,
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
      stateCode: state || 'Tamil Nadu',
      roundOffTotal: db.settings.roundOffTotal,
    });

    const orderSeq = 1046 + db.orders.length;
    const orderNumber = `AURA-2026-${orderSeq}`;
    const orderItems: OrderItem[] = [];
    for (const line of items as CartLineInput[]) {
      const prod = db.products.find((p) => p.id === line.productId);
      const variant = prod?.variants.find((v) => v.id === line.variantId);
      if (!prod || !variant || line.qty <= 0) {
        res.status(400).json({ code: 'INVALID_ITEM', message: 'Invalid product or quantity selected.' });
        return;
      }
      const fefo = allocateBatchesFEFO(db.batches, variant.id, line.qty);
      if (!fefo.ok) {
        res.status(409).json({ code: 'OUT_OF_STOCK', message: `Not enough stock for ${prod.nameEn} (${variant.sizeLabel})` });
        return;
      }
      for (const alloc of fefo.allocations) {
        const b = db.batches.find((bt) => bt.id === alloc.batchId)!;
        b.qtyAvailable -= alloc.qty;
        db.stockMovements.unshift({
          id: `sm-${Date.now()}-${alloc.batchId}`,
          variantId: variant.id,
          sku: variant.sku,
          productName: `${prod.nameEn} (${variant.sizeLabel})`,
          batchNumber: alloc.batchNumber,
          type: 'order',
          qty: -alloc.qty,
          reason: `Manual order ${orderNumber}`,
          staffName: staff.name,
          createdAt: new Date().toISOString(),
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
        taxPaise: Math.round((variant.pricePaise * line.qty * prod.gstPercent) / (100 + prod.gstPercent)),
      });
    }

    const nowIso = new Date().toISOString();
    const insideMaduraiManual = isMaduraiPincode(addr.pincode, addr.city);
    const zoneMetaManual = classifyDelhiveryZone(addr.pincode, addr.city);
    const order: Order = {
      id: `ord-${Date.now()}`,
      orderNumber,
      invoiceNumber: `${db.settings.invoicePrefix}${String(orderSeq).padStart(5, '0')}`,
      customerId: customer.id,
      uid: customer.uid,
      customerName: String(customerName).trim(),
      customerEmail: customer.email || '',
      customerPhone: normalized,
      address: addr,
      isInsideMadurai: insideMaduraiManual,
      delhiveryZone: zoneMetaManual.zoneLabel,
      status: 'confirmed',
      paymentStatus: 'none',
      paymentMethod: 'direct',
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
      courierName: insideMaduraiManual
        ? 'Madurai Local Mill Delivery (FREE)'
        : 'Delhivery Surface (Business Rate)',
      notes: notes ? String(notes).trim() : `Manual ${source} order created by ${staff.name}`,
      packingChecklist: { rightItems: false, leakProofSeal: false, packingPhotoUrl: '', invoiceInside: false },
      items: orderItems,
      events: [{ id: `ev-${Date.now()}`, type: 'placed', message: `Manual ${source} order entered by ${staff.name}`, actor: 'staff', actorName: staff.name, createdAt: nowIso }],
      placedAt: nowIso,
      updatedAt: nowIso,
    };

    customer.totalOrders += 1;
    customer.totalSpentPaise += order.totalPaise;
    customer.lastOrderDate = nowIso;
    customer.city = addr.city;
    customer.pincode = addr.pincode;

    db.orders.unshift(order);
    writeAudit(staff, 'CREATE_MANUAL_ORDER', 'Order', orderNumber, '-', formatINR(order.totalPaise), req);
    await persistDbNow();
    emitRealtime('order.created', 'admin', order);
    emitRealtime('stock.changed', 'public', { reason: 'manual_order' });
    res.json({ ok: true, order });
  });

  // Admin: Shipping Hub — Create Shipment (One-click or 3-step, manifests via Delhivery One CMU when configured)
  app.post('/api/v1/admin/shipping/create', requireRole('shipping'), async (req, res) => {
    const staff = getStaffFromReq(req);
    const { orderId, courierCode, weightGrams, boxSize, shippingMode = 'Surface', waybill: preferredWaybill } = req.body as {
      orderId: string;
      courierCode?: string;
      weightGrams?: number;
      boxSize?: string;
      shippingMode?: DelhiveryShippingMode;
      waybill?: string;
    };
    const order = db.orders.find((o) => o.id === orderId);
    if (!order) {
      res.status(404).json({ code: 'NOT_FOUND', message: 'Order not found' });
      return;
    }
    const partner = db.courierPartners.find((c) => c.code === courierCode) || db.courierPartners[0];
    const safeWeight = Number(weightGrams || 1060);
    const delhiveryQuote = calculateDelhiveryQuote({
      pincode: order.address.pincode,
      city: order.address.city,
      weightGrams: safeWeight,
      subtotalPaise: order.totalPaise,
      isCod: false,
    });
    const computedShippingCost = delhiveryQuote.isInsideMadurai
      ? 0
      : partner.code === 'delhivery'
        ? shippingMode === 'Express'
          ? delhiveryQuote.expressTotalPaise
          : delhiveryQuote.surfaceTotalPaise
        : partner.code === 'dtdc'
          ? delhiveryQuote.expressTotalPaise
          : partner.baseRatePaise;

    let awb = String(preferredWaybill || '').trim();
    let delhiveryManifestInfo: { source: string; uploadWbn?: string; remarks?: string } | null = null;

    if (!delhiveryQuote.isInsideMadurai && partner.code === 'delhivery') {
      try {
        const manifestRes = await createDelhiveryShipment({
          order,
          settings: db.settings,
          weightGrams: safeWeight,
          boxSize: boxSize || '12x12x28 cm',
          shippingMode,
          waybill: awb || undefined,
        });
        delhiveryManifestInfo = {
          source: manifestRes.source,
          uploadWbn: manifestRes.uploadWbn,
          remarks: manifestRes.remarks,
        };
        if (manifestRes.source === 'delhivery_live') {
          if (!manifestRes.ok || !manifestRes.waybill) {
            res.status(400).json({
              code: 'DELHIVERY_MANIFEST_FAILED',
              message: manifestRes.remarks || 'Delhivery One rejected shipment manifestation.',
              raw: manifestRes.raw,
            });
            return;
          }
          awb = manifestRes.waybill;
        }
      } catch (err) {
        res.status(502).json({
          code: 'DELHIVERY_API_ERROR',
          message: err instanceof Error ? err.message : 'Failed to connect to Delhivery One CMU API.',
        });
        return;
      }
    }

    if (!awb) {
      awb = `${partner.code.slice(0, 2).toUpperCase()}${Math.floor(10000000 + Math.random() * 89999999)}`;
    }
    const nowIso = new Date().toISOString();

    const shipment = {
      id: `ship-${Date.now()}`,
      orderId: order.id,
      orderNumber: order.orderNumber,
      customerName: order.customerName,
      customerPhone: order.customerPhone,
      pincode: order.address.pincode,
      courierCode: delhiveryQuote.isInsideMadurai ? 'local' : partner.code,
      courierName: delhiveryQuote.isInsideMadurai
        ? 'Madurai Local Mill Delivery (FREE)'
        : partner.code === 'delhivery'
          ? `Delhivery ${shippingMode} (One B2C)`
          : partner.name,
      awb,
      labelUrl:
        !delhiveryQuote.isInsideMadurai && partner.code === 'delhivery'
          ? `/api/v1/admin/shipping/delhivery/packing-slip/${encodeURIComponent(awb)}`
          : `/api/v1/orders/${order.id}/invoice`,
      status: 'pickup_scheduled' as const,
      weightGrams: safeWeight,
      boxSize: boxSize || '12x12x28 cm',
      shippingCostPaise: computedShippingCost,
      codAmountPaise: 0,
      attemptCount: 0,
      pickupDate: nowIso,
      lastUpdateAt: nowIso,
      daysInTransit: 0,
    };
    db.shipments.unshift(shipment);
    order.status = 'shipped';
    order.courierName = shipment.courierName;
    order.awbNumber = awb;
    order.trackingUrl = partner.code === 'delhivery'
      ? `https://www.delhivery.com/track/package/${awb}`
      : `https://${partner.code}.track.in/${awb}`;
    order.updatedAt = nowIso;
    order.events.push({
      id: `ev-${Date.now()}`,
      type: 'shipped',
      message: `Shipment created via ${shipment.courierName} (AWB: ${awb})${delhiveryManifestInfo?.source === 'delhivery_live' ? ' · Manifested on Delhivery One' : ''}`,
      actor: 'staff',
      actorName: staff.name,
      createdAt: nowIso,
    });
    writeAudit(staff, 'CREATE_SHIPMENT', 'Shipment', awb, 'packed', `shipped (${shipment.courierName})`, req);
    persistDb();
    emitRealtime('shipment.updated', 'admin', shipment);
    emitRealtime('order.status_changed', `order:${order.orderNumber}`, order);
    res.json({ ok: true, shipment, order, delhivery: delhiveryManifestInfo });
  });

  app.post('/api/v1/admin/shipping/couriers/:id/toggle', requireRole('shipping'), (req, res) => {
    const partner = db.courierPartners.find((c) => c.id === req.params.id);
    if (!partner) {
      res.status(404).json({ code: 'NOT_FOUND', message: 'Courier not found' });
      return;
    }
    partner.isActive = !partner.isActive;
    persistDb();
    res.json({ ok: true, courierPartners: db.courierPartners });
  });

  app.post('/api/v1/admin/shipping/shipments/:id/action', requireRole('shipping'), (req, res) => {
    const staff = getStaffFromReq(req);
    const ship = db.shipments.find((s) => s.id === req.params.id);
    if (!ship) {
      res.status(404).json({ code: 'NOT_FOUND', message: 'Shipment not found' });
      return;
    }
    const action = req.body.action as 'reattempt' | 'rto_received' | 'deliver';
    const order = db.orders.find((o) => o.id === ship.orderId);
    const nowIso = new Date().toISOString();

    if (action === 'reattempt') {
      ship.status = 'out_for_delivery';
      ship.attemptCount += 1;
      if (order) {
        order.status = 'out_for_delivery';
        order.events.push({ id: `ev-${Date.now()}`, type: 'out_for_delivery', message: 'Re-attempt scheduled with courier', actor: 'staff', actorName: staff.name, createdAt: nowIso });
      }
    } else if (action === 'rto_received') {
      ship.status = 'rto_received';
      if (!ship.rtoRestored && order) {
        ship.rtoRestored = true;
        order.status = 'rto_received';
        for (const item of order.items) {
          const b = db.batches.find((bt) => bt.id === item.batchId);
          if (b) {
            b.qtyAvailable += item.qty;
            b.status = 'active';
          }
          syncVariantStockFromBatches(item.variantId);
        }
        order.events.push({ id: `ev-${Date.now()}`, type: 'rto_received', message: 'RTO parcel inspected & stock restored', actor: 'staff', actorName: staff.name, createdAt: nowIso });
        emitRealtime('stock.changed', 'public', { reason: 'rto_restored' });
      }
    } else if (action === 'deliver') {
      ship.status = 'delivered';
      if (order) {
        order.status = 'delivered';
        order.events.push({ id: `ev-${Date.now()}`, type: 'delivered', message: 'Delivered to customer', actor: 'courier', actorName: ship.courierName, createdAt: nowIso });
      }
    }
    ship.lastUpdateAt = nowIso;
    persistDb();
    emitRealtime('shipment.updated', 'admin', ship);
    if (order) emitRealtime('order.status_changed', `order:${order.orderNumber}`, order);
    res.json({ ok: true, shipment: ship, order });
  });

  app.put('/api/v1/admin/shipping/rules', requireRole('shipping'), (req, res) => {
    const staff = getStaffFromReq(req);
    const body = req.body as Partial<typeof db.shippingRule>;
    db.shippingRule = {
      ...db.shippingRule,
      freeAbovePaise: Number(body.freeAbovePaise ?? db.shippingRule.freeAbovePaise),
      flatLocalPaise: Number(body.flatLocalPaise ?? db.shippingRule.flatLocalPaise),
      flatNationalPaise: Number(body.flatNationalPaise ?? db.shippingRule.flatNationalPaise),
      codEnabled: typeof body.codEnabled === 'boolean' ? body.codEnabled : db.shippingRule.codEnabled,
      codFeePaise: Number(body.codFeePaise ?? db.shippingRule.codFeePaise),
      codMaxOrderPaise: Number(body.codMaxOrderPaise ?? db.shippingRule.codMaxOrderPaise),
      codAllowedPincodePrefixes: Array.isArray(body.codAllowedPincodePrefixes)
        ? body.codAllowedPincodePrefixes
        : db.shippingRule.codAllowedPincodePrefixes,
      blockedPincodes: Array.isArray(body.blockedPincodes)
        ? body.blockedPincodes
        : db.shippingRule.blockedPincodes,
      selectionStrategy: body.selectionStrategy || db.shippingRule.selectionStrategy,
    };
    writeAudit(staff, 'UPDATE_SHIPPING_RULES', 'ShippingRule', 'global', '-', `Free>${formatINR(db.shippingRule.freeAbovePaise)}`, req);
    persistDb();
    res.json({ ok: true, shippingRule: db.shippingRule });
  });

  app.post('/api/v1/admin/shipping/test-rates', requireRole('shipping'), async (req, res) => {
    const { pincode = '600001', weightGrams = 1000, subtotalPaise = 50000, isCod = false } = req.body as {
      pincode?: string;
      weightGrams?: number;
      subtotalPaise?: number;
      isCod?: boolean;
    };
    const cleanPin = String(pincode).trim();
    const safeWeight = Number(weightGrams || 1000);
    const result = calculateCourierRates({
      partners: db.courierPartners,
      rule: db.shippingRule,
      pincode: cleanPin,
      weightGrams: safeWeight,
      subtotalAfterDiscountsPaise: Number(subtotalPaise || 0),
      isCod: Boolean(isCod),
    });

    let liveKinkoSurface = null;
    let liveKinkoExpress = null;
    let liveTat = null;
    if (!isMaduraiPincode(cleanPin) && getDelhiveryConfig().isConfigured) {
      [liveKinkoSurface, liveKinkoExpress, liveTat] = await Promise.all([
        fetchDelhiveryShippingCharges({ destinationPin: cleanPin, weightGrams: safeWeight, mode: 'Surface' }).catch(() => null),
        fetchDelhiveryShippingCharges({ destinationPin: cleanPin, weightGrams: safeWeight, mode: 'Express' }).catch(() => null),
        fetchDelhiveryExpectedTat({ destinationPin: cleanPin, mode: 'Surface' }).catch(() => null),
      ]);
    }
    res.json({ ok: true, ...result, liveKinkoSurface, liveKinkoExpress, liveTat });
  });

  // ==================== ADMIN: DELHIVERY ONE B2C API SUITE ====================

  app.get('/api/v1/admin/shipping/delhivery/config', requireRole('shipping'), (_req, res) => {
    const cfg = getDelhiveryConfig();
    res.json({
      ok: true,
      env: cfg.env,
      baseUrl: cfg.baseUrl,
      clientName: cfg.clientName,
      warehouseName: cfg.warehouseName,
      isConfigured: cfg.isConfigured,
      originPincode: DELHIVERY_ORIGIN.pincode,
      webhookPath: '/api/v1/webhooks/delhivery',
      endpoints: [
        { name: 'Pincode Serviceability', method: 'GET', path: '/c/api/pin-codes/json/' },
        { name: 'Expected TAT', method: 'GET', path: '/api/dc/expected_tat' },
        { name: 'Shipping Cost (Kinko)', method: 'GET', path: '/api/kinko/v1/invoice/charges/.json' },
        { name: 'Fetch Waybills (AWB)', method: 'GET', path: '/waybill/api/bulk/json/' },
        { name: 'Shipment Manifest (CMU)', method: 'POST', path: '/api/cmu/create.json' },
        { name: 'Packing Slip / Label', method: 'GET', path: '/api/p/packing_slip' },
        { name: 'Pickup Request', method: 'POST', path: '/fm/request/new/' },
        { name: 'Shipment Tracking', method: 'GET', path: '/api/v1/packages/json/' },
        { name: 'Edit / Cancel Shipment', method: 'POST', path: '/api/p/edit' },
        { name: 'NDR Re-Attempt / Update', method: 'POST', path: '/api/p/update' },
        { name: 'Client Warehouse Sync', method: 'POST', path: '/api/backend/clientwarehouse/create/' },
      ],
    });
  });

  app.post('/api/v1/admin/shipping/delhivery/waybills', requireRole('shipping'), async (req, res) => {
    const count = Number(req.body?.count || 5);
    try {
      const result = await fetchDelhiveryWaybills(count);
      res.status(result.ok ? 200 : 400).json(result);
    } catch (err) {
      res.status(502).json({ ok: false, message: err instanceof Error ? err.message : 'Waybill fetch failed' });
    }
  });

  app.post('/api/v1/admin/shipping/delhivery/pickup', requireRole('shipping'), async (req, res) => {
    const staff = getStaffFromReq(req);
    const { pickupLocation, pickupDate, pickupTime, expectedPackageCount } = req.body as {
      pickupLocation?: string;
      pickupDate?: string;
      pickupTime?: string;
      expectedPackageCount?: number;
    };
    const safeDate = pickupDate || new Date().toISOString().slice(0, 10);
    const safeTime = pickupTime || '16:00:00';
    const safeCount = Math.max(1, Number(expectedPackageCount || 1));
    try {
      const result = await createDelhiveryPickupRequest({
        pickup_location: pickupLocation || getDelhiveryConfig().warehouseName,
        pickup_date: safeDate,
        pickup_time: safeTime,
        expected_package_count: safeCount,
      });
      writeAudit(staff, 'DELHIVERY_PICKUP_REQUEST', 'Pickup', `${safeDate} ${safeTime}`, '-', result.message, req);
      persistDb();
      res.status(result.ok ? 200 : 400).json(result);
    } catch (err) {
      res.status(502).json({ ok: false, message: err instanceof Error ? err.message : 'Pickup request failed' });
    }
  });

  app.post('/api/v1/admin/shipping/delhivery/warehouse', requireRole('shipping'), async (req, res) => {
    const staff = getStaffFromReq(req);
    const { mode = 'create', name, phone, email, address, city, pin } = req.body as {
      mode?: 'create' | 'edit';
      name?: string;
      phone?: string;
      email?: string;
      address?: string;
      city?: string;
      pin?: string;
    };
    const payload = buildDelhiveryWarehousePayload(db.settings, { name, phone, email, address, city, pin });
    try {
      const result = await registerOrUpdateDelhiveryWarehouse(payload, mode === 'edit' ? 'edit' : 'create');
      writeAudit(staff, 'DELHIVERY_WAREHOUSE_SYNC', 'Warehouse', payload.name, '-', result.message, req);
      persistDb();
      res.status(result.ok ? 200 : 400).json({ ...result, payload });
    } catch (err) {
      res.status(502).json({ ok: false, message: err instanceof Error ? err.message : 'Warehouse sync failed' });
    }
  });

  app.post('/api/v1/admin/shipping/delhivery/track', requireRole('shipping'), async (req, res) => {
    const waybills: string[] = Array.isArray(req.body?.waybills)
      ? req.body.waybills
      : req.body?.waybill
        ? [String(req.body.waybill)]
        : db.shipments.filter((s) => s.courierCode === 'delhivery' && s.status !== 'delivered').map((s) => s.awb);

    try {
      const tracked = await trackDelhiveryShipments(waybills);
      if (tracked.ok && tracked.results.length > 0) {
        const nowIso = new Date().toISOString();
        for (const tr of tracked.results) {
          const ship = db.shipments.find((s) => s.awb === tr.waybill);
          const order = db.orders.find((o) => o.awbNumber === tr.waybill || (ship && o.id === ship.orderId));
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
              message: `Delhivery Sync: ${tr.currentStatus}${tr.location ? ` (${tr.location})` : ''}`,
              actor: 'courier',
              actorName: 'Delhivery One API',
              createdAt: nowIso,
            });
          }
        }
        persistDb();
      }
      res.status(tracked.ok ? 200 : 400).json(tracked);
    } catch (err) {
      res.status(502).json({ ok: false, message: err instanceof Error ? err.message : 'Tracking fetch failed' });
    }
  });

  app.get('/api/v1/admin/shipping/delhivery/packing-slip/:awb', requireRole('shipping'), async (req, res) => {
    const awb = String(req.params.awb || '').trim();
    const format = String(req.query.format || 'html');
    const ship = db.shipments.find((s) => s.awb === awb);
    const order = db.orders.find((o) => o.awbNumber === awb || (ship && o.id === ship.orderId));

    if (getDelhiveryConfig().isConfigured && format === 'json') {
      try {
        const slip = await fetchDelhiveryPackingSlip({ waybill: awb, pdf: true, pdfSize: '4R' });
        res.json(slip);
        return;
      } catch (err) {
        res.status(502).json({ ok: false, message: err instanceof Error ? err.message : 'Packing slip fetch failed' });
        return;
      }
    }

    if (!order && !ship) {
      res.status(404).send('Shipment / AWB not found');
      return;
    }

    const html = `<!doctype html><html><head><meta charset="utf-8"/><title>Delhivery Shipping Label — ${awb}</title>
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
          <div><strong>DELHIVERY ONE B2C</strong><div style="font-size:11px">PREPAID · SURFACE</div></div>
          <div style="text-align:right"><strong>${db.settings.businessName}</strong><div style="font-size:11px">PIN ${DELHIVERY_ORIGIN.pincode}</div></div>
        </div>
        <div class="awb">AWB: ${awb}</div>
        <div class="sec">
          <div class="title">Ship To (Consignee)</div>
          <strong>${order?.address.name || ship?.customerName || ''}</strong><br/>
          ${order ? [order.address.line1, order.address.line2, order.address.landmark].filter(Boolean).join(', ') : ''}<br/>
          ${order ? `${order.address.city}, ${order.address.state} — <strong>${order.address.pincode}</strong>` : `PIN: ${ship?.pincode || ''}`}<br/>
          Phone: ${order?.customerPhone || ship?.customerPhone || ''}
        </div>
        <div class="sec">
          <div class="title">Order &amp; Parcel Details</div>
          Order: <strong>${order?.orderNumber || ship?.orderNumber || ''}</strong> · Invoice: ${order?.invoiceNumber || '-'}<br/>
          Weight: <strong>${ship?.weightGrams || 1060}g</strong> · Box: ${ship?.boxSize || '12x12x28 cm'} · GSTIN: ${db.settings.gstin}
        </div>
        ${
          order
            ? `<table><thead><tr><th>Item</th><th>HSN</th><th>Qty</th><th>Amount</th></tr></thead><tbody>${order.items
                .map(
                  (it) =>
                    `<tr><td>${it.nameEn} (${it.sizeLabel})</td><td>${it.hsnCode}</td><td>${it.qty}</td><td>${formatINR(it.unitPricePaise * it.qty)}</td></tr>`
                )
                .join('')}</tbody></table>`
            : ''
        }
        <div class="sec" style="margin-top:10px;border-top:1px solid #1d1b16;padding-top:8px;">
          <div class="title">Return / Pickup Warehouse</div>
          ${db.settings.businessName}, ${db.settings.address} · Tel: ${db.settings.supportPhone}
        </div>
      </div>
      <div class="no-print" style="text-align:center;margin-top:14px;">
        <button onclick="window.print()" style="padding:8px 16px;font-weight:700;cursor:pointer;">Print 4×6 Label</button>
      </div>
    </body></html>`;
    res.setHeader('Content-Type', 'text/html; charset=utf-8');
    res.send(html);
  });

  app.post('/api/v1/admin/shipping/delhivery/edit-cancel', requireRole('shipping'), async (req, res) => {
    const staff = getStaffFromReq(req);
    const { shipmentId, waybill, cancellation, name, phone, add, gm } = req.body as {
      shipmentId?: string;
      waybill?: string;
      cancellation?: boolean;
      name?: string;
      phone?: string;
      add?: string;
      gm?: number;
    };
    const ship = db.shipments.find((s) => (shipmentId && s.id === shipmentId) || (waybill && s.awb === waybill));
    const targetAwb = waybill || ship?.awb || '';
    if (!targetAwb) {
      res.status(400).json({ ok: false, message: 'Shipment ID or AWB is required.' });
      return;
    }

    try {
      const apiRes = await editOrCancelDelhiveryShipment({
        waybill: targetAwb,
        cancellation: Boolean(cancellation),
        name,
        phone,
        add,
        gm,
      });
      const order = db.orders.find((o) => o.awbNumber === targetAwb || (ship && o.id === ship.orderId));
      const nowIso = new Date().toISOString();

      if (cancellation) {
        if (ship) {
          ship.status = 'rto';
          ship.failureReason = 'Cancelled prior to pickup';
          ship.lastUpdateAt = nowIso;
        }
        if (order && order.status !== 'delivered') {
          order.status = 'cancelled';
          order.updatedAt = nowIso;
          order.events.push({
            id: `ev-${Date.now()}`,
            type: 'cancelled',
            message: `Delhivery shipment ${targetAwb} cancelled by ${staff.name}`,
            actor: 'staff',
            actorName: staff.name,
            createdAt: nowIso,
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
        cancellation ? 'DELHIVERY_CANCEL_SHIPMENT' : 'DELHIVERY_EDIT_SHIPMENT',
        'Shipment',
        targetAwb,
        '-',
        apiRes.message,
        req
      );
      persistDb();
      if (ship) emitRealtime('shipment.updated', 'admin', ship);
      if (order) emitRealtime('order.status_changed', `order:${order.orderNumber}`, order);
      res.json({ ok: true, apiRes, shipment: ship, order });
    } catch (err) {
      res.status(502).json({ ok: false, message: err instanceof Error ? err.message : 'Delhivery edit/cancel failed' });
    }
  });

  app.post('/api/v1/admin/shipping/delhivery/ndr', requireRole('shipping'), async (req, res) => {
    const staff = getStaffFromReq(req);
    const { shipmentId, waybill, act, deferredDate, name, phone, add } = req.body as {
      shipmentId?: string;
      waybill?: string;
      act: DelhiveryNdrAction;
      deferredDate?: string;
      name?: string;
      phone?: string;
      add?: string;
    };
    const ship = db.shipments.find((s) => (shipmentId && s.id === shipmentId) || (waybill && s.awb === waybill));
    const targetAwb = waybill || ship?.awb || '';
    if (!targetAwb || !act) {
      res.status(400).json({ ok: false, message: 'AWB and NDR action (RE-ATTEMPT | DEFER_DLV | EDIT_DETAILS) are required.' });
      return;
    }

    try {
      const ndrRes = await submitDelhiveryNdrAction({
        waybill: targetAwb,
        act,
        deferred_date: deferredDate,
        name,
        phone,
        add,
      });
      const order = db.orders.find((o) => o.awbNumber === targetAwb || (ship && o.id === ship.orderId));
      const nowIso = new Date().toISOString();
      if (ship) {
        if (act === 'RE-ATTEMPT') {
          ship.status = 'out_for_delivery';
          ship.attemptCount += 1;
        }
        ship.lastUpdateAt = nowIso;
      }
      if (order) {
        if (act === 'EDIT_DETAILS') {
          if (name) order.address.name = name;
          if (phone) order.address.phone = phone;
          if (add) order.address.line1 = add;
        }
        order.events.push({
          id: `ev-${Date.now()}`,
          type: 'ndr_update',
          message: `Delhivery NDR (${act}) submitted for AWB ${targetAwb}${deferredDate ? ` · Deferred to ${deferredDate}` : ''}`,
          actor: 'staff',
          actorName: staff.name,
          createdAt: nowIso,
        });
        order.updatedAt = nowIso;
      }
      writeAudit(staff, 'DELHIVERY_NDR_ACTION', 'Shipment', targetAwb, '-', `${act}: ${ndrRes.message}`, req);
      persistDb();
      if (ship) emitRealtime('shipment.updated', 'admin', ship);
      if (order) emitRealtime('order.status_changed', `order:${order.orderNumber}`, order);
      res.json({ ok: true, ndr: ndrRes, shipment: ship, order });
    } catch (err) {
      res.status(502).json({ ok: false, message: err instanceof Error ? err.message : 'Delhivery NDR submission failed' });
    }
  });

  // Admin: Claims & Support Tickets
  app.post('/api/v1/admin/claims/:id/resolve', requireRole('claims'), (req, res) => {
    const staff = getStaffFromReq(req);
    const claim = db.claims.find((c) => c.id === req.params.id);
    if (!claim) {
      res.status(404).json({ code: 'NOT_FOUND', message: 'Claim not found' });
      return;
    }
    claim.status = req.body.status;
    claim.resolutionNote = req.body.note || '';
    writeAudit(staff, 'RESOLVE_CLAIM', 'Claim', claim.id, 'open', claim.status, req);
    persistDb();
    res.json({ ok: true, claim });
  });

  app.post('/api/v1/admin/tickets/:id/reply', requireRole('claims'), (req, res) => {
    const staff = getStaffFromReq(req);
    const tkt = db.tickets.find((t) => t.id === req.params.id);
    if (!tkt) {
      res.status(404).json({ code: 'NOT_FOUND', message: 'Ticket not found' });
      return;
    }
    tkt.messages.push({
      id: `tm-${Date.now()}`,
      sender: 'staff',
      senderName: staff.name,
      text: req.body.text,
      createdAt: new Date().toISOString(),
    });
    if (req.body.status) tkt.status = req.body.status;
    persistDb();
    res.json({ ok: true, ticket: tkt });
  });

  // Admin: Products CRUD (auto-synchronizes FEFO batches so new/edited SKUs are immediately purchasable)
  app.put('/api/v1/admin/products/:id', requireRole('products'), (req, res) => {
    const staff = getStaffFromReq(req);
    const idx = db.products.findIndex((p) => p.id === req.params.id);
    if (idx < 0) {
      res.status(404).json({ code: 'NOT_FOUND', message: 'Product not found' });
      return;
    }
    const prev = db.products[idx];
    const updatedProduct: Product = {
      ...prev,
      ...req.body,
      id: prev.id,
      images: req.body.images?.length ? req.body.images : prev.images?.length ? prev.images : [IMAGES.groundnut],
    };
    db.products[idx] = updatedProduct;
    ensureProductVariantBatches(db, updatedProduct);
    for (const v of updatedProduct.variants || []) {
      syncVariantStockFromBatches(v.id);
    }
    writeAudit(staff, 'UPDATE_PRODUCT', 'Product', prev.id, prev.nameEn, db.products[idx].nameEn, req);
    persistDb();
    emitRealtime('price.changed', 'public', { productId: prev.id });
    res.json({ ok: true, product: db.products[idx] });
  });

  app.post('/api/v1/admin/products', requireRole('products'), (req, res) => {
    const staff = getStaffFromReq(req);
    const rawId = String(req.body.id || `prod-${Date.now()}`).replace(/[^a-zA-Z0-9_-]/g, '-');
    const prodId = db.products.some((existing) => existing.id === rawId) ? `${rawId}-${Date.now().toString().slice(-4)}` : rawId;
    const rawVariants = Array.isArray(req.body.variants) ? req.body.variants : [];

    const normalizedVariants = rawVariants.map((v: Product['variants'][number], i: number) => ({
      ...v,
      id: v.id || `${prodId}-v${i + 1}`,
      productId: prodId,
      onHand: Math.max(0, Number(v.onHand ?? 48)),
      reserved: Math.max(0, Number(v.reserved ?? 0)),
      minLevel: Math.max(1, Number(v.minLevel ?? 10)),
      isActive: v.isActive !== false,
    }));

    const p: Product = {
      ...req.body,
      id: prodId,
      images: req.body.images?.length ? req.body.images : [IMAGES.groundnut],
      variants: normalizedVariants,
      rating: Number(req.body.rating ?? 5.0),
      reviewCount: Number(req.body.reviewCount ?? 0),
      salesLast30Days: Number(req.body.salesLast30Days ?? 0),
    };
    db.products.unshift(p);
    ensureProductVariantBatches(db, p);
    for (const v of p.variants) {
      syncVariantStockFromBatches(v.id);
    }
    writeAudit(staff, 'CREATE_PRODUCT', 'Product', p.id, '-', p.nameEn, req);
    persistDb();
    emitRealtime('price.changed', 'public', { productId: p.id });
    res.json({ ok: true, product: p });
  });

  app.delete('/api/v1/admin/products/:id', requireRole('products'), (req, res) => {
    const staff = getStaffFromReq(req);
    const targetId = req.params.id;
    if (BROCHURE_PRODUCT_IDS.has(targetId)) {
      res.status(400).json({ code: 'CORE_PRODUCT', message: 'Core brochure products cannot be deleted (set status to hidden instead).' });
      return;
    }
    const idx = db.products.findIndex((p) => p.id === targetId);
    if (idx < 0) {
      res.status(404).json({ code: 'NOT_FOUND', message: 'Product not found' });
      return;
    }
    const [removed] = db.products.splice(idx, 1);
    db.batches = db.batches.filter((b) => b.productId !== targetId);
    writeAudit(staff, 'DELETE_PRODUCT', 'Product', removed.id, removed.nameEn, 'deleted', req);
    persistDb();
    emitRealtime('price.changed', 'public', { productId: removed.id });
    res.json({ ok: true, deletedId: removed.id });
  });

  // Admin: Stock & Batches
  app.post('/api/v1/admin/stock/adjust', requireRole('stock'), (req, res) => {
    const staff = getStaffFromReq(req);
    const { batchId, deltaQty, reason, type = 'adjust' } = req.body;
    if (!reason || !String(reason).trim()) {
      res.status(400).json({ code: 'REASON_REQUIRED', message: 'A reason is mandatory for stock adjustments.' });
      return;
    }
    const batch = db.batches.find((b) => b.id === batchId);
    if (!batch) {
      res.status(404).json({ code: 'NOT_FOUND', message: 'Batch not found' });
      return;
    }
    const prevQty = batch.qtyAvailable;
    const nextQty = Math.max(0, prevQty + Number(deltaQty));
    batch.qtyAvailable = nextQty;
    batch.status = nextQty === 0 ? 'exhausted' : 'active';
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
      createdAt: new Date().toISOString(),
    });
    writeAudit(staff, 'ADJUST_STOCK', 'Batch', batch.batchNumber, `${prevQty}`, `${nextQty} (${reason})`, req);
    persistDb();
    emitRealtime('stock.changed', 'public', { batchId: batch.id, variantId: batch.variantId });
    res.json({ ok: true, batch, products: db.products, stockMovements: db.stockMovements.slice(0, 60) });
  });

  app.post('/api/v1/admin/batches', requireRole('stock'), (req, res) => {
    const staff = getStaffFromReq(req);
    const { productId, variantId, batchNumber, pressedOn, bestBefore, seedSource, qtyMade } = req.body;
    const prod = db.products.find((p) => p.id === productId);
    const variant = prod?.variants.find((v) => v.id === variantId);
    if (!prod || !variant) {
      res.status(400).json({ code: 'INVALID_VARIANT', message: 'Select a valid product and size variant.' });
      return;
    }
    const batch: Batch = {
      id: `batch-${Date.now()}`,
      batchNumber: String(batchNumber).toUpperCase(),
      productId: prod.id,
      productNameEn: prod.nameEn,
      variantId: variant.id,
      sizeLabel: variant.sizeLabel,
      pressedOn,
      bestBefore,
      seedSource: seedSource || 'Pollachi Farms, TN',
      qtyMade: Number(qtyMade),
      qtyAvailable: Number(qtyMade),
      labReportUrl: `/api/v1/batches/${String(batchNumber).toUpperCase()}/report`,
      labSummary: {
        ffaPercent: '0.16%',
        peroxideValue: '0.9 meq/kg',
        moisturePercent: '0.03%',
        adulterationTest: 'Passed — 0% Mineral/Argemone Oil',
        testedLab: 'Coimbatore NABL Certified Food Lab',
      },
      status: 'active',
    };
    db.batches.unshift(batch);
    syncVariantStockFromBatches(variant.id);
    db.stockMovements.unshift({
      id: `sm-${Date.now()}`,
      variantId: variant.id,
      sku: variant.sku,
      productName: `${prod.nameEn} (${variant.sizeLabel})`,
      batchNumber: batch.batchNumber,
      type: 'in',
      qty: batch.qtyMade,
      reason: 'New mill batch logged',
      staffName: staff.name,
      createdAt: new Date().toISOString(),
    });
    writeAudit(staff, 'CREATE_BATCH', 'Batch', batch.batchNumber, '-', `${batch.qtyMade} units`, req);
    persistDb();
    emitRealtime('stock.changed', 'public', { batchId: batch.id });
    res.json({ ok: true, batch, batches: db.batches, products: db.products });
  });

  // Admin: Ads & Promotions Studio — publishes straight to live SiteConfig & broadcasts immediately!
  app.put('/api/v1/admin/promotions/config', requireRole('promotions'), (req, res) => {
    const staff = getStaffFromReq(req);
    const { nextConfig, summary = 'Updated promotions config', tool = 'Ads Studio', checkDiscountPercent } = req.body;

    // Profit-margin safety check (Section 14.13)
    if (typeof checkDiscountPercent === 'number' && checkDiscountPercent > 0) {
      const refVariant = db.products[0]?.variants[0]; // baseline brochure SKU
      if (refVariant) {
        const check = validatePromotionMargin({
          costPaise: refVariant.costPaise,
          sellPaise: refVariant.pricePaise,
          discountPercent: checkDiscountPercent,
          minMarginPercent: db.settings.minProfitMarginPercent,
          approvalLimitPercent: db.settings.discountApprovalLimitPercent,
        });
        if (!check.allowed) {
          res.status(400).json({ code: 'MARGIN_BLOCKED', message: check.message });
          return;
        }
        if (check.needsOwnerApproval && staff.role !== 'Owner' && staff.role !== 'Manager') {
          res.status(403).json({ code: 'APPROVAL_REQUIRED', message: check.message });
          return;
        }
      }
    }

    // Save version history snapshot
    db.promotionVersions.unshift({
      id: `pv-${Date.now()}`,
      tool,
      summary,
      changedBy: `${staff.name} (${staff.role})`,
      createdAt: new Date().toISOString(),
      snapshot: JSON.parse(JSON.stringify(db.siteConfig)),
    });
    if (db.promotionVersions.length > 30) db.promotionVersions.length = 30;

    db.siteConfig = { ...db.siteConfig, ...nextConfig, version: db.siteConfig.version + 1 };
    writeAudit(staff, 'UPDATE_PROMOTIONS', tool, `v${db.siteConfig.version}`, '-', summary, req);
    persistDb();
    emitRealtime('promotion.changed', 'public', db.siteConfig);
    res.json({ ok: true, siteConfig: db.siteConfig, promotionVersions: db.promotionVersions });
  });

  app.post('/api/v1/admin/promotions/restore/:versionId', requireRole('promotions'), (req, res) => {
    const staff = getStaffFromReq(req);
    const ver = db.promotionVersions.find((v) => v.id === req.params.versionId);
    if (!ver) {
      res.status(404).json({ code: 'NOT_FOUND', message: 'Version not found' });
      return;
    }
    db.siteConfig = { ...db.siteConfig, ...ver.snapshot, version: db.siteConfig.version + 1 };
    writeAudit(staff, 'RESTORE_PROMOTION_VERSION', 'SiteConfig', ver.id, '-', ver.summary, req);
    persistDb();
    emitRealtime('promotion.changed', 'public', db.siteConfig);
    res.json({ ok: true, siteConfig: db.siteConfig });
  });

  // Admin: Settings & Backup/Restore
  app.put('/api/v1/admin/settings', requireRole('settings'), (req, res) => {
    const staff = getStaffFromReq(req);
    db.settings = { ...db.settings, ...req.body };
    writeAudit(staff, 'UPDATE_SETTINGS', 'Settings', 'store', '-', 'Settings updated', req);
    persistDb();
    res.json({ ok: true, settings: db.settings });
  });

  app.post('/api/v1/admin/backups/create', requireRole('settings'), (req, res) => {
    const staff = getStaffFromReq(req);
    const fname = `backup-${Date.now()}.db`;
    backupSqlDatabase(sqlDb, path.join(BACKUP_DIR, fname));
    writeAudit(staff, 'CREATE_BACKUP', 'Backup', fname, '-', 'SQL snapshot saved', req);
    persistDb();
    res.json({ ok: true, filename: fname });
  });

  app.post('/api/v1/admin/database/sync-supabase', requireRole('settings'), async (req, res) => {
    const staff = getStaffFromReq(req);
    await ensureSupabaseHydrated();
    const preStatus = supabaseStorage.getStatus();
    writeAudit(staff, 'SYNC_SUPABASE', 'Database', preStatus.projectRef, '-', `Synced all 22 tables via ${preStatus.mode}`, req);
    const result = await supabaseStorage.saveNow(db as PersistedAuraDatabase);
    const status = supabaseStorage.getStatus();
    if (!result.ok) {
      db.auditLogs.shift();
      res.status(400).json({
        ok: false,
        code: 'SUPABASE_SYNC_UNAVAILABLE',
        message: result.error || 'Supabase sync failed',
        supabase: status,
      });
      return;
    }
    try {
      saveAuraDatabaseToSql(sqlDb, db as PersistedAuraDatabase);
    } catch (e) {
      console.error('SQL mirror persist error:', e);
    }
    res.json({
      ok: true,
      supabase: status,
      sqlTables: (await supabaseStorage.getTableStats()) || getSqlTableStats(sqlDb),
    });
  });

  // Admin: Staff Team Role / Active / 2FA Toggle (Owner only)
  app.patch('/api/v1/admin/staff/:id', requireRole('staff'), (req, res) => {
    const staff = getStaffFromReq(req);
    if (staff.role !== 'Owner') {
      res.status(403).json({ code: 'OWNER_ONLY', message: 'Only Owner can modify staff roles or access.' });
      return;
    }
    const member = db.staff.find((s) => s.id === req.params.id);
    if (!member) {
      res.status(404).json({ code: 'NOT_FOUND', message: 'Staff member not found' });
      return;
    }
    const { role: nextRole, isActive, twoFactorEnabled } = req.body as {
      role?: StaffRole;
      isActive?: boolean;
      twoFactorEnabled?: boolean;
    };
    const activeOwners = db.staff.filter((s) => s.role === 'Owner' && s.isActive);
    if (member.role === 'Owner' && ((nextRole && nextRole !== 'Owner') || isActive === false) && activeOwners.length <= 1) {
      res.status(400).json({ code: 'LAST_OWNER', message: 'Cannot disable or demote the last active Owner.' });
      return;
    }
    const prev = `${member.role}|active:${member.isActive}|2fa:${member.twoFactorEnabled}`;
    if (nextRole) member.role = nextRole;
    if (typeof isActive === 'boolean') member.isActive = isActive;
    if (typeof twoFactorEnabled === 'boolean') member.twoFactorEnabled = twoFactorEnabled;
    const next = `${member.role}|active:${member.isActive}|2fa:${member.twoFactorEnabled}`;
    writeAudit(staff, 'UPDATE_STAFF', 'StaffUser', member.name, prev, next, req);
    persistDb();
    res.json({ ok: true, member, staff: db.staff });
  });

  // Reports CSV / Tally XML export
  app.get('/api/v1/admin/reports/export', requireRole('reports'), (req, res) => {
    const format = String(req.query.format || 'csv');
    if (format === 'tally') {
      res.setHeader('Content-Type', 'application/xml');
      res.setHeader('Content-Disposition', 'attachment; filename="aura-tally-vouchers.xml"');
      const vouchers = db.orders
        .map(
          (o) =>
            `<VOUCHER VCHTYPE="Sales" ACTION="Create"><DATE>${o.placedAt.slice(0, 10).replace(/-/g, '')}</DATE><VOUCHERNUMBER>${o.invoiceNumber}</VOUCHERNUMBER><PARTYLEDGERNAME>${o.customerName}</PARTYLEDGERNAME><AMOUNT>${(o.totalPaise / 100).toFixed(2)}</AMOUNT></VOUCHER>`
        )
        .join('\n');
      res.send(`<?xml version="1.0"?><ENVELOPE><BODY><IMPORTDATA><REQUESTDATA>${vouchers}</REQUESTDATA></IMPORTDATA></BODY></ENVELOPE>`);
      return;
    }
    res.setHeader('Content-Type', 'text/csv');
    res.setHeader('Content-Disposition', 'attachment; filename="aura-sales-gst-report.csv"');
    const lines = [
      'OrderNumber,InvoiceNumber,Date,Customer,Phone,Status,Source,TaxableINR,GST_INR,ShippingINR,TotalINR',
      ...db.orders.map(
        (o) =>
          `${o.orderNumber},${o.invoiceNumber},${o.placedAt.slice(0, 10)},"${o.customerName}",${o.customerPhone},${o.status},${o.source},${(o.taxableValuePaise / 100).toFixed(2)},${(o.taxPaise / 100).toFixed(2)},${(o.shippingPaise / 100).toFixed(2)},${(o.totalPaise / 100).toFixed(2)}`
      ),
    ];
    res.send(lines.join('\n'));
  });

  return app;
}

export async function startServer() {
  interface ClientMeta {
    ws: WebSocket;
    rooms: Set<string>;
  }
  const clients = new Set<ClientMeta>();

  const broadcastRealtime = (evt: RealtimeEvent) => {
    const raw = JSON.stringify(evt);
    for (const c of clients) {
      if (c.ws.readyState === WebSocket.OPEN && (c.rooms.has(evt.room) || c.rooms.has('all') || evt.room === 'public')) {
        c.ws.send(raw);
      }
    }
  };

  const app = createApiApp(broadcastRealtime);
  void ensureSupabaseHydrated();
  const server = http.createServer(app);
  const wss = new WebSocketServer({ noServer: true });

  server.on('upgrade', (req, socket, head) => {
    try {
      const url = new URL(req.url || '/', `http://localhost:${PORT}`);
      if (url.pathname === '/ws') {
        wss.handleUpgrade(req, socket, head, (ws) => {
          wss.emit('connection', ws, req);
        });
      }
    } catch {
      socket.destroy();
    }
  });

  wss.on('connection', (ws, req) => {
    const url = new URL(req.url || '/', `http://localhost:${PORT}`);
    const lastEventId = Number(url.searchParams.get('lastEventId') || 0);
    const roomParam = url.searchParams.get('rooms') || 'public';
    const meta: ClientMeta = {
      ws,
      rooms: new Set(roomParam.split(',').map((r) => r.trim()).filter(Boolean)),
    };
    clients.add(meta);

    if (lastEventId > 0) {
      for (const evt of eventBuffer) {
        if (evt.eventId > lastEventId && (meta.rooms.has(evt.room) || evt.room === 'public')) {
          ws.send(JSON.stringify(evt));
        }
      }
    }

    ws.on('message', (msg) => {
      try {
        const parsed = JSON.parse(msg.toString());
        if (parsed.type === 'subscribe' && Array.isArray(parsed.rooms)) {
          parsed.rooms.forEach((r: string) => meta.rooms.add(r));
        }
      } catch {
        // ignore invalid frames
      }
    });

    ws.on('close', () => clients.delete(meta));
  });

  // Periodically release expired stock reservations (every 30s)
  setInterval(() => {
    const now = Date.now();
    let changed = false;
    for (const resv of db.stockReservations) {
      if (resv.status === 'active' && new Date(resv.expiresAt).getTime() <= now) {
        resv.status = 'released';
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
      const evt: RealtimeEvent = {
        eventId: db.eventSeq,
        type: 'stock.changed',
        room: 'public',
        payload: { reason: 'reservation_expired' },
        createdAt: new Date().toISOString(),
      };
      eventBuffer.push(evt);
      if (eventBuffer.length > 200) eventBuffer.shift();
      broadcastRealtime(evt);
    }
  }, 30000);

  // Vite middleware in development, static dist in production
  if (process.env.NODE_ENV === 'production') {
    const distDir = path.resolve(process.cwd(), 'dist');
    app.use(express.static(distDir));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distDir, 'index.html'));
    });
    server.listen(PORT, '0.0.0.0', () => {
      console.log(`Aura Chekku Oil Mill server running at http://localhost:${PORT}`);
    });
  } else {
    // Bind port 3000 immediately so container startup probes never time out while Vite initializes
    server.listen(PORT, '0.0.0.0', () => {
      console.log(`Aura Chekku Oil Mill server running at http://localhost:${PORT}`);
    });

    const vitePromise = import('vite').then(({ createServer: createViteServer }) =>
      createViteServer({
        server: { middlewareMode: true, hmr: false },
        appType: 'spa',
      })
    );

    app.use(async (req, res, next) => {
      try {
        const vite = await vitePromise;
        vite.middlewares(req, res, next);
      } catch (err) {
        next(err);
      }
    });
  }
}

if (!IS_VERCEL && process.env.DISABLE_SERVER_AUTOSTART !== 'true') {
  startServer();
}
