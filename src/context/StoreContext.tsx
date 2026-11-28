import React, { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';
import type {
  Address,
  Batch,
  BlogPost,
  CartLineInput,
  Customer,
  Language,
  Order,
  Poll,
  Product,
  Review,
  ShippingRule,
  SiteConfig,
} from '../shared/types';
import { translations, type TranslationKeys } from '../shared/translations';
import type { FlyingBottleItem } from '../components/SignatureAnimations';
import type { ToastMessage } from '../components/UI';
import { normalizeIndianPhone } from '../shared/businessRules';
import {
  STORAGE_SYNC_KEYS,
  clearLocalSyncSnapshot,
  readLocalSyncSnapshot,
  reconcileLocalAndSupabaseState,
  selectActiveOrder,
  writeLocalSyncSnapshot,
} from '../shared/stateSync';
import {
  computeReconnectDelayMs,
  parseApiJsonResponse,
  shouldUseWebSocket,
} from '../shared/liveSync';
import { onAuthStateChanged, type User as FirebaseUser } from 'firebase/auth';
import {
  auth,
  confirmFirebasePhoneOtp,
  hasActiveFirebasePhoneConfirmation,
  isVerifiedFirebaseUser,
  sendFirebaseResetEmail,
  signInFirebaseEmail,
  signInWithGooglePopup,
  signOutFirebase,
  signUpFirebaseEmail,
  startFirebasePhoneOtp,
  subscribeToUserRealtimeFirestore,
  syncOrderToFirestore,
  syncUserAddressesToFirestore,
  syncUserCartToFirestore,
  syncUserProfileToFirestore,
} from '../firebase';
import {
  buildCartSignature,
  isFirebaseProviderUnavailableError,
  mapFirebaseAuthErrorMessage,
} from '../shared/firebaseAuthSync';

export interface StoreSettingsPublic {
  businessName: string;
  legalName: string;
  gstin: string;
  fssaiNumber: string;
  supportPhone: string;
  supportWhatsapp: string;
  supportEmail: string;
  address: string;
  grievanceOfficer: string;
  pointsPer10Rupees?: number;
  pointValuePaise?: number;
}

export interface ConfirmedOrderPayload {
  order: Order;
  customer?: Customer | null;
  addresses?: Address[];
  sessionToken?: string;
}

interface StoreContextValue {
  lang: Language;
  setLang: (l: Language) => void;
  t: TranslationKeys;
  reducedMotion: boolean;
  setReducedMotion: (v: boolean) => void;
  loading: boolean;
  error: string | null;
  refreshStore: () => Promise<void>;
  products: Product[];
  siteConfig: SiteConfig | null;
  reviews: Review[];
  poll: Poll | null;
  setPoll: React.Dispatch<React.SetStateAction<Poll | null>>;
  blogPosts: BlogPost[];
  batches: Batch[];
  settings: StoreSettingsPublic | null;
  shippingRule: ShippingRule | null;
  cart: CartLineInput[];
  addToCart: (productId: string, variantId: string, qty?: number, subscribeDays?: 15 | 30, rect?: DOMRect) => void;
  updateCartQty: (variantId: string, qty: number) => void;
  removeFromCart: (variantId: string) => void;
  clearCart: (skipServerSync?: boolean) => void;
  appliedCoupon: string;
  setAppliedCoupon: (code: string) => void;
  customer: Customer | null;
  setCustomer: React.Dispatch<React.SetStateAction<Customer | null>>;
  authReady: boolean;
  authFetch: (url: string, init?: RequestInit) => Promise<Response>;
  signInWithGoogle: () => Promise<Customer>;
  signInWithEmail: (email: string, password: string) => Promise<Customer>;
  signUpWithEmail: (params: { email: string; password: string; name: string; phone?: string }) => Promise<Customer>;
  resetPassword: (email: string, newPassword: string) => Promise<string>;
  sendPhoneOtp: (rawPhone: string) => Promise<{ e164Phone: string; verificationCode?: string; provider?: 'firebase' | 'supabase' }>;
  verifyPhoneOtp: (e164Phone: string, otpCode: string, name?: string) => Promise<Customer>;
  signOutCustomer: () => Promise<void>;
  refreshCustomerAccount: () => Promise<void>;
  recordConfirmedOrder: (payload: ConfirmedOrderPayload) => void;
  realtimeSyncMode: 'firebase+ws' | 'ws' | 'offline';
  customerOrders: Order[];
  setCustomerOrders: React.Dispatch<React.SetStateAction<Order[]>>;
  deliveryPincode: string;
  setDeliveryPincode: (pin: string) => void;
  loginGateOpen: boolean;
  setLoginGateOpen: (v: boolean) => void;
  addresses: Address[];
  setAddresses: React.Dispatch<React.SetStateAction<Address[]>>;
  wishlist: string[];
  toggleWishlist: (productId: string) => void;
  recentlyViewed: string[];
  markViewed: (productId: string) => void;
  cartDrawerOpen: boolean;
  setCartDrawerOpen: (v: boolean) => void;
  searchOpen: boolean;
  setSearchOpen: (v: boolean) => void;
  quickViewProduct: Product | null;
  setQuickViewProduct: (p: Product | null) => void;
  toasts: ToastMessage[];
  pushToast: (type: ToastMessage['type'], message: string, actionLabel?: string, onAction?: () => void) => void;
  dismissToast: (id: string) => void;
  flyingBottles: FlyingBottleItem[];
  isOnline: boolean;
  lastOrderPlaced: Order | null;
  setLastOrderPlaced: (o: Order | null) => void;
  activeOrder: Order | null;
  syncStatus: 'idle' | 'syncing' | 'synced' | 'offline';
  lastSyncedAt: string | null;
  rehydrateFromSupabase: () => Promise<void>;
  currentPath: string;
  navigate: (to: string) => void;
  wsConnected: boolean;
}

const StoreContext = createContext<StoreContextValue | null>(null);

function safeReadStorage(key: string): string | null {
  try {
    return typeof window !== 'undefined' ? localStorage.getItem(key) : null;
  } catch {
    return null;
  }
}

function safeWriteStorage(key: string, value: string | null): void {
  try {
    if (typeof window === 'undefined') return;
    if (value === null) localStorage.removeItem(key);
    else localStorage.setItem(key, value);
  } catch {
    // ignore storage quota / private mode issues
  }
}

function getOrCreateClientGuestId(): string {
  const existing = safeReadStorage('aura_guest_id');
  if (existing && existing.length >= 8) return existing;
  let generated = '';
  try {
    if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
      generated = crypto.randomUUID().replace(/-/g, '');
    }
  } catch {
    // fallback below
  }
  if (!generated) {
    generated = `gst_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 12)}`;
  }
  safeWriteStorage('aura_guest_id', generated);
  return generated;
}

