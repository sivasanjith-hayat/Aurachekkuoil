import 'dotenv/config';
import crypto from 'crypto';
import express, { type Request, type Response, type NextFunction } from 'express';
import http from 'http';
import fs from 'fs';
import path from 'path';
import { WebSocketServer, WebSocket } from 'ws';
import {
  allocateBatchesFEFO,
  calculatePriceAndDiscounts,
  canTransitionOrderStatus,
  computeProduct30dSalesMap,
  formatINR,
  fuzzyMatchProducts,
  getVariantImage,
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
import { CHAT_ROLES, resolveChatRole, toProxySafeErrorStatus } from './src/shared/chatRoles.ts';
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
import {
  verifySupabaseConnectivityAndOrdersWrite,
  type AuthenticatedCartSessionCheckResult,
  type OrdersWriteSanityCheckResult,
} from './src/server/supabaseDiagnostics.ts';
import { runAdminOrdersDiagnostic } from './src/shared/ordersDiagnostics.ts';
import { matchesOrderStatusFilter } from './src/shared/orderStatusBadge.ts';
import { verifyCheckoutInventoryAndPricing } from './src/shared/checkoutVerification.ts';
import {
  buildWhatsappOrderTemplateFromOrder,
  type DeliverySlotId,
  type PackagingStyleId,
  type WhatsappMessageStyle,
} from './src/shared/whatsappOrder.ts';
import { generateWhatsappTemplateFromSupabaseOrder } from './src/server/supabaseWhatsappTemplate.ts';
import { generateLuxuryTextInvoice } from './src/services/whatsappInvoiceService.ts';
import {
  buildRobotsTxt,
  buildSitemapXml,
  normalizeOrigin,
  resolveCanonicalUrl,
} from './src/shared/seoStructuredData.ts';
import { buildLlmsTxt } from './src/shared/seoSuite.ts';
import { verifyFirebaseIdToken } from './src/server/firebaseTokenVerify.ts';
import { renderMaduraiHeritageInvoiceHtml } from './src/shared/maduraiInvoice.ts';
import {
  filterOrdersForCustomer,
  matchCustomerAccount,
  mergeCartLines,
  sanitizeCartLines,
  upsertCustomerAddress,
  type CustomerCartRecord,
} from './src/shared/accountPersistence.ts';
import {
  buildCookieHeaderValue,
  buildGuestCartCustomerId,
  extractBearerToken,
  GUEST_COOKIE_NAME,
  normalizeEmail,
  parseCookieHeader,
  sanitizeCustomerForClient,
  SESSION_COOKIE_NAME,
  validateSignupInput,
} from './src/shared/supabaseAuth.ts';
import {
  generateOpaqueToken,
  hashPassword,
  hashSessionToken,
  verifyPassword,
} from './src/server/authCrypto.ts';
import {
  ADMIN_SESSION_COOKIE_NAME,
  ADMIN_SESSION_TTL_MS,
  buildActiveInstanceInfo,
  describeUserAgent,
  evaluateSingleInstanceLock,
  isAdminSessionExpired,
  isCsrfSafeAdminMutation,
  usernamesMatch,
  validateAdminCredentialsInput,
  type AdminAuthRecord,
} from './src/shared/adminAuth.ts';

function resolveServerPort(): number {
  const args = process.argv.slice(2);
  for (let i = 0; i < args.length; i += 1) {
    const arg = args[i];
    if (arg === '--port' && args[i + 1]) {
      const parsed = Number(args[i + 1]);
      if (Number.isInteger(parsed) && parsed > 0) return parsed;
    } else if (arg.startsWith('--port=')) {
      const parsed = Number(arg.slice('--port='.length));
      if (Number.isInteger(parsed) && parsed > 0) return parsed;
    }
  }
  // In development containers, platform proxies often occupy PORT=8080; always bind dev server to port 3000 unless explicitly passed --port
  if (process.env.NODE_ENV !== 'production') {
    return 3000;
  }
  const envPort = Number(process.env.PORT);
  return Number.isInteger(envPort) && envPort > 0 ? envPort : 3000;
}

const PORT = resolveServerPort();
const IS_VERCEL = Boolean(process.env.VERCEL);
const DB_DIR = IS_VERCEL ? '/tmp/aura-chekku-data' : path.resolve(process.cwd(), 'data');
const LEGACY_JSON_DB_FILE = path.join(DB_DIR, 'aura-db.json');
const SQL_DB_FILE = process.env.SQL_DB_PATH
  ? path.resolve(process.env.SQL_DB_PATH)
  : path.join(DB_DIR, 'aura-chekku.db');
const BACKUP_DIR = path.join(DB_DIR, 'backups');

let sqlDb: ReturnType<typeof openSqlDatabase> | null = null;
if (!IS_VERCEL) {
  try {
    fs.mkdirSync(DB_DIR, { recursive: true });
    fs.mkdirSync(BACKUP_DIR, { recursive: true });
    sqlDb = openSqlDatabase(SQL_DB_FILE);
    initSqlSchema(sqlDb);
  } catch (err) {
    console.warn('[SQLite] Local mirror unavailable, running in Supabase-only mode:', err instanceof Error ? err.message : err);
    sqlDb = null;
  }
}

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
    let parsed: PersistedAuraDatabase | null = sqlDb ? loadAuraDatabaseFromSql(sqlDb) : null;
    let migratedFromLegacyJson = false;
    if (!parsed && !IS_VERCEL && fs.existsSync(LEGACY_JSON_DB_FILE)) {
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

        // Replace any legacy Delhivery/courier announcement text with Direct Mill WhatsApp copy
        if (parsed.siteConfig?.announcements) {
          for (const ann of parsed.siteConfig.announcements) {
            if (/delhivery|shiprocket|courier/i.test(ann.textEn || '')) {
              ann.textEn = 'Fresh Wood-Pressed Chekku Oils from Madurai · Order Direct from Cart via WhatsApp!';
              ann.textTa = 'மதுரை சுத்தமான மரச்செக்கு எண்ணெய்கள் · கூடையிலிருந்து நேரடியாக வாட்ஸ்அப் ஆர்டர்!';
              dirty = true;
            }
          }
        }

        if (dirty && sqlDb) {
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
  if (sqlDb) {
    try {
      saveAuraDatabaseToSql(sqlDb, seeded);
    } catch (saveErr) {
      console.warn('[SQLite] Corrupted local mirror detected, recreating clean mirror:', saveErr instanceof Error ? saveErr.message : saveErr);
      try {
        sqlDb.close();
      } catch {
        // ignore close error
      }
      try {
        for (const suffix of ['', '-wal', '-shm']) {
          const p = `${SQL_DB_FILE}${suffix}`;
          if (fs.existsSync(p)) fs.unlinkSync(p);
        }
        sqlDb = openSqlDatabase(SQL_DB_FILE);
        initSqlSchema(sqlDb);
        saveAuraDatabaseToSql(sqlDb, seeded);
      } catch (recreateErr) {
        console.warn('[SQLite] Disabling local mirror, continuing in Supabase-only mode:', recreateErr instanceof Error ? recreateErr.message : recreateErr);
        sqlDb = null;
      }
    }
  }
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
        if (sqlDb) {
          try {
            saveAuraDatabaseToSql(sqlDb, hydrated);
          } catch (mirrorErr) {
            console.warn('[SQLite] Skipping mirror write after Supabase hydration:', mirrorErr instanceof Error ? mirrorErr.message : mirrorErr);
          }
        }
      }
      if (supabaseStorage.config.mode !== 'sqlite_fallback' && !supabaseStorage.getStatus().connected) {
        // Allow retry on the next incoming request if cold-start hydration failed transiently
        supabaseHydratePromise = null;
        return;
      }
      lastSupabaseReloadMs = Date.now();
    } catch (err) {
      console.error('[Supabase] Hydration error, will retry on next request:', err);
      supabaseHydratePromise = null;
    }
  })();
  return supabaseHydratePromise;
}

async function refreshFromSupabaseIfNeeded(force = false): Promise<void> {
  await ensureSupabaseHydrated();
  // On Vercel serverless, always read fresh from Supabase so concurrent Lambda instances never serve stale state
  const shouldForce = force || IS_VERCEL;
  if (!shouldForce && Date.now() - lastSupabaseReloadMs < 5000) return;
  if (supabaseStorage.hasPendingWrites()) return;
  const fresh = await supabaseStorage.reloadFromSupabase();
  if (fresh) {
    db = fresh;
    if (sqlDb) {
      try {
        saveAuraDatabaseToSql(sqlDb, fresh);
      } catch (e) {
        console.error('SQL mirror refresh error:', e);
      }
    }
    lastSupabaseReloadMs = Date.now();
  }
}

async function persistDbNow(): Promise<void> {
  if (sqlDb) {
    try {
      saveAuraDatabaseToSql(sqlDb, db as PersistedAuraDatabase);
    } catch (e) {
      console.error('SQL persist error:', e);
    }
  }
  const res = await supabaseStorage.saveNow(db as PersistedAuraDatabase);
  if (!res.ok && supabaseStorage.config.mode !== 'sqlite_fallback') {
    throw new Error(res.error || 'Failed to persist changes to Supabase');
  }
  if (res.ok) {
    lastSupabaseReloadMs = Date.now();
  }
}

