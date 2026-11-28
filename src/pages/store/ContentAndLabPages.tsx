import React, { useEffect, useRef, useState } from 'react';
import gsap from 'gsap';
import { ScrollTrigger } from 'gsap/ScrollTrigger';
import {
  Check,
  ChevronDown,
  Copy,
  Download,
  FileCheck2,
  HelpCircle,
  MapPin,
  MessageCircle,
  Phone,
  Printer,
  ShieldCheck,
  Sparkles,
  Tag,
  WifiOff,
  Wrench,
} from 'lucide-react';
import { useStore } from '../../context/StoreContext';
import { computeFlashDiscountPricePaise, formatINR, getVariantImage } from '../../shared/businessRules';
import { StoreGoogleMap } from '../../components/StoreMap';
import {
  WHOLESALE_BROCHURE_URL,
  WHOLESALE_CATALOG_SKUS,
  WHOLESALE_HIGHLIGHTS,
  calculateWholesaleEstimate,
  type WholesaleCategory,
} from '../../shared/wholesaleCatalog';
import { useReducedMotionSetting } from '../../design-system/motion';
import { OilDropMascot } from '../../components/Mascot';
import {
  DripUnderline,
  WavyDivider,
  WoodenChekkuSpin,
} from '../../components/SignatureAnimations';
import {
  BlogPhotoFrameCard,
  Button,
  Chip,
  EmptyState,
  ErrorState,
  Input,
  Modal,
} from '../../components/UI';

gsap.registerPlugin(ScrollTrigger);

/* ==================== OFFERS PAGE ==================== */
export const OffersPage: React.FC = () => {
  const { siteConfig, products, addToCart, pushToast, lang, navigate } = useStore();
  const flash = siteConfig?.flashSales.filter((f) => f.isActive && f.approvalStatus === 'approved') || [];
  const coupons = siteConfig?.coupons.filter((c) => c.isActive && c.approvalStatus === 'approved') || [];
  const combos = siteConfig?.combos.filter((c) => c.isActive) || [];
  const [selectedVariantByProd, setSelectedVariantByProd] = useState<Record<string, string>>({});

  return (
    <div className="max-w-[1280px] mx-auto px-4 md:px-8 py-10 space-y-10">
      <div>
        <span className="text-xs font-bold uppercase text-[#C7402D]">FRESH PRESS DEALS · MADURAI STORE</span>
        <h1 className="font-display text-3xl md:text-4xl font-bold mt-1">Mill Offers, Combos & Active Coupons</h1>
        <p className="text-sm text-[#4B2E1A]/80 mt-1">
          Retail rates match our live storefront pricing (including +₹40 retail handling per bottle for Chekku Oils and +₹30 for Sprouted Mixes, Jaggery &amp; Health Mix), with automatic Flash Sale &amp; 3+ Pack Combo savings calculated live at checkout.
        </p>
        <DripUnderline className="mt-2" />
      </div>

      {/* Coupons & Combos */}
      <div className="grid grid-cols-1 md:grid-cols-4 gap-4">
        {coupons.map((cp) => (
          <div key={cp.id} className="rounded-[24px] bg-white p-5 border-2 border-dashed border-[#E3A21A] flex flex-col justify-between gap-3">
            <div>
              <span className="inline-flex items-center gap-1 text-xs font-bold text-[#1F4D36]">
                <Tag className="w-3.5 h-3.5" /> {cp.firstOrderOnly ? 'First Order Offer' : `${cp.customerGroup} Offer`}
              </span>
              <h3 className="font-display text-xl font-bold mt-1">
                {cp.type === 'percent' ? `${cp.value}% OFF` : `${formatINR(cp.value)} OFF`}
              </h3>
              <p className="text-xs text-[#4B2E1A]/80 mt-1">
                Min order {formatINR(cp.minOrderPaise)} · Max discount {formatINR(cp.maxDiscountPaise)}
              </p>
            </div>
            <button
              type="button"
              onClick={() => {
                navigator.clipboard?.writeText(cp.code);
                pushToast('success', `Copied ${cp.code}!`);
              }}
              className="min-h-[42px] px-4 rounded-xl bg-[#FFF6DE] border border-[#4B2E1A]/20 font-mono font-bold text-sm flex items-center justify-between cursor-pointer"
            >
              <span>{cp.code}</span>
              <Copy className="w-4 h-4 text-[#1F4D36]" />
            </button>
          </div>
        ))}

        {combos.map((cb) => (
          <div key={cb.id} className="rounded-[24px] bg-[#1F4D36] text-[#FFF6DE] p-5 flex flex-col justify-between gap-3">
            <div>
              <span className="text-xs font-bold text-[#E3A21A]">AUTO COMBO DISCOUNT · {cb.discountPercent}% OFF</span>
              <h3 className="font-display text-xl font-bold mt-1">{lang === 'ta' ? cb.titleTa : cb.titleEn}</h3>
              <p className="text-xs text-[#DDEBCB] mt-1">{lang === 'ta' ? cb.ruleTextTa : cb.ruleTextEn}</p>
            </div>
            <Button size="sm" onClick={() => navigate('/shop')}>Build {cb.minQty}+ Pack Combo →</Button>
          </div>
        ))}
      </div>

      {/* Flash Sale Products */}
      {flash.length > 0 && (
        <section className="space-y-4">
          <div className="flex flex-wrap items-baseline justify-between gap-2">
            <div>
              <span className="text-xs font-bold uppercase text-[#C7402D]">ACTIVE FLASH OFFER</span>
              <h2 className="font-display text-2xl font-bold">
                {lang === 'ta' ? flash[0].titleTa : flash[0].titleEn} ({flash[0].discountPercent}% Off)
              </h2>
            </div>
            <span className="text-xs font-semibold text-[#1F4D36]">Select 1 L or 500 mL below to see live flash rates</span>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
            {products.filter((p) => flash[0].productIds.includes(p.id)).map((prod) => {
              const selectedId = selectedVariantByProd[prod.id] || prod.variants[0]?.id;
              const dv = prod.variants.find((v) => v.id === selectedId) || prod.variants[0];
              if (!dv) return null;
              const { flashPricePaise, savedPaise } = computeFlashDiscountPricePaise(dv.pricePaise, flash[0].discountPercent);

              return (
                <div key={prod.id} className="rounded-[24px] bg-white p-4 border border-[#C7402D]/30 flex flex-col justify-between gap-3">
                  <div>
                    <div className="relative">
                      <img src={getVariantImage(prod, dv)} alt={`${prod.nameEn} ${dv.sizeLabel}`} className="aspect-square w-full rounded-2xl object-contain bg-[#F8F1DF] p-2" />
                      <span className="absolute top-2 left-2 px-2.5 py-1 rounded-full bg-[#C7402D] text-white text-[11px] font-bold">
                        Save {formatINR(savedPaise)} ({flash[0].discountPercent}% OFF)
                      </span>
                    </div>
                    <h3 className="font-display font-bold text-base mt-3">{lang === 'ta' ? prod.nameTa : prod.nameEn}</h3>
                    <p className="text-xs text-[#4B2E1A]/75 mt-0.5">{dv.sku} · {dv.sizeLabel}</p>

                    {prod.variants.length > 1 && (
                      <div className="flex flex-wrap gap-1.5 mt-2">
                        {prod.variants.map((v) => (
                          <button
                            key={v.id}
                            type="button"
                            onClick={() => setSelectedVariantByProd((prev) => ({ ...prev, [prod.id]: v.id }))}
                            className={`px-2.5 py-1 rounded-full text-xs font-bold border transition cursor-pointer ${
                              v.id === dv.id
                                ? 'bg-[#1F4D36] text-[#FFF6DE] border-[#1F4D36]'
                                : 'bg-[#FFF6DE] text-[#4B2E1A] border-[#E5D4AA]'
                            }`}
                          >
                            {v.sizeLabel}
                          </button>
                        ))}
                      </div>
                    )}
                  </div>

                  <div className="flex items-center justify-between pt-2 border-t border-[#4B2E1A]/10">
                    <div>
                      <div className="font-bold text-lg text-[#C7402D]">{formatINR(flashPricePaise)}</div>
                      <div className="text-xs text-[#4B2E1A]/60 line-through">Retail {formatINR(dv.pricePaise)}</div>
                    </div>
                    <Button size="sm" onClick={() => addToCart(prod.id, dv.id, 1)}>Add</Button>
                  </div>
                </div>
              );
            })}
          </div>
        </section>
      )}

      {/* Official 12-SKU Retail vs Wholesale Rate Breakdown */}
      <section className="rounded-[24px] bg-white border border-[#4B2E1A]/15 p-5 md:p-6 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h2 className="font-display text-xl font-bold">Official Retail Rate Sheet vs Wholesale Rate (All 12 Brochure SKUs)</h2>
            <p className="text-xs text-[#4B2E1A]/75">
              Every item in your Cart and Checkout calculates at the exact <strong>Official Store Retail Rate</strong> (Wholesale Rate + ₹40 for Chekku Oils / + ₹30 for Sprouted Mixes, Jaggery &amp; Health Mix). Apply code <strong className="font-mono text-[#1F4D36]">AURA10</strong> at checkout for 10% OFF.{' '}
              <button type="button" onClick={() => navigate('/wholesale')} className="underline font-bold text-[#1F4D36] cursor-pointer">
                View Bulk Case Wholesale Catalogue →
              </button>
            </p>
          </div>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse text-sm">
            <thead>
              <tr className="border-b-2 border-[#E5D4AA] text-xs uppercase text-[#4B2E1A]/75">
                <th className="py-2.5 px-3">SKU</th>
                <th className="py-2.5 px-3">Product &amp; Pack</th>
                <th className="py-2.5 px-3">Wholesale Rate (Case)</th>
                <th className="py-2.5 px-3">Retail Markup</th>
                <th className="py-2.5 px-3">Official Retail Rate (Cart Total)</th>
                <th className="py-2.5 px-3">With Coupon AURA10</th>
                <th className="py-2.5 px-3 text-right">Action</th>
              </tr>
            </thead>
            <tbody>
              {products.flatMap((prod) => {
                const isOil = prod.categorySlug === 'chekku-oils';
                const markupInr = isOil ? 40 : 30;
                return prod.variants.map((v) => {
                  const wsSku = WHOLESALE_CATALOG_SKUS.find((s) => s.code === v.sku);
                  const wholesalePaise = wsSku ? wsSku.rateInr * 100 : v.pricePaise - markupInr * 100;
                  const { flashPricePaise, savedPaise } = computeFlashDiscountPricePaise(v.pricePaise, 10);
                  return (
                    <tr key={v.id} className="border-b border-[#E5D4AA]/50 hover:bg-[#FFFDF7]">
                      <td className="py-2.5 px-3 font-mono text-xs font-bold text-[#1F4D36]">{v.sku}</td>
                      <td className="py-2.5 px-3 font-semibold">
                        <div className="flex items-center gap-2.5">
                          <img
                            src={getVariantImage(prod, v)}
                            alt={`${prod.nameEn} ${v.sizeLabel}`}
                            className="w-10 h-10 rounded-lg object-contain bg-[#F8F1DF] border border-[#E5D4AA] shrink-0 p-0.5"
                          />
                          <div>
                            <div>{lang === 'ta' ? prod.nameTa : prod.nameEn}</div>
                            <div className="text-xs font-normal text-[#4B2E1A]/70">{v.sizeLabel}</div>
                          </div>
                        </div>
                      </td>
                      <td className="py-2.5 px-3 text-xs text-[#4B2E1A]/70 tabular-nums">{formatINR(wholesalePaise)}</td>
                      <td className="py-2.5 px-3 text-xs font-semibold text-[#4B2E1A] tabular-nums">+₹{markupInr}</td>
                      <td className="py-2.5 px-3 font-extrabold text-base text-[#1D1B16] tabular-nums">{formatINR(v.pricePaise)}</td>
                      <td className="py-2.5 px-3 font-bold text-[#1F4D36] tabular-nums">
                        {formatINR(flashPricePaise)}{' '}
                        <span className="text-[11px] font-normal text-[#C7402D]">
                          (-{formatINR(savedPaise)})
                        </span>
                      </td>
                      <td className="py-2.5 px-3 text-right">
                        <Button size="sm" onClick={() => addToCart(prod.id, v.id, 1)}>Add {formatINR(v.pricePaise)}</Button>
                      </td>
                    </tr>
                  );
                });
              })}
            </tbody>
          </table>
        </div>
      </section>
    </div>
  );
};

