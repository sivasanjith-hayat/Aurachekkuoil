import React, { useEffect, useMemo, useState } from 'react';
import { motion } from 'motion/react';
import {
  Bell,
  Check,
  Filter,
  Heart,
  Play,
  RotateCw,
  ShieldCheck,
  Sparkles,
  Star,
  Truck,
} from 'lucide-react';
import { useStore } from '../../context/StoreContext';
import { formatINR, fuzzyMatchProducts } from '../../shared/businessRules';
import type { Batch, Product, Review } from '../../shared/types';
import {
  BottleFillProgress,
  DripUnderline,
  TruckOnTimeline,
} from '../../components/SignatureAnimations';
import {
  BottomSheet,
  Button,
  Chip,
  EmptyState,
  Modal,
  ProductCard,
  QuantityStepper,
  ReviewCard,
  SizeSelector,
  SkeletonCard,
} from '../../components/UI';

/* ==================== SHOP PAGE ==================== */
export const ShopPage: React.FC = () => {
  const {
    lang,
    t,
    loading,
    products,
    cart,
    addToCart,
    updateCartQty,
    wishlist,
    toggleWishlist,
    setQuickViewProduct,
    recentlyViewed,
    navigate,
    currentPath,
  } = useStore();

  // Read initial query params on navigation
  const urlParams = useMemo(() => new URLSearchParams(typeof window !== 'undefined' ? window.location.search : ''), [currentPath]);
  const [useFilter, setUseFilter] = useState(urlParams.get('use') || 'all');
  const [catFilter, setCatFilter] = useState(urlParams.get('category') || 'all');
  const [sizeFilter, setSizeFilter] = useState('all');
  const [priceCap, setPriceCap] = useState<number>(1000000);
  const [offerOnly, setOfferOnly] = useState(urlParams.get('offer') === 'true');
  const [sort, setSort] = useState('popular');
  const [searchQ, setSearchQ] = useState('');
  const [visibleCount, setVisibleCount] = useState(12);
  const [mobileFilterOpen, setMobileFilterOpen] = useState(false);
  const [mobileCols, setMobileCols] = useState<1 | 2>(2);

  useEffect(() => {
    const p = new URLSearchParams(window.location.search);
    setUseFilter(p.get('use') || 'all');
    setCatFilter(p.get('category') || 'all');
    setOfferOnly(p.get('offer') === 'true');
  }, [currentPath]);

  const filtered = useMemo(() => {
    let list = searchQ.trim() ? fuzzyMatchProducts(products, searchQ) : [...products];
    if (useFilter !== 'all') list = list.filter((p) => p.useType === useFilter);
    if (catFilter !== 'all') list = list.filter((p) => p.categorySlug === catFilter);
    if (sizeFilter !== 'all') list = list.filter((p) => p.variants.some((v) => v.sizeLabel === sizeFilter));
    if (offerOnly) list = list.filter((p) => p.badges.includes('offer') || p.badges.includes('best_seller'));
    list = list.filter((p) => (p.variants[0]?.pricePaise || 0) <= priceCap);

    if (sort === 'price_asc') list.sort((a, b) => (a.variants[0]?.pricePaise || 0) - (b.variants[0]?.pricePaise || 0));
    else if (sort === 'price_desc') list.sort((a, b) => (b.variants[0]?.pricePaise || 0) - (a.variants[0]?.pricePaise || 0));
    else if (sort === 'rating') list.sort((a, b) => b.rating - a.rating);
    else list.sort((a, b) => b.salesLast30Days - a.salesLast30Days);
    return list;
  }, [products, searchQ, useFilter, catFilter, sizeFilter, offerOnly, priceCap, sort]);

  const recentProducts = useMemo(
    () => recentlyViewed.map((id) => products.find((p) => p.id === id)).filter(Boolean) as Product[],
    [recentlyViewed, products]
  );

  const clearAll = () => {
    setUseFilter('all');
    setCatFilter('all');
    setSizeFilter('all');
    setPriceCap(1000000);
    setOfferOnly(false);
    setSearchQ('');
  };

  return (
    <div className="max-w-[1280px] mx-auto px-4 md:px-8 py-8 md:py-12">
      {/* Header */}
      <div className="flex flex-col md:flex-row md:items-end justify-between gap-4 mb-6">
        <div>
          <span className="text-xs font-bold uppercase tracking-wider text-[#1F4D36]">AURA OFFICIAL BROCHURE RANGE (2026–27)</span>
          <h1 className="font-display text-3xl md:text-4xl font-bold mt-1">
            {lang === 'ta' ? 'மரச்செக்கு எண்ணெய்கள் & பாரம்பரிய உணவுகள்' : 'Chekku Oils, Sprouted Mixes & Pantry'}
          </h1>
          <DripUnderline className="mt-1" />
        </div>

        <div className="flex flex-wrap items-center gap-1.5 sm:gap-2">
          <input
            type="search"
            value={searchQ}
            onChange={(e) => setSearchQ(e.target.value)}
            placeholder={t.searchPlaceholder}
            aria-label="Filter oils by name"
            className="min-h-[42px] sm:min-h-[44px] w-full sm:w-64 px-4 rounded-full bg-white border border-[#4B2E1A]/20 text-sm"
          />
          <select
            value={sort}
            onChange={(e) => setSort(e.target.value)}
            aria-label="Sort products"
            className="min-h-[38px] sm:min-h-[44px] flex-1 min-w-0 sm:flex-none px-3 sm:px-4 rounded-full bg-white border border-[#4B2E1A]/20 text-xs sm:text-sm font-medium"
          >
            <option value="popular">Popular first</option>
            <option value="price_asc">Price: Low to high</option>
            <option value="price_desc">Price: High to low</option>
            <option value="rating">Customer rating</option>
          </select>
          {/* Mobile 2-Col / 1-Col View Switcher */}
          <div className="sm:hidden inline-flex items-center rounded-full bg-white border border-[#4B2E1A]/20 p-0.5 shrink-0">
            <button
              type="button"
              onClick={() => setMobileCols(2)}
              aria-label="2-column mobile grid"
              className={`px-2 py-1 rounded-full text-[11px] font-bold cursor-pointer ${
                mobileCols === 2 ? 'bg-[#1F4D36] text-[#FFF6DE]' : 'text-[#4B2E1A]'
              }`}
            >
              2×2
            </button>
            <button
              type="button"
              onClick={() => setMobileCols(1)}
              aria-label="1-column mobile list"
              className={`px-2 py-1 rounded-full text-[11px] font-bold cursor-pointer ${
                mobileCols === 1 ? 'bg-[#1F4D36] text-[#FFF6DE]' : 'text-[#4B2E1A]'
              }`}
            >
              1×1
            </button>
          </div>
          <Button variant="secondary" size="sm" className="md:hidden px-3" onClick={() => setMobileFilterOpen(true)}>
            <Filter className="w-3.5 h-3.5" /> Filters
          </Button>
        </div>
      </div>

      {/* Universal Sticky Filter Bar (Scrollable on Mobile, Wrap on Desktop) */}
      <div className="flex items-center md:flex-wrap gap-2 overflow-x-auto no-scrollbar pb-3.5 mb-5 border-b border-[#4B2E1A]/15 sticky top-[58px] md:top-[64px] z-20 bg-[#FFF6DE]/95 backdrop-blur-sm pt-2 -mx-4 px-4 md:mx-0 md:px-0">
        {[
          { val: 'all', en: 'All 9 Items', ta: 'அனைத்தும் (9)' },
          { val: 'chekku_oils', en: 'Chekku Oils', ta: 'மரச்செக்கு எண்ணெய்கள்' },
          { val: 'sprouted_mixes', en: 'Sprouted Mixes', ta: 'முளைகட்டிய மாவு' },
          { val: 'pantry', en: 'Jaggery & Health Mix', ta: 'நாட்டுச்சர்க்கரை & சத்துமாவு' },
        ].map((u) => (
          <Chip
            key={u.val}
            active={useFilter === u.val}
            onClick={() => setUseFilter(u.val)}
            className="min-h-[36px] sm:min-h-[42px] px-3 sm:px-4 py-1.5 text-xs sm:text-sm"
          >
            {lang === 'ta' ? u.ta : u.en}
          </Chip>
        ))}
        <span className="mx-0.5 text-[#4B2E1A]/25 shrink-0">|</span>
        {['1 L', '500 mL', '200 g (Set of 2)', '400 g', '200 g'].map((sz) => (
          <Chip
            key={sz}
            active={sizeFilter === sz}
            onClick={() => setSizeFilter(sizeFilter === sz ? 'all' : sz)}
            className="min-h-[36px] sm:min-h-[42px] px-3 sm:px-4 py-1.5 text-xs sm:text-sm"
          >
            {sz}
          </Chip>
        ))}
        <Chip
          active={offerOnly}
          onClick={() => setOfferOnly(!offerOnly)}
          className="min-h-[36px] sm:min-h-[42px] px-3 sm:px-4 py-1.5 text-xs sm:text-sm"
        >
          {lang === 'ta' ? 'சலுகைகள் மட்டும்' : 'Offers only'}
        </Chip>
        {(useFilter !== 'all' || catFilter !== 'all' || sizeFilter !== 'all' || offerOnly || searchQ) && (
          <button type="button" onClick={clearAll} className="ml-auto shrink-0 text-xs font-bold text-[#C7402D] underline cursor-pointer">
            {t.clearFilters}
          </button>
        )}
      </div>

      {/* Product Grid */}
      {loading && products.length === 0 ? (
        <div
          className={`grid ${
            mobileCols === 2 ? 'grid-cols-2' : 'grid-cols-1'
          } sm:grid-cols-2 md:grid-cols-3 lg:grid-cols-4 gap-3 sm:gap-5 md:gap-6`}
        >
          {Array.from({ length: 6 }).map((_, idx) => (
            <SkeletonCard key={idx} />
          ))}
        </div>
      ) : filtered.length === 0 ? (
        <EmptyState
          title="No brochure products match those filters"
          description="Try clearing a filter or searching Groundnut, Coconut, Gingelly, Ulundhu Kali, Ragi Malt, Jaggery or Health Mix."
          actionLabel={t.clearFilters}
          onAction={clearAll}
        />
      ) : (
        <>
          <div
            className={`grid ${
              mobileCols === 2 ? 'grid-cols-2' : 'grid-cols-1'
            } sm:grid-cols-2 md:grid-cols-3 lg:grid-cols-4 gap-3 sm:gap-5 md:gap-6`}
          >
            {filtered.slice(0, visibleCount).map((prod) => {
              const defVar =
                (sizeFilter !== 'all' ? prod.variants.find((v) => v.sizeLabel === sizeFilter) : undefined) ||
                prod.variants.find((v) => v.sizeLabel === '1 L') ||
                prod.variants[0];
              const inCart = cart.find((c) => c.variantId === defVar?.id)?.qty || 0;
              return (
                <ProductCard
                  key={prod.id}
                  product={prod}
                  lang={lang}
                  cartQty={inCart}
                  wishlisted={wishlist.includes(prod.id)}
                  preferredSize={sizeFilter}
                  onAddToCart={(vid, rect) => addToCart(prod.id, vid, 1, undefined, rect)}
                  onUpdateQty={(vid, q) => updateCartQty(vid, q)}
                  onToggleWishlist={() => toggleWishlist(prod.id)}
                  onQuickView={() => setQuickViewProduct(prod)}
                  onNavigate={() => navigate(`/product/${prod.slug}`)}
                />
              );
            })}
          </div>

          {visibleCount < filtered.length && (
            <div className="mt-8 text-center">
              <Button variant="secondary" size="lg" onClick={() => setVisibleCount((c) => c + 4)}>
                Load more oils ({filtered.length - visibleCount} remaining)
              </Button>
            </div>
          )}
        </>
      )}

      {/* Recently Viewed */}
      {recentProducts.length > 0 && (
        <div className="mt-14 pt-8 border-t border-[#4B2E1A]/15">
          <h2 className="font-display text-2xl font-bold mb-4">Recently viewed</h2>
          <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
            {recentProducts.map((p) => (
              <button
                key={p.id}
                type="button"
                onClick={() => navigate(`/product/${p.slug}`)}
                className="flex items-center gap-3 p-3 rounded-2xl bg-white border border-[#4B2E1A]/12 text-left hover:border-[#E3A21A] cursor-pointer"
              >
                <img src={p.images[0]} alt={p.nameEn} className="w-14 h-14 rounded-xl object-cover shrink-0" />
                <div className="min-w-0">
                  <div className="font-semibold text-xs truncate">{lang === 'ta' ? p.nameTa : p.nameEn}</div>
                  <div className="text-xs text-[#1F4D36] font-bold mt-0.5">{formatINR(p.variants[0]?.pricePaise)}</div>
                </div>
              </button>
            ))}
          </div>
        </div>
      )}

      {/* Short Helpful Mill Guide */}
      <section className="mt-12 rounded-[24px] bg-white p-6 md:p-8 border border-[#4B2E1A]/15">
        <h2 className="font-display text-xl font-bold">From Pollachi Wooden Chekku & Sprouted Heritage Kitchens</h2>
        <p className="text-sm text-[#4B2E1A]/85 mt-2 leading-relaxed">
          Every item in our 2026–27 catalogue—from 14 RPM cold-pressed Coconut, Groundnut & Gingelly oils to sprouted Ulundhu, Karuppu Kavuni, Vendaya Kali mixes, Ragi Malt, Herbal Jaggery Powder, and 40+ ingredient Health Mix—is crafted without preservatives and verified in NABL-certified food labs.
        </p>
      </section>

      {/* Mobile Filter Bottom Sheet */}
      <BottomSheet open={mobileFilterOpen} onClose={() => setMobileFilterOpen(false)} title="Filter Catalogue">
        <div className="space-y-5 pb-6">
          <div>
            <p className="text-xs font-bold uppercase text-[#4B2E1A]/75 mb-2">Category</p>
            <div className="flex flex-wrap gap-2">
              {[
                { val: 'all', label: 'All 9 Items' },
                { val: 'chekku_oils', label: 'Chekku Oils' },
                { val: 'sprouted_mixes', label: 'Sprouted Mixes' },
                { val: 'pantry', label: 'Jaggery & Health Mix' },
              ].map((u) => (
                <Chip key={u.val} active={useFilter === u.val} onClick={() => setUseFilter(u.val)}>
                  {u.label}
                </Chip>
              ))}
            </div>
          </div>
          <div>
            <p className="text-xs font-bold uppercase text-[#4B2E1A]/75 mb-2">Pack Size</p>
            <div className="flex flex-wrap gap-2">
              {['all', '1 L', '500 mL', '200 g (Set of 2)', '400 g', '200 g'].map((sz) => (
                <Chip key={sz} active={sizeFilter === sz} onClick={() => setSizeFilter(sz)}>
                  {sz === 'all' ? 'All sizes' : sz}
                </Chip>
              ))}
            </div>
          </div>
          <div className="flex gap-3 pt-2">
            <Button variant="ghost" className="flex-1" onClick={clearAll}>Reset</Button>
            <Button className="flex-1" onClick={() => setMobileFilterOpen(false)}>Show {filtered.length} items</Button>
          </div>
        </div>
      </BottomSheet>
    </div>
  );
};

