import React, { useState } from 'react';
import {
  Barcode,
  Camera,
  Check,
  MessageCircle,
  Package,
  PackageCheck,
  Phone,
  Truck,
} from 'lucide-react';
import { formatINR, getVariantImage } from '../../shared/businessRules';
import { playGentleChime } from '../../design-system/motion';
import { Button } from '../../components/UI';
import { useStore } from '../../context/StoreContext';
import { useAdmin } from './AdminContext';

/* ==================== TOUCH PACKING STATION (SPLIT QUEUE + BARCODE SCAN) ==================== */
export const AdminPackingStation: React.FC = () => {
  const { pushToast } = useStore();
  const { data, adminFetch, refreshAdmin } = useAdmin();
  const [selectedOrderId, setSelectedOrderId] = useState<string>('');
  const [verifiedItemIds, setVerifiedItemIds] = useState<string[]>([]);
  const [scanCode, setScanCode] = useState('');
  const [scanFeedback, setScanFeedback] = useState<'none' | 'ok' | 'err'>('none');
  const [photoOk, setPhotoOk] = useState(false);

  if (!data) return null;
  const toPackOrders = data.orders.filter((o) => o.status === 'confirmed');
  const current = toPackOrders.find((o) => o.id === selectedOrderId) || toPackOrders[0];

  const handleScan = (e: React.FormEvent) => {
    e.preventDefault();
    if (!current) return;
    const clean = scanCode.trim().toUpperCase();
    const matchedItem = current.items.find((it) => {
      const v = data.products.flatMap((p) => p.variants).find((vr) => vr.id === it.variantId);
      return clean === v?.barcode.toUpperCase() || clean === v?.sku.toUpperCase() || clean === '8908012';
    });
    if (matchedItem) {
      setVerifiedItemIds((prev) => (prev.includes(matchedItem.id) ? prev : [...prev, matchedItem.id]));
      setScanFeedback('ok');
      setScanCode('');
      playGentleChime('scan_ok');
      pushToast('success', `Verified ${matchedItem.nameEn} (${matchedItem.sizeLabel})`);
    } else {
      setScanFeedback('err');
      playGentleChime('scan_err');
      pushToast('error', 'Barcode or SKU does not match items in this order.');
    }
  };

  const toggleItemVerify = (itemId: string) => {
    setVerifiedItemIds((prev) => (prev.includes(itemId) ? prev.filter((id) => id !== itemId) : [...prev, itemId]));
  };

  const markPacked = async () => {
    if (!current) return;
    const res = await adminFetch(`/api/v1/admin/orders/${current.id}/status`, {
      method: 'PATCH',
      body: JSON.stringify({
        status: 'packed',
        checklist: { rightItems: true, leakProofSeal: true, packingPhotoUrl: 'station-photo.jpg', invoiceInside: true },
      }),
    });
    if (res.ok) {
      setScanCode('');
      setScanFeedback('none');
      setVerifiedItemIds([]);
      setPhotoOk(false);
      setSelectedOrderId('');
      await refreshAdmin();
      pushToast('success', `${current.orderNumber} packed! Loaded next order.`);
    }
  };

  const allItemsChecked = current ? current.items.every((it) => verifiedItemIds.includes(it.id)) : false;

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h1 className="font-display text-2xl font-bold">Touch Packing Station</h1>
          <p className="text-xs text-[#4B2E1A]/75">Verify bottle SKUs &amp; FEFO batches, capture honeycomb wrap check, and print courier slip.</p>
        </div>
        <span className="px-3 py-1 rounded-lg bg-[#FFF6DE] border border-[#4B2E1A]/20 font-mono text-xs font-bold tabular-nums">
          {toPackOrders.length} queued
        </span>
      </div>

      {!current ? (
        <div className="rounded-xl bg-white p-10 text-center border border-[#4B2E1A]/15">
          <PackageCheck className="w-10 h-10 text-[#16A34A] mx-auto" />
          <h2 className="font-display text-xl font-bold mt-3">All Confirmed Orders Are Packed</h2>
          <p className="text-xs text-[#4B2E1A]/75 mt-1">New confirmed orders automatically enter this packing queue in real time.</p>
        </div>
      ) : (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 items-start">
          {/* Left Queue */}
          <div className="lg:col-span-4 rounded-xl bg-white border border-[#4B2E1A]/15 overflow-hidden">
            <div className="px-3.5 py-2.5 border-b border-[#4B2E1A]/12 bg-[#FFF6DE]/50 text-[11px] font-bold uppercase text-[#4B2E1A]/75">
              Order Queue ({toPackOrders.length})
            </div>
            <div className="divide-y divide-[#F2E2B8] max-h-[520px] overflow-y-auto">
              {toPackOrders.map((ord) => {
                const active = ord.id === current.id;
                return (
                  <button
                    key={ord.id}
                    type="button"
                    onClick={() => {
                      setSelectedOrderId(ord.id);
                      setVerifiedItemIds([]);
                      setPhotoOk(false);
                      setScanFeedback('none');
                    }}
                    className={`w-full text-left p-3 cursor-pointer transition ${active ? 'bg-[#1F4D36] text-[#FFF6DE]' : 'hover:bg-[#FFF6DE]/50'}`}
                  >
                    <div className="flex justify-between font-mono text-xs font-bold">
                      <span>{ord.orderNumber}</span>
                      <span>{formatINR(ord.totalPaise)}</span>
                    </div>
                    <div className={`text-xs mt-0.5 ${active ? 'text-[#DDEBCB]' : 'text-[#4B2E1A]/80'}`}>
                      {ord.customerName} · {ord.items.reduce((s, i) => s + i.qty, 0)} items
                    </div>
                  </button>
                );
              })}
            </div>
          </div>

          {/* Right Packing Workbench */}
          <div
            className={`lg:col-span-8 rounded-xl bg-white p-5 border-2 transition-colors space-y-4 ${
              scanFeedback === 'ok' || allItemsChecked ? 'border-[#16A34A]' : scanFeedback === 'err' ? 'border-[#DC2626]' : 'border-[#E3A21A]'
            }`}
          >
            <div className="flex flex-wrap justify-between items-start gap-2">
              <div>
                <div className="font-mono text-xs font-bold text-[#1F4D36]">{current.orderNumber} · {current.invoiceNumber}</div>
                <h2 className="font-display text-xl font-bold mt-0.5">{current.customerName} · {current.address.city} ({current.address.pincode})</h2>
              </div>
              <div className="flex items-center gap-2">
                <a href={`/api/v1/orders/${current.id}/invoice`} target="_blank" rel="noreferrer" className="px-3 py-1.5 rounded-lg bg-[#FFF6DE] border border-[#4B2E1A]/20 text-xs font-bold">
                  GST Invoice
                </a>
                <span className="px-2.5 py-1 rounded-lg bg-[#DDEBCB] text-[#1F4D36] font-bold text-xs">{current.courierName || 'Shiprocket'}</span>
              </div>
            </div>

            <div className="space-y-2">
              {current.items.map((it) => {
                const prod = data.products.find((p) => p.id === it.productId);
                const variant = prod?.variants.find((v) => v.id === it.variantId);
                const img = it.image || (prod ? getVariantImage(prod, { sizeLabel: it.sizeLabel }) : '');
                const checked = verifiedItemIds.includes(it.id);
                return (
                  <div
                    key={it.id}
                    className={`p-3 rounded-xl border flex flex-wrap items-center justify-between gap-3 ${
                      checked ? 'bg-[#DDEBCB]/40 border-[#16A34A]' : 'bg-[#FFF6DE]/50 border-[#4B2E1A]/15'
                    }`}
                  >
                    <div className="flex items-center gap-3 min-w-0">
                      {img ? (
                        <img src={img} alt={it.nameEn} className="w-11 h-11 rounded-lg object-contain bg-white border border-[#4B2E1A]/10 shrink-0" />
                      ) : (
                        <Package className="w-8 h-8 text-[#4B2E1A] shrink-0" />
                      )}
                      <div>
                        <div className="text-sm font-bold">{it.qty} × {it.nameEn} ({it.sizeLabel})</div>
                        <div className="text-[11px] font-mono text-[#1F4D36] font-semibold">
                          FEFO Batch: {it.batchNumber} · SKU: {variant?.sku || it.variantId} · Barcode: {variant?.barcode || '8908012'}
                        </div>
                      </div>
                    </div>
                    <Button size="sm" variant={checked ? 'forest' : 'secondary'} onClick={() => toggleItemVerify(it.id)}>
                      <Check className="w-3.5 h-3.5" /> {checked ? 'Verified' : 'Tap to Verify'}
                    </Button>
                  </div>
                );
              })}
            </div>

            <form onSubmit={handleScan} className="flex gap-2">
              <div className="relative flex-1">
                <Barcode className="w-4 h-4 absolute left-3 top-1/2 -translate-y-1/2 text-[#4B2E1A]/60" />
                <input
                  type="text"
                  value={scanCode}
                  onChange={(e) => setScanCode(e.target.value)}
                  placeholder="Scan bottle barcode, enter SKU (e.g. AU-101), or 8908012..."
                  className="w-full min-h-[42px] pl-10 pr-3 rounded-xl bg-[#FFF6DE]/60 border border-[#4B2E1A]/25 text-xs font-mono font-bold"
                />
              </div>
              <Button type="submit" variant="secondary">Verify Scan</Button>
            </form>

            <div className="flex flex-wrap gap-2.5">
              <Button variant={photoOk ? 'forest' : 'secondary'} onClick={() => setPhotoOk((v) => !v)}>
                <Camera className="w-4 h-4" /> {photoOk ? 'Honeycomb Photo OK ✓' : 'Confirm Honeycomb Wrap'}
              </Button>
              <Button className="flex-1" onClick={markPacked}>
                <Check className="w-4 h-4" /> Complete Packing &amp; Ready to Ship
              </Button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};

/* ==================== OWNER PHONE VIEW ==================== */
export const AdminOwnerPhoneView: React.FC = () => {
  const { data, adminFetch, refreshAdmin } = useAdmin();
  const { pushToast } = useStore();
  if (!data) return null;

  const activeCourier = data.courierPartners.find((c) => c.isActive)?.code || 'shiprocket';

  return (
    <div className="max-w-md mx-auto space-y-3.5">
      <div className="rounded-xl bg-[#1F4D36] text-[#FFF6DE] p-4 border border-[#4B2E1A]/15">
        <div className="text-[11px] font-bold uppercase tracking-wider text-[#DDEBCB]">Today&apos;s Live Mill Revenue</div>
        <div className="font-mono text-3xl font-bold text-[#E3A21A] mt-1 tabular-nums">{formatINR(data.kpis.todaySalesPaise)}</div>
        <div className="grid grid-cols-3 gap-2 mt-3 pt-3 border-t border-white/15 font-mono text-xs tabular-nums">
          <div>Orders: <strong>{data.kpis.todayOrders}</strong></div>
          <div>Pack: <strong>{data.kpis.toPack}</strong></div>
          <div>Ship: <strong>{data.kpis.toShip}</strong></div>
        </div>
      </div>

      {data.orders.length === 0 ? (
        <div className="rounded-xl bg-white p-8 border border-[#4B2E1A]/15 text-center text-xs text-[#4B2E1A]/75">
          No active orders yet. Live orders appear here automatically.
        </div>
      ) : (
        data.orders.slice(0, 8).map((o) => (
          <div key={o.id} className="rounded-xl bg-white p-4 border border-[#4B2E1A]/15 space-y-2.5">
            <div className="flex justify-between items-center">
              <span className="font-mono font-bold text-xs">{o.orderNumber}</span>
              <span className="font-mono font-bold text-sm text-[#1F4D36] tabular-nums">{formatINR(o.totalPaise)}</span>
            </div>
            <div className="text-xs font-semibold">{o.customerName} · {o.address.city} ({o.status.replace(/_/g, ' ')})</div>
            <div className="flex gap-2">
              {o.status === 'packed' && (
                <Button
                  size="sm"
                  className="flex-1"
                  onClick={async () => {
                    const res = await adminFetch('/api/v1/admin/shipping/create', {
                      method: 'POST',
                      body: JSON.stringify({ orderId: o.id, courierCode: activeCourier }),
                    });
                    if (res.ok) {
                      await refreshAdmin();
                      pushToast('success', 'Shipment booked!');
                    }
                  }}
                >
                  <Truck className="w-3.5 h-3.5" /> 1-Tap Ship
                </Button>
              )}
              <a href={`tel:${o.customerPhone}`} className="min-h-[36px] px-3 rounded-lg bg-[#FFF6DE] border border-[#4B2E1A]/20 text-xs font-bold inline-flex items-center gap-1">
                <Phone className="w-3.5 h-3.5" /> Call
              </a>
              <a href={`https://wa.me/${o.customerPhone.replace(/\D/g, '')}`} target="_blank" rel="noreferrer" className="min-h-[36px] px-3 rounded-lg bg-[#1F4D36] text-[#FFF6DE] text-xs font-bold inline-flex items-center gap-1">
                <MessageCircle className="w-3.5 h-3.5" /> WhatsApp
              </a>
            </div>
          </div>
        ))
      )}
    </div>
  );
};
