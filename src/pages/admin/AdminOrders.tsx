import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  Bug,
  Copy,
  Download,
  PackageCheck,
  Plus,
  Printer,
  RefreshCw,
  Stethoscope,
  Trash2,
  Truck,
} from 'lucide-react';
import { calculatePriceAndDiscounts, formatINR, getVariantImage } from '../../shared/businessRules';
import { isMaduraiPincode } from '../../shared/delhiveryRates';
import {
  runAdminOrdersDiagnostic,
  type OrdersDiagnosticReport,
} from '../../shared/ordersDiagnostics';
import {
  getOrderStatusBadge,
  matchesOrderStatusFilter,
  summarizeOrderPipeline,
} from '../../shared/orderStatusBadge';
import type { Order, OrderStatus } from '../../shared/types';
import { Button, Chip, Drawer, Input, Modal } from '../../components/UI';
import { useStore } from '../../context/StoreContext';
import { useAdmin } from './AdminContext';

interface ManualLine {
  productId: string;
  variantId: string;
  qty: number;
}

export const AdminOrders: React.FC = () => {
  const { pushToast } = useStore();
  const {
    data,
    role,
    adminFetch,
    refreshAdmin,
    recentOrderIds,
    pendingQuickAction,
    setPendingQuickAction,
    focusedEntityId,
    setFocusedEntityId,
  } = useAdmin();

  const [statusTab, setStatusTab] = useState('all');
  const [searchQ, setSearchQ] = useState('');
  const [selectedIds, setSelectedIds] = useState<string[]>([]);
  const [drawerOrder, setDrawerOrder] = useState<Order | null>(null);
  const [manualModal, setManualModal] = useState(false);
  const [slipsModal, setSlipsModal] = useState(false);

  // Hidden Debug Info & Supabase Orders Diagnostic state
  const [debugOpen, setDebugOpen] = useState(false);
  const [debugLoading, setDebugLoading] = useState(false);
  const [debugRequestUrl, setDebugRequestUrl] = useState('');
  const [debugHttpStatus, setDebugHttpStatus] = useState<number | null>(null);
  const [debugLatencyMs, setDebugLatencyMs] = useState<number | null>(null);
  const [debugRawJson, setDebugRawJson] = useState<unknown>(null);
  const [diagLoading, setDiagLoading] = useState(false);
  const [diagReport, setDiagReport] = useState<OrdersDiagnosticReport | null>(null);

  // Packing & Dispatch inside drawer
  const [chkItems, setChkItems] = useState(false);
  const [chkSeal, setChkSeal] = useState(false);
  const [chkPhoto, setChkPhoto] = useState(false);
  const [chkInvoice, setChkInvoice] = useState(false);
  const [shipCourier, setShipCourier] = useState('shiprocket');
  const [shipWeight, setShipWeight] = useState(1120);

  // Multi-item manual order state
  const [mName, setMName] = useState('');
  const [mPhone, setMPhone] = useState('');
  const [mCity, setMCity] = useState('Madurai');
  const [mState, setMState] = useState('Tamil Nadu');
  const [mPin, setMPin] = useState('625001');
  const [mLine1, setMLine1] = useState('');
  const [mNotes, setMNotes] = useState('');
  const [mLines, setMLines] = useState<ManualLine[]>([]);

  useEffect(() => {
    if (pendingQuickAction === 'manual_order') {
      setManualModal(true);
      setPendingQuickAction(null);
    }
  }, [pendingQuickAction, setPendingQuickAction]);

  useEffect(() => {
    if (data && mLines.length === 0 && data.products[0]?.variants[0]) {
      setMLines([{ productId: data.products[0].id, variantId: data.products[0].variants[0].id, qty: 1 }]);
    }
  }, [data, mLines.length]);

  useEffect(() => {
    if (focusedEntityId && data) {
      const target = data.orders.find((o) => o.id === focusedEntityId || o.orderNumber === focusedEntityId);
      if (target) {
        setDrawerOrder(target);
        setChkItems(target.packingChecklist.rightItems);
        setChkSeal(target.packingChecklist.leakProofSeal);
        setChkPhoto(Boolean(target.packingChecklist.packingPhotoUrl));
        setChkInvoice(target.packingChecklist.invoiceInside);
        setFocusedEntityId(null);
      }
    }
  }, [focusedEntityId, data, setFocusedEntityId]);

  const manualBreakdown = useMemo(() => {
    if (!data || mLines.length === 0) return null;
    return calculatePriceAndDiscounts({
      lines: mLines,
      products: data.products,
      flashSales: data.siteConfig.flashSales,
      combos: data.siteConfig.combos,
      coupons: data.siteConfig.coupons,
      pointValuePaise: data.settings.pointValuePaise,
      shippingRule: data.shippingRule,
      isCod: false,
      stateCode: mState || 'Tamil Nadu',
      roundOffTotal: data.settings.roundOffTotal,
      pincode: mPin,
      city: mCity,
    });
  }, [data, mLines, mState, mPin, mCity]);

  const fetchOrdersDebugPayload = useCallback(async () => {
    const params = new URLSearchParams({
      status: statusTab,
      q: searchQ,
      fresh: '1',
    });
    const url = `/api/v1/admin/orders?${params.toString()}`;
    setDebugRequestUrl(url);
    setDebugLoading(true);
    const started = performance.now();
    try {
      const res = await adminFetch(url);
      setDebugHttpStatus(res.status);
      setDebugLatencyMs(Math.round(performance.now() - started));
      const text = await res.text();
      try {
        setDebugRawJson(JSON.parse(text));
      } catch {
        setDebugRawJson({ rawText: text });
      }
    } catch (err) {
      setDebugHttpStatus(0);
      setDebugLatencyMs(Math.round(performance.now() - started));
      setDebugRawJson({ error: err instanceof Error ? err.message : String(err) });
    } finally {
      setDebugLoading(false);
    }
  }, [adminFetch, statusTab, searchQ]);

  const runOrdersDiagnosticTest = useCallback(async () => {
    setDiagLoading(true);
    const params = new URLSearchParams({ status: statusTab, q: searchQ });
    try {
      const res = await adminFetch(`/api/v1/admin/orders/diagnostics?${params.toString()}`);
      const payload = await res.json();
      if (res.ok && payload.diagnostic) {
        // Re-evaluate with exact live UI state & client-side filter count
        const liveVisibleCount = (data?.orders || []).filter((o) => {
          if (!matchesOrderStatusFilter(o.status, statusTab)) return false;
          if (searchQ) {
            const hay = `${o.orderNumber} ${o.invoiceNumber} ${o.customerName} ${o.customerPhone} ${o.awbNumber || ''}`.toLowerCase();
            if (!hay.includes(searchQ.toLowerCase())) return false;
          }
          return true;
        }).length;
        const diag: OrdersDiagnosticReport = {
          ...payload.diagnostic,
          counts: {
            ...payload.diagnostic.counts,
            uiVisibleOrders: liveVisibleCount,
          },
        };
        setDiagReport(diag);
      } else {
        // Fallback client-side diagnostic if endpoint rejected (e.g. RBAC)
        const fallback = runAdminOrdersDiagnostic({
          databaseMode: 'unknown',
          supabaseConnected: false,
          supabaseLastError: payload.message || `HTTP ${res.status}`,
          actualSqlColumns: [],
          rawSupabaseOrderRows: [],
          rawSupabaseOrderItemRows: [],
          apiOrders: (data?.orders || []) as Array<Partial<Order> & Record<string, unknown>>,
          queryLogs: [],
          activeFilters: {
            statusTab,
            searchQuery: searchQ,
            staffRole: role,
            visibleOrdersCount: 0,
          },
        });
        setDiagReport(fallback);
      }
    } catch (err) {
      setDiagReport(
        runAdminOrdersDiagnostic({
          databaseMode: 'unreachable',
          supabaseConnected: false,
          supabaseLastError: err instanceof Error ? err.message : String(err),
          actualSqlColumns: [],
          rawSupabaseOrderRows: [],
          rawSupabaseOrderItemRows: [],
          apiOrders: (data?.orders || []) as Array<Partial<Order> & Record<string, unknown>>,
          queryLogs: [],
          activeFilters: {
            statusTab,
            searchQuery: searchQ,
            staffRole: role,
            visibleOrdersCount: 0,
          },
        })
      );
    } finally {
      setDiagLoading(false);
    }
  }, [adminFetch, data?.orders, role, searchQ, statusTab]);

  // Secret keyboard shortcut (Shift+D) for hidden Debug Info toggle
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      if (target && (target.tagName === 'INPUT' || target.tagName === 'TEXTAREA' || target.tagName === 'SELECT')) return;
      if (e.shiftKey && e.key.toLowerCase() === 'd') {
        e.preventDefault();
        setDebugOpen((prev) => !prev);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, []);

  useEffect(() => {
    if (debugOpen) {
      void fetchOrdersDebugPayload();
      void runOrdersDiagnosticTest();
    }
  }, [debugOpen, fetchOrdersDebugPayload, runOrdersDiagnosticTest]);

  if (!data) return null;

  const activeCouriers = data.courierPartners.filter((c) => c.isActive);

  const pipelineCounts = summarizeOrderPipeline(data.orders);

  const orders = data.orders.filter((o) => {
    if (!matchesOrderStatusFilter(o.status, statusTab)) return false;
    if (searchQ) {
      const hay = `${o.orderNumber} ${o.invoiceNumber} ${o.customerName} ${o.customerPhone} ${o.awbNumber || ''}`.toLowerCase();
      if (!hay.includes(searchQ.toLowerCase())) return false;
    }
    return true;
  });

  const openDrawer = (o: Order) => {
    setDrawerOrder(o);
    setChkItems(o.packingChecklist.rightItems);
    setChkSeal(o.packingChecklist.leakProofSeal);
    setChkPhoto(Boolean(o.packingChecklist.packingPhotoUrl));
    setChkInvoice(o.packingChecklist.invoiceInside);
    setShipCourier(activeCouriers[0]?.code || 'shiprocket');
  };

  const transitionOrder = async (orderId: string, nextStatus: OrderStatus) => {
    if (nextStatus === 'packed' && (!chkItems || !chkSeal || !chkPhoto || !chkInvoice)) {
      pushToast('error', 'Complete all 4 leak-proof packing checks & photo first!');
      return;
    }
    const res = await adminFetch(`/api/v1/admin/orders/${orderId}/status`, {
      method: 'PATCH',
      body: JSON.stringify({
        status: nextStatus,
        checklist:
          nextStatus === 'packed'
            ? { rightItems: chkItems, leakProofSeal: chkSeal, packingPhotoUrl: 'verified-pack.jpg', invoiceInside: chkInvoice }
            : undefined,
      }),
    });
    const d = await res.json();
    if (!res.ok) {
      pushToast('error', d.message);
      return;
    }
    setDrawerOrder(d.order);
    await refreshAdmin();
    pushToast('success', `Order moved to ${nextStatus.replace(/_/g, ' ')}`);
  };

  const createShipmentForOrder = async (orderId: string) => {
    const res = await adminFetch('/api/v1/admin/shipping/create', {
      method: 'POST',
      body: JSON.stringify({ orderId, courierCode: shipCourier, weightGrams: shipWeight, boxSize: '12x12x28 cm' }),
    });
    const d = await res.json();
    if (!res.ok) {
      pushToast('error', d.message);
      return;
    }
    setDrawerOrder(d.order);
    await refreshAdmin();
    pushToast('success', `AWB ${d.shipment.awb} booked via ${d.shipment.courierName}!`);
  };

  const bulkMarkPacked = async () => {
    const res = await adminFetch('/api/v1/admin/orders/bulk-status', {
      method: 'PATCH',
      body: JSON.stringify({ orderIds: selectedIds, status: 'packed' }),
    });
    const d = await res.json();
    if (res.ok) {
      setSelectedIds([]);
      await refreshAdmin();
      pushToast('success', `Marked ${d.updatedCount} eligible orders as Packed!`);
    }
  };

  const exportSelectedCsv = () => {
    const chosen = data.orders.filter((o) => selectedIds.includes(o.id));
    const lines = [
      'OrderNumber,InvoiceNumber,Customer,Phone,Status,Source,TotalINR',
      ...chosen.map(
        (o) =>
          `${o.orderNumber},${o.invoiceNumber},"${o.customerName}",${o.customerPhone},${o.status},${o.source},${(o.totalPaise / 100).toFixed(2)}`
      ),
    ];
    const blob = new Blob([lines.join('\n')], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `aura-selected-orders-${Date.now()}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const submitManualOrder = async (e: React.FormEvent) => {
    e.preventDefault();
    const res = await adminFetch('/api/v1/admin/orders/manual', {
      method: 'POST',
      body: JSON.stringify({
        customerName: mName,
        phone: mPhone,
        city: mCity,
        state: mState,
        pincode: mPin,
        addressLine1: mLine1,
        items: mLines,
        paymentMethod: 'direct',
        source: 'whatsapp',
        notes: mNotes,
      }),
    });
    const d = await res.json();
    if (!res.ok) {
      pushToast('error', d.message);
      return;
    }
    setManualModal(false);
    setMName('');
    setMPhone('');
    setMLine1('');
    setMNotes('');
    await refreshAdmin();
    pushToast('success', `Manual order ${d.order.orderNumber} created & FEFO stock deducted!`);
  };

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="font-display text-2xl font-bold">Orders Management ({orders.length})</h1>
          <p className="text-xs text-[#4B2E1A]/75">Filter queues, verify packing checklists, and dispatch AWBs.</p>
        </div>
        <div className="flex flex-wrap items-center gap-2 shrink-0">
          <Button
            size="sm"
            variant="secondary"
            onClick={() => refreshAdmin(true).then(() => pushToast('success', 'Orders refreshed from Supabase'))}
          >
            <RefreshCw className="w-3.5 h-3.5" /> Refresh Orders
          </Button>
          <Button size="sm" onClick={() => setManualModal(true)}>
            <Plus className="w-4 h-4" /> Manual Phone / WhatsApp Order
          </Button>
          <button
            type="button"
            aria-label="Debug Info"
            aria-expanded={debugOpen}
            title="Debug Info (Shift+D)"
            onClick={() => setDebugOpen((v) => !v)}
            className={`w-8 h-8 rounded-lg border flex items-center justify-center transition cursor-pointer ${
              debugOpen
                ? 'bg-[#1D1B16] text-[#E3A21A] border-[#1D1B16] opacity-100'
                : 'bg-transparent text-[#4B2E1A]/40 border-transparent opacity-25 hover:opacity-100 hover:border-[#4B2E1A]/20 hover:bg-white focus:opacity-100'
            }`}
          >
            <Bug className="w-3.5 h-3.5" />
          </button>
        </div>
      </div>

      {/* Hidden Debug Info & Supabase Orders Diagnostic Panel */}
      {debugOpen && (
        <section
          aria-label="Orders Debug Info"
          className="rounded-xl bg-[#1D1B16] text-[#FFF6DE] border border-[#E3A21A]/40 p-4 space-y-4 text-xs"
        >
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-white/15 pb-3">
            <div className="flex items-center gap-2">
              <Bug className="w-4 h-4 text-[#E3A21A]" />
              <h2 className="font-mono font-bold text-sm text-[#E3A21A]">
                AdminOrders Debug Info &amp; Supabase Diagnostics
              </h2>
              {debugHttpStatus !== null && (
                <span
                  className={`px-2 py-0.5 rounded font-mono text-[10px] font-bold ${
                    debugHttpStatus >= 200 && debugHttpStatus < 300
                      ? 'bg-[#16A34A] text-white'
                      : 'bg-[#DC2626] text-white'
                  }`}
                >
                  HTTP {debugHttpStatus} {debugLatencyMs !== null ? `· ${debugLatencyMs}ms` : ''}
                </span>
              )}
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={() => void runOrdersDiagnosticTest()}
                disabled={diagLoading}
                className="px-2.5 py-1.5 rounded-lg bg-[#E3A21A] text-[#1D1B16] font-bold inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
              >
                <Stethoscope className="w-3.5 h-3.5" />
                {diagLoading ? 'Running Diagnostic…' : 'Run Supabase Diagnostic'}
              </button>
              <button
                type="button"
                onClick={() => void fetchOrdersDebugPayload()}
                disabled={debugLoading}
                className="px-2.5 py-1.5 rounded-lg bg-white/10 hover:bg-white/20 text-[#FFF6DE] font-semibold inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
              >
                <RefreshCw className="w-3.5 h-3.5" />
                {debugLoading ? 'Fetching…' : 'Re-fetch Orders API'}
              </button>
              <button
                type="button"
                onClick={() => {
                  navigator.clipboard?.writeText(JSON.stringify(debugRawJson, null, 2));
                  pushToast('success', 'Raw Orders API JSON copied');
                }}
                className="px-2.5 py-1.5 rounded-lg bg-white/10 hover:bg-white/20 text-[#FFF6DE] font-semibold inline-flex items-center gap-1.5 cursor-pointer"
              >
                <Copy className="w-3.5 h-3.5" /> Copy JSON
              </button>
            </div>
          </div>

          {/* Active Filter & Query Parameters */}
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-3">
            <div className="rounded-lg bg-black/35 border border-white/10 p-3 space-y-1.5">
              <div className="font-mono text-[11px] uppercase tracking-wider text-[#E3A21A] font-bold">
                Current Filter &amp; Query Parameters
              </div>
              <pre className="font-mono text-[11px] leading-relaxed text-[#DDEBCB] overflow-x-auto">
                {JSON.stringify(
                  {
                    endpoint: debugRequestUrl || `/api/v1/admin/orders?status=${statusTab}&q=${encodeURIComponent(searchQ)}&fresh=1`,
                    staffRoleHeader: role,
                    statusTab,
                    searchQuery: searchQ,
                    selectedOrderIdsCount: selectedIds.length,
                    bootstrapOrdersTotal: data.orders.length,
                    uiVisibleOrdersCount: orders.length,
                  },
                  null,
                  2
                )}
              </pre>
            </div>

            {/* Diagnostic Summary & Expected vs Actual Schema Diff */}
            <div className="rounded-lg bg-black/35 border border-white/10 p-3 space-y-2">
              <div className="flex items-center justify-between gap-2">
                <span className="font-mono text-[11px] uppercase tracking-wider text-[#E3A21A] font-bold">
                  Supabase &lsquo;orders&rsquo; Diagnostic Test
                </span>
                {diagReport && (
                  <span
                    className={`px-2 py-0.5 rounded font-mono text-[10px] font-bold uppercase ${
                      diagReport.status === 'healthy'
                        ? 'bg-[#16A34A] text-white'
                        : diagReport.status === 'warning'
                          ? 'bg-[#D97706] text-white'
                          : 'bg-[#DC2626] text-white'
                    }`}
                  >
                    {diagReport.status}
                  </span>
                )}
              </div>
              {diagReport ? (
                <div className="space-y-2">
                  <p className="text-[11px] text-[#FFF6DE]/90">{diagReport.summary}</p>
                  <div className="grid grid-cols-2 sm:grid-cols-4 gap-1.5 font-mono text-[10px]">
                    <div className="p-1.5 rounded bg-white/5">DB orders: <strong>{diagReport.counts.supabaseOrdersTableRows}</strong></div>
                    <div className="p-1.5 rounded bg-white/5">DB items: <strong>{diagReport.counts.supabaseOrderItemsRows}</strong></div>
                    <div className="p-1.5 rounded bg-white/5">API rows: <strong>{diagReport.counts.apiOrdersReturned}</strong></div>
                    <div className="p-1.5 rounded bg-white/5">UI shown: <strong>{diagReport.counts.uiVisibleOrders}</strong></div>
                  </div>
                  <div className="space-y-1.5 max-h-56 overflow-y-auto pr-1">
                    {diagReport.findings.map((f) => (
                      <div
                        key={f.code}
                        className={`p-1.5 rounded border text-[11px] ${
                          f.severity === 'error'
                            ? 'bg-[#DC2626]/20 border-[#DC2626]/50 text-[#FCA5A5]'
                            : f.severity === 'warning'
                              ? 'bg-[#D97706]/20 border-[#D97706]/50 text-[#FDE68A]'
                              : 'bg-[#16A34A]/15 border-[#16A34A]/40 text-[#BBF7D0]'
                        }`}
                      >
                        <div className="font-mono font-bold">[{f.code}] {f.title}</div>
                        <div className="opacity-90">{f.detail}</div>
                      </div>
                    ))}
                  </div>
                </div>
              ) : (
                <p className="text-[11px] text-[#FFF6DE]/60 font-mono">Click &ldquo;Run Supabase Diagnostic&rdquo; to inspect schema &amp; query logs.</p>
              )}
            </div>
          </div>

          {/* Schema Comparison & Supabase 'orders' Query Logs */}
          {diagReport && (
            <div className="grid grid-cols-1 lg:grid-cols-2 gap-3">
              <div className="rounded-lg bg-black/35 border border-white/10 p-3 space-y-1.5">
                <div className="font-mono text-[11px] uppercase tracking-wider text-[#E3A21A] font-bold">
                  Expected vs Actual Schema (public.orders)
                </div>
                <div className="font-mono text-[10px] space-y-1 text-[#DDEBCB]">
                  <div>
                    <span className="text-[#FFF6DE]/60">Expected SQL ({diagReport.schemaComparison.expectedSqlColumns.length}):</span>{' '}
                    {diagReport.schemaComparison.expectedSqlColumns.join(', ')}
                  </div>
                  <div>
                    <span className="text-[#FFF6DE]/60">Actual SQL ({diagReport.schemaComparison.actualSqlColumns.length}):</span>{' '}
                    {diagReport.schemaComparison.actualSqlColumns.length > 0
                      ? diagReport.schemaComparison.actualSqlColumns.join(', ')
                      : '(none returned)'}
                  </div>
                  <div>
                    <span className="text-[#FFF6DE]/60">Missing Columns:</span>{' '}
                    <strong className={diagReport.schemaComparison.missingSqlColumns.length > 0 ? 'text-[#FCA5A5]' : 'text-[#86EFAC]'}>
                      {diagReport.schemaComparison.missingSqlColumns.length > 0
                        ? diagReport.schemaComparison.missingSqlColumns.join(', ')
                        : 'None (100% match)'}
                    </strong>
                  </div>
                  <div>
                    <span className="text-[#FFF6DE]/60">RLS Policies (public.orders):</span>{' '}
                    <strong className={diagReport.rlsPolicies.length > 0 ? 'text-[#86EFAC]' : 'text-[#FCA5A5]'}>
                      {diagReport.rlsPolicies.length > 0
                        ? diagReport.rlsPolicies.map((p) => `${p.policyName} (${p.cmd})`).join(', ')
                        : 'None detected'}
                    </strong>
                  </div>
                  {diagReport.rowAnomalies.length > 0 && (
                    <div className="pt-1 text-[#FDE68A]">
                      Row anomalies: {diagReport.rowAnomalies.map((a) => `${a.orderNumber} (${a.issue})`).join(' · ')}
                    </div>
                  )}
                </div>
              </div>

              <div className="rounded-lg bg-black/35 border border-white/10 p-3 space-y-1.5">
                <div className="font-mono text-[11px] uppercase tracking-wider text-[#E3A21A] font-bold">
                  Supabase Query Logs — &lsquo;orders&rsquo; Table ({diagReport.ordersQueryLogs.length})
                </div>
                <div className="max-h-48 overflow-y-auto space-y-1 font-mono text-[10px]">
                  {diagReport.ordersQueryLogs.length === 0 ? (
                    <div className="text-[#FFF6DE]/60">No orders queries logged yet.</div>
                  ) : (
                    diagReport.ordersQueryLogs.slice(0, 10).map((log) => (
                      <div key={log.id} className="p-1.5 rounded bg-white/5 border border-white/10">
                        <div className="flex items-center justify-between gap-2">
                          <span className={log.ok ? 'text-[#86EFAC] font-bold' : 'text-[#FCA5A5] font-bold'}>
                            {log.ok ? 'OK' : 'ERR'} · {log.table}.{log.operation} ({log.rowCount} rows · {log.durationMs}ms)
                          </span>
                          <span className="text-[#FFF6DE]/50">{new Date(log.executedAt).toLocaleTimeString('en-IN')}</span>
                        </div>
                        <div className="text-[#FFF6DE]/75 truncate" title={log.query}>{log.query}</div>
                        {log.error && <div className="text-[#FCA5A5]">{log.error}</div>}
                      </div>
                    ))
                  )}
                </div>
              </div>
            </div>
          )}

          {/* Raw Orders API JSON Response */}
          <div className="rounded-lg bg-black/35 border border-white/10 p-3 space-y-1.5">
            <div className="font-mono text-[11px] uppercase tracking-wider text-[#E3A21A] font-bold">
              Raw JSON Response ({debugRequestUrl || '/api/v1/admin/orders'})
            </div>
            <pre className="font-mono text-[11px] leading-relaxed text-[#FFF6DE]/90 max-h-64 overflow-auto">
              {debugRawJson ? JSON.stringify(debugRawJson, null, 2) : debugLoading ? 'Loading raw API response…' : 'No response captured yet.'}
            </pre>
          </div>
        </section>
      )}

      {/* Filters + Order Pipeline Status Strip + Bulk Action Bar */}
      <div className="rounded-xl bg-white border border-[#4B2E1A]/15 p-3 space-y-2.5">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex flex-wrap gap-1.5" role="tablist" aria-label="Order pipeline status filter">
            {[
              { k: 'all', l: 'All', count: pipelineCounts.total, dotClass: 'bg-[#1F4D36]' },
              { k: 'pending', l: 'Pending', count: pipelineCounts.pending, dotClass: 'bg-amber-500' },
              { k: 'processing', l: 'Processing', count: pipelineCounts.processing, dotClass: 'bg-blue-600' },
              { k: 'shipped', l: 'Shipped', count: pipelineCounts.shipped, dotClass: 'bg-violet-600' },
              { k: 'delivered', l: 'Delivered', count: pipelineCounts.delivered, dotClass: 'bg-emerald-600' },
              { k: 'failed_delivery', l: 'Failed / RTO', count: pipelineCounts.exception, dotClass: 'bg-orange-600' },
              { k: 'cancelled', l: 'Cancelled', count: pipelineCounts.cancelled, dotClass: 'bg-rose-600' },
            ].map((tb) => (
              <Chip key={tb.k} active={statusTab === tb.k} onClick={() => setStatusTab(tb.k)}>
                <span className="inline-flex items-center gap-1.5">
                  <span className={`w-2 h-2 rounded-full ${statusTab === tb.k ? 'bg-[#E3A21A]' : tb.dotClass}`} aria-hidden="true" />
                  <span>{tb.l}</span>
                  <span className={`font-mono text-[10px] ${statusTab === tb.k ? 'text-[#FFF6DE]/85' : 'text-[#4B2E1A]/60'}`}>
                    {tb.count}
                  </span>
                </span>
              </Chip>
            ))}
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <input
              type="search"
              value={searchQ}
              onChange={(e) => setSearchQ(e.target.value)}
              placeholder="Order #, invoice #, phone, AWB..."
              className="min-h-[36px] px-3 rounded-lg bg-[#FFF6DE]/50 border border-[#4B2E1A]/20 text-xs w-56"
            />
          </div>
        </div>

        {selectedIds.length > 0 && (
          <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-[#4B2E1A]/10 text-xs">
            <span className="font-mono font-bold text-[#1F4D36]">{selectedIds.length} orders selected</span>
            <div className="flex flex-wrap gap-2">
              <Button size="sm" variant="forest" onClick={bulkMarkPacked}>
                <PackageCheck className="w-3.5 h-3.5" /> Bulk Mark Packed
              </Button>
              <Button size="sm" variant="secondary" onClick={() => setSlipsModal(true)}>
                <Printer className="w-3.5 h-3.5" /> Packing Slips
              </Button>
              <Button size="sm" variant="secondary" onClick={exportSelectedCsv}>
                <Download className="w-3.5 h-3.5" /> Export CSV
              </Button>
            </div>
          </div>
        )}
      </div>

      {/* High-Density Orders Grid */}
      <div className="rounded-xl bg-white border border-[#4B2E1A]/15 overflow-x-auto">
        <table className="w-full text-xs text-left">
          <thead>
            <tr className="border-b border-[#4B2E1A]/12 bg-[#FFF6DE]/50 text-[11px] uppercase text-[#4B2E1A]/75">
              <th className="p-3 w-9">
                <input
                  type="checkbox"
                  aria-label="Select all orders"
                  checked={orders.length > 0 && selectedIds.length === orders.length}
                  onChange={(e) => setSelectedIds(e.target.checked ? orders.map((o) => o.id) : [])}
                />
              </th>
              <th className="p-3">Order & Date</th>
              <th className="p-3">Customer</th>
              <th className="p-3">Items & FEFO Batch</th>
              <th className="p-3">Status</th>
              <th className="p-3 text-right">Total</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-[#F2E2B8]">
            {orders.length === 0 ? (
              <tr>
                <td colSpan={6} className="p-10 text-center text-xs text-[#4B2E1A]/75">
                  No orders match the current filter. Confirmed storefront or manual orders appear here immediately.
                </td>
              </tr>
            ) : (
              orders.map((o) => (
                <tr
                  key={o.id}
                  onClick={() => openDrawer(o)}
                  className={`cursor-pointer hover:bg-[#FFF6DE]/50 h-[44px] ${recentOrderIds.includes(o.id) ? 'bg-[#E3A21A]/20' : ''}`}
                >
                  <td className="p-3" onClick={(e) => e.stopPropagation()}>
                    <input
                      type="checkbox"
                      aria-label={`Select order ${o.orderNumber}`}
                      checked={selectedIds.includes(o.id)}
                      onChange={(e) =>
                        setSelectedIds((prev) => (e.target.checked ? [...prev, o.id] : prev.filter((id) => id !== o.id)))
                      }
                    />
                  </td>
                  <td className="p-3 font-mono font-bold">
                    <div>{o.orderNumber}</div>
                    <div className="text-[10px] font-normal text-[#4B2E1A]/70">
                      {o.source.toUpperCase()} · {new Date(o.placedAt).toLocaleDateString('en-IN', { day: '2-digit', month: 'short' })}
                    </div>
                  </td>
                  <td className="p-3">
                    <div className="font-bold text-[#1D1B16]">{o.customerName}</div>
                    {o.customerEmail && (
                      <div className="text-[10px] font-semibold text-[#1F4D36] truncate max-w-[160px]">{o.customerEmail}</div>
                    )}
                    <div className="font-mono text-[11px] text-[#4B2E1A]/75 flex items-center gap-1">
                      <span>{o.address?.city || 'Madurai'} · {o.address?.pincode || '625001'}</span>
                      {o.isInsideMadurai || isMaduraiPincode(o.address?.pincode || '', o.address?.city || '') ? (
                        <span className="px-1.5 py-0.2 rounded bg-[#1F4D36] text-[#FFF6DE] text-[9px] font-bold">FREE</span>
                      ) : (
                        <span className="px-1.5 py-0.2 rounded bg-[#F2E2B8] text-[#4B2E1A] text-[9px] font-bold">Delhivery</span>
                      )}
                    </div>
                  </td>
                  <td className="p-3 max-w-xs truncate">
                    {(o.items || []).length > 0
                      ? o.items.map((i) => `${i.qty}× ${i.sizeLabel} ${i.nameEn} [${i.batchNumber}]`).join(', ')
                      : <span className="text-[#4B2E1A]/50 italic">No line items</span>}
                  </td>
                  <td className="p-3">
                    {(() => {
                      const badge = getOrderStatusBadge(o.status);
                      return (
                        <span
                          data-status-stage={badge.stage}
                          className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md border text-[11px] font-bold tracking-tight whitespace-nowrap ${badge.badgeClass}`}
                        >
                          <span className={`w-2 h-2 rounded-full shrink-0 ${badge.dotClass}`} aria-hidden="true" />
                          <span>{badge.label}</span>
                          {badge.subLabel && (
                            <span className="font-mono text-[10px] font-semibold opacity-80">· {badge.subLabel}</span>
                          )}
                        </span>
                      );
                    })()}
                  </td>
                  <td className="p-3 text-right font-mono font-bold tabular-nums">{formatINR(o.totalPaise)}</td>
                </tr>
              ))
            )}
          </tbody>
        </table>
      </div>

      {/* Order Detail Drawer */}
      <Drawer open={!!drawerOrder} onClose={() => setDrawerOrder(null)} title={drawerOrder ? `Order ${drawerOrder.orderNumber}` : ''} widthClass="w-full sm:w-[500px]">
        {drawerOrder && (
          <div className="space-y-4 text-xs">
            <div className="rounded-xl bg-white p-3.5 border border-[#4B2E1A]/15 space-y-1.5">
              <div className="flex items-center justify-between gap-2">
                <span className="font-bold text-sm">{drawerOrder.customerName}</span>
                <div className="flex items-center gap-2">
                  {(() => {
                    const badge = getOrderStatusBadge(drawerOrder.status);
                    return (
                      <span
                        data-status-stage={badge.stage}
                        className={`inline-flex items-center gap-1.5 px-2 py-0.5 rounded-md border text-[10px] font-bold ${badge.badgeClass}`}
                      >
                        <span className={`w-1.5 h-1.5 rounded-full ${badge.dotClass}`} aria-hidden="true" />
                        <span>{badge.label}</span>
                        {badge.subLabel && <span className="opacity-80">· {badge.subLabel}</span>}
                      </span>
                    );
                  })()}
                  <span className="font-mono text-[#1F4D36] font-bold">{drawerOrder.invoiceNumber}</span>
                </div>
              </div>
              <div className="font-mono text-[#4B2E1A]/80">
                {drawerOrder.customerPhone}
                {drawerOrder.customerEmail ? ` · Google: ${drawerOrder.customerEmail}` : ''}
              </div>
              <p className="text-[#4B2E1A]/80">
                {drawerOrder.address.line1}, {drawerOrder.address.city}, {drawerOrder.address.state} - {drawerOrder.address.pincode}
              </p>
              <div className="pt-1 flex flex-wrap items-center gap-1.5">
                {drawerOrder.isInsideMadurai || isMaduraiPincode(drawerOrder.address.pincode, drawerOrder.address.city) ? (
                  <span className="px-2 py-0.5 rounded bg-[#DDEBCB] text-[#1F4D36] text-[10px] font-bold">
                    Inside Madurai ({drawerOrder.address.pincode}) · FREE Local Mill Delivery (₹0)
                  </span>
                ) : (
                  <span className="px-2 py-0.5 rounded bg-[#FFF6DE] border border-[#4B2E1A]/20 text-[#4B2E1A] text-[10px] font-bold">
                    {drawerOrder.delhiveryZone || drawerOrder.courierName || 'Delhivery Surface'} · Shipping: {formatINR(drawerOrder.shippingPaise)}
                  </span>
                )}
              </div>
              {drawerOrder.awbNumber && (
                <div className="font-mono text-[11px] text-[#1F4D36] pt-1">
                  AWB: <strong>{drawerOrder.awbNumber}</strong> ({drawerOrder.courierName})
                </div>
              )}
              <div className="pt-2 flex flex-wrap gap-2">
                <a href={`/api/v1/orders/${drawerOrder.id}/invoice`} target="_blank" rel="noreferrer" className="px-3 py-1.5 rounded-lg bg-[#FFF6DE] border border-[#4B2E1A]/20 font-bold">
                  Print GST Invoice
                </a>
                <a href={`https://wa.me/${drawerOrder.customerPhone.replace(/\D/g, '')}`} target="_blank" rel="noreferrer" className="px-3 py-1.5 rounded-lg bg-[#1F4D36] text-[#FFF6DE] font-bold">
                  WhatsApp Customer
                </a>
              </div>
            </div>

            {/* Order Invoice Totals */}
            <div className="rounded-xl bg-white p-3.5 border border-[#4B2E1A]/15 space-y-2">
              <div className="flex items-center justify-between font-bold">
                <span>Order Value Breakdown</span>
                <span className="font-mono uppercase text-[#1F4D36]">{drawerOrder.source}</span>
              </div>
              <div className="grid grid-cols-3 gap-2 font-mono text-[11px] bg-[#FFF6DE]/50 p-2 rounded-lg tabular-nums">
                <div>Taxable: {formatINR(drawerOrder.taxableValuePaise)}</div>
                <div>GST: {formatINR(drawerOrder.taxPaise)}</div>
                <div className="font-bold text-right">Total: {formatINR(drawerOrder.totalPaise)}</div>
              </div>
            </div>

            {/* Packing Checklist */}
            {drawerOrder.status === 'confirmed' && (
              <div className="rounded-xl bg-white p-3.5 border-2 border-[#E3A21A] space-y-2">
                <h3 className="font-bold text-sm text-[#1F4D36]">Mandatory Leak-Proof Packing Checklist</h3>
                {[
                  { label: 'Right items & FEFO batch checked', state: chkItems, set: setChkItems },
                  { label: 'Induction seal & leak-proof cap tight', state: chkSeal, set: setChkSeal },
                  { label: 'Honeycomb wrap photo captured', state: chkPhoto, set: setChkPhoto },
                  { label: 'Printed GST invoice placed inside box', state: chkInvoice, set: setChkInvoice },
                ].map((c) => (
                  <label key={c.label} className="flex items-center gap-2 font-medium cursor-pointer">
                    <input type="checkbox" checked={c.state} onChange={(e) => c.set(e.target.checked)} className="w-4 h-4 accent-[#1F4D36]" />
                    <span>{c.label}</span>
                  </label>
                ))}
                <Button className="w-full mt-1" onClick={() => transitionOrder(drawerOrder.id, 'packed')}>
                  <PackageCheck className="w-4 h-4" /> Complete Checklist &amp; Mark Packed
                </Button>
              </div>
            )}

            {/* Courier Selector for Dispatch */}
            {drawerOrder.status === 'packed' && (
              <div className="rounded-xl bg-white p-3.5 border-2 border-[#1F4D36] space-y-2.5">
                <h3 className="font-bold text-sm text-[#1F4D36]">Book Courier Shipment</h3>
                <div className="grid grid-cols-2 gap-2">
                  <div>
                    <label className="text-[11px] font-semibold">Courier Partner</label>
                    <select
                      value={shipCourier}
                      onChange={(e) => setShipCourier(e.target.value)}
                      className="w-full min-h-[36px] px-2.5 rounded-lg border border-[#4B2E1A]/20 mt-1"
                    >
                      {activeCouriers.map((cp) => (
                        <option key={cp.id} value={cp.code}>{cp.name} ({formatINR(cp.baseRatePaise)})</option>
                      ))}
                    </select>
                  </div>
                  <Input label="Weight (grams)" type="number" min={250} value={shipWeight} onChange={(e) => setShipWeight(Number(e.target.value))} />
                </div>
                <Button size="sm" variant="forest" className="w-full" onClick={() => createShipmentForOrder(drawerOrder.id)}>
                  <Truck className="w-4 h-4" /> Create Shipment &amp; Generate AWB
                </Button>
              </div>
            )}

            {/* Items & FEFO Batches */}
            <div className="space-y-1.5">
              <h4 className="font-bold uppercase text-[#4B2E1A]/75">Items &amp; FEFO Batches</h4>
              {drawerOrder.items.map((it) => {
                const prod = data.products.find((p) => p.id === it.productId);
                const img = it.image || (prod ? getVariantImage(prod, { sizeLabel: it.sizeLabel }) : '');
                return (
                  <div key={it.id} className="p-2.5 rounded-lg bg-white border border-[#4B2E1A]/12 flex items-center justify-between gap-2">
                    <div className="flex items-center gap-2.5 min-w-0">
                      {img && <img src={img} alt={it.nameEn} className="w-8 h-8 rounded object-contain bg-[#FFF6DE]" />}
                      <div className="min-w-0">
                        <div className="font-semibold truncate">{it.qty}× {it.nameEn} ({it.sizeLabel})</div>
                        <div className="font-mono text-[10px] text-[#1F4D36]">Batch: {it.batchNumber}</div>
                      </div>
                    </div>
                    <span className="font-mono font-bold tabular-nums shrink-0">{formatINR(it.unitPricePaise * it.qty)}</span>
                  </div>
                );
              })}
            </div>

            {/* Event Timeline */}
            <div className="space-y-1.5">
              <h4 className="font-bold uppercase text-[#4B2E1A]/75">Order Activity Timeline</h4>
              <div className="rounded-xl bg-white border border-[#4B2E1A]/12 divide-y divide-[#F2E2B8]">
                {drawerOrder.events.map((ev) => (
                  <div key={ev.id} className="p-2.5 flex items-start justify-between gap-2">
                    <div>
                      <div className="font-semibold">{ev.message}</div>
                      <div className="text-[10px] text-[#4B2E1A]/70">{ev.actorName} ({ev.actor})</div>
                    </div>
                    <span className="font-mono text-[10px] text-[#4B2E1A]/70 shrink-0">
                      {new Date(ev.createdAt).toLocaleString('en-IN', { day: '2-digit', month: 'short', hour: '2-digit', minute: '2-digit' })}
                    </span>
                  </div>
                ))}
              </div>
            </div>

            {['pending_payment', 'confirmed', 'packed'].includes(drawerOrder.status) && (
              <Button variant="danger" size="sm" onClick={() => transitionOrder(drawerOrder.id, 'cancelled')}>
                Cancel Order &amp; Restore Batch Stock
              </Button>
            )}
          </div>
        )}
      </Drawer>

      {/* Multi-Item Manual Phone/WhatsApp Order Modal */}
      <Modal open={manualModal} onClose={() => setManualModal(false)} title="Enter Manual WhatsApp / Phone Order" maxWidth="max-w-2xl">
        <form onSubmit={submitManualOrder} className="space-y-3.5 text-xs">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <Input label="Customer Name" required value={mName} onChange={(e) => setMName(e.target.value)} />
            <Input label="Mobile (+91)" required value={mPhone} onChange={(e) => setMPhone(e.target.value)} placeholder="9876543210" />
          </div>
          <Input label="Delivery Street Address" required value={mLine1} onChange={(e) => setMLine1(e.target.value)} />
          <div className="grid grid-cols-3 gap-2.5">
            <Input label="City" value={mCity} onChange={(e) => setMCity(e.target.value)} />
            <Input label="State" value={mState} onChange={(e) => setMState(e.target.value)} />
            <Input label="Pincode" maxLength={6} value={mPin} onChange={(e) => setMPin(e.target.value)} />
          </div>

          {/* Multi-Line Items Builder */}
          <div className="space-y-2 rounded-xl bg-[#FFF6DE]/50 border border-[#4B2E1A]/15 p-3">
            <div className="flex items-center justify-between">
              <span className="font-bold uppercase text-[#1F4D36]">Order Items &amp; Pack Sizes</span>
              <Button
                type="button"
                size="sm"
                variant="secondary"
                onClick={() => {
                  const p = data.products[0];
                  if (p?.variants[0]) setMLines((prev) => [...prev, { productId: p.id, variantId: p.variants[0].id, qty: 1 }]);
                }}
              >
                <Plus className="w-3.5 h-3.5" /> Add Item
              </Button>
            </div>
            {mLines.map((line, idx) => {
              const prod = data.products.find((p) => p.id === line.productId) || data.products[0];
              return (
                <div key={idx} className="grid grid-cols-12 gap-2 items-center">
                  <select
                    value={line.productId}
                    aria-label={`Item ${idx + 1} product`}
                    onChange={(e) => {
                      const nextP = data.products.find((pr) => pr.id === e.target.value);
                      setMLines((prev) =>
                        prev.map((item, i) =>
                          i === idx ? { ...item, productId: e.target.value, variantId: nextP?.variants[0]?.id || '' } : item
                        )
                      );
                    }}
                    className="col-span-5 min-h-[38px] px-2.5 rounded-lg bg-white border border-[#4B2E1A]/20 text-xs"
                  >
                    {data.products.map((p) => (
                      <option key={p.id} value={p.id}>{p.nameEn}</option>
                    ))}
                  </select>
                  <select
                    value={line.variantId}
                    aria-label={`Item ${idx + 1} size`}
                    onChange={(e) =>
                      setMLines((prev) => prev.map((item, i) => (i === idx ? { ...item, variantId: e.target.value } : item)))
                    }
                    className="col-span-4 min-h-[38px] px-2.5 rounded-lg bg-white border border-[#4B2E1A]/20 text-xs"
                  >
                    {prod?.variants.map((v) => (
                      <option key={v.id} value={v.id}>{v.sizeLabel} ({formatINR(v.pricePaise)})</option>
                    ))}
                  </select>
                  <input
                    type="number"
                    min={1}
                    aria-label={`Item ${idx + 1} qty`}
                    value={line.qty}
                    onChange={(e) =>
                      setMLines((prev) => prev.map((item, i) => (i === idx ? { ...item, qty: Math.max(1, Number(e.target.value)) } : item)))
                    }
                    className="col-span-2 min-h-[38px] px-2 rounded-lg bg-white border border-[#4B2E1A]/20 text-center font-mono"
                  />
                  <button
                    type="button"
                    aria-label={`Remove item ${idx + 1}`}
                    disabled={mLines.length <= 1}
                    onClick={() => setMLines((prev) => prev.filter((_, i) => i !== idx))}
                    className="col-span-1 flex items-center justify-center text-[#DC2626] disabled:opacity-30 cursor-pointer"
                  >
                    <Trash2 className="w-4 h-4" />
                  </button>
                </div>
              );
            })}
          </div>

          <Input label="Staff Note (Optional)" value={mNotes} onChange={(e) => setMNotes(e.target.value)} placeholder="e.g. Urgent Madurai dispatch" />

          {manualBreakdown && (
            <div className="rounded-xl bg-white border border-[#4B2E1A]/15 p-3 font-mono text-xs flex flex-wrap items-center justify-between gap-2 tabular-nums">
              <span>Subtotal: {formatINR(manualBreakdown.subtotalPaise)}</span>
              <span className="font-bold text-[#1F4D36]">
                {manualBreakdown.isInsideMadurai
                  ? `Madurai (${mPin}): FREE (₹0)`
                  : `Delhivery (${mPin}): ${manualBreakdown.shippingPaise === 0 ? 'FREE' : formatINR(manualBreakdown.shippingPaise)}`}
              </span>
              <span>GST: {formatINR(manualBreakdown.taxPaise)}</span>
              <span className="font-bold text-sm text-[#1F4D36]">Total: {formatINR(manualBreakdown.totalPaise)}</span>
            </div>
          )}

          <Button type="submit" className="w-full">Create Order &amp; Deduct FEFO Stock</Button>
        </form>
      </Modal>

      {/* Packing Slips Print Modal */}
      <Modal open={slipsModal} onClose={() => setSlipsModal(false)} title={`Printable Packing Slips (${selectedIds.length})`} maxWidth="max-w-2xl">
        <div className="space-y-3 max-h-[65vh] overflow-y-auto">
          {data.orders
            .filter((o) => selectedIds.includes(o.id))
            .map((o) => (
              <div key={o.id} className="p-4 rounded-xl border border-[#4B2E1A]/20 bg-white space-y-2 text-xs">
                <div className="flex justify-between font-mono font-bold border-b border-[#4B2E1A]/10 pb-1.5">
                  <span>{o.orderNumber} · {o.invoiceNumber}</span>
                  <span>{formatINR(o.totalPaise)}</span>
                </div>
                <div className="font-semibold">Ship To: {o.customerName} ({o.customerPhone}) — {o.address.line1}, {o.address.city} {o.address.pincode}</div>
                <ul className="list-disc pl-4 font-mono">
                  {o.items.map((it) => (
                    <li key={it.id}>{it.qty}× {it.nameEn} ({it.sizeLabel}) — Batch {it.batchNumber}</li>
                  ))}
                </ul>
              </div>
            ))}
          <Button className="w-full" onClick={() => window.print()}>
            <Printer className="w-4 h-4" /> Print Selected Slips
          </Button>
        </div>
      </Modal>
    </div>
  );
};
