import type { CartLineInput, Order } from './types.ts';

export const STORAGE_SYNC_KEYS = {
  snapshot: 'aura_sync_snapshot_v1',
  cart: 'aura_cart',
  coupon: 'aura_coupon',
  activeOrder: 'aura_active_order',
  customerOrders: 'aura_customer_orders',
  pendingCartSync: 'aura_pending_cart_sync',
  customer: 'aura_customer',
  guestId: 'aura_guest_id',
  sessionToken: 'aura_session_token',
} as const;

export interface StorageLike {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
  removeItem(key: string): void;
}

export interface PersistentSyncSnapshot {
  version: 1;
  cart: CartLineInput[];
  appliedCoupon: string;
  activeOrder: Order | null;
  activeOrderNumber: string | null;
  orders: Order[];
  pendingCartSync: boolean;
  lastLocalWriteAt: number;
  lastSupabaseSyncAt: string | null;
}

export interface RemoteSupabaseSessionState {
  authenticated: boolean;
  cartLines: CartLineInput[];
  appliedCoupon: string;
  orders: Order[];
  trackedGuestOrder?: Order | null;
  syncedAt: string;
}

export interface ReconciledSyncResult {
  cart: CartLineInput[];
  appliedCoupon: string;
  orders: Order[];
  activeOrder: Order | null;
  activeOrderNumber: string | null;
  shouldPushCartToSupabase: boolean;
  pendingCartSync: boolean;
  lastSupabaseSyncAt: string;
}

const TERMINAL_ORDER_STATUSES = new Set(['delivered', 'cancelled', 'rto']);

function normalizeCartLines(raw: unknown): CartLineInput[] {
  if (!Array.isArray(raw)) return [];
  const out: CartLineInput[] = [];
  for (const item of raw) {
    if (!item || typeof item !== 'object') continue;
    const rec = item as Record<string, unknown>;
    const productId = typeof rec.productId === 'string' ? rec.productId.trim() : '';
    const variantId = typeof rec.variantId === 'string' ? rec.variantId.trim() : '';
    const qty = Math.max(0, Math.floor(Number(rec.qty || 0)));
    if (!productId || !variantId || qty <= 0) continue;
    const subscribeDays = rec.subscribeDays === 15 || rec.subscribeDays === 30 ? rec.subscribeDays : undefined;
    out.push({ productId, variantId, qty, subscribeDays });
  }
  return out;
}

function normalizeOrders(raw: unknown): Order[] {
  if (!Array.isArray(raw)) return [];
  const byId = new Map<string, Order>();
  for (const item of raw) {
    if (!item || typeof item !== 'object') continue;
    const ord = item as Order;
    if (typeof ord.id === 'string' && ord.id && typeof ord.orderNumber === 'string' && ord.orderNumber) {
      byId.set(ord.id, ord);
    }
  }
  return Array.from(byId.values())
    .sort((a, b) => Date.parse(b.placedAt || '') - Date.parse(a.placedAt || ''))
    .slice(0, 50);
}

export function selectActiveOrder(orders: Order[], preferred?: Order | null): Order | null {
  const normalized = normalizeOrders(orders);
  if (preferred) {
    const refreshedMatch = normalized.find(
      (o) => o.id === preferred.id || o.orderNumber === preferred.orderNumber
    );
    if (refreshedMatch) {
      return refreshedMatch;
    }
  }
  const activeInProgress = normalized.find((o) => !TERMINAL_ORDER_STATUSES.has(String(o.status || '').toLowerCase()));
  if (activeInProgress) return activeInProgress;
  if (normalized.length > 0) return normalized[0];
  return preferred || null;
}

