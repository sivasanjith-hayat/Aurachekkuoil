import React, { createContext, useCallback, useContext, useEffect, useRef, useState } from 'react';
import { playGentleChime } from '../../design-system/motion';
import type {
  AuditLogEntry,
  Batch,
  CodRemittance,
  CourierPartner,
  NotificationItem,
  Order,
  Product,
  PromotionVersion,
  ReturnClaim,
  Shipment,
  ShippingRule,
  SiteConfig,
  StaffRole,
  StaffUser,
  StockMovement,
  StoreSettings,
  SupportTicket,
} from '../../shared/types';
import { useStore } from '../../context/StoreContext';
import {
  computeLiveSyncState,
  computeReconnectDelayMs,
  detectNewOrders,
  parseApiJsonResponse,
  shouldUseWebSocket,
  type LiveSyncDescriptor,
} from '../../shared/liveSync';
import {
  ADMIN_CSRF_HEADER_NAME,
  ADMIN_CSRF_HEADER_VALUE,
  type AdminActiveInstanceInfo,
} from '../../shared/adminAuth';

export type AdminQuickAction =
  | 'manual_order'
  | 'new_product'
  | 'new_batch'
  | 'new_coupon'
  | 'new_shipment'
  | null;

export type AdminAuthStatus = 'checking' | 'unauthenticated' | 'authenticated';

export interface AdminLoginResult {
  ok: boolean;
  code?: string;
  message?: string;
  activeInstance?: AdminActiveInstanceInfo | null;
}

export interface AdminBootstrapData {
  currentStaff: { name: string; role: StaffRole };
  permissions: Record<string, string[]>;
  kpis: {
    todayOrders: number;
    todaySalesPaise: number;
    toPack: number;
    toShip: number;
    lowStockCount: number;
    failedDeliveries: number;
  };
  orders: Order[];
  products: Product[];
  batches: Batch[];
  stockMovements: StockMovement[];
  courierPartners: CourierPartner[];
  shippingRule: ShippingRule;
  shipments: Shipment[];
  codRemittances: CodRemittance[];
  claims: ReturnClaim[];
  tickets: SupportTicket[];
  siteConfig: SiteConfig;
  promotionVersions: PromotionVersion[];
  staff: StaffUser[];
  auditLogs: AuditLogEntry[];
  notifications: NotificationItem[];
  settings: StoreSettings;
  customersTotal: number;
  wholesaleEnquiriesCount?: number;
  contactEnquiriesCount?: number;
  newsletterCount?: number;
  stockAlertsCount?: number;
}

interface AdminContextValue {
  authStatus: AdminAuthStatus;
  needsClaim: boolean;
  adminUsername: string;
  sessionId: string | null;
  activeInstance: AdminActiveInstanceInfo | null;
  sessionNotice: string | null;
  clearSessionNotice: () => void;
  loginAdmin: (username: string, password: string, forceTakeover?: boolean) => Promise<AdminLoginResult>;
  claimAdmin: (username: string, password: string) => Promise<AdminLoginResult>;
  logoutAdmin: () => Promise<void>;
  role: StaffRole;
  data: AdminBootstrapData | null;
  loading: boolean;
  refreshAdmin: (forceFresh?: boolean) => Promise<void>;
  adminFetch: (url: string, init?: RequestInit) => Promise<Response>;
  can: (module: string) => boolean;
  density: 'comfortable' | 'compact';
  setDensity: (d: 'comfortable' | 'compact') => void;
  soundEnabled: boolean;
  setSoundEnabled: (v: boolean) => void;
  recentOrderIds: string[];
  wsLive: boolean;
  liveSync: LiveSyncDescriptor;
  lastHttpSyncAt: string | null;
  pendingQuickAction: AdminQuickAction;
  setPendingQuickAction: (action: AdminQuickAction) => void;
  focusedEntityId: string | null;
  setFocusedEntityId: (id: string | null) => void;
  backendStatus: AdminBackendStatus | null;
  backendChecking: boolean;
  writeSanityRunning: boolean;
  cartSessionRunning: boolean;
  heartbeatCount: number;
  checkBackendStatus: () => Promise<AdminBackendStatus | null>;
  runOrdersWriteSanityTest: () => Promise<AdminBackendStatus | null>;
  runCartSessionDiagnostic: () => Promise<AdminBackendStatus | null>;
}