function persistDb() {
  if (sqlDb) {
    try {
      saveAuraDatabaseToSql(sqlDb, db as PersistedAuraDatabase);
    } catch (e) {
      console.error('SQL persist error:', e);
    }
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

interface AuthenticatedAdminContext {
  username: string;
  sessionId: string;
  tokenHash: string;
}

type AdminAuthedRequest = Request & { adminAuth?: AuthenticatedAdminContext };

function getStaffFromReq(req: Request): { name: string; role: StaffRole } {
  const authed = (req as AdminAuthedRequest).adminAuth;
  return { name: authed?.username || 'Aurasanjith', role: 'Owner' };
}

function requireRole(module: string) {
  return (req: Request, res: Response, next: NextFunction) => {
    const authed = (req as AdminAuthedRequest).adminAuth;
    if (!authed) {
      res.status(401).json({
        code: 'ADMIN_AUTH_REQUIRED',
        message: 'Single-admin sign-in is required.',
        request_id: `req_${Date.now()}`,
      });
      return;
    }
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
  app.use('/api', async (_req, res, next) => {
    res.setHeader('Cache-Control', 'no-store, no-cache, must-revalidate');
    if (IS_VERCEL) {
      // Ensure queued persistDb() writes finish committing to Supabase before Vercel freezes the Lambda
      const origJson = res.json.bind(res);
      res.json = ((body: unknown) => {
        if (supabaseStorage.hasPendingWrites()) {
          void supabaseStorage
            .flushPendingWrites()
            .catch((err) => console.error('[Vercel] Pending Supabase write flush error:', err))
            .finally(() => {
              origJson(body);
            });
          return res;
        }
        return origJson(body);
      }) as Response['json'];
    }
    res.setHeader('X-Robots-Tag', 'noindex, nofollow');
    if (_req.path === '/v1/health') {
      await Promise.race([
        ensureSupabaseHydrated(),
        new Promise<void>((resolve) => setTimeout(resolve, 1500)),
      ]);
      next();
      return;
    }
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

  function getCustomerCartRecord(customerId: string, uid?: string): CustomerCartRecord | null {
    const list = db.customerCarts || (db.customerCarts = []);
    return (
      list.find((c) => c.customerId === customerId) ||
      (uid ? list.find((c) => Boolean(c.uid) && c.uid === uid) : undefined) ||
      null
    );
  }

  function saveCustomerCartRecord(
    customerId: string,
    uid: string | undefined,
    rawLines: unknown,
    appliedCoupon?: string
  ): CustomerCartRecord {
    const list = db.customerCarts || (db.customerCarts = []);
    const cleanLines = sanitizeCartLines(rawLines);
    const cleanCoupon = String(appliedCoupon || '').trim().toUpperCase() || undefined;
    const record: CustomerCartRecord = {
      customerId,
      ...(uid ? { uid } : {}),
      lines: cleanLines,
      ...(cleanCoupon ? { appliedCoupon: cleanCoupon } : {}),
      updatedAt: new Date().toISOString(),
    };
    const existingIdx = list.findIndex(
      (c) => c.customerId === customerId || (Boolean(uid) && c.uid === uid)
    );
    if (existingIdx >= 0) {
      list[existingIdx] = record;
    } else {
      list.unshift(record);
    }
    return record;
  }

  function clearCustomerCartRecord(customerId: string, uid?: string): void {
    saveCustomerCartRecord(customerId, uid, [], '');
  }

  function removeCustomerCartRecord(customerId: string): void {
    if (!customerId || !Array.isArray(db.customerCarts)) return;
    db.customerCarts = db.customerCarts.filter((c) => c.customerId !== customerId);
  }

  function isSecureReq(req: Request): boolean {
    const xfProto = String(req.headers['x-forwarded-proto'] || '').split(',')[0].trim().toLowerCase();
    return Boolean(req.secure || xfProto === 'https');
  }

  function appendSetCookie(res: Response, cookieHeader: string): void {
    const existing = res.getHeader('Set-Cookie');
    if (!existing) {
      res.setHeader('Set-Cookie', [cookieHeader]);
    } else if (Array.isArray(existing)) {
      res.setHeader('Set-Cookie', [...existing, cookieHeader]);
    } else {
      res.setHeader('Set-Cookie', [String(existing), cookieHeader]);
    }
  }

  function getOrCreateGuestId(req: Request, res: Response): string {
    const cookies = parseCookieHeader(req.header('cookie'));
    const rawHeaderGuest = String(req.header('x-guest-id') || '').trim();
    const rawCookieGuest = String(cookies[GUEST_COOKIE_NAME] || '').trim();
    const candidate = (rawCookieGuest || rawHeaderGuest).replace(/[^a-zA-Z0-9_-]/g, '').slice(0, 64);
    if (candidate && candidate.length >= 8) {
      if (!rawCookieGuest) {
        appendSetCookie(
          res,
          buildCookieHeaderValue(GUEST_COOKIE_NAME, candidate, {
            maxAgeSeconds: 90 * 86400,
            secure: isSecureReq(req),
            httpOnly: true,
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
        httpOnly: true,
      })
    );
    return generated;
  }

  async function issueCustomerSession(
    req: Request,
    res: Response,
    customer: Customer,
    guestId?: string
  ): Promise<string> {
    const token = generateOpaqueToken(32);
    const tokenHash = hashSessionToken(token);
    const nowIso = new Date().toISOString();
    const expiresAt = new Date(Date.now() + 30 * 86400 * 1000).toISOString();
    await supabaseStorage.createCustomerSession({
      tokenHash,
      customerId: customer.id,
      guestId: guestId || null,
      expiresAt,
      createdAt: nowIso,
      lastSeenAt: nowIso,
    });
    appendSetCookie(
      res,
      buildCookieHeaderValue(SESSION_COOKIE_NAME, token, {
        maxAgeSeconds: 30 * 86400,
        secure: isSecureReq(req),
        httpOnly: true,
      })
    );
    return token;
  }

  async function resolveSession(req: Request): Promise<{ customer: Customer; tokenHash: string; guestId?: string | null } | null> {
    const bearer = extractBearerToken(req.header('authorization'));
    const cookies = parseCookieHeader(req.header('cookie'));
    const token = bearer || cookies[SESSION_COOKIE_NAME] || '';
    if (!token || token.length < 16) return null;
    const tokenHash = hashSessionToken(token);
    const session = await supabaseStorage.getCustomerSessionByTokenHash(tokenHash);
    if (!session) return null;
    let customer = db.customers.find((c) => c.id === session.customerId);
    if (!customer) {
      // Multi-instance / cold-start resilience: reload fresh customers from Supabase before rejecting a valid session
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

  async function mergeGuestAndLocalCartIntoCustomer(
    customer: Customer,
    guestId: string,
    localCart: CartLineInput[],
    appliedCoupon?: string
  ): Promise<{ cartRecord: CustomerCartRecord; mutated: boolean }> {
    const guestCartKey = buildGuestCartCustomerId(guestId);
    const guestCart =
      (guestCartKey ? await supabaseStorage.getCustomerCartDirect(guestCartKey) : null) ||
      (guestCartKey ? getCustomerCartRecord(guestCartKey) : null);
    const existingCart =
      (await supabaseStorage.getCustomerCartDirect(customer.id)) ||
      getCustomerCartRecord(customer.id, customer.uid);

    // localCart is the browser's live copy of the guest cart; deduplicate by taking
    // the latest/highest qty per SKU instead of summing guestCart + localCart twice.
    const preLoginMap = new Map<string, CartLineInput>();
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
        qty: prev ? Math.max(prev.qty, line.qty) : line.qty,
      });
    }
    const preLoginCart = Array.from(preLoginMap.values());
    const mergedLines = mergeCartLines(existingCart?.lines || [], preLoginCart);
    const effectiveCoupon = String(appliedCoupon || existingCart?.appliedCoupon || guestCart?.appliedCoupon || '')
      .trim()
      .toUpperCase();

    const mutated =
      preLoginCart.length > 0 ||
      !existingCart ||
      Boolean(guestCart && guestCart.lines.length > 0);

    const cartRecord = saveCustomerCartRecord(customer.id, customer.uid, mergedLines, effectiveCoupon);
    await supabaseStorage.upsertCustomerCartDirect(cartRecord);
    if (guestCartKey) {
      removeCustomerCartRecord(guestCartKey);
      await supabaseStorage.deleteCustomerCartDirect(guestCartKey);
    }
    return { cartRecord, mutated };
  }

  // ==================== PUBLIC & CUSTOMER API ====================

  let lastOrdersWriteSanityCheck: OrdersWriteSanityCheckResult | null = null;
  let lastCartSessionCheck: AuthenticatedCartSessionCheckResult | null = null;
  let supabaseHeartbeatSeq = 0;

  app.get('/api/v1/health', async (_req, res) => {
    const supabaseStatus = supabaseStorage.getStatus();
    const remoteTables = supabaseStatus.connected ? await supabaseStorage.getTableStats() : null;
    res.json({
      ok: true,
      database: supabaseStatus.connected ? supabaseStatus.mode : sqlDb ? 'sqlite' : 'unconfigured',
      runtime: IS_VERCEL ? 'vercel_serverless' : 'node_server',
      supabase: supabaseStatus,
      sqlTables: remoteTables || (sqlDb ? getSqlTableStats(sqlDb) : {}),
      eventSeq: db.eventSeq,
      productsCount: db.products.length,
      customersCount: db.customers.length,
    });
  });

  // ==================== SINGLE-ADMIN AUTH & SINGLE-INSTANCE LOCK ====================

  const adminLoginAttempts = new Map<string, { count: number; resetAt: number }>();
  let lastAdminTouchMs = 0;

  function isPlaceholderEnvValue(val: string | undefined): boolean {
    const clean = String(val || '').trim();
    return !clean || /^(MY_|YOUR_|REPLACE_|<)/i.test(clean);
  }

  function getEnvAdminCredentials(): { username: string; password: string } | null {
    const rawPass = process.env.ADMIN_PASSWORD;
    if (isPlaceholderEnvValue(rawPass)) return null;
    const rawUser = isPlaceholderEnvValue(process.env.ADMIN_USERNAME)
      ? 'Aurasanjith'
      : String(process.env.ADMIN_USERNAME).trim();
    return { username: rawUser, password: String(rawPass) };
  }

  function timingSafeStringEqual(a: string, b: string): boolean {
    const hashA = crypto.createHash('sha256').update(String(a)).digest();
    const hashB = crypto.createHash('sha256').update(String(b)).digest();
    return crypto.timingSafeEqual(hashA, hashB);
  }

  function extractAdminToken(req: Request): { token: string; viaBearer: boolean } {
    const bearer = extractBearerToken(req.header('authorization'));
    if (bearer) return { token: bearer, viaBearer: true };
    const cookies = parseCookieHeader(req.header('cookie'));
    const cookieToken = String(cookies[ADMIN_SESSION_COOKIE_NAME] || '').trim();
    if (cookieToken.length >= 16) return { token: cookieToken, viaBearer: false };
    return { token: '', viaBearer: false };
  }

  function setAdminSessionCookie(req: Request, res: Response, token: string): void {
    appendSetCookie(
      res,
      buildCookieHeaderValue(ADMIN_SESSION_COOKIE_NAME, token, {
        maxAgeSeconds: Math.floor(ADMIN_SESSION_TTL_MS / 1000),
        secure: isSecureReq(req),
        httpOnly: true,
      })
    );
  }

  function clearAdminSessionCookie(req: Request, res: Response): void {
    appendSetCookie(
      res,
      buildCookieHeaderValue(ADMIN_SESSION_COOKIE_NAME, '', {
        maxAgeSeconds: 0,
        secure: isSecureReq(req),
        httpOnly: true,
      })
    );
  }

  async function verifyAdminCredentials(
    usernameInput: string,
    passwordInput: string
  ): Promise<{ ok: boolean; canonicalUsername: string; dbRecord: AdminAuthRecord | null; source: 'env' | 'db' | 'none' }> {
    const envCreds = getEnvAdminCredentials();
    const dbRecord = await supabaseStorage.getAdminAuthRecord();
    if (envCreds) {
      const ok =
        usernamesMatch(usernameInput, envCreds.username) &&
        timingSafeStringEqual(passwordInput, envCreds.password);
      return { ok, canonicalUsername: envCreds.username, dbRecord, source: 'env' };
    }
    if (dbRecord && dbRecord.passwordHash) {
      const userOk = usernamesMatch(usernameInput, dbRecord.username);
      const passOk = userOk ? await verifyPassword(passwordInput, dbRecord.passwordHash) : false;
      return { ok: userOk && passOk, canonicalUsername: dbRecord.username, dbRecord, source: 'db' };
    }
    return { ok: false, canonicalUsername: '', dbRecord: null, source: 'none' };
  }

  async function resolveActiveAdminSession(
    req: Request
  ): Promise<
    | { ok: true; context: AuthenticatedAdminContext; record: AdminAuthRecord; viaBearer: boolean }
    | { ok: false; code: 'ADMIN_AUTH_REQUIRED' | 'ADMIN_SESSION_REPLACED'; message: string; record: AdminAuthRecord | null }
  > {
    const { token, viaBearer } = extractAdminToken(req);
    const record = await supabaseStorage.getAdminAuthRecord();
    if (!token) {
      return {
        ok: false,
        code: 'ADMIN_AUTH_REQUIRED',
        message: 'Sign in with the single Admin account to access the operations console.',
        record,
      };
    }
    const tokenHash = hashSessionToken(token);
    if (!record || !record.activeSessionTokenHash || isAdminSessionExpired(record.activeSessionExpiresAt)) {
      return {
        ok: false,
        code: 'ADMIN_AUTH_REQUIRED',
        message: 'Your admin session has expired. Please sign in again.',
        record,
      };
    }
    if (record.activeSessionTokenHash !== tokenHash) {
      return {
        ok: false,
        code: 'ADMIN_SESSION_REPLACED',
        message: `Signed out because ${record.username} signed in from ${record.activeSessionDevice || 'another browser'}. Only 1 active admin instance is allowed at a time.`,
        record,
      };
    }
    return {
      ok: true,
      viaBearer,
      record,
      context: {
        username: record.username,
        sessionId: record.activeSessionId || 'ADM-ACTIVE',
        tokenHash,
      },
    };
  }

  // Public Admin Auth Status (never exposes orders, customers, or secrets when unauthenticated)
  app.get('/api/v1/admin/auth/status', async (req, res) => {
    res.setHeader('Cache-Control', 'no-store, no-cache, must-revalidate');
    try {
      const envCreds = getEnvAdminCredentials();
      const dbRecord = await supabaseStorage.getAdminAuthRecord();
      const configured = Boolean(envCreds || (dbRecord && dbRecord.passwordHash));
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
          activeInstance,
        });
        return;
      }

      res.json({
        ok: true,
        authenticated: false,
        configured,
        needsClaim: !configured,
        reasonCode: resolved.code,
        message: resolved.code === 'ADMIN_SESSION_REPLACED' ? resolved.message : undefined,
        activeInstance,
      });
    } catch (err) {
      console.error('[AdminAuth] Status error:', err);
      res.status(500).json({ ok: false, authenticated: false, message: 'Unable to check admin status.' });
    }
  });

  // One-time first-run Admin setup/claim (locked permanently once configured or env secret set)
  app.post('/api/v1/admin/auth/claim', async (req, res) => {
    res.setHeader('Cache-Control', 'no-store');
    try {
      const envCreds = getEnvAdminCredentials();
      const existing = await supabaseStorage.getAdminAuthRecord();
      if (envCreds || (existing && existing.passwordHash)) {
        res.status(409).json({
          code: 'ADMIN_ALREADY_CONFIGURED',
          message: 'Single Admin account is already configured. Please sign in.',
        });
        return;
      }
      const { username, password } = req.body as { username?: string; password?: string };
      const validated = validateAdminCredentialsInput(username || '', password || '');
      if (!validated.ok) {
        res.status(400).json({ code: 'INVALID_CREDENTIALS', message: validated.message });
        return;
      }
      const nowIso = new Date().toISOString();
      const expiresAt = new Date(Date.now() + ADMIN_SESSION_TTL_MS).toISOString();
      const passwordHash = await hashPassword(validated.password);
      const sessionToken = generateOpaqueToken(32);
      const tokenHash = hashSessionToken(sessionToken);
      const sessionId = `ADM-${Date.now().toString(36).toUpperCase()}`;
      const deviceLabel = describeUserAgent(req.header('user-agent'));

      const rec: AdminAuthRecord = {
        id: 'primary',
        username: validated.username,
        passwordHash,
        activeSessionTokenHash: tokenHash,
        activeSessionId: sessionId,
        activeSessionDevice: deviceLabel,
        activeSessionStartedAt: nowIso,
        activeSessionLastSeenAt: nowIso,
        activeSessionExpiresAt: expiresAt,
        updatedAt: nowIso,
      };
      await supabaseStorage.upsertAdminAuthRecord(rec);
      setAdminSessionCookie(req, res, sessionToken);
      res.json({
        ok: true,
        authenticated: true,
        adminUsername: rec.username,
        sessionId,
        sessionToken,
        activeInstance: buildActiveInstanceInfo(rec),
      });
    } catch (err) {
      console.error('[AdminAuth] Claim error:', err);
      res.status(500).json({ code: 'ADMIN_CLAIM_FAILED', message: 'Failed to initialize single Admin account.' });
    }
  });

  // Single-Admin Login with Strict Single-Instance Lock (409 conflict unless forceTakeover: true)
  app.post('/api/v1/admin/auth/login', async (req, res) => {
    res.setHeader('Cache-Control', 'no-store');
    try {
      const ipKey = String(req.headers['x-forwarded-for'] || req.ip || 'local').split(',')[0].trim();
      const now = Date.now();
      const bucket = adminLoginAttempts.get(ipKey);
      if (bucket && bucket.resetAt > now && bucket.count >= 8) {
        res.status(429).json({
          code: 'TOO_MANY_ATTEMPTS',
          message: 'Too many failed admin sign-in attempts. Please wait 15 minutes and try again.',
        });
        return;
      }

      const { username, password, forceTakeover } = req.body as {
        username?: string;
        password?: string;
        forceTakeover?: boolean;
      };
      const validated = validateAdminCredentialsInput(username || '', password || '');
      if (!validated.ok) {
        res.status(400).json({ code: 'INVALID_INPUT', message: validated.message });
        return;
      }

      const verified = await verifyAdminCredentials(validated.username, validated.password);
      if (verified.source === 'none') {
        res.status(409).json({
          code: 'ADMIN_SETUP_REQUIRED',
          message: 'No single Admin account configured yet. Complete first-run setup.',
        });
        return;
      }
      if (!verified.ok) {
        const nextCount = bucket && bucket.resetAt > now ? bucket.count + 1 : 1;
        adminLoginAttempts.set(ipKey, { count: nextCount, resetAt: now + 15 * 60 * 1000 });
        res.status(401).json({
          code: 'INVALID_ADMIN_CREDENTIALS',
          message: 'Incorrect Admin ID or password.',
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
        nowMs: now,
      });

      if (decision === 'conflict') {
        res.status(409).json({
          code: 'ADMIN_SESSION_ACTIVE',
          message: 'Admin is already signed in on another browser or device. Only 1 active admin instance is allowed at a time.',
          activeInstance: buildActiveInstanceInfo(verified.dbRecord, now),
        });
        return;
      }

      const nowIso = new Date(now).toISOString();
      const expiresAt = new Date(now + ADMIN_SESSION_TTL_MS).toISOString();
      const sessionToken = generateOpaqueToken(32);
      const tokenHash = hashSessionToken(sessionToken);
      const sessionId = `ADM-${now.toString(36).toUpperCase()}`;
      const deviceLabel = describeUserAgent(req.header('user-agent'));
      const passwordHashToStore =
        verified.dbRecord?.passwordHash || (await hashPassword(validated.password));

      const nextRecord: AdminAuthRecord = {
        id: 'primary',
        username: verified.canonicalUsername,
        passwordHash: passwordHashToStore,
        activeSessionTokenHash: tokenHash,
        activeSessionId: sessionId,
        activeSessionDevice: deviceLabel,
        activeSessionStartedAt: nowIso,
        activeSessionLastSeenAt: nowIso,
        activeSessionExpiresAt: expiresAt,
        updatedAt: nowIso,
      };
      await supabaseStorage.upsertAdminAuthRecord(nextRecord);
      setAdminSessionCookie(req, res, sessionToken);

      if (decision === 'replace') {
        emitRealtime('admin.session_revoked', 'admin', {
          newSessionId: sessionId,
          deviceLabel,
          replacedAt: nowIso,
        });
      }

      writeAudit(
        { name: nextRecord.username, role: 'Owner' },
        decision === 'replace' ? 'ADMIN_TAKEOVER_LOGIN' : 'ADMIN_LOGIN',
        'AdminInstance',
        sessionId,
        decision === 'replace' ? verified.dbRecord?.activeSessionDevice || 'previous' : '-',
        deviceLabel,
        req
      );
      persistDb();

      res.json({
        ok: true,
        authenticated: true,
        replacedPrevious: decision === 'replace',
        adminUsername: nextRecord.username,
        sessionId,
        sessionToken,
        activeInstance: buildActiveInstanceInfo(nextRecord, now),
      });
    } catch (err) {
      console.error('[AdminAuth] Login error:', err);
      res.status(500).json({ code: 'ADMIN_LOGIN_FAILED', message: 'Unable to complete admin sign-in right now.' });
    }
  });

  // Global Single-Admin + Single-Instance Guard for EVERY /api/v1/admin/* endpoint below
  app.use('/api/v1/admin', async (req, res, next) => {
    const resolved = await resolveActiveAdminSession(req);
    if (!resolved.ok) {
      if (resolved.code === 'ADMIN_SESSION_REPLACED') {
        clearAdminSessionCookie(req, res);
      }
      res.status(401).json({
        code: resolved.code,
        message: resolved.message,
        activeInstance: buildActiveInstanceInfo(resolved.record),
      });
      return;
    }

    const hostHeader = String(req.header('x-forwarded-host') || req.header('host') || '');
    const csrfOk = isCsrfSafeAdminMutation({
      method: req.method,
      hasBearerToken: resolved.viaBearer,
      origin: req.header('origin'),
      host: hostHeader,
      xRequestedWith: req.header('x-requested-with'),
    });
    if (!csrfOk) {
      res.status(403).json({
        code: 'CSRF_ORIGIN_MISMATCH',
        message: 'Cross-site admin mutation blocked.',
      });
      return;
    }

    (req as AdminAuthedRequest).adminAuth = resolved.context;

    // Rolling last-seen heartbeat (throttled to once every 30s)
    const nowMs = Date.now();
    if (nowMs - lastAdminTouchMs > 30000) {
      lastAdminTouchMs = nowMs;
      void supabaseStorage.touchAdminSessionLastSeen(
        resolved.context.tokenHash,
        new Date(nowMs).toISOString(),
        new Date(nowMs + ADMIN_SESSION_TTL_MS).toISOString()
      );
    }

    next();
  });

  // Single-Admin Sign Out (releases global single-instance lock immediately)
  app.post('/api/v1/admin/auth/logout', async (req, res) => {
    res.setHeader('Cache-Control', 'no-store');
    try {
      const authed = (req as AdminAuthedRequest).adminAuth;
      if (authed?.tokenHash) {
        await supabaseStorage.clearAdminActiveSession(authed.tokenHash);
        writeAudit(
          { name: authed.username, role: 'Owner' },
          'ADMIN_LOGOUT',
          'AdminInstance',
          authed.sessionId,
          'active',
          'signed_out',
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

  // Single-Admin Password Change (updates scrypt hash in Supabase public.admin_auth)
  app.post('/api/v1/admin/auth/change-password', async (req, res) => {
    res.setHeader('Cache-Control', 'no-store');
    try {
      const authed = (req as AdminAuthedRequest).adminAuth!;
      const { currentPassword, newPassword } = req.body as {
        currentPassword?: string;
        newPassword?: string;
      };
      if (!currentPassword || !newPassword || newPassword.length < 8) {
        res.status(400).json({
          code: 'INVALID_PASSWORD',
          message: 'Enter your current password and a new password of at least 8 characters.',
        });
        return;
      }
      const verified = await verifyAdminCredentials(authed.username, currentPassword);
      if (!verified.ok) {
        res.status(401).json({ code: 'WRONG_PASSWORD', message: 'Current admin password is incorrect.' });
        return;
      }
      const existing = await supabaseStorage.getAdminAuthRecord();
      const nextHash = await hashPassword(newPassword);
      const nowIso = new Date().toISOString();
      await supabaseStorage.upsertAdminAuthRecord({
        id: 'primary',
        username: existing?.username || authed.username,
        passwordHash: nextHash,
        activeSessionTokenHash: existing?.activeSessionTokenHash || authed.tokenHash,
        activeSessionId: existing?.activeSessionId || authed.sessionId,
        activeSessionDevice: existing?.activeSessionDevice || describeUserAgent(req.header('user-agent')),
        activeSessionStartedAt: existing?.activeSessionStartedAt || nowIso,
        activeSessionLastSeenAt: nowIso,
        activeSessionExpiresAt: existing?.activeSessionExpiresAt || new Date(Date.now() + ADMIN_SESSION_TTL_MS).toISOString(),
        updatedAt: nowIso,
      });
      writeAudit(
        { name: authed.username, role: 'Owner' },
        'ADMIN_PASSWORD_CHANGED',
        'AdminAuth',
        'primary',
        '***',
        'updated',
        req
      );
      persistDb();
      const envOverrideActive = Boolean(getEnvAdminCredentials());
      res.json({
        ok: true,
        envOverrideActive,
        message: envOverrideActive
          ? 'Saved in Supabase. Note: ADMIN_PASSWORD environment variable currently takes precedence until updated in host secrets.'
          : 'Admin password updated securely in Supabase.',
      });
    } catch (err) {
      console.error('[AdminAuth] Password change error:', err);
      res.status(500).json({ code: 'PASSWORD_CHANGE_FAILED', message: 'Could not update admin password.' });
    }
  });

  app.get('/api/v1/admin/supabase-status', async (_req, res) => {
    res.setHeader('Cache-Control', 'no-store, no-cache, must-revalidate');
    res.setHeader('Pragma', 'no-cache');
    supabaseHeartbeatSeq += 1;
    const report = await verifySupabaseConnectivityAndOrdersWrite(supabaseStorage, {
      includeWriteTest: false,
      cachedWriteResult: lastOrdersWriteSanityCheck,
      cachedCartSessionResult: lastCartSessionCheck,
      heartbeatSeq: supabaseHeartbeatSeq,
    });
    res.status(report.reachable ? 200 : 503).json({
      ok: report.reachable && report.instance.isExpectedInstance,
      ...report,
    });
  });

  app.get('/api/v1/admin/supabase-heartbeat', async (_req, res) => {
    res.setHeader('Cache-Control', 'no-store, no-cache, must-revalidate');
    res.setHeader('Pragma', 'no-cache');
    supabaseHeartbeatSeq += 1;
    const ping = await supabaseStorage.pingSelectOne();
    res.status(ping.ok ? 200 : 503).json({
      ...ping,
      seq: supabaseHeartbeatSeq,
    });
  });

  app.post('/api/v1/admin/supabase-diagnostics/test-write', async (_req, res) => {
    res.setHeader('Cache-Control', 'no-store, no-cache, must-revalidate');
    res.setHeader('Pragma', 'no-cache');
    supabaseHeartbeatSeq += 1;
    const report = await verifySupabaseConnectivityAndOrdersWrite(supabaseStorage, {
      includeWriteTest: true,
      cachedCartSessionResult: lastCartSessionCheck,
      heartbeatSeq: supabaseHeartbeatSeq,
    });
    if (report.ordersWriteCheck) {
      lastOrdersWriteSanityCheck = report.ordersWriteCheck;
    }
    res.status(report.health === 'reachable' ? 200 : 503).json({
      ok: report.health === 'reachable',
      ...report,
    });
  });

  app.post('/api/v1/admin/supabase-diagnostics/test-cart-session', async (_req, res) => {
    res.setHeader('Cache-Control', 'no-store, no-cache, must-revalidate');
    res.setHeader('Pragma', 'no-cache');
    supabaseHeartbeatSeq += 1;
    const report = await verifySupabaseConnectivityAndOrdersWrite(supabaseStorage, {
      includeWriteTest: false,
      includeCartSessionTest: true,
      cachedWriteResult: lastOrdersWriteSanityCheck,
      heartbeatSeq: supabaseHeartbeatSeq,
    });
    if (report.cartSessionCheck) {
      lastCartSessionCheck = report.cartSessionCheck;
    }
    res.status(report.health === 'reachable' ? 200 : 503).json({
      ok: report.health === 'reachable',
      ...report,
    });
  });

  app.get('/api/v1/home', (_req, res) => {
    res.setHeader('Cache-Control', 'no-store');
    const supabaseStatus = supabaseStorage.getStatus();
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
      backendHealth: {
        databaseMode: supabaseStatus.mode,
        supabaseConnected: supabaseStatus.connected,
        isLocalFallback: supabaseStorage.config.mode === 'sqlite_fallback',
      },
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
      const mapped = mapGeminiError(err, resolveChatRole(roleId).model);
      const httpStatus = toProxySafeErrorStatus(mapped.status);
      res.status(httpStatus).json({
        ok: false,
        code: mapped.code,
        message: mapped.message,
        upstreamStatus: mapped.status,
      });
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
      const mapped = mapGeminiError(err, resolveChatRole(roleId).model);
      if (!closed) {
        res.write(`data: ${JSON.stringify({ error: true, code: mapped.code, status: mapped.status, message: mapped.message })}\n\n`);
        res.end();
      }
    }
  });

  // ==================== 100% SUPABASE AUTH, SESSIONS & PERSISTENT CARTS ====================

  // Hydrate active customer session (or guest cart) directly from Supabase PostgreSQL
  app.get('/api/v1/session', async (req, res) => {
    res.setHeader('Cache-Control', 'no-store');
    try {
      await refreshFromSupabaseIfNeeded(true);
      const guestId = getOrCreateGuestId(req, res);
      const resolved = await resolveSession(req);
      if (resolved) {
        const { customer } = resolved;
        const liveCart =
          (await supabaseStorage.getCustomerCartDirect(customer.id)) ||
          getCustomerCartRecord(customer.id, customer.uid) || {
            customerId: customer.id,
            lines: [],
            updatedAt: new Date().toISOString(),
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
          claims,
        });
        return;
      }

      const guestCartKey = buildGuestCartCustomerId(guestId);
      const guestCart =
        (guestCartKey ? await supabaseStorage.getCustomerCartDirect(guestCartKey) : null) ||
        (guestCartKey ? getCustomerCartRecord(guestCartKey) : null) || {
          customerId: guestCartKey,
          lines: [],
          updatedAt: new Date().toISOString(),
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
        claims: [],
      });
    } catch (err) {
      console.error('[Session] Error loading session:', err);
      res.status(500).json({ ok: false, code: 'SESSION_ERROR', message: 'Unable to load session from Supabase.' });
    }
  });

  // Universal Persistent Cart (works for both signed-in customers and guest visitors via Supabase customer_carts)
  app.get('/api/v1/cart', async (req, res) => {
    res.setHeader('Cache-Control', 'no-store');
    try {
      await ensureSupabaseHydrated();
      const guestId = getOrCreateGuestId(req, res);
      const resolved = await resolveSession(req);
      const targetId = resolved ? resolved.customer.id : buildGuestCartCustomerId(guestId);
      const liveCart =
        (await supabaseStorage.getCustomerCartDirect(targetId)) ||
        getCustomerCartRecord(targetId, resolved?.customer.uid) || {
          customerId: targetId,
          lines: [],
          updatedAt: new Date().toISOString(),
        };
      res.json({ ok: true, guestId, authenticated: Boolean(resolved), cart: liveCart });
    } catch (err) {
      console.error('[Cart] GET error:', err);
      res.status(500).json({ ok: false, code: 'CART_LOAD_ERROR', message: 'Unable to load cart from Supabase.' });
    }
  });

  app.put('/api/v1/cart', async (req, res) => {
    res.setHeader('Cache-Control', 'no-store');
    try {
      await ensureSupabaseHydrated();
      const guestId = getOrCreateGuestId(req, res);
      const resolved = await resolveSession(req);
      const { lines = [], appliedCoupon } = req.body as {
        lines?: CartLineInput[];
        appliedCoupon?: string;
      };
      const targetId = resolved ? resolved.customer.id : buildGuestCartCustomerId(guestId);
      const record = saveCustomerCartRecord(targetId, resolved?.customer.uid, lines, appliedCoupon);
      if (sqlDb) {
        try {
          saveAuraDatabaseToSql(sqlDb, db as PersistedAuraDatabase);
        } catch (e) {
          console.error('SQL cart mirror error:', e);
        }
      }
      const saveRes = await supabaseStorage.upsertCustomerCartDirect(record);
      if (!saveRes.ok && supabaseStorage.config.mode !== 'sqlite_fallback') {
        res.status(500).json({ ok: false, code: 'CART_SAVE_ERROR', message: saveRes.error || 'Failed to save cart to Supabase.' });
        return;
      }
      if (resolved) {
        emitRealtime('cart.updated', `customer:${resolved.customer.id}`, {
          customerId: resolved.customer.id,
          lines: record.lines,
          appliedCoupon: record.appliedCoupon || '',
        });
      }
      res.json({ ok: true, guestId, authenticated: Boolean(resolved), cart: record });
    } catch (err) {
      console.error('[Cart] PUT error:', err);
      res.status(500).json({ ok: false, code: 'CART_SAVE_ERROR', message: 'Unable to save cart to Supabase.' });
    }
  });

  // Firebase Auth Bridge (Google Popup, Firebase Email/Password, Firebase +91 Phone OTP)
  app.post('/api/v1/auth/firebase', async (req, res) => {
    res.setHeader('Cache-Control', 'no-store');
    try {
      await refreshFromSupabaseIfNeeded(true);
      const guestId = getOrCreateGuestId(req, res);
      const { idToken, name, phone, localCart, appliedCoupon } = req.body as {
        idToken?: string;
        name?: string;
        phone?: string;
        localCart?: CartLineInput[];
        appliedCoupon?: string;
      };
      if (!idToken || typeof idToken !== 'string' || idToken.trim().length < 20) {
        res.status(400).json({ code: 'MISSING_TOKEN', message: 'Firebase ID token is required.' });
        return;
      }

      let verified;
      try {
        verified = await verifyFirebaseIdToken(idToken);
      } catch (verifyErr) {
        const message = verifyErr instanceof Error ? verifyErr.message : 'Invalid Firebase authentication token.';
        res.status(401).json({ code: 'INVALID_FIREBASE_TOKEN', message });
        return;
      }

      if (verified.signInProvider !== 'google.com') {
        res.status(403).json({
          code: 'GOOGLE_ONLY_AUTH',
          message: 'Please continue with Google to sign in or create an account.',
        });
        return;
      }

      const verifiedPhone = normalizeIndianPhone(verified.phoneNumber || phone || '') || verified.phoneNumber || '';
      const cleanEmail = verified.email ? normalizeEmail(verified.email) : '';
      const preferredName = String(name || verified.name || '').trim().slice(0, 120);

      let customer = matchCustomerAccount(db.customers, {
        uid: verified.uid,
        email: cleanEmail || undefined,
        phone: verifiedPhone || undefined,
      });

      let isNew = false;
      let mutated = false;
      const nowIso = new Date().toISOString();

      if (!customer) {
        isNew = true;
        mutated = true;
        customer = {
          id: `cust-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
          uid: verified.uid,
          photoURL: verified.picture || undefined,
          name: preferredName || (cleanEmail ? cleanEmail.split('@')[0] : 'Aura Customer'),
          phone: verifiedPhone,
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
          consentAt: nowIso,
          blocked: false,
          notes: `Verified via Firebase (${verified.signInProvider})`,
          city: 'Madurai',
          pincode: '625001',
          createdAt: nowIso,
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
        if (preferredName && (!customer.name || customer.name === 'Valued Customer' || customer.name === 'Aura Customer')) {
          customer.name = preferredName;
          mutated = true;
        }
      }

      await supabaseStorage.upsertCustomerAuthAccount({
        customerId: customer.id,
        email: customer.email || '',
        phone: customer.phone || '',
        passwordHash: '',
        provider:
          verified.signInProvider === 'google.com'
            ? 'google'
            : verified.signInProvider === 'phone'
            ? 'phone'
            : 'email',
        createdAt: customer.createdAt || nowIso,
        updatedAt: nowIso,
      });

      const cleanLocalCart = sanitizeCartLines(localCart);
      const merged = await mergeGuestAndLocalCartIntoCustomer(customer, guestId, cleanLocalCart, appliedCoupon);
      if (mutated || merged.mutated) {
        await persistDbNow();
      }
      const guestCartKey = buildGuestCartCustomerId(guestId);
      if (guestCartKey) await supabaseStorage.deleteCustomerCartDirect(guestCartKey);

      const sessionToken = await issueCustomerSession(req, res, customer, guestId);
      const addresses = db.addresses.filter((a) => a.customerId === customer!.id);
      const orders = filterOrdersForCustomer(db.orders, customer!);
      const safeCustomer = sanitizeCustomerForClient(customer);

      emitRealtime('customer.synced', `customer:${customer.id}`, {
        customer: safeCustomer,
        cart: merged.cartRecord,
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
        cart: merged.cartRecord,
      });
    } catch (err) {
      console.error('[Auth] Firebase token exchange error:', err);
      res.status(500).json({ code: 'FIREBASE_AUTH_FAILED', message: 'Unable to complete sign-in right now.' });
    }
  });

  // Non-Google customer auth methods disabled — customer sign-in/sign-up is Google-only
  const rejectNonGoogleCustomerAuth = (_req: express.Request, res: express.Response) => {
    res.setHeader('Cache-Control', 'no-store');
    res.status(403).json({
      code: 'GOOGLE_ONLY_AUTH',
      message: 'Please continue with Google to sign in or create an account.',
    });
  };
  app.post('/api/v1/auth/signup', rejectNonGoogleCustomerAuth);
  app.post('/api/v1/auth/signin', rejectNonGoogleCustomerAuth);
  app.post('/api/v1/auth/reset-password', rejectNonGoogleCustomerAuth);
  app.post('/api/v1/auth/otp/send', rejectNonGoogleCustomerAuth);
  app.post('/api/v1/auth/otp/verify', rejectNonGoogleCustomerAuth);

  // Supabase Sign-Out (revokes session in Supabase customer_sessions & clears cookie)
  app.post('/api/v1/auth/signout', async (req, res) => {
    res.setHeader('Cache-Control', 'no-store');
    try {
      const bearer = extractBearerToken(req.header('authorization'));
      const cookies = parseCookieHeader(req.header('cookie'));
      const token = bearer || cookies[SESSION_COOKIE_NAME] || '';
      if (token && token.length >= 16) {
        await supabaseStorage.deleteCustomerSessionByTokenHash(hashSessionToken(token));
      }
      appendSetCookie(
        res,
        buildCookieHeaderValue(SESSION_COOKIE_NAME, '', {
          maxAgeSeconds: 0,
          secure: isSecureReq(req),
          httpOnly: true,
        })
      );
      res.json({ ok: true });
    } catch {
      res.json({ ok: true });
    }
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

  // Real-time pre-submission inventory & pricing verification against live Supabase DB
  app.post('/api/v1/checkout/verify', async (req, res) => {
    res.setHeader('Cache-Control', 'no-store, no-cache, must-revalidate');
    await refreshFromSupabaseIfNeeded(true);

    // Expire any timed-out reservations before verifying live stock
    const nowMs = Date.now();
    for (const resv of db.stockReservations) {
      if (resv.status === 'active' && new Date(resv.expiresAt).getTime() < nowMs) {
        resv.status = 'released';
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
      stateCode = 'Tamil Nadu',
      clientTotalPaise,
    } = req.body as {
      lines: CartLineInput[];
      reservationId?: string;
      customerId?: string;
      couponCode?: string;
      useWalletPaise?: number;
      usePoints?: number;
      selectedShippingPaise?: number;
      pincode?: string;
      city?: string;
      stateCode?: string;
      clientTotalPaise?: number;
    };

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
      roundOffTotal: db.settings.roundOffTotal,
    });

    const supabaseStatus = supabaseStorage.getStatus();
    const databaseMode = supabaseStatus.connected ? supabaseStatus.mode : 'sqlite';
    const verification = verifyCheckoutInventoryAndPricing({
      lines,
      products: db.products,
      batches: db.batches,
      reservations: db.stockReservations,
      reservationId,
      clientTotalPaise,
      serverTotalPaise: breakdown.totalPaise,
      databaseMode,
    });

    res.status(verification.canSubmit ? 200 : 409).json({
      ok: verification.canSubmit,
      verification,
      breakdown,
      databaseMode,
      supabaseConnected: supabaseStatus.connected,
      serverTime: new Date().toISOString(),
    });
  });

  // Checkout start -> atomic stock reservation (10 mins) against live Supabase inventory
  app.post('/api/v1/checkout/start', async (req, res) => {
    res.setHeader('Cache-Control', 'no-store');
    await refreshFromSupabaseIfNeeded(true);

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

    if (supabaseStorage.config.mode === 'sqlite_fallback') {
      res.status(503).json({
        code: 'SUPABASE_NOT_CONFIGURED',
        message: 'Live Supabase database is not connected in this deployment environment (SUPABASE_DB_URL missing). Orders cannot be placed until Supabase is configured on this host.',
      });
      return;
    }

    // Check stock availability atomically against fresh DB state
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
    try {
      await persistDbNow();
    } catch (err) {
      console.error('[Checkout/Start] Supabase persist error:', err);
      res.status(500).json({ code: 'PERSIST_FAILED', message: 'Unable to reserve stock in Supabase. Please retry.' });
      return;
    }
    emitRealtime('stock.changed', 'public', { reason: 'checkout_reserved' });

    const body = { ok: true, reservationId, expiresAt };
    if (idempKey) idempotencyStore.set(idempKey, { status: 200, body, createdAt: Date.now() });
    res.json(body);
  });

  // Checkout confirm -> real-time DB verify, convert reservation, deduct FEFO batches, create order & GST invoice
  app.post('/api/v1/checkout/confirm', async (req, res) => {
    res.setHeader('Cache-Control', 'no-store');
    await refreshFromSupabaseIfNeeded(true);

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
      deliverySlot,
      packagingStyle,
      giftMessage,
      source,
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
      deliverySlot?: DeliverySlotId;
      packagingStyle?: PackagingStyleId;
      giftMessage?: string;
      source?: 'website' | 'whatsapp' | 'phone';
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

    // Refuse to fake-confirm an order when Supabase PostgreSQL/API is not configured in this deployment
    if (supabaseStorage.config.mode === 'sqlite_fallback') {
      res.status(503).json({
        code: 'SUPABASE_NOT_CONFIGURED',
        message: 'Live Supabase database is not connected in this deployment environment. Order was NOT placed—please configure SUPABASE_DB_URL.',
      });
      return;
    }

    // Real-time inventory verification against fresh Supabase DB before mutating stock or creating orders
    const supabaseStatus = supabaseStorage.getStatus();
    const preCheck = verifyCheckoutInventoryAndPricing({
      lines,
      products: db.products,
      batches: db.batches,
      reservations: db.stockReservations,
      reservationId,
      databaseMode: supabaseStatus.connected ? supabaseStatus.mode : 'sqlite',
    });
    if (!preCheck.canSubmit) {
      res.status(409).json({
        code: 'INVENTORY_VERIFICATION_FAILED',
        message: preCheck.summary,
        verification: preCheck,
      });
      return;
    }

    // Find or create customer (prioritizing verified Supabase session, then id/uid/email/phone)
    const guestId = getOrCreateGuestId(req, res);
    const resolvedSession = await resolveSession(req);
    const cleanEmail = String(customerEmail || resolvedSession?.customer.email || '').trim().toLowerCase();
    let customer =
      resolvedSession?.customer ||
      matchCustomerAccount(db.customers, {
        customerId,
        uid,
        email: cleanEmail,
        phone: normalizedPhone,
      });
    if (!customer) {
      customer = {
        id: customerId && customerId.trim() ? customerId.trim() : `cust-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
        uid: uid || undefined,
        name: customerName || address.name || 'Customer',
        phone: normalizedPhone,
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
        notes: '',
        city: address.city,
        pincode: address.pincode,
        createdAt: new Date().toISOString(),
      };
      db.customers.unshift(customer);
    } else {
      if (uid && !customer.uid) customer.uid = uid;
      if (cleanEmail && !customer.email) customer.email = cleanEmail;
      if (normalizedPhone && !customer.phone) customer.phone = normalizedPhone;
      if (
        customerName &&
        customerName.trim() &&
        (!customer.name || customer.name === 'Valued Customer' || customer.name === 'Customer' || customer.name.startsWith('Customer '))
      ) {
        customer.name = customerName.trim();
      }
      if (address.city) customer.city = address.city;
      if (address.pincode) customer.pincode = address.pincode;
    }

    // Automatically store/deduplicate the checkout delivery address under this customer account
    let savedCheckoutAddress: Address = {
      ...address,
      customerId: customer.id,
      phone: normalizedPhone,
      id: address.id || `addr-${Date.now()}`,
    };
    if (address?.line1 && address?.pincode) {
      const addrResult = upsertCustomerAddress(db.addresses, customer.id, {
        ...address,
        name: address.name || customer.name,
        phone: normalizedPhone,
      });
      db.addresses = addrResult.addresses;
      savedCheckoutAddress = addrResult.savedAddress;
    }

    // Server-side recalculation (direct mill pricing without automatic logistics surcharge)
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
      stateCode: address.state || 'Tamil Nadu',
      roundOffTotal: db.settings.roundOffTotal,
    });

    // Deduct stock via FEFO batches
    const resv = reservationId ? db.stockReservations.find((r) => r.id === reservationId && r.status === 'active') : undefined;
    const orderItems: OrderItem[] = [];
    const mutatedBatchesMap = new Map<string, Batch>();
    const mutatedVariantsMap = new Map<string, { productId: string; variant: Product['variants'][number] }>();
    const createdMovements: AuraDatabase['stockMovements'] = [];
    const createdSubscriptions: AuraDatabase['subscriptions'] = [];
    const maxOrderSeq = db.orders.reduce((max, o) => {
      const m = String(o.orderNumber || '').match(/(\d+)$/);
      return m ? Math.max(max, Number(m[1])) : max;
    }, 1045);
    const orderSeq = maxOrderSeq + 1;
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
        mutatedBatchesMap.set(batch.id, batch);
        const movement = {
          id: `sm-${Date.now()}-${Math.random().toString(36).slice(2, 5)}`,
          variantId: variant.id,
          sku: variant.sku,
          productName: `${prod.nameEn} (${variant.sizeLabel})`,
          batchNumber: batch.batchNumber,
          type: 'order' as const,
          qty: -alloc.qty,
          reason: `Order ${orderNumber}`,
          orderId,
          staffName: 'System',
          createdAt: new Date().toISOString(),
        };
        db.stockMovements.unshift(movement);
        createdMovements.push(movement);
      }
      syncVariantStockFromBatches(variant.id);
      mutatedVariantsMap.set(variant.id, { productId: prod.id, variant });

      // Handle subscription creation if selected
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
          nextRunAt: new Date(Date.now() + line.subscribeDays * 86400000).toISOString().slice(0, 10),
          status: 'active' as const,
          addressId: address.id || 'addr-new',
          skipNext: false,
        };
        db.subscriptions.unshift(sub);
        createdSubscriptions.push(sub);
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
    const newOrder: Order = {
      id: orderId,
      orderNumber,
      invoiceNumber,
      customerId: customer.id,
      uid: uid || customer.uid,
      customerName: customer.name,
      customerEmail: customerEmail || customer.email || '',
      customerPhone: customer.phone,
      address: savedCheckoutAddress,
      status: 'confirmed',
      paymentStatus: 'none',
      paymentMethod: 'direct',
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
      source: source === 'phone' || source === 'website' ? source : 'whatsapp',
      utmSource: utmSource || 'whatsapp_direct',
      utmCampaign: utmCampaign || undefined,
      giftMessage: giftMessage || undefined,
      notes: giftMessage ? `Customer note: ${giftMessage}` : '',
      courierName: 'Direct Mill / WhatsApp',
      packingChecklist: { rightItems: false, leakProofSeal: false, packingPhotoUrl: '', invoiceInside: false },
      items: orderItems,
      events: [
        { id: `ev-${Date.now()}-1`, type: 'placed', message: 'Direct WhatsApp order placed from storefront cart', actor: 'customer', actorName: customer.name, createdAt: nowIso },
        { id: `ev-${Date.now()}-2`, type: 'confirmed', message: 'Order saved to Supabase & queued in Admin for fresh packing', actor: 'system', actorName: 'Aura Mill', createdAt: nowIso },
      ],
      placedAt: nowIso,
      updatedAt: nowIso,
    };

    db.orders.unshift(newOrder);
    clearCustomerCartRecord(customer.id, customer.uid);
    const guestCartKey = buildGuestCartCustomerId(guestId);
    if (guestCartKey) removeCustomerCartRecord(guestCartKey);
    const createdNotification = {
      id: `not-${Date.now()}`,
      group: 'Orders' as const,
      title: `New Order ${orderNumber} (${formatINR(newOrder.totalPaise)})`,
      body: `${customer.name} · ${orderItems.map((i) => `${i.qty}x ${i.sizeLabel}`).join(', ')}`,
      link: '/admin/orders',
      read: false,
      whatsappEnabled: true,
      createdAt: nowIso,
    };
    db.notifications.unshift(createdNotification);

    // Atomic PostgreSQL transaction + mandatory SELECT read-back verification before confirming to client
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
      clearCartCustomerIds: [customer.id, guestCartKey].filter(Boolean),
    });

    if (!txRes.ok || !txRes.verifiedInSupabase) {
      console.error('[Checkout/Confirm] Atomic Supabase PostgreSQL persist failed:', txRes.error);
      // Roll back in-memory state from Supabase so RAM never diverges from PostgreSQL
      const rollbackState = await supabaseStorage.reloadFromSupabase().catch(() => null);
      if (rollbackState) db = rollbackState;
      res.status(503).json({
        code: 'PERSIST_FAILED',
        message: txRes.error || 'Could not persist and verify your order in Supabase PostgreSQL. Please retry.',
      });
      return;
    }

    // Mirror to local SQL cache & persist updated coupon counts if any
    if (sqlDb) {
      try {
        saveAuraDatabaseToSql(sqlDb, db as PersistedAuraDatabase);
      } catch (e) {
        console.error('SQL mirror error after order TX:', e);
      }
    }
    if (breakdown.appliedCouponCode) {
      supabaseStorage.queueSave(db as PersistedAuraDatabase);
    }
    lastSupabaseReloadMs = Date.now();

    // Ensure customer has an active Supabase session cookie/token so refreshes always retain their account & orders
    let sessionToken: string | undefined;
    if (!resolvedSession || resolvedSession.customer.id !== customer.id) {
      try {
        sessionToken = await issueCustomerSession(req, res, customer, guestId);
      } catch (err) {
        console.error('[Checkout/Confirm] Session creation warning:', err);
      }
    }

    emitRealtime('order.created', 'admin', newOrder);
    emitRealtime('stock.changed', 'public', { reason: 'order_confirmed', orderNumber });
    emitRealtime('notification.new', 'admin', createdNotification);

    const customerAddresses = db.addresses.filter((a) => a.customerId === customer.id);
    const reqProto = String(req.headers['x-forwarded-proto'] || req.protocol || 'https').split(',')[0].trim();
    const reqHost = String(req.headers['x-forwarded-host'] || req.get('host') || '').split(',')[0].trim();
    const requestOrigin = reqHost ? `${reqProto}://${reqHost}` : '';

    const waTemplate = buildWhatsappOrderTemplateFromOrder(newOrder, {
      origin: requestOrigin,
      settings: db.settings,
      deliverySlot,
      packagingStyle,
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
      ...(sessionToken ? { sessionToken } : {}),
    };
    if (idempKey) idempotencyStore.set(idempKey, { status: 200, body, createdAt: Date.now() });
    res.json(body);
  });

  // Track order (queries Supabase PostgreSQL directly so refreshes on any device/instance always succeed)
  app.get('/api/v1/orders/:number/track', async (req, res) => {
    res.setHeader('Cache-Control', 'no-store');
    const orderNum = req.params.number.trim().toUpperCase();
    const phone = String(req.query.phone || '').trim();
    let order = await supabaseStorage.getOrderDirectByNumberOrId(orderNum);
    if (!order) {
      await refreshFromSupabaseIfNeeded(true);
      order = db.orders.find((o) => o.orderNumber.toUpperCase() === orderNum) || null;
    }
    if (!order) {
      res.status(404).json({ code: 'NOT_FOUND', message: `Order ${orderNum} not found in Supabase.` });
      return;
    }
    if (phone) {
      const normalized = normalizeIndianPhone(phone);
      if (normalized && order.customerPhone !== normalized && !order.customerPhone.endsWith(phone.slice(-4))) {
        res.status(403).json({ code: 'PHONE_MISMATCH', message: 'Phone number does not match this order.' });
        return;
      }
    }
    res.json({ ok: true, verifiedInSupabase: true, order });
  });

  // Printable Colorful Madurai Heritage GST Invoice (queries Supabase directly for cross-instance reliability)
  app.get('/api/v1/orders/:id/invoice', async (req, res) => {
    res.setHeader('Cache-Control', 'no-store');
    let order = await supabaseStorage.getOrderDirectByNumberOrId(req.params.id);
    if (!order) {
      await refreshFromSupabaseIfNeeded(true);
      order = db.orders.find((o) => o.id === req.params.id || o.orderNumber === req.params.id) || null;
    }
    if (!order) {
      res.status(404).send('Invoice not found');
      return;
    }

    const reqProto = String(req.headers['x-forwarded-proto'] || req.protocol || 'https').split(',')[0].trim();
    const reqHost = String(req.headers['x-forwarded-host'] || req.get('host') || '').split(',')[0].trim();
    const requestOrigin = reqHost ? `${reqProto}://${reqHost}` : '';
    const waTemplate = buildWhatsappOrderTemplateFromOrder(order, {
      origin: requestOrigin,
      settings: db.settings,
    });

    res.setHeader('Content-Type', 'text/html; charset=utf-8');
    res.send(
      renderMaduraiHeritageInvoiceHtml({
        order,
        settings: db.settings,
        invoiceUrl: waTemplate.invoiceUrl,
        whatsappShareUrl: waTemplate.whatsappUrl,
      })
    );
  });

  // Zero-emoji structured WhatsApp Order Template generated live from Supabase order data
  app.get('/api/v1/orders/:id/whatsapp-template', async (req, res) => {
    res.setHeader('Cache-Control', 'no-store');
    const reqProto = String(req.headers['x-forwarded-proto'] || req.protocol || 'https').split(',')[0].trim();
    const reqHost = String(req.headers['x-forwarded-host'] || req.get('host') || '').split(',')[0].trim();
    const requestOrigin = reqHost ? `${reqProto}://${reqHost}` : '';
    const styleParam: WhatsappMessageStyle = req.query.style === 'express' ? 'express' : 'heritage';

    const result = await generateWhatsappTemplateFromSupabaseOrder({
      orderNumberOrId: req.params.id,
      storage: supabaseStorage,
      origin: requestOrigin,
      settings: db.settings,
      style: styleParam,
      fallbackOrders: db.orders,
    });

    if (!result.ok) {
      res.status(result.code === 'INVALID_IDENTIFIER' ? 400 : 404).json({
        ok: false,
        code: result.code,
        message: result.error,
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
      message: result.message,
    });
  });

  // Artistic zero-emoji luxury text-based GST invoice formatted for WhatsApp (live Supabase order)
  app.get('/api/v1/orders/:id/text-invoice', async (req, res) => {
    res.setHeader('Cache-Control', 'no-store');
    const identifier = String(req.params.id || '').trim();
    if (!identifier) {
      res.status(400).json({ ok: false, code: 'INVALID_IDENTIFIER', message: 'Order ID or order number is required' });
      return;
    }

    let source: 'supabase' | 'memory_fallback' = 'supabase';
    let order = await supabaseStorage.getOrderDirectByNumberOrId(identifier);
    if (!order) {
      await refreshFromSupabaseIfNeeded(true);
      order = db.orders.find((o) => o.id === identifier || o.orderNumber === identifier) || null;
      source = 'memory_fallback';
    }
    if (!order) {
      res.status(404).json({ ok: false, code: 'NOT_FOUND', message: `Order "${identifier}" not found` });
      return;
    }

    const reqProto = String(req.headers['x-forwarded-proto'] || req.protocol || 'https').split(',')[0].trim();
    const reqHost = String(req.headers['x-forwarded-host'] || req.get('host') || '').split(',')[0].trim();
    const requestOrigin = reqHost ? `${reqProto}://${reqHost}` : '';
    const includeLinks = req.query.links !== 'false';

    const result = generateLuxuryTextInvoice(order, {
      origin: requestOrigin,
      settings: db.settings,
      includeLinks,
    });

    if (req.query.format === 'text') {
      res.setHeader('Content-Type', 'text/plain; charset=utf-8');
      res.send(result.textInvoice);
      return;
    }

    res.json({
      ok: true,
      source,
      ...result,
    });
  });

  // Customer cancel before packing
  app.post('/api/v1/orders/:id/cancel', async (req, res) => {
    res.setHeader('Cache-Control', 'no-store');
    await refreshFromSupabaseIfNeeded(true);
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
    await persistDbNow();
    emitRealtime('order.status_changed', 'admin', order);
    emitRealtime('order.status_changed', `order:${order.orderNumber}`, order);
    emitRealtime('stock.changed', 'public', { reason: 'order_cancelled' });
    res.json({ ok: true, order });
  });

  // Customer Account data (always refreshes live Supabase DB & matches by id, uid, email, or phone)
  app.get('/api/v1/customers/:id/account', async (req, res) => {
    res.setHeader('Cache-Control', 'no-store');
    await refreshFromSupabaseIfNeeded(true);
    const uid = String(req.query.uid || '').trim() || undefined;
    const email = String(req.query.email || '').trim().toLowerCase() || undefined;
    const phone = String(req.query.phone || '').trim() || undefined;

    const customer = matchCustomerAccount(db.customers, {
      customerId: req.params.id,
      uid: uid || req.params.id,
      email,
      phone,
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

  // Persistent per-account Cart (stored in Supabase customer_carts table)
  app.get('/api/v1/customers/:id/cart', async (req, res) => {
    res.setHeader('Cache-Control', 'no-store');
    await refreshFromSupabaseIfNeeded(true);
    const uid = String(req.query.uid || '').trim() || undefined;
    const customer = matchCustomerAccount(db.customers, {
      customerId: req.params.id,
      uid: uid || req.params.id,
    });
    const cart = getCustomerCartRecord(customer?.id || req.params.id, customer?.uid || uid);
    res.json({
      ok: true,
      cart: cart || {
        customerId: customer?.id || req.params.id,
        uid: customer?.uid || uid,
        lines: [],
        updatedAt: new Date().toISOString(),
      },
    });
  });

  app.put('/api/v1/customers/:id/cart', async (req, res) => {
    res.setHeader('Cache-Control', 'no-store');
    try {
      await ensureSupabaseHydrated();
      const { lines = [], uid, appliedCoupon } = req.body as {
        lines?: CartLineInput[];
        uid?: string;
        appliedCoupon?: string;
      };
      const customer = matchCustomerAccount(db.customers, {
        customerId: req.params.id,
        uid: uid || req.params.id,
      });
      const targetCustomerId = customer?.id || req.params.id;
      const targetUid = customer?.uid || (uid ? String(uid).trim() : undefined);
      const cart = saveCustomerCartRecord(targetCustomerId, targetUid, lines, appliedCoupon);
      if (sqlDb) {
        try {
          saveAuraDatabaseToSql(sqlDb, db as PersistedAuraDatabase);
        } catch (e) {
          console.error('SQL cart mirror error:', e);
        }
      }
      const saveRes = await supabaseStorage.upsertCustomerCartDirect(cart);
      if (!saveRes.ok && supabaseStorage.config.mode !== 'sqlite_fallback') {
        res.status(500).json({ ok: false, code: 'CART_SAVE_ERROR', message: saveRes.error || 'Failed to persist cart to Supabase.' });
        return;
      }
      res.json({ ok: true, cart });
    } catch (err) {
      console.error('[Customer Cart] PUT error:', err);
      res.status(500).json({ ok: false, code: 'CART_SAVE_ERROR', message: 'Unable to save customer cart to Supabase.' });
    }
  });

  app.post('/api/v1/customers/:id/addresses', async (req, res) => {
    res.setHeader('Cache-Control', 'no-store');
    await refreshFromSupabaseIfNeeded(true);
    const { addresses: nextAddresses, savedAddress } = upsertCustomerAddress(db.addresses, req.params.id, {
      name: req.body.name || 'Customer',
      phone: req.body.phone || '',
      line1: req.body.line1 || '',
      line2: req.body.line2 || '',
      landmark: req.body.landmark || '',
      city: req.body.city || 'Madurai',
      state: req.body.state || 'Tamil Nadu',
      pincode: req.body.pincode || '625001',
      isDefault: Boolean(req.body.isDefault),
    });
    db.addresses = nextAddresses;
    await persistDbNow();
    res.json({ ok: true, address: savedAddress });
  });

  app.post('/api/v1/customers/:id/redeem', async (req, res) => {
    res.setHeader('Cache-Control', 'no-store');
    await refreshFromSupabaseIfNeeded(true);
    const customer = matchCustomerAccount(db.customers, { customerId: req.params.id });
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
    await persistDbNow();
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

  // ==================== ADMIN API (SERVER-SIDE RBAC) ====================

  app.get('/api/v1/admin/bootstrap', async (req, res) => {
    res.setHeader('Cache-Control', 'no-store');
    const forceFresh = req.query.fresh !== '0' && req.query.fresh !== 'false';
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
  app.get('/api/v1/admin/customers', requireRole('customers'), async (req, res) => {
    res.setHeader('Cache-Control', 'no-store');
    await refreshFromSupabaseIfNeeded(true);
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
    const forceFresh = req.query.fresh !== '0' && req.query.fresh !== 'false';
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
  app.patch('/api/v1/admin/orders/:id/status', requireRole('orders'), async (req, res) => {
    res.setHeader('Cache-Control', 'no-store');
    await refreshFromSupabaseIfNeeded(true);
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
    await persistDbNow();
    emitRealtime('order.status_changed', 'admin', order);
    emitRealtime('order.status_changed', `order:${order.orderNumber}`, order);
    res.json({ ok: true, order });
  });

  // Admin: Bulk Order Status Transition
  app.patch('/api/v1/admin/orders/bulk-status', requireRole('orders'), async (req, res) => {
    res.setHeader('Cache-Control', 'no-store');
    await refreshFromSupabaseIfNeeded(true);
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
    await persistDbNow();
    emitRealtime('order.status_changed', 'admin', { bulk: true, updatedCount });
    res.json({ ok: true, updatedCount });
  });

  // Admin: Manual Order Entry (Phone / WhatsApp)
  app.post('/api/v1/admin/orders/manual', requireRole('orders'), async (req, res) => {
    res.setHeader('Cache-Control', 'no-store');
    await refreshFromSupabaseIfNeeded(true);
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
      selectedShippingPaise: 0,
      pincode: addr.pincode,
      city: addr.city,
      isCod: false,
      stateCode: state || 'Tamil Nadu',
      roundOffTotal: db.settings.roundOffTotal,
    });

    const maxManualOrderSeq = db.orders.reduce((max, o) => {
      const m = String(o.orderNumber || '').match(/(\d+)$/);
      return m ? Math.max(max, Number(m[1])) : max;
    }, 1045);
    const orderSeq = maxManualOrderSeq + 1;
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
      status: 'confirmed',
      paymentStatus: 'none',
      paymentMethod: 'direct',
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
      courierName: 'Direct Mill / WhatsApp',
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
    if (sqlDb) {
      backupSqlDatabase(sqlDb, path.join(BACKUP_DIR, fname));
    }
    writeAudit(staff, 'CREATE_BACKUP', 'Backup', fname, '-', sqlDb ? 'SQL snapshot saved' : 'Supabase snapshot logged (serverless)', req);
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
    if (sqlDb) {
      try {
        saveAuraDatabaseToSql(sqlDb, db as PersistedAuraDatabase);
      } catch (e) {
        console.error('SQL mirror persist error:', e);
      }
    }
    res.json({
      ok: true,
      supabase: status,
      sqlTables: (await supabaseStorage.getTableStats()) || (sqlDb ? getSqlTableStats(sqlDb) : {}),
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

  const resolvePublicOrigin = (req: Request): string => {
    const configured = (process.env.APP_URL || '').trim();
    if (configured && /^https?:\/\//i.test(configured)) {
      return normalizeOrigin(configured);
    }
    const rawProto = String(req.headers['x-forwarded-proto'] || req.protocol || 'https')
      .split(',')[0]
      .trim();
    const proto = rawProto === 'http' || rawProto === 'https' ? rawProto : 'https';
    const rawHost = String(req.headers['x-forwarded-host'] || req.headers.host || `localhost:${PORT}`)
      .split(',')[0]
      .trim()
      .replace(/[^a-zA-Z0-9.:-]/g, '');
    return normalizeOrigin(`${proto}://${rawHost || `localhost:${PORT}`}`);
  };

  app.get('/robots.txt', (req, res) => {
    res.setHeader('Content-Type', 'text/plain; charset=utf-8');
    res.setHeader('Cache-Control', 'public, max-age=3600');
    res.send(buildRobotsTxt(resolvePublicOrigin(req)));
  });

  app.get('/sitemap.xml', (req, res) => {
    res.setHeader('Content-Type', 'application/xml; charset=utf-8');
    res.setHeader('Cache-Control', 'public, max-age=1800');
    res.send(buildSitemapXml(resolvePublicOrigin(req), db.products));
  });

  app.get('/llms.txt', (req, res) => {
    res.setHeader('Content-Type', 'text/plain; charset=utf-8');
    res.setHeader('Cache-Control', 'public, max-age=1800');
    res.send(buildLlmsTxt(resolvePublicOrigin(req), db.products, db.settings, false));
  });

  app.get('/llms-full.txt', (req, res) => {
    res.setHeader('Content-Type', 'text/plain; charset=utf-8');
    res.setHeader('Cache-Control', 'public, max-age=1800');
    res.send(buildLlmsTxt(resolvePublicOrigin(req), db.products, db.settings, true));
  });

  // Guard unknown /api/* endpoints inside createApiApp so BOTH Vercel serverless & standalone Node return JSON 404
  app.all('/api/*', (_req, res) => {
    res.setHeader('Cache-Control', 'no-store');
    res.status(404).json({ code: 'API_ROUTE_NOT_FOUND', message: 'API route not found.' });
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
      } else {
        socket.destroy();
      }
    } catch {
      socket.destroy();
    }
  });

  wss.on('connection', async (ws, req) => {
    const url = new URL(req.url || '/', `http://localhost:${PORT}`);
    const lastEventId = Number(url.searchParams.get('lastEventId') || 0);
    const roomParam = url.searchParams.get('rooms') || 'public';
    const requestedRooms = roomParam.split(',').map((r) => r.trim()).filter(Boolean);

    // Verify active single-instance admin session before permitting 'admin' or 'all' WS rooms
    let isVerifiedAdminWs = false;
    let verifiedCustomerId: string | null = null;
    const cookies = parseCookieHeader(req.headers.cookie);

    if (requestedRooms.includes('admin') || requestedRooms.includes('all')) {
      try {
        const cookieTok = String(cookies[ADMIN_SESSION_COOKIE_NAME] || '').trim();
        if (cookieTok.length >= 16) {
          const rec = await supabaseStorage.getAdminAuthRecord();
          if (
            rec &&
            rec.activeSessionTokenHash &&
            !isAdminSessionExpired(rec.activeSessionExpiresAt) &&
            rec.activeSessionTokenHash === hashSessionToken(cookieTok)
          ) {
            isVerifiedAdminWs = true;
          }
        }
      } catch {
        isVerifiedAdminWs = false;
      }
    }

    // Verify customer session cookie or token query param before permitting private customer:<id> rooms
    try {
      const custToken = String(cookies[SESSION_COOKIE_NAME] || url.searchParams.get('sessionToken') || '').trim();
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
      if (r === 'admin' || r === 'all') return isVerifiedAdminWs;
      if (r.startsWith('customer:')) {
        return isVerifiedAdminWs || (verifiedCustomerId !== null && r === `customer:${verifiedCustomerId}`);
      }
      return r === 'public';
    });
    if (grantedRooms.length === 0) grantedRooms.push('public');

    const meta: ClientMeta = {
      ws,
      rooms: new Set(grantedRooms),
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
          parsed.rooms.forEach((r: string) => {
            if ((r === 'admin' || r === 'all') && !isVerifiedAdminWs) return;
            if (r.startsWith('customer:') && !isVerifiedAdminWs && r !== `customer:${verifiedCustomerId || ''}`) return;
            meta.rooms.add(r);
          });
        } else if (parsed.type === 'ping') {
          if (ws.readyState === WebSocket.OPEN) {
            ws.send(JSON.stringify({ type: 'pong', ts: Date.now() }));
          }
        }
      } catch {
        // ignore invalid frames
      }
    });

    ws.on('close', () => clients.delete(meta));
    ws.on('error', () => clients.delete(meta));
  });

  // Keep WebSocket connections alive through Cloud Run / reverse-proxy idle timeouts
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
  }, 25000);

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

  const resolvePublicOrigin = (req: Request): string => {
    const configured = (process.env.APP_URL || '').trim();
    if (configured && /^https?:\/\//i.test(configured)) {
      return normalizeOrigin(configured);
    }
    const rawProto = String(req.headers['x-forwarded-proto'] || req.protocol || 'https')
      .split(',')[0]
      .trim();
    const proto = rawProto === 'http' || rawProto === 'https' ? rawProto : 'https';
    const rawHost = String(req.headers['x-forwarded-host'] || req.headers.host || `localhost:${PORT}`)
      .split(',')[0]
      .trim()
      .replace(/[^a-zA-Z0-9.:-]/g, '');
    return normalizeOrigin(`${proto}://${rawHost || `localhost:${PORT}`}`);
  };

  // Vite middleware in development, static dist in production
  if (process.env.NODE_ENV === 'production') {
    const distDir = path.resolve(process.cwd(), 'dist');
    const distIndexPath = path.join(distDir, 'index.html');
    const cachedDistIndexHtml = fs.existsSync(distIndexPath)
      ? fs.readFileSync(distIndexPath, 'utf-8')
      : null;
    app.use(
      express.static(distDir, {
        index: false,
        setHeaders: (res, filePath) => {
          if (
            filePath.endsWith('index.html') ||
            filePath.endsWith('sw.js') ||
            filePath.endsWith('registerSW.js') ||
            filePath.endsWith('manifest.webmanifest')
          ) {
            res.setHeader('Cache-Control', 'no-store, no-cache, must-revalidate');
          }
        },
      })
    );
    app.get('*', (req, res) => {
      res.setHeader('Cache-Control', 'no-store, no-cache, must-revalidate');
      if (cachedDistIndexHtml) {
        const canonical = resolveCanonicalUrl(resolvePublicOrigin(req), req.path || '/');
        const safeCanonical = canonical.replace(/"/g, '&quot;');
        const hydratedHtml = cachedDistIndexHtml
          .replace(
            /<link rel="canonical" href="[^"]*"\s*\/?>/i,
            `<link rel="canonical" href="${safeCanonical}" />`
          )
          .replace(
            /<meta property="og:url" content="[^"]*"\s*\/?>/i,
            `<meta property="og:url" content="${safeCanonical}" />`
          );
        res.setHeader('Content-Type', 'text/html; charset=utf-8');
        res.send(hydratedHtml);
        return;
      }
      res.sendFile(distIndexPath);
    });
    server.listen(PORT, '0.0.0.0', () => {
      console.log(`Aura Chekku Oil Mill server running at http://localhost:${PORT}`);
    });
  } else {
    // Bind port 3000 immediately so container startup probes never time out while Vite initializes
    server.on('error', (err) => {
      console.error('[Server] Listen error:', err);
    });
    server.listen(PORT, '0.0.0.0', () => {
      console.log(`Aura Chekku Oil Mill server running at http://localhost:${PORT}`);
    });

    let activeViteServer: { close: () => Promise<void> } | null = null;
    const vitePromise = import('vite').then(({ createServer: createViteServer }) =>
      createViteServer({
        server: {
          middlewareMode: true,
          allowedHosts: true,
          hmr: false,
          ws: false,
          watch: null,
        },
        appType: 'spa',
      })
    );
    vitePromise
      .then((vite) => {
        activeViteServer = vite;
      })
      .catch((err) => {
        console.error('[Vite] Failed to initialize dev middleware:', err);
      });

    app.use(async (req, res, next) => {
      try {
        const vite = await vitePromise;
        vite.middlewares(req, res, next);
      } catch (err) {
        next(err);
      }
    });

    // Cleanly close Vite middleware on shutdown before exiting
    const closeVite = () => {
      try {
        void activeViteServer?.close();
      } catch {
        // ignore
      }
    };
    process.once('SIGTERM', closeVite);
    process.once('SIGINT', closeVite);
  }

  // Graceful shutdown so local SQLite mirror never corrupts or bloats WAL when dev server restarts
  const gracefulShutdown = () => {
    try {
      server.close();
    } catch {
      // ignore
    }
    try {
      sqlDb?.pragma('wal_checkpoint(TRUNCATE)');
      sqlDb?.close();
    } catch {
      // ignore
    }
    process.exit(0);
  };
  process.once('SIGTERM', gracefulShutdown);
  process.once('SIGINT', gracefulShutdown);
}

if (!IS_VERCEL && process.env.DISABLE_SERVER_AUTOSTART !== 'true') {
  startServer();
}