/* ==================== AURA DROPS PAGE ==================== */
export const AuraDropsPage: React.FC = () => {
  const { customer, navigate } = useStore();
  return (
    <div className="max-w-4xl mx-auto px-4 md:px-8 py-8 sm:py-12 space-y-8">
      <div className="rounded-[24px] bg-[#1F4D36] text-[#FFF6DE] p-5 sm:p-8 md:p-10 text-center space-y-4">
        <div className="flex justify-center"><OilDropMascot expression="celebrating" size={88} /></div>
        <h1 className="font-display text-2xl sm:text-3xl md:text-4xl font-bold">Aura Drops Loyalty</h1>
        <p className="text-xs sm:text-sm text-[#DDEBCB] max-w-xl mx-auto leading-relaxed">
          Earn 1 Aura Drop on every ₹10 spent. Collect +50 Drops for photo reviews and +150 Drops per referral. 1 Drop = ₹1 instant discount at checkout.
        </p>
        <div className="pt-2">
          <Button size="lg" className="w-full sm:w-auto" onClick={() => navigate(customer ? '/account' : '/login')}>
            {customer ? `View My ${customer.auraPoints} Drops →` : 'Sign In & Claim 50 Welcome Drops →'}
          </Button>
        </div>
      </div>
    </div>
  );
};

/* ==================== ABOUT PAGE ==================== */
export const AboutPage: React.FC = () => {
  const { navigate } = useStore();
  return (
    <div className="max-w-4xl mx-auto px-4 md:px-8 py-12 space-y-8">
      <div>
        <span className="text-xs font-bold uppercase text-[#1F4D36]">POLLACHI HERITAGE MILL</span>
        <h1 className="font-display text-3xl md:text-4xl font-bold mt-1">Our Story: Honest Wood-Pressed Oils</h1>
        <DripUnderline className="mt-1" />
      </div>
      <div className="rounded-[24px] overflow-hidden border border-[#4B2E1A]/15">
        <img src="/src/assets/images/hero_chekku_mill_1794881791871.jpg" alt="Aura Chekku Oil Mill Pollachi" className="w-full h-72 object-cover" />
      </div>
      <div className="rounded-[24px] bg-white p-6 md:p-8 border border-[#4B2E1A]/15 space-y-4 text-sm md:text-base leading-relaxed text-[#4B2E1A]">
        <p>
          Started along Udumalpet Main Road in Pollachi, Aura Chekku Oil Mill partners directly with small Tamil Nadu farmers growing heritage red groundnuts, black Tindivanam sesame seeds, and sun-cured West Coast coconuts.
        </p>
        <p>
          We never refine, bleach, deodorize, or heat our oils. Our Vaagai wooden mortars crush each batch slowly at 14 RPM, let it settle naturally in food-grade stainless steel tanks for 48 hours, and verify every batch in an independent NABL-accredited laboratory before bottling.
        </p>
        <div className="flex flex-wrap gap-3 pt-2">
          <Button onClick={() => navigate('/our-process')}>Watch 7-Stage Chekku Journey</Button>
        </div>
      </div>
    </div>
  );
};