export interface AdminOrdersWriteSanityResult {
  ok: boolean;
  orderId: string;
  orderNumber: string;
  inserted: boolean;
  readBackVerified: boolean;
  cleanedUp: boolean;
  durationMs: number;
  checkedAt: string;
  error: string | null;
}

export interface AdminSupabaseApiHeartbeat {
  ok: boolean;
  endpointHost: string | null;
  httpStatus: number | null;
  latencyMs: number;
  checkedAt: string;
  error: string | null;
}

export interface AdminDatabaseInstanceVerification {
  mode: string;
  databaseName: string | null;
  projectRef: string | null;
  expectedProjectRef: string | null;
  isExpectedInstance: boolean;
  isLocalFallback: boolean;
  isStaleCache: boolean;
  serverNowUtc: string | null;
  reason: string;
}

export interface AdminCartSessionCheckResult {
  ok: boolean;
  sessionIdMasked: string;
  customerId: string;
  table: string;
  sessionCreated: boolean;
  sessionVerified: boolean;
  cartWritten: boolean;
  cartReadBackVerified: boolean;
  rehydratedAcrossSession: boolean;
  cleanedUp: boolean;
  writtenItemCount: number;
  readBackItemCount: number;
  durationMs: number;
  checkedAt: string;
  error: string | null;
}

export interface AdminBackendStatus {
  health: 'reachable' | 'degraded' | 'unreachable';
  reachable: boolean;
  mode: string;
  projectRef: string | null;
  latencyMs: number;
  checkedAt: string;
  heartbeatSeq?: number;
  apiHeartbeat: AdminSupabaseApiHeartbeat | null;
  instance: AdminDatabaseInstanceVerification;
  readCheck: {
    ok: boolean;
    latencyMs: number;
    error: string | null;
  };
  ordersWriteCheck: AdminOrdersWriteSanityResult | null;
  cartSessionCheck: AdminCartSessionCheckResult | null;
  tableCounts: {
    orders: number;
    customers: number;
    customer_carts: number;
    products: number;
    customer_sessions?: number;
  } | null;
  error: string | null;
}

const AdminContext = createContext<AdminContextValue | null>(null);