export function readLocalSyncSnapshot(storage: StorageLike | null | undefined): PersistentSyncSnapshot {
  const empty: PersistentSyncSnapshot = {
    version: 1,
    cart: [],
    appliedCoupon: '',
    activeOrder: null,
    activeOrderNumber: null,
    orders: [],
    pendingCartSync: false,
    lastLocalWriteAt: 0,
    lastSupabaseSyncAt: null,
  };
  if (!storage) return empty;

  try {
    const rawSnapshot = storage.getItem(STORAGE_SYNC_KEYS.snapshot);
    if (rawSnapshot) {
      const parsed = JSON.parse(rawSnapshot) as Partial<PersistentSyncSnapshot>;
      const cart = normalizeCartLines(parsed.cart);
      const orders = normalizeOrders(parsed.orders);
      const activeOrder = selectActiveOrder(orders, parsed.activeOrder || null);
      return {
        version: 1,
        cart,
        appliedCoupon: typeof parsed.appliedCoupon === 'string' ? parsed.appliedCoupon.trim().toUpperCase() : '',
        activeOrder,
        activeOrderNumber:
          activeOrder?.orderNumber ||
          (typeof parsed.activeOrderNumber === 'string' && parsed.activeOrderNumber ? parsed.activeOrderNumber : null),
        orders,
        pendingCartSync: Boolean(parsed.pendingCartSync),
        lastLocalWriteAt: Number(parsed.lastLocalWriteAt || 0),
        lastSupabaseSyncAt: typeof parsed.lastSupabaseSyncAt === 'string' ? parsed.lastSupabaseSyncAt : null,
      };
    }
  } catch {
    // Fall through to legacy keys
  }

  let cart: CartLineInput[] = [];
  let orders: Order[] = [];
  let activeOrder: Order | null = null;
  let appliedCoupon = '';
  let pendingCartSync = false;

  try {
    const rawCart = storage.getItem(STORAGE_SYNC_KEYS.cart);
    if (rawCart) cart = normalizeCartLines(JSON.parse(rawCart));
  } catch {
    // ignore corrupt JSON
  }
  try {
    const rawOrders = storage.getItem(STORAGE_SYNC_KEYS.customerOrders);
    if (rawOrders) orders = normalizeOrders(JSON.parse(rawOrders));
  } catch {
    // ignore corrupt JSON
  }
  try {
    const rawActive = storage.getItem(STORAGE_SYNC_KEYS.activeOrder);
    if (rawActive) activeOrder = JSON.parse(rawActive) as Order;
  } catch {
    // ignore corrupt JSON
  }
  try {
    appliedCoupon = (storage.getItem(STORAGE_SYNC_KEYS.coupon) || '').trim().toUpperCase();
    pendingCartSync = storage.getItem(STORAGE_SYNC_KEYS.pendingCartSync) === '1';
  } catch {
    // ignore
  }

  const resolvedActive = selectActiveOrder(orders, activeOrder);
  return {
    version: 1,
    cart,
    appliedCoupon,
    activeOrder: resolvedActive,
    activeOrderNumber: resolvedActive?.orderNumber || null,
    orders,
    pendingCartSync,
    lastLocalWriteAt: 0,
    lastSupabaseSyncAt: null,
  };
}