export const StoreProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [currentPath, setCurrentPath] = useState<string>(() =>
    typeof window !== 'undefined' ? window.location.pathname || '/' : '/'
  );
  const [lang, setLangState] = useState<Language>(() => (safeReadStorage('aura_lang') as Language) || 'en');
  const [reducedMotion, setReducedMotion] = useState<boolean>(() => safeReadStorage('aura_reduced_motion') === 'true');

  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [products, setProducts] = useState<Product[]>([]);
  const [siteConfig, setSiteConfig] = useState<SiteConfig | null>(null);
  const [reviews, setReviews] = useState<Review[]>([]);
  const [poll, setPoll] = useState<Poll | null>(null);
  const [blogPosts, setBlogPosts] = useState<BlogPost[]>([]);
  const [batches, setBatches] = useState<Batch[]>([]);
  const [settings, setSettings] = useState<StoreSettingsPublic | null>(null);
  const [shippingRule, setShippingRule] = useState<ShippingRule | null>(null);

  const browserStorage = typeof window !== 'undefined' ? window.localStorage : null;
  const initialSyncSnapshot = useMemo(() => readLocalSyncSnapshot(browserStorage), []);

  const guestIdRef = useRef<string>(getOrCreateClientGuestId());
  const sessionTokenRef = useRef<string>(safeReadStorage('aura_session_token') || '');
  const pendingCartSyncRef = useRef<boolean>(initialSyncSnapshot.pendingCartSync);
  const lastSupabaseSyncAtRef = useRef<string | null>(initialSyncSnapshot.lastSupabaseSyncAt);

  const [cart, setCart] = useState<CartLineInput[]>(() => initialSyncSnapshot.cart);
  const [appliedCoupon, setAppliedCouponState] = useState<string>(() => initialSyncSnapshot.appliedCoupon);
  const [customer, setCustomerState] = useState<Customer | null>(() => {
    try {
      const saved = safeReadStorage('aura_customer');
      return saved ? JSON.parse(saved) : null;
    } catch {
      return null;
    }
  });
  const [authReady, setAuthReady] = useState(false);
  const [serverOrders, setServerOrders] = useState<Order[]>([]);
  const [cachedLocalOrders, setCachedLocalOrders] = useState<Order[]>(() => initialSyncSnapshot.orders);
  const [syncStatus, setSyncStatus] = useState<'idle' | 'syncing' | 'synced' | 'offline'>('idle');
  const [lastSyncedAt, setLastSyncedAt] = useState<string | null>(() => initialSyncSnapshot.lastSupabaseSyncAt);

  const [deliveryPincode, setDeliveryPincodeState] = useState<string>(() => safeReadStorage('aura_delivery_pincode') || '625001');

  const setDeliveryPincode = useCallback((pin: string) => {
    const clean = pin.replace(/\D/g, '').slice(0, 6);
    setDeliveryPincodeState(clean);
    if (clean.length === 6) safeWriteStorage('aura_delivery_pincode', clean);
  }, []);

  const [loginGateOpen, setLoginGateOpen] = useState<boolean>(() => {
    if (typeof window === 'undefined') return false;
    const p = window.location.pathname;
    if (
      p.startsWith('/admin') ||
      p.startsWith('/login') ||
      p.startsWith('/order-success') ||
      p.startsWith('/track') ||
      p.startsWith('/checkout') ||
      window.location.search.includes('autostart=1')
    ) {
      return false;
    }
    try {
      if (localStorage.getItem('aura_customer') || localStorage.getItem('aura_session_token')) return false;
      return !sessionStorage.getItem('aura_login_gate_dismissed');
    } catch {
      return false;
    }
  });

  const [addresses, setAddresses] = useState<Address[]>([]);
  const [wishlist, setWishlist] = useState<string[]>(() => {
    try {
      const saved = safeReadStorage('aura_wishlist');
      return saved ? JSON.parse(saved) : ['prod-groundnut'];
    } catch {
      return [];
    }
  });
  const [recentlyViewed, setRecentlyViewed] = useState<string[]>([]);
  const [cartDrawerOpen, setCartDrawerOpen] = useState(false);
  const [searchOpen, setSearchOpen] = useState(false);
  const [quickViewProduct, setQuickViewProduct] = useState<Product | null>(null);
  const [toasts, setToasts] = useState<ToastMessage[]>([]);
  const [flyingBottles, setFlyingBottles] = useState<FlyingBottleItem[]>([]);
  const [isOnline, setIsOnline] = useState(typeof navigator !== 'undefined' ? navigator.onLine : true);
  const [lastOrderPlaced, setLastOrderPlacedState] = useState<Order | null>(() => initialSyncSnapshot.activeOrder);
  const [wsConnected, setWsConnected] = useState(false);
  const [firebaseUser, setFirebaseUser] = useState<FirebaseUser | null>(null);
  const [firebaseAuthChecked, setFirebaseAuthChecked] = useState(false);
  const [firestoreLive, setFirestoreLive] = useState(false);
  const lastEventIdRef = useRef<number>(0);
  const cartRef = useRef<CartLineInput[]>(cart);
  const appliedCouponRef = useRef<string>(appliedCoupon);
  const cachedOrdersRef = useRef<Order[]>(cachedLocalOrders);
  const activeOrderRef = useRef<Order | null>(lastOrderPlaced);
  const localCartDirtySeqRef = useRef<number>(0);
  const firebaseUserRef = useRef<FirebaseUser | null>(null);
  const customerRef = useRef<Customer | null>(customer);
  const lastSyncedCartSigRef = useRef<string>(buildCartSignature(cart, appliedCoupon));

  useEffect(() => {
    firebaseUserRef.current = firebaseUser;
  }, [firebaseUser]);

  useEffect(() => {
    customerRef.current = customer;
  }, [customer]);

  useEffect(() => {
    cartRef.current = cart;
  }, [cart]);

  useEffect(() => {
    appliedCouponRef.current = appliedCoupon;
  }, [appliedCoupon]);

  useEffect(() => {
    cachedOrdersRef.current = cachedLocalOrders;
  }, [cachedLocalOrders]);

  useEffect(() => {
    activeOrderRef.current = lastOrderPlaced;
  }, [lastOrderPlaced]);

  const persistSnapshotToStorage = useCallback(
    (overrides: {
      cart?: CartLineInput[];
      appliedCoupon?: string;
      orders?: Order[];
      activeOrder?: Order | null;
      pendingCartSync?: boolean;
      lastSupabaseSyncAt?: string | null;
    } = {}) => {
      if (typeof window === 'undefined') return;
      const nextCart = overrides.cart ?? cartRef.current;
      const nextCoupon = overrides.appliedCoupon ?? appliedCouponRef.current;
      const nextOrders = overrides.orders ?? cachedOrdersRef.current;
      const nextActive = overrides.activeOrder !== undefined ? overrides.activeOrder : activeOrderRef.current;
      const nextPending = overrides.pendingCartSync !== undefined ? overrides.pendingCartSync : pendingCartSyncRef.current;
      const nextSyncedAt = overrides.lastSupabaseSyncAt !== undefined ? overrides.lastSupabaseSyncAt : lastSupabaseSyncAtRef.current;

      pendingCartSyncRef.current = nextPending;
      lastSupabaseSyncAtRef.current = nextSyncedAt;

      writeLocalSyncSnapshot(window.localStorage, {
        version: 1,
        cart: nextCart,
        appliedCoupon: nextCoupon,
        activeOrder: nextActive,
        activeOrderNumber: nextActive?.orderNumber || null,
        orders: nextOrders,
        pendingCartSync: nextPending,
        lastLocalWriteAt: Date.now(),
        lastSupabaseSyncAt: nextSyncedAt,
      });
    },
    []
  );

  const setLastOrderPlaced = useCallback(
    (order: Order | null) => {
      activeOrderRef.current = order;
      setLastOrderPlacedState(order);
      persistSnapshotToStorage({ activeOrder: order });
    },
    [persistSnapshotToStorage]
  );

  const setCustomer: React.Dispatch<React.SetStateAction<Customer | null>> = useCallback(
    (updater) => {
      setCustomerState((prev) => {
        const next = typeof updater === 'function' ? updater(prev) : updater;
        if (next) {
          safeWriteStorage('aura_customer', JSON.stringify(next));
          if (next.pincode && next.pincode.length === 6) {
            safeWriteStorage('aura_delivery_pincode', next.pincode);
          }
        } else {
          safeWriteStorage('aura_customer', null);
        }
        return next;
      });
    },
    []
  );

  const authFetch = useCallback((url: string, init: RequestInit = {}): Promise<Response> => {
    const headers = new Headers(init.headers || {});
    if (!headers.has('Content-Type') && init.body) {
      headers.set('Content-Type', 'application/json');
    }
    if (guestIdRef.current) {
      headers.set('x-guest-id', guestIdRef.current);
    }
    if (sessionTokenRef.current && !headers.has('Authorization')) {
      headers.set('Authorization', `Bearer ${sessionTokenRef.current}`);
    }
    return fetch(url, {
      ...init,
      headers,
      credentials: 'include',
      cache: 'no-store',
    });
  }, []);

  const syncCartToSupabase = useCallback(
    (nextLines: CartLineInput[], nextCoupon: string) => {
      localCartDirtySeqRef.current += 1;
      cartRef.current = nextLines;
      appliedCouponRef.current = nextCoupon;
      persistSnapshotToStorage({
        cart: nextLines,
        appliedCoupon: nextCoupon,
        pendingCartSync: true,
      });
      setSyncStatus('syncing');

      const sig = buildCartSignature(nextLines, nextCoupon);
      lastSyncedCartSigRef.current = sig;

      // Mirror cart to real-time Firestore when a verified Firebase Auth user is signed in
      const fbUser = firebaseUserRef.current;
      const activeCust = customerRef.current;
      if (fbUser && activeCust && isVerifiedFirebaseUser(fbUser)) {
        void syncUserCartToFirestore(fbUser, activeCust.id, nextLines, nextCoupon).catch(() => {});
      }

      void authFetch('/api/v1/cart', {
        method: 'PUT',
        keepalive: true,
        body: JSON.stringify({
          lines: nextLines,
          appliedCoupon: nextCoupon,
        }),
      })
        .then(async (res) => {
          if (!res.ok) {
            setSyncStatus('offline');
            return;
          }
          const d = await res.json().catch(() => null);
          if (d?.guestId && typeof d.guestId === 'string') {
            guestIdRef.current = d.guestId;
            safeWriteStorage('aura_guest_id', d.guestId);
          }
          const syncedAt = new Date().toISOString();
          setLastSyncedAt(syncedAt);
          setSyncStatus('synced');
          persistSnapshotToStorage({
            cart: cartRef.current,
            appliedCoupon: appliedCouponRef.current,
            pendingCartSync: false,
            lastSupabaseSyncAt: syncedAt,
          });
        })
        .catch(() => {
          // Keep pendingCartSync=true in localStorage so reconnect / refresh flushes to Supabase
          setSyncStatus('offline');
        });
    },
    [authFetch, persistSnapshotToStorage]
  );

  const setAppliedCoupon = useCallback(
    (code: string) => {
      const clean = code.trim().toUpperCase();
      setAppliedCouponState(clean);
      syncCartToSupabase(cartRef.current, clean);
    },
    [syncCartToSupabase]
  );

  const navigate = useCallback((to: string) => {
    if (typeof window === 'undefined') return;
    if (window.location.pathname !== to) {
      window.history.pushState({}, '', to);
    }
    setCurrentPath(to);
    window.scrollTo({ top: 0, behavior: 'auto' });
  }, []);

  useEffect(() => {
    const onPop = () => setCurrentPath(window.location.pathname || '/');
    window.addEventListener('popstate', onPop);
    return () => window.removeEventListener('popstate', onPop);
  }, []);

  useEffect(() => {
    document.documentElement.lang = lang;
    safeWriteStorage('aura_lang', lang);
  }, [lang]);

  useEffect(() => {
    document.documentElement.classList.toggle('reduced-motion', reducedMotion);
    safeWriteStorage('aura_reduced_motion', String(reducedMotion));
  }, [reducedMotion]);

  useEffect(() => {
    if (customer) {
      if (customer.pincode && customer.pincode.length === 6) {
        setDeliveryPincode(customer.pincode);
      }
      setLoginGateOpen(false);
    }
  }, [customer, setDeliveryPincode]);

  useEffect(() => {
    safeWriteStorage('aura_wishlist', JSON.stringify(wishlist));
  }, [wishlist]);

  useEffect(() => {
    const up = () => setIsOnline(true);
    const down = () => setIsOnline(false);
    window.addEventListener('online', up);
    window.addEventListener('offline', down);
    return () => {
      window.removeEventListener('online', up);
      window.removeEventListener('offline', down);
    };
  }, []);

  const dismissToast = useCallback((id: string) => {
    setToasts((prev) => prev.filter((t) => t.id !== id));
  }, []);

  const pushToast = useCallback(
    (type: ToastMessage['type'], message: string, actionLabel?: string, onAction?: () => void) => {
      const id = `toast-${Date.now()}-${Math.random().toString(36).slice(2, 5)}`;
      setToasts((prev) => [...prev.slice(-3), { id, type, message, actionLabel, onAction }]);
      setTimeout(() => dismissToast(id), 4000);
    },
    [dismissToast]
  );

  const applyAuthSessionPayload = useCallback(
    (data: {
      guestId?: string;
      sessionToken?: string;
      customer?: Customer | null;
      addresses?: Address[];
      orders?: Order[];
      cart?: { lines?: CartLineInput[]; appliedCoupon?: string } | null;
    }) => {
      if (data.guestId) {
        guestIdRef.current = data.guestId;
        safeWriteStorage('aura_guest_id', data.guestId);
      }
      if (data.sessionToken) {
        sessionTokenRef.current = data.sessionToken;
        safeWriteStorage('aura_session_token', data.sessionToken);
      }
      if (data.customer) {
        setCustomer(data.customer);
        setLoginGateOpen(false);
        try {
          sessionStorage.setItem('aura_login_gate_dismissed', '1');
        } catch {
          // ignore
        }
      }
      if (Array.isArray(data.addresses)) {
        setAddresses(data.addresses);
      }
      if (Array.isArray(data.orders)) {
        const sliced = data.orders.slice(0, 50);
        setServerOrders(sliced);
        cachedOrdersRef.current = sliced;
        setCachedLocalOrders(sliced);
        const nextActive = selectActiveOrder(sliced, activeOrderRef.current);
        activeOrderRef.current = nextActive;
        setLastOrderPlacedState(nextActive);
      }
      if (data.cart && Array.isArray(data.cart.lines)) {
        cartRef.current = data.cart.lines;
        setCart(data.cart.lines);
        const nextCoupon = typeof data.cart.appliedCoupon === 'string' ? data.cart.appliedCoupon : '';
        appliedCouponRef.current = nextCoupon;
        setAppliedCouponState(nextCoupon);
      }
      const syncedAt = new Date().toISOString();
      setLastSyncedAt(syncedAt);
      setSyncStatus('synced');
      persistSnapshotToStorage({
        cart: cartRef.current,
        appliedCoupon: appliedCouponRef.current,
        orders: cachedOrdersRef.current,
        activeOrder: activeOrderRef.current,
        pendingCartSync: false,
        lastSupabaseSyncAt: syncedAt,
      });
    },
    [persistSnapshotToStorage, setCustomer]
  );

  // Persistent State Synchronization Layer: automatically rehydrates cart & active order state
  // from Supabase on app initialization, page refresh, reconnect, and tab visibility recovery.
  const hydrateSessionFromSupabase = useCallback(async () => {
    const startSeq = localCartDirtySeqRef.current;
    setSyncStatus('syncing');
    try {
      const localSnapshot =
        typeof window !== 'undefined'
          ? readLocalSyncSnapshot(window.localStorage)
          : {
              version: 1 as const,
              cart: cartRef.current,
              appliedCoupon: appliedCouponRef.current,
              activeOrder: activeOrderRef.current,
              activeOrderNumber: activeOrderRef.current?.orderNumber || null,
              orders: cachedOrdersRef.current,
              pendingCartSync: pendingCartSyncRef.current,
              lastLocalWriteAt: 0,
              lastSupabaseSyncAt: lastSupabaseSyncAtRef.current,
            };

      const res = await authFetch('/api/v1/session');
      const parsedSession = await parseApiJsonResponse<{
        ok?: boolean;
        authenticated?: boolean;
        guestId?: string;
        customer?: Customer | null;
        addresses?: Address[];
        orders?: Order[];
        cart?: { lines?: CartLineInput[]; appliedCoupon?: string } | null;
      }>(res);
      if (!parsedSession.ok || !parsedSession.data) {
        // Never wipe local customer/cart/orders on a transient proxy redirect or 5xx error
        setSyncStatus('offline');
        return;
      }
      const d = parsedSession.data;
      if (d?.guestId) {
        guestIdRef.current = d.guestId;
        safeWriteStorage('aura_guest_id', d.guestId);
      }

      // If guest has an active order stored locally, rehydrate its live status from Supabase
      let trackedGuestOrder: Order | null = null;
      if (!d?.authenticated && localSnapshot.activeOrderNumber) {
        try {
          const trackRes = await authFetch(
            `/api/v1/orders/${encodeURIComponent(localSnapshot.activeOrderNumber)}/track`
          );
          const parsedTrack = await parseApiJsonResponse<{ order?: Order }>(trackRes);
          if (parsedTrack.ok && parsedTrack.data?.order?.id) {
            trackedGuestOrder = parsedTrack.data.order;
          }
        } catch {
          // ignore tracking fetch error
        }
      }

      const syncedAt = new Date().toISOString();
      const reconciled = reconcileLocalAndSupabaseState(localSnapshot, {
        authenticated: Boolean(d?.authenticated && d.customer),
        cartLines: Array.isArray(d?.cart?.lines) ? d.cart.lines : [],
        appliedCoupon: typeof d?.cart?.appliedCoupon === 'string' ? d.cart.appliedCoupon : '',
        orders: Array.isArray(d?.orders) ? d.orders : [],
        trackedGuestOrder,
        syncedAt,
      });

      if (d?.authenticated && d.customer) {
        setCustomer(d.customer);
        setLoginGateOpen(false);
        if (Array.isArray(d.addresses)) setAddresses(d.addresses);
      } else {
        sessionTokenRef.current = '';
        safeWriteStorage('aura_session_token', null);
        setCustomer(null);
        setAddresses([]);
      }

      setServerOrders(reconciled.orders);
      cachedOrdersRef.current = reconciled.orders;
      setCachedLocalOrders(reconciled.orders);
      activeOrderRef.current = reconciled.activeOrder;
      setLastOrderPlacedState(reconciled.activeOrder);

      if (startSeq === localCartDirtySeqRef.current) {
        cartRef.current = reconciled.cart;
        setCart(reconciled.cart);
        appliedCouponRef.current = reconciled.appliedCoupon;
        setAppliedCouponState(reconciled.appliedCoupon);
      }

      // Flush offline-queued local cart edits to Supabase when connectivity returns
      let pendingAfterFlush = reconciled.pendingCartSync;
      if (reconciled.shouldPushCartToSupabase && startSeq === localCartDirtySeqRef.current) {
        const pushRes = await authFetch('/api/v1/cart', {
          method: 'PUT',
          keepalive: true,
          body: JSON.stringify({
            lines: reconciled.cart,
            appliedCoupon: reconciled.appliedCoupon,
          }),
        }).catch(() => null);
        if (pushRes?.ok) {
          pendingAfterFlush = false;
        }
      }

      setLastSyncedAt(syncedAt);
      setSyncStatus('synced');
      persistSnapshotToStorage({
        cart: cartRef.current,
        appliedCoupon: appliedCouponRef.current,
        orders: reconciled.orders,
        activeOrder: reconciled.activeOrder,
        pendingCartSync: pendingAfterFlush,
        lastSupabaseSyncAt: syncedAt,
      });
    } catch {
      // Keep locally cached snapshot if offline
      setSyncStatus('offline');
    } finally {
      setAuthReady(true);
    }
  }, [authFetch, persistSnapshotToStorage, setCustomer]);

  useEffect(() => {
    void hydrateSessionFromSupabase();
  }, [hydrateSessionFromSupabase]);

  // Automatic rehydration on reconnect, tab focus, and cross-tab localStorage updates
  useEffect(() => {
    const onOnline = () => {
      setIsOnline(true);
      void hydrateSessionFromSupabase();
    };
    const onVisibility = () => {
      if (document.visibilityState === 'visible') {
        void hydrateSessionFromSupabase();
      }
    };
    const onStorage = (evt: StorageEvent) => {
      if (evt.key !== STORAGE_SYNC_KEYS.snapshot || !evt.newValue) return;
      const updated = readLocalSyncSnapshot(window.localStorage);
      cartRef.current = updated.cart;
      setCart(updated.cart);
      appliedCouponRef.current = updated.appliedCoupon;
      setAppliedCouponState(updated.appliedCoupon);
      cachedOrdersRef.current = updated.orders;
      setCachedLocalOrders(updated.orders);
      activeOrderRef.current = updated.activeOrder;
      setLastOrderPlacedState(updated.activeOrder);
    };
    window.addEventListener('online', onOnline);
    document.addEventListener('visibilitychange', onVisibility);
    window.addEventListener('storage', onStorage);
    return () => {
      window.removeEventListener('online', onOnline);
      document.removeEventListener('visibilitychange', onVisibility);
      window.removeEventListener('storage', onStorage);
    };
  }, [hydrateSessionFromSupabase]);

  const refreshCustomerAccount = useCallback(async () => {
    await hydrateSessionFromSupabase();
  }, [hydrateSessionFromSupabase]);

  const recordConfirmedOrder = useCallback(
    (payload: ConfirmedOrderPayload) => {
      const { order, customer: nextCustomer, addresses: nextAddresses, sessionToken } = payload;
      if (sessionToken) {
        sessionTokenRef.current = sessionToken;
        safeWriteStorage('aura_session_token', sessionToken);
      }
      if (nextCustomer) {
        setCustomer(nextCustomer);
      }
      if (Array.isArray(nextAddresses)) {
        setAddresses(nextAddresses);
      }
      activeOrderRef.current = order;
      setLastOrderPlacedState(order);
      setServerOrders((prev) => [order, ...prev.filter((o) => o.id !== order.id)]);
      const nextOrders = [order, ...cachedOrdersRef.current.filter((o) => o.id !== order.id)].slice(0, 50);
      cachedOrdersRef.current = nextOrders;
      setCachedLocalOrders(nextOrders);
      // Checkout confirm already cleared customer & guest carts in Supabase — clear local state synchronously without firing a competing PUT
      localCartDirtySeqRef.current += 1;
      cartRef.current = [];
      appliedCouponRef.current = '';
      setCart([]);
      setAppliedCouponState('');
      const syncedAt = new Date().toISOString();
      setLastSyncedAt(syncedAt);
      setSyncStatus('synced');
      persistSnapshotToStorage({
        cart: [],
        appliedCoupon: '',
        orders: nextOrders,
        activeOrder: order,
        pendingCartSync: false,
        lastSupabaseSyncAt: syncedAt,
      });

      const fbUser = firebaseUserRef.current;
      if (fbUser && isVerifiedFirebaseUser(fbUser)) {
        const custForSync = nextCustomer || customerRef.current;
        if (custForSync) {
          void syncUserProfileToFirestore(fbUser, custForSync)
            .then(() => Promise.all([
              syncOrderToFirestore(fbUser, order),
              syncUserCartToFirestore(fbUser, custForSync.id, [], ''),
              Array.isArray(nextAddresses) && nextAddresses.length > 0
                ? syncUserAddressesToFirestore(fbUser, custForSync.id, nextAddresses)
                : Promise.resolve(),
            ]))
            .catch(() => {});
        }
      }
    },
    [persistSnapshotToStorage, setCustomer]
  );

  const customerOrders = useMemo(() => {
    const byId = new Map<string, Order>();
    for (const o of cachedLocalOrders) {
      if (
        !customer ||
        o.customerId === customer.id ||
        (customer.email && o.customerEmail?.toLowerCase() === customer.email.toLowerCase()) ||
        (customer.phone && o.customerPhone === customer.phone)
      ) {
        byId.set(o.id, o);
      }
    }
    for (const o of serverOrders) byId.set(o.id, o);
    if (lastOrderPlaced && (!customer || lastOrderPlaced.customerId === customer.id)) {
      byId.set(lastOrderPlaced.id, lastOrderPlaced);
    }
    return Array.from(byId.values()).sort(
      (a, b) => new Date(b.placedAt).getTime() - new Date(a.placedAt).getTime()
    );
  }, [cachedLocalOrders, serverOrders, lastOrderPlaced, customer]);

  const exchangeFirebaseTokenWithServer = useCallback(
    async (params: { idToken: string; user: FirebaseUser; name?: string; phone?: string }): Promise<Customer> => {
      const res = await authFetch('/api/v1/auth/firebase', {
        method: 'POST',
        body: JSON.stringify({
          idToken: params.idToken,
          name: params.name,
          phone: params.phone,
          localCart: cartRef.current,
          appliedCoupon: appliedCouponRef.current,
        }),
      });
      const d = await res.json().catch(() => ({}));
      if (!res.ok || !d.customer) {
        const msg = d.message || 'Unable to verify Firebase account on server.';
        pushToast('error', msg);
        throw new Error(msg);
      }
      setFirebaseUser(params.user);
      applyAuthSessionPayload(d);

      // Seed / mirror verified user profile, cart, and addresses to Firestore for live cross-device sync
      if (isVerifiedFirebaseUser(params.user)) {
        void syncUserProfileToFirestore(params.user, d.customer)
          .then(() =>
            Promise.all([
              syncUserCartToFirestore(
                params.user,
                d.customer.id,
                Array.isArray(d.cart?.lines) ? d.cart.lines : cartRef.current,
                typeof d.cart?.appliedCoupon === 'string' ? d.cart.appliedCoupon : appliedCouponRef.current
              ),
              Array.isArray(d.addresses) && d.addresses.length > 0
                ? syncUserAddressesToFirestore(params.user, d.customer.id, d.addresses)
                : Promise.resolve(),
            ])
          )
          .catch(() => {});
      }
      return d.customer as Customer;
    },
    [applyAuthSessionPayload, authFetch, pushToast]
  );

  // Listen to Firebase Auth state changes across page reloads
  useEffect(() => {
    const unsub = onAuthStateChanged(auth, (fbUser) => {
      setFirebaseUser(fbUser);
      setFirebaseAuthChecked(true);
      if (fbUser && !customerRef.current) {
        void fbUser
          .getIdToken()
          .then((idToken) => exchangeFirebaseTokenWithServer({ idToken, user: fbUser }))
          .catch(() => {});
      }
    });
    return () => unsub();
  }, [exchangeFirebaseTokenWithServer]);

  // Real-time Firestore onSnapshot subscriptions (ONLY attached when auth is ready & Firebase user is signed in)
  useEffect(() => {
    if (!authReady || !firebaseAuthChecked || !firebaseUser || !isVerifiedFirebaseUser(firebaseUser)) {
      setFirestoreLive(false);
      return;
    }
    setFirestoreLive(true);
    const unsub = subscribeToUserRealtimeFirestore(firebaseUser, {
      onProfile: (patch) => {
        setCustomer((prev) => {
          if (!prev) return prev;
          return {
            ...prev,
            ...(patch.name ? { name: patch.name } : {}),
            ...(patch.email ? { email: patch.email } : {}),
            ...(patch.phone ? { phone: patch.phone } : {}),
            ...(patch.city ? { city: patch.city } : {}),
            ...(patch.pincode ? { pincode: patch.pincode } : {}),
            ...(patch.photoURL ? { photoURL: patch.photoURL } : {}),
          };
        });
      },
      onCart: ({ lines, appliedCoupon: remoteCoupon }) => {
        const remoteSig = buildCartSignature(lines, remoteCoupon);
        if (remoteSig === lastSyncedCartSigRef.current) return;
        lastSyncedCartSigRef.current = remoteSig;
        cartRef.current = lines;
        appliedCouponRef.current = remoteCoupon;
        setCart(lines);
        setAppliedCouponState(remoteCoupon);
        persistSnapshotToStorage({ cart: lines, appliedCoupon: remoteCoupon, pendingCartSync: false });
      },
      onAddresses: (remoteAddresses) => {
        setAddresses(remoteAddresses);
      },
      onOrders: (remoteOrders) => {
        if (remoteOrders.length === 0) return;
        setServerOrders((prev) => {
          const map = new Map(prev.map((o) => [o.id, o]));
          let changed = false;
          for (const patch of remoteOrders) {
            if (!patch.id) continue;
            const existing = map.get(patch.id);
            if (existing && (existing.status !== patch.status || existing.paymentStatus !== patch.paymentStatus)) {
              map.set(patch.id, {
                ...existing,
                ...(patch.status ? { status: patch.status } : {}),
                ...(patch.paymentStatus ? { paymentStatus: patch.paymentStatus } : {}),
                ...(patch.courierName ? { courierName: patch.courierName } : {}),
              });
              changed = true;
            }
          }
          return changed ? Array.from(map.values()) : prev;
        });
      },
      onError: () => {
        setFirestoreLive(false);
      },
    });
    return () => {
      setFirestoreLive(false);
      unsub();
    };
  }, [authReady, firebaseAuthChecked, firebaseUser, persistSnapshotToStorage, setCustomer]);

  const signInWithGoogle = useCallback(async (): Promise<Customer> => {
    try {
      const { user, idToken } = await signInWithGooglePopup();
      const syncedCustomer = await exchangeFirebaseTokenWithServer({
        idToken,
        user,
        name: user.displayName || undefined,
      });
      pushToast('success', `Vanakkam ${syncedCustomer.name}! Signed in with Google (Live Sync enabled).`);
      return syncedCustomer;
    } catch (err) {
      const msg = mapFirebaseAuthErrorMessage(err, 'Google sign-in could not be completed.');
      pushToast('error', msg);
      throw new Error(msg);
    }
  }, [exchangeFirebaseTokenWithServer, pushToast]);

  const signInWithEmail = useCallback(
    async (email: string, password: string): Promise<Customer> => {
      // Try Firebase Email/Password first for unified real-time sync; fall back seamlessly to Supabase Auth
      try {
        const { user, idToken } = await signInFirebaseEmail(email, password);
        const syncedCustomer = await exchangeFirebaseTokenWithServer({ idToken, user });
        pushToast('success', `Welcome back, ${syncedCustomer.name}!`);
        return syncedCustomer;
      } catch (fbErr) {
        const fbCode =
          typeof fbErr === 'object' && fbErr && 'code' in fbErr ? String((fbErr as { code?: unknown }).code || '') : '';
        const shouldFallbackToSupabase =
          isFirebaseProviderUnavailableError(fbErr) ||
          fbCode === 'auth/user-not-found' ||
          fbCode === 'auth/invalid-credential' ||
          fbCode === 'auth/wrong-password';
        if (!shouldFallbackToSupabase) {
          const msg = mapFirebaseAuthErrorMessage(fbErr, 'Invalid email or password.');
          pushToast('error', msg);
          throw new Error(msg);
        }
      }

      const res = await authFetch('/api/v1/auth/signin', {
        method: 'POST',
        body: JSON.stringify({
          email,
          password,
          localCart: cartRef.current,
          appliedCoupon: appliedCouponRef.current,
        }),
      });
      const d = await res.json().catch(() => ({}));
      if (!res.ok || !d.customer) {
        const msg = d.message || 'Invalid email or password.';
        pushToast('error', msg);
        throw new Error(msg);
      }
      applyAuthSessionPayload(d);
      pushToast('success', `Welcome back, ${d.customer.name}!`);
      return d.customer as Customer;
    },
    [applyAuthSessionPayload, authFetch, exchangeFirebaseTokenWithServer, pushToast]
  );

  const signUpWithEmail = useCallback(
    async (params: { email: string; password: string; name: string; phone?: string }): Promise<Customer> => {
      // Try Firebase Email/Password sign-up first; fall back cleanly if provider not yet enabled in Firebase Console
      try {
        const { user, idToken } = await signUpFirebaseEmail({
          email: params.email,
          password: params.password,
          name: params.name,
        });
        const syncedCustomer = await exchangeFirebaseTokenWithServer({
          idToken,
          user,
          name: params.name,
          phone: params.phone,
        });
        pushToast('success', `Vanakkam ${syncedCustomer.name}! Account created (+50 Aura Drops added).`);
        return syncedCustomer;
      } catch (fbErr) {
        if (!isFirebaseProviderUnavailableError(fbErr)) {
          const msg = mapFirebaseAuthErrorMessage(fbErr, 'Unable to create account.');
          pushToast('error', msg);
          throw new Error(msg);
        }
      }

      const res = await authFetch('/api/v1/auth/signup', {
        method: 'POST',
        body: JSON.stringify({
          email: params.email,
          password: params.password,
          name: params.name,
          phone: params.phone,
          localCart: cartRef.current,
          appliedCoupon: appliedCouponRef.current,
        }),
      });
      const d = await res.json().catch(() => ({}));
      if (!res.ok || !d.customer) {
        const msg = d.message || 'Unable to create account.';
        pushToast('error', msg);
        throw new Error(msg);
      }
      applyAuthSessionPayload(d);
      pushToast('success', `Vanakkam ${d.customer.name}! Account created (+50 Aura Drops added).`);
      return d.customer as Customer;
    },
    [applyAuthSessionPayload, authFetch, exchangeFirebaseTokenWithServer, pushToast]
  );

  const resetPassword = useCallback(
    async (email: string, newPassword: string): Promise<string> => {
      // Also trigger Firebase reset email in background if account exists there
      void sendFirebaseResetEmail(email).catch(() => {});
      const res = await authFetch('/api/v1/auth/reset-password', {
        method: 'POST',
        body: JSON.stringify({ email, newPassword }),
      });
      const d = await res.json().catch(() => ({}));
      if (!res.ok) {
        const msg = d.message || 'Unable to reset password.';
        pushToast('error', msg);
        throw new Error(msg);
      }
      const msg = d.message || 'Password updated. You can now sign in.';
      pushToast('success', msg);
      return msg;
    },
    [authFetch, pushToast]
  );

  const sendPhoneOtp = useCallback(
    async (
      rawPhone: string
    ): Promise<{ e164Phone: string; verificationCode?: string; provider?: 'firebase' | 'supabase' }> => {
      const e164Phone = normalizeIndianPhone(rawPhone);
      if (!e164Phone) {
        const msg = 'Please enter a valid 10-digit Indian mobile number (+91).';
        pushToast('error', msg);
        throw new Error(msg);
      }

      // Try real Firebase Phone SMS OTP first; seamlessly fall back to verified server OTP if Phone Auth isn't enabled yet
      try {
        await startFirebasePhoneOtp(e164Phone);
        pushToast('info', `Real-time SMS OTP sent to ${e164Phone}`);
        return { e164Phone, provider: 'firebase' };
      } catch (fbErr) {
        if (!isFirebaseProviderUnavailableError(fbErr)) {
          // Fall back cleanly if invisible reCAPTCHA is blocked in embedded iframe
          console.info('[Auth] Falling back to server +91 OTP:', fbErr instanceof Error ? fbErr.message : fbErr);
        }
      }

      const res = await authFetch('/api/v1/auth/otp/send', {
        method: 'POST',
        body: JSON.stringify({ phone: e164Phone }),
      });
      const d = await res.json().catch(() => ({}));
      if (!res.ok) {
        const msg = d.message || 'Unable to send OTP.';
        pushToast('error', msg);
        throw new Error(msg);
      }
      pushToast('info', `Verification OTP generated for ${d.phone || e164Phone}`);
      return { e164Phone: d.phone || e164Phone, verificationCode: d.verificationCode, provider: 'supabase' };
    },
    [authFetch, pushToast]
  );

  const verifyPhoneOtp = useCallback(
    async (e164Phone: string, otpCode: string, name?: string): Promise<Customer> => {
      if (hasActiveFirebasePhoneConfirmation()) {
        try {
          const { user, idToken } = await confirmFirebasePhoneOtp(otpCode, name);
          const syncedCustomer = await exchangeFirebaseTokenWithServer({
            idToken,
            user,
            name,
            phone: e164Phone,
          });
          pushToast('success', `Mobile verified via SMS! Welcome, ${syncedCustomer.name}.`);
          return syncedCustomer;
        } catch (fbErr) {
          const msg = mapFirebaseAuthErrorMessage(fbErr, 'Invalid 6-digit verification code.');
          pushToast('error', msg);
          throw new Error(msg);
        }
      }

      const res = await authFetch('/api/v1/auth/otp/verify', {
        method: 'POST',
        body: JSON.stringify({
          phone: e164Phone,
          otp: otpCode,
          name,
          localCart: cartRef.current,
          appliedCoupon: appliedCouponRef.current,
        }),
      });
      const d = await res.json().catch(() => ({}));
      if (!res.ok || !d.customer) {
        const msg = d.message || 'Invalid verification code.';
        pushToast('error', msg);
        throw new Error(msg);
      }
      applyAuthSessionPayload(d);
      pushToast('success', `Mobile verified! Welcome, ${d.customer.name}.`);
      return d.customer as Customer;
    },
    [applyAuthSessionPayload, authFetch, exchangeFirebaseTokenWithServer, pushToast]
  );

  const signOutCustomer = useCallback(async () => {
    await Promise.all([
      signOutFirebase(),
      authFetch('/api/v1/auth/signout', { method: 'POST' }).catch(() => {}),
    ]);
    setFirebaseUser(null);
    setFirestoreLive(false);
    sessionTokenRef.current = '';
    safeWriteStorage('aura_session_token', null);
    setCustomer(null);
    setAddresses([]);
    setServerOrders([]);
    cachedOrdersRef.current = [];
    setCachedLocalOrders([]);
    activeOrderRef.current = null;
    setLastOrderPlacedState(null);
    cartRef.current = [];
    appliedCouponRef.current = '';
    pendingCartSyncRef.current = false;
    lastSyncedCartSigRef.current = buildCartSignature([], '');
    setCart([]);
    setAppliedCouponState('');
    if (typeof window !== 'undefined') {
      clearLocalSyncSnapshot(window.localStorage);
    }
    pushToast('info', 'Signed out of Aura Chekku Oil Mill.');
  }, [authFetch, pushToast, setCustomer]);

  const refreshStore = useCallback(async () => {
    try {
      setError(null);
      const res = await fetch('/api/v1/home', {
        credentials: 'include',
        cache: 'no-store',
      });
      const parsed = await parseApiJsonResponse<{
        products?: Product[];
        siteConfig?: SiteConfig;
        reviews?: Review[];
        poll?: Poll;
        blogPosts?: BlogPost[];
        batches?: Batch[];
        settings?: StoreSettingsPublic;
        shippingRule?: ShippingRule;
      }>(res);
      if (!parsed.ok || !parsed.data) {
        throw new Error(parsed.error || 'Failed to load store data');
      }
      const data = parsed.data;
      setProducts(data.products || []);
      if (data.siteConfig) setSiteConfig(data.siteConfig);
      if (data.reviews) setReviews(data.reviews);
      if (data.poll) setPoll(data.poll);
      if (data.blogPosts) setBlogPosts(data.blogPosts);
      if (data.batches) setBatches(data.batches);
      if (data.settings) setSettings(data.settings);
      if (data.shippingRule) setShippingRule(data.shippingRule);
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Unable to reach store server');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void refreshStore();
  }, [refreshStore]);

  // Real-time WebSocket connection ("100x Perfect Sync") with bounded exponential backoff & keepalive ping
  useEffect(() => {
    let ws: WebSocket | null = null;
    let reconnectTimer: ReturnType<typeof setTimeout> | null = null;
    let pingTimer: ReturnType<typeof setInterval> | null = null;
    let closed = false;
    let failedAttempts = 0;

    const clearPing = () => {
      if (pingTimer) {
        clearInterval(pingTimer);
        pingTimer = null;
      }
    };

    const safeClose = (socket: WebSocket | null) => {
      clearPing();
      if (!socket) return;
      if (socket.readyState === WebSocket.CONNECTING) {
        socket.onopen = () => {
          try {
            socket.close();
          } catch {
            // ignore
          }
        };
        socket.onerror = null;
        socket.onclose = null;
        socket.onmessage = null;
      } else if (socket.readyState === WebSocket.OPEN) {
        try {
          socket.close();
        } catch {
          // ignore
        }
      }
    };

    const connect = () => {
      if (closed) return;
      if (!shouldUseWebSocket(window.location.hostname)) return;
      const proto = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
      const activeCustId = customer?.id || '';
      const rooms = activeCustId ? `public,customer:${activeCustId}` : 'public';
      const tokenParam =
        activeCustId && sessionTokenRef.current
          ? `&sessionToken=${encodeURIComponent(sessionTokenRef.current)}`
          : '';
      const url = `${proto}//${window.location.host}/ws?rooms=${encodeURIComponent(rooms)}&lastEventId=${lastEventIdRef.current}${tokenParam}`;
      try {
        ws = new WebSocket(url);
      } catch {
        return;
      }
      ws.onopen = () => {
        if (closed) {
          safeClose(ws);
          return;
        }
        failedAttempts = 0;
        setWsConnected(true);
        clearPing();
        pingTimer = setInterval(() => {
          if (ws && ws.readyState === WebSocket.OPEN) {
            try {
              ws.send(JSON.stringify({ type: 'ping' }));
            } catch {
              // ignore
            }
          }
        }, 20000);
      };
      ws.onerror = () => {
        // swallow transient socket errors gracefully
      };
      ws.onclose = () => {
        clearPing();
        setWsConnected(false);
        if (!closed) {
          const delay = computeReconnectDelayMs(failedAttempts);
          failedAttempts += 1;
          reconnectTimer = setTimeout(connect, delay);
        }
      };
      ws.onmessage = (msg) => {
        try {
          const evt = JSON.parse(msg.data);
          if (evt.type === 'pong') return;
          if (evt.eventId) lastEventIdRef.current = Math.max(lastEventIdRef.current, evt.eventId);
          if (evt.type === 'promotion.changed') {
            setSiteConfig(evt.payload);
          } else if (evt.type === 'poll.updated') {
            setPoll(evt.payload);
          } else if (evt.type === 'stock.changed' || evt.type === 'price.changed') {
            void refreshStore();
          } else if (evt.type === 'cart.updated' && evt.payload && Array.isArray(evt.payload.lines)) {
            const remoteCoupon = typeof evt.payload.appliedCoupon === 'string' ? evt.payload.appliedCoupon : '';
            const remoteSig = buildCartSignature(evt.payload.lines, remoteCoupon);
            if (remoteSig !== lastSyncedCartSigRef.current) {
              lastSyncedCartSigRef.current = remoteSig;
              cartRef.current = evt.payload.lines;
              appliedCouponRef.current = remoteCoupon;
              setCart(evt.payload.lines);
              setAppliedCouponState(remoteCoupon);
              persistSnapshotToStorage({ cart: evt.payload.lines, appliedCoupon: remoteCoupon, pendingCartSync: false });
            }
          } else if (evt.type === 'customer.synced' && evt.payload?.customer) {
            setCustomer(evt.payload.customer);
          }
        } catch {
          // ignore
        }
      };
    };

    const onResume = () => {
      if (closed || !shouldUseWebSocket(window.location.hostname)) return;
      if (!ws || ws.readyState === WebSocket.CLOSED) {
        if (reconnectTimer) clearTimeout(reconnectTimer);
        failedAttempts = 0;
        connect();
      }
    };

    connect();
    window.addEventListener('online', onResume);
    return () => {
      closed = true;
      window.removeEventListener('online', onResume);
      if (reconnectTimer) clearTimeout(reconnectTimer);
      safeClose(ws);
    };
  }, [customer?.id, persistSnapshotToStorage, refreshStore, setCustomer]);

  const removeFromCart = useCallback(
    (variantId: string) => {
      const prev = cartRef.current;
      const removed = prev.find((i) => i.variantId === variantId);
      const next = prev.filter((i) => i.variantId !== variantId);
      setCart(next);
      syncCartToSupabase(next, appliedCouponRef.current);
      if (removed) {
        pushToast(
          'info',
          lang === 'ta' ? 'கூடையிலிருந்து நீக்கப்பட்டது' : 'Removed from cart',
          lang === 'ta' ? 'திரும்பப் பெறு' : 'Undo',
          () => {
            const restored = [...cartRef.current, removed];
            setCart(restored);
            syncCartToSupabase(restored, appliedCouponRef.current);
          }
        );
      }
    },
    [lang, pushToast, syncCartToSupabase]
  );

  const updateCartQty = useCallback(
    (variantId: string, qty: number) => {
      if (qty <= 0) {
        removeFromCart(variantId);
        return;
      }
      const next = cartRef.current.map((item) => (item.variantId === variantId ? { ...item, qty } : item));
      setCart(next);
      syncCartToSupabase(next, appliedCouponRef.current);
    },
    [removeFromCart, syncCartToSupabase]
  );

  const addToCart = useCallback(
    (productId: string, variantId: string, qty = 1, subscribeDays?: 15 | 30, rect?: DOMRect) => {
      const prod = products.find((p) => p.id === productId);
      const variant = prod?.variants.find((v) => v.id === variantId);
      if (!prod || !variant) return;
      const available = variant.onHand - variant.reserved;
      if (available <= 0) {
        pushToast('error', lang === 'ta' ? 'கையிருப்பு இல்லை' : 'This size is currently out of stock');
        return;
      }

      if (rect && !reducedMotion) {
        const fid = `fly-${Date.now()}`;
        setFlyingBottles((prev) => [...prev, { id: fid, fromX: rect.left + rect.width / 2, fromY: rect.top }]);
        setTimeout(() => setFlyingBottles((prev) => prev.filter((f) => f.id !== fid)), 750);
      }

      const prev = cartRef.current;
      const existing = prev.find((i) => i.variantId === variantId);
      const next = existing
        ? prev.map((i) =>
            i.variantId === variantId
              ? { ...i, qty: Math.min(available, i.qty + qty), subscribeDays: subscribeDays ?? i.subscribeDays }
              : i
          )
        : [...prev, { productId, variantId, qty: Math.min(available, qty), subscribeDays }];

      setCart(next);
      syncCartToSupabase(next, appliedCouponRef.current);

      pushToast(
        'success',
        lang === 'ta'
          ? `${prod.nameTa} (${variant.sizeLabel}) கூடையில் சேர்க்கப்பட்டது`
          : `Added ${prod.nameEn} (${variant.sizeLabel}) to cart`,
        lang === 'ta' ? 'கூடை பார்' : 'View cart',
        () => setCartDrawerOpen(true)
      );
    },
    [products, lang, reducedMotion, pushToast, syncCartToSupabase]
  );

  const clearCart = useCallback(
    (skipServerSync = false) => {
      cartRef.current = [];
      appliedCouponRef.current = '';
      setCart([]);
      setAppliedCouponState('');
      safeWriteStorage('aura_cart', JSON.stringify([]));
      safeWriteStorage('aura_coupon', null);
      if (!skipServerSync) {
        syncCartToSupabase([], '');
      }
    },
    [syncCartToSupabase]
  );

  const toggleWishlist = useCallback(
    (productId: string) => {
      setWishlist((prev) => {
        const exists = prev.includes(productId);
        pushToast('info', exists ? 'Removed from wishlist' : 'Saved to wishlist');
        return exists ? prev.filter((id) => id !== productId) : [...prev, productId];
      });
    },
    [pushToast]
  );

  const markViewed = useCallback((productId: string) => {
    setRecentlyViewed((prev) => [productId, ...prev.filter((id) => id !== productId)].slice(0, 6));
  }, []);

  return (
    <StoreContext.Provider
      value={{
        lang,
        setLang: setLangState,
        t: translations[lang],
        reducedMotion,
        setReducedMotion,
        loading,
        error,
        refreshStore,
        products,
        siteConfig,
        reviews,
        poll,
        setPoll,
        blogPosts,
        batches,
        settings,
        shippingRule,
        cart,
        addToCart,
        updateCartQty,
        removeFromCart,
        clearCart,
        appliedCoupon,
        setAppliedCoupon,
        customer,
        setCustomer,
        authReady,
        authFetch,
        signInWithGoogle,
        signInWithEmail,
        signUpWithEmail,
        resetPassword,
        sendPhoneOtp,
        verifyPhoneOtp,
        signOutCustomer,
        refreshCustomerAccount,
        recordConfirmedOrder,
        realtimeSyncMode: firestoreLive ? 'firebase+ws' : wsConnected ? 'ws' : 'offline',
        customerOrders,
        setCustomerOrders: setServerOrders,
        deliveryPincode,
        setDeliveryPincode,
        loginGateOpen,
        setLoginGateOpen,
        addresses,
        setAddresses,
        wishlist,
        toggleWishlist,
        recentlyViewed,
        markViewed,
        cartDrawerOpen,
        setCartDrawerOpen,
        searchOpen,
        setSearchOpen,
        quickViewProduct,
        setQuickViewProduct,
        toasts,
        pushToast,
        dismissToast,
        flyingBottles,
        isOnline,
        lastOrderPlaced,
        setLastOrderPlaced,
        activeOrder: selectActiveOrder(customerOrders, lastOrderPlaced),
        syncStatus,
        lastSyncedAt,
        rehydrateFromSupabase: hydrateSessionFromSupabase,
        currentPath,
        navigate,
        wsConnected,
      }}
    >
      {children}
    </StoreContext.Provider>
  );
};

export function useStore() {
  const ctx = useContext(StoreContext);
  if (!ctx) throw new Error('useStore must be used inside StoreProvider');
  return ctx;
}
