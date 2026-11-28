import React, { useEffect, useMemo, useRef, useState } from 'react';
import { motion } from 'motion/react';
import gsap from 'gsap';
import { ScrollTrigger } from 'gsap/ScrollTrigger';
import {
  Award,
  Check,
  ChevronLeft,
  ChevronRight,
  Copy,
  Download,
  MapPin,
  MessageCircle,
  Phone,
  Sparkles,
  Trophy,
  Volume2,
} from 'lucide-react';
import { useStore } from '../../context/StoreContext';
import { StoreGoogleMap } from '../../components/StoreMap';
import { HomeFaqSection } from '../../components/HomeFaqSection';
import { usePWAInstall } from '../../hooks/usePWAInstall';
import { formatINR } from '../../shared/businessRules';
import { MOTION_TOKENS, scrollRevealVariants, staggerContainerVariants, useReducedMotionSetting } from '../../design-system/motion';
import { OilDropMascot } from '../../components/Mascot';
import {
  BrandTicker,
  BretsOilSpotlightStage,
  CountUpNumber,
  DripUnderline,
  HeroSlideUpCardDeck,
  KervanOrbitShowcase,
  KineticMarqueeStrip,
  SawtoothDivider,
  ScrollParallaxLayer,
  SeedBurst,
  WoodenChekkuSpin,
} from '../../components/SignatureAnimations';
import {
  BlogPhotoFrameCard,
  Button,
  CategoryPhotoCard,
  Modal,
  ProductCard,
  ReviewCard,
  SkeletonCard,
} from '../../components/UI';

if (typeof window !== 'undefined') {
  gsap.registerPlugin(ScrollTrigger);
}

const LOCAL_IMAGES = {
  groundnut: '/src/assets/images/brochure/au-103-chekku-groundnut-oil-1l.jpg',
  sesame: '/src/assets/images/brochure/au-105-chekku-gingelly-oil-1l.jpg',
  coconut: '/src/assets/images/brochure/au-101-chekku-coconut-oil-1l.jpg',
  sproutedMix: '/src/assets/images/brochure/au-201-sprouted-ulundhu-kali-mix.jpg',
  pantry: '/src/assets/images/brochure/au-206-health-mix.jpg',
  heroMill: '/src/assets/images/hero_chekku_mill_1794881791871.jpg',
  heroBottles: '/src/assets/images/hero_oil_bottles_1794881791733.jpg',
};

