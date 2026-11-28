import React, { useEffect, useState } from 'react';
import { AlertTriangle, ExternalLink, Plus, Search, Trash2 } from 'lucide-react';
import { formatINR } from '../../shared/businessRules';
import type { Product, ProductStatus } from '../../shared/types';
import { Button, Chip, Input, Modal } from '../../components/UI';
import { useStore } from '../../context/StoreContext';
import { useAdmin } from './AdminContext';

const CORE_BROCHURE_IDS = new Set([
  'prod-coconut',
  'prod-groundnut',
  'prod-sesame',
  'prod-ulundhu-kali',
  'prod-kavuni-kali',
  'prod-ragi-malt',
  'prod-vendaya-kali',
  'prod-herbal-jaggery',
  'prod-health-mix',
]);

export const AdminProducts: React.FC = () => {
  const { pushToast, refreshStore } = useStore();
  const { data, adminFetch, refreshAdmin, pendingQuickAction, setPendingQuickAction, focusedEntityId, setFocusedEntityId } = useAdmin();

  const [catFilter, setCatFilter] = useState<'all' | 'chekku-oils' | 'sprouted-mixes' | 'pantry'>('all');
  const [searchQ, setSearchQ] = useState('');
  const [editing, setEditing] = useState<Product | null>(null);
  const [editTab, setEditTab] = useState<'basic' | 'variants' | 'seo'>('basic');

  // Add Product modal state
  const [addOpen, setAddOpen] = useState(false);
  const [newNameEn, setNewNameEn] = useState('');
  const [newNameTa, setNewNameTa] = useState('');
  const [newCat, setNewCat] = useState<'chekku-oils' | 'sprouted-mixes' | 'pantry'>('chekku-oils');
  const [newSizeLabel, setNewSizeLabel] = useState('1 L');
  const [newSellInr, setNewSellInr] = useState(350);
  const [newMrpInr, setNewMrpInr] = useState(390);
  const [newCostInr, setNewCostInr] = useState(230);
  const [newInitialStock, setNewInitialStock] = useState(48);
  const [newHsn, setNewHsn] = useState('1515');
  const [newImageUrl, setNewImageUrl] = useState('');

  useEffect(() => {
    if (pendingQuickAction === 'new_product') {
      setAddOpen(true);
      setPendingQuickAction(null);
    }
  }, [pendingQuickAction, setPendingQuickAction]);

  useEffect(() => {
    if (focusedEntityId && data) {
      const target = data.products.find((p) => p.id === focusedEntityId || p.slug === focusedEntityId);
      if (target) {
        setEditing(JSON.parse(JSON.stringify(target)));
        setEditTab('variants');
        setFocusedEntityId(null);
      }
    }
  }, [focusedEntityId, data, setFocusedEntityId]);

  if (!data) return null;

  const filtered = data.products.filter((p) => {
    if (catFilter !== 'all' && p.categorySlug !== catFilter) return false;
    if (searchQ && !`${p.nameEn} ${p.nameTa} ${p.hsnCode} ${p.variants.map((v) => v.sku).join(' ')}`.toLowerCase().includes(searchQ.toLowerCase())) {
      return false;
    }
    return true;
  });

  const saveProduct = async () => {
    if (!editing) return;
    const res = await adminFetch(`/api/v1/admin/products/${editing.id}`, {
      method: 'PUT',
      body: JSON.stringify(editing),
    });
    if (res.ok) {
      setEditing(null);
      await refreshAdmin();
      await refreshStore();
      pushToast('success', 'Product updated & saved to SQL database!');
    }
  };

  const deleteCustomProduct = async (prod: Product) => {
    if (CORE_BROCHURE_IDS.has(prod.id)) return;
    const res = await adminFetch(`/api/v1/admin/products/${prod.id}`, {
      method: 'DELETE',
    });
    if (res.ok) {
      await refreshAdmin();
      await refreshStore();
      pushToast('info', `Removed ${prod.nameEn} from catalog.`);
    }
  };

  const createNewProduct = async (e: React.FormEvent) => {
    e.preventDefault();
    const slug = newNameEn.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') || `oil-${Date.now()}`;
    const prodId = `prod-${slug}`;
    const skuCode = `AU-${Math.floor(300 + Math.random() * 699)}`;
    const stockUnits = Math.max(1, Number(newInitialStock || 48));
    const payload = {
      id: prodId,
      slug,
      categorySlug: newCat,
      useType: newCat === 'chekku-oils' ? 'chekku_oils' : newCat === 'sprouted-mixes' ? 'sprouted_mixes' : 'pantry',
      nameEn: newNameEn.trim(),
      nameTa: newNameTa.trim() || newNameEn.trim(),
      shortTagEn: 'Fresh Pollachi Wood-Pressed Mill Batch',
      shortTagTa: 'பொள்ளாச்சி மரச்செக்கு தயாரிப்பு',
      descriptionEn: `${newNameEn.trim()} prepared in small batches at Aura Chekku Oil Mill.`,
      descriptionTa: `${newNameTa.trim() || newNameEn.trim()} — சுத்தமான தயாரிப்பு.`,
      benefitsEn: ['Zero chemical refining', 'Lab tested purity'],
      benefitsTa: ['கலப்படமற்ற தூய்மை'],
      howToUseEn: 'Use daily for traditional South Indian cooking.',
      howToUseTa: 'தினசரி சமையலுக்கு ஏற்றது.',
      nutrition: { energyKcal: 884, totalFatG: 100, mufaG: 45, pufaG: 30, transFatG: 0 },
      storageEn: 'Store in cool dry place.',
      storageTa: 'குளிர்ந்த உலர்ந்த இடத்தில் வைக்கவும்.',
      shelfLifeDays: 180,
      hsnCode: newHsn,
      gstPercent: 5,
      images: newImageUrl.trim() ? [newImageUrl.trim()] : undefined,
      attributes: { bestForEn: 'Daily Cooking', bestForTa: 'சமையல்', strength: 3, purityBadgeEn: 'Lab Tested', purityBadgeTa: 'ஆய்வக பரிசோதனை' },
      badges: ['new'],
      status: 'live',
      seoTitle: `${newNameEn.trim()} | Aura Chekku Oil Mill`,
      seoDescription: `Buy ${newNameEn.trim()} direct from Aura Chekku Oil Mill Madurai.`,
      variants: [
        {
          id: `${prodId}-v1`,
          productId: prodId,
          sku: skuCode,
          sizeLabel: newSizeLabel,
          volumeMl: 1000,
          weightGrams: 1060,
          boxDimensionsCm: { l: 11, w: 11, h: 28 },
          mrpPaise: Math.round(newMrpInr * 100),
          pricePaise: Math.round(newSellInr * 100),
          costPaise: Math.round(newCostInr * 100),
          barcode: `8908012${Math.floor(100 + Math.random() * 899)}`,
          onHand: stockUnits,
          reserved: 0,
          minLevel: 10,
          isActive: true,
        },
      ],
    };
    const res = await adminFetch('/api/v1/admin/products', { method: 'POST', body: JSON.stringify(payload) });
    if (res.ok) {
      setAddOpen(false);
      setNewNameEn('');
      setNewNameTa('');
      setNewImageUrl('');
      setNewInitialStock(48);
      await refreshAdmin();
      await refreshStore();
      pushToast('success', `${payload.nameEn} added with ${stockUnits} units in stock & saved to SQL database!`);
    }
  };

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="font-display text-2xl font-bold">Products, Variants &amp; Margins ({filtered.length})</h1>
          <p className="text-xs text-[#4B2E1A]/75">Edit retail pricing, MRP, cost basis, HSN tax codes, and SEO live on storefront.</p>
        </div>
        <Button size="sm" onClick={() => setAddOpen(true)}>
          <Plus className="w-4 h-4" /> Add New Product
        </Button>
      </div>

      {/* Category Filter + Search */}
      <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl bg-white border border-[#4B2E1A]/15 p-3">
        <div className="flex flex-wrap gap-1.5">
          {[
            { k: 'all' as const, l: 'All Categories' },
            { k: 'chekku-oils' as const, l: 'Chekku Oils' },
            { k: 'sprouted-mixes' as const, l: 'Sprouted Mixes' },
            { k: 'pantry' as const, l: 'Pantry & Jaggery' },
          ].map((c) => (
            <Chip key={c.k} active={catFilter === c.k} onClick={() => setCatFilter(c.k)}>
              {c.l}
            </Chip>
          ))}
        </div>
        <div className="relative">
          <Search className="w-3.5 h-3.5 absolute left-3 top-1/2 -translate-y-1/2 text-[#4B2E1A]/60" />
          <input
            type="search"
            value={searchQ}
            onChange={(e) => setSearchQ(e.target.value)}
            placeholder="Search product, SKU, HSN..."
            className="min-h-[36px] pl-8 pr-3 rounded-lg bg-[#FFF6DE]/50 border border-[#4B2E1A]/20 text-xs w-56"
          />
        </div>
      </div>

      <div className="rounded-xl bg-white border border-[#4B2E1A]/15 overflow-x-auto">
        <table className="w-full text-xs text-left">
          <thead>
            <tr className="border-b border-[#4B2E1A]/12 bg-[#FFF6DE]/50 text-[11px] uppercase text-[#4B2E1A]/75">
              <th className="p-3">Product &amp; HSN</th>
              <th className="p-3">Pack Variants &amp; Margins</th>
              <th className="p-3 text-right">Avail Stock</th>
              <th className="p-3 text-right">30d Sales</th>
              <th className="p-3">Status</th>
              <th className="p-3 text-right">Actions</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-[#F2E2B8]">
            {filtered.map((p) => {
              const totalAvail = p.variants.reduce((sum, v) => sum + Math.max(0, v.onHand - v.reserved), 0);
              const belowFloor = p.variants.some((v) => {
                const margin = v.pricePaise > 0 ? ((v.pricePaise - v.costPaise) / v.pricePaise) * 100 : 0;
                return margin < data.settings.minProfitMarginPercent;
              });
              return (
                <tr key={p.id} className="hover:bg-[#FFF6DE]/40">
                  <td className="p-3">
                    <div className="flex items-center gap-2.5">
                      <div className="flex items-center gap-1 shrink-0">
                        <img src={p.images[0]} alt={p.nameEn} className="w-10 h-10 rounded-lg object-contain bg-[#FFF6DE] border border-[#4B2E1A]/12" />
                        {p.images[1] && (
                          <div className="relative">
                            <img src={p.images[1]} alt={`${p.nameEn} 500 mL`} className="w-10 h-10 rounded-lg object-contain bg-[#FFF6DE] border border-[#1F4D36]/30" />
                            <span className="absolute -bottom-1 -right-1 px-1 rounded bg-[#1F4D36] text-[#FFF6DE] text-[8px] font-mono font-bold">500mL</span>
                          </div>
                        )}
                      </div>
                      <div>
                        <div className="font-bold text-[#1D1B16]">{p.nameEn}</div>
                        <div className="text-[11px] text-[#4B2E1A]/70">{p.nameTa} · <span className="font-mono">HSN {p.hsnCode} ({p.gstPercent}%)</span></div>
                      </div>
                    </div>
                  </td>
                  <td className="p-3 font-mono tabular-nums space-y-0.5">
                    {p.variants.map((v) => {
                      const margin = v.pricePaise > 0 ? (((v.pricePaise - v.costPaise) / v.pricePaise) * 100).toFixed(1) : '0.0';
                      const warn = Number(margin) < data.settings.minProfitMarginPercent;
                      return (
                        <div key={v.id} className="flex items-center gap-2">
                          <span className="font-bold">{v.sku} ({v.sizeLabel}):</span>
                          <span>{formatINR(v.pricePaise)}</span>
                          <span className={`text-[10px] font-bold ${warn ? 'text-[#DC2626]' : 'text-[#16A34A]'}`}>
                            {margin}% margin
                          </span>
                        </div>
                      );
                    })}
                    {belowFloor && <span className="text-[10px] font-sans text-[#DC2626] font-bold">Below {data.settings.minProfitMarginPercent}% safety floor!</span>}
                  </td>
                  <td className="p-3 text-right font-mono font-bold tabular-nums">{totalAvail}</td>
                  <td className="p-3 text-right font-mono tabular-nums">{p.salesLast30Days}</td>
                  <td className="p-3">
                    <span className={`px-2 py-0.5 rounded text-[10px] font-bold uppercase ${p.status === 'live' ? 'bg-[#DDEBCB] text-[#1F4D36]' : 'bg-neutral-200 text-neutral-700'}`}>
                      {p.status}
                    </span>
                  </td>
                  <td className="p-3 text-right whitespace-nowrap space-x-1.5">
                    <Button size="sm" variant="secondary" onClick={() => { setEditing(JSON.parse(JSON.stringify(p))); setEditTab('basic'); }}>
                      Edit SKU
                    </Button>
                    {!CORE_BROCHURE_IDS.has(p.id) && (
                      <Button
                        size="sm"
                        variant="ghost"
                        onClick={() => deleteCustomProduct(p)}
                        title="Delete custom product"
                      >
                        <Trash2 className="w-3.5 h-3.5 text-[#DC2626]" />
                      </Button>
                    )}
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>

      {/* Tabbed Editor */}
      <Modal open={!!editing} onClose={() => setEditing(null)} title={editing ? `Edit: ${editing.nameEn}` : ''} maxWidth="max-w-3xl">
        {editing && (
          <div className="space-y-4 text-xs">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex gap-1.5">
                <Chip active={editTab === 'basic'} onClick={() => setEditTab('basic')}>Basic &amp; GST</Chip>
                <Chip active={editTab === 'variants'} onClick={() => setEditTab('variants')}>Variants, Cost &amp; Margins</Chip>
                <Chip active={editTab === 'seo'} onClick={() => setEditTab('seo')}>SEO Preview</Chip>
              </div>
              <a href={`/product/${editing.slug}`} target="_blank" rel="noreferrer" className="text-[#1F4D36] font-bold inline-flex items-center gap-1 hover:underline">
                View Store Page <ExternalLink className="w-3.5 h-3.5" />
              </a>
            </div>

            {editTab === 'basic' && (
              <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                <Input label="Name (English)" value={editing.nameEn} onChange={(e) => setEditing({ ...editing, nameEn: e.target.value })} />
                <Input label="Name (Tamil)" value={editing.nameTa} onChange={(e) => setEditing({ ...editing, nameTa: e.target.value })} />
                <Input label="Short Tagline (EN)" value={editing.shortTagEn} onChange={(e) => setEditing({ ...editing, shortTagEn: e.target.value })} />
                <Input label="Short Tagline (TA)" value={editing.shortTagTa} onChange={(e) => setEditing({ ...editing, shortTagTa: e.target.value })} />
                <Input label="HSN Code" value={editing.hsnCode} onChange={(e) => setEditing({ ...editing, hsnCode: e.target.value })} />
                <div className="grid grid-cols-2 gap-2">
                  <Input label="GST %" type="number" value={editing.gstPercent} onChange={(e) => setEditing({ ...editing, gstPercent: Number(e.target.value) })} />
                  <div>
                    <label className="text-xs font-semibold text-[#4B2E1A]">Visibility</label>
                    <select
                      value={editing.status}
                      onChange={(e) => setEditing({ ...editing, status: e.target.value as ProductStatus })}
                      className="w-full min-h-[42px] px-3 rounded-xl bg-white border border-[#4B2E1A]/20 text-xs mt-1"
                    >
                      <option value="live">Live</option>
                      <option value="hidden">Hidden</option>
                      <option value="draft">Draft</option>
                    </select>
                  </div>
                </div>
              </div>
            )}

            {editTab === 'variants' && (
              <div className="space-y-2.5">
                {editing.variants.map((v, idx) => {
                  const margin = v.pricePaise > 0 ? Number((((v.pricePaise - v.costPaise) / v.pricePaise) * 100).toFixed(1)) : 0;
                  const warn = margin < data.settings.minProfitMarginPercent;
                  return (
                    <div key={v.id} className={`p-3 rounded-xl border space-y-2 ${warn ? 'border-[#DC2626] bg-[#DC2626]/5' : 'bg-white border-[#4B2E1A]/15'}`}>
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <span className="font-mono font-bold">{v.sku} · {v.sizeLabel}</span>
                        <span className={`font-mono font-bold ${warn ? 'text-[#DC2626]' : 'text-[#16A34A]'}`}>
                          {warn && <AlertTriangle className="w-3.5 h-3.5 inline mr-1" />}
                          Margin: {margin}%
                        </span>
                      </div>
                      <div className="grid grid-cols-2 sm:grid-cols-5 gap-2">
                        <Input
                          label="MRP ₹"
                          type="number"
                          value={Math.round(v.mrpPaise / 100)}
                          onChange={(e) => {
                            const next = [...editing.variants];
                            next[idx] = { ...v, mrpPaise: Math.round(Number(e.target.value) * 100) };
                            setEditing({ ...editing, variants: next });
                          }}
                        />
                        <Input
                          label="Sell ₹"
                          type="number"
                          value={Math.round(v.pricePaise / 100)}
                          onChange={(e) => {
                            const next = [...editing.variants];
                            next[idx] = { ...v, pricePaise: Math.round(Number(e.target.value) * 100) };
                            setEditing({ ...editing, variants: next });
                          }}
                        />
                        <Input
                          label="Mill Cost ₹"
                          type="number"
                          value={Math.round(v.costPaise / 100)}
                          onChange={(e) => {
                            const next = [...editing.variants];
                            next[idx] = { ...v, costPaise: Math.round(Number(e.target.value) * 100) };
                            setEditing({ ...editing, variants: next });
                          }}
                        />
                        <Input
                          label="Stock On-Hand"
                          type="number"
                          value={v.onHand}
                          onChange={(e) => {
                            const next = [...editing.variants];
                            next[idx] = { ...v, onHand: Math.max(0, Number(e.target.value)) };
                            setEditing({ ...editing, variants: next });
                          }}
                        />
                        <Input
                          label="Low Alert Qty"
                          type="number"
                          value={v.minLevel}
                          onChange={(e) => {
                            const next = [...editing.variants];
                            next[idx] = { ...v, minLevel: Number(e.target.value) };
                            setEditing({ ...editing, variants: next });
                          }}
                        />
                      </div>
                    </div>
                  );
                })}
              </div>
            )}

            {editTab === 'seo' && (
              <div className="space-y-3">
                <Input label="SEO Title" value={editing.seoTitle} onChange={(e) => setEditing({ ...editing, seoTitle: e.target.value })} />
                <Input label="SEO Description" value={editing.seoDescription} onChange={(e) => setEditing({ ...editing, seoDescription: e.target.value })} />
                <div className="p-3.5 rounded-xl bg-[#FFF6DE]/50 border border-[#4B2E1A]/15">
                  <div className="text-[11px] font-mono text-[#1F4D36]">aurachekkuoilmill.in/product/{editing.slug}</div>
                  <div className="text-sm font-bold text-[#1a0dab] mt-0.5">{editing.seoTitle}</div>
                  <div className="text-xs text-[#4B2E1A] mt-0.5">{editing.seoDescription}</div>
                </div>
              </div>
            )}

            <div className="flex justify-end gap-2 pt-2">
              <Button variant="ghost" onClick={() => setEditing(null)}>Cancel</Button>
              <Button onClick={saveProduct}>Save &amp; Sync Live</Button>
            </div>
          </div>
        )}
      </Modal>

      {/* Add New Product Modal */}
      <Modal open={addOpen} onClose={() => setAddOpen(false)} title="Create New Product SKU">
        <form onSubmit={createNewProduct} className="space-y-3 text-xs">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <Input label="Product Name (EN)" required value={newNameEn} onChange={(e) => setNewNameEn(e.target.value)} placeholder="e.g. Chekku Almond Oil" />
            <Input label="Product Name (TA)" value={newNameTa} onChange={(e) => setNewNameTa(e.target.value)} placeholder="பாதாம் எண்ணெய்" />
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="text-xs font-semibold text-[#4B2E1A]">Category</label>
              <select
                value={newCat}
                onChange={(e) => setNewCat(e.target.value as 'chekku-oils' | 'sprouted-mixes' | 'pantry')}
                className="w-full min-h-[42px] px-3 rounded-xl bg-white border border-[#4B2E1A]/20 text-xs mt-1"
              >
                <option value="chekku-oils">Chekku Oils</option>
                <option value="sprouted-mixes">Sprouted Mixes</option>
                <option value="pantry">Pantry &amp; Jaggery</option>
              </select>
            </div>
            <Input label="HSN Code" value={newHsn} onChange={(e) => setNewHsn(e.target.value)} />
          </div>
          <div className="grid grid-cols-2 sm:grid-cols-5 gap-2">
            <Input label="Pack Size" required value={newSizeLabel} onChange={(e) => setNewSizeLabel(e.target.value)} />
            <Input label="MRP ₹" type="number" required value={newMrpInr} onChange={(e) => setNewMrpInr(Number(e.target.value))} />
            <Input label="Sell ₹" type="number" required value={newSellInr} onChange={(e) => setNewSellInr(Number(e.target.value))} />
            <Input label="Cost ₹" type="number" required value={newCostInr} onChange={(e) => setNewCostInr(Number(e.target.value))} />
            <Input label="Initial Stock" type="number" required value={newInitialStock} onChange={(e) => setNewInitialStock(Number(e.target.value))} />
          </div>
          <Input
            label="Product Photo URL (Optional)"
            value={newImageUrl}
            onChange={(e) => setNewImageUrl(e.target.value)}
            placeholder="/products/1l-chekku-groundnut-oil.svg"
          />
          <Button type="submit" className="w-full">Add Product to Store Catalog</Button>
        </form>
      </Modal>
    </div>
  );
};
