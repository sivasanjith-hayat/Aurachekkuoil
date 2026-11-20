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
import {
  auth,
  checkGoogleRedirectResult,
  confirmFirebasePhoneOtp,
  formatFirebaseAuthError,
  onAuthStateChanged,
  resetFirebasePassword,
  sendFirebasePhoneOtp,
  signInWithEmailPassword,
  signInWithGooglePopup,
  signOutFromFirebase,
  signUpWithEmailPassword,
  type ConfirmationResult,
  type FirebaseUser,
} from '../lib/firebase';
import { normalizeIndianPhone } from '../shared/businessRules';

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
}


export interface GoogleAccountProfileInput {
  email: string;
  name: string;
  uid?: string;
  photoURL?: string;
  phone?: string;
  provider?: string;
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
  clearCart: () => void;
  appliedCoupon: string;
  setAppliedCoupon: (code: string) => void;
  customer: Customer | null;
  setCustomer: React.Dispatch<React.SetStateAction<Customer | null>>;
  firebaseUser: FirebaseUser | null;
  authReady: boolean;
  signInWithGoogle: () => Promise<void>;
  signInWithEmail: (email: string, password: string) => Promise<FirebaseUser>;
  signUpWithEmail: (params: { email: string; password: string; name: string; phone?: string }) => Promise<FirebaseUser>;
  sendPasswordReset: (email: string) => Promise<void>;
  sendPhoneOtp: (rawPhone: string, containerId?: string) => Promise<{ confirmationResult: ConfirmationResult; e164Phone: string }>;
  verifyPhoneOtp: (confirmationResult: ConfirmationResult, otpCode: string, name?: string) => Promise<FirebaseUser>;
  signOutCustomer: () => Promise<void>;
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
  currentPath: string;
  navigate: (to: string) => void;
  wsConnected: boolean;
}

const StoreContext = createContext<StoreContextValue | null>(null);

