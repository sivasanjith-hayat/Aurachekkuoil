import React, { useMemo, useState } from 'react';
import {
  AlertTriangle,
  ArrowUpRight,
  Check,
  Edit3,
  Plus,
  RefreshCw,
  TrendingUp,
} from 'lucide-react';
import {
  buildAdminRevenueSeries,
  buildProductPerformanceSummary,
  formatINR,
  getVariantImage,
} from '../../shared/businessRules';
import { CountUpNumber } from '../../components/SignatureAnimations';
import { Button, Chip, Input, Modal } from '../../components/UI';
import { useStore } from '../../context/StoreContext';
import { useAdmin } from './AdminContext';

export const AdminDashboard: React.FC<{ onNavigateSection: (s: string) => void }> = ({ onNavigateSection }) => {
  const { pushToast } = useStore();
  const { data, recentOrderIds, adminFetch, refreshAdmin, setPendingQuickAction, setFocusedEntityId } = useAdmin();
  const [chartDays, setChartDays] = useState<7 | 30>(7);
  const [hoveredIdx, setHoveredIdx] = useState<number | null>(null);
  const [goalModal, setGoalModal] = useState(false);
  const [goalInr, setGoalInr] = useState('');

  const perfRows = useMemo(
    () => (data ? buildProductPerformanceSummary(data.orders, data.products) : []),
    [data]
  );

  const tightestVariants = useMemo(() => {
    if (!data) return [];
    const list: Array<{ productId: string; productName: string; image: string; variantId: string; sku: string; sizeLabel: string; available: number; minLevel: number }> = [];
    for (const p of data.products) {
      for (const v of p.variants) {
        const available = Math.max(0, v.onHand - v.reserved);
        list.push({
          productId: p.id,
          productName: p.nameEn,
          image: getVariantImage(p, v),
          variantId: v.id,
          sku: v.sku,
          sizeLabel: v.sizeLabel,
          available,
          minLevel: v.minLevel,
        });
      }
    }
    return list.sort((a, b) => a.available - b.minLevel - (b.available - b.minLevel)).slice(0, 6);
  }, [data]);

  if (!data) return null;

  const { kpis, orders, settings } = data;
  const dailyGoalPaise = settings.dailySalesGoalPaise || 4500000;
  const goalPct = Math.min(100, Math.round((kpis.todaySalesPaise / dailyGoalPaise) * 100));
  const series = buildAdminRevenueSeries(orders, chartDays);
  const displaySeries = chartDays === 30 ? series.filter((_, idx) => idx % 3 === 2 || idx === series.length - 1) : series;
  const maxRevPaise = Math.max(0, ...displaySeries.map((p) => p.revenuePaise));
  const periodRevenue = series.reduce((s, p) => s + p.revenuePaise, 0);
  const periodOrders = series.reduce((s, p) => s + p.ordersCount, 0);
  const periodAov = periodOrders > 0 ? Math.round(periodRevenue / periodOrders) : 0;

  const activeCourierCount = data.courierPartners.filter((c) => c.isActive).length;

  const pipelineCounts = {
    confirmed: orders.filter((o) => o.status === 'confirmed' || o.status === 'cod_pending_otp' || o.status === 'pending_payment').length,
    packed: orders.filter((o) => o.status === 'packed').length,
    inTransit: orders.filter((o) => o.status === 'shipped' || o.status === 'out_for_delivery').length,
    delivered: orders.filter((o) => o.status === 'delivered').length,
    rto: orders.filter((o) => o.status === 'failed_delivery' || o.status === 'rto' || o.status === 'rto_received').length,
  };

  const saveDailyGoal = async (e: React.FormEvent) => {
    e.preventDefault();
    const nextPaise = Math.max(100000, Math.round(Number(goalInr || 0) * 100));
    const res = await adminFetch('/api/v1/admin/settings', {
      method: 'PUT',
      body: JSON.stringify({ ...settings, dailySalesGoalPaise: nextPaise }),
    });
    if (res.ok) {
      setGoalModal(false);
      await refreshAdmin();
      pushToast('success', `Daily revenue goal updated to ${formatINR(nextPaise)}`);
    }
  };

  return (
    <div className="space-y-5">
      {/* Header */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="font-display text-2xl font-bold tracking-tight">Store Control Room</h1>
          <p className="text-xs text-[#4B2E1A]/75">
            Signed in as <strong>{data.currentStaff.name}</strong> ({data.currentStaff.role}) · {orders.length} total orders recorded
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2 w-full sm:w-auto">
          <Button
            size="sm"
            variant="secondary"
            onClick={() => {
              setPendingQuickAction('manual_order');
              onNavigateSection('orders');
            }}
          >
            <Plus className="w-3.5 h-3.5" /> Manual Order
          </Button>
          <Button size="sm" onClick={() => onNavigateSection('orders')}>
            Orders Queue <ArrowUpRight className="w-3.5 h-3.5" />
          </Button>
        </div>
      </div>

      {/* 6 KPI Strip */}
      <div className="grid grid-cols-2 md:grid-cols-3 lg:grid-cols-6 gap-3">
        {[
          {
            label: "Today's Orders",
            val: kpis.todayOrders,
            sub: `All-time: ${orders.length}`,
            sec: 'orders',
            state: 'normal' as const,
          },
          {
            label: "Today's Sales",
            valStr: formatINR(kpis.todaySalesPaise),
            sub: `All-time: ${formatINR(orders.filter((o) => o.status !== 'cancelled').reduce((s, o) => s + o.totalPaise, 0))}`,
            sec: 'reports',
            state: 'ok' as const,
          },
          { label: 'Orders to Pack', val: kpis.toPack, sub: 'Confirmed queue', sec: 'packing', state: kpis.toPack > 0 ? ('warn' as const) : ('normal' as const) },
          { label: 'Ready to Ship', val: kpis.toShip, sub: 'Packed orders', sec: 'shipping', state: kpis.toShip > 0 ? ('warn' as const) : ('normal' as const) },
          { label: 'Low Stock SKUs', val: kpis.lowStockCount, sub: 'Below min level', sec: 'stock', state: kpis.lowStockCount > 0 ? ('danger' as const) : ('normal' as const) },
          { label: 'Failed / RTO', val: kpis.failedDeliveries, sub: 'Needs NDR action', sec: 'shipping', state: kpis.failedDeliveries > 0 ? ('danger' as const) : ('normal' as const) },
        ].map((kpi) => (
          <button
            key={kpi.label}
            type="button"
            onClick={() => onNavigateSection(kpi.sec)}
            className="text-left rounded-xl bg-white p-3.5 border border-[#4B2E1A]/15 hover:border-[#1F4D36] transition cursor-pointer"
          >
            <div className="text-[11px] font-semibold text-[#4B2E1A]/75">{kpi.label}</div>
            <div
              className={`font-mono text-2xl font-bold mt-1 tabular-nums ${
                kpi.state === 'danger'
                  ? 'text-[#DC2626]'
                  : kpi.state === 'warn'
                    ? 'text-[#D97706]'
                    : kpi.state === 'ok'
                      ? 'text-[#16A34A]'
                      : 'text-[#1D1B16]'
              }`}
            >
              {kpi.valStr ? kpi.valStr : <CountUpNumber value={kpi.val || 0} />}
            </div>
            <div className="text-[10px] font-mono text-[#4B2E1A]/65 mt-0.5 tabular-nums">{kpi.sub}</div>
          </button>
        ))}
      </div>

      {/* 5-Stage Fulfillment Pipeline Strip */}
      <div className="rounded-xl bg-white border border-[#4B2E1A]/15 p-3.5">
        <div className="flex items-center justify-between mb-2.5">
          <span className="text-[11px] font-bold uppercase tracking-wider text-[#4B2E1A]/70">Live Fulfillment Pipeline</span>
          <span className="text-[11px] text-[#4B2E1A]/70">Click any stage to open queue</span>
        </div>
        <div className="grid grid-cols-2 sm:grid-cols-5 gap-2">
          {[
            { label: '1. Confirmed (To Pack)', count: pipelineCounts.confirmed, sec: 'packing', tone: 'border-[#D97706]/40 bg-[#FFF6DE]/50' },
            { label: '2. Packed (To Ship)', count: pipelineCounts.packed, sec: 'shipping', tone: 'border-[#1F4D36]/30 bg-[#DDEBCB]/40' },
            { label: '3. In Transit', count: pipelineCounts.inTransit, sec: 'shipping', tone: 'border-[#4B2E1A]/15 bg-white' },
            { label: '4. Delivered', count: pipelineCounts.delivered, sec: 'orders', tone: 'border-[#16A34A]/30 bg-[#DDEBCB]/25' },
            { label: '5. Failed / RTO', count: pipelineCounts.rto, sec: 'shipping', tone: pipelineCounts.rto > 0 ? 'border-[#DC2626]/40 bg-[#DC2626]/5' : 'border-[#4B2E1A]/15 bg-white' },
          ].map((stage) => (
            <button
              key={stage.label}
              type="button"
              onClick={() => onNavigateSection(stage.sec)}
              className={`rounded-lg border p-2.5 text-left hover:border-[#1F4D36] transition cursor-pointer ${stage.tone}`}
            >
              <div className="text-[11px] font-semibold text-[#4B2E1A]/80 truncate">{stage.label}</div>
              <div className="font-mono text-lg font-bold tabular-nums mt-0.5">{stage.count}</div>
            </button>
          ))}
        </div>
      </div>

      {/* Revenue Chart + Daily Goal & Needs Attention */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
        <div className="lg:col-span-8 rounded-xl bg-white p-4 border border-[#4B2E1A]/15 space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h2 className="font-display text-base font-bold flex items-center gap-1.5">
                <TrendingUp className="w-4 h-4 text-[#1F4D36]" /> Revenue Trend ({chartDays} Days)
              </h2>
              <p className="text-[11px] text-[#4B2E1A]/75 font-mono tabular-nums mt-0.5">
                Period: {formatINR(periodRevenue)} · {periodOrders} orders · AOV {formatINR(periodAov)}
              </p>
            </div>
            <div className="flex gap-1.5">
              <Chip active={chartDays === 7} onClick={() => setChartDays(7)}>7 Days</Chip>
              <Chip active={chartDays === 30} onClick={() => setChartDays(30)}>30 Days</Chip>
            </div>
          </div>

          {maxRevPaise === 0 ? (
            <div className="h-44 rounded-lg bg-[#FFF6DE]/50 border border-dashed border-[#4B2E1A]/20 flex flex-col items-center justify-center text-center p-4">
              <div className="font-display text-base font-bold text-[#1D1B16]">₹0 Revenue Logged Yet</div>
              <p className="text-xs text-[#4B2E1A]/75 mt-1 max-w-sm">
                Daily bars update live as storefront checkouts or manual phone orders are confirmed.
              </p>
              <Button
                size="sm"
                variant="secondary"
                className="mt-3"
                onClick={() => {
                  setPendingQuickAction('manual_order');
                  onNavigateSection('orders');
                }}
              >
                <Plus className="w-3.5 h-3.5" /> Enter Manual Order
              </Button>
            </div>
          ) : (
            <div className="h-44 flex items-end gap-2 pt-6 relative">
              {displaySeries.map((pt, idx) => {
                const heightPct = pt.revenuePaise === 0 ? 4 : Math.max(12, Math.round((pt.revenuePaise / maxRevPaise) * 100));
                const isHover = hoveredIdx === idx;
                return (
                  <div
                    key={pt.dateKey}
                    onMouseEnter={() => setHoveredIdx(idx)}
                    onMouseLeave={() => setHoveredIdx(null)}
                    className="flex-1 flex flex-col items-center gap-1 h-full justify-end relative"
                  >
                    {isHover && (
                      <div className="absolute -top-2 z-10 px-2 py-1 rounded bg-[#1D1B16] text-[#FFF6DE] font-mono text-[10px] whitespace-nowrap tabular-nums">
                        {pt.label}: {formatINR(pt.revenuePaise)} ({pt.ordersCount})
                      </div>
                    )}
                    <span className="text-[10px] font-mono font-bold text-[#1F4D36] tabular-nums">
                      {pt.revenuePaise > 0 ? formatINR(pt.revenuePaise) : '₹0'}
                    </span>
                    <div
                      className={`w-full rounded-t-md transition-all duration-200 ${isHover ? 'bg-[#E3A21A]' : 'bg-[#1F4D36]'}`}
                      style={{ height: `${heightPct}%` }}
                    />
                    <span className="text-[10px] font-mono text-[#4B2E1A]/70 truncate max-w-full">{pt.label}</span>
                  </div>
                );
              })}
            </div>
          )}
        </div>

        <div className="lg:col-span-4 space-y-4">
          <div className="rounded-xl bg-[#1F4D36] text-[#FFF6DE] p-4 flex items-center justify-between gap-3 border border-[#4B2E1A]/15">
            <div className="min-w-0">
              <div className="flex items-center gap-2">
                <span className="text-[10px] font-bold uppercase tracking-wider text-[#E3A21A]">Daily Sales Goal</span>
                <button
                  type="button"
                  aria-label="Edit Daily Sales Goal"
                  onClick={() => {
                    setGoalInr(String(Math.round(dailyGoalPaise / 100)));
                    setGoalModal(true);
                  }}
                  className="text-[#DDEBCB] hover:text-[#E3A21A] cursor-pointer"
                >
                  <Edit3 className="w-3.5 h-3.5" />
                </button>
              </div>
              <h3 className="font-mono text-2xl font-bold mt-1 tabular-nums">{goalPct}% Reached</h3>
              <p className="font-mono text-xs text-[#DDEBCB] mt-0.5 tabular-nums">Target: {formatINR(dailyGoalPaise)}</p>
            </div>
            <svg width="72" height="72" viewBox="0 0 80 80" className="shrink-0">
              <circle cx="40" cy="40" r="32" stroke="rgba(255,255,255,0.2)" strokeWidth="8" fill="none" />
              <circle
                cx="40"
                cy="40"
                r="32"
                stroke="#E3A21A"
                strokeWidth="8"
                fill="none"
                strokeLinecap="round"
                strokeDasharray={`${2 * Math.PI * 32}`}
                strokeDashoffset={`${2 * Math.PI * 32 * (1 - goalPct / 100)}`}
                transform="rotate(-90 40 40)"
              />
            </svg>
          </div>

          <div className="rounded-xl bg-white p-4 border border-[#4B2E1A]/15 space-y-2">
            <h3 className="font-display text-sm font-bold">Needs Attention</h3>
            {[
              { label: 'Open Leakage Claims', val: data.claims.filter((c) => c.status === 'open').length, sec: 'claims', red: true },
              { label: 'Batches Near Expiry', val: data.batches.filter((b) => b.status === 'near_expiry').length, sec: 'stock', red: true },
              { label: 'Wholesale Trade Leads', val: data.wholesaleEnquiriesCount || 0, sec: 'customers', red: false },
            ].map((item) => (
              <button
                key={item.label}
                type="button"
                onClick={() => onNavigateSection(item.sec)}
                className="w-full px-3 py-2 rounded-lg bg-[#FFF6DE]/50 hover:bg-[#FFF6DE] border border-[#4B2E1A]/10 text-xs font-semibold flex justify-between items-center cursor-pointer"
              >
                <span>{item.label}</span>
                <span className={`font-mono font-bold tabular-nums ${item.red && item.val > 0 ? 'text-[#DC2626]' : 'text-[#1F4D36]'}`}>
                  {item.val}
                </span>
              </button>
            ))}
          </div>
        </div>
      </div>

      {/* SKU Performance Leaderboard + Tightest Inventory SKUs */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
        <div className="lg:col-span-7 rounded-xl bg-white border border-[#4B2E1A]/15 overflow-hidden">
          <div className="px-4 py-3 border-b border-[#4B2E1A]/12 flex items-center justify-between">
            <h2 className="font-display text-base font-bold">SKU Revenue &amp; Margin Leaderboard</h2>
            <button type="button" onClick={() => onNavigateSection('reports')} className="text-xs font-bold text-[#1F4D36] hover:underline cursor-pointer">
              Full GST &amp; Profit Report →
            </button>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-xs text-left">
              <thead>
                <tr className="border-b border-[#4B2E1A]/12 bg-[#FFF6DE]/50 text-[11px] uppercase text-[#4B2E1A]/75">
                  <th className="py-2.5 px-3">Product</th>
                  <th className="py-2.5 px-3 text-right">Sold</th>
                  <th className="py-2.5 px-3 text-right">Gross Rev</th>
                  <th className="py-2.5 px-3 text-right">Net Profit</th>
                  <th className="py-2.5 px-3 text-right">Stock</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#F2E2B8] font-mono tabular-nums">
                {perfRows.slice(0, 6).map((row) => (
                  <tr
                    key={row.productId}
                    onClick={() => {
                      setFocusedEntityId(row.productId);
                      onNavigateSection('products');
                    }}
                    className="hover:bg-[#FFF6DE]/40 cursor-pointer h-[40px]"
                  >
                    <td className="py-2 px-3 font-sans font-semibold text-[#1D1B16]">{row.nameEn}</td>
                    <td className="py-2 px-3 text-right">{row.unitsSold}</td>
                    <td className="py-2 px-3 text-right">{formatINR(row.grossRevenuePaise)}</td>
                    <td className="py-2 px-3 text-right text-[#16A34A] font-bold">
                      {formatINR(row.netProfitPaise)} {row.unitsSold > 0 ? `(${row.marginPercent}%)` : ''}
                    </td>
                    <td className="py-2 px-3 text-right">{row.availableUnits}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>

        <div className="lg:col-span-5 rounded-xl bg-white border border-[#4B2E1A]/15 p-4 space-y-2.5">
          <div className="flex items-center justify-between">
            <h2 className="font-display text-base font-bold">Tightest Inventory SKUs</h2>
            <Button
              size="sm"
              variant="secondary"
              onClick={() => {
                setPendingQuickAction('new_batch');
                onNavigateSection('stock');
              }}
            >
              + Log Mill Batch
            </Button>
          </div>
          <div className="space-y-2">
            {tightestVariants.map((item) => {
              const isLow = item.available <= item.minLevel;
              return (
                <div key={item.variantId} className="flex items-center justify-between gap-2.5 p-2 rounded-lg border border-[#4B2E1A]/12 bg-[#FFF6DE]/30">
                  <div className="flex items-center gap-2.5 min-w-0">
                    <img src={item.image} alt={item.productName} className="w-8 h-8 rounded object-contain bg-white border border-[#4B2E1A]/10 shrink-0" />
                    <div className="min-w-0">
                      <div className="text-xs font-bold truncate">{item.productName} · {item.sizeLabel}</div>
                      <div className="font-mono text-[10px] text-[#4B2E1A]/70">{item.sku} · Min {item.minLevel}</div>
                    </div>
                  </div>
                  <span className={`font-mono text-xs font-bold tabular-nums shrink-0 ${isLow ? 'text-[#DC2626]' : 'text-[#1F4D36]'}`}>
                    {isLow && <AlertTriangle className="w-3 h-3 inline mr-1" />}
                    {item.available} left
                  </span>
                </div>
              );
            })}
          </div>
        </div>
      </div>

      {/* Live Orders + Readiness Checklist */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
        <div className="lg:col-span-8 rounded-xl bg-white p-4 border border-[#4B2E1A]/15">
          <div className="flex items-center justify-between mb-3">
            <h2 className="font-display text-base font-bold">Recent Orders Stream</h2>
            <button type="button" onClick={() => onNavigateSection('orders')} className="text-xs font-bold text-[#1F4D36] hover:underline cursor-pointer">
              Manage All ({orders.length}) →
            </button>
          </div>
          <div className="space-y-2">
            {orders.length === 0 ? (
              <div className="p-6 rounded-lg bg-[#FFF6DE]/40 border border-dashed border-[#4B2E1A]/20 text-center text-xs text-[#4B2E1A]/80">
                No customer orders yet. Confirmed storefront or manual orders appear here in real time.
              </div>
            ) : (
              orders.slice(0, 6).map((o) => {
                const isFresh = recentOrderIds.includes(o.id);
                return (
                  <button
                    key={o.id}
                    type="button"
                    onClick={() => {
                      setFocusedEntityId(o.id);
                      onNavigateSection('orders');
                    }}
                    className={`w-full text-left p-3 rounded-lg border flex flex-wrap items-center justify-between gap-2 transition cursor-pointer ${
                      isFresh ? 'bg-[#E3A21A]/20 border-[#E3A21A]' : 'bg-white border-[#4B2E1A]/12 hover:bg-[#FFF6DE]/40'
                    }`}
                  >
                    <div>
                      <div className="font-mono font-bold text-xs">{o.orderNumber} · {o.customerName}</div>
                      <div className="text-xs text-[#4B2E1A]/75">{o.items.map((i) => `${i.qty}× ${i.sizeLabel} ${i.nameEn}`).join(', ')}</div>
                    </div>
                    <div className="flex items-center gap-2.5">
                      <span className="font-mono font-bold text-xs tabular-nums">{formatINR(o.totalPaise)}</span>
                      <span className="px-2 py-0.5 rounded bg-[#DDEBCB] text-[#1F4D36] text-[10px] font-bold uppercase">
                        {o.status.replace(/_/g, ' ')}
                      </span>
                    </div>
                  </button>
                );
              })
            )}
          </div>
        </div>

        <div className="lg:col-span-4 rounded-xl bg-white p-4 border border-[#4B2E1A]/15 space-y-2.5">
          <h2 className="font-display text-base font-bold">Store Readiness Checklist</h2>
          {[
            { label: 'FSSAI & GSTIN Configured', done: Boolean(settings.fssaiNumber && settings.gstin) },
            { label: `Courier Partners Active (${activeCourierCount})`, done: activeCourierCount > 0, sec: 'shipping' },
            { label: `FEFO Mill Batches Stocked (${data.batches.length})`, done: data.batches.length > 0, sec: 'stock' },
            { label: 'Direct Order Checkout Active', done: true, sec: 'orders' },
          ].map((chk) => (
            <div key={chk.label} className="flex items-center justify-between text-xs p-2.5 rounded-lg bg-[#FFF6DE]/50 border border-[#4B2E1A]/10">
              <span className="flex items-center gap-2">
                <span className={`w-4 h-4 rounded-full flex items-center justify-center shrink-0 ${chk.done ? 'bg-[#16A34A] text-white' : 'border border-[#4B2E1A]/30'}`}>
                  {chk.done && <Check className="w-3 h-3" />}
                </span>
                <span className={chk.done ? 'opacity-80' : 'font-bold'}>{chk.label}</span>
              </span>
              {chk.sec && (
                <button type="button" onClick={() => onNavigateSection(chk.sec!)} className="text-[#1F4D36] font-bold hover:underline cursor-pointer">
                  Open
                </button>
              )}
            </div>
          ))}
          <Button size="sm" variant="secondary" className="w-full" onClick={() => refreshAdmin(true).then(() => pushToast('success', 'Control room refreshed from Supabase!'))}>
            <RefreshCw className="w-3.5 h-3.5" /> Refresh Live Metrics
          </Button>
        </div>
      </div>

      {/* Edit Daily Goal Modal */}
      <Modal open={goalModal} onClose={() => setGoalModal(false)} title="Update Daily Sales Goal">
        <form onSubmit={saveDailyGoal} className="space-y-3">
          <Input
            label="Daily Sales Target (₹ INR)"
            type="number"
            min={1000}
            required
            value={goalInr}
            onChange={(e) => setGoalInr(e.target.value)}
          />
          <Button type="submit" className="w-full">Save Daily Target</Button>
        </form>
      </Modal>
    </div>
  );
};