/* ==================== PRODUCT DETAIL PAGE ==================== */
export const ProductDetailPage: React.FC<{ slug: string }> = ({ slug }) => {
  const {
    lang,
    t,
    products,
    cart,
    addToCart,
    updateCartQty,
    wishlist,
    toggleWishlist,
    setQuickViewProduct,
    markViewed,
    pushToast,
    navigate,
  } = useStore();

  const [detailData, setDetailData] = useState<{
    product: Product;
    batches: Batch[];
    reviews: Review[];
    related: Product[];
  } | null>(null);
  const [loading, setLoading] = useState(true);

  const [selectedVariantId, setSelectedVariantId] = useState('');
  const [activeImageIdx, setActiveImageIdx] = useState(0);
  const [subscribeDays, setSubscribeDays] = useState<15 | 30 | undefined>(undefined);
  const [qty, setQty] = useState(1);
  const [galleryMode, setGalleryMode] = useState<'photo' | 'video' | 'spin'>('photo');
  const [spinDeg, setSpinDeg] = useState(0);
  const [activeTab, setActiveTab] = useState<'about' | 'benefits' | 'use' | 'nutrition' | 'storage'>('about');

  // Pincode Delivery Checker
  const [pincode, setPincode] = useState('600001');
  const [rateInfo, setRateInfo] = useState<{
    serviceable: boolean;
    codAvailable: boolean;
    reason?: string;
    options: Array<{ name: string; ratePaise: number; estimatedDays: number; estimatedDate: string }>;
  } | null>(null);
  const [checkingPin, setCheckingPin] = useState(false);

  // Back-in-stock Notify Me
  const [notifyPhone, setNotifyPhone] = useState('');
  const [notifySent, setNotifySent] = useState(false);

  useEffect(() => {
    let active = true;
    setLoading(true);
    fetch(`/api/v1/products/${slug}`, { cache: 'no-store' })
      .then((r) => (r.ok ? r.json() : Promise.reject(new Error('Product not found'))))
      .then((d) => {
        if (!active) return;
        setDetailData(d);
        const def = d.product.variants.find((v: Product['variants'][0]) => v.sizeLabel === '1 L') || d.product.variants[0];
        setSelectedVariantId(def?.id || '');
        markViewed(d.product.id);
      })
      .catch(() => {
        const local = products.find((p) => p.slug === slug);
        if (local && active) {
          setDetailData({ product: local, batches: [], reviews: [], related: products.slice(0, 4) });
          setSelectedVariantId(local.variants[0]?.id || '');
        }
      })
      .finally(() => active && setLoading(false));
    return () => {
      active = false;
    };
  }, [slug, products, markViewed]);

  const product = detailData?.product;
  const variant = product?.variants.find((v) => v.id === selectedVariantId) || product?.variants[0];
  const available = variant ? Math.max(0, variant.onHand - variant.reserved) : 0;
  const inCartQty = variant ? cart.find((c) => c.variantId === variant.id)?.qty || 0 : 0;

  useEffect(() => {
    if (!product || !variant) return;
    if (/\b500\s*ml\b/i.test(variant.sizeLabel) && product.images[1]) {
      setActiveImageIdx(1);
    } else {
      setActiveImageIdx(0);
    }
  }, [product, variant?.id, variant?.sizeLabel]);

  const checkPincode = async (e?: React.FormEvent) => {
    e?.preventDefault();
    if (!product || !variant) return;
    setCheckingPin(true);
    try {
      const res = await fetch('/api/v1/shipping/rates', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          pincode,
          lines: [{ productId: product.id, variantId: variant.id, qty }],
          subtotalPaise: variant.pricePaise * qty,
          isCod: false,
        }),
      });
      const data = await res.json();
      setRateInfo(data);
    } finally {
      setCheckingPin(false);
    }
  };

  useEffect(() => {
    if (product && variant) checkPincode();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [variant?.id]);

  const handleNotifyStock = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!variant) return;
    const res = await fetch('/api/v1/stock-alerts', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ variantId: variant.id, phone: notifyPhone }),
    });
    const data = await res.json();
    if (!res.ok) {
      pushToast('error', data.message);
      return;
    }
    setNotifySent(true);
    pushToast('success', data.message);
  };

  if (loading || !product || !variant) {
    return (
      <div className="max-w-[1280px] mx-auto px-4 md:px-8 py-16 flex justify-center">
        <BottleFillProgress label="Fetching fresh oil batch details..." />
      </div>
    );
  }

  const effectiveUnitPrice = subscribeDays ? Math.round(variant.pricePaise * 0.95) : variant.pricePaise;
  const perLitrePaise = Math.round((effectiveUnitPrice * 1000) / variant.volumeMl);

  return (
    <div className="max-w-[1280px] mx-auto px-4 md:px-8 py-6 md:py-10 pb-28 md:pb-14">
      {/* Breadcrumb */}
      <nav className="text-xs text-[#4B2E1A]/80 mb-5 flex items-center gap-2">
        <button type="button" onClick={() => navigate('/')} className="hover:underline cursor-pointer">Home</button>
        <span>/</span>
        <button type="button" onClick={() => navigate('/shop')} className="hover:underline cursor-pointer">Shop</button>
        <span>/</span>
        <span className="font-semibold text-[#1D1B16]">{lang === 'ta' ? product.nameTa : product.nameEn}</span>
      </nav>

      {/* Main Split: 55% Gallery / 45% Buy Panel */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 items-start">
        {/* Left Gallery */}
        <div className="lg:col-span-7 space-y-3">
          <div className="relative aspect-square rounded-[24px] bg-[#F8F1DF] border border-[#4B2E1A]/15 overflow-hidden elevation-1 flex items-center justify-center">
            {galleryMode === 'photo' && (
              <img
                src={product.images[activeImageIdx] || product.images[0]}
                alt={`${product.nameEn} ${variant.sizeLabel}`}
                className="w-full h-full object-contain p-4"
              />
            )}
            {galleryMode === 'video' && (
              <div className="p-8 text-center space-y-4">
                <div className="w-20 h-20 rounded-full bg-[#E3A21A] mx-auto flex items-center justify-center">
                  <Play className="w-9 h-9 fill-[#1D1B16] text-[#1D1B16] ml-1" />
                </div>
                <h3 className="font-display text-2xl font-bold">Pressed at 14 RPM in Pollachi</h3>
                <p className="text-sm text-[#4B2E1A] max-w-md mx-auto">
                  {lang === 'ta' ? product.howToUseTa : product.howToUseEn}
                </p>
              </div>
            )}
            {galleryMode === 'spin' && (
              <div className="p-6 w-full flex flex-col items-center gap-4">
                <img
                  src={product.images[activeImageIdx] || product.images[0]}
                  alt="360 bottle view"
                  style={{ transform: `perspective(900px) rotateY(${spinDeg}deg)` }}
                  className="w-72 h-72 rounded-3xl object-contain bg-white shadow-xl transition-transform duration-75"
                />
                <div className="w-full max-w-xs flex items-center gap-3">
                  <RotateCw className="w-4 h-4 text-[#1F4D36]" />
                  <input
                    type="range"
                    min={-180}
                    max={180}
                    value={spinDeg}
                    onChange={(e) => setSpinDeg(Number(e.target.value))}
                    aria-label="Rotate bottle 360 degrees"
                    className="flex-1 accent-[#E3A21A]"
                  />
                  <span className="text-xs font-mono">{spinDeg}°</span>
                </div>
              </div>
            )}
          </div>

          {product.images.length > 1 && (
            <div className="flex flex-wrap gap-2.5">
              {product.images.map((imgUrl, idx) => {
                const label = idx === 1 ? '500 mL Bottle' : '1 L Bottle';
                const matchedVar =
                  product.variants.find((v) =>
                    idx === 1 ? /\b500\s*ml\b/i.test(v.sizeLabel) : /\b1\s*l\b/i.test(v.sizeLabel)
                  ) || product.variants[idx];
                const isSelected = activeImageIdx === idx;
                return (
                  <button
                    key={imgUrl}
                    type="button"
                    onClick={() => {
                      setGalleryMode('photo');
                      setActiveImageIdx(idx);
                      if (matchedVar) setSelectedVariantId(matchedVar.id);
                    }}
                    className={`flex items-center gap-2 px-3 py-1.5 rounded-2xl border-2 text-xs font-bold transition cursor-pointer ${
                      isSelected
                        ? 'bg-[#1F4D36] text-[#FFF6DE] border-[#1F4D36]'
                        : 'bg-white text-[#4B2E1A] border-[#E5D4AA] hover:border-[#E3A21A]'
                    }`}
                  >
                    <img src={imgUrl} alt={`${product.nameEn} ${label}`} className="w-10 h-10 rounded-lg object-contain bg-[#F8F1DF] p-0.5" />
                    <span>{label}</span>
                  </button>
                );
              })}
            </div>
          )}

          <div className="flex flex-wrap gap-2">
            {[
              { id: 'photo' as const, label: 'Bottle Photo' },
              { id: 'video' as const, label: 'Chekku Video' },
              { id: 'spin' as const, label: '360° Bottle Spin' },
            ].map((m) => (
              <Chip key={m.id} active={galleryMode === m.id} onClick={() => setGalleryMode(m.id)}>
                {m.label}
              </Chip>
            ))}
          </div>
        </div>

        {/* Right Sticky Buy Panel */}
        <div className="lg:col-span-5 lg:sticky lg:top-[84px] rounded-[20px] sm:rounded-[24px] bg-white p-4 sm:p-6 border border-[#4B2E1A]/15 elevation-1 space-y-4 sm:space-y-5">
          <div>
            <div className="flex items-center justify-between">
              <span className="inline-flex items-center gap-1 px-3 py-1 rounded-full bg-[#DDEBCB] text-[#1F4D36] text-xs font-bold">
                <ShieldCheck className="w-3.5 h-3.5" /> {lang === 'ta' ? product.attributes.purityBadgeTa : product.attributes.purityBadgeEn}
              </span>
              <button type="button" onClick={() => toggleWishlist(product.id)} className="w-10 h-10 rounded-full hover:bg-[#FFF6DE] flex items-center justify-center cursor-pointer">
                <Heart className={`w-5 h-5 ${wishlist.includes(product.id) ? 'fill-[#C7402D] text-[#C7402D]' : 'text-[#4B2E1A]'}`} />
              </button>
            </div>
            <h1 className="font-display text-2xl md:text-3xl font-bold mt-2 text-[#1D1B16]">
              {lang === 'ta' ? product.nameTa : product.nameEn}
            </h1>
            <p className="text-xs text-[#4B2E1A]/75 mt-0.5">{lang === 'ta' ? product.nameEn : product.nameTa}</p>

            <div className="flex items-center gap-2 mt-2 text-xs">
              <span className="inline-flex items-center gap-1 font-bold">
                <Star className="w-4 h-4 fill-[#E3A21A] text-[#E3A21A]" /> {product.rating.toFixed(1)}
              </span>
              <span>·</span>
              <span>{product.reviewCount} verified reviews</span>
              <span>·</span>
              <span className="text-[#1F4D36] font-semibold">SKU: {variant.sku}</span>
            </div>
          </div>

          {/* Price */}
          <div className="flex items-baseline gap-3 pt-2 border-t border-[#F2E2B8]">
            <span className="font-display text-3xl font-bold text-[#1D1B16] tabular-nums">
              {formatINR(effectiveUnitPrice)}
            </span>
            {variant.mrpPaise > effectiveUnitPrice && (
              <span className="text-base text-[#4B2E1A]/50 line-through tabular-nums">{formatINR(variant.mrpPaise)}</span>
            )}
            <span className="text-xs font-semibold text-[#1F4D36] bg-[#DDEBCB] px-2.5 py-1 rounded-full tabular-nums">
              {formatINR(perLitrePaise)} / {/\bg\b/i.test(variant.sizeLabel) ? 'kg' : 'L'}
            </span>
          </div>

          {/* Big Size Selector Cards */}
          <div>
            <p className="text-xs font-bold uppercase text-[#4B2E1A]/75 mb-2">Select Pack Size</p>
            <SizeSelector variants={product.variants} selectedId={variant.id} onSelect={setSelectedVariantId} />
          </div>

          {/* Subscribe & Save */}
          <div className="rounded-2xl bg-[#FFF6DE] p-3.5 border border-[#4B2E1A]/15 space-y-2">
            <label className="flex items-center justify-between cursor-pointer">
              <span className="flex items-center gap-2 text-sm font-bold text-[#1D1B16]">
                <input
                  type="checkbox"
                  checked={!!subscribeDays}
                  onChange={(e) => setSubscribeDays(e.target.checked ? 30 : undefined)}
                  className="w-4 h-4 accent-[#1F4D36]"
                />
                {t.subscribeAndSave}
              </span>
              <span className="text-xs font-bold text-[#1F4D36]">Cancel or pause anytime</span>
            </label>
            {subscribeDays && (
              <div className="flex gap-2 pt-1">
                {([15, 30] as const).map((d) => (
                  <button
                    key={d}
                    type="button"
                    onClick={() => setSubscribeDays(d)}
                    className={`flex-1 py-2 rounded-xl text-xs font-bold border cursor-pointer ${
                      subscribeDays === d ? 'bg-[#1F4D36] text-[#FFF6DE] border-[#1F4D36]' : 'bg-white border-[#4B2E1A]/20'
                    }`}
                  >
                    {d === 15 ? t.every15Days : t.every30Days}
                  </button>
                ))}
              </div>
            )}
          </div>

          {/* Out of stock Notify OR Quantity + Add + Buy Now */}
          {available <= 0 ? (
            <div className="rounded-2xl bg-[#FFF6DE] border border-[#C7402D]/30 p-4 space-y-2">
              <p className="text-xs font-bold text-[#C7402D]">Currently out of stock in {variant.sizeLabel}. Pressing fresh tomorrow morning!</p>
              {notifySent ? (
                <p className="text-xs font-bold text-[#1F4D36]">WhatsApp alert set!</p>
              ) : (
                <form onSubmit={handleNotifyStock} className="flex gap-2">
                  <input
                    type="tel"
                    required
                    value={notifyPhone}
                    onChange={(e) => setNotifyPhone(e.target.value)}
                    placeholder="+91 99441..."
                    className="flex-1 min-h-[42px] px-3 rounded-full bg-white border border-[#4B2E1A]/25 text-xs"
                  />
                  <Button type="submit" size="sm" variant="forest">
                    <Bell className="w-3.5 h-3.5" /> {t.notifyMe}
                  </Button>
                </form>
              )}
            </div>
          ) : (
            <div className="space-y-3">
              <div className="flex items-center gap-3">
                <QuantityStepper qty={qty} maxStock={available} onChange={(q) => setQty(Math.max(1, q))} />
                <Button
                  size="lg"
                  className="flex-1"
                  onClick={(e) => addToCart(product.id, variant.id, qty, subscribeDays, e.currentTarget.getBoundingClientRect())}
                >
                  {inCartQty > 0 ? `Add More (${inCartQty} in cart)` : t.addToCart}
                </Button>
              </div>
              <Button
                variant="forest"
                size="lg"
                className="w-full"
                onClick={() => {
                  addToCart(product.id, variant.id, qty, subscribeDays);
                  navigate('/checkout');
                }}
              >
                {t.buyNow} →
              </Button>
            </div>
          )}

          {/* Pincode Courier Rate & COD Checker */}
          <div className="pt-4 border-t border-[#F2E2B8] space-y-2.5">
            <p className="text-xs font-bold text-[#4B2E1A] flex items-center gap-1.5">
              <Truck className="w-4 h-4 text-[#1F4D36]" /> {t.pincodeCheckLabel}
            </p>
            <form onSubmit={checkPincode} className="flex gap-2">
              <input
                type="text"
                maxLength={6}
                value={pincode}
                onChange={(e) => setPincode(e.target.value.replace(/\D/g, ''))}
                placeholder="Enter 6-digit pincode"
                aria-label="Pincode"
                className="flex-1 min-h-[42px] px-4 rounded-full bg-[#FFF6DE] border border-[#4B2E1A]/20 text-sm font-mono font-bold"
              />
              <Button type="submit" variant="secondary" size="sm" loading={checkingPin}>
                {t.pincodeBtn}
              </Button>
            </form>

            {rateInfo && (
              <div className="rounded-2xl bg-[#FFF6DE]/70 p-3 text-xs space-y-1.5">
                {!rateInfo.serviceable ? (
                  <p className="text-[#C7402D] font-semibold">{rateInfo.reason}</p>
                ) : (
                  <>
                    <TruckOnTimeline progressPercent={rateInfo.options[0]?.estimatedDays === 1 ? 85 : 55} />
                    <div className="flex items-center justify-between font-semibold text-[#1F4D36]">
                      <span>Arrives by {rateInfo.options[0]?.estimatedDate} ({rateInfo.options[0]?.name})</span>
                      <span>{rateInfo.options[0]?.ratePaise === 0 ? 'FREE' : formatINR(rateInfo.options[0]?.ratePaise || 6000)}</span>
                    </div>
                    <p className="text-[#4B2E1A]/80">
                      ✓ Fresh wood-pressed mill dispatch available for this pincode
                    </p>
                  </>
                )}
              </div>
            )}
          </div>
        </div>
      </div>

      {/* Product Details Tabs */}
      <div className="mt-12 grid grid-cols-1 lg:grid-cols-12 gap-8">
        <div className="lg:col-span-12 rounded-[24px] bg-white p-6 border border-[#4B2E1A]/15">
          <div className="flex flex-wrap gap-2 pb-4 border-b border-[#F2E2B8]">
            {[
              { id: 'about' as const, label: 'About' },
              { id: 'benefits' as const, label: 'Health Benefits' },
              { id: 'use' as const, label: 'How to use' },
              { id: 'nutrition' as const, label: 'Nutrition (per 100g)' },
              { id: 'storage' as const, label: 'Storage & Shelf life' },
            ].map((tb) => (
              <Chip key={tb.id} active={activeTab === tb.id} onClick={() => setActiveTab(tb.id)}>
                {tb.label}
              </Chip>
            ))}
          </div>

          <div className="mt-5 text-sm text-[#1D1B16] leading-relaxed">
            {activeTab === 'about' && <p>{lang === 'ta' ? product.descriptionTa : product.descriptionEn}</p>}
            {activeTab === 'benefits' && (
              <ul className="space-y-2">
                {(lang === 'ta' ? product.benefitsTa : product.benefitsEn).map((b, i) => (
                  <li key={i} className="flex items-start gap-2">
                    <Check className="w-4 h-4 text-[#1F4D36] shrink-0 mt-0.5" />
                    <span>{b}</span>
                  </li>
                ))}
              </ul>
            )}
            {activeTab === 'use' && <p>{lang === 'ta' ? product.howToUseTa : product.howToUseEn}</p>}
            {activeTab === 'nutrition' && (
              <div className="grid grid-cols-2 sm:grid-cols-5 gap-3">
                {[
                  { k: 'Energy', v: `${product.nutrition.energyKcal} kcal` },
                  { k: 'Total Fat', v: `${product.nutrition.totalFatG} g` },
                  { k: 'MUFA', v: `${product.nutrition.mufaG} g` },
                  { k: 'PUFA', v: `${product.nutrition.pufaG} g` },
                  { k: 'Trans Fat', v: `${product.nutrition.transFatG} g` },
                ].map((n) => (
                  <div key={n.k} className="p-3 rounded-xl bg-[#FFF6DE] text-center">
                    <div className="text-xs text-[#4B2E1A]/75">{n.k}</div>
                    <div className="font-bold text-base mt-0.5">{n.v}</div>
                  </div>
                ))}
              </div>
            )}
            {activeTab === 'storage' && (
              <div>
                <p>{lang === 'ta' ? product.storageTa : product.storageEn}</p>
                <p className="mt-2 font-semibold text-[#1F4D36]">Best before: {product.shelfLifeDays} days from pressing date.</p>
              </div>
            )}
          </div>
        </div>
      </div>

      {/* Reviews */}
      {detailData && detailData.reviews.length > 0 && (
        <section className="mt-12">
          <h2 className="font-display text-2xl font-bold mb-5">Customer Reviews ({detailData.reviews.length})</h2>
          <div className="flex gap-4 overflow-x-auto no-scrollbar pb-2">
            {detailData.reviews.map((r) => <ReviewCard key={r.id} review={r} lang={lang} />)}
          </div>
        </section>
      )}

      {/* Pairs Well With */}
      {detailData && detailData.related.length > 0 && (
        <section className="mt-12">
          <h2 className="font-display text-2xl font-bold mb-5">Pairs well with your kitchen</h2>
          <div className="grid grid-cols-2 sm:grid-cols-2 lg:grid-cols-4 gap-3 sm:gap-4">
            {detailData.related.slice(0, 4).map((rp) => {
              const dv = rp.variants[0];
              return (
                <ProductCard
                  key={rp.id}
                  product={rp}
                  lang={lang}
                  cartQty={cart.find((c) => c.variantId === dv?.id)?.qty || 0}
                  wishlisted={wishlist.includes(rp.id)}
                  onAddToCart={(vid, rect) => addToCart(rp.id, vid, 1, undefined, rect)}
                  onUpdateQty={(vid, q) => updateCartQty(vid, q)}
                  onToggleWishlist={() => toggleWishlist(rp.id)}
                  onQuickView={() => setQuickViewProduct(rp)}
                  onNavigate={() => navigate(`/product/${rp.slug}`)}
                />
              );
            })}
          </div>
        </section>
      )}

      {/* Mobile Sticky Bottom Buy Bar with Pack Size Switcher */}
      <div className="md:hidden fixed bottom-[64px] inset-x-0 z-20 bg-[#FFF6DE]/95 backdrop-blur-md border-t-2 border-[#1D1B16]/20 px-3.5 py-2 flex items-center justify-between gap-2.5">
        <div className="min-w-0">
          {product.variants.length > 1 ? (
            <div className="flex items-center gap-1 mb-0.5">
              {product.variants.slice(0, 2).map((v) => (
                <button
                  key={v.id}
                  type="button"
                  onClick={() => setSelectedVariantId(v.id)}
                  className={`px-2 py-0.5 rounded-full text-[10px] font-bold border cursor-pointer ${
                    v.id === variant.id
                      ? 'bg-[#1F4D36] text-[#FFF6DE] border-[#1D1B16]'
                      : 'bg-white text-[#4B2E1A] border-[#4B2E1A]/25'
                  }`}
                >
                  {v.sizeLabel}
                </button>
              ))}
            </div>
          ) : (
            <div className="text-[11px] text-[#4B2E1A]/75">{variant.sizeLabel}</div>
          )}
          <div className="font-bold text-base tabular-nums leading-tight">{formatINR(effectiveUnitPrice)}</div>
        </div>
        <div className="flex items-center gap-1.5 flex-1 justify-end">
          <Button
            size="sm"
            disabled={available <= 0}
            onClick={() => addToCart(product.id, variant.id, qty, subscribeDays)}
            className="flex-1 max-w-[130px]"
          >
            {available <= 0 ? t.outOfStock : '+ Cart'}
          </Button>
          {available > 0 && (
            <Button
              size="sm"
              variant="forest"
              onClick={() => {
                addToCart(product.id, variant.id, qty, subscribeDays);
                navigate('/checkout');
              }}
              className="flex-1 max-w-[125px]"
            >
              Buy Now →
            </Button>
          )}
        </div>
      </div>
    </div>
  );
};
