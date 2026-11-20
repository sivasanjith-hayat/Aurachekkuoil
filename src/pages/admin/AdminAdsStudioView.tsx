import React, { useEffect, useState } from 'react';
import {
  AlertTriangle,
  ArrowDown,
  ArrowUp,
  Calendar,
  History,
  Monitor,
  Plus,
  Smartphone,
  Sparkles,
} from 'lucide-react';
import { formatINR, validatePromotionMargin } from '../../shared/businessRules';
import type { SiteConfig } from '../../shared/types';
import { Button, Input, Modal } from '../../components/UI';
import { useStore } from '../../context/StoreContext';
import { useAdmin } from './AdminContext';

const ADS_TOOLS = [
  { id: 'banners', label: '1. Hero Banners' },
  { id: 'announcements', label: '2. Announcement Bar' },
  { id: 'popups', label: '3. Popups & Offers' },
  { id: 'flash', label: '4. Flash Sales' },
  { id: 'coupons', label: '5. Coupons & Floors' },
  { id: 'combos', label: '6. Buy X Get Y' },
  { id: 'festivals', label: '7. Festival Campaigns' },
  { id: 'landing', label: '8. Offer Landing Pages' },
  { id: 'messages', label: '9. WhatsApp Campaigns' },
  { id: 'ad_perf', label: '10. Ad Spend & ROAS' },
  { id: 'sections', label: '11. Home Sections' },
] as const;

