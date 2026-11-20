import React, { useEffect, useState } from 'react';
import { ExternalLink, Plus, Search } from 'lucide-react';
import type { Batch } from '../../shared/types';
import { Button, Chip, Input, Modal } from '../../components/UI';
import { useStore } from '../../context/StoreContext';
import { useAdmin } from './AdminContext';

export const AdminStockAndBatches: React.FC = () => {
  const { pushToast } = useStore();
  const { data, adminFetch, refreshAdmin, pendingQuickAction, setPendingQuickAction, focusedEntityId, setFocusedEntityId } = useAdmin();

  const [tab, setTab] = useState<'batches' | 'ledger'>('batches');
  const [statusFilter, setStatusFilter] = useState<'all' | 'active' | 'near_expiry' | 'exhausted'>('all');
  const [searchQ, setSearchQ] = useState('');

  const [addModal, setAddModal] = useState(false);
  const [adjustTarget, setAdjustTarget] = useState<Batch | null>(null);
  const [adjustDelta, setAdjustDelta] = useState(-1);
  const [adjustType, setAdjustType] = useState<'adjust' | 'damage' | 'in'>('adjust');
  const [adjustReason, setAdjustReason] = useState('');

  // New batch fields
  const [bNum, setBNum] = useState(`BATCH-GN-${new Date().getFullYear().toString().slice(-2)}${Math.floor(10 + Math.random() * 89)}`);
  const [bProdId, setBProdId] = useState('prod-groundnut');
  const [bVarId, setBVarId] = useState('prod-groundnut-v3');
  const [bPressedOn, setBPressedOn] = useState(new Date().toISOString().slice(0, 10));
  const [bBestBefore, setBBestBefore] = useState(new Date(Date.now() + 180 * 86400000).toISOString().slice(0, 10));
  const [bSeedSource, setBSeedSource] = useState('Pollachi Farmer Co-op, TN');
  const [bQty, setBQty] = useState(50);

  useEffect(() => {
    if (pendingQuickAction === 'new_batch') {
      setAddModal(true);
      setPendingQuickAction(null);
    }
  }, [pendingQuickAction, setPendingQuickAction]);

  useEffect(() => {
    if (focusedEntityId) {
      setSearchQ(focusedEntityId);
      setFocusedEntityId(null);
    }
  }, [focusedEntityId, setFocusedEntityId]);

  useEffect(() => {
    if (data && data.products.length > 0) {
      const exists = data.products.find((p) => p.id === bProdId);
      if (!exists) {
        setBProdId(data.products[0].id);
        setBVarId(data.products[0].variants[0]?.id || '');
      } else if (!exists.variants.some((v) => v.id === bVarId)) {
        setBVarId(exists.variants[0]?.id || '');
      }
    }
  }, [data, bProdId, bVarId]);

  if (!data) return null;

  const sortedBatches = [...data.batches]
    .sort((a, b) => a.bestBefore.localeCompare(b.bestBefore))
    .filter((b) => {
      if (statusFilter !== 'all' && b.status !== statusFilter) return false;
      if (searchQ && !`${b.batchNumber} ${b.productNameEn} ${b.sizeLabel} ${b.seedSource}`.toLowerCase().includes(searchQ.toLowerCase())) {
        return false;
      }
      return true;
    });

  const selectedProduct = data.products.find((p) => p.id === bProdId) || data.products[0];

  const submitAdjust = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!adjustTarget) return;
    const res = await adminFetch('/api/v1/admin/stock/adjust', {
      method: 'POST',
      body: JSON.stringify({ batchId: adjustTarget.id, deltaQty: adjustDelta, reason: adjustReason, type: adjustType }),
    });
    const d = await res.json();
    if (!res.ok) {
      pushToast('error', d.message);
      return;
    }
    setAdjustTarget(null);
    setAdjustReason('');
    await refreshAdmin();
    pushToast('success', 'Stock adjusted & recorded in movement ledger!');
  };

  const createBatch = async (e: React.FormEvent) => {
    e.preventDefault();
    const res = await adminFetch('/api/v1/admin/batches', {
      method: 'POST',
      body: JSON.stringify({
        productId: bProdId,
        variantId: bVarId,
        batchNumber: bNum,
        pressedOn: bPressedOn,
        bestBefore: bBestBefore,
        seedSource: bSeedSource,
        qtyMade: bQty,
      }),
    });
    const d = await res.json();
    if (!res.ok) {
      pushToast('error', d.message);
      return;
    }
    setAddModal(false);
    setBNum(`BATCH-${new Date().getFullYear().toString().slice(-2)}${Math.floor(100 + Math.random() * 899)}`);
    await refreshAdmin();
    pushToast('success', `Batch ${d.batch.batchNumber} added to FEFO stock!`);
  };

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="font-display text-2xl font-bold">Stock &amp; FEFO Batch Inventory</h1>
          <p className="text-xs text-[#4B2E1A]/75">Oldest best-before batches are dispatched First Out automatically with live ledger audit.</p>
        </div>
        <Button size="sm" onClick={() => setAddModal(true)}>
          <Plus className="w-4 h-4" /> Add New Mill Batch
        </Button>
      </div>

      {/* View Tabs + Search */}
      <div className="rounded-xl bg-white border border-[#4B2E1A]/15 p-3 flex flex-wrap items-center justify-between gap-2">
        <div className="flex flex-wrap gap-1.5">
          <Chip active={tab === 'batches'} onClick={() => setTab('batches')}>Mill Batches ({data.batches.length})</Chip>
          <Chip active={tab === 'ledger'} onClick={() => setTab('ledger')}>Stock Movement Ledger ({data.stockMovements.length})</Chip>
          {tab === 'batches' && (
            <>
              <span className="mx-1 border-r border-[#4B2E1A]/15" />
              {(['all', 'active', 'near_expiry', 'exhausted'] as const).map((st) => (
                <Chip key={st} active={statusFilter === st} onClick={() => setStatusFilter(st)}>
                  {st === 'all' ? 'All Status' : st.replace(/_/g, ' ')}
                </Chip>
              ))}
            </>
          )}
        </div>
        {tab === 'batches' && (
          <div className="relative">
            <Search className="w-3.5 h-3.5 absolute left-3 top-1/2 -translate-y-1/2 text-[#4B2E1A]/60" />
            <input
              type="search"
              value={searchQ}
              onChange={(e) => setSearchQ(e.target.value)}
              placeholder="Search batch #, oil, seed source..."
              className="min-h-[36px] pl-8 pr-3 rounded-lg bg-[#FFF6DE]/50 border border-[#4B2E1A]/20 text-xs w-56"
            />
          </div>
        )}
      </div>

      {tab === 'batches' ? (
        <div className="rounded-xl bg-white border border-[#4B2E1A]/15 overflow-x-auto">
          <table className="w-full text-xs text-left">
            <thead>
              <tr className="border-b border-[#4B2E1A]/12 bg-[#FFF6DE]/50 text-[11px] uppercase text-[#4B2E1A]/75">
                <th className="p-3">Batch # &amp; FEFO</th>
                <th className="p-3">Product &amp; Size</th>
                <th className="p-3">Pressed / Best Before</th>
                <th className="p-3">Seed Source</th>
                <th className="p-3 text-right">Available / Made</th>
                <th className="p-3">Status</th>
                <th className="p-3 text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#F2E2B8]">
              {sortedBatches.length === 0 ? (
                <tr>
                  <td colSpan={7} className="p-8 text-center text-xs text-[#4B2E1A]/75">
                    No batches match your filter. Click &ldquo;Add New Mill Batch&rdquo; to log fresh inventory.
                  </td>
                </tr>
              ) : (
                sortedBatches.map((b, idx) => (
                  <tr key={b.id} className="hover:bg-[#FFF6DE]/40 h-[44px]">
                    <td className="p-3 font-mono font-bold">
                      {b.batchNumber}
                      {idx < 2 && b.qtyAvailable > 0 && (
                        <span className="ml-2 px-1.5 py-0.5 rounded bg-[#E3A21A] text-[#1D1B16] text-[10px]">FIRST OUT</span>
                      )}
                    </td>
                    <td className="p-3 font-semibold">{b.productNameEn} ({b.sizeLabel})</td>
                    <td className="p-3 font-mono">{b.pressedOn} → {b.bestBefore}</td>
                    <td className="p-3 text-[#4B2E1A]/80">{b.seedSource}</td>
                    <td className="p-3 text-right font-mono font-bold tabular-nums">{b.qtyAvailable} / {b.qtyMade}</td>
                    <td className="p-3">
                      <span
                        className={`px-2 py-0.5 rounded text-[10px] font-bold uppercase ${
                          b.status === 'near_expiry'
                            ? 'bg-[#D97706] text-white'
                            : b.status === 'exhausted'
                              ? 'bg-neutral-200 text-neutral-700'
                              : 'bg-[#DDEBCB] text-[#1F4D36]'
                        }`}
                      >
                        {b.status.replace(/_/g, ' ')}
                      </span>
                    </td>
                    <td className="p-3 text-right space-x-2 whitespace-nowrap">
                      <a
                        href={b.labReportUrl}
                        target="_blank"
                        rel="noreferrer"
                        className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-[#FFF6DE] border border-[#4B2E1A]/15 font-bold"
                      >
                        Lab QR <ExternalLink className="w-3 h-3" />
                      </a>
                      <Button size="sm" variant="secondary" onClick={() => { setAdjustTarget(b); setAdjustDelta(-1); }}>
                        Adjust
                      </Button>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      ) : (
        <div className="rounded-xl bg-white border border-[#4B2E1A]/15 overflow-x-auto">
          <table className="w-full text-xs text-left">
            <thead>
              <tr className="border-b border-[#4B2E1A]/12 bg-[#FFF6DE]/50 text-[11px] uppercase text-[#4B2E1A]/75">
                <th className="p-3">Timestamp</th>
                <th className="p-3">Type</th>
                <th className="p-3">Batch #</th>
                <th className="p-3">Product &amp; SKU</th>
                <th className="p-3 text-right">Qty Change</th>
                <th className="p-3">Reason &amp; Staff</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#F2E2B8]">
              {data.stockMovements.length === 0 ? (
                <tr>
                  <td colSpan={6} className="p-8 text-center text-xs text-[#4B2E1A]/75">
                    No stock movements logged yet. Batch additions, manual adjustments, and order deductions appear here automatically.
                  </td>
                </tr>
              ) : (
                data.stockMovements.map((m) => (
                  <tr key={m.id} className="h-[40px]">
                    <td className="p-3 font-mono text-[11px] text-[#4B2E1A]/75">
                      {new Date(m.createdAt).toLocaleString('en-IN', { day: '2-digit', month: 'short', hour: '2-digit', minute: '2-digit' })}
                    </td>
                    <td className="p-3">
                      <span className="px-2 py-0.5 rounded bg-[#FFF6DE] border border-[#4B2E1A]/15 font-mono text-[10px] font-bold uppercase">{m.type}</span>
                    </td>
                    <td className="p-3 font-mono font-bold">{m.batchNumber}</td>
                    <td className="p-3">{m.productName} <span className="font-mono text-[#4B2E1A]/70">({m.sku})</span></td>
                    <td className={`p-3 text-right font-mono font-bold tabular-nums ${m.qty >= 0 ? 'text-[#16A34A]' : 'text-[#DC2626]'}`}>
                      {m.qty >= 0 ? `+${m.qty}` : m.qty}
                    </td>
                    <td className="p-3">{m.reason} · <span className="text-[#4B2E1A]/70">{m.staffName}</span></td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      )}

      {/* Adjust Stock Modal */}
      <Modal open={!!adjustTarget} onClose={() => setAdjustTarget(null)} title={`Adjust Stock: ${adjustTarget?.batchNumber}`}>
        <form onSubmit={submitAdjust} className="space-y-3.5 text-xs">
          <div>
            <label className="text-xs font-semibold text-[#4B2E1A]">Adjustment Type</label>
            <select
              value={adjustType}
              onChange={(e) => setAdjustType(e.target.value as 'adjust' | 'damage' | 'in')}
              className="w-full min-h-[40px] px-3 rounded-xl bg-white border border-[#4B2E1A]/20 mt-1"
            >
              <option value="adjust">Manual Count Adjust</option>
              <option value="damage">Bottle Leak / Damage Write-off</option>
              <option value="in">Additional Refill / Restock</option>
            </select>
          </div>
          <Input label="Change Quantity (e.g. -2 or +10)" type="number" value={adjustDelta} onChange={(e) => setAdjustDelta(Number(e.target.value))} />
          <Input label="Mandatory Reason (Logged in Ledger & Audit)" required value={adjustReason} onChange={(e) => setAdjustReason(e.target.value)} placeholder="e.g. Bottle seal damage during shelf move" />
          <Button type="submit" className="w-full">Save Stock Adjustment</Button>
        </form>
      </Modal>

      {/* Add New Batch Modal with Variant Selector */}
      <Modal open={addModal} onClose={() => setAddModal(false)} title="Log New Mill Batch">
        <form onSubmit={createBatch} className="space-y-3.5 text-xs">
          <Input label="Batch Number" required value={bNum} onChange={(e) => setBNum(e.target.value)} />
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="text-xs font-semibold text-[#4B2E1A]">Product</label>
              <select
                value={bProdId}
                onChange={(e) => {
                  const p = data.products.find((pr) => pr.id === e.target.value);
                  setBProdId(e.target.value);
                  if (p) setBVarId(p.variants[0]?.id || '');
                }}
                className="w-full min-h-[42px] px-3 rounded-xl bg-white border border-[#4B2E1A]/20 mt-1"
              >
                {data.products.map((p) => <option key={p.id} value={p.id}>{p.nameEn}</option>)}
              </select>
            </div>
            <div>
              <label className="text-xs font-semibold text-[#4B2E1A]">Pack Size Variant</label>
              <select
                value={bVarId}
                onChange={(e) => setBVarId(e.target.value)}
                className="w-full min-h-[42px] px-3 rounded-xl bg-white border border-[#4B2E1A]/20 mt-1"
              >
                {selectedProduct?.variants.map((v) => (
                  <option key={v.id} value={v.id}>{v.sizeLabel} ({v.sku})</option>
                ))}
              </select>
            </div>
          </div>
          <div className="grid grid-cols-2 gap-3">
            <Input label="Pressed On" type="date" required value={bPressedOn} onChange={(e) => setBPressedOn(e.target.value)} />
            <Input label="Best Before" type="date" required value={bBestBefore} onChange={(e) => setBBestBefore(e.target.value)} />
          </div>
          <Input label="Seed Origin / Harvest Lot" required value={bSeedSource} onChange={(e) => setBSeedSource(e.target.value)} />
          <Input label="Bottles / Packs Filled" type="number" min={1} required value={bQty} onChange={(e) => setBQty(Number(e.target.value))} />
          <Button type="submit" className="w-full">Add Batch &amp; Publish NABL Lab QR</Button>
        </form>
      </Modal>
    </div>
  );
};
