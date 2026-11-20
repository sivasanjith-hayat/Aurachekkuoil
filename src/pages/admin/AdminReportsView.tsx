import React, { useMemo, useState } from 'react';
import { Download } from 'lucide-react';
import {
  buildGstHsnSummary,
  buildProductPerformanceSummary,
  formatINR,
} from '../../shared/businessRules';
import { Chip } from '../../components/UI';
import { useAdmin } from './AdminContext';

export const AdminReports: React.FC = () => {
  const { data } = useAdmin();
  const [tab, setTab] = useState<'sales' | 'gst' | 'profit'>('sales');

  const hsnRows = useMemo(() => (data ? buildGstHsnSummary(data.orders) : []), [data]);
  const skuPerf = useMemo(
    () => (data ? buildProductPerformanceSummary(data.orders, data.products) : []),
    [data]
  );

  if (!data) return null;

  const activeOrders = data.orders.filter((o) => o.status !== 'cancelled' && o.status !== 'refunded');
  const totalRev = activeOrders.reduce((s, o) => s + o.totalPaise, 0);
  const totalTax = activeOrders.reduce((s, o) => s + o.taxPaise, 0);
  const totalCost = activeOrders.reduce((s, o) => s + o.items.reduce((si, it) => si + it.costPaise * it.qty, 0), 0);
  const netProfit = totalRev - totalTax - totalCost;
  const overallMarginPct = totalRev - totalTax > 0 ? ((netProfit / (totalRev - totalTax)) * 100).toFixed(1) : '0.0';

  const aovPaise = activeOrders.length > 0 ? Math.round(totalRev / activeOrders.length) : 0;

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="font-display text-2xl font-bold">Reports, GST HSN &amp; Profit Analysis</h1>
          <p className="text-xs text-[#4B2E1A]/75">Excludes cancelled and refunded orders automatically for GSTR-1 &amp; Tally reconciliation.</p>
        </div>
        <div className="flex gap-2 shrink-0">
          <a href="/api/v1/admin/reports/export?format=csv" className="min-h-[38px] px-3.5 rounded-lg bg-[#E3A21A] text-[#1D1B16] text-xs font-bold inline-flex items-center gap-1.5 whitespace-nowrap">
            <Download className="w-3.5 h-3.5" /> Export CSV
          </a>
          <a href="/api/v1/admin/reports/export?format=tally" className="min-h-[38px] px-3.5 rounded-lg bg-[#1F4D36] text-[#FFF6DE] text-xs font-bold inline-flex items-center gap-1.5 whitespace-nowrap">
            <Download className="w-3.5 h-3.5" /> Tally XML
          </a>
        </div>
      </div>

      {/* KPI Strip */}
      <div className="grid grid-cols-2 md:grid-cols-4 gap-3">
        <div className="rounded-xl bg-white p-3.5 border border-[#4B2E1A]/15">
          <div className="text-[11px] font-semibold text-[#4B2E1A]/75">Net Active Revenue</div>
          <div className="font-mono text-xl font-bold mt-0.5 tabular-nums">{formatINR(totalRev)}</div>
        </div>
        <div className="rounded-xl bg-white p-3.5 border border-[#4B2E1A]/15">
          <div className="text-[11px] font-semibold text-[#4B2E1A]/75">Total GST Liability</div>
          <div className="font-mono text-xl font-bold mt-0.5 tabular-nums">{formatINR(totalTax)}</div>
        </div>
        <div className="rounded-xl bg-white p-3.5 border border-[#4B2E1A]/15">
          <div className="text-[11px] font-semibold text-[#4B2E1A]/75">Mill Net Oil Profit</div>
          <div className="font-mono text-xl font-bold text-[#16A34A] mt-0.5 tabular-nums">
            {formatINR(netProfit)} <span className="text-xs">({overallMarginPct}%)</span>
          </div>
        </div>
        <div className="rounded-xl bg-white p-3.5 border border-[#4B2E1A]/15">
          <div className="text-[11px] font-semibold text-[#4B2E1A]/75">Average Order Value</div>
          <div className="font-mono text-xl font-bold mt-0.5 tabular-nums">{formatINR(aovPaise)}</div>
          <div className="font-mono text-[10px] text-[#4B2E1A]/70">{activeOrders.length} active orders</div>
        </div>
      </div>

      {/* Report Tabs */}
      <div className="flex flex-wrap gap-1.5">
        <Chip active={tab === 'sales'} onClick={() => setTab('sales')}>Sales &amp; Invoice Ledger</Chip>
        <Chip active={tab === 'gst'} onClick={() => setTab('gst')}>GST &amp; HSN Breakdown ({hsnRows.length})</Chip>
        <Chip active={tab === 'profit'} onClick={() => setTab('profit')}>Profit Per SKU &amp; Order</Chip>
      </div>

      {tab === 'sales' && (
        <div className="rounded-xl bg-white border border-[#4B2E1A]/15 overflow-x-auto">
          <table className="w-full text-xs text-left">
            <thead>
              <tr className="border-b border-[#4B2E1A]/12 bg-[#FFF6DE]/50 text-[11px] uppercase text-[#4B2E1A]/75">
                <th className="p-3">Invoice #</th>
                <th className="p-3">Order &amp; Customer</th>
                <th className="p-3">Source</th>
                <th className="p-3 text-right">Taxable Value</th>
                <th className="p-3 text-right">GST</th>
                <th className="p-3 text-right">Shipping</th>
                <th className="p-3 text-right">Total</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#F2E2B8] font-mono tabular-nums">
              {activeOrders.length === 0 ? (
                <tr>
                  <td colSpan={7} className="p-8 text-center font-sans text-xs text-[#4B2E1A]/75">
                    No invoiced orders yet. Confirmed orders automatically populate GST invoices here.
                  </td>
                </tr>
              ) : (
                activeOrders.map((o) => (
                  <tr key={o.id} className="h-[42px]">
                    <td className="p-3 font-bold">{o.invoiceNumber}</td>
                    <td className="p-3 font-sans">{o.orderNumber} · {o.customerName}</td>
                    <td className="p-3 uppercase">{o.source}</td>
                    <td className="p-3 text-right">{formatINR(o.taxableValuePaise)}</td>
                    <td className="p-3 text-right">{formatINR(o.taxPaise)}</td>
                    <td className="p-3 text-right">{formatINR(o.shippingPaise)}</td>
                    <td className="p-3 text-right font-bold">{formatINR(o.totalPaise)}</td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      )}

      {tab === 'gst' && (
        <div className="rounded-xl bg-white border border-[#4B2E1A]/15 overflow-x-auto">
          <table className="w-full text-xs text-left">
            <thead>
              <tr className="border-b border-[#4B2E1A]/12 bg-[#FFF6DE]/50 text-[11px] uppercase text-[#4B2E1A]/75">
                <th className="p-3">HSN Code</th>
                <th className="p-3 text-right">GST %</th>
                <th className="p-3 text-right">Units Sold</th>
                <th className="p-3 text-right">Taxable Value</th>
                <th className="p-3 text-right">CGST (Intra)</th>
                <th className="p-3 text-right">SGST (Intra)</th>
                <th className="p-3 text-right">IGST (Inter)</th>
                <th className="p-3 text-right">Total Tax</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#F2E2B8] font-mono tabular-nums">
              {hsnRows.length === 0 ? (
                <tr>
                  <td colSpan={8} className="p-8 text-center font-sans text-xs text-[#4B2E1A]/75">
                    No GST HSN entries yet. Orders populate HSN 1508 (Groundnut), 1513 (Coconut), 1515 (Sesame), 1901 &amp; 1701 automatically.
                  </td>
                </tr>
              ) : (
                hsnRows.map((row) => (
                  <tr key={`${row.hsnCode}-${row.gstPercent}`} className="h-[42px]">
                    <td className="p-3 font-bold text-[#1F4D36]">{row.hsnCode}</td>
                    <td className="p-3 text-right">{row.gstPercent}%</td>
                    <td className="p-3 text-right">{row.unitsSold}</td>
                    <td className="p-3 text-right">{formatINR(row.taxableValuePaise)}</td>
                    <td className="p-3 text-right">{formatINR(row.cgstPaise)}</td>
                    <td className="p-3 text-right">{formatINR(row.sgstPaise)}</td>
                    <td className="p-3 text-right">{formatINR(row.igstPaise)}</td>
                    <td className="p-3 text-right font-bold">{formatINR(row.totalTaxPaise)}</td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      )}

      {tab === 'profit' && (
        <div className="space-y-4">
          <div className="rounded-xl bg-white border border-[#4B2E1A]/15 overflow-x-auto">
            <div className="px-3.5 py-2.5 border-b border-[#4B2E1A]/12 font-display font-bold text-sm">Per-SKU Profitability</div>
            <table className="w-full text-xs text-left">
              <thead>
                <tr className="border-b border-[#4B2E1A]/12 bg-[#FFF6DE]/50 text-[11px] uppercase text-[#4B2E1A]/75">
                  <th className="p-3">Product</th>
                  <th className="p-3 text-right">Units Sold</th>
                  <th className="p-3 text-right">Gross Revenue</th>
                  <th className="p-3 text-right">Mill Cost</th>
                  <th className="p-3 text-right">GST</th>
                  <th className="p-3 text-right">Net Profit</th>
                  <th className="p-3 text-right">Margin %</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#F2E2B8] font-mono tabular-nums">
                {skuPerf.map((s) => (
                  <tr key={s.productId} className="h-[40px]">
                    <td className="p-3 font-sans font-bold">{s.nameEn}</td>
                    <td className="p-3 text-right">{s.unitsSold}</td>
                    <td className="p-3 text-right">{formatINR(s.grossRevenuePaise)}</td>
                    <td className="p-3 text-right">{formatINR(s.costPaise)}</td>
                    <td className="p-3 text-right">{formatINR(s.taxPaise)}</td>
                    <td className={`p-3 text-right font-bold ${s.netProfitPaise >= 0 ? 'text-[#16A34A]' : 'text-[#DC2626]'}`}>
                      {formatINR(s.netProfitPaise)}
                    </td>
                    <td className="p-3 text-right font-bold">{s.marginPercent}%</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          <div className="rounded-xl bg-white border border-[#4B2E1A]/15 overflow-x-auto">
            <div className="px-3.5 py-2.5 border-b border-[#4B2E1A]/12 font-display font-bold text-sm">Per-Order Net Profit</div>
            <table className="w-full text-xs text-left">
              <thead>
                <tr className="border-b border-[#4B2E1A]/12 bg-[#FFF6DE]/50 text-[11px] uppercase text-[#4B2E1A]/75">
                  <th className="p-3">Order #</th>
                  <th className="p-3">Customer</th>
                  <th className="p-3 text-right">Order Total</th>
                  <th className="p-3 text-right">Mill Cost</th>
                  <th className="p-3 text-right">GST</th>
                  <th className="p-3 text-right">Net Profit</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#F2E2B8] font-mono tabular-nums">
                {activeOrders.length === 0 ? (
                  <tr>
                    <td colSpan={6} className="p-8 text-center font-sans text-xs text-[#4B2E1A]/75">No orders recorded yet.</td>
                  </tr>
                ) : (
                  activeOrders.map((o) => {
                    const orderCost = o.items.reduce((s, it) => s + it.costPaise * it.qty, 0);
                    const orderProfit = o.totalPaise - o.taxPaise - orderCost;
                    return (
                      <tr key={o.id} className="h-[40px]">
                        <td className="p-3 font-bold">{o.orderNumber}</td>
                        <td className="p-3 font-sans">{o.customerName}</td>
                        <td className="p-3 text-right">{formatINR(o.totalPaise)}</td>
                        <td className="p-3 text-right">{formatINR(orderCost)}</td>
                        <td className="p-3 text-right">{formatINR(o.taxPaise)}</td>
                        <td className={`p-3 text-right font-bold ${orderProfit >= 0 ? 'text-[#16A34A]' : 'text-[#DC2626]'}`}>
                          {formatINR(orderProfit)}
                        </td>
                      </tr>
                    );
                  })
                )}
              </tbody>
            </table>
          </div>
        </div>
      )}
    </div>
  );
};