/* ==================== OUR PROCESS PAGE (GSAP SCROLLTRIGGER PINNED 7 STAGES) ==================== */
const PROCESS_STAGES = [
  { num: '01', title: 'Farmer Seed Selection', ta: 'விவசாயிகள் விதைத் தேர்வு', desc: 'Hand-picked bold Pollachi groundnuts, Tindivanam sesame, and ball copra checked for natural oil richness.' },
  { num: '02', title: 'Solar Yard Drying', ta: 'சூரிய உலர்த்தல்', desc: 'Three days of gentle Tamil Nadu sunlight lowers seed moisture below 6% without artificial kilns.' },
  { num: '03', title: 'Magnetic Destoning & Cleaning', ta: 'தூய்மைப்படுத்துதல்', desc: 'Gravity sieves and magnets remove dust, husk, and tiny stones so only clean whole kernels enter the mortar.' },
  { num: '04', title: '14 RPM Vaagai Wood Pressing', ta: 'வாகை மரச்செக்கு ஆட்டல்', desc: 'Seasoned Vaagai wood pestle turns slowly at 14 RPM, keeping pressing temperature cool under 42°C.' },
  { num: '05', title: '48-Hour Gravity Settling', ta: '48 மணி நேர இயற்கை தெளிவு', desc: 'Zero chemical clarifiers or heat bleaching. Fine seed sediments gently settle to the tank bottom naturally.' },
  { num: '06', title: 'NABL Lab Purity Check', ta: 'NABL ஆய்வக சோதனை', desc: 'Every batch is tested for FFA acidity, peroxide freshness, moisture, and 0% mineral or argemone adulteration.' },
  { num: '07', title: 'Leak-Proof Bottle Sealing & Direct Mill Dispatch', ta: 'பாதுகாப்பான பேக்கிங் & டெலிவரி', desc: 'Induction-sealed glass & food-grade tins packed safely in honeycomb sleeves and dispatched directly from our Madurai mill.' },
];