export const StoreProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [currentPath, setCurrentPath] = useState<string>(() => (typeof window !== 'undefined' ? window.location.pathname || '/' : '/'));
  const [lang, setLangState] = useState<Language>(() => {
    if (typeof window === 'undefined') return 'en';
    return (localStorage.getItem('aura_lang') as Language) || 'en';
  });
  const [reducedMotion, setReducedMotion] = useState<boolean>(() => {
    if (typeof window === 'undefined') return false;
    return localStorage.getItem('aura_reduced_motion') === 'true';
  });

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

  const [cart, setCart] = useState<CartLineInput[]>(() => {
    try {
      const saved = localStorage.getItem('aura_cart');
      return saved ? JSON.parse(saved) : [];
    } catch {
      return [];
    }
  });
  const [appliedCoupon, setAppliedCoupon] = useState('');
  const [customer, setCustomer] = useState<Customer | null>(() => {
    try {
      const saved = localStorage.getItem('aura_customer');
      return saved ? JSON.parse(saved) : null;
    } catch {
      return null;
    }
  });
  const [firebaseUser, setFirebaseUser] = useState<FirebaseUser | null>(null);
  const [authReady, setAuthReady] = useState(false);
  const [serverOrders, setServerOrders] = useState<Order[]>([]);

  const [deliveryPincode, setDeliveryPincodeState] = useState<string>(() => {
    try {
      return localStorage.getItem('aura_delivery_pincode') || '625001';
    } catch {
      return '625001';
    }
  });

  const setDeliveryPincode = useCallback((pin: string) => {
    const clean = pin.replace(/\D/g, '').slice(0, 6);
    setDeliveryPincodeState(clean);
    try {
      if (clean.length === 6) localStorage.setItem('aura_delivery_pincode', clean);
    } catch {
      // ignore
    }
  }, []);

  const [loginGateOpen, setLoginGateOpen] = useState<boolean>(() => {
    if (typeof window === 'undefined') return false;
    const p = window.location.pathname;
    if (p.startsWith('/admin') || p.startsWith('/login') || window.location.search.includes('autostart=1')) return false;
    try {
      if (localStorage.getItem('aura_customer')) return false;
      return !sessionStorage.getItem('aura_login_gate_dismissed');
    } catch {
      return false;
    }
  });

  const [addresses, setAddresses] = useState<Address[]>([]);
  const [wishlist, setWishlist] = useState<string[]>(() => {
    try {
      const saved = localStorage.getItem('aura_wishlist');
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
  const [lastOrderPlaced, setLastOrderPlaced] = useState<Order | null>(null);
  const [wsConnected, setWsConnected] = useState(false);
  const lastEventIdRef = useRef<number>(0);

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
    localStorage.setItem('aura_lang', lang);
  }, [lang]);

  useEffect(() => {
    document.documentElement.classList.toggle('reduced-motion', reducedMotion);
    localStorage.setItem('aura_reduced_motion', String(reducedMotion));
  }, [reducedMotion]);

  useEffect(() => {
    localStorage.setItem('aura_cart', JSON.stringify(cart));
  }, [cart]);

  useEffect(() => {
    if (customer) {
      localStorage.setItem('aura_customer', JSON.stringify(customer));
      if (customer.pincode && customer.pincode.length === 6) {
        setDeliveryPincode(customer.pincode);
      }
      setLoginGateOpen(false);
    } else {
      localStorage.removeItem('aura_customer');
    }
  }, [customer, setDeliveryPincode]);

  useEffect(() => {
    localStorage.setItem('aura_wishlist', JSON.stringify(wishlist));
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

  const syncFirebaseUserToBackend = useCallback(
    async (
      fbUser: FirebaseUser,
      overrides?: { name?: string; phone?: string; email?: string; provider?: string }
    ) => {
      const providerId =
        overrides?.provider || fbUser.providerData?.[0]?.providerId || (fbUser.phoneNumber ? 'phone' : 'password');
      const email = (overrides?.email || fbUser.email || '').trim().toLowerCase();
      const phone = (overrides?.phone || fbUser.phoneNumber || '').trim();
      const name = (
        overrides?.name ||
        fbUser.displayName ||
        (email ? email.split('@')[0] : '') ||
        (phone ? `Customer ${phone.slice(-4)}` : 'Aura Customer')
      ).trim();

      try {
        const res = await fetch('/api/v1/auth/firebase', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            uid: fbUser.uid,
            email,
            phone,
            name,
            photoURL: fbUser.photoURL || '',
            provider: providerId,
          }),
        });
        if (res.ok) {
          const d = await res.json();
          if (d.customer) setCustomer(d.customer);
          if (d.addresses) setAddresses(d.addresses);
          if (d.orders) setServerOrders(d.orders);
          return d.customer as Customer | undefined;
        }
      } catch {
        // Offline / serverless fallback using real Firebase Auth user identity
      }
      const fallbackCustomer: Customer = {
        id: `cust-fb-${fbUser.uid.slice(0, 12)}`,
        uid: fbUser.uid,
        name,
        email,
        phone,
        photoURL: fbUser.photoURL || '',
        language: lang,
        group: 'Regular',
        city: 'Madurai',
        pincode: deliveryPincode || '625001',
        auraPoints: 50,
        walletPaise: 0,
        referralCode: `AURA${name.replace(/[^A-Za-z]/g, '').toUpperCase().slice(0, 4) || 'MILL'}50`,
        totalOrders: 0,
        totalSpentPaise: 0,
        failedCodCount: 0,
        codAllowed: true,
        marketingConsent: true,
        blocked: false,
        notes: `Signed in via Firebase (${providerId})`,
        createdAt: new Date().toISOString(),
      };
      setCustomer(fallbackCustomer);
      return fallbackCustomer;
    },
    [deliveryPincode, lang]
  );

  // Sync authenticated user state to SQL backend
  useEffect(() => {
    const unsubAuth = onAuthStateChanged(auth, async (fbUser) => {
      setFirebaseUser(fbUser);
      setAuthReady(true);
      if (fbUser) {
        setLoginGateOpen(false);
        await syncFirebaseUserToBackend(fbUser);
      }
    });
    return () => {
      unsubAuth();
    };
  }, [syncFirebaseUserToBackend]);

  const [cachedLocalOrders, setCachedLocalOrders] = useState<Order[]>(() => {
    try {
      const saved = localStorage.getItem('aura_customer_orders');
      return saved ? JSON.parse(saved) : [];
    } catch {
      return [];
    }
  });

  useEffect(() => {
    checkGoogleRedirectResult().catch(() => {});
  }, []);

  // Also fetch customer orders from Express when customer is signed in
  useEffect(() => {
    if (!customer?.id) return;
    fetch(`/api/v1/customers/${customer.id}/account`)
      .then((r) => (r.ok ? r.json() : null))
      .then((d) => {
        if (d?.orders) setServerOrders(d.orders);
        if (d?.addresses) setAddresses(d.addresses);
      })
      .catch(() => {});
  }, [customer?.id]);

  useEffect(() => {
    if (!lastOrderPlaced) return;
    setCachedLocalOrders((prev) => {
      const next = [lastOrderPlaced, ...prev.filter((o) => o.id !== lastOrderPlaced.id)].slice(0, 50);
      try {
        localStorage.setItem('aura_customer_orders', JSON.stringify(next));
      } catch {
        // ignore
      }
      return next;
    });
  }, [lastOrderPlaced]);

  const customerOrders = useMemo(() => {
    const byId = new Map<string, Order>();
    for (const o of cachedLocalOrders) {
      if (
        !customer ||
        o.customerId === customer.id ||
        (customer.email && o.customerEmail?.toLowerCase() === customer.email.toLowerCase()) ||
        (customer.uid && o.uid === customer.uid) ||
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

  const signInWithGoogle = useCallback(async () => {
    try {
      const fbUser = await signInWithGooglePopup();
      const cust = await syncFirebaseUserToBackend(fbUser, { provider: 'google.com' });
      setLoginGateOpen(false);
      sessionStorage.setItem('aura_login_gate_dismissed', '1');
      pushToast('success', `Vanakkam ${cust?.name || fbUser.displayName || 'Customer'}! Signed in with Google.`);
    } catch (err) {
      const msg = formatFirebaseAuthError(err);
      pushToast('error', msg);
      throw new Error(msg);
    }
  }, [pushToast, syncFirebaseUserToBackend]);

  const signInWithEmail = useCallback(
    async (email: string, password: string): Promise<FirebaseUser> => {
      try {
        const fbUser = await signInWithEmailPassword(email, password);
        const cust = await syncFirebaseUserToBackend(fbUser, { email, provider: 'password' });
        setLoginGateOpen(false);
        sessionStorage.setItem('aura_login_gate_dismissed', '1');
        pushToast('success', `Welcome back, ${cust?.name || fbUser.displayName || email.split('@')[0]}!`);
        return fbUser;
      } catch (err) {
        const msg = formatFirebaseAuthError(err);
        pushToast('error', msg);
        throw new Error(msg);
      }
    },
    [pushToast, syncFirebaseUserToBackend]
  );

  const signUpWithEmail = useCallback(
    async (params: { email: string; password: string; name: string; phone?: string }): Promise<FirebaseUser> => {
      try {
        const fbUser = await signUpWithEmailPassword({
          email: params.email,
          password: params.password,
          displayName: params.name,
          phone: params.phone,
        });
        const cust = await syncFirebaseUserToBackend(fbUser, {
          name: params.name,
          email: params.email,
          phone: params.phone,
          provider: 'password',
        });
        setLoginGateOpen(false);
        sessionStorage.setItem('aura_login_gate_dismissed', '1');
        pushToast('success', `Vanakkam ${cust?.name || params.name}! Account created (+50 Aura Drops added).`);
        return fbUser;
      } catch (err) {
        const msg = formatFirebaseAuthError(err);
        pushToast('error', msg);
        throw new Error(msg);
      }
    },
    [pushToast, syncFirebaseUserToBackend]
  );

  const sendPasswordReset = useCallback(
    async (email: string): Promise<void> => {
      try {
        await resetFirebasePassword(email);
        pushToast('success', `Password reset link sent to ${email.trim()}. Check your inbox.`);
      } catch (err) {
        const msg = formatFirebaseAuthError(err);
        pushToast('error', msg);
        throw new Error(msg);
      }
    },
    [pushToast]
  );

  const sendPhoneOtp = useCallback(
    async (
      rawPhone: string,
      containerId?: string
    ): Promise<{ confirmationResult: ConfirmationResult; e164Phone: string }> => {
      const e164Phone = normalizeIndianPhone(rawPhone);
      if (!e164Phone) {
        const msg = 'Please enter a valid 10-digit Indian mobile number (+91).';
        pushToast('error', msg);
        throw new Error(msg);
      }
      try {
        const confirmationResult = await sendFirebasePhoneOtp(e164Phone, containerId);
        pushToast('info', `SMS verification code sent to ${e164Phone}`);
        return { confirmationResult, e164Phone };
      } catch (err) {
        const msg = formatFirebaseAuthError(err);
        pushToast('error', msg);
        throw new Error(msg);
      }
    },
    [pushToast]
  );

  const verifyPhoneOtp = useCallback(
    async (confirmationResult: ConfirmationResult, otpCode: string, name?: string): Promise<FirebaseUser> => {
      try {
        const fbUser = await confirmFirebasePhoneOtp(confirmationResult, otpCode, name);
        const cust = await syncFirebaseUserToBackend(fbUser, {
          name,
          phone: fbUser.phoneNumber || undefined,
          provider: 'phone',
        });
        setLoginGateOpen(false);
        sessionStorage.setItem('aura_login_gate_dismissed', '1');
        pushToast('success', `Mobile verified! Welcome, ${cust?.name || name || fbUser.phoneNumber || 'Customer'}.`);
        return fbUser;
      } catch (err) {
        const msg = formatFirebaseAuthError(err);
        pushToast('error', msg);
        throw new Error(msg);
      }
    },
    [pushToast, syncFirebaseUserToBackend]
  );

  const signOutCustomer = useCallback(async () => {
    await signOutFromFirebase().catch(() => {});
    setCustomer(null);
    setAddresses([]);
    setServerOrders([]);
    pushToast('info', 'Signed out of Aura Chekku Oil Mill.');
  }, [pushToast]);

  const refreshStore = useCallback(async () => {
    try {
      setError(null);
      const res = await fetch('/api/v1/home', { cache: 'no-store' });
      if (!res.ok) throw new Error('Failed to load store data');
      const data = await res.json();
      setProducts(data.products || []);
      setSiteConfig(data.siteConfig);
      setReviews(data.reviews);
      setPoll(data.poll);
      setBlogPosts(data.blogPosts);
      setBatches(data.batches);
      setSettings(data.settings);
      setShippingRule(data.shippingRule);
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Unable to reach store server');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    refreshStore();
  }, [refreshStore]);

  // Real-time WebSocket connection ("100x Perfect Sync") with reconnect catch-up
  useEffect(() => {
    let ws: WebSocket | null = null;
    let reconnectTimer: NodeJS.Timeout | null = null;
    let closed = false;
    let failedAttempts = 0;

    const safeClose = (socket: WebSocket | null) => {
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
      const host = window.location.hostname;
      if (host.endsWith('.vercel.app') || host.endsWith('.tmp.now') || host.endsWith('.now.sh')) return;
      const proto = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
      const url = `${proto}//${window.location.host}/ws?rooms=public&lastEventId=${lastEventIdRef.current}`;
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
      };
      ws.onerror = () => {
        // swallow transient socket errors gracefully
      };
      ws.onclose = () => {
        setWsConnected(false);
        failedAttempts += 1;
        if (!closed && failedAttempts <= 2) {
          reconnectTimer = setTimeout(connect, 2500);
        }
      };
      ws.onmessage = (msg) => {
        try {
          const evt = JSON.parse(msg.data);
          if (evt.eventId) lastEventIdRef.current = Math.max(lastEventIdRef.current, evt.eventId);
          if (evt.type === 'promotion.changed') {
            setSiteConfig(evt.payload);
          } else if (evt.type === 'poll.updated') {
            setPoll(evt.payload);
          } else if (evt.type === 'stock.changed' || evt.type === 'price.changed') {
            refreshStore();
          }
        } catch {
          // ignore
        }
      };
    };

    connect();
    return () => {
      closed = true;
      if (reconnectTimer) clearTimeout(reconnectTimer);
      safeClose(ws);
    };
  }, [refreshStore]);

  const removeFromCart = useCallback(
    (variantId: string) => {
      setCart((prev) => {
        const removed = prev.find((i) => i.variantId === variantId);
        const next = prev.filter((i) => i.variantId !== variantId);
        if (removed) {
          pushToast('info', lang === 'ta' ? 'கூடையிலிருந்து நீக்கப்பட்டது' : 'Removed from cart', lang === 'ta' ? 'திரும்பப் பெறு' : 'Undo', () => {
            setCart((curr) => [...curr, removed]);
          });
        }
        return next;
      });
    },
    [lang, pushToast]
  );

  const updateCartQty = useCallback(
    (variantId: string, qty: number) => {
      if (qty <= 0) {
        removeFromCart(variantId);
        return;
      }
      setCart((prev) => prev.map((item) => (item.variantId === variantId ? { ...item, qty } : item)));
    },
    [removeFromCart]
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

      setCart((prev) => {
        const existing = prev.find((i) => i.variantId === variantId);
        if (existing) {
          const nextQty = Math.min(available, existing.qty + qty);
          return prev.map((i) => (i.variantId === variantId ? { ...i, qty: nextQty, subscribeDays: subscribeDays ?? i.subscribeDays } : i));
        }
        return [...prev, { productId, variantId, qty: Math.min(available, qty), subscribeDays }];
      });

      pushToast(
        'success',
        lang === 'ta'
          ? `${prod.nameTa} (${variant.sizeLabel}) கூடையில் சேர்க்கப்பட்டது`
          : `Added ${prod.nameEn} (${variant.sizeLabel}) to cart`,
        lang === 'ta' ? 'கூடை பார்' : 'View cart',
        () => setCartDrawerOpen(true)
      );
    },
    [products, lang, reducedMotion, pushToast]
  );

  const clearCart = useCallback(() => {
    setCart([]);
    setAppliedCoupon('');
  }, []);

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
        firebaseUser,
        authReady,
        signInWithGoogle,
        signInWithEmail,
        signUpWithEmail,
        sendPasswordReset,
        sendPhoneOtp,
        verifyPhoneOtp,
        signOutCustomer,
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
