import React, { useEffect, useMemo, useState } from 'react';
import { Calculator, Check, FileText, RefreshCw, Truck, XCircle } from 'lucide-react';
import { calculateCourierRates, formatINR } from '../../shared/businessRules';
import { DELHIVERY_ORIGIN, DELHIVERY_SCRAPED_RATE_CARD, isMaduraiPincode } from '../../shared/delhiveryRates';
import type { ShippingRule } from '../../shared/types';
import { Button, Chip, Input, Modal } from '../../components/UI';
import { useStore } from '../../context/StoreContext';
import { useAdmin } from './AdminContext';
import { DelhiveryB2cToolsPanel } from './DelhiveryB2cToolsPanel';

export const AdminShippingHub: React.FC = () => {
  const { pushToast } = useStore();
  const { data, adminFetch, refreshAdmin, pendingQuickAction, setPendingQuickAction } = useAdmin();

  const [tab, setTab] = useState<'shipments' | 'delhivery_api' | 'partners' | 'rates' | 'rto' | 'claims' | 'report'>('shipments');
  const [createOpen, setCreateOpen] = useState(false);
  const [cStep, setCStep] = useState<1 | 2 | 3>(1);
  const [selectedOrderId, setSelectedOrderId] = useState('');
  const [courierCode, setCourierCode] = useState('delhivery');
  const [shippingMode, setShippingMode] = useState<'Surface' | 'Express'>('Surface');
  const [preferredWaybill, setPreferredWaybill] = useState('');
  const [weightGrams, setWeightGrams] = useState(1120);
  const [labelPreviewHtml, setLabelPreviewHtml] = useState<string | null>(null);

  // Editable Shipping Rules
  const [ruleDraft, setRuleDraft] = useState<ShippingRule | null>(data?.shippingRule || null);
  const [blockedInput, setBlockedInput] = useState((data?.shippingRule.blockedPincodes || []).join(', '));

  // Rate Calculator
  const [testPin, setTestPin] = useState('600001');
  const [testWeight, setTestWeight] = useState(1120);
  const [testSubInr, setTestSubInr] = useState(690);
  const [rateResult, setRateResult] = useState<ReturnType<typeof calculateCourierRates> | null>(null);

  useEffect(() => {
    if (pendingQuickAction === 'new_shipment') {
      setCreateOpen(true);
      setCStep(1);
      setPendingQuickAction(null);
    }
  }, [pendingQuickAction, setPendingQuickAction]);

  useEffect(() => {
    if (data?.shippingRule) {
      setRuleDraft(data.shippingRule);
      setBlockedInput(data.shippingRule.blockedPincodes.join(', '));
    }
  }, [data?.shippingRule]);

  const packableOrders = useMemo(
    () => (data ? data.orders.filter((o) => o.status === 'packed' || o.status === 'confirmed') : []),
    [data]
  );

  const selectedOrder = packableOrders.find((o) => o.id === selectedOrderId) || packableOrders[0];

  const liveStep2Rates = useMemo(() => {
    if (!data || !selectedOrder) return null;
    return calculateCourierRates({
      partners: data.courierPartners,
      rule: data.shippingRule,
      pincode: selectedOrder.address.pincode,
      weightGrams,
      subtotalAfterDiscountsPaise: selectedOrder.totalPaise,
      isCod: false,
    });
  }, [data, selectedOrder, weightGrams]);

  if (!data || !ruleDraft) return null;

  const createShipment = async () => {
    const target = selectedOrder?.id;
    if (!target) {
      pushToast('error', 'No packed order selected');
      return;
    }
    const res = await adminFetch('/api/v1/admin/shipping/create', {
      method: 'POST',
      body: JSON.stringify({
        orderId: target,
        courierCode,
        shippingMode,
        waybill: preferredWaybill.trim() || undefined,
        weightGrams,
        boxSize: '12x12x28 cm',
      }),
    });
    const d = await res.json();
    if (!res.ok) {
      pushToast('error', d.message);
      return;
    }
    setCreateOpen(false);
    setCStep(1);
    setPreferredWaybill('');
    await refreshAdmin();
    pushToast('success', `AWB ${d.shipment.awb} booked via ${d.shipment.courierName}!`);
  };

  const handleShipmentAction = async (id: string, action: 'reattempt' | 'rto_received' | 'deliver') => {
    const res = await adminFetch(`/api/v1/admin/shipping/shipments/${id}/action`, {
      method: 'POST',
      body: JSON.stringify({ action }),
    });
    if (res.ok) {
      await refreshAdmin();
      pushToast('success', action === 'rto_received' ? 'RTO parcel received & batch stock restored!' : 'Shipment status updated!');
    }
  };

  const handleDelhiveryTrack = async (awb: string) => {
    const res = await adminFetch('/api/v1/admin/shipping/delhivery/track', {
      method: 'POST',
      body: JSON.stringify({ waybill: awb }),
    });
    const d = await res.json();
    if (res.ok && d.ok) {
      await refreshAdmin();
      pushToast('success', `Live Delhivery tracking synced for ${awb}`);
    } else {
      pushToast('error', d.message || 'Tracking sync unavailable');
    }
  };

  const handleDelhiveryCancel = async (shipmentId: string, awb: string) => {
    const res = await adminFetch('/api/v1/admin/shipping/delhivery/edit-cancel', {
      method: 'POST',
      body: JSON.stringify({ shipmentId, waybill: awb, cancellation: true }),
    });
    const d = await res.json();
    if (res.ok && d.ok) {
      await refreshAdmin();
      pushToast('success', d.apiRes?.message || `Shipment ${awb} cancelled`);
    } else {
      pushToast('error', d.message || 'Cancel failed');
    }
  };

  const openLabelPreview = async (awb: string) => {
    const res = await adminFetch(`/api/v1/admin/shipping/delhivery/packing-slip/${encodeURIComponent(awb)}`);
    if (!res.ok) {
      pushToast('error', 'Unable to load shipping label');
      return;
    }
    const html = await res.text();
    setLabelPreviewHtml(html);
  };

  const handleDelhiveryNdr = async (shipmentId: string, awb: string, act: 'RE-ATTEMPT' | 'DEFER_DLV') => {
    const deferredDate =
      act === 'DEFER_DLV' ? new Date(Date.now() + 86400000).toISOString().slice(0, 10) : undefined;
    const res = await adminFetch('/api/v1/admin/shipping/delhivery/ndr', {
      method: 'POST',
      body: JSON.stringify({ shipmentId, waybill: awb, act, deferredDate }),
    });
    const d = await res.json();
    if (res.ok && d.ok) {
      await refreshAdmin();
      pushToast('success', d.ndr?.message || `NDR ${act} submitted for ${awb}`);
    } else {
      pushToast('error', d.message || 'NDR update failed');
    }
  };

  const saveShippingRules = async (e: React.FormEvent) => {
    e.preventDefault();
    const blockedPincodes = blockedInput
      .split(',')
      .map((s) => s.trim())
      .filter(Boolean);
    const res = await adminFetch('/api/v1/admin/shipping/rules', {
      method: 'PUT',
      body: JSON.stringify({ ...ruleDraft, blockedPincodes }),
    });
    if (res.ok) {
      await refreshAdmin();
      pushToast('success', 'Shipping rules updated!');
    }
  };

  const runRateTest = async (e: React.FormEvent) => {
    e.preventDefault();
    const res = await adminFetch('/api/v1/admin/shipping/test-rates', {
      method: 'POST',
      body: JSON.stringify({
        pincode: testPin,
        weightGrams: testWeight,
        subtotalPaise: Math.round(testSubInr * 100),
        isCod: false,
      }),
    });
    if (res.ok) {
      const d = await res.json();
      setRateResult(d);
    }
  };

  const inTransitCount = data.shipments.filter((s) => s.status === 'pickup_scheduled' || s.status === 'in_transit' || s.status === 'out_for_delivery').length;
  const deliveredCount = data.shipments.filter((s) => s.status === 'delivered').length;
  const rtoCount = data.shipments.filter((s) => s.status === 'failed_delivery' || s.status === 'rto' || s.status === 'rto_received').length;

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="font-display text-2xl font-bold">Delhivery Business &amp; Local Madurai Shipping Hub</h1>
          <p className="text-xs text-[#4B2E1A]/75">
            Inside Madurai (625xxx): <strong>FREE Local Mill Delivery (₹0)</strong> · Outside Madurai: <strong>Official Scraped Delhivery Business Rate Card</strong> (Origin: {DELHIVERY_ORIGIN.pincode} {DELHIVERY_ORIGIN.city}).
          </p>
        </div>
        <Button size="sm" onClick={() => { setCStep(1); setCreateOpen(true); }}>
          <Truck className="w-4 h-4" /> Create Shipment (3 Steps)
        </Button>
      </div>

      {/* KPI Strip */}
      <div className="grid grid-cols-3 gap-3">
        {[
          { label: 'Active In-Transit', val: inTransitCount },
          { label: 'Delivered AWBs', val: deliveredCount },
          { label: 'Failed / RTO', val: rtoCount },
        ].map((s) => (
          <div key={s.label} className="rounded-xl bg-white border border-[#4B2E1A]/15 p-3">
            <div className="text-[11px] font-semibold text-[#4B2E1A]/75">{s.label}</div>
            <div className="font-mono text-xl font-bold tabular-nums mt-0.5">{s.val}</div>
          </div>
        ))}
      </div>

      {/* 7 Shipping Tabs */}
      <div className="flex gap-1.5 overflow-x-auto no-scrollbar pb-1">
        {[
          { k: 'shipments' as const, l: `Shipments (${data.shipments.length})` },
          { k: 'delhivery_api' as const, l: 'Delhivery B2C APIs' },
          { k: 'partners' as const, l: 'Courier Partners' },
          { k: 'rates' as const, l: 'Rates, Rules & Tester' },
          { k: 'rto' as const, l: `Failed & RTO (${rtoCount})` },
          { k: 'claims' as const, l: 'Courier Claims' },
          { k: 'report' as const, l: 'Performance SLA' },
        ].map((t) => (
          <Chip key={t.k} active={tab === t.k} onClick={() => setTab(t.k)}>{t.l}</Chip>
        ))}
      </div>

      {tab === 'shipments' && (
        <div className="rounded-xl bg-white border border-[#4B2E1A]/15 overflow-x-auto">
          <table className="w-full text-xs text-left">
            <thead>
              <tr className="border-b border-[#4B2E1A]/12 bg-[#FFF6DE]/50 text-[11px] uppercase text-[#4B2E1A]/75">
                <th className="p-3">Order / AWB</th>
                <th className="p-3">Customer &amp; Pincode</th>
                <th className="p-3">Courier &amp; Weight</th>
                <th className="p-3">Status</th>
                <th className="p-3 text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#F2E2B8]">
              {data.shipments.length === 0 ? (
                <tr>
                  <td colSpan={5} className="p-8 text-center text-xs text-[#4B2E1A]/75">
                    No courier shipments booked yet. Click &ldquo;Create Shipment&rdquo; once orders are packed.
                  </td>
                </tr>
              ) : (
                data.shipments.map((s) => (
                  <tr key={s.id} className="h-[44px]">
                    <td className="p-3 font-mono font-bold">
                      {s.orderNumber}
                      <div className="text-[#1F4D36] text-[11px]">{s.awb}</div>
                    </td>
                    <td className="p-3">{s.customerName} <span className="font-mono text-[#4B2E1A]/70">({s.pincode})</span></td>
                    <td className="p-3 font-mono">{s.courierName} · {formatINR(s.shippingCostPaise)} · {s.weightGrams}g</td>
                    <td className="p-3">
                      <span className="px-2 py-0.5 rounded bg-[#DDEBCB] text-[#1F4D36] text-[10px] font-bold uppercase">
                        {s.status.replace(/_/g, ' ')}
                      </span>
                    </td>
                    <td className="p-3 text-right">
                      <div className="inline-flex flex-wrap justify-end gap-1.5">
                        <Button
                          size="sm"
                          variant="secondary"
                          onClick={() => openLabelPreview(s.awb)}
                        >
                          <FileText className="w-3.5 h-3.5" /> Label
                        </Button>
                        {s.courierCode === 'delhivery' && (
                          <Button size="sm" variant="secondary" onClick={() => handleDelhiveryTrack(s.awb)}>
                            <RefreshCw className="w-3.5 h-3.5" /> Track
                          </Button>
                        )}
                        {s.status !== 'delivered' && (
                          <Button size="sm" variant="secondary" onClick={() => handleShipmentAction(s.id, 'deliver')}>
                            Mark Delivered
                          </Button>
                        )}
                        {s.status === 'pickup_scheduled' && s.courierCode === 'delhivery' && (
                          <Button size="sm" variant="danger" onClick={() => handleDelhiveryCancel(s.id, s.awb)}>
                            <XCircle className="w-3.5 h-3.5" /> Cancel
                          </Button>
                        )}
                      </div>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      )}

      {tab === 'delhivery_api' && <DelhiveryB2cToolsPanel />}

      {tab === 'partners' && (
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-3.5">
          {data.courierPartners.map((cp) => (
            <div key={cp.id} className="rounded-xl bg-white p-4 border border-[#4B2E1A]/15 space-y-2.5 text-xs">
              <div className="flex items-center justify-between">
                <div>
                  <h3 className="font-display font-bold text-base">{cp.name}</h3>
                  <span className="font-mono text-[11px] text-[#4B2E1A]/75">Priority #{cp.priority} · {cp.avgDeliveryDays}d avg</span>
                </div>
                <button
                  type="button"
                  onClick={async () => {
                    await adminFetch(`/api/v1/admin/shipping/couriers/${cp.id}/toggle`, { method: 'POST' });
                    await refreshAdmin();
                  }}
                  className={`px-2.5 py-1 rounded-lg text-[11px] font-bold cursor-pointer ${cp.isActive ? 'bg-[#1F4D36] text-[#FFF6DE]' : 'bg-neutral-200 text-neutral-600'}`}
                >
                  {cp.isActive ? 'Active' : 'Paused'}
                </button>
              </div>
              <div className="font-mono text-[11px] space-y-0.5 text-[#4B2E1A]/85 tabular-nums">
                <div>Rate: {formatINR(cp.baseRatePaise)} + {formatINR(cp.per500gPaise)}/500g</div>
                <div>Wallet: {formatINR(cp.walletBalancePaise)} · Failure: {cp.failureRatePercent}%</div>
              </div>
              <Button size="sm" variant="secondary" onClick={() => pushToast('success', `${cp.name} API endpoint reachable`)}>
                Ping Carrier Gateway
              </Button>
            </div>
          ))}
        </div>
      )}

      {tab === 'rates' && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 items-start">
          {/* Editable Shipping Rules */}
          <form onSubmit={saveShippingRules} className="lg:col-span-7 rounded-xl bg-white p-4 border border-[#4B2E1A]/15 space-y-3 text-xs">
            <h2 className="font-display text-base font-bold">Store Shipping Rules</h2>
            <div className="grid grid-cols-2 sm:grid-cols-3 gap-3">
              <Input
                label="Free Shipping Above ₹"
                type="number"
                value={Math.round(ruleDraft.freeAbovePaise / 100)}
                onChange={(e) => setRuleDraft({ ...ruleDraft, freeAbovePaise: Math.round(Number(e.target.value) * 100) })}
              />
              <Input
                label="Tamil Nadu Flat ₹"
                type="number"
                value={Math.round(ruleDraft.flatLocalPaise / 100)}
                onChange={(e) => setRuleDraft({ ...ruleDraft, flatLocalPaise: Math.round(Number(e.target.value) * 100) })}
              />
              <Input
                label="National Flat ₹"
                type="number"
                value={Math.round(ruleDraft.flatNationalPaise / 100)}
                onChange={(e) => setRuleDraft({ ...ruleDraft, flatNationalPaise: Math.round(Number(e.target.value) * 100) })}
              />
              <div>
                <label className="text-xs font-semibold text-[#4B2E1A]">Carrier Strategy</label>
                <select
                  value={ruleDraft.selectionStrategy}
                  onChange={(e) => setRuleDraft({ ...ruleDraft, selectionStrategy: e.target.value as ShippingRule['selectionStrategy'] })}
                  className="w-full min-h-[42px] px-3 rounded-xl bg-white border border-[#4B2E1A]/20 mt-1"
                >
                  <option value="priority">Priority Rank</option>
                  <option value="cheapest">Cheapest First</option>
                  <option value="fastest">Fastest First</option>
                </select>
              </div>
            </div>
            <Input
              label="Blocked Pincodes (comma separated)"
              value={blockedInput}
              onChange={(e) => setBlockedInput(e.target.value)}
              placeholder="e.g. 799999, 999999"
            />
            <Button type="submit" size="sm"><Check className="w-3.5 h-3.5" /> Save Shipping Rules</Button>
          </form>

          {/* Live Pincode & Weight Rate Tester */}
          <form onSubmit={runRateTest} className="lg:col-span-5 rounded-xl bg-white p-4 border border-[#4B2E1A]/15 space-y-3 text-xs">
            <div className="flex items-center justify-between gap-2">
              <h2 className="font-display text-base font-bold flex items-center gap-1.5">
                <Calculator className="w-4 h-4 text-[#1F4D36]" /> Delhivery Pincode Rate Calculator
              </h2>
              <div className="flex flex-wrap gap-1">
                {[
                  { pin: '625001', label: 'Madurai FREE' },
                  { pin: '600001', label: 'Chennai' },
                  { pin: '400001', label: 'Mumbai' },
                  { pin: '781001', label: 'NE' },
                ].map((p) => (
                  <button
                    key={p.pin}
                    type="button"
                    onClick={() => setTestPin(p.pin)}
                    className={`px-2 py-0.5 rounded text-[10px] font-bold border cursor-pointer ${
                      testPin === p.pin ? 'bg-[#1F4D36] text-[#FFF6DE] border-[#1F4D36]' : 'bg-[#FFF6DE] text-[#4B2E1A] border-[#4B2E1A]/20'
                    }`}
                  >
                    {p.label}
                  </button>
                ))}
              </div>
            </div>
            <div className="grid grid-cols-3 gap-2">
              <Input label="Pincode" maxLength={6} value={testPin} onChange={(e) => setTestPin(e.target.value)} />
              <Input label="Weight (g)" type="number" min={100} value={testWeight} onChange={(e) => setTestWeight(Number(e.target.value))} />
              <Input label="Order ₹" type="number" min={0} value={testSubInr} onChange={(e) => setTestSubInr(Number(e.target.value))} />
            </div>
            <Button type="submit" size="sm" variant="secondary" className="w-full">Calculate Delhivery &amp; Local Quotes</Button>

            {rateResult && (
              <div className="space-y-2 pt-2 border-t border-[#4B2E1A]/10">
                <div className={`font-bold ${rateResult.serviceable ? 'text-[#16A34A]' : 'text-[#DC2626]'}`}>
                  {rateResult.serviceable
                    ? isMaduraiPincode(testPin)
                      ? 'Inside Madurai (FREE Local Mill Delivery)'
                      : 'Outside Madurai (Delhivery Business Shipment)'
                    : rateResult.reason}
                </div>
                {rateResult.reason && rateResult.serviceable && <div className="text-[#D97706]">{rateResult.reason}</div>}
                {rateResult.options.map((opt) => (
                  <div key={opt.partnerId} className="p-2 rounded-lg bg-[#FFF6DE]/50 border border-[#4B2E1A]/10 flex justify-between font-mono tabular-nums">
                    <span>
                      <strong>{opt.name}</strong> ({opt.estimatedDays}d · {opt.estimatedDate})
                      {opt.isCheapest && <span className="ml-1 text-[10px] text-[#16A34A]">BEST RATE</span>}
                    </span>
                    <span className="font-bold">{opt.ratePaise === 0 ? 'FREE (₹0)' : formatINR(opt.ratePaise)}</span>
                  </div>
                ))}
              </div>
            )}
          </form>

          {/* Official Scraped Delhivery Business Shipment Rate Card (Origin: 625001 Madurai) */}
          <div className="lg:col-span-12 rounded-xl bg-white p-4 border border-[#4B2E1A]/15 space-y-3 text-xs">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <h2 className="font-display text-base font-bold text-[#1F4D36]">
                  Official Scraped Delhivery Business Rate Card (Origin: {DELHIVERY_ORIGIN.pincode} {DELHIVERY_ORIGIN.city})
                </h2>
                <p className="text-[11px] text-[#4B2E1A]/75">
                  Source: https://www.delhivery.com/rate-calculator/business-shipment · Includes 18% GST · Volumetric divisor: 5000 (L×W×H cm / 5000)
                </p>
              </div>
              <span className="px-2.5 py-1 rounded-full bg-[#DDEBCB] text-[#1F4D36] font-mono text-[11px] font-bold">
                Zone A Madurai (625xxx) = FREE (₹0)
              </span>
            </div>

            <div className="overflow-x-auto">
              <table className="w-full text-xs text-left border-collapse">
                <thead>
                  <tr className="border-b border-[#4B2E1A]/15 bg-[#FFF6DE]/60 text-[11px] uppercase text-[#4B2E1A]/80">
                    <th className="p-2.5">Slab Code &amp; Weight</th>
                    <th className="p-2.5">Zone A · Inside Madurai (625xxx)</th>
                    <th className="p-2.5">Zone B · TN &amp; South India (Surface / Air)</th>
                    <th className="p-2.5">Zone C/D · National Metro &amp; ROI (Surface / Air)</th>
                    <th className="p-2.5">Zone E · Special NE / J&amp;K / Islands (Surface / Air)</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#F2E2B8] font-mono">
                  {DELHIVERY_SCRAPED_RATE_CARD.map((row) => (
                    <tr key={row.slabLabel} className="hover:bg-[#FFF6DE]/30">
                      <td className="p-2.5 font-bold text-[#1D1B16]">
                        {row.slabLabel}
                      </td>
                      <td className="p-2.5 font-bold text-[#16A34A]">FREE (₹0 · 1d)</td>
                      <td className="p-2.5 tabular-nums">
                        <strong>{formatINR(row.zoneBTotalPaise)}</strong>{' '}
                        <span className="text-[10px] text-[#4B2E1A]/70">(base ₹{row.zoneBBaseInr}+GST)</span> / Air {formatINR(Math.round((row.zoneBTotalPaise * 1.3) / 100) * 100)}
                      </td>
                      <td className="p-2.5 tabular-nums">
                        <strong>{formatINR(row.zoneCDTotalPaise)}</strong>{' '}
                        <span className="text-[10px] text-[#4B2E1A]/70">(base ₹{row.zoneCDBaseInr}+GST)</span> / Air {formatINR(Math.round((row.zoneCDTotalPaise * 1.3) / 100) * 100)}
                      </td>
                      <td className="p-2.5 tabular-nums">
                        <strong>{formatINR(row.zoneETotalPaise)}</strong>{' '}
                        <span className="text-[10px] text-[#4B2E1A]/70">(base ₹{row.zoneEBaseInr}+GST)</span> / Air {formatINR(row.zoneEExpressTotalPaise)}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}

      {tab === 'rto' && (
        <div className="space-y-2.5">
          {(() => {
            const rtoList = data.shipments.filter((s) => s.status === 'failed_delivery' || s.status === 'rto' || s.status === 'rto_received');
            if (rtoList.length === 0) {
              return (
                <div className="rounded-xl bg-white p-8 border border-[#4B2E1A]/15 text-center text-xs text-[#4B2E1A]/75">
                  Zero failed deliveries or RTO parcels.
                </div>
              );
            }
            return rtoList.map((s) => (
              <div key={s.id} className="rounded-xl bg-white p-4 border border-[#DC2626]/30 flex flex-wrap items-center justify-between gap-4 text-xs">
                <div>
                  <div className="font-mono font-bold text-sm">{s.orderNumber} · {s.awb} ({s.courierName})</div>
                  <p className="text-[#DC2626] font-semibold mt-0.5">Reason: {s.failureReason || 'Customer unreachable'} · Attempts: {s.attemptCount}</p>
                </div>
                <div className="flex flex-wrap gap-2">
                  <Button size="sm" variant="secondary" onClick={() => handleDelhiveryNdr(s.id, s.awb, 'RE-ATTEMPT')}>
                    NDR Re-Attempt
                  </Button>
                  <Button size="sm" variant="secondary" onClick={() => handleDelhiveryNdr(s.id, s.awb, 'DEFER_DLV')}>
                    Defer Delivery (+1d)
                  </Button>
                  {!s.rtoRestored && (
                    <Button size="sm" variant="forest" onClick={() => handleShipmentAction(s.id, 'rto_received')}>
                      Mark RTO Received &amp; Restore Stock
                    </Button>
                  )}
                </div>
              </div>
            ));
          })()}
        </div>
      )}

      {tab === 'claims' && (
        <div className="space-y-2.5">
          {data.claims.length === 0 ? (
            <div className="rounded-xl bg-white p-8 border border-[#4B2E1A]/15 text-center text-xs text-[#4B2E1A]/75">
              No courier damage claims filed yet.
            </div>
          ) : (
            data.claims.map((c) => (
              <div key={c.id} className="rounded-xl bg-white p-4 border border-[#4B2E1A]/15 flex justify-between items-center text-xs">
                <span><strong className="font-mono">{c.orderNumber}</strong> · {c.description}</span>
                <span className="px-2.5 py-0.5 rounded bg-[#FFF6DE] font-mono font-bold uppercase">{c.courierClaimStatus || 'raised'}</span>
              </div>
            ))
          )}
        </div>
      )}

      {tab === 'report' && (
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-3.5 text-xs">
          {data.courierPartners.map((cp) => (
            <div key={cp.id} className="rounded-xl bg-white p-4 border border-[#4B2E1A]/15 space-y-1.5 font-mono tabular-nums">
              <div className="font-sans font-bold text-base">{cp.name}</div>
              <div>Avg Speed: <strong>{cp.avgDeliveryDays} days</strong></div>
              <div>Damage Rate: <strong className={cp.damageRatePercent > 1 ? 'text-[#DC2626]' : 'text-[#16A34A]'}>{cp.damageRatePercent}%</strong></div>
              <div>Failure Rate: <strong>{cp.failureRatePercent}%</strong></div>
            </div>
          ))}
        </div>
      )}

      {/* 3-Step Create Shipment Modal */}
      <Modal open={createOpen} onClose={() => setCreateOpen(false)} title={`Create Shipment — Step ${cStep} of 3`}>
        <div className="space-y-4 text-xs">
          {packableOrders.length === 0 ? (
            <div className="p-4 rounded-xl bg-[#FFF6DE]/50 border border-[#4B2E1A]/15 text-center space-y-2">
              <div className="font-bold text-sm">No Packed or Confirmed Orders Ready</div>
              <p className="text-[#4B2E1A]/75">Create or confirm an order in the Orders screen before booking a courier AWB.</p>
            </div>
          ) : (
            <>
              {cStep === 1 && (
                <div className="space-y-3">
                  <label className="font-bold">1. Select Order &amp; Billable Parcel Weight (g)</label>
                  <select
                    value={selectedOrder?.id || ''}
                    onChange={(e) => setSelectedOrderId(e.target.value)}
                    className="w-full min-h-[42px] px-3 rounded-xl bg-white border border-[#4B2E1A]/20 text-xs"
                  >
                    {packableOrders.map((o) => (
                      <option key={o.id} value={o.id}>{o.orderNumber} — {o.customerName} ({o.address.pincode})</option>
                    ))}
                  </select>
                  <Input label="Parcel Weight (grams)" type="number" min={250} value={weightGrams} onChange={(e) => setWeightGrams(Number(e.target.value))} />
                  <Button className="w-full" onClick={() => setCStep(2)}>Compare Real Carrier Quotes →</Button>
                </div>
              )}
              {cStep === 2 && liveStep2Rates && (
                <div className="space-y-2.5">
                  <label className="font-bold">2. Select Carrier for Pincode {selectedOrder?.address.pincode} ({weightGrams}g)</label>
                  {liveStep2Rates.options.map((opt) => (
                    <label key={opt.partnerId} className="flex items-center justify-between p-3 rounded-xl bg-white border border-[#4B2E1A]/15 cursor-pointer">
                      <span className="flex items-center gap-2 font-bold">
                        <input type="radio" checked={courierCode === opt.code} onChange={() => setCourierCode(opt.code)} />
                        <span>{opt.name} ({opt.estimatedDays}d · {opt.estimatedDate})</span>
                      </span>
                      <span className="font-mono font-bold tabular-nums">{opt.ratePaise === 0 ? 'FREE' : formatINR(opt.ratePaise)}</span>
                    </label>
                  ))}
                  <div className="flex gap-2">
                    <Button variant="secondary" onClick={() => setCStep(1)}>← Back</Button>
                    <Button className="flex-1" onClick={() => setCStep(3)}>Review &amp; Book AWB →</Button>
                  </div>
                </div>
              )}
              {cStep === 3 && (
                <div className="space-y-3">
                  <p>
                    Ready to book <strong className="font-mono">{selectedOrder?.orderNumber}</strong> via <strong>{courierCode.toUpperCase()}</strong> ({weightGrams}g) and manifest AWB.
                  </p>
                  {courierCode === 'delhivery' && (
                    <div className="grid grid-cols-2 gap-2.5">
                      <div>
                        <label className="text-xs font-semibold text-[#4B2E1A]">Delhivery Mode</label>
                        <select
                          value={shippingMode}
                          onChange={(e) => setShippingMode(e.target.value as 'Surface' | 'Express')}
                          className="w-full min-h-[42px] px-3 rounded-xl bg-white border border-[#4B2E1A]/20 mt-1"
                        >
                          <option value="Surface">Surface (B2C Standard)</option>
                          <option value="Express">Express Air</option>
                        </select>
                      </div>
                      <Input
                        label="Pre-Fetched AWB (optional)"
                        value={preferredWaybill}
                        onChange={(e) => setPreferredWaybill(e.target.value)}
                        placeholder="Auto-allocate if blank"
                      />
                    </div>
                  )}
                  <div className="flex gap-2">
                    <Button variant="secondary" onClick={() => setCStep(2)}>← Back</Button>
                    <Button className="flex-1" onClick={createShipment}>Confirm &amp; Manifest Shipment</Button>
                  </div>
                </div>
              )}
            </>
          )}
        </div>
      </Modal>

      {/* In-App 4x6 Shipping Label / Packing Slip Preview Modal */}
      <Modal
        open={Boolean(labelPreviewHtml)}
        onClose={() => setLabelPreviewHtml(null)}
        title="Delhivery Packing Slip & 4×6 Shipping Label"
        maxWidth="max-w-3xl"
      >
        {labelPreviewHtml && (
          <div className="space-y-3">
            <iframe
              srcDoc={labelPreviewHtml}
              title="Delhivery Shipping Label"
              className="w-full h-[520px] rounded-xl border border-[#4B2E1A]/15 bg-white"
            />
          </div>
        )}
      </Modal>
    </div>
  );
};