export const OurProcessPage: React.FC = () => {
  const { lang, navigate } = useStore();
  const reduced = useReducedMotionSetting();
  const containerRef = useRef<HTMLDivElement | null>(null);
  const [activeStage, setActiveStage] = useState(0);

  useEffect(() => {
    if (reduced || !containerRef.current) return;
    const ctx = gsap.context(() => {
      const cards = gsap.utils.toArray<HTMLElement>('.process-stage-card');
      cards.forEach((card, i) => {
        ScrollTrigger.create({
          trigger: card,
          start: 'top center',
          end: 'bottom center',
          onEnter: () => setActiveStage(i),
          onEnterBack: () => setActiveStage(i),
        });
      });
    }, containerRef);
    return () => ctx.revert();
  }, [reduced]);

  return (
    <div ref={containerRef} className="max-w-[1200px] mx-auto px-4 md:px-8 py-10 md:py-16">
      <div className="mb-10">
        <span className="text-xs font-bold uppercase text-[#1F4D36]">7-STAGE SCROLL JOURNEY</span>
        <h1 className="font-display text-3xl md:text-5xl font-bold mt-1">From Pollachi Soil to Golden Drop</h1>
        <DripUnderline className="mt-1" />
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 items-start">
        {/* Pinned left column */}
        <div className="lg:col-span-5 lg:sticky lg:top-[96px] rounded-[24px] bg-[#1F4D36] text-[#FFF6DE] p-7 space-y-5">
          <div className="flex items-center justify-between">
            <span className="text-xs font-bold text-[#E3A21A]">STAGE 0{activeStage + 1} / 07</span>
            <div className="flex gap-1.5">
              {PROCESS_STAGES.map((st, idx) => (
                <button
                  key={st.num}
                  type="button"
                  onClick={() => setActiveStage(idx)}
                  aria-label={`Stage ${idx + 1}`}
                  className={`h-2.5 rounded-full transition-all cursor-pointer ${idx === activeStage ? 'w-7 bg-[#E3A21A]' : 'w-2.5 bg-white/30'}`}
                />
              ))}
            </div>
          </div>

          <div className="flex justify-center py-4">
            <WoodenChekkuSpin size={160} />
          </div>

          <div>
            <h2 className="font-display text-2xl font-bold text-[#E3A21A]">
              {lang === 'ta' ? PROCESS_STAGES[activeStage].ta : PROCESS_STAGES[activeStage].title}
            </h2>
            <p className="text-sm text-[#DDEBCB] mt-2 leading-relaxed">{PROCESS_STAGES[activeStage].desc}</p>
          </div>
          <Button className="w-full" onClick={() => navigate('/shop')}>Shop Fresh Batch Oils →</Button>
        </div>

        {/* Scrolling right stages */}
        <div className="lg:col-span-7 space-y-5">
          {PROCESS_STAGES.map((st, idx) => (
            <div
              key={st.num}
              onClick={() => setActiveStage(idx)}
              className={`process-stage-card rounded-[24px] p-6 border transition-all cursor-pointer ${
                idx === activeStage
                  ? 'bg-white border-[#E3A21A] elevation-2'
                  : 'bg-white/70 border-[#4B2E1A]/12 hover:bg-white'
              }`}
            >
              <div className="flex items-center gap-3">
                <span className="w-10 h-10 rounded-full bg-[#E3A21A] text-[#1D1B16] font-bold text-xs flex items-center justify-center">
                  {st.num}
                </span>
                <div>
                  <h3 className="font-display text-xl font-bold text-[#1D1B16]">{lang === 'ta' ? st.ta : st.title}</h3>
                  <p className="text-xs text-[#4B2E1A]/75">{lang === 'ta' ? st.title : st.ta}</p>
                </div>
              </div>
              <p className="text-sm text-[#4B2E1A] mt-3 leading-relaxed">{st.desc}</p>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
};

/* ==================== WHOLESALE & B2B PAGE (AURA CATALOGUE 2026–27) ==================== */
export const WholesalePage: React.FC = () => {
  const { lang, pushToast } = useStore();
  const [catFilter, setCatFilter] = useState<'all' | WholesaleCategory>('all');
  const [skuSearch, setSkuSearch] = useState('');
  const [brochureModalOpen, setBrochureModalOpen] = useState(false);
  const [brochureTab, setBrochureTab] = useState<'overview' | 'pdf'>('overview');

  // Interactive Case Order Builder state (code -> number of cases)
  const [caseMap, setCaseMap] = useState<Record<string, number>>({
    'AU-103': 1,
    'AU-201': 1,
  });

  const estimate = calculateWholesaleEstimate(caseMap);

  const visibleSkus = WHOLESALE_CATALOG_SKUS.filter((sku) => {
    if (catFilter !== 'all' && sku.category !== catFilter) return false;
    if (skuSearch.trim()) {
      const q = skuSearch.trim().toLowerCase();
      return (
        sku.code.toLowerCase().includes(q) ||
        sku.nameEn.toLowerCase().includes(q) ||
        sku.nameTa.toLowerCase().includes(q) ||
        sku.packSize.toLowerCase().includes(q)
      );
    }
    return true;
  });

  const adjustCases = (code: string, nextVal: number) => {
    const safe = Math.max(0, Math.min(99, nextVal));
    setCaseMap((prev) => ({ ...prev, [code]: safe }));
  };

  // Become an AURA Trade Partner enquiry form
  const [biz, setBiz] = useState('');
  const [gst, setGst] = useState('');
  const [email, setEmail] = useState('');
  const [address, setAddress] = useState('');
  const [product, setProduct] = useState('AURA 2026–27 Retail & Wholesale Mix (AU-101 to AU-206)');
  const [qty, setQty] = useState('2+ mixed cases');
  const [phone, setPhone] = useState('');
  const [submitted, setSubmitted] = useState(false);
  const [formErr, setFormErr] = useState('');
  const formRef = useRef<HTMLDivElement | null>(null);

  const loadEstimateIntoForm = () => {
    if (estimate.totalCases === 0) {
      pushToast('info', 'Select at least 1 case above to load your estimate.');
      return;
    }
    setProduct(estimate.summaryText);
    setQty(`${estimate.totalCases} cases (${estimate.totalUnits} units) · Est. ₹${estimate.subtotalInr.toLocaleString('en-IN')}`);
    formRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' });
    pushToast('success', 'Case estimate loaded into your B2B partner quote form!');
  };

  const copyWhatsappOrder = () => {
    if (estimate.totalCases === 0) {
      pushToast('info', 'Add cases first to copy your order summary.');
      return;
    }
    const text = `Vanakkam Aura Wholesale Desk! Requesting 2026-27 Wholesale Order:\n${estimate.summaryText}\nEstimated Subtotal (excl. GST): ₹${estimate.subtotalInr.toLocaleString('en-IN')}`;
    navigator.clipboard?.writeText(text);
    pushToast('success', 'Wholesale case order copied for WhatsApp!');
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setFormErr('');
    const res = await fetch('/api/v1/wholesale-enquiry', {
      method: 'POST',
      credentials: 'include',
      cache: 'no-store',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        businessName: biz,
        gstNumber: gst,
        email,
        address,
        product,
        qty,
        estimatedTotalInr: estimate.subtotalInr > 0 ? estimate.subtotalInr : undefined,
        phone,
      }),
    });
    const d = await res.json();
    if (!res.ok) {
      setFormErr(d.message || 'Please check business name and valid 10-digit mobile.');
      pushToast('error', d.message || 'Please check your trade partner details.');
      return;
    }
    setSubmitted(true);
    pushToast('success', 'Trade partner enquiry received! Our Madurai B2B desk will call within 4 hours.');
  };

  return (
    <div className="max-w-[1220px] mx-auto px-4 md:px-8 py-10 space-y-10">
      {/* Heritage Brochure Banner (mirrors Cover & Page 2 of AURA Wholesale Catalogue 2026-27) */}
      <section className="rounded-[28px] bg-[#1F4D36] text-[#FFF6DE] p-7 md:p-10 border-2 border-[#E3A21A]/40 elevation-2 space-y-6">
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-6">
          <div className="space-y-3 max-w-2xl">
            <span className="inline-flex items-center gap-2 px-3.5 py-1 rounded-full bg-[#E3A21A] text-[#1D1B16] text-xs font-bold tracking-wider uppercase">
              A TASTE OF TRADITION · EDITION 2026–27
            </span>
            <h1 className="font-display text-3xl md:text-5xl font-bold leading-tight text-[#FFF6DE]">
              {lang === 'ta' ? 'ஆரா மொத்த விற்பனை பட்டியல் (2026–27)' : 'Tradition in every pack, trust in every bite.'}
            </h1>
            <p className="text-sm md:text-base text-[#DDEBCB] leading-relaxed">
              {lang === 'ta'
                ? 'உங்கள் கடைகள் மற்றும் உணவகங்களுக்கு மரச்செக்கு எண்ணெய்கள், முளைகட்டிய களி மாவு, மூலிகை நாட்டுச்சர்க்கரை & சத்துமாவு.'
                : 'AURA brings home-style food traditions to your shelves — wood-pressed (chekku) oils, sprouted kali mixes, herbal jaggery and a multi-millet health mix, all in premium, shelf-ready packaging.'}
            </p>
          </div>

          <div className="flex flex-wrap gap-2.5 shrink-0">
            <a
              href={WHOLESALE_BROCHURE_URL}
              download="AURA_Wholesale_Catalogue_2026-27.pdf"
              className="min-h-[46px] px-5 rounded-full bg-[#E3A21A] text-[#1D1B16] font-bold text-sm inline-flex items-center gap-2 hover:bg-[#d19212] transition shadow-sm"
            >
              <Download className="w-4 h-4" /> Download Brochure PDF
            </a>
            <Button variant="secondary" onClick={() => setBrochureModalOpen(true)}>
              <FileCheck2 className="w-4 h-4" /> Preview Brochure
            </Button>
            <Button variant="secondary" onClick={() => window.print()}>
              <Printer className="w-4 h-4" /> Print Rate Card
            </Button>
          </div>
        </div>

        {/* 12 Products | 3 Categories | 2 Pack Formats | 1 Price List */}
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 pt-4 border-t border-white/15 text-center">
          {[
            { num: '12', label: 'PRODUCTS' },
            { num: '3', label: 'CATEGORIES' },
            { num: '2', label: 'PACK FORMATS' },
            { num: '1', label: 'PRICE LIST' },
          ].map((stat) => (
            <div key={stat.label} className="rounded-2xl bg-white/10 py-3 px-4 border border-[#E3A21A]/20">
              <div className="font-display text-2xl md:text-3xl font-bold text-[#E3A21A] tabular-nums">{stat.num}</div>
              <div className="text-[11px] font-bold tracking-widest text-[#FFF6DE]/90 mt-0.5">{stat.label}</div>
            </div>
          ))}
        </div>
      </section>

      {/* 4 Catalogue Pillars */}
      <section className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        {WHOLESALE_HIGHLIGHTS.map((h) => (
          <div key={h.num} className="rounded-[24px] bg-white p-5 border border-[#4B2E1A]/12 elevation-1 space-y-2">
            <span className="inline-flex items-center justify-center w-9 h-9 rounded-full bg-[#F2E2B8] text-[#4B2E1A] font-display font-bold text-sm">
              {h.num}
            </span>
            <h2 className="font-display text-lg font-bold text-[#1D1B16]">{lang === 'ta' ? h.titleTa : h.titleEn}</h2>
            <p className="text-xs text-[#4B2E1A]/85 leading-relaxed">{lang === 'ta' ? h.descTa : h.descEn}</p>
          </div>
        ))}
      </section>

      {/* Interactive 12-SKU Catalogue & Case Estimator */}
      <section className="space-y-5">
        <div className="flex flex-col md:flex-row md:items-end justify-between gap-4">
          <div>
            <span className="text-xs font-bold uppercase tracking-wider text-[#1F4D36]">RANGE — AT A GLANCE &amp; CASE BUILDER</span>
            <h2 className="font-display text-2xl md:text-3xl font-bold mt-0.5">The AURA Wholesale Range (12 SKUs)</h2>
            <DripUnderline className="mt-1" />
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <input
              type="search"
              value={skuSearch}
              onChange={(e) => setSkuSearch(e.target.value)}
              placeholder="Search AU-103, gingelly, ragi..."
              aria-label="Search wholesale SKUs"
              className="min-h-[40px] px-4 rounded-full bg-white border border-[#4B2E1A]/20 text-xs w-full sm:w-56"
            />
          </div>
        </div>

        <div className="flex flex-wrap gap-2">
          {[
            { id: 'all' as const, label: 'All Range (12)' },
            { id: 'chekku_oils' as const, label: '01 · Chekku Oils (6)' },
            { id: 'sprouted_mixes' as const, label: '02 · Sprouted Mixes (4)' },
            { id: 'pantry' as const, label: '03 · Jaggery & Health Mix (2)' },
          ].map((c) => (
            <Chip key={c.id} active={catFilter === c.id} onClick={() => setCatFilter(c.id)}>
              {c.label}
            </Chip>
          ))}
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-5">
          {visibleSkus.map((sku) => {
            const caseQty = caseMap[sku.code] || 0;
            const caseTotalInr = sku.rateInr * sku.unitsPerCase;
            return (
              <article
                key={sku.code}
                className="rounded-[24px] bg-white border border-[#4B2E1A]/15 p-5 flex flex-col gap-3 elevation-1"
              >
                <div className="flex gap-4 items-start">
                  <img
                    src={sku.image}
                    alt={sku.nameEn}
                    className="w-20 h-20 rounded-2xl object-contain p-1 border border-[#4B2E1A]/12 shrink-0 bg-[#F8F1DF]"
                  />
                  <div className="min-w-0 flex-1">
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-mono text-xs font-bold px-2.5 py-0.5 rounded-full bg-[#1F4D36] text-[#FFF6DE]">
                        {sku.code}
                      </span>
                      <span className="text-xs font-bold text-[#4B2E1A]/75">{sku.packSize}</span>
                    </div>
                    <h3 className="font-display text-lg font-bold text-[#1D1B16] mt-1.5 leading-snug">
                      {lang === 'ta' ? sku.nameTa : sku.nameEn}
                    </h3>
                    <div className="flex flex-wrap gap-1.5 mt-1.5">
                      {sku.tags.map((t) => (
                        <span key={t} className="px-2 py-0.5 rounded-full bg-[#DDEBCB] text-[#1F4D36] text-[10px] font-bold">
                          {t}
                        </span>
                      ))}
                    </div>
                  </div>
                </div>

                <p className="text-xs text-[#4B2E1A]/85 leading-relaxed">
                  {lang === 'ta' ? sku.descTa : sku.descEn}
                </p>

                <div className="rounded-2xl bg-[#FFF6DE]/75 border border-[#4B2E1A]/10 p-3 text-xs space-y-1.5 mt-auto">
                  <div className="flex justify-between">
                    <span className="text-[#4B2E1A]/75">Pack Size / Case Pack</span>
                    <span className="font-bold text-[#1D1B16]">{sku.packSize} · {sku.casePackLabel}</span>
                  </div>
                  <div className="flex justify-between items-baseline">
                    <span className="text-[#4B2E1A]/75">Wholesale Rate</span>
                    <span className="font-bold text-[#1F4D36] tabular-nums">
                      <span className="text-base">₹{sku.rateInr}</span> / {sku.unitLabel}{' '}
                      <span className="text-[11px] text-[#4B2E1A]/75">(₹{caseTotalInr.toLocaleString('en-IN')}/case)</span>
                    </span>
                  </div>
                </div>

                {/* Case Stepper */}
                <div className="flex items-center justify-between pt-1">
                  <span className="text-xs font-semibold text-[#4B2E1A]">Order Cases:</span>
                  <div className="inline-flex items-center rounded-full border border-[#4B2E1A]/25 bg-[#FFF6DE] h-[38px] px-1">
                    <button
                      type="button"
                      aria-label={`Decrease cases for ${sku.code}`}
                      onClick={() => adjustCases(sku.code, caseQty - 1)}
                      className="w-8 h-8 rounded-full hover:bg-[#F2E2B8] font-bold cursor-pointer"
                    >
                      −
                    </button>
                    <span className="w-9 text-center text-xs font-bold tabular-nums">{caseQty}</span>
                    <button
                      type="button"
                      aria-label={`Increase cases for ${sku.code}`}
                      onClick={() => adjustCases(sku.code, caseQty + 1)}
                      className="w-8 h-8 rounded-full hover:bg-[#F2E2B8] font-bold cursor-pointer"
                    >
                      +
                    </button>
                  </div>
                </div>
              </article>
            );
          })}
        </div>

        {/* Live Wholesale Case Estimator Bar */}
        <div className="rounded-[24px] bg-[#F2E2B8] border-2 border-[#4B2E1A]/20 p-5 md:p-6 flex flex-col lg:flex-row items-start lg:items-center justify-between gap-4">
          <div className="space-y-1">
            <span className="text-xs font-bold uppercase text-[#1F4D36]">WHOLESALE CASE ORDER ESTIMATOR</span>
            {estimate.totalCases === 0 ? (
              <p className="text-sm font-semibold text-[#4B2E1A]">Use + / − on any product card above to build your store case order.</p>
            ) : (
              <>
                <div className="font-display text-2xl font-bold text-[#1D1B16] tabular-nums">
                  {estimate.totalCases} {estimate.totalCases === 1 ? 'Case' : 'Cases'} ({estimate.totalUnits} units) · Est.{' '}
                  <span className="text-[#1F4D36]">₹{estimate.subtotalInr.toLocaleString('en-IN')}</span>{' '}
                  <span className="text-xs font-normal text-[#4B2E1A]">(Excl. applicable GST)</span>
                </div>
                <p className="text-xs text-[#4B2E1A]/85 max-w-2xl line-clamp-2">{estimate.summaryText}</p>
              </>
            )}
          </div>
          <div className="flex flex-wrap gap-2.5 shrink-0">
            <Button variant="secondary" size="sm" onClick={copyWhatsappOrder}>
              <Copy className="w-3.5 h-3.5" /> Copy Order List
            </Button>
            <Button size="sm" onClick={loadEstimateIntoForm}>
              Load into Partner Quote ↓
            </Button>
          </div>
        </div>
      </section>

      {/* Official Price List (12 Brochure SKUs Only) */}
      <section className="rounded-[24px] bg-white p-6 md:p-8 border border-[#4B2E1A]/15 space-y-5">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <span className="text-xs font-bold uppercase text-[#1F4D36]">PRICE LIST — WHOLESALE 2026–27</span>
            <h2 className="font-display text-2xl font-bold mt-0.5">Official Wholesale Price List (INR)</h2>
          </div>
          <span className="px-3.5 py-1.5 rounded-full bg-[#1F4D36] text-[#FFF6DE] text-xs font-bold">
            12 Official Brochure SKUs (AU-101 to AU-206)
          </span>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-sm text-left">
            <thead>
              <tr className="bg-[#1F4D36] text-[#FFF6DE] text-xs uppercase">
                <th className="py-3 px-3 rounded-l-xl">Code</th>
                <th className="py-3 px-3">Product</th>
                <th className="py-3 px-3">Pack</th>
                <th className="py-3 px-3">Case Pack</th>
                <th className="py-3 px-3 text-right rounded-r-xl">Wholesale Rate</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#F2E2B8] tabular-nums">
              {WHOLESALE_CATALOG_SKUS.map((sku) => (
                <tr key={sku.code} className="hover:bg-[#FFF6DE]/50">
                  <td className="py-3 px-3 font-mono font-bold text-[#1F4D36]">{sku.code}</td>
                  <td className="py-3 px-3 font-semibold">{sku.nameEn}</td>
                  <td className="py-3 px-3">{sku.packSize}</td>
                  <td className="py-3 px-3">{sku.casePackLabel}</td>
                  <td className="py-3 px-3 text-right font-bold">
                    ₹{sku.rateInr} <span className="text-xs font-normal text-[#4B2E1A]/75">/ {sku.unitLabel}</span>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
          <div className="mt-4 pt-3 border-t border-[#F2E2B8] text-[11px] text-[#4B2E1A]/80 space-y-1">
            <p>Rates are per bottle (oils), per set of 2 pouches (kali mixes &amp; ragi malt) and per piece (jaggery &amp; health mix).</p>
            <p>Case pack: every oil case holds 12 L (1 L × 12 or 500 mL × 24). Kali mixes &amp; ragi malt: 12 sets = 24 pcs. Jaggery &amp; health mix: 24 pcs.</p>
            <p>Rates are subject to revision without prior notice. Applicable taxes extra.</p>
          </div>
        </div>
      </section>

      {/* Become an AURA Trade Partner Enquiry Form (mirrors Back Cover) */}
      <section ref={formRef} className="rounded-[24px] sm:rounded-[28px] bg-[#1F4D36] text-[#FFF6DE] p-4 sm:p-7 md:p-10 space-y-5">
        <div>
          <span className="text-xs font-bold uppercase tracking-widest text-[#E3A21A]">LET&apos;S GROW TOGETHER</span>
          <h2 className="font-display text-2xl md:text-3xl font-bold mt-1">Become an AURA Trade Partner</h2>
          <p className="text-sm text-[#DDEBCB] mt-1">Distributors, retailers and institutional buyers welcome.</p>
        </div>

        {submitted ? (
          <div className="p-5 rounded-2xl bg-[#FFF6DE] text-[#1F4D36] font-bold flex items-center gap-3">
            <Check className="w-5 h-5 shrink-0" /> Trade enquiry logged! Our Madurai B2B desk will send your formal GST proforma invoice on WhatsApp.
          </div>
        ) : (
          <form onSubmit={handleSubmit} className="rounded-[20px] sm:rounded-[24px] bg-white text-[#1D1B16] p-4 sm:p-6 grid grid-cols-1 sm:grid-cols-2 gap-4">
            <Input label="Distributor / Store / Hotel Name" required value={biz} onChange={(e) => setBiz(e.target.value)} placeholder="Sri Lakshmi Super Market" />
            <Input label="Phone / WhatsApp (+91)" required value={phone} onChange={(e) => setPhone(e.target.value)} placeholder="+91 99441 63620" />
            <Input label="Business Email" type="email" value={email} onChange={(e) => setEmail(e.target.value)} placeholder="orders@lakshmistores.in" />
            <Input label="GSTIN (Optional)" value={gst} onChange={(e) => setGst(e.target.value)} placeholder="33AABCA9842F1Z5" />
            <Input label="Delivery City / Store Address" value={address} onChange={(e) => setAddress(e.target.value)} placeholder="E Masi St, Madurai, TN" />
            <Input label="Minimum Order / Case Quantity" value={qty} onChange={(e) => setQty(e.target.value)} />
            <div className="sm:col-span-2">
              <Input label="Selected Catalogue SKUs / Products" value={product} onChange={(e) => setProduct(e.target.value)} />
            </div>
            {formErr && <p className="sm:col-span-2 text-xs font-bold text-[#C7402D]">{formErr}</p>}
            <div className="sm:col-span-2 flex flex-col sm:flex-row sm:items-center justify-between gap-3 pt-1">
              <span className="text-xs text-[#4B2E1A]/75">Direct dispatch from Aura Chekku Oil Mill, Madurai via GST invoice.</span>
              <Button type="submit" size="lg" className="w-full sm:w-auto">Submit Trade Partner Request →</Button>
            </div>
          </form>
        )}
      </section>

      {/* Official Brochure PDF Reader Modal */}
      <Modal
        open={brochureModalOpen}
        onClose={() => setBrochureModalOpen(false)}
        title="AURA Wholesale Catalogue — Edition 2026–27"
        maxWidth="max-w-4xl"
      >
        <div className="space-y-4">
          <div className="flex flex-wrap gap-2">
            <Chip active={brochureTab === 'overview'} onClick={() => setBrochureTab('overview')}>
              Catalogue Overview (10 Pages)
            </Chip>
            <Chip active={brochureTab === 'pdf'} onClick={() => setBrochureTab('pdf')}>
              Embedded PDF Viewer
            </Chip>
          </div>

          {brochureTab === 'overview' ? (
            <div className="rounded-2xl bg-white border border-[#4B2E1A]/15 overflow-hidden">
              <div className="bg-[#1F4D36] text-[#FFF6DE] p-6 space-y-2">
                <span className="inline-block px-3 py-0.5 rounded-full bg-[#E3A21A] text-[#1D1B16] text-[11px] font-bold uppercase tracking-wider">
                  Heritage • Tradition • Purity · Edition 2026–27
                </span>
                <h3 className="font-display text-2xl font-bold">AURA Chekku Oil Mill &amp; Traditional Foods</h3>
                <p className="text-xs text-[#DDEBCB]">
                  10-page B2B Wholesale Catalogue covering Wood-Pressed Oils (AU-101 to AU-106), Sprouted Kali &amp; Malt Mixes (AU-201 to AU-204), and Herbal Jaggery &amp; Health Mix (AU-205 to AU-206).
                </p>
              </div>
              <div className="p-5 grid grid-cols-1 md:grid-cols-3 gap-4 text-xs">
                <div className="rounded-xl bg-[#FFF6DE] p-4 border border-[#4B2E1A]/12 space-y-1.5">
                  <div className="font-bold text-[#1F4D36] uppercase">Section 01 · Chekku Oils</div>
                  <div className="font-semibold">AU-101 to AU-106 (6 SKUs)</div>
                  <p className="text-[#4B2E1A]/80">Coconut, Groundnut &amp; Gingelly in 1 L (12 pcs/case) and 500 mL pour-cap bottles (24 pcs/case).</p>
                  <div className="font-bold text-[#1D1B16] pt-1">₹135 – ₹360 / bottle</div>
                </div>
                <div className="rounded-xl bg-[#FFF6DE] p-4 border border-[#4B2E1A]/12 space-y-1.5">
                  <div className="font-bold text-[#1F4D36] uppercase">Section 02 · Sprouted Mixes</div>
                  <div className="font-semibold">AU-201 to AU-204 (4 SKUs)</div>
                  <p className="text-[#4B2E1A]/80">Ulundhu Kali, Karuppu Kavuni Kali, Ragi Malt &amp; Vendaya Kali in 200 g sets of 2 pouches (12 sets/case).</p>
                  <div className="font-bold text-[#1D1B16] pt-1">₹110 – ₹120 / set</div>
                </div>
                <div className="rounded-xl bg-[#FFF6DE] p-4 border border-[#4B2E1A]/12 space-y-1.5">
                  <div className="font-bold text-[#1F4D36] uppercase">Section 03 · Pantry Mixes</div>
                  <div className="font-semibold">AU-205 &amp; AU-206 (2 SKUs)</div>
                  <p className="text-[#4B2E1A]/80">Herbal Jaggery Powder (400 g, 24 pcs/case) &amp; 40+ ingredient Multi-Millet Health Mix (200 g, 24 pcs/case).</p>
                  <div className="font-bold text-[#1D1B16] pt-1">₹65 – ₹120 / pc</div>
                </div>
              </div>
              <div className="px-5 pb-5 flex flex-wrap items-center justify-between gap-3 text-xs text-[#4B2E1A]/85">
                <span>Switch to &ldquo;Embedded PDF Viewer&rdquo; or open the full 10-page PDF brochure directly below.</span>
                <Button size="sm" variant="secondary" onClick={() => setBrochureTab('pdf')}>
                  Open PDF Reader View →
                </Button>
              </div>
            </div>
          ) : (
            <div className="rounded-2xl overflow-hidden border border-[#4B2E1A]/20 bg-[#F2E2B8] h-[65vh]">
              <object
                data={WHOLESALE_BROCHURE_URL}
                type="application/pdf"
                aria-label="AURA Wholesale Catalogue PDF"
                className="w-full h-full"
              >
                <div className="h-full flex flex-col items-center justify-center p-8 text-center gap-3">
                  <p className="font-display text-lg font-bold text-[#1D1B16]">Inline PDF preview is unavailable in this browser</p>
                  <p className="text-xs text-[#4B2E1A]/80 max-w-md">
                    Use &ldquo;Open in New Tab&rdquo; or &ldquo;Download PDF&rdquo; below to view the 10-page AURA Wholesale Catalogue (Edition 2026–27).
                  </p>
                  <a
                    href={WHOLESALE_BROCHURE_URL}
                    target="_blank"
                    rel="noreferrer"
                    className="min-h-[40px] px-5 rounded-full bg-[#1F4D36] text-[#FFF6DE] text-xs font-bold inline-flex items-center"
                  >
                    Open PDF Brochure
                  </a>
                </div>
              </object>
            </div>
          )}

          <div className="flex flex-wrap items-center justify-between gap-2">
            <span className="text-xs text-[#4B2E1A]/80">10-page Official Edition 2026–27 Catalogue</span>
            <div className="flex gap-2">
              <a
                href={WHOLESALE_BROCHURE_URL}
                target="_blank"
                rel="noreferrer"
                className="min-h-[40px] px-4 rounded-full bg-white border border-[#4B2E1A]/25 text-xs font-bold inline-flex items-center"
              >
                Open in New Tab
              </a>
              <a
                href={WHOLESALE_BROCHURE_URL}
                download="AURA_Wholesale_Catalogue_2026-27.pdf"
                className="min-h-[40px] px-4 rounded-full bg-[#E3A21A] text-[#1D1B16] text-xs font-bold inline-flex items-center gap-1.5"
              >
                <Download className="w-3.5 h-3.5" /> Download PDF
              </a>
            </div>
          </div>
        </div>
      </Modal>
    </div>
  );
};

/* ==================== BLOG PAGE ==================== */
export const BlogPage: React.FC = () => {
  const { blogPosts, lang, navigate } = useStore();
  const slug = new URLSearchParams(typeof window !== 'undefined' ? window.location.search : '').get('post');
  const activePost = blogPosts.find((b) => b.slug === slug);

  if (activePost) {
    return (
      <article className="max-w-3xl mx-auto px-4 md:px-8 py-10 space-y-6">
        <button type="button" onClick={() => navigate('/blog')} className="text-xs font-bold text-[#1F4D36] underline cursor-pointer">
          ← Back to all articles
        </button>
        <span className="block text-xs font-bold uppercase text-[#1F4D36]">{lang === 'ta' ? activePost.categoryTa : activePost.categoryEn}</span>
        <h1 className="font-display text-3xl md:text-4xl font-bold">{lang === 'ta' ? activePost.titleTa : activePost.titleEn}</h1>
        <img src={activePost.image} alt={activePost.titleEn} className="w-full h-72 rounded-[24px] object-cover" />
        <div className="space-y-4 text-base leading-relaxed text-[#4B2E1A]">
          {(lang === 'ta' ? activePost.contentTa : activePost.contentEn).map((para, i) => (
            <p key={i}>{para}</p>
          ))}
        </div>
        <div className="pt-4">
          <Button onClick={() => navigate(`/product/${activePost.relatedProductSlug}`)}>
            Shop Featured Cold-Pressed Oil →
          </Button>
        </div>
      </article>
    );
  }

  return (
    <div className="max-w-[1200px] mx-auto px-4 md:px-8 py-10 space-y-8">
      <div>
        <h1 className="font-display text-3xl md:text-4xl font-bold">{lang === 'ta' ? 'ஆரோக்கிய குறிப்புகள் & சமையல்' : 'Kitchen Notes & Recipes'}</h1>
        <DripUnderline className="mt-1" />
      </div>
      <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
        {blogPosts.map((p, i) => (
          <BlogPhotoFrameCard
            key={p.id}
            post={p}
            lang={lang}
            tiltClass={i % 2 === 0 ? 'md:-rotate-1' : 'md:rotate-1'}
            onOpen={() => navigate(`/blog?post=${p.slug}`)}
          />
        ))}
      </div>
    </div>
  );
};

/* ==================== CONTACT & FAQ PAGE ==================== */
const FAQS = [
  { q: 'Are Aura Chekku oils 100% unrefined and chemical-free?', a: 'Yes! Pressed at 14 RPM below 42°C in Vaagai wooden mortars and gravity-settled for 48 hours—zero hexane, zero bleaching.' },
  { q: 'How do you pack glass and oil bottles to prevent leakage?', a: 'Every bottle is induction-foil sealed, shrink-capped, and wrapped in triple-layer honeycomb paper before dispatch from our Madurai mill.' },
  { q: 'What happens if an oil bottle leaks during transit?', a: 'Snap one photo and report on the Track Order page—we dispatch a free replacement or issue an instant refund immediately.' },
  { q: 'Can I cancel my order?', a: 'Yes, any order can be cancelled in one tap on the Track Order page before it is packed.' },
];

export const ContactPage: React.FC = () => {
  const { settings, pushToast } = useStore();
  const [name, setName] = useState('');
  const [phone, setPhone] = useState('');
  const [msg, setMsg] = useState('');
  const [openFaq, setOpenFaq] = useState<number | null>(0);
  const [faqFilter, setFaqFilter] = useState('');

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    const res = await fetch('/api/v1/contact-enquiry', {
      method: 'POST',
      credentials: 'include',
      cache: 'no-store',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ name, phone, message: msg }),
    });
    if (res.ok) {
      setName('');
      setPhone('');
      setMsg('');
      pushToast('success', 'Message sent to Madurai store desk!');
    }
  };

  const shopName = settings?.businessName || 'Aura Chekku Oil Mill';
  const shopAddress = settings?.address || '85, E Masi St, Kamarajar Salai, Madurai Main, Madurai, Tamil Nadu 625001';
  const shopPhone = settings?.supportPhone || '+91 99441 63620';
  const shopWhatsapp = (settings?.supportWhatsapp || '+919943517648').replace(/\D/g, '');

  return (
    <div className="max-w-[1150px] mx-auto px-4 md:px-8 py-10 space-y-10">
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-8">
        <div className="lg:col-span-5 rounded-[24px] bg-[#1F4D36] text-[#FFF6DE] p-7 space-y-4">
          <span className="text-xs font-bold uppercase tracking-widest text-[#E3A21A]">MADURAI STORE &amp; DISPATCH DESK</span>
          <h1 className="font-display text-3xl font-bold">{shopName}</h1>
          <p className="text-sm text-[#DDEBCB] flex items-start gap-2">
            <MapPin className="w-4 h-4 shrink-0 mt-1 text-[#E3A21A]" />
            <span>{shopAddress}</span>
          </p>
          <div className="space-y-2 text-sm text-[#DDEBCB]">
            <a
              href={`tel:${shopPhone.replace(/\s+/g, '')}`}
              className="flex items-center gap-2 hover:text-[#E3A21A] transition"
            >
              <Phone className="w-4 h-4 text-[#E3A21A]" /> Phone: {shopPhone}
            </a>
            <a
              href={`https://wa.me/${shopWhatsapp}`}
              target="_blank"
              rel="noopener noreferrer"
              className="flex items-center gap-2 hover:text-[#E3A21A] transition"
            >
              <MessageCircle className="w-4 h-4 text-[#25D366]" /> WhatsApp: +91 99435 17648
            </a>
          </div>
          <div className="rounded-2xl bg-white/10 p-4 text-xs space-y-1">
            <div className="font-bold text-[#E3A21A]">Store &amp; Mill Dispatch Hours</div>
            <div>Mon – Sat: 8:30 AM – 8:00 PM IST</div>
            <div>Fast direct mill dispatch &amp; WhatsApp order confirmation from Madurai.</div>
          </div>
        </div>

        <form onSubmit={submit} className="lg:col-span-7 rounded-[24px] bg-white p-6 md:p-8 border border-[#4B2E1A]/15 space-y-4">
          <h2 className="font-display text-2xl font-bold">Send Us a Note</h2>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <Input label="Your Name" required value={name} onChange={(e) => setName(e.target.value)} />
            <Input label="Mobile (+91)" required value={phone} onChange={(e) => setPhone(e.target.value)} placeholder="+91 99441 63620" />
          </div>
          <div className="flex flex-col gap-1.5">
            <label className="text-xs font-semibold text-[#4B2E1A]">Message</label>
            <textarea required rows={3} value={msg} onChange={(e) => setMsg(e.target.value)} className="rounded-2xl bg-white border border-[#4B2E1A]/25 p-3 text-sm" />
          </div>
          <Button type="submit" size="lg">Send Message</Button>
        </form>
      </div>

      {/* Interactive Google Map */}
      <section className="space-y-3">
        <div>
          <span className="text-xs font-bold uppercase tracking-widest text-[#1F4D36]">STORE LOCATION MAP</span>
          <h2 className="font-display text-2xl font-bold mt-0.5">Find {shopName} on Google Maps</h2>
        </div>
        <StoreGoogleMap
          heightClass="h-[380px]"
          businessName={shopName}
          address={shopAddress}
          phone={shopPhone}
          whatsapp={settings?.supportWhatsapp || '+919943517648'}
        />
      </section>

      <section className="space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <h2 className="font-display text-2xl font-bold flex items-center gap-2"><HelpCircle className="w-5 h-5 text-[#1F4D36]" /> Frequently Asked Questions</h2>
          <input
            type="search"
            value={faqFilter}
            onChange={(e) => setFaqFilter(e.target.value)}
            placeholder="Search FAQs..."
            className="min-h-[40px] px-4 rounded-full bg-white border border-[#4B2E1A]/20 text-xs"
          />
        </div>
        <div className="space-y-2.5">
          {FAQS.filter((f) => !faqFilter || f.q.toLowerCase().includes(faqFilter.toLowerCase())).map((f, idx) => (
            <div key={idx} className="rounded-2xl bg-white border border-[#4B2E1A]/15 overflow-hidden">
              <button
                type="button"
                onClick={() => setOpenFaq(openFaq === idx ? null : idx)}
                className="w-full p-4 text-left font-bold text-sm flex items-center justify-between cursor-pointer"
              >
                <span>{f.q}</span>
                <ChevronDown className={`w-4 h-4 transition-transform ${openFaq === idx ? 'rotate-180' : ''}`} />
              </button>
              {openFaq === idx && <div className="px-4 pb-4 text-sm text-[#4B2E1A]/85">{f.a}</div>}
            </div>
          ))}
        </div>
      </section>
    </div>
  );
};

/* ==================== POLICIES PAGE ==================== */
export const PoliciesPage: React.FC = () => {
  const { settings } = useStore();
  return (
    <div className="max-w-4xl mx-auto px-4 md:px-8 py-12 space-y-6">
      <h1 className="font-display text-3xl font-bold">Shipping, Returns, Refunds & India DPDP Privacy Policy</h1>
      <div className="rounded-[24px] bg-white p-6 md:p-8 border border-[#4B2E1A]/15 space-y-5 text-sm leading-relaxed text-[#4B2E1A]">
        <section>
          <h2 className="font-display text-lg font-bold text-[#1D1B16]">1. Direct Mill &amp; WhatsApp Delivery Policy</h2>
          <p className="mt-1">All orders are placed directly from your cart via WhatsApp and fulfilled fresh from our Madurai oil mill with direct delivery coordination.</p>
        </section>
        <section>
          <h2 className="font-display text-lg font-bold text-[#1D1B16]">2. Zero-Leakage Guarantee &amp; Replacements</h2>
          <p className="mt-1">If any oil bottle leaks or breaks in transit, upload a photo on the Track Order page within 48 hours of delivery for a free fresh replacement dispatched from our Madurai mill within 3-5 working days.</p>
        </section>
        <section>
          <h2 className="font-display text-lg font-bold text-[#1D1B16]">3. Digital Personal Data Protection (DPDP Act) Notice</h2>
          <p className="mt-1">Your mobile number and address are used solely for order fulfillment, GST billing, and requested WhatsApp batch alerts. Grievance Officer: <strong>{settings?.grievanceOfficer || 'K. Aravindhan (grievance@aurachekku.in)'}</strong>.</p>
        </section>
      </div>
    </div>
  );
};

/* ==================== STATUS PAGES (MAINTENANCE / OFFLINE / 404) ==================== */
export const MaintenancePage: React.FC<{ expectedTime?: string }> = ({ expectedTime }) => (
  <div className="min-h-[75vh] flex items-center justify-center px-4 text-center">
    <div className="max-w-md rounded-[24px] bg-white p-8 border border-[#4B2E1A]/15 elevation-2 space-y-4">
      <div className="flex justify-center"><WoodenChekkuSpin size={120} /></div>
      <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-[#F2E2B8] text-xs font-bold">
        <Wrench className="w-3.5 h-3.5" /> Cleaning Our Wooden Chekkus
      </span>
      <h1 className="font-display text-2xl font-bold">We will be right back!</h1>
      <p className="text-sm text-[#4B2E1A]/85">Expected back: <strong>{expectedTime || 'Today 7:00 PM IST'}</strong>.</p>
    </div>
  </div>
);

export const OfflinePage: React.FC = () => {
  const { navigate } = useStore();
  return (
    <div className="max-w-lg mx-auto px-4 py-16 text-center space-y-4">
      <WifiOff className="w-12 h-12 text-[#C7402D] mx-auto" />
      <h1 className="font-display text-2xl font-bold">You are offline</h1>
      <p className="text-sm text-[#4B2E1A]">Your shopping cart and recently viewed oils are safely saved on this device.</p>
      <Button onClick={() => navigate('/')}>Retry Connection</Button>
    </div>
  );
};

export const NotFoundPage: React.FC = () => {
  const { navigate } = useStore();
  return (
    <div className="max-w-lg mx-auto px-4 py-16 text-center">
      <div className="rounded-[24px] bg-white p-8 border border-[#4B2E1A]/15 elevation-1 space-y-4">
        <div className="flex justify-center"><OilDropMascot expression="sorry" size={115} /></div>
        <h1 className="font-display text-3xl font-bold">404 — Bottle Not Found</h1>
        <p className="text-sm text-[#4B2E1A]/85">Looks like this oil link spilled or moved. Let us take you back to fresh bottles.</p>
        <div className="flex justify-center gap-3 pt-2">
          <Button onClick={() => navigate('/')}>Go Home</Button>
          <Button variant="forest" onClick={() => navigate('/shop')}>Shop All Oils</Button>
        </div>
      </div>
    </div>
  );
};
