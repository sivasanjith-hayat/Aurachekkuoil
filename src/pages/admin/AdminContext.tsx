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

export type AdminQuickAction =
  | 'manual_order'
  | 'new_product'
  | 'new_batch'
  | 'new_coupon'
  | 'new_shipment'
  | null;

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
  role: StaffRole;
  setRole: (r: StaffRole) => void;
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
  pendingQuickAction: AdminQuickAction;
  setPendingQuickAction: (action: AdminQuickAction) => void;
  focusedEntityId: string | null;
  setFocusedEntityId: (id: string | null) => void;
}

const AdminContext = createContext<AdminContextValue | null>(null);

export const AdminProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const { pushToast, refreshStore } = useStore();
  const [role, setRoleState] = useState<StaffRole>(() => (localStorage.getItem('aura_admin_role') as StaffRole) || 'Owner');
  const [data, setData] = useState<AdminBootstrapData | null>(null);
  const [loading, setLoading] = useState(true);
  const [density, setDensity] = useState<'comfortable' | 'compact'>('comfortable');
  const [soundEnabled, setSoundEnabled] = useState(true);
  const [recentOrderIds, setRecentOrderIds] = useState<string[]>([]);
  const [wsLive, setWsLive] = useState(false);
  const [pendingQuickAction, setPendingQuickAction] = useState<AdminQuickAction>(null);
  const [focusedEntityId, setFocusedEntityId] = useState<string | null>(null);
  const soundRef = useRef(soundEnabled);
  soundRef.current = soundEnabled;

  const setRole = (r: StaffRole) => {
    localStorage.setItem('aura_admin_role', r);
    setRoleState(r);
  };

  const adminFetch = useCallback(
    async (url: string, init: RequestInit = {}) => {
      const headers = new Headers(init.headers || {});
      headers.set('x-staff-role', role);
      if (!headers.has('Content-Type') && init.body) {
        headers.set('Content-Type', 'application/json');
      }
      const res = await fetch(url, { ...init, headers, cache: 'no-store' });
      return res;
    },
    [role]
  );

  const refreshAdmin = useCallback(async (forceFresh = false) => {
    try {
      const res = await adminFetch(forceFresh ? '/api/v1/admin/bootstrap?fresh=1' : '/api/v1/admin/bootstrap');
      if (res.ok) {
        const json = (await res.json()) as AdminBootstrapData;
        setData(json);
      }
    } catch {
      pushToast('error', 'Failed to refresh admin workspace');
    } finally {
      setLoading(false);
    }
  }, [adminFetch, pushToast]);

  useEffect(() => {
    setLoading(true);
    refreshAdmin();
  }, [refreshAdmin]);

  // Live Admin WebSocket feed
  useEffect(() => {
    let ws: WebSocket | null = null;
    let timer: NodeJS.Timeout | null = null;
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
      };
      ws.onerror = () => {
        // swallow transient socket errors gracefully
      };
      ws.onclose = () => {
        setWsLive(false);
        failedAttempts += 1;
        if (!closed && failedAttempts <= 2) {
          timer = setTimeout(connect, 2500);
        }
      };
      ws.onmessage = (m) => {
        try {
          const evt = JSON.parse(m.data);
          if (evt.type === 'order.created' && evt.payload) {
            const ord = evt.payload as Order;
            setRecentOrderIds((prev) => [ord.id, ...prev.slice(0, 8)]);
            setTimeout(() => setRecentOrderIds((prev) => prev.filter((id) => id !== ord.id)), 3500);
            if (soundRef.current) playGentleChime('order');
            pushToast('success', `New Order ${ord.orderNumber} from ${ord.customerName}`);
            refreshAdmin();
          } else if (evt.type === 'order.status_changed' || evt.type === 'shipment.updated' || evt.type === 'claim.new') {
            refreshAdmin();
          } else if (evt.type === 'promotion.changed') {
            refreshAdmin();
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
      if (timer) clearTimeout(timer);
      safeClose(ws);
    };
  }, [pushToast, refreshAdmin, refreshStore]);

  const can = useCallback(
    (module: string) => {
      return (data?.permissions?.[module]?.length ?? 0) > 0;
    },
    [data]
  );

  return (
    <AdminContext.Provider
      value={{
        role,
        setRole,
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
        pendingQuickAction,
        setPendingQuickAction,
        focusedEntityId,
        setFocusedEntityId,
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