export function writeLocalSyncSnapshot(
  storage: StorageLike | null | undefined,
  snapshot: PersistentSyncSnapshot
): void {
  if (!storage) return;
  const cleanSnapshot: PersistentSyncSnapshot = {
    version: 1,
    cart: normalizeCartLines(snapshot.cart),
    appliedCoupon: snapshot.appliedCoupon.trim().toUpperCase(),
    activeOrder: snapshot.activeOrder || null,
    activeOrderNumber: snapshot.activeOrder?.orderNumber || snapshot.activeOrderNumber || null,
    orders: normalizeOrders(snapshot.orders),
    pendingCartSync: Boolean(snapshot.pendingCartSync),
    lastLocalWriteAt: Number(snapshot.lastLocalWriteAt || Date.now()),
    lastSupabaseSyncAt: snapshot.lastSupabaseSyncAt || null,
  };

  try {
    storage.setItem(STORAGE_SYNC_KEYS.snapshot, JSON.stringify(cleanSnapshot));
    storage.setItem(STORAGE_SYNC_KEYS.cart, JSON.stringify(cleanSnapshot.cart));
    if (cleanSnapshot.appliedCoupon) {
      storage.setItem(STORAGE_SYNC_KEYS.coupon, cleanSnapshot.appliedCoupon);
    } else {
      storage.removeItem(STORAGE_SYNC_KEYS.coupon);
    }
    if (cleanSnapshot.activeOrder) {
      storage.setItem(STORAGE_SYNC_KEYS.activeOrder, JSON.stringify(cleanSnapshot.activeOrder));
    } else {
      storage.removeItem(STORAGE_SYNC_KEYS.activeOrder);
    }
    if (cleanSnapshot.orders.length > 0) {
      storage.setItem(STORAGE_SYNC_KEYS.customerOrders, JSON.stringify(cleanSnapshot.orders));
    } else {
      storage.removeItem(STORAGE_SYNC_KEYS.customerOrders);
    }
    if (cleanSnapshot.pendingCartSync) {
      storage.setItem(STORAGE_SYNC_KEYS.pendingCartSync, '1');
    } else {
      storage.removeItem(STORAGE_SYNC_KEYS.pendingCartSync);
    }
  } catch {
    // Ignore quota or private-mode errors
  }
}

export function clearLocalSyncSnapshot(storage: StorageLike | null | undefined): void {
  if (!storage) return;
  try {
    storage.removeItem(STORAGE_SYNC_KEYS.snapshot);
    storage.removeItem(STORAGE_SYNC_KEYS.cart);
    storage.removeItem(STORAGE_SYNC_KEYS.coupon);
    storage.removeItem(STORAGE_SYNC_KEYS.activeOrder);
    storage.removeItem(STORAGE_SYNC_KEYS.customerOrders);
    storage.removeItem(STORAGE_SYNC_KEYS.pendingCartSync);
  } catch {
    // ignore
  }
}

/**
 * Reconciles cached localStorage state against live Supabase session data.
 * - Preserves offline-queued cart mutations (pendingCartSync=true) so they flush to Supabase.
 * - Otherwise rehydrates authoritative cart & active order state directly from Supabase.
 */
export function reconcileLocalAndSupabaseState(
  local: PersistentSyncSnapshot,
  remote: RemoteSupabaseSessionState
): ReconciledSyncResult {
  const remoteCart = normalizeCartLines(remote.cartLines);
  const remoteCoupon = (remote.appliedCoupon || '').trim().toUpperCase();
  const shouldPushCartToSupabase = Boolean(local.pendingCartSync);

  const effectiveCart = shouldPushCartToSupabase ? normalizeCartLines(local.cart) : remoteCart;
  const effectiveCoupon = shouldPushCartToSupabase ? local.appliedCoupon.trim().toUpperCase() : remoteCoupon;

  const remoteOrders = normalizeOrders(remote.orders);
  const mergedOrdersMap = new Map<string, Order>();

  if (remote.authenticated) {
    for (const o of remoteOrders) mergedOrdersMap.set(o.id, o);
  } else if (remote.trackedGuestOrder) {
    mergedOrdersMap.set(remote.trackedGuestOrder.id, remote.trackedGuestOrder);
  }

  const effectiveOrders = Array.from(mergedOrdersMap.values()).sort(
    (a, b) => Date.parse(b.placedAt || '') - Date.parse(a.placedAt || '')
  );

  const preferredOrder = remote.authenticated
    ? local.activeOrder
    : remote.trackedGuestOrder || null;

  const activeOrder = selectActiveOrder(effectiveOrders, preferredOrder);

  return {
    cart: effectiveCart,
    appliedCoupon: effectiveCoupon,
    orders: effectiveOrders,
    activeOrder,
    activeOrderNumber: activeOrder?.orderNumber || null,
    shouldPushCartToSupabase,
    pendingCartSync: shouldPushCartToSupabase,
    lastSupabaseSyncAt: remote.syncedAt,
  };
}