export const HomePage: React.FC = () => {
  const {
    lang,
    t,
    loading,
    products,
    siteConfig,
    reviews,
    poll,
    setPoll,
    blogPosts,
    batches,
    settings,
    cart,
    addToCart,
    updateCartQty,
    wishlist,
    toggleWishlist,
    setQuickViewProduct,
    customer,
    pushToast,
    navigate,
  } = useStore();

  const reduced = useReducedMotionSetting();
  const { isInstallable, isInstalled, install } = usePWAInstall();
  const pageRef = useRef<HTMLDivElement | null>(null);

  // 1. Hero slider state (6s auto-advance, pause on hover, swipe support)
  const slides = useMemo(
    () => (siteConfig?.heroSlides || []).filter((s) => s.isActive && s.status === 'published').sort((a, b) => a.order - b.order),
    [siteConfig]
  );
  const [slideIdx, setSlideIdx] = useState(0);
  const [heroHovered, setHeroHovered] = useState(false);
  const [touchStartX, setTouchStartX] = useState<number | null>(null);

  useEffect(() => {
    if (slides.length <= 1 || heroHovered) return;
    const id = setInterval(() => {
      setSlideIdx((i) => (i + 1) % slides.length);
    }, 6000);
    return () => clearInterval(id);
  }, [slides.length, heroHovered]);

  const activeSlide = slides[slideIdx % Math.max(1, slides.length)];

  // GSAP subtle entrance lift on scroll sections (transforms only, never hides opacity)
  useEffect(() => {
    const root = pageRef.current;
    if (!root || reduced) return;
    const ctx = gsap.context(() => {
      gsap.utils.toArray<HTMLElement>('.gsap-lift-card').forEach((card, i) => {
        gsap.fromTo(
          card,
          { y: 20 },
          {
            y: 0,
            duration: 0.55,
            delay: (i % 4) * 0.06,
            ease: 'power2.out',
            scrollTrigger: {
              trigger: card,
              start: 'top 92%',
              once: true,
            },
          }
        );
      });
    }, root);
    return () => ctx.revert();
  }, [reduced, loading]);

  // 5. Offers Strip flash sale countdown & tap-to-copy coupon
  const activeFlash = siteConfig?.flashSales.find((f) => f.isActive && f.approvalStatus === 'approved');
  const activeCoupon = siteConfig?.coupons.find((c) => c.isActive && c.approvalStatus === 'approved');
  const [countdownText, setCountdownText] = useState('04h 18m 22s');
  const [copiedCode, setCopiedCode] = useState(false);

  useEffect(() => {
    if (!activeFlash) return;
    const update = () => {
      const diff = Math.max(0, new Date(activeFlash.endsAt).getTime() - Date.now());
      const hrs = Math.floor(diff / 3600000);
      const mins = Math.floor((diff % 3600000) / 60000);
      const secs = Math.floor((diff % 60000) / 1000);
      setCountdownText(`${String(hrs).padStart(2, '0')}h ${String(mins).padStart(2, '0')}m ${String(secs).padStart(2, '0')}s`);
    };
    update();
    const id = setInterval(update, 1000);
    return () => clearInterval(id);
  }, [activeFlash]);

  const handleCopyCoupon = (code: string) => {
    navigator.clipboard?.writeText(code);
    setCopiedCode(true);
    pushToast('success', lang === 'ta' ? `${code} நகலெடுக்கப்பட்டது!` : `Copied coupon ${code}!`);
    setTimeout(() => setCopiedCode(false), 2000);
  };

  // 6. Chekku Video Preview Modal
  const [videoModalOpen, setVideoModalOpen] = useState(false);

  // 7. Live Poll voting
  const [votingId, setVotingId] = useState<string | null>(null);
  const [hasVoted, setHasVoted] = useState(false);
  const totalVotes = useMemo(() => (poll?.options || []).reduce((s, o) => s + o.votes, 0), [poll]);
  const rankedPollOptions = useMemo(
    () => [...(poll?.options || [])].sort((a, b) => b.votes - a.votes),
    [poll]
  );

  const handleVote = async (optionId: string) => {
    if (!poll || votingId) return;
    setVotingId(optionId);
    try {
      const res = await fetch(`/api/v1/polls/${poll.id}/vote`, {
        method: 'POST',
        credentials: 'include',
        cache: 'no-store',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ optionId, phone: customer?.phone }),
      });
      const data = await res.json();
      if (data.poll) setPoll(data.poll);
      if (res.status === 409) {
        setHasVoted(true);
        pushToast('info', lang === 'ta' ? 'ஏற்கனவே வாக்களித்துவிட்டீர்கள்!' : data.message);
      } else if (!res.ok) {
        pushToast('error', data.message || 'Could not record vote');
      } else {
        setHasVoted(true);
        pushToast('success', lang === 'ta' ? 'உங்கள் வாக்கு பதிவு செய்யப்பட்டது!' : 'Thank you! Your vote is live.');
      }
    } catch {
      pushToast('error', 'Network error recording vote');
    } finally {
      setVotingId(null);
    }
  };

  // 13. Newsletter + SeedBurst
  const [newsPhone, setNewsPhone] = useState('');
  const [newsDone, setNewsDone] = useState(false);
  const [newsBurst, setNewsBurst] = useState(false);

  const handleNewsletterSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      const res = await fetch('/api/v1/newsletter', {
        method: 'POST',
        credentials: 'include',
        cache: 'no-store',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ phone: newsPhone }),
      });
      const data = await res.json();
      if (!res.ok) {
        pushToast('error', data.message || 'Enter a valid 10-digit Indian mobile number.');
        return;
      }
      setNewsDone(true);
      setNewsBurst(true);
      setTimeout(() => setNewsBurst(false), 2000);
      pushToast('success', t.subscribedSuccess);
    } catch {
      pushToast('error', 'Failed to subscribe');
    }
  };

  // Active Festival Banner if configured in Admin Ads Studio
  const activeFestival = siteConfig?.festivals.find((f) => f.isActive);

  // Ordered visible home sections from siteConfig
  const visibleSections = useMemo(() => {
    const def = [
      'hero', 'trust', 'shopByOil', 'bestSellers', 'offersStrip',
      'howItWorks', 'poll', 'story', 'auraDrops',
      'reviews', 'blog', 'faq', 'newsletter', 'ticker',
    ];
    if (!siteConfig?.homeSections?.length) return def;
    const configured = [...siteConfig.homeSections]
      .filter((s) => s.visible)
      .sort((a, b) => a.order - b.order)
      .map((s) => s.id);
    const hasExplicitFaqConfig = siteConfig.homeSections.some((s) => s.id === 'faq');
    if (!hasExplicitFaqConfig && !configured.includes('faq')) {
      const insertAt = configured.indexOf('newsletter');
      if (insertAt >= 0) {
        configured.splice(insertAt, 0, 'faq');
      } else {
        const tickerIdx = configured.indexOf('ticker');
        if (tickerIdx >= 0) {
          configured.splice(tickerIdx, 0, 'faq');
        } else {
          configured.push('faq');
        }
      }
    }
    return configured;
  }, [siteConfig]);

  const rawRenderers: Record<string, React.ReactNode> = {
    hero: (
      <section
        key="hero"
        onMouseEnter={() => setHeroHovered(true)}
        onMouseLeave={() => setHeroHovered(false)}
        onTouchStart={(e) => setTouchStartX(e.touches[0].clientX)}
        onTouchEnd={(e) => {
          if (touchStartX === null || slides.length <= 1) return;
          const dx = e.changedTouches[0].clientX - touchStartX;
          if (Math.abs(dx) > 45) {
            setSlideIdx((i) => (dx < 0 ? (i + 1) % slides.length : (i - 1 + slides.length) % slides.length));
          }
          setTouchStartX(null);
        }}
        className="relative bg-[#1D1B16] text-[#FFF6DE] overflow-hidden"
      >
        {activeFestival && (
          <div
            className="relative z-20 px-4 py-2 text-center text-xs font-bold text-[#FFF6DE] leading-snug border-b-2 border-[#1D1B16]"
            style={{ backgroundColor: activeFestival.themeAccent || '#C7402D' }}
          >
            {lang === 'ta' ? activeFestival.bannerHeadlineTa : activeFestival.bannerHeadlineEn} · Code:{' '}
            <button type="button" onClick={() => handleCopyCoupon(activeFestival.couponCode)} className="underline font-mono ml-1 cursor-pointer">
              {activeFestival.couponCode}
            </button>
          </div>
        )}

        <div className="relative overflow-hidden min-h-[540px] md:min-h-[670px] max-w-[1440px] mx-auto flex items-center">
          {activeSlide && (
            <>
              <img
                key={activeSlide.id}
                src={activeSlide.desktopImage}
                alt={lang === 'ta' ? activeSlide.altTextTa : activeSlide.altTextEn}
                className={`absolute inset-0 w-full h-full object-cover ${reduced ? '' : 'animate-hero-zoom'}`}
              />
              <div className="absolute inset-0 bg-gradient-to-r from-[#1D1B16]/92 via-[#1D1B16]/65 to-[#1D1B16]/25" />

              <div className="relative z-10 max-w-[1280px] mx-auto w-full px-3.5 sm:px-4 md:px-8 py-7 sm:py-12 md:py-16 pb-12 sm:pb-16">
                <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 sm:gap-8 lg:gap-10 items-center">
                  {/* Left Kinetic Headline & CTAs (Kervan + Brets Punch) */}
                  <motion.div
                    key={`${activeSlide.id}-${lang}`}
                    initial={reduced ? undefined : { opacity: 0, y: 18 }}
                    animate={{ opacity: 1, y: 0 }}
                    transition={{ duration: 0.5, ease: MOTION_TOKENS.ease.enter }}
                    className="lg:col-span-7"
                  >
                    <span className="inline-flex items-center gap-1.5 sm:gap-2 px-3 sm:px-4 py-1 sm:py-1.5 rounded-xl bg-[#E3A21A] text-[#1D1B16] border-2 border-[#1D1B16] shadow-[2px_2px_0_#1D1B16] sm:shadow-[3px_3px_0_#1D1B16] text-[11px] sm:text-xs font-punch font-extrabold tracking-wide uppercase">
                      <Sparkles className="w-3.5 h-3.5 shrink-0" />
                      {lang === 'ta' ? 'பொள்ளாச்சி வாகை மரச்செக்கு' : 'Pollachi Vaagai Wooden Chekku · 14 RPM'}
                    </span>
                    <h1 className="font-punch text-3xl sm:text-5xl md:text-6xl font-extrabold leading-[1.05] tracking-tight mt-3.5 sm:mt-5 text-[#FFF6DE] text-stack-shadow">
                      {lang === 'ta' ? activeSlide.headlineTa : activeSlide.headlineEn}
                    </h1>
                    <p className="text-sm sm:text-base md:text-lg text-[#F2E2B8] mt-3 sm:mt-4 max-w-xl leading-relaxed">
                      {lang === 'ta' ? activeSlide.sublineTa : activeSlide.sublineEn}
                    </p>
                    <div className="mt-5 sm:mt-7 flex flex-wrap items-center gap-3">
                      <Button size="lg" className="w-full sm:w-auto" onClick={() => navigate(activeSlide.ctaLink || '/shop')}>
                        {lang === 'ta' ? activeSlide.ctaTextTa : activeSlide.ctaTextEn} →
                      </Button>
                    </div>

                    {/* Numbered 01 / 02 / 03 slide switcher (Kervan Style) */}
                    {slides.length > 1 && (
                      <div className="mt-5 sm:mt-9 flex items-center gap-2 sm:gap-2.5">
                        {slides.map((s, idx) => (
                          <button
                            key={s.id}
                            type="button"
                            onClick={() => setSlideIdx(idx)}
                            className={`min-h-[38px] px-3.5 rounded-full text-xs font-mono-num font-bold transition cursor-pointer border-2 ${
                              idx === slideIdx % slides.length
                                ? 'bg-[#E3A21A] text-[#1D1B16] border-[#1D1B16] shadow-[2px_2px_0_#1D1B16]'
                                : 'bg-white/10 text-[#FFF6DE] border-white/25 hover:bg-white/20'
                            }`}
                          >
                            0{idx + 1}
                          </button>
                        ))}
                        <button
                          type="button"
                          onClick={() => setSlideIdx((i) => (i - 1 + slides.length) % slides.length)}
                          aria-label="Previous slide"
                          className="w-10 h-10 rounded-full bg-white/15 hover:bg-white/25 border border-white/20 flex items-center justify-center ml-1 cursor-pointer"
                        >
                          <ChevronLeft className="w-4 h-4" />
                        </button>
                        <button
                          type="button"
                          onClick={() => setSlideIdx((i) => (i + 1) % slides.length)}
                          aria-label="Next slide"
                          className="w-10 h-10 rounded-full bg-white/15 hover:bg-white/25 border border-white/20 flex items-center justify-center cursor-pointer"
                        >
                          <ChevronRight className="w-4 h-4" />
                        </button>
                      </div>
                    )}
                  </motion.div>

                  {/* Right Interactive Chekku Coconut Oil Slide-Up Swap Card Stack */}
                  {products.length > 0 && (
                    <div className="flex lg:col-span-5 justify-center lg:justify-end relative">
                      <HeroSlideUpCardDeck
                        products={products}
                        lang={lang}
                        accentImage={LOCAL_IMAGES.heroBottles}
                        onAddToCart={(pid, vid, rect) => addToCart(pid, vid, 1, undefined, rect)}
                        onNavigate={(slug) => navigate(`/product/${slug}`)}
                      />
                    </div>
                  )}
                </div>
              </div>
            </>
          )}
        </div>

        {/* Brets-style Crisp Sawtooth Edge */}
        <SawtoothDivider topColor="transparent" bottomColor="#1F4D36" strokeColor="#1D1B16" className="relative z-10 -mt-1" />
      </section>
    ),

    trust: (
      <section key="trust" className="bg-[#1F4D36] text-[#FFF6DE]">
        <div className="py-8 md:py-10 px-4 md:px-8 max-w-[1280px] mx-auto grid grid-cols-2 lg:grid-cols-4 gap-6 text-center md:text-left">
          {[
            { num: 50000, suffix: '+', label: t.trustFamilies },
            { num: 100, suffix: '%', label: t.trustColdPressed },
            { num: 0, suffix: '', label: t.trustChemicals },
            { num: 100, suffix: '%', label: t.trustLabTested },
          ].map((stat, idx) => (
            <div key={idx} className="flex flex-col items-center md:items-start lg:border-l lg:first:border-l-0 lg:border-[#FFF6DE]/15 lg:pl-6 lg:first:pl-0">
              <div className="font-punch text-3xl md:text-4xl font-extrabold text-[#E3A21A] tabular-nums">
                <CountUpNumber value={stat.num} suffix={stat.suffix} />
              </div>
              <div className="text-xs md:text-sm text-[#DDEBCB] font-medium mt-1">{stat.label}</div>
            </div>
          ))}
        </div>

        <KineticMarqueeStrip
          variant="gold"
          items={
            lang === 'ta'
              ? ['100% வாகை மரச்செக்கு', 'பொள்ளாச்சி நிலக்கடலை', 'ரசாயனம் இல்லாதது', 'ஆய்வக சான்றிதழ்']
              : ['14 RPM WOODEN CHEKKU', 'ZERO HEXANE SOLVENTS', 'NABL LAB TESTED', 'POLLACHI FARM DIRECT', 'PAN-INDIA COURIER']
          }
        />
      </section>
    ),

    shop_by_oil: (
      <section key="shop_by_oil" className="relative py-12 md:py-16 px-4 md:px-8 max-w-[1280px] mx-auto overflow-visible">
        {/* Brets-Style Centerpiece Interactive Oil Spotlight */}
        <div className="mb-14 md:mb-16 relative">
          <div className="flex flex-col md:flex-row md:items-end justify-between gap-3 mb-8">
            <div className="relative">
              <span className="text-xs font-punch font-extrabold uppercase tracking-[0.2em] text-[#C7402D]">
                {lang === 'ta' ? 'சிறப்பு எண்ணெய் மேடை' : 'INTERACTIVE MILL STAGE'}
              </span>
              <h2 className="font-punch text-3xl sm:text-4xl md:text-5xl font-extrabold uppercase tracking-tight text-[#1D1B16] mt-1">
                {lang === 'ta' ? 'எங்கள் புதிய ஆட்டல்கள்' : 'Our Fresh Batches'}
              </h2>
              <DripUnderline className="mt-1" />
            </div>
            <ScrollParallaxLayer yOffset={-18} rotateDeg={6} className="hidden md:block">
              <div className="px-4 py-2 rounded-2xl bg-[#FFF6DE] tactile-card-sm text-xs font-punch font-extrabold uppercase tracking-wide text-[#1F4D36] -rotate-2">
                {lang === 'ta' ? 'தினமும் 6 மணிக்கு புதிய ஆட்டல்' : 'Pressed Fresh Every 6 AM'}
              </div>
            </ScrollParallaxLayer>
          </div>

          <BretsOilSpotlightStage
            products={products}
            lang={lang}
            onAddToCart={(pid, vid, rect) => addToCart(pid, vid, 1, undefined, rect)}
            onQuickView={(prod) => setQuickViewProduct(prod)}
            onNavigate={(slug) => navigate(`/product/${slug}`)}
          />
        </div>

        {/* Burrito Madre Appetizing 4-Column Category Photo Grid */}
        <div className="flex flex-col md:flex-row md:items-end justify-between gap-3 mb-7">
          <div>
            <h2 className="font-display text-3xl md:text-4xl font-bold text-[#1D1B16]">{t.shopByOil}</h2>
            <DripUnderline className="mt-1" />
          </div>
          <Button variant="ghost" onClick={() => navigate('/shop')}>
            {lang === 'ta' ? 'அனைத்தையும் பார் →' : 'View all 9 brochure items →'}
          </Button>
        </div>

        <div className="flex md:grid md:grid-cols-4 gap-4 md:gap-5 overflow-x-auto no-scrollbar pb-3">
          <CategoryPhotoCard
            titleEn="Chekku Groundnut & Gingelly"
            titleTa="கடலை & நல்லெண்ணெய்"
            subtitleEn="AU-103 to AU-106 · 1 L & 500 mL"
            subtitleTa="தினசரி சமையல் மரச்செக்கு எண்ணெய்கள்"
            image={LOCAL_IMAGES.groundnut}
            lang={lang}
            onClick={() => navigate('/shop?use=chekku_oils')}
          />
          <CategoryPhotoCard
            titleEn="Chekku Coconut Oil"
            titleTa="செக்கு தேங்காய் எண்ணெய்"
            subtitleEn="AU-101 & AU-102 · Sun-dried copra"
            subtitleTa="1 L & 500 mL தூய தேங்காய் எண்ணெய்"
            image={LOCAL_IMAGES.coconut}
            lang={lang}
            onClick={() => navigate('/shop?category=coconut')}
          />
          <CategoryPhotoCard
            titleEn="Sprouted Kali & Ragi Malt"
            titleTa="முளைகட்டிய களி & ராகி மால்ட்"
            subtitleEn="AU-201 to AU-204 · 200 g Set of 2"
            subtitleTa="உளுந்து, கருப்பு கவுனி, ராகி & வெந்தயக் களி"
            image={LOCAL_IMAGES.sproutedMix}
            lang={lang}
            onClick={() => navigate('/shop?use=sprouted_mixes')}
          />
          <CategoryPhotoCard
            titleEn="Herbal Jaggery & Health Mix"
            titleTa="மூலிகை நாட்டுச்சர்க்கரை & சத்துமாவு"
            subtitleEn="AU-205 & AU-206 · 400 g & 200 g"
            subtitleTa="40+ மூலிகைகள் & சிறுதானியங்கள்"
            image={LOCAL_IMAGES.pantry}
            lang={lang}
            onClick={() => navigate('/shop?use=pantry')}
          />
        </div>
      </section>
    ),

    best_sellers: (
      <section key="best_sellers" className="py-10 md:py-14 px-4 md:px-8 max-w-[1280px] mx-auto">
        <div className="flex flex-col md:flex-row md:items-end justify-between gap-3 mb-7">
          <div>
            <h2 className="font-display text-3xl md:text-4xl font-bold text-[#1D1B16]">{t.bestSellersTitle}</h2>
            <DripUnderline className="mt-1" />
          </div>
          <Button variant="secondary" onClick={() => navigate('/shop')}>
            {lang === 'ta' ? 'முழு கடை →' : 'Browse full shop →'}
          </Button>
        </div>

        {loading ? (
          <div className="grid grid-cols-2 sm:grid-cols-2 md:grid-cols-3 lg:grid-cols-4 gap-3 sm:gap-5 md:gap-6">
            {Array.from({ length: 4 }).map((_, i) => <SkeletonCard key={i} />)}
          </div>
        ) : (
          <motion.div
            variants={staggerContainerVariants}
            initial={false}
            animate="visible"
            className="grid grid-cols-2 sm:grid-cols-2 md:grid-cols-3 lg:grid-cols-4 gap-3 sm:gap-5 md:gap-6"
          >
            {products.slice(0, 4).map((prod) => {
              const defVar = prod.variants.find((v) => v.sizeLabel === '1 L') || prod.variants[0];
              const inCart = cart.find((c) => c.variantId === defVar?.id)?.qty || 0;
              return (
                <motion.div key={prod.id} variants={scrollRevealVariants} initial={false} animate="visible" className="gsap-lift-card">
                  <ProductCard
                    product={prod}
                    lang={lang}
                    cartQty={inCart}
                    wishlisted={wishlist.includes(prod.id)}
                    onAddToCart={(vid, rect) => addToCart(prod.id, vid, 1, undefined, rect)}
                    onUpdateQty={(vid, q) => updateCartQty(vid, q)}
                    onToggleWishlist={() => toggleWishlist(prod.id)}
                    onQuickView={() => setQuickViewProduct(prod)}
                    onNavigate={() => navigate(`/product/${prod.slug}`)}
                  />
                </motion.div>
              );
            })}
          </motion.div>
        )}
      </section>
    ),

    offers_strip: (
      <section key="offers_strip" className="py-6 px-4 md:px-8 max-w-[1280px] mx-auto">
        <div className="rounded-[26px] bg-gradient-to-r from-[#4B2E1A] via-[#5c3921] to-[#1F4D36] text-[#FFF6DE] p-6 md:p-8 flex flex-col lg:flex-row items-start lg:items-center justify-between gap-6 border-2 border-[#1D1B16] shadow-[6px_6px_0_#E3A21A]">
          <div className="space-y-2">
            <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-xl bg-[#C7402D] border-2 border-[#1D1B16] text-[#FFF6DE] text-xs font-punch font-extrabold uppercase tracking-wide">
              {activeFlash ? (lang === 'ta' ? activeFlash.titleTa : activeFlash.titleEn) : 'FLASH MILL OFFER'} · {countdownText}
            </span>
            <h3 className="font-display text-2xl md:text-3xl font-bold">
              {lang === 'ta'
                ? 'முதல் ஆர்டரில் 10% தள்ளுபடி + ₹1,499க்கு மேல் இலவச டெலிவரி'
                : 'Flat 10% OFF + Direct Madurai Mill WhatsApp Ordering'}
            </h3>
            <p className="text-sm text-[#F2E2B8]">
              {lang === 'ta'
                ? '3+ பாக்கெட்டுகள் வாங்கும்போது 5% கூட்டுச் சலுகை தானாகவே சேரும்!'
                : 'Mix any 3+ packs & get an automatic 5% combo discount on top.'}
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-3">
            {activeCoupon && (
              <button
                type="button"
                onClick={() => handleCopyCoupon(activeCoupon.code)}
                className="min-h-[48px] px-5 rounded-2xl bg-[#FFF6DE] text-[#1D1B16] border-2 border-dashed border-[#1D1B16] shadow-[3px_3px_0_#E3A21A] flex items-center gap-2.5 font-mono font-bold text-sm cursor-pointer hover:bg-[#F2E2B8]"
              >
                <span>{activeCoupon.code}</span>
                {copiedCode ? <Check className="w-4 h-4 text-[#1F4D36]" /> : <Copy className="w-4 h-4 text-[#4B2E1A]" />}
              </button>
            )}
            <Button size="lg" onClick={() => navigate('/offers')}>
              {lang === 'ta' ? 'அனைத்து சலுகைகள் →' : 'See all offers →'}
            </Button>
          </div>
        </div>
      </section>
    ),

    how_chekku: (
      <section key="how_chekku" className="py-12 md:py-16 px-4 md:px-8 max-w-[1280px] mx-auto space-y-10">
        <KervanOrbitShowcase
          lang={lang}
          title={t.howChekkuWorks}
          images={LOCAL_IMAGES}
          onPlayVideo={() => setVideoModalOpen(true)}
          onExploreProcess={() => navigate('/our-process')}
        />

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
          {[
            { num: '01', title: t.step1Title, desc: t.step1Desc },
            { num: '02', title: t.step2Title, desc: t.step2Desc },
            { num: '03', title: t.step3Title, desc: t.step3Desc },
            { num: '04', title: t.step4Title, desc: t.step4Desc },
          ].map((st) => (
            <div key={st.num} className="gsap-lift-card rounded-[24px] bg-white p-5 tactile-card">
              <span className="inline-flex items-center justify-center w-9 h-9 rounded-xl bg-[#E3A21A] border-2 border-[#1D1B16] text-[#1D1B16] text-xs font-mono-num font-bold">
                {st.num}
              </span>
              <h3 className="font-display text-lg font-bold mt-3 text-[#1D1B16]">{st.title}</h3>
              <p className="text-xs md:text-sm text-[#4B2E1A]/85 mt-1.5 leading-relaxed">{st.desc}</p>
            </div>
          ))}
        </div>
      </section>
    ),

    poll: poll ? (
      <section key="poll" className="py-6">
        <KineticMarqueeStrip
          variant="forest"
          speed="fast"
          items={
            lang === 'ta'
              ? ['உங்கள் விருப்ப எண்ணெய்', 'பொள்ளாச்சி மக்கள் தேர்வு', 'நேரடி வாக்கெடுப்பு']
              : ['THE BEST OIL VOTE', 'POLLACHI MILL FAVORITE', 'TAP YOUR KITCHEN STAPLE']
          }
        />

        <div className="py-10 px-4 md:px-8 max-w-[1280px] mx-auto">
          <div className="rounded-[28px] bg-[#E3A21A]/20 border-2 border-[#1D1B16] shadow-[6px_6px_0_#1D1B16] p-6 md:p-9 grid grid-cols-1 lg:grid-cols-12 gap-8 items-start">
            {/* Left Brets-style Voting Box */}
            <div className="lg:col-span-6 space-y-5">
              <div>
                <span className="text-xs font-punch font-extrabold uppercase tracking-[0.18em] text-[#C7402D]">
                  {lang === 'ta' ? 'நேரடி மக்கள் கருத்துக்கணிப்பு' : 'LIVE COMMUNITY POLL'}
                </span>
                <h2 className="font-punch text-3xl sm:text-4xl font-extrabold uppercase tracking-tight mt-1 text-[#1D1B16]">
                  {t.voteTitle}
                </h2>
                <p className="text-sm text-[#4B2E1A]/85 mt-1.5">
                  {lang === 'ta' ? poll.questionTa : poll.questionEn} ·{' '}
                  <span className="font-mono-num font-bold text-[#1D1B16]">{totalVotes} votes</span>
                </p>
              </div>

              {hasVoted && (
                <div className="inline-flex items-center gap-2 px-4 py-2 rounded-xl bg-[#1F4D36] text-[#FFF6DE] border-2 border-[#1D1B16] text-xs font-bold">
                  <Check className="w-4 h-4 text-[#E3A21A]" />
                  {lang === 'ta' ? 'வாக்களித்தமைக்கு நன்றி!' : 'Thanks for voting! Live ranking updated.'}
                </div>
              )}

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                {poll.options.map((opt) => (
                  <button
                    key={opt.id}
                    type="button"
                    disabled={!!votingId}
                    onClick={() => handleVote(opt.id)}
                    className="group text-left rounded-2xl bg-white p-3.5 tactile-card flex items-center gap-3 cursor-pointer"
                  >
                    <img
                      src={opt.image}
                      alt={opt.labelEn}
                      className="w-12 h-12 rounded-xl object-cover shrink-0 border-2 border-[#1D1B16] group-hover:scale-105 transition-transform"
                    />
                    <div className="flex-1 min-w-0">
                      <div className="font-bold text-sm text-[#1D1B16] truncate">
                        {lang === 'ta' ? opt.labelTa : opt.labelEn}
                      </div>
                      <div className="text-[11px] font-bold text-[#1F4D36] mt-0.5">
                        {votingId === opt.id ? 'Recording...' : lang === 'ta' ? 'வாக்களிக்க →' : 'Tap to Vote →'}
                      </div>
                    </div>
                  </button>
                ))}
              </div>
            </div>

            {/* Right Brets-style Live Ranked Leaderboard Grid */}
            <div className="lg:col-span-6 rounded-[24px] bg-white border-2 border-[#1D1B16] shadow-[4px_4px_0_#1D1B16] p-5 md:p-6">
              <div className="flex items-center justify-between border-b-2 border-[#1D1B16]/10 pb-3 mb-4">
                <span className="inline-flex items-center gap-2 font-punch font-extrabold uppercase text-sm text-[#1D1B16]">
                  <Trophy className="w-4 h-4 text-[#E3A21A]" />
                  {lang === 'ta' ? 'தற்போதைய முன்னணி' : 'LIVE MILL RANKING'}
                </span>
                <span className="font-mono-num text-xs font-bold text-[#1F4D36]">100% REAL VOTES</span>
              </div>

              <div className="grid grid-cols-2 gap-3">
                {rankedPollOptions.map((opt, rankIdx) => {
                  const pct = totalVotes > 0 ? Math.round((opt.votes / totalVotes) * 100) : 0;
                  return (
                    <div
                      key={opt.id}
                      className={`rounded-2xl p-3 border-2 border-[#1D1B16] ${
                        rankIdx === 0 ? 'bg-[#E3A21A]/30 shadow-[3px_3px_0_#1D1B16]' : 'bg-[#FFF6DE]/70'
                      }`}
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span className="font-punch font-extrabold text-xl text-[#1D1B16] tabular-nums">{pct}%</span>
                        <span className="text-[10px] font-mono-num font-bold uppercase px-1.5 py-0.5 rounded bg-white border border-[#1D1B16]">
                          #0{rankIdx + 1}
                        </span>
                      </div>
                      <div className="mt-2 flex items-center gap-2">
                        <img src={opt.image} alt={opt.labelEn} className="w-9 h-9 rounded-lg object-cover border border-[#1D1B16] shrink-0" />
                        <div className="min-w-0">
                          <div className="text-xs font-bold truncate text-[#1D1B16]">{lang === 'ta' ? opt.labelTa : opt.labelEn}</div>
                          <div className="text-[11px] text-[#4B2E1A]/75 tabular-nums">{opt.votes} votes</div>
                        </div>
                      </div>
                      <div className="mt-2.5 h-2 rounded-full bg-white border border-[#1D1B16] overflow-hidden">
                        <div className="h-full bg-[#1F4D36] transition-all duration-500" style={{ width: `${pct}%` }} />
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          </div>
        </div>
      </section>
    ) : null,

    story: (
      <section key="story" className="py-12 md:py-16 px-4 md:px-8 max-w-[1280px] mx-auto">
        <div className="rounded-[28px] bg-[#F2E2B8] border-2 border-[#1D1B16] shadow-[6px_6px_0_#1D1B16] p-6 md:p-10 grid grid-cols-1 lg:grid-cols-12 gap-8 items-center">
          <div className="lg:col-span-4 flex justify-center animate-float-slow">
            <OilDropMascot expression="happy" size={160} />
          </div>
          <div className="lg:col-span-8">
            <h2 className="font-display text-3xl md:text-4xl font-bold text-[#1D1B16]">{t.storyTitle}</h2>
            <p className="text-base text-[#4B2E1A] mt-3 leading-relaxed max-w-2xl">{t.storyBody}</p>
            <div className="mt-6 flex flex-wrap gap-3">
              <Button onClick={() => navigate('/about')}>{lang === 'ta' ? 'எங்களைப் பற்றி' : 'Read Our Story'}</Button>
              <Button variant="forest" onClick={() => navigate('/our-process')}>{lang === 'ta' ? 'மரச்செக்கு பயணம்' : 'How We Press'}</Button>
              <Button variant="ghost" onClick={() => navigate('/wholesale')}>{lang === 'ta' ? 'மொத்த விற்பனை' : 'Wholesale & Hotels'}</Button>
            </div>
          </div>
        </div>
      </section>
    ),

    aura_drops: (
      <section key="aura_drops" className="py-10 px-4 md:px-8 max-w-[1280px] mx-auto">
        <div className="rounded-[28px] bg-[#1F4D36] text-[#FFF6DE] border-2 border-[#1D1B16] shadow-[6px_6px_0_#1D1B16] p-6 md:p-10 grid grid-cols-1 lg:grid-cols-12 gap-8 items-center">
          <div className="lg:col-span-7 space-y-4">
            <span className="inline-flex items-center gap-1.5 px-3.5 py-1 rounded-xl bg-[#E3A21A] text-[#1D1B16] border-2 border-[#1D1B16] text-xs font-punch font-extrabold uppercase">
              <Award className="w-3.5 h-3.5" /> AURA DROPS REWARDS
            </span>
            <h2 className="font-display text-3xl md:text-4xl font-bold">{t.auraDropsTitle}</h2>
            <p className="text-sm md:text-base text-[#DDEBCB]">{t.auraDropsSubtitle}</p>
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 pt-2">
              {t.earnCollectRedeem.map((step, i) => (
                <div key={i} className="rounded-2xl bg-white/10 border-2 border-[#FFF6DE]/20 p-3.5">
                  <div className="font-mono-num text-xs font-bold text-[#E3A21A]">0{i + 1}</div>
                  <div className="text-sm font-semibold mt-1">{step}</div>
                </div>
              ))}
            </div>
            <div className="flex flex-wrap gap-3 pt-2">
              <Button onClick={() => navigate('/aura-drops')}>{t.joinNow}</Button>
              {!isInstalled && isInstallable && (
                <Button variant="secondary" onClick={install}>
                  <Download className="w-4 h-4" />
                  {t.installApp}
                </Button>
              )}
            </div>
          </div>

          {/* Phone Mockup Preview with Floating Tactile Drops */}
          <div className="lg:col-span-5 flex justify-center">
            <div className="w-64 rounded-[32px] bg-[#FFF6DE] text-[#1D1B16] p-4 border-3 border-[#1D1B16] shadow-[6px_6px_0_#E3A21A] animate-float-slow">
              <div className="w-16 h-1.5 rounded-full bg-[#4B2E1A]/25 mx-auto mb-3" />
              <div className="rounded-2xl bg-[#1F4D36] text-[#FFF6DE] border-2 border-[#1D1B16] p-4 text-center">
                <div className="text-xs text-[#DDEBCB]">Your Aura Drops</div>
                <div className="font-punch text-3xl font-extrabold text-[#E3A21A] mt-1 tabular-nums">
                  {customer ? customer.auraPoints : 320} Drops
                </div>
                <div className="text-[11px] text-[#FFF6DE]/80 mt-1">= ₹{customer ? customer.auraPoints : 320} Checkout Discount</div>
              </div>
              <div className="mt-3 space-y-2 text-xs">
                <div className="flex justify-between p-2 rounded-xl bg-white border border-[#1D1B16]/15"><span>1 L Groundnut Oil</span><span className="font-bold text-[#1F4D36]">+34 Drops</span></div>
                <div className="flex justify-between p-2 rounded-xl bg-white border border-[#1D1B16]/15"><span>Photo Review</span><span className="font-bold text-[#1F4D36]">+50 Drops</span></div>
                <div className="flex justify-between p-2 rounded-xl bg-white border border-[#1D1B16]/15"><span>Refer a Friend</span><span className="font-bold text-[#1F4D36]">+150 Drops</span></div>
              </div>
            </div>
          </div>
        </div>
      </section>
    ),

    reviews: (
      <section key="reviews" className="py-10 px-4 md:px-8 max-w-[1280px] mx-auto">
        <div className="flex flex-col md:flex-row md:items-end justify-between gap-3 mb-7">
          <div>
            <h2 className="font-display text-3xl md:text-4xl font-bold text-[#1D1B16]">{t.reviewsTitle}</h2>
            <DripUnderline className="mt-1" />
          </div>
          <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#1F4D36]">
            <Volume2 className="w-4 h-4" /> Tap Tamil Voice Reviews to listen
          </span>
        </div>

        <div className="flex gap-4 overflow-x-auto no-scrollbar pb-4">
          {reviews.map((rev) => (
            <ReviewCard key={rev.id} review={rev} lang={lang} />
          ))}
        </div>
      </section>
    ),

    blog: (
      <section key="blog" className="py-12 px-4 md:px-8 max-w-[1280px] mx-auto">
        <div className="flex flex-col md:flex-row md:items-end justify-between gap-3 mb-7">
          <div>
            <h2 className="font-display text-3xl md:text-4xl font-bold text-[#1D1B16]">{t.blogTitle}</h2>
            <DripUnderline className="mt-1" />
          </div>
          <Button variant="ghost" onClick={() => navigate('/blog')}>
            {lang === 'ta' ? 'அனைத்து குறிப்புகள் →' : 'Read all notes →'}
          </Button>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
          {blogPosts.slice(0, 3).map((post, idx) => (
            <BlogPhotoFrameCard
              key={post.id}
              post={post}
              lang={lang}
              tiltClass={idx % 2 === 0 ? 'md:-rotate-1' : 'md:rotate-1'}
              onOpen={() => navigate(`/blog?post=${post.slug}`)}
            />
          ))}
        </div>
      </section>
    ),

    faq: <HomeFaqSection key="faq" />,

    newsletter: (
      <section key="newsletter" className="py-12 px-4 md:px-8 max-w-[1280px] mx-auto space-y-10">
        {/* Visit Our Madurai Store + Google Map */}
        <div className="rounded-[28px] bg-white border-2 border-[#1D1B16] shadow-[6px_6px_0_#1D1B16] p-6 md:p-8 grid grid-cols-1 lg:grid-cols-12 gap-6 items-center">
          <div className="lg:col-span-5 space-y-4">
            <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-[#DDEBCB] text-[#1F4D36] text-xs font-bold uppercase tracking-wider">
              <MapPin className="w-3.5 h-3.5" /> {lang === 'ta' ? 'மதுரை கடை & ஆலை' : 'Visit Our Madurai Store'}
            </span>
            <h2 className="font-display text-2xl md:text-3xl font-bold text-[#1D1B16]">
              {settings?.businessName || 'Aura Chekku Oil Mill'}
            </h2>
            <p className="text-sm text-[#4B2E1A] leading-relaxed">
              {settings?.address || '85, E Masi St, Kamarajar Salai, Madurai Main, Madurai, Tamil Nadu 625001'}
            </p>
            <div className="flex flex-wrap gap-2.5 pt-1">
              <a
                href={`tel:${(settings?.supportPhone || '+919944163620').replace(/\s+/g, '')}`}
                className="inline-flex items-center gap-1.5 min-h-[42px] px-4 rounded-full bg-[#FFF6DE] border border-[#1D1B16]/25 text-xs font-bold text-[#1D1B16] hover:bg-[#F2E2B8]"
              >
                <Phone className="w-3.5 h-3.5 text-[#1F4D36]" /> {settings?.supportPhone || '+91 99441 63620'}
              </a>
              <a
                href={`https://wa.me/${(settings?.supportWhatsapp || '+919943517648').replace(/\D/g, '')}`}
                target="_blank"
                rel="noreferrer"
                className="inline-flex items-center gap-1.5 min-h-[42px] px-4 rounded-full bg-[#1F4D36] text-[#FFF6DE] text-xs font-bold hover:bg-[#163827]"
              >
                <MessageCircle className="w-3.5 h-3.5" /> WhatsApp +91 99435 17648
              </a>
            </div>
            <Button variant="ghost" size="sm" onClick={() => navigate('/contact')}>
              {lang === 'ta' ? 'முழு தொடர்பு & நேரம் →' : 'Store Hours & Directions →'}
            </Button>
          </div>
          <div className="lg:col-span-7">
            <StoreGoogleMap
              heightClass="h-[300px]"
              businessName={settings?.businessName}
              address={settings?.address}
              phone={settings?.supportPhone}
              whatsapp={settings?.supportWhatsapp}
            />
          </div>
        </div>

        <SeedBurst active={newsBurst} />
        <div className="rounded-[28px] bg-[#F2E2B8] border-2 border-[#1D1B16] shadow-[6px_6px_0_#1D1B16] p-6 md:p-10 flex flex-col lg:flex-row items-center justify-between gap-8">
          <div className="max-w-xl">
            <h2 className="font-display text-2xl md:text-3xl font-bold text-[#1D1B16]">{t.newsletterTitle}</h2>
            <p className="text-sm text-[#4B2E1A] mt-2">{t.newsletterCheeky}</p>
          </div>
          {newsDone ? (
            <div className="rounded-2xl bg-[#1F4D36] text-[#FFF6DE] border-2 border-[#1D1B16] px-6 py-4 flex items-center gap-3">
              <OilDropMascot expression="celebrating" size={48} />
              <span className="font-bold text-sm">{t.subscribedSuccess}</span>
            </div>
          ) : (
            <form onSubmit={handleNewsletterSubmit} className="w-full lg:w-auto flex flex-col sm:flex-row gap-2.5">
              <input
                type="tel"
                required
                value={newsPhone}
                onChange={(e) => setNewsPhone(e.target.value)}
                placeholder="+91 99441 63620"
                aria-label="WhatsApp phone number"
                className="min-h-[48px] sm:w-72 px-5 rounded-full bg-white border-2 border-[#1D1B16] text-sm"
              />
              <Button type="submit" size="lg">{t.subscribeBtn}</Button>
            </form>
          )}
        </div>
      </section>
    ),

    ticker: (
      <BrandTicker
        key="ticker"
        text={
          lang === 'ta'
            ? 'ஆரா செக்கு எண்ணெய் ஆலை · மெதுவான ஆட்டல் · சுத்தமான ஊற்றல் · பொள்ளாச்சி வாகை மரச்செக்கு'
            : 'Aura Chekku Oil Mill · Pressed Slow · Poured Pure · Pollachi Vaagai Wooden Mill · NABL Batch Tested'
        }
      />
    ),
  };

  const sectionRenderers: Record<string, React.ReactNode> = {
    ...rawRenderers,
    shopByOil: rawRenderers.shop_by_oil,
    bestSellers: rawRenderers.best_sellers,
    offersStrip: rawRenderers.offers_strip,
    howItWorks: rawRenderers.how_chekku,
    auraDrops: rawRenderers.aura_drops,
  };

  return (
    <div ref={pageRef}>
      {visibleSections.map((id) => sectionRenderers[id] || null)}

      {/* Chekku Process Video Preview Modal */}
      <Modal open={videoModalOpen} onClose={() => setVideoModalOpen(false)} title="Pollachi Vaagai Wooden Chekku" maxWidth="max-w-2xl">
        <div className="space-y-4">
          <div className="relative rounded-2xl overflow-hidden bg-[#1D1B16] aspect-video flex items-center justify-center p-6 text-center text-[#FFF6DE]">
            <img src={LOCAL_IMAGES.heroMill} alt="Chekku Mill" className="absolute inset-0 w-full h-full object-cover opacity-35" />
            <div className="relative z-10 flex flex-col items-center gap-3">
              <WoodenChekkuSpin size={120} />
              <h3 className="font-display text-xl font-bold text-[#E3A21A]">Live Cold-Press Walk-Through (14 RPM)</h3>
              <p className="text-xs max-w-md text-[#F2E2B8]">
                Every morning at 6:00 AM, sun-dried Pollachi groundnuts and Tindivanam sesame seeds are crushed with palm jaggery inside our Vaagai wood mortar.
              </p>
            </div>
          </div>
          <div className="flex justify-end gap-2">
            <Button variant="secondary" onClick={() => setVideoModalOpen(false)}>Close</Button>
            <Button
              onClick={() => {
                setVideoModalOpen(false);
                navigate('/our-process');
              }}
            >
              Read Full 7-Stage Story
            </Button>
          </div>
        </div>
      </Modal>
    </div>
  );
};