export const AdminProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const { pushToast, refreshStore, isOnline } = useStore();
  // Single Admin is always the verified Owner account; never stored in localStorage
  const role: StaffRole = 'Owner';
  const [authStatus, setAuthStatus] = useState<AdminAuthStatus>('checking');
  const [needsClaim, setNeedsClaim] = useState(false);
  const [adminUsername, setAdminUsername] = useState('Aurasanjith');
  const [sessionId, setSessionId] = useState<string | null>(null);
  const [activeInstance, setActiveInstance] = useState<AdminActiveInstanceInfo | null>(null);
  const [sessionNotice, setSessionNotice] = useState<string | null>(null);

  const [data, setData] = useState<AdminBootstrapData | null>(null);
  const [loading, setLoading] = useState(true);
  const [density, setDensity] = useState<'comfortable' | 'compact'>('comfortable');
  const [soundEnabled, setSoundEnabled] = useState(true);
  const [recentOrderIds, setRecentOrderIds] = useState<string[]>([]);
  const [wsLive, setWsLive] = useState(false);
  const [httpPollOk, setHttpPollOk] = useState(false);
  const [lastHttpSyncAt, setLastHttpSyncAt] = useState<string | null>(null);
  const [pendingQuickAction, setPendingQuickAction] = useState<AdminQuickAction>(null);
  const [focusedEntityId, setFocusedEntityId] = useState<string | null>(null);
  const [backendStatus, setBackendStatus] = useState<AdminBackendStatus | null>(null);
  const [backendChecking, setBackendChecking] = useState(false);
  const [writeSanityRunning, setWriteSanityRunning] = useState(false);
  const [cartSessionRunning, setCartSessionRunning] = useState(false);
  const [heartbeatCount, setHeartbeatCount] = useState(0);

  // Held strictly in React memory (never persisted to localStorage or sessionStorage)
  const adminTokenRef = useRef<string | null>(null);
  const sessionIdRef = useRef<string | null>(null);
  sessionIdRef.current = sessionId;

  const soundRef = useRef(soundEnabled);
  soundRef.current = soundEnabled;
  const knownOrderIdsRef = useRef<Set<string>>(new Set());
  const wsLiveRef = useRef(wsLive);
  wsLiveRef.current = wsLive;

  const clearSessionNotice = useCallback(() => setSessionNotice(null), []);

  const handleForcedSignOut = useCallback(
    (notice: string, nextActiveInstance?: AdminActiveInstanceInfo | null) => {
      adminTokenRef.current = null;
      setSessionId(null);
      setData(null);
      setWsLive(false);
      setHttpPollOk(false);
      setAuthStatus('unauthenticated');
      setLoading(false);
      if (nextActiveInstance !== undefined) {
        setActiveInstance(nextActiveInstance);
      }
      setSessionNotice(notice);
    },
    []
  );

  // Remove any legacy per-browser admin role cache from older builds
  useEffect(() => {
    try {
      localStorage.removeItem('aura_admin_role');
    } catch {
      // ignore
    }
  }, []);

  // Verify existing HttpOnly single-instance Admin session on mount
  const checkAdminAuthStatus = useCallback(async () => {
    setAuthStatus('checking');
    try {
      const headers = new Headers();
      if (adminTokenRef.current) {
        headers.set('Authorization', `Bearer ${adminTokenRef.current}`);
      }
      const res = await fetch('/api/v1/admin/auth/status', {
        headers,
        credentials: 'include',
        cache: 'no-store',
      });
      const parsed = await parseApiJsonResponse<{
        ok?: boolean;
        authenticated?: boolean;
        needsClaim?: boolean;
        adminUsername?: string;
        sessionId?: string;
        reasonCode?: string;
        message?: string;
        activeInstance?: AdminActiveInstanceInfo;
      }>(res);

      if (parsed.ok && parsed.data) {
        setNeedsClaim(Boolean(parsed.data.needsClaim));
        setActiveInstance(parsed.data.activeInstance || null);
        if (parsed.data.authenticated) {
          setAdminUsername(parsed.data.adminUsername || 'Aurasanjith');
          setSessionId(parsed.data.sessionId || null);
          setSessionNotice(null);
          setAuthStatus('authenticated');
          return;
        }
        if (parsed.data.reasonCode === 'ADMIN_SESSION_REPLACED' && parsed.data.message) {
          setSessionNotice(parsed.data.message);
        }
      }
      setAuthStatus('unauthenticated');
      setLoading(false);
    } catch {
      setAuthStatus('unauthenticated');
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void checkAdminAuthStatus();
  }, [checkAdminAuthStatus]);

  const loginAdmin = useCallback(
    async (username: string, password: string, forceTakeover = false): Promise<AdminLoginResult> => {
      try {
        const res = await fetch('/api/v1/admin/auth/login', {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            [ADMIN_CSRF_HEADER_NAME]: ADMIN_CSRF_HEADER_VALUE,
          },
          credentials: 'include',
          cache: 'no-store',
          body: JSON.stringify({ username, password, forceTakeover }),
        });
        const parsed = await parseApiJsonResponse<{
          ok?: boolean;
          code?: string;
          message?: string;
          adminUsername?: string;
          sessionId?: string;
          sessionToken?: string;
          replacedPrevious?: boolean;
          activeInstance?: AdminActiveInstanceInfo;
        }>(res);

        if (parsed.ok && parsed.data?.ok) {
          adminTokenRef.current = parsed.data.sessionToken || null;
          setAdminUsername(parsed.data.adminUsername || username);
          setSessionId(parsed.data.sessionId || null);
          setActiveInstance(parsed.data.activeInstance || null);
          setNeedsClaim(false);
          setSessionNotice(null);
          setLoading(true);
          setAuthStatus('authenticated');
          pushToast(
            'success',
            parsed.data.replacedPrevious
              ? 'Signed in and closed the previous admin instance.'
              : `Welcome, ${parsed.data.adminUsername || username}.`
          );
          return { ok: true };
        }

        if (parsed.data?.activeInstance) {
          setActiveInstance(parsed.data.activeInstance);
        }
        return {
          ok: false,
          code: parsed.data?.code || `HTTP_${res.status}`,
          message: parsed.error || parsed.data?.message || 'Admin sign-in failed.',
          activeInstance: parsed.data?.activeInstance || null,
        };
      } catch {
        return { ok: false, code: 'NETWORK_ERROR', message: 'Unable to reach admin server.' };
      }
    },
    [pushToast]
  );

  const claimAdmin = useCallback(
    async (username: string, password: string): Promise<AdminLoginResult> => {
      try {
        const res = await fetch('/api/v1/admin/auth/claim', {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            [ADMIN_CSRF_HEADER_NAME]: ADMIN_CSRF_HEADER_VALUE,
          },
          credentials: 'include',
          cache: 'no-store',
          body: JSON.stringify({ username, password }),
        });
        const parsed = await parseApiJsonResponse<{
          ok?: boolean;
          code?: string;
          message?: string;
          adminUsername?: string;
          sessionId?: string;
          sessionToken?: string;
          activeInstance?: AdminActiveInstanceInfo;
        }>(res);

        if (parsed.ok && parsed.data?.ok) {
          adminTokenRef.current = parsed.data.sessionToken || null;
          setAdminUsername(parsed.data.adminUsername || username);
          setSessionId(parsed.data.sessionId || null);
          setActiveInstance(parsed.data.activeInstance || null);
          setNeedsClaim(false);
          setSessionNotice(null);
          setLoading(true);
          setAuthStatus('authenticated');
          pushToast('success', 'Single Admin account initialized.');
          return { ok: true };
        }
        return {
          ok: false,
          code: parsed.data?.code,
          message: parsed.error || parsed.data?.message || 'Could not initialize admin account.',
        };
      } catch {
        return { ok: false, code: 'NETWORK_ERROR', message: 'Unable to reach admin server.' };
      }
    },
    [pushToast]
  );

  const adminFetch = useCallback(
    async (url: string, init: RequestInit = {}) => {
      const headers = new Headers(init.headers || {});
      headers.set(ADMIN_CSRF_HEADER_NAME, ADMIN_CSRF_HEADER_VALUE);
      if (adminTokenRef.current) {
        headers.set('Authorization', `Bearer ${adminTokenRef.current}`);
      }
      if (!headers.has('Content-Type') && init.body) {
        headers.set('Content-Type', 'application/json');
      }
      const res = await fetch(url, {
        ...init,
        headers,
        credentials: 'include',
        cache: 'no-store',
      });
      if (res.status === 401) {
        const cloned = res.clone();
        const body = (await cloned.json().catch(() => null)) as {
          code?: string;
          message?: string;
          activeInstance?: AdminActiveInstanceInfo;
        } | null;
        if (body?.code === 'ADMIN_SESSION_REPLACED' || body?.code === 'ADMIN_AUTH_REQUIRED') {
          handleForcedSignOut(
            body.message || 'Your single-admin session ended. Please sign in again.',
            body.activeInstance || null
          );
        }
      }
      return res;
    },
    [handleForcedSignOut]
  );

  const logoutAdmin = useCallback(async () => {
    try {
      await adminFetch('/api/v1/admin/auth/logout', { method: 'POST' });
    } catch {
      // ignore
    } finally {
      adminTokenRef.current = null;
      setSessionId(null);
      setData(null);
      setWsLive(false);
      setHttpPollOk(false);
      setActiveInstance(null);
      setSessionNotice(null);
      setAuthStatus('unauthenticated');
      setLoading(false);
      pushToast('info', 'Signed out. Single-instance admin lock released.');
    }
  }, [adminFetch, pushToast]);

  const refreshAdmin = useCallback(
    async (forceFresh = true) => {
      if (authStatus !== 'authenticated') return;
      try {
        const res = await adminFetch(forceFresh ? '/api/v1/admin/bootstrap?fresh=1' : '/api/v1/admin/bootstrap?fresh=0');
        if (res.status === 401) return;
        const parsed = await parseApiJsonResponse<AdminBootstrapData>(res);
        if (parsed.ok && parsed.data) {
          const incomingOrders = Array.isArray(parsed.data.orders) ? parsed.data.orders : [];
          const newlyArrived = detectNewOrders(knownOrderIdsRef.current, incomingOrders);
          if (newlyArrived.length > 0 && !wsLiveRef.current) {
            const newIds = newlyArrived.map((o) => o.id);
            setRecentOrderIds((prev) => [...newIds, ...prev].slice(0, 10));
            setTimeout(() => {
              setRecentOrderIds((prev) => prev.filter((id) => !newIds.includes(id)));
            }, 4000);
            if (soundRef.current) playGentleChime('order');
            const top = newlyArrived[0];
            pushToast(
              'success',
              newlyArrived.length === 1
                ? `New Order ${top.orderNumber} from ${top.customerName}`
                : `${newlyArrived.length} new orders synced from Supabase`
            );
          }
          knownOrderIdsRef.current = new Set(incomingOrders.map((o) => o.id));
          setData(parsed.data);
          setHttpPollOk(true);
          setLastHttpSyncAt(new Date().toISOString());
        } else {
          setHttpPollOk(false);
        }
      } catch {
        setHttpPollOk(false);
        pushToast('error', 'Failed to refresh admin workspace');
      } finally {
        setLoading(false);
      }
    },
    [adminFetch, authStatus, pushToast]
  );

  const checkBackendStatus = useCallback(async (): Promise<AdminBackendStatus | null> => {
    if (authStatus !== 'authenticated') return null;
    setBackendChecking(true);
    try {
      const res = await adminFetch(`/api/v1/admin/supabase-status?t=${Date.now()}`, {
        headers: { 'Cache-Control': 'no-cache', Pragma: 'no-cache' },
      });
      if (res.status === 401) return null;
      const parsed = await parseApiJsonResponse<AdminBackendStatus>(res);
      const json = parsed.data;
      if (json && typeof json.reachable === 'boolean') {
        setBackendStatus(json);
        setHeartbeatCount((c) => c + 1);
        return json;
      }
      const fallback: AdminBackendStatus = {
        health: 'unreachable',
        reachable: false,
        mode: 'unavailable',
        projectRef: null,
        latencyMs: 0,
        checkedAt: new Date().toISOString(),
        apiHeartbeat: null,
        instance: {
          mode: 'unavailable',
          databaseName: null,
          projectRef: null,
          expectedProjectRef: null,
          isExpectedInstance: false,
          isLocalFallback: true,
          isStaleCache: true,
          serverNowUtc: null,
          reason: `Backend returned HTTP ${res.status}`,
        },
        readCheck: { ok: false, latencyMs: 0, error: `HTTP ${res.status}` },
        ordersWriteCheck: null,
        cartSessionCheck: null,
        tableCounts: null,
        error: `Backend returned HTTP ${res.status}`,
      };
      setBackendStatus(fallback);
      return fallback;
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Unable to reach backend API';
      const offline: AdminBackendStatus = {
        health: 'unreachable',
        reachable: false,
        mode: 'offline',
        projectRef: null,
        latencyMs: 0,
        checkedAt: new Date().toISOString(),
        apiHeartbeat: null,
        instance: {
          mode: 'offline',
          databaseName: null,
          projectRef: null,
          expectedProjectRef: null,
          isExpectedInstance: false,
          isLocalFallback: true,
          isStaleCache: true,
          serverNowUtc: null,
          reason: msg,
        },
        readCheck: { ok: false, latencyMs: 0, error: msg },
        ordersWriteCheck: null,
        cartSessionCheck: null,
        tableCounts: null,
        error: msg,
      };
      setBackendStatus(offline);
      return offline;
    } finally {
      setBackendChecking(false);
    }
  }, [adminFetch, authStatus]);

  const runOrdersWriteSanityTest = useCallback(async (): Promise<AdminBackendStatus | null> => {
    setWriteSanityRunning(true);
    try {
      const res = await adminFetch('/api/v1/admin/supabase-diagnostics/test-write', {
        method: 'POST',
      });
      if (res.status === 401) return null;
      const json = (await res.json().catch(() => null)) as AdminBackendStatus | null;
      if (json && typeof json.reachable === 'boolean') {
        setBackendStatus(json);
        if (json.ordersWriteCheck?.ok) {
          pushToast(
            'success',
            `Supabase orders write sanity test passed (${json.ordersWriteCheck.durationMs}ms)`
          );
        } else {
          pushToast('error', json.ordersWriteCheck?.error || json.error || 'Orders write sanity test failed');
        }
        return json;
      }
      pushToast('error', `Sanity test failed (HTTP ${res.status})`);
      return null;
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Unable to reach backend for write sanity test';
      pushToast('error', msg);
      return null;
    } finally {
      setWriteSanityRunning(false);
    }
  }, [adminFetch, pushToast]);

  const runCartSessionDiagnostic = useCallback(async (): Promise<AdminBackendStatus | null> => {
    setCartSessionRunning(true);
    try {
      const res = await adminFetch('/api/v1/admin/supabase-diagnostics/test-cart-session', {
        method: 'POST',
      });
      if (res.status === 401) return null;
      const json = (await res.json().catch(() => null)) as AdminBackendStatus | null;
      if (json && typeof json.reachable === 'boolean') {
        setBackendStatus(json);
        if (json.cartSessionCheck?.ok) {
          pushToast(
            'success',
            `Authenticated Supabase session & cart persistence verified (${json.cartSessionCheck.durationMs}ms)`
          );
        } else {
          pushToast('error', json.cartSessionCheck?.error || json.error || 'Cart session persistence test failed');
        }
        return json;
      }
      pushToast('error', `Cart session test failed (HTTP ${res.status})`);
      return null;
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Unable to reach backend for cart session test';
      pushToast('error', msg);
      return null;
    } finally {
      setCartSessionRunning(false);
    }
  }, [adminFetch, pushToast]);

  // Only start Admin polling & health checks AFTER single-admin login is verified
  useEffect(() => {
    if (authStatus !== 'authenticated') return;
    setLoading(true);
    void refreshAdmin(true);
    void checkBackendStatus();
    const healthInterval = setInterval(() => {
      if (document.visibilityState === 'visible') {
        void checkBackendStatus();
      }
    }, 15000);
    let tickCount = 0;
    const ordersPollInterval = setInterval(() => {
      if (document.visibilityState !== 'visible' || !navigator.onLine) return;
      tickCount += 1;
      if (!wsLiveRef.current || tickCount % 4 === 0) {
        void refreshAdmin(true);
      }
    }, 8000);
    const onOnline = () => {
      void checkBackendStatus();
      void refreshAdmin(true);
    };
    const onOffline = () => void checkBackendStatus();
    const onVisibility = () => {
      if (document.visibilityState === 'visible') {
        void checkBackendStatus();
        void refreshAdmin(true);
      }
    };
    window.addEventListener('online', onOnline);
    window.addEventListener('offline', onOffline);
    document.addEventListener('visibilitychange', onVisibility);
    return () => {
      clearInterval(healthInterval);
      clearInterval(ordersPollInterval);
      window.removeEventListener('online', onOnline);
      window.removeEventListener('offline', onOffline);
      document.removeEventListener('visibilitychange', onVisibility);
    };
  }, [authStatus, refreshAdmin, checkBackendStatus]);

  // Live Admin WebSocket feed — only connected when authenticated, listens for instant single-instance revocation
  useEffect(() => {
    if (authStatus !== 'authenticated') return;
    let ws: WebSocket | null = null;
    let timer: ReturnType<typeof setTimeout> | null = null;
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
      try {
        ws = new WebSocket(`${proto}//${window.location.host}/ws?rooms=admin,public`);
      } catch {
        return;
      }
      ws.onopen = () => {
        if (closed) {
          safeClose(ws);
          return;
        }
        failedAttempts = 0;
        setWsLive(true);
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
        // swallow transient socket errors gracefully; HTTP Live Sync stays active
      };
      ws.onclose = () => {
        clearPing();
        setWsLive(false);
        if (!closed) {
          const delay = computeReconnectDelayMs(failedAttempts);
          failedAttempts += 1;
          timer = setTimeout(connect, delay);
        }
      };
      ws.onmessage = (m) => {
        try {
          const evt = JSON.parse(m.data);
          if (evt.type === 'pong') return;
          if (evt.type === 'admin.session_revoked' && evt.payload) {
            const nextId = String(evt.payload.newSessionId || '');
            if (nextId && nextId !== sessionIdRef.current) {
              const dev = String(evt.payload.deviceLabel || 'another browser');
              handleForcedSignOut(
                `Your admin session ended because ${adminUsername} signed in from ${dev}. Only 1 active admin instance is allowed at a time.`
              );
            }
            return;
          }
          if (evt.type === 'order.created' && evt.payload) {
            const ord = evt.payload as Order;
            knownOrderIdsRef.current.add(ord.id);
            setRecentOrderIds((prev) => [ord.id, ...prev.slice(0, 8)]);
            setTimeout(() => setRecentOrderIds((prev) => prev.filter((id) => id !== ord.id)), 3500);
            if (soundRef.current) playGentleChime('order');
            pushToast('success', `New Order ${ord.orderNumber} from ${ord.customerName}`);
            void refreshAdmin(true);
          } else if (evt.type === 'order.status_changed' || evt.type === 'shipment.updated' || evt.type === 'claim.new') {
            void refreshAdmin(true);
          } else if (evt.type === 'promotion.changed') {
            void refreshAdmin(true);
            void refreshStore();
          }
        } catch {
          // ignore
        }
      };
    };

    const handleResume = () => {
      if (closed || !shouldUseWebSocket(window.location.hostname)) return;
      if (!ws || ws.readyState === WebSocket.CLOSED) {
        if (timer) clearTimeout(timer);
        failedAttempts = 0;
        connect();
      }
    };

    const handleVisibilityResume = () => {
      if (document.visibilityState === 'visible') handleResume();
    };

    connect();
    window.addEventListener('online', handleResume);
    document.addEventListener('visibilitychange', handleVisibilityResume);
    return () => {
      closed = true;
      window.removeEventListener('online', handleResume);
      document.removeEventListener('visibilitychange', handleVisibilityResume);
      if (timer) clearTimeout(timer);
      safeClose(ws);
    };
  }, [adminUsername, authStatus, handleForcedSignOut, pushToast, refreshAdmin, refreshStore]);

  const wsSupported = typeof window !== 'undefined' ? shouldUseWebSocket(window.location.hostname) : true;
  const liveSync = computeLiveSyncState({
    wsLive,
    httpPollOk,
    backendReachable: Boolean(backendStatus?.reachable),
    isOnline,
    lastHttpSyncAt,
    wsSupported,
  });

  const can = useCallback(
    (module: string) => {
      if (authStatus !== 'authenticated') return false;
      return (data?.permissions?.[module]?.length ?? 0) > 0;
    },
    [authStatus, data]
  );

  return (
    <AdminContext.Provider
      value={{
        authStatus,
        needsClaim,
        adminUsername,
        sessionId,
        activeInstance,
        sessionNotice,
        clearSessionNotice,
        loginAdmin,
        claimAdmin,
        logoutAdmin,
        role,
        data,
        loading,
        refreshAdmin,
        adminFetch,
        can,
        density,
        setDensity,
        soundEnabled,
        setSoundEnabled,
        recentOrderIds,
        wsLive,
        liveSync,
        lastHttpSyncAt,
        pendingQuickAction,
        setPendingQuickAction,
        focusedEntityId,
        setFocusedEntityId,
        backendStatus,
        backendChecking,
        writeSanityRunning,
        cartSessionRunning,
        heartbeatCount,
        checkBackendStatus,
        runOrdersWriteSanityTest,
        runCartSessionDiagnostic,
      }}
    >
      {children}
    </AdminContext.Provider>
  );
};

export function useAdmin() {
  const ctx = useContext(AdminContext);
  if (!ctx) throw new Error('useAdmin must be used within AdminProvider');
  return ctx;
}