export const AdminAdsStudio: React.FC = () => {
  const { pushToast, refreshStore } = useStore();
  const { data, adminFetch, refreshAdmin, pendingQuickAction, setPendingQuickAction } = useAdmin();

  const [tool, setTool] = useState<(typeof ADS_TOOLS)[number]['id']>('banners');
  const [slideIdx, setSlideIdx] = useState(0);
  const [annIdx, setAnnIdx] = useState(0);
  const [couponIdx, setCouponIdx] = useState(0);
  const [flashIdx, setFlashIdx] = useState(0);

  const [previewDevice, setPreviewDevice] = useState<'desktop' | 'mobile'>('desktop');
  const [previewLang, setPreviewLang] = useState<'en' | 'ta'>('en');
  const [historyOpen, setHistoryOpen] = useState(false);
  const [calendarOpen, setCalendarOpen] = useState(false);

  const [draftConfig, setDraftConfig] = useState<SiteConfig | null>(data?.siteConfig ? JSON.parse(JSON.stringify(data.siteConfig)) : null);

  // Quick add states
  const [newCouponCode, setNewCouponCode] = useState('');
  const [newCouponVal, setNewCouponVal] = useState(10);
  const [newLpSlug, setNewLpSlug] = useState('');
  const [newLpTitle, setNewLpTitle] = useState('');
  const [newCampName, setNewCampName] = useState('');
  const [newAdChannel, setNewAdChannel] = useState<'Meta Ads' | 'Google Ads' | 'WhatsApp Broadcast' | 'Instagram Reels'>('Meta Ads');
  const [newAdUtm, setNewAdUtm] = useState('');
  const [newAdSpendInr, setNewAdSpendInr] = useState(1500);

  useEffect(() => {
    if (pendingQuickAction === 'new_coupon') {
      setTool('coupons');
      setPendingQuickAction(null);
    }
  }, [pendingQuickAction, setPendingQuickAction]);

  useEffect(() => {
    if (data?.siteConfig && !draftConfig) {
      setDraftConfig(JSON.parse(JSON.stringify(data.siteConfig)));
    }
  }, [data?.siteConfig, draftConfig]);

  if (!data || !draftConfig) return null;

  const refVariant = data.products[0]?.variants[0];
  const editedCoupon = draftConfig.coupons[couponIdx] || draftConfig.coupons[0];
  const editedDiscountPct =
    tool === 'flash'
      ? draftConfig.flashSales[flashIdx]?.discountPercent || 10
      : editedCoupon?.type === 'percent'
        ? editedCoupon.value
        : 10;

  const marginCheck = refVariant
    ? validatePromotionMargin({
        costPaise: refVariant.costPaise,
        sellPaise: refVariant.pricePaise,
        discountPercent: editedDiscountPct,
        minMarginPercent: data.settings.minProfitMarginPercent,
        approvalLimitPercent: data.settings.discountApprovalLimitPercent,
      })
    : { allowed: true, needsOwnerApproval: false, resultingMarginPercent: 25 };

  const publishLive = async (summary: string, checkDiscountPercent?: number) => {
    const res = await adminFetch('/api/v1/admin/promotions/config', {
      method: 'PUT',
      body: JSON.stringify({ nextConfig: draftConfig, summary, tool, checkDiscountPercent }),
    });
    const d = await res.json();
    if (!res.ok) {
      pushToast('error', d.message);
      return;
    }
    setDraftConfig(JSON.parse(JSON.stringify(d.siteConfig)));
    await refreshAdmin();
    await refreshStore();
    pushToast('success', 'Published! Storefront synced immediately via WebSocket.');
  };

  const restoreVersion = async (versionId: string) => {
    const res = await adminFetch(`/api/v1/admin/promotions/restore/${versionId}`, { method: 'POST' });
    const d = await res.json();
    if (res.ok) {
      setDraftConfig(JSON.parse(JSON.stringify(d.siteConfig)));
      setHistoryOpen(false);
      await refreshAdmin();
      await refreshStore();
      pushToast('success', 'Restored previous promotion version!');
    }
  };

  const addCoupon = () => {
    const code = newCouponCode.trim().toUpperCase();
    if (!code) return;
    const next = [
      ...draftConfig.coupons,
      {
        id: `cp-${Date.now()}`,
        code,
        type: 'percent' as const,
        value: Number(newCouponVal || 10),
        minOrderPaise: 50000,
        maxDiscountPaise: 25000,
        usageLimit: 500,
        usedCount: 0,
        perCustomerLimit: 2,
        customerGroup: 'All' as const,
        firstOrderOnly: false,
        stackable: false,
        startsAt: new Date().toISOString(),
        endsAt: new Date(Date.now() + 90 * 86400000).toISOString(),
        revenuePaise: 0,
        isActive: true,
        approvalStatus: 'approved' as const,
      },
    ];
    setDraftConfig({ ...draftConfig, coupons: next });
    setCouponIdx(next.length - 1);
    setNewCouponCode('');
    pushToast('info', `Added ${code} to draft — click Save & Publish Live.`);
  };

  const moveHomeSection = (idx: number, dir: -1 | 1) => {
    const sorted = [...draftConfig.homeSections].sort((a, b) => a.order - b.order);
    const swapIdx = idx + dir;
    if (swapIdx < 0 || swapIdx >= sorted.length) return;
    const temp = sorted[idx];
    sorted[idx] = sorted[swapIdx];
    sorted[swapIdx] = temp;
    const reordered = sorted.map((s, i) => ({ ...s, order: i + 1 }));
    setDraftConfig({ ...draftConfig, homeSections: reordered });
  };

  const activeSlide = draftConfig.heroSlides[slideIdx] || draftConfig.heroSlides[0];
  const activeAnn = draftConfig.announcements[annIdx] || draftConfig.announcements[0];
  const activeFlash = draftConfig.flashSales[flashIdx] || draftConfig.flashSales[0];

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="font-display text-2xl font-bold">Ads &amp; Promotions Studio (11 Tools)</h1>
          <p className="text-xs text-[#4B2E1A]/75">Publish hero slides, coupons, flash sales, and section order live with profit-margin guardrails.</p>
        </div>
        <div className="flex flex-wrap gap-2 shrink-0">
          <Button size="sm" variant="secondary" onClick={() => setCalendarOpen(true)}><Calendar className="w-3.5 h-3.5" /> Schedule</Button>
          <Button size="sm" variant="secondary" onClick={() => setHistoryOpen(true)}><History className="w-3.5 h-3.5" /> History ({data.promotionVersions.length})</Button>
          <Button
            size="sm"
            onClick={() =>
              publishLive(
                `Published ${tool} update`,
                tool === 'coupons' && editedCoupon?.type === 'percent'
                  ? editedCoupon.value
                  : tool === 'flash'
                    ? activeFlash?.discountPercent
                    : undefined
              )
            }
          >
            <Sparkles className="w-3.5 h-3.5" /> Save &amp; Publish Live
          </Button>
        </div>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 items-start">
        {/* Left Tools List */}
        <div className="lg:col-span-3 space-y-1 bg-white rounded-xl p-2.5 border border-[#4B2E1A]/15">
          {ADS_TOOLS.map((t) => (
            <button
              key={t.id}
              type="button"
              onClick={() => setTool(t.id)}
              className={`w-full text-left px-3 py-2 rounded-lg text-xs font-bold transition cursor-pointer ${
                tool === t.id ? 'bg-[#1F4D36] text-[#FFF6DE]' : 'hover:bg-[#FFF6DE]/70'
              }`}
            >
              {t.label}
            </button>
          ))}
        </div>

        {/* Center Editor */}
        <div className="lg:col-span-5 rounded-xl bg-white p-4 border border-[#4B2E1A]/15 space-y-3 text-xs">
          {tool === 'banners' && activeSlide && (
            <div className="space-y-3">
              <div className="flex items-center justify-between">
                <h2 className="font-display font-bold text-base">Hero Banner #{slideIdx + 1}</h2>
                <div className="flex gap-1">
                  {draftConfig.heroSlides.map((sl, i) => (
                    <button
                      key={sl.id}
                      type="button"
                      onClick={() => setSlideIdx(i)}
                      className={`px-2.5 py-1 rounded font-mono font-bold cursor-pointer ${slideIdx === i ? 'bg-[#1F4D36] text-[#FFF6DE]' : 'bg-[#FFF6DE]'}`}
                    >
                      0{i + 1}
                    </button>
                  ))}
                </div>
              </div>
              <Input
                label="Headline (English)"
                value={activeSlide.headlineEn}
                onChange={(e) => {
                  const next = [...draftConfig.heroSlides];
                  next[slideIdx] = { ...activeSlide, headlineEn: e.target.value };
                  setDraftConfig({ ...draftConfig, heroSlides: next });
                }}
              />
              <Input
                label="Headline (Tamil)"
                value={activeSlide.headlineTa}
                onChange={(e) => {
                  const next = [...draftConfig.heroSlides];
                  next[slideIdx] = { ...activeSlide, headlineTa: e.target.value };
                  setDraftConfig({ ...draftConfig, heroSlides: next });
                }}
              />
              <Input
                label="CTA Button Text (EN)"
                value={activeSlide.ctaTextEn}
                onChange={(e) => {
                  const next = [...draftConfig.heroSlides];
                  next[slideIdx] = { ...activeSlide, ctaTextEn: e.target.value };
                  setDraftConfig({ ...draftConfig, heroSlides: next });
                }}
              />
              <label className="flex items-center gap-2 font-bold cursor-pointer">
                <input
                  type="checkbox"
                  checked={activeSlide.isActive}
                  onChange={(e) => {
                    const next = [...draftConfig.heroSlides];
                    next[slideIdx] = { ...activeSlide, isActive: e.target.checked };
                    setDraftConfig({ ...draftConfig, heroSlides: next });
                  }}
                />
                Slide Active on Storefront
              </label>
            </div>
          )}

          {tool === 'announcements' && activeAnn && (
            <div className="space-y-3">
              <div className="flex items-center justify-between">
                <h2 className="font-display font-bold text-base">Top Announcement Bars ({draftConfig.announcements.length})</h2>
                <div className="flex gap-1">
                  {draftConfig.announcements.map((a, i) => (
                    <button
                      key={a.id}
                      type="button"
                      onClick={() => setAnnIdx(i)}
                      className={`px-2 py-1 rounded font-mono font-bold cursor-pointer ${annIdx === i ? 'bg-[#1F4D36] text-[#FFF6DE]' : 'bg-[#FFF6DE]'}`}
                    >
                      #{i + 1}
                    </button>
                  ))}
                </div>
              </div>
              <Input
                label="Text (English)"
                value={activeAnn.textEn}
                onChange={(e) => {
                  const next = [...draftConfig.announcements];
                  next[annIdx] = { ...activeAnn, textEn: e.target.value };
                  setDraftConfig({ ...draftConfig, announcements: next });
                }}
              />
              <Input
                label="Text (Tamil)"
                value={activeAnn.textTa}
                onChange={(e) => {
                  const next = [...draftConfig.announcements];
                  next[annIdx] = { ...activeAnn, textTa: e.target.value };
                  setDraftConfig({ ...draftConfig, announcements: next });
                }}
              />
              <label className="flex items-center gap-2 font-bold cursor-pointer">
                <input
                  type="checkbox"
                  checked={activeAnn.isActive}
                  onChange={(e) => {
                    const next = [...draftConfig.announcements];
                    next[annIdx] = { ...activeAnn, isActive: e.target.checked };
                    setDraftConfig({ ...draftConfig, announcements: next });
                  }}
                />
                Active in Top Ticker
              </label>
            </div>
          )}

          {tool === 'popups' && draftConfig.popups[0] && (
            <div className="space-y-3">
              <h2 className="font-display font-bold text-base">Offer Popup Settings</h2>
              <Input
                label="Popup Title (EN)"
                value={draftConfig.popups[0].titleEn}
                onChange={(e) => {
                  const next = [...draftConfig.popups];
                  next[0] = { ...next[0], titleEn: e.target.value };
                  setDraftConfig({ ...draftConfig, popups: next });
                }}
              />
              <Input
                label="Attached Coupon Code"
                value={draftConfig.popups[0].couponCode}
                onChange={(e) => {
                  const next = [...draftConfig.popups];
                  next[0] = { ...next[0], couponCode: e.target.value.toUpperCase() };
                  setDraftConfig({ ...draftConfig, popups: next });
                }}
              />
              <label className="flex items-center gap-2 font-bold cursor-pointer">
                <input
                  type="checkbox"
                  checked={draftConfig.popups[0].isActive}
                  onChange={(e) => {
                    const next = [...draftConfig.popups];
                    next[0] = { ...next[0], isActive: e.target.checked };
                    setDraftConfig({ ...draftConfig, popups: next });
                  }}
                />
                Popup Active on Storefront
              </label>
            </div>
          )}

          {tool === 'flash' && activeFlash && (
            <div className="space-y-3">
              <div className="flex items-center justify-between">
                <h2 className="font-display font-bold text-base">Flash Sales ({draftConfig.flashSales.length})</h2>
                <div className="flex gap-1">
                  {draftConfig.flashSales.map((f, i) => (
                    <button
                      key={f.id}
                      type="button"
                      onClick={() => setFlashIdx(i)}
                      className={`px-2 py-1 rounded font-mono font-bold cursor-pointer ${flashIdx === i ? 'bg-[#1F4D36] text-[#FFF6DE]' : 'bg-[#FFF6DE]'}`}
                    >
                      #{i + 1}
                    </button>
                  ))}
                </div>
              </div>
              <Input
                label="Flash Sale Title (EN)"
                value={activeFlash.titleEn}
                onChange={(e) => {
                  const next = [...draftConfig.flashSales];
                  next[flashIdx] = { ...activeFlash, titleEn: e.target.value };
                  setDraftConfig({ ...draftConfig, flashSales: next });
                }}
              />
              <Input
                label="Discount Percentage (%)"
                type="number"
                value={activeFlash.discountPercent}
                onChange={(e) => {
                  const next = [...draftConfig.flashSales];
                  next[flashIdx] = { ...activeFlash, discountPercent: Number(e.target.value) };
                  setDraftConfig({ ...draftConfig, flashSales: next });
                }}
              />
              <div className="space-y-1">
                <div className="font-bold text-[#4B2E1A]">Included Products</div>
                <div className="grid grid-cols-1 gap-1 max-h-36 overflow-y-auto p-2 rounded-lg bg-[#FFF6DE]/40 border border-[#4B2E1A]/12">
                  {data.products.map((p) => {
                    const checked = activeFlash.productIds.includes(p.id);
                    return (
                      <label key={p.id} className="flex items-center gap-2 cursor-pointer">
                        <input
                          type="checkbox"
                          checked={checked}
                          onChange={(e) => {
                            const nextIds = e.target.checked
                              ? [...activeFlash.productIds, p.id]
                              : activeFlash.productIds.filter((id) => id !== p.id);
                            const next = [...draftConfig.flashSales];
                            next[flashIdx] = { ...activeFlash, productIds: nextIds };
                            setDraftConfig({ ...draftConfig, flashSales: next });
                          }}
                        />
                        <span>{p.nameEn}</span>
                      </label>
                    );
                  })}
                </div>
              </div>
              <label className="flex items-center gap-2 font-bold cursor-pointer">
                <input
                  type="checkbox"
                  checked={activeFlash.isActive}
                  onChange={(e) => {
                    const next = [...draftConfig.flashSales];
                    next[flashIdx] = { ...activeFlash, isActive: e.target.checked };
                    setDraftConfig({ ...draftConfig, flashSales: next });
                  }}
                />
                Flash Sale Active Live
              </label>
            </div>
          )}

          {tool === 'coupons' && (
            <div className="space-y-3">
              <div className="flex items-center justify-between">
                <h2 className="font-display font-bold text-base">Coupons ({draftConfig.coupons.length})</h2>
                <div className="flex flex-wrap gap-1">
                  {draftConfig.coupons.map((cp, i) => (
                    <button
                      key={cp.id}
                      type="button"
                      onClick={() => setCouponIdx(i)}
                      className={`px-2 py-0.5 rounded font-mono font-bold cursor-pointer ${couponIdx === i ? 'bg-[#1F4D36] text-[#FFF6DE]' : 'bg-[#FFF6DE]'}`}
                    >
                      {cp.code}
                    </button>
                  ))}
                </div>
              </div>

              {editedCoupon && (
                <div className="space-y-2.5 p-3 rounded-xl bg-[#FFF6DE]/40 border border-[#4B2E1A]/12">
                  <div className="grid grid-cols-2 gap-2">
                    <Input
                      label="Coupon Code"
                      value={editedCoupon.code}
                      onChange={(e) => {
                        const next = [...draftConfig.coupons];
                        next[couponIdx] = { ...editedCoupon, code: e.target.value.toUpperCase() };
                        setDraftConfig({ ...draftConfig, coupons: next });
                      }}
                    />
                    <Input
                      label={editedCoupon.type === 'percent' ? 'Discount (%)' : 'Flat ₹ Off'}
                      type="number"
                      value={editedCoupon.type === 'percent' ? editedCoupon.value : Math.round(editedCoupon.value / 100)}
                      onChange={(e) => {
                        const next = [...draftConfig.coupons];
                        const val = editedCoupon.type === 'percent' ? Number(e.target.value) : Math.round(Number(e.target.value) * 100);
                        next[couponIdx] = { ...editedCoupon, value: val };
                        setDraftConfig({ ...draftConfig, coupons: next });
                      }}
                    />
                  </div>
                  <div className="grid grid-cols-2 gap-2">
                    <Input
                      label="Min Order ₹"
                      type="number"
                      value={Math.round(editedCoupon.minOrderPaise / 100)}
                      onChange={(e) => {
                        const next = [...draftConfig.coupons];
                        next[couponIdx] = { ...editedCoupon, minOrderPaise: Math.round(Number(e.target.value) * 100) };
                        setDraftConfig({ ...draftConfig, coupons: next });
                      }}
                    />
                    <Input
                      label="Max Discount ₹"
                      type="number"
                      value={Math.round(editedCoupon.maxDiscountPaise / 100)}
                      onChange={(e) => {
                        const next = [...draftConfig.coupons];
                        next[couponIdx] = { ...editedCoupon, maxDiscountPaise: Math.round(Number(e.target.value) * 100) };
                        setDraftConfig({ ...draftConfig, coupons: next });
                      }}
                    />
                  </div>
                  <label className="flex items-center gap-2 font-bold cursor-pointer">
                    <input
                      type="checkbox"
                      checked={editedCoupon.isActive}
                      onChange={(e) => {
                        const next = [...draftConfig.coupons];
                        next[couponIdx] = { ...editedCoupon, isActive: e.target.checked };
                        setDraftConfig({ ...draftConfig, coupons: next });
                      }}
                    />
                    Coupon Active
                  </label>
                </div>
              )}

              {/* Margin Safety Indicator */}
              <div
                className={`p-2.5 rounded-lg font-bold flex items-center gap-2 ${
                  !marginCheck.allowed ? 'bg-[#DC2626] text-white' : marginCheck.needsOwnerApproval ? 'bg-[#E3A21A]/30 text-[#4B2E1A]' : 'bg-[#DDEBCB] text-[#1F4D36]'
                }`}
              >
                <AlertTriangle className="w-4 h-4 shrink-0" />
                <span>
                  {marginCheck.message || `Margin guardrail passed (${marginCheck.resultingMarginPercent}% net margin >= ${data.settings.minProfitMarginPercent}% floor).`}
                </span>
              </div>

              {/* Add New Coupon */}
              <div className="pt-2 border-t border-[#4B2E1A]/12 flex items-end gap-2">
                <Input label="New Code" value={newCouponCode} onChange={(e) => setNewCouponCode(e.target.value)} placeholder="PONGAL15" />
                <Input label="% Off" type="number" min={1} max={50} value={newCouponVal} onChange={(e) => setNewCouponVal(Number(e.target.value))} />
                <Button size="sm" variant="secondary" onClick={addCoupon}><Plus className="w-3.5 h-3.5" /> Add</Button>
              </div>
            </div>
          )}

          {tool === 'combos' && draftConfig.combos[0] && (
            <div className="space-y-3">
              <h2 className="font-display font-bold text-base">Buy X Get Y Auto Combo</h2>
              <Input
                label="Combo Title"
                value={draftConfig.combos[0].titleEn}
                onChange={(e) => {
                  const next = [...draftConfig.combos];
                  next[0] = { ...next[0], titleEn: e.target.value };
                  setDraftConfig({ ...draftConfig, combos: next });
                }}
              />
              <div className="grid grid-cols-2 gap-2">
                <Input
                  label="Min Bottles Qty"
                  type="number"
                  value={draftConfig.combos[0].minQty}
                  onChange={(e) => {
                    const next = [...draftConfig.combos];
                    next[0] = { ...next[0], minQty: Number(e.target.value) };
                    setDraftConfig({ ...draftConfig, combos: next });
                  }}
                />
                <Input
                  label="Auto Discount %"
                  type="number"
                  value={draftConfig.combos[0].discountPercent}
                  onChange={(e) => {
                    const next = [...draftConfig.combos];
                    next[0] = { ...next[0], discountPercent: Number(e.target.value) };
                    setDraftConfig({ ...draftConfig, combos: next });
                  }}
                />
              </div>
              <label className="flex items-center gap-2 font-bold cursor-pointer">
                <input
                  type="checkbox"
                  checked={draftConfig.combos[0].isActive}
                  onChange={(e) => {
                    const next = [...draftConfig.combos];
                    next[0] = { ...next[0], isActive: e.target.checked };
                    setDraftConfig({ ...draftConfig, combos: next });
                  }}
                />
                Combo Offer Active
              </label>
            </div>
          )}

          {tool === 'festivals' && draftConfig.festivals[0] && (
            <div className="space-y-3">
              <h2 className="font-display font-bold text-base">Festival Theme Switch ({draftConfig.festivals[0].festival})</h2>
              <label className="flex items-center gap-2 font-bold cursor-pointer">
                <input
                  type="checkbox"
                  checked={draftConfig.festivals[0].isActive}
                  onChange={(e) => {
                    const next = [...draftConfig.festivals];
                    next[0] = { ...next[0], isActive: e.target.checked };
                    setDraftConfig({ ...draftConfig, festivals: next });
                  }}
                />
                Enable Festival Ribbon on Storefront
              </label>
              <Input
                label="Festival Headline (EN)"
                value={draftConfig.festivals[0].bannerHeadlineEn}
                onChange={(e) => {
                  const next = [...draftConfig.festivals];
                  next[0] = { ...next[0], bannerHeadlineEn: e.target.value };
                  setDraftConfig({ ...draftConfig, festivals: next });
                }}
              />
            </div>
          )}

          {tool === 'landing' && (
            <div className="space-y-3">
              <h2 className="font-display font-bold text-base">Offer Landing Pages ({draftConfig.landingPages.length})</h2>
              {draftConfig.landingPages.map((lp) => (
                <div key={lp.id} className="p-2.5 rounded-lg bg-[#FFF6DE]/50 border border-[#4B2E1A]/12 flex justify-between font-mono">
                  <span><strong>/{lp.slug}</strong> · {lp.headlineEn}</span>
                  <span>{lp.orders} orders</span>
                </div>
              ))}
              <div className="grid grid-cols-2 gap-2 pt-2 border-t border-[#4B2E1A]/12">
                <Input label="Slug" value={newLpSlug} onChange={(e) => setNewLpSlug(e.target.value)} placeholder="deepavali-pack" />
                <Input label="Headline" value={newLpTitle} onChange={(e) => setNewLpTitle(e.target.value)} placeholder="Festival Oil Gift Pack" />
              </div>
              <Button
                size="sm"
                variant="secondary"
                onClick={() => {
                  if (!newLpSlug.trim() || !newLpTitle.trim()) return;
                  setDraftConfig({
                    ...draftConfig,
                    landingPages: [
                      ...draftConfig.landingPages,
                      {
                        id: `lp-${Date.now()}`,
                        slug: newLpSlug.trim().toLowerCase(),
                        headlineEn: newLpTitle.trim(),
                        headlineTa: newLpTitle.trim(),
                        productIds: data.products.slice(0, 3).map((p) => p.id),
                        couponCode: draftConfig.coupons[0]?.code || 'AURA10',
                        visits: 0,
                        orders: 0,
                        isActive: true,
                      },
                    ],
                  });
                  setNewLpSlug('');
                  setNewLpTitle('');
                }}
              >
                <Plus className="w-3.5 h-3.5" /> Add Landing Page Draft
              </Button>
            </div>
          )}

          {tool === 'messages' && (
            <div className="space-y-3">
              <h2 className="font-display font-bold text-base">WhatsApp &amp; SMS Broadcasts ({draftConfig.messageCampaigns.length})</h2>
              {draftConfig.messageCampaigns.map((m) => (
                <div key={m.id} className="p-2.5 rounded-lg bg-[#FFF6DE]/50 border border-[#4B2E1A]/12">
                  <div className="font-bold">{m.name} ({m.channel.toUpperCase()})</div>
                  <div className="font-mono text-[11px]">Sent: {m.sentCount} · Orders: {m.ordersCount}</div>
                </div>
              ))}
              <div className="flex gap-2 pt-2 border-t border-[#4B2E1A]/12 items-end">
                <Input label="Broadcast Name" value={newCampName} onChange={(e) => setNewCampName(e.target.value)} placeholder="Fresh Pollachi Press Alert" />
                <Button
                  size="sm"
                  variant="secondary"
                  onClick={() => {
                    if (!newCampName.trim()) return;
                    setDraftConfig({
                      ...draftConfig,
                      messageCampaigns: [
                        ...draftConfig.messageCampaigns,
                        {
                          id: `mc-${Date.now()}`,
                          name: newCampName.trim(),
                          channel: 'whatsapp',
                          segment: 'All',
                          templateEn: 'Fresh Chekku oil pressed today at Aura Madurai.',
                          templateTa: 'ஆரா மரச்செக்கு புதிய எண்ணெய் தயார்.',
                          scheduledAt: new Date().toISOString(),
                          sentCount: 0,
                          deliveredCount: 0,
                          openedCount: 0,
                          ordersCount: 0,
                          status: 'draft',
                        },
                      ],
                    });
                    setNewCampName('');
                  }}
                >
                  <Plus className="w-3.5 h-3.5" /> Log Draft
                </Button>
              </div>
            </div>
          )}

          {tool === 'ad_perf' && (
            <div className="space-y-3">
              <h2 className="font-display font-bold text-base">Ad Spend &amp; Attribution Log ({draftConfig.adSpends.length})</h2>
              {draftConfig.adSpends.map((ad) => (
                <div key={ad.id} className="p-2.5 rounded-lg bg-[#FFF6DE]/50 border border-[#4B2E1A]/12 flex justify-between font-mono tabular-nums">
                  <span><strong>{ad.channel}</strong> ({ad.utmCampaign})</span>
                  <span className="font-bold text-[#1F4D36]">Spend {formatINR(ad.spendPaise)} · {ad.ordersCount} orders</span>
                </div>
              ))}
              <div className="grid grid-cols-3 gap-2 pt-2 border-t border-[#4B2E1A]/12 items-end">
                <div>
                  <label className="font-semibold text-[#4B2E1A]">Channel</label>
                  <select
                    value={newAdChannel}
                    onChange={(e) => setNewAdChannel(e.target.value as typeof newAdChannel)}
                    className="w-full min-h-[42px] px-2 rounded-xl bg-white border border-[#4B2E1A]/20 mt-1"
                  >
                    <option value="Meta Ads">Meta Ads</option>
                    <option value="Google Ads">Google Ads</option>
                    <option value="WhatsApp Broadcast">WhatsApp</option>
                    <option value="Instagram Reels">Reels</option>
                  </select>
                </div>
                <Input label="UTM Campaign" value={newAdUtm} onChange={(e) => setNewAdUtm(e.target.value)} placeholder="madurai_coconut" />
                <Input label="Spend ₹" type="number" value={newAdSpendInr} onChange={(e) => setNewAdSpendInr(Number(e.target.value))} />
              </div>
              <Button
                size="sm"
                variant="secondary"
                onClick={() => {
                  if (!newAdUtm.trim()) return;
                  setDraftConfig({
                    ...draftConfig,
                    adSpends: [
                      ...draftConfig.adSpends,
                      {
                        id: `ad-${Date.now()}`,
                        channel: newAdChannel,
                        utmCampaign: newAdUtm.trim(),
                        spendPaise: Math.round(newAdSpendInr * 100),
                        ordersCount: 0,
                        revenuePaise: 0,
                      },
                    ],
                  });
                  setNewAdUtm('');
                }}
              >
                <Plus className="w-3.5 h-3.5" /> Record Ad Spend
              </Button>
            </div>
          )}

          {tool === 'sections' && (
            <div className="space-y-2">
              <h2 className="font-display font-bold text-base">Homepage Section Order &amp; Visibility</h2>
              {[...draftConfig.homeSections]
                .sort((a, b) => a.order - b.order)
                .map((sec, idx, arr) => (
                  <div key={sec.id} className="p-2.5 rounded-lg bg-[#FFF6DE]/50 border border-[#4B2E1A]/12 flex items-center justify-between gap-2">
                    <label className="flex items-center gap-2 font-semibold cursor-pointer">
                      <input
                        type="checkbox"
                        checked={sec.visible}
                        onChange={(e) => {
                          const next = draftConfig.homeSections.map((item) =>
                            item.id === sec.id ? { ...item, visible: e.target.checked } : item
                          );
                          setDraftConfig({ ...draftConfig, homeSections: next });
                        }}
                      />
                      <span>{sec.label}</span>
                    </label>
                    <div className="flex gap-1">
                      <button type="button" disabled={idx === 0} onClick={() => moveHomeSection(idx, -1)} className="p-1 rounded bg-white border border-[#4B2E1A]/15 disabled:opacity-30 cursor-pointer" aria-label={`Move ${sec.label} up`}>
                        <ArrowUp className="w-3.5 h-3.5" />
                      </button>
                      <button type="button" disabled={idx === arr.length - 1} onClick={() => moveHomeSection(idx, 1)} className="p-1 rounded bg-white border border-[#4B2E1A]/15 disabled:opacity-30 cursor-pointer" aria-label={`Move ${sec.label} down`}>
                        <ArrowDown className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  </div>
                ))}
            </div>
          )}
        </div>

        {/* Right Live Preview */}
        <div className="lg:col-span-4 rounded-xl bg-white p-4 border border-[#4B2E1A]/15 space-y-3">
          <div className="flex items-center justify-between">
            <span className="text-xs font-bold uppercase text-[#1F4D36]">Live Preview</span>
            <div className="flex gap-1">
              <button type="button" onClick={() => setPreviewDevice('desktop')} aria-label="Desktop preview" className={`p-1.5 rounded cursor-pointer ${previewDevice === 'desktop' ? 'bg-[#E3A21A]' : 'bg-[#FFF6DE]'}`}><Monitor className="w-3.5 h-3.5" /></button>
              <button type="button" onClick={() => setPreviewDevice('mobile')} aria-label="Mobile preview" className={`p-1.5 rounded cursor-pointer ${previewDevice === 'mobile' ? 'bg-[#E3A21A]' : 'bg-[#FFF6DE]'}`}><Smartphone className="w-3.5 h-3.5" /></button>
              <button type="button" onClick={() => setPreviewLang(previewLang === 'en' ? 'ta' : 'en')} className="px-2 py-1 rounded bg-[#FFF6DE] font-mono text-[11px] font-bold cursor-pointer">{previewLang.toUpperCase()}</button>
            </div>
          </div>

          <div className={`mx-auto rounded-xl overflow-hidden border border-[#4B2E1A]/20 bg-[#FFF6DE] ${previewDevice === 'mobile' ? 'max-w-[260px]' : 'w-full'}`}>
            <div className="bg-[#1F4D36] text-[#FFF6DE] px-3 py-1.5 text-[10px] text-center truncate">
              {previewLang === 'ta' ? activeAnn?.textTa : activeAnn?.textEn}
            </div>
            <div className="relative h-44 bg-[#1D1B16] text-[#FFF6DE] p-4 flex flex-col justify-end">
              <img src={activeSlide?.desktopImage} alt="Preview" className="absolute inset-0 w-full h-full object-cover opacity-50" />
              <div className="relative z-10">
                <div className="font-display font-bold text-base leading-tight">
                  {previewLang === 'ta' ? activeSlide?.headlineTa : activeSlide?.headlineEn}
                </div>
                <span className="mt-2 inline-block px-3 py-1 rounded-full bg-[#E3A21A] text-[#1D1B16] text-[10px] font-bold">
                  {previewLang === 'ta' ? activeSlide?.ctaTextTa : activeSlide?.ctaTextEn}
                </span>
              </div>
            </div>
          </div>
        </div>
      </div>

      {/* History Modal */}
      <Modal open={historyOpen} onClose={() => setHistoryOpen(false)} title="Promotion Version History (1-Click Undo)">
        <div className="space-y-2">
          {data.promotionVersions.length === 0 ? (
            <p className="text-xs text-[#4B2E1A]/75 text-center py-4">No promotion publish history recorded yet.</p>
          ) : (
            data.promotionVersions.map((v) => (
              <div key={v.id} className="p-3 rounded-xl bg-white border border-[#4B2E1A]/15 flex items-center justify-between text-xs">
                <div>
                  <div className="font-bold">{v.summary} ({v.tool})</div>
                  <div className="text-[#4B2E1A]/70 font-mono">{v.changedBy} · {new Date(v.createdAt).toLocaleString('en-IN')}</div>
                </div>
                <Button size="sm" variant="secondary" onClick={() => restoreVersion(v.id)}>Restore</Button>
              </div>
            ))
          )}
        </div>
      </Modal>

      {/* Calendar Modal */}
      <Modal open={calendarOpen} onClose={() => setCalendarOpen(false)} title="Campaign Schedule Calendar">
        <div className="space-y-2 text-xs">
          {draftConfig.flashSales.map((f) => (
            <div key={f.id} className="p-3 rounded-xl bg-white border border-[#4B2E1A]/15 flex justify-between">
              <span className="font-bold">{f.titleEn} (-{f.discountPercent}%)</span>
              <span className="font-mono">Until {new Date(f.endsAt).toLocaleDateString('en-IN')}</span>
            </div>
          ))}
          {draftConfig.festivals.map((fv) => (
            <div key={fv.id} className="p-3 rounded-xl bg-white border border-[#4B2E1A]/15 flex justify-between">
              <span className="font-bold">{fv.name} ({fv.couponCode})</span>
              <span className="font-mono">{fv.isActive ? 'Live Now' : 'Scheduled'}</span>
            </div>
          ))}
        </div>
      </Modal>
    </div>
  );
};
