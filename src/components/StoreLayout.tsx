import React, { useEffect, useMemo, useRef, useState } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import {
  ArrowUp,
  Award,
  Check,
  Download,
  Home,
  Menu,
  MessageCircle,
  Mic,
  Package,
  Phone,
  Search,
  ShieldCheck,
  ShoppingBag,
  Sparkles,
  Tag,
  User,
  WifiOff,
  X,
} from 'lucide-react';
import { useStore } from '../context/StoreContext';
import type { ConfirmationResult } from '../lib/firebase';
import { calculatePriceAndDiscounts, formatINR, fuzzyMatchProducts, getVariantImage } from '../shared/businessRules';
import { isMaduraiPincode } from '../shared/delhiveryRates';
import { usePWAInstall } from '../hooks/usePWAInstall';
import { MOTION_TOKENS, shakeAnimation } from '../design-system/motion';
import { OilDropMascot } from './Mascot';
import { BottleToCartFlight, SeedBurst, WavyDivider } from './SignatureAnimations';
import { Button, Drawer, Modal, QuantityStepper, SizeSelector, ToastViewport } from './UI';
import { AuraChatDrawer } from './AuraChatDrawer';

const GoogleGIcon: React.FC<{ className?: string }> = ({ className = 'w-4 h-4' }) => (
  <svg className={className} viewBox="0 0 24 24" aria-hidden="true">
    <path
      fill="#4285F4"
      d="M23.49 12.27c0-.79-.07-1.54-.19-2.27H12v4.51h6.47c-.29 1.48-1.14 2.73-2.4 3.58v3h3.86c2.26-2.09 3.56-5.17 3.56-8.82z"
    />
    <path
      fill="#34A853"
      d="M12 24c3.24 0 5.95-1.08 7.93-2.91l-3.86-3c-1.08.72-2.45 1.16-4.07 1.16-3.13 0-5.78-2.11-6.73-4.96H1.29v3.09C3.26 21.3 7.31 24 12 24z"
    />
    <path
      fill="#FBBC05"
      d="M5.27 14.29c-.25-.72-.38-1.49-.38-2.29s.14-1.57.38-2.29V6.62H1.29C.47 8.24 0 10.06 0 12s.47 3.76 1.29 5.38l3.98-3.09z"
    />
    <path
      fill="#EA4335"
      d="M12 4.75c1.77 0 3.35.61 4.6 1.8l3.42-3.42C17.95 1.19 15.24 0 12 0 7.31 0 3.26 2.7 1.29 6.62l3.98 3.09c.95-2.85 3.6-4.96 6.73-4.96z"
    />
  </svg>
);

export const StoreLayout: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const {
    lang,
    setLang,
    t,
    reducedMotion,
    setReducedMotion,
    products,
    siteConfig,
    shippingRule,
    cart,
    addToCart,
    updateCartQty,
    removeFromCart,
    appliedCoupon,
    setAppliedCoupon,
    customer,
    signInWithGoogle,
    signInWithEmail,
    signUpWithEmail,
    sendPasswordReset,
    sendPhoneOtp,
    verifyPhoneOtp,
    customerOrders,
    deliveryPincode,
    setDeliveryPincode,
    loginGateOpen,
    setLoginGateOpen,
    cartDrawerOpen,
    setCartDrawerOpen,
    searchOpen,
    setSearchOpen,
    quickViewProduct,
    setQuickViewProduct,
    toasts,
    dismissToast,
    pushToast,
    flyingBottles,
    isOnline,
    currentPath,
    navigate,
    settings,
  } = useStore();

  const { isInstallable, isInstalled, isIOS, install } = usePWAInstall();
  const [showIOSGuide, setShowIOSGuide] = useState(false);

  // Real-time Firebase Sign-In Modal state (Phone SMS, Email/Password, Google)
  const [gateMethod, setGateMethod] = useState<'phone' | 'email' | 'google'>('phone');
  const [gatePhone, setGatePhone] = useState('');
  const [gatePhoneName, setGatePhoneName] = useState('');
  const [gateOtpSent, setGateOtpSent] = useState(false);
  const [gateConfirmResult, setGateConfirmResult] = useState<ConfirmationResult | null>(null);
  const [gateOtpCode, setGateOtpCode] = useState('');
  const [gateEmailMode, setGateEmailMode] = useState<'signin' | 'signup' | 'reset'>('signin');
  const [gateEmail, setGateEmail] = useState('');
  const [gatePassword, setGatePassword] = useState('');
  const [gateEmailName, setGateEmailName] = useState('');
  const [gateEmailPhone, setGateEmailPhone] = useState('');
  const [gateBusy, setGateBusy] = useState(false);

  // Announcement bar cycle + dismiss for today
  const [annDismissed, setAnnDismissed] = useState(() => {
    try {
      return localStorage.getItem('aura_ann_dismissed') === new Date().toISOString().slice(0, 10);
    } catch {
      return false;
    }
  });
  const [annIdx, setAnnIdx] = useState(0);
  const activeAnnouncements = useMemo(() => (siteConfig?.announcements || []).filter((a) => a.isActive), [siteConfig]);

  useEffect(() => {
    if (activeAnnouncements.length <= 1) return;
    const id = setInterval(() => setAnnIdx((i) => (i + 1) % activeAnnouncements.length), 5000);
    return () => clearInterval(id);
  }, [activeAnnouncements.length]);

  // Sticky header shrink + back-to-top scroll progress
  const [scrolled, setScrolled] = useState(false);
  const [scrollPct, setScrollPct] = useState(0);
  useEffect(() => {
    const onScroll = () => {
      setScrolled(window.scrollY > 36);
      const max = document.documentElement.scrollHeight - window.innerHeight;
      setScrollPct(max > 0 ? Math.min(100, Math.round((window.scrollY / max) * 100)) : 0);
    };
    window.addEventListener('scroll', onScroll, { passive: true });
    return () => window.removeEventListener('scroll', onScroll);
  }, []);

  // Mega menu hover with 150ms delay
  const [megaOpen, setMegaOpen] = useState(false);
  const megaTimerRef = useRef<NodeJS.Timeout | null>(null);
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [waMenuOpen, setWaMenuOpen] = useState(false);
  const [chatOpen, setChatOpen] = useState(false);

  // Search overlay
  const [searchQuery, setSearchQuery] = useState('');
  const searchInputRef = useRef<HTMLInputElement | null>(null);
  const [listeningVoice, setListeningVoice] = useState(false);
  const searchResults = useMemo(() => (searchQuery.trim() ? fuzzyMatchProducts(products, searchQuery) : []), [products, searchQuery]);

  useEffect(() => {
    if (searchOpen) {
      setTimeout(() => searchInputRef.current?.focus(), 80);
    }
  }, [searchOpen]);

  // Cart drawer calculations
  const totalCartItems = cart.reduce((s, i) => s + i.qty, 0);
  const [couponDraft, setCouponDraft] = useState(appliedCoupon);
  const [couponErrorShake, setCouponErrorShake] = useState(false);

  const cartBreakdown = useMemo(() => {
    if (!shippingRule) return null;
    return calculatePriceAndDiscounts({
      lines: cart,
      products,
      flashSales: siteConfig?.flashSales || [],
      combos: siteConfig?.combos || [],
      coupons: siteConfig?.coupons || [],
      couponCode: appliedCoupon,
      customer,
      pointValuePaise: 100,
      shippingRule,
      pincode: deliveryPincode.length === 6 ? deliveryPincode : '625001',
    });
  }, [cart, products, siteConfig, appliedCoupon, customer, shippingRule, deliveryPincode]);

  const handleApplyCoupon = (e: React.FormEvent) => {
    e.preventDefault();
    if (!shippingRule) return;
    const test = calculatePriceAndDiscounts({
      lines: cart,
      products,
      flashSales: siteConfig?.flashSales || [],
      combos: siteConfig?.combos || [],
      coupons: siteConfig?.coupons || [],
      couponCode: couponDraft,
      customer,
      pointValuePaise: 100,
      shippingRule,
      pincode: deliveryPincode.length === 6 ? deliveryPincode : '625001',
    });
    if (test.couponError) {
      setCouponErrorShake(true);
      setTimeout(() => setCouponErrorShake(false), 500);
      pushToast('error', test.couponError);
      return;
    }
    setAppliedCoupon(couponDraft.trim().toUpperCase());
    pushToast('success', `Coupon ${couponDraft.trim().toUpperCase()} applied!`);
  };

  // Cookie consent slim bar
  const [cookieAccepted, setCookieAccepted] = useState(() => {
    try {
      return localStorage.getItem('aura_cookie_ok') === '1';
    } catch {
      return false;
    }
  });

  // Offer Popup after 12s dwell (never on checkout/cart)
  const [offerPopupOpen, setOfferPopupOpen] = useState(false);
  const [popupBurst, setPopupBurst] = useState(false);
  useEffect(() => {
    if (currentPath.startsWith('/checkout') || currentPath.startsWith('/admin') || currentPath.startsWith('/wholesale')) return;
    if (typeof window !== 'undefined' && window.location.search.includes('autostart=1')) return;
    const seen = localStorage.getItem('aura_popup_seen_at');
    if (seen && Date.now() - Number(seen) < 7 * 86400000) return;
    const activePop = siteConfig?.popups.find((p) => p.isActive);
    if (!activePop) return;

    const timer = setTimeout(() => {
      setOfferPopupOpen(true);
      localStorage.setItem('aura_popup_seen_at', String(Date.now()));
    }, 12000);
    return () => clearTimeout(timer);
  }, [currentPath, siteConfig]);

  // Quick View selected variant
  const [qvVariantId, setQvVariantId] = useState('');
  useEffect(() => {
    if (quickViewProduct) {
      setQvVariantId(quickViewProduct.variants[0]?.id || '');
    }
  }, [quickViewProduct]);

  const handleVoiceSearch = () => {
    const SpeechRec = (window as unknown as { SpeechRecognition?: new () => unknown; webkitSpeechRecognition?: new () => unknown }).SpeechRecognition ||
      (window as unknown as { webkitSpeechRecognition?: new () => unknown }).webkitSpeechRecognition;
    if (!SpeechRec) {
      pushToast('info', lang === 'ta' ? 'தமிழ் குரல் தேடல் இந்த உலாவியில் ஆதரிக்கப்படவில்லை—தட்டச்சு செய்யவும்.' : 'Voice search unavailable in this browser—try typing "kadalai" or "groundnut".');
      return;
    }
    try {
      const rec = new SpeechRec() as { lang: string; onresult: (e: { results: ArrayLike<ArrayLike<{ transcript: string }>> }) => void; onend: () => void; start: () => void };
      rec.lang = lang === 'ta' ? 'ta-IN' : 'en-IN';
      setListeningVoice(true);
      rec.onresult = (e) => {
        const text = e.results[0]?.[0]?.transcript || '';
        setSearchQuery(text);
      };
      rec.onend = () => setListeningVoice(false);
      rec.start();
    } catch {
      setListeningVoice(false);
    }
  };

  const freeLimit = shippingRule?.freeAbovePaise || 149900;
  const freeProgressPct = cartBreakdown ? Math.min(100, Math.round(((freeLimit - cartBreakdown.freeDeliveryRemainingPaise) / freeLimit) * 100)) : 0;

  return (
    <div className="min-h-screen flex flex-col bg-[#FFF6DE] text-[#1D1B16] paper-grain pb-16 md:pb-0">
      {/* Offline Banner */}
      {!isOnline && (
        <div className="bg-[#C7402D] text-[#FFF6DE] text-xs font-semibold py-2 px-4 flex items-center justify-center gap-2 z-50">
          <WifiOff className="w-4 h-4" />
          <span>{t.offlineBanner}</span>
        </div>
      )}

      {/* 1. Announcement Bar (40px, Forest Green) */}
      {!annDismissed && activeAnnouncements.length > 0 && (
        <div className="h-[40px] bg-[#1F4D36] text-[#FFF6DE] px-4 flex items-center justify-between text-xs font-medium relative z-30">
          <div className="w-6" />
          <button
            type="button"
            onClick={() => navigate(activeAnnouncements[annIdx % activeAnnouncements.length].link)}
            className="truncate max-w-[82vw] text-center hover:underline cursor-pointer"
          >
            {lang === 'ta'
              ? activeAnnouncements[annIdx % activeAnnouncements.length].textTa
              : activeAnnouncements[annIdx % activeAnnouncements.length].textEn}
          </button>
          <button
            type="button"
            onClick={() => {
              setAnnDismissed(true);
              localStorage.setItem('aura_ann_dismissed', new Date().toISOString().slice(0, 10));
            }}
            aria-label="Dismiss announcement"
            className="w-7 h-7 rounded-full hover:bg-white/10 flex items-center justify-center cursor-pointer shrink-0"
          >
            <X className="w-3.5 h-3.5" />
          </button>
        </div>
      )}

      {/* 2. Sticky Header (80px -> 64px on scroll) */}
      <header
        className={`sticky top-0 z-30 bg-[#FFF6DE]/95 backdrop-blur-md border-b-2 border-[#1D1B16]/15 transition-all duration-200 ${
          scrolled ? 'h-[60px] md:h-[66px] shadow-sm' : 'h-[60px] md:h-[82px]'
        }`}
        onMouseLeave={() => {
          if (megaTimerRef.current) clearTimeout(megaTimerRef.current);
          setMegaOpen(false);
        }}
      >
        <div className="max-w-[1280px] mx-auto h-full px-2 sm:px-4 md:px-8 flex items-center justify-between gap-1 sm:gap-2 md:gap-4">
          {/* Mobile menu button + Brand Logo */}
          <div className="flex items-center gap-1 sm:gap-2 shrink-0 min-w-0">
            <button
              type="button"
              onClick={() => setMobileMenuOpen(true)}
              aria-label="Open menu"
              className="md:hidden w-8 h-8 rounded-full hover:bg-[#F2E2B8] flex items-center justify-center cursor-pointer shrink-0"
            >
              <Menu className="w-5 h-5" />
            </button>
            <a
              href="/"
              onClick={(e) => {
                e.preventDefault();
                navigate('/');
              }}
              className="flex items-center gap-1 sm:gap-2 whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#E3A21A] rounded-xl group"
            >
              <span className="w-7 h-7 sm:w-9 sm:h-9 rounded-xl bg-[#1F4D36] border-2 border-[#1D1B16] shadow-[2px_2px_0_#1D1B16] flex items-center justify-center group-hover:-rotate-6 transition-transform shrink-0">
                <svg width="16" height="16" viewBox="0 0 40 40" fill="none" aria-hidden="true" className="sm:w-[18px] sm:h-[18px]">
                  <path d="M20 5C20 5 10 17 10 25C10 30.52 14.48 35 20 35C25.52 35 30 30.52 30 25C30 17 20 5 20 5Z" fill="#E3A21A" />
                </svg>
              </span>
              <span className="font-display text-[14px] sm:text-lg md:text-xl font-bold tracking-tight text-[#1D1B16]">
                {lang === 'ta' ? 'ஆரா செக்கு' : 'Aura Chekku'}
              </span>
            </a>
          </div>

          {/* Desktop Navigation — Brets-inspired Tactile Capsule Bar */}
          <nav
            className="hidden md:flex items-center rounded-2xl bg-white border-2 border-[#1D1B16] shadow-[3px_3px_0_#1D1B16] divide-x divide-[#1D1B16]/15 overflow-hidden text-xs lg:text-sm font-semibold text-[#1D1B16]"
            aria-label="Primary"
          >
            <div
              onMouseEnter={() => {
                megaTimerRef.current = setTimeout(() => setMegaOpen(true), 150);
              }}
            >
              <button
                type="button"
                onClick={() => navigate('/shop')}
                className={`px-3.5 lg:px-4 py-2 hover:bg-[#FFF6DE] whitespace-nowrap shrink-0 cursor-pointer flex items-center gap-1.5 transition-colors ${
                  currentPath.startsWith('/shop') ? 'bg-[#E3A21A] text-[#1D1B16] font-bold' : ''
                }`}
              >
                <span>{t.navShop}</span>
                <span className="px-1.5 py-0.5 rounded bg-[#E3A21A] border border-[#1D1B16] text-[10px] font-punch font-extrabold uppercase leading-none text-[#1D1B16]">
                  9 Items
                </span>
              </button>
            </div>
            {[
              { label: t.navOffers, path: '/offers' },
              { label: t.navProcess, path: '/our-process' },
              { label: t.navWholesale, path: '/wholesale' },
              { label: t.navBlog, path: '/blog' },
            ].map((item) => (
              <a
                key={item.path}
                href={item.path}
                onClick={(e) => {
                  e.preventDefault();
                  navigate(item.path);
                }}
                className={`px-3 lg:px-3.5 py-2 hover:bg-[#FFF6DE] whitespace-nowrap shrink-0 transition-colors ${
                  currentPath === item.path ? 'bg-[#1F4D36] text-[#FFF6DE] font-bold' : ''
                }`}
              >
                {item.label}
              </a>
            ))}
          </nav>

          {/* Right Action Controls — Zero Overflow at 320px..1280px */}
          <div className="flex items-center gap-1.5 sm:gap-2 shrink-0">
            <button
              type="button"
              onClick={() => setSearchOpen(true)}
              aria-label="Search oils"
              className="w-8 h-8 sm:w-9 sm:h-9 rounded-full bg-white border-2 border-[#1D1B16]/25 hover:border-[#1D1B16] hover:bg-[#F2E2B8] flex items-center justify-center cursor-pointer transition-colors shrink-0"
            >
              <Search className="w-3.5 h-3.5 sm:w-4 sm:h-4" />
            </button>

            {/* EN / தமிழ் Switch (Desktop lg+ in top header; on mobile/tablet it sits in the sub-bar so User & Cart never clip) */}
            <button
              type="button"
              onClick={() => setLang(lang === 'en' ? 'ta' : 'en')}
              aria-label="Switch language between English and Tamil"
              className="hidden lg:flex min-h-[38px] px-3 rounded-full bg-white border-2 border-[#1D1B16] text-xs font-bold items-center gap-1 hover:bg-[#F2E2B8] cursor-pointer whitespace-nowrap shrink-0"
            >
              <span className={lang === 'en' ? 'text-[#1F4D36]' : 'text-[#4B2E1A]/50'}>EN</span>
              <span className="text-[#4B2E1A]/30">/</span>
              <span className={lang === 'ta' ? 'text-[#1F4D36]' : 'text-[#4B2E1A]/50'}>தமிழ்</span>
            </button>

            {customer ? (
              <button
                type="button"
                onClick={() => navigate('/account')}
                aria-label="My Orders and Account"
                className="inline-flex min-h-[34px] sm:min-h-[38px] px-2 sm:px-3 rounded-full bg-white border-2 border-[#1D1B16] shadow-[2px_2px_0_#1D1B16] hover:bg-[#DDEBCB] items-center gap-1.5 text-[11px] sm:text-xs font-bold text-[#1D1B16] cursor-pointer whitespace-nowrap shrink-0"
              >
                {customer.photoURL ? (
                  <img src={customer.photoURL} alt={customer.name} className="w-4 h-4 sm:w-5 sm:h-5 rounded-full object-cover shrink-0" referrerPolicy="no-referrer" />
                ) : (
                  <span className="w-4 h-4 sm:w-5 sm:h-5 rounded-full bg-[#C7402D] text-[#FFF6DE] text-[10px] font-extrabold flex items-center justify-center shrink-0">
                    {(customer.name || 'A').charAt(0).toUpperCase()}
                  </span>
                )}
                <span className="max-w-[68px] sm:max-w-[92px] truncate">{customer.name.split(' ')[0]}</span>
                <span className="px-1.5 py-0.5 rounded-full bg-[#1F4D36] text-[#FFF6DE] text-[10px] font-bold">
                  {customerOrders.length}
                </span>
              </button>
            ) : (
              <button
                type="button"
                onClick={() => setLoginGateOpen(true)}
                aria-label="Sign in to Aura Chekku"
                className="inline-flex min-h-[34px] sm:min-h-[38px] px-2.5 sm:px-3.5 justify-center rounded-full bg-white border-2 border-[#1D1B16] shadow-[2px_2px_0_#1D1B16] hover:bg-[#F2E2B8] items-center gap-1.5 text-[11px] sm:text-xs font-bold text-[#1D1B16] cursor-pointer whitespace-nowrap shrink-0"
              >
                <User className="w-3.5 h-3.5 text-[#1F4D36] shrink-0" />
                <span>{lang === 'ta' ? 'உள்நுழைக' : 'Sign In'}</span>
              </button>
            )}

            <button
              type="button"
              onClick={() => navigate('/admin')}
              className="hidden lg:inline-flex min-h-[38px] px-3 rounded-full bg-[#1F4D36]/12 text-[#1F4D36] text-xs font-bold items-center hover:bg-[#1F4D36] hover:text-[#FFF6DE] transition-colors cursor-pointer whitespace-nowrap"
            >
              {t.navAdmin}
            </button>

            {/* Sticky Cart Button with Tactile Shadow & Bouncing Badge */}
            <button
              type="button"
              onClick={() => setCartDrawerOpen(true)}
              aria-label={`Open cart with ${totalCartItems} items`}
              className="min-h-[34px] sm:min-h-[40px] px-2.5 sm:px-3.5 rounded-xl sm:rounded-2xl bg-[#E3A21A] text-[#1D1B16] font-punch font-extrabold text-xs sm:text-sm border-2 border-[#1D1B16] shadow-[2px_2px_0_#1D1B16] sm:shadow-[3px_3px_0_#1D1B16] hover:bg-[#f0b128] active:translate-y-0.5 active:shadow-[1px_1px_0_#1D1B16] transition-all flex items-center gap-1.5 cursor-pointer whitespace-nowrap shrink-0"
            >
              <ShoppingBag className="w-3.5 h-3.5 sm:w-4 sm:h-4 shrink-0" />
              <span className="hidden md:inline">{t.cart}</span>
              <motion.span
                key={totalCartItems}
                initial={{ scale: 0.7 }}
                animate={{ scale: 1 }}
                transition={MOTION_TOKENS.tactileSpring}
                className="min-w-[18px] sm:min-w-[20px] h-[18px] sm:h-[20px] px-1 rounded-full bg-[#1F4D36] text-[#FFF6DE] text-[10px] sm:text-xs font-bold flex items-center justify-center tabular-nums"
              >
                {totalCartItems}
              </motion.span>
            </button>
          </div>
        </div>

        {/* Mega Menu (Desktop) */}
        <AnimatePresence>
          {megaOpen && (
            <motion.div
              initial={{ opacity: 0, y: -8 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: -8 }}
              transition={{ duration: 0.22 }}
              className="hidden md:block absolute left-0 right-0 top-full bg-[#FFF6DE] border-b border-[#4B2E1A]/20 elevation-2 py-6 px-8"
            >
              <div className="max-w-[1280px] mx-auto grid grid-cols-4 gap-6">
                <div>
                  <h4 className="text-xs font-bold uppercase tracking-wider text-[#4B2E1A]/70 mb-3">Shop by Oil</h4>
                  <div className="grid grid-cols-2 gap-2.5">
                    {products.slice(0, 4).map((p) => (
                      <button
                        key={p.id}
                        type="button"
                        onClick={() => {
                          setMegaOpen(false);
                          navigate(`/product/${p.slug}`);
                        }}
                        className="flex items-center gap-2 p-2 rounded-xl bg-white hover:bg-[#F2E2B8]/60 text-left cursor-pointer"
                      >
                        <img src={p.images[0]} alt={p.nameEn} className="w-10 h-10 rounded-lg object-cover shrink-0" />
                        <span className="text-xs font-semibold line-clamp-2">{lang === 'ta' ? p.nameTa : p.nameEn}</span>
                      </button>
                    ))}
                  </div>
                </div>
                <div>
                  <h4 className="text-xs font-bold uppercase tracking-wider text-[#4B2E1A]/70 mb-3">Shop by Range</h4>
                  <ul className="space-y-2 text-sm">
                    {[
                      { label: '01 · Chekku Oils', path: '/shop?use=chekku_oils' },
                      { label: '02 · Sprouted Kali & Malt', path: '/shop?use=sprouted_mixes' },
                      { label: '03 · Herbal Jaggery & Health Mix', path: '/shop?use=pantry' },
                      { label: 'All 9 Brochure Products', path: '/shop' },
                    ].map((u) => (
                      <li key={u.path}>
                        <button
                          type="button"
                          onClick={() => {
                            setMegaOpen(false);
                            navigate(u.path);
                          }}
                          className="hover:text-[#1F4D36] hover:underline cursor-pointer"
                        >
                          {u.label}
                        </button>
                      </li>
                    ))}
                  </ul>
                </div>
                <div className="rounded-2xl bg-[#1F4D36] text-[#FFF6DE] p-4 flex flex-col justify-between">
                  <div>
                    <span className="text-xs font-bold text-[#E3A21A]">WEEKEND OFFER</span>
                    <p className="font-display text-lg font-bold mt-1">Use code AURA10 for 10% OFF</p>
                  </div>
                  <Button
                    size="sm"
                    onClick={() => {
                      setMegaOpen(false);
                      navigate('/offers');
                    }}
                    className="mt-3 self-start"
                  >
                    View all offers
                  </Button>
                </div>
                <div>
                  <h4 className="text-xs font-bold uppercase tracking-wider text-[#4B2E1A]/70 mb-3">Quick Links</h4>
                  <ul className="space-y-2 text-sm">
                    {[
                      { label: 'Track Order', path: '/track' },
                      { label: 'Aura Drops Loyalty', path: '/aura-drops' },
                      { label: 'Wholesale & Hotels', path: '/wholesale' },
                    ].map((l) => (
                      <li key={l.path}>
                        <button
                          type="button"
                          onClick={() => {
                            setMegaOpen(false);
                            navigate(l.path);
                          }}
                          className="hover:text-[#1F4D36] hover:underline cursor-pointer"
                        >
                          {l.label}
                        </button>
                      </li>
                    ))}
                  </ul>
                </div>
              </div>
            </motion.div>
          )}
        </AnimatePresence>
      </header>

      {/* 100x Visible Mobile User & Cart Quick Column Bar (<768px) */}
      <div className="md:hidden bg-[#FFF6DE] border-b-2 border-[#1D1B16]/20 px-2.5 py-2 grid grid-cols-2 gap-2">
        {/* Left Column: User Profile & Orders */}
        <button
          type="button"
          onClick={() => (customer ? navigate('/account') : setLoginGateOpen(true))}
          className="min-h-[42px] px-2.5 py-1.5 rounded-xl bg-white border-2 border-[#1D1B16] shadow-[2px_2px_0_#1D1B16] flex items-center justify-between gap-2 text-left cursor-pointer active:translate-y-0.5 transition"
        >
          <div className="flex items-center gap-2 min-w-0">
            {customer?.photoURL ? (
              <img src={customer.photoURL} alt={customer.name} className="w-6 h-6 rounded-full object-cover shrink-0" referrerPolicy="no-referrer" />
            ) : (
              <span className="w-6 h-6 rounded-full bg-[#1F4D36] text-[#FFF6DE] text-xs font-extrabold flex items-center justify-center shrink-0">
                {customer ? (customer.name || 'A').charAt(0).toUpperCase() : <User className="w-3.5 h-3.5" />}
              </span>
            )}
            <div className="min-w-0">
              <div className="text-[11px] font-extrabold text-[#1D1B16] truncate leading-tight">
                {customer ? customer.name : lang === 'ta' ? 'உள்நுழைக / பதிவு' : 'Sign In / Account'}
              </div>
              <div className="text-[10px] text-[#4B2E1A]/80 truncate leading-tight">
                {customer ? `Orders (${customerOrders.length}) · ${customer.auraPoints} Drops` : 'Phone SMS · Email · Google'}
              </div>
            </div>
          </div>
          <span className="px-1.5 py-0.5 rounded-md bg-[#DDEBCB] text-[#1F4D36] text-[10px] font-extrabold shrink-0">
            {customer ? `Orders (${customerOrders.length})` : 'Login →'}
          </span>
        </button>

        {/* Right Column: Live Cart & Retail Rate Total */}
        <button
          type="button"
          onClick={() => setCartDrawerOpen(true)}
          className="min-h-[42px] px-2.5 py-1.5 rounded-xl bg-[#E3A21A] border-2 border-[#1D1B16] shadow-[2px_2px_0_#1D1B16] flex items-center justify-between gap-2 text-left cursor-pointer active:translate-y-0.5 transition"
        >
          <div className="flex items-center gap-2 min-w-0">
            <span className="w-6 h-6 rounded-full bg-[#1F4D36] text-[#FFF6DE] flex items-center justify-center shrink-0">
              <ShoppingBag className="w-3.5 h-3.5" />
            </span>
            <div className="min-w-0">
              <div className="text-[11px] font-extrabold text-[#1D1B16] truncate leading-tight">
                {t.cart} ({totalCartItems} {totalCartItems === 1 ? 'item' : 'items'})
              </div>
              <div className="text-[10px] font-bold text-[#1D1B16]/85 truncate leading-tight tabular-nums">
                {totalCartItems > 0 && cartBreakdown
                  ? `Retail Total: ${formatINR(cartBreakdown.totalPaise)}`
                  : 'Retail Rates · Free Madurai'}
              </div>
            </div>
          </div>
          <span className="px-2 py-0.5 rounded-md bg-[#1F4D36] text-[#FFF6DE] text-[10px] font-extrabold tabular-nums shrink-0">
            {totalCartItems > 0 && cartBreakdown ? formatINR(cartBreakdown.totalPaise) : 'Open →'}
          </span>
        </button>
      </div>

      {/* Mobile Quick Delivery, Language & Category Scroller Strip (<768px) */}
      {!currentPath.startsWith('/checkout') && (
        <div className="md:hidden bg-[#F8F1DF] border-b border-[#1D1B16]/15 px-3 py-1.5 flex items-center gap-1.5 overflow-x-auto no-scrollbar">
          <button
            type="button"
            onClick={() => setLang(lang === 'en' ? 'ta' : 'en')}
            className="shrink-0 inline-flex items-center gap-1 px-2.5 py-1 rounded-full bg-white text-[#1D1B16] border border-[#1D1B16] text-[11px] font-extrabold cursor-pointer"
          >
            <span>{lang === 'en' ? 'EN / தமிழ்' : 'தமிழ் / EN'}</span>
          </button>

          <button
            type="button"
            onClick={() => (customer ? navigate('/account') : setLoginGateOpen(true))}
            className={`shrink-0 inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-[11px] font-bold border transition cursor-pointer ${
              isMaduraiPincode(deliveryPincode)
                ? 'bg-[#DDEBCB] text-[#1F4D36] border-[#1F4D36]/35'
                : 'bg-[#FFF6DE] text-[#4B2E1A] border-[#4B2E1A]/25'
            }`}
          >
            <span className="w-1.5 h-1.5 rounded-full bg-[#1F4D36]" />
            <span>
              {isMaduraiPincode(deliveryPincode)
                ? `Madurai ${deliveryPincode || '625001'} · FREE`
                : `Pin ${deliveryPincode} · Delhivery`}
            </span>
          </button>

          {[
            { label: lang === 'ta' ? 'அனைத்தும் (9)' : 'All 9', path: '/shop' },
            { label: lang === 'ta' ? 'மரச்செக்கு எண்ணெய்' : 'Chekku Oils', path: '/shop?use=chekku_oils' },
            { label: lang === 'ta' ? 'களி & மாவு' : 'Kali Mixes', path: '/shop?use=sprouted_mixes' },
            { label: lang === 'ta' ? 'நாட்டு சர்க்கரை' : 'Jaggery & Malt', path: '/shop?use=pantry_sweets' },
            { label: lang === 'ta' ? 'சலுகைகள்' : 'Offers', path: '/offers' },
          ].map((pill) => (
            <button
              key={pill.path}
              type="button"
              onClick={() => navigate(pill.path)}
              className="shrink-0 px-2.5 py-1 rounded-full bg-white text-[#1D1B16] border border-[#1D1B16]/20 text-[11px] font-semibold hover:bg-[#E3A21A]/25 cursor-pointer"
            >
              {pill.label}
            </button>
          ))}
        </div>
      )}

      {/* Main Content */}
      <main className="flex-1">{children}</main>

      {/* Footer */}
      <WavyDivider fill="#4B2E1A" />
      <footer className="bg-[#4B2E1A] text-[#FFF6DE] pt-8 pb-28 md:pb-10 px-4 md:px-8">
        <div className="max-w-[1280px] mx-auto grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-8">
          <div>
            <h3 className="font-display text-2xl font-bold text-[#E3A21A]">{t.brandName}</h3>
            <p className="text-sm text-[#F2E2B8] mt-2">{t.tagline}</p>
            <p className="text-xs text-[#FFF6DE]/75 mt-3 leading-relaxed">
              {settings?.address || '85, E Masi St, Kamarajar Salai, Madurai Main, Madurai, Tamil Nadu 625001'}
            </p>
            <div className="flex flex-wrap gap-3 text-xs text-[#DDEBCB] mt-2 font-semibold">
              <a href={`tel:${(settings?.supportPhone || '+919944163620').replace(/\s+/g, '')}`} className="hover:underline">
                Ph: {settings?.supportPhone || '+91 99441 63620'}
              </a>
              <a
                href={`https://wa.me/${(settings?.supportWhatsapp || '+919943517648').replace(/\D/g, '')}`}
                target="_blank"
                rel="noreferrer"
                className="hover:underline"
              >
                WA: +91 99435 17648
              </a>
            </div>
            <p className="text-xs text-[#DDEBCB] mt-3">{t.footerCourierNote}</p>
          </div>

          <div>
            <h4 className="font-semibold text-sm text-[#E3A21A] mb-3">Shop & Offers</h4>
            <ul className="space-y-2 text-sm text-[#FFF6DE]/85">
              <li><button type="button" onClick={() => navigate('/shop')} className="hover:underline cursor-pointer">All Cold-Pressed Oils</button></li>
              <li><button type="button" onClick={() => navigate('/offers')} className="hover:underline cursor-pointer">Offers & Combos</button></li>
              <li><button type="button" onClick={() => navigate('/aura-drops')} className="hover:underline cursor-pointer">Aura Drops Rewards</button></li>
              <li><button type="button" onClick={() => navigate('/wholesale')} className="hover:underline cursor-pointer">Wholesale & Bulk Tins</button></li>
            </ul>
          </div>

          <div>
            <h4 className="font-semibold text-sm text-[#E3A21A] mb-3">Mill & Support</h4>
            <ul className="space-y-2 text-sm text-[#FFF6DE]/85">
              <li><button type="button" onClick={() => navigate('/about')} className="hover:underline cursor-pointer">About Us</button></li>
              <li><button type="button" onClick={() => navigate('/our-process')} className="hover:underline cursor-pointer">Our Chekku Process</button></li>
              <li><button type="button" onClick={() => navigate('/track')} className="hover:underline cursor-pointer">Track Order</button></li>
              <li><button type="button" onClick={() => navigate('/contact')} className="hover:underline cursor-pointer">Contact & FAQ</button></li>
            </ul>
          </div>

          <div>
            <h4 className="font-semibold text-sm text-[#E3A21A] mb-3">Compliance & App</h4>
            <ul className="space-y-2 text-sm text-[#FFF6DE]/85">
              <li><button type="button" onClick={() => navigate('/policies')} className="hover:underline cursor-pointer">Shipping, Returns & DPDP Privacy</button></li>
              <li><button type="button" onClick={() => navigate('/admin')} className="hover:underline cursor-pointer">Admin Panel</button></li>
            </ul>

            <div className="mt-4 flex flex-wrap gap-2">
              {!isInstalled && isInstallable && (
                <Button size="sm" onClick={install}>
                  <Download className="w-4 h-4" />
                  {t.installApp}
                </Button>
              )}
              {!isInstalled && isIOS && (
                <Button size="sm" onClick={() => setShowIOSGuide(true)}>
                  <Download className="w-4 h-4" />
                  Install on iOS
                </Button>
              )}
              <button
                type="button"
                onClick={() => setReducedMotion(!reducedMotion)}
                className="min-h-[40px] px-3.5 rounded-full border border-[#FFF6DE]/30 text-xs font-medium hover:bg-white/10 cursor-pointer"
              >
                {reducedMotion ? 'Motion: Reduced' : 'Reduce motion'}
              </button>
            </div>
          </div>
        </div>

        <div className="max-w-[1280px] mx-auto mt-8 pt-6 border-t border-[#FFF6DE]/15 flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4 text-xs text-[#FFF6DE]/75">
          <div className="flex flex-wrap items-center gap-4">
            <span className="inline-flex items-center gap-1.5 font-semibold text-[#DDEBCB]">
              <ShieldCheck className="w-4 h-4" /> FSSAI: {settings?.fssaiNumber || '12423008001942'}
            </span>
            <span>GSTIN: {settings?.gstin || '33AABCA9842F1Z5'}</span>
            <span>Direct Mill Ordering · 100% Pure Wood-Pressed</span>
          </div>
          <div className="flex items-center gap-3">
            <button type="button" onClick={() => setLang('en')} className={`cursor-pointer ${lang === 'en' ? 'text-[#E3A21A] font-bold' : ''}`}>English</button>
            <span>·</span>
            <button type="button" onClick={() => setLang('ta')} className={`cursor-pointer ${lang === 'ta' ? 'text-[#E3A21A] font-bold' : ''}`}>தமிழ்</button>
          </div>
        </div>
      </footer>

      {/* Sticky Mobile Mini-Cart Checkout Bar (above bottom nav when cart has items) */}
      {totalCartItems > 0 && !cartDrawerOpen && !currentPath.startsWith('/checkout') && !currentPath.startsWith('/product/') && (
        <div className="md:hidden fixed bottom-[68px] inset-x-3 z-30 rounded-2xl bg-[#1F4D36] text-[#FFF6DE] border-2 border-[#1D1B16] shadow-[3px_3px_0px_#1D1B16] px-3.5 py-2 flex items-center justify-between gap-2">
          <button
            type="button"
            onClick={() => setCartDrawerOpen(true)}
            className="flex items-center gap-2.5 text-left min-w-0 cursor-pointer"
          >
            <span className="w-8 h-8 rounded-xl bg-[#E3A21A] text-[#1D1B16] font-mono-num font-bold text-xs flex items-center justify-center border border-[#1D1B16] shrink-0">
              {totalCartItems}
            </span>
            <div className="min-w-0">
              <div className="font-mono-num font-bold text-sm leading-tight text-[#FFF6DE]">
                {cartBreakdown ? formatINR(cartBreakdown.totalPaise) : ''}
              </div>
              <div className="text-[10px] text-[#DDEBCB] truncate">
                {isMaduraiPincode(deliveryPincode)
                  ? 'Madurai FREE Delivery'
                  : cartBreakdown && cartBreakdown.freeDeliveryRemainingPaise <= 0
                    ? 'FREE Delivery Unlocked'
                    : 'Tap to view cart'}
              </div>
            </div>
          </button>

          <div className="flex items-center gap-1.5 shrink-0">
            <button
              type="button"
              onClick={() => setCartDrawerOpen(true)}
              className="min-h-[36px] px-2.5 rounded-xl bg-white/15 hover:bg-white/25 text-[11px] font-semibold text-[#FFF6DE] cursor-pointer"
            >
              {lang === 'ta' ? 'கூடை' : 'Cart'}
            </button>
            <button
              type="button"
              onClick={() => navigate('/checkout')}
              className="min-h-[36px] px-3.5 rounded-xl bg-[#E3A21A] text-[#1D1B16] font-punch font-extrabold text-xs uppercase border border-[#1D1B16] shadow-[2px_2px_0_#1D1B16] cursor-pointer"
            >
              {lang === 'ta' ? 'வாங்க →' : 'Checkout →'}
            </button>
          </div>
        </div>
      )}

      {/* Mobile Bottom Tab Bar (64px) */}
      <nav
        aria-label="Mobile navigation"
        className="md:hidden fixed bottom-0 inset-x-0 h-[64px] bg-[#FFF6DE]/95 backdrop-blur-md border-t-2 border-[#1D1B16]/15 z-30 grid grid-cols-5 items-center px-1 pb-safe"
      >
        {[
          { label: t.mobileHome, path: '/', icon: Home, badge: 0 },
          { label: t.mobileShop, path: '/shop', icon: ShoppingBag, badge: 0 },
          { label: t.mobileOffers, path: '/offers', icon: Tag, badge: 0 },
          { label: t.mobileOrders, path: '/track', icon: Package, badge: customerOrders.length },
          { label: customer ? customer.name.split(' ')[0] : t.mobileAccount, path: customer ? '/account' : '/login', icon: User, badge: 0 },
        ].map((tab) => {
          const Icon = tab.icon;
          const active = currentPath === tab.path;
          return (
            <button
              key={tab.path}
              type="button"
              onClick={() => navigate(tab.path)}
              className="relative flex flex-col items-center justify-center gap-0.5 h-full cursor-pointer"
            >
              <span
                className={`relative px-3 py-1 rounded-full transition-colors ${
                  active ? 'bg-[#E3A21A] text-[#1D1B16] border border-[#1D1B16]' : 'text-[#4B2E1A]'
                }`}
              >
                <Icon className="w-4 h-4" />
                {tab.badge > 0 && (
                  <span className="absolute -top-1 -right-1 min-w-[15px] h-[15px] px-1 rounded-full bg-[#1F4D36] text-[#FFF6DE] text-[9px] font-bold flex items-center justify-center">
                    {tab.badge}
                  </span>
                )}
              </span>
              <span className={`text-[10px] font-medium truncate max-w-[64px] ${active ? 'text-[#1D1B16] font-bold' : 'text-[#4B2E1A]/80'}`}>
                {tab.label}
              </span>
            </button>
          );
        })}
      </nav>

      {/* Floating WhatsApp & Back-to-Top (dynamically positioned on mobile so it never blocks mini-cart or PDP bar) */}
      <div
        className={`fixed right-3 sm:right-4 z-30 flex flex-col items-end gap-2 transition-all ${
          (totalCartItems > 0 && !cartDrawerOpen && !currentPath.startsWith('/checkout')) || currentPath.startsWith('/product/')
            ? 'bottom-[132px] md:bottom-6'
            : 'bottom-[74px] md:bottom-6'
        }`}
      >
        {scrolled && (
          <button
            type="button"
            onClick={() => window.scrollTo({ top: 0, behavior: reducedMotion ? 'auto' : 'smooth' })}
            aria-label="Back to top"
            className="relative w-9 h-9 sm:w-11 sm:h-11 rounded-full bg-white border border-[#4B2E1A]/25 shadow-md flex items-center justify-center overflow-hidden cursor-pointer"
          >
            <div className="absolute inset-x-0 bottom-0 bg-[#E3A21A]/35" style={{ height: `${scrollPct}%` }} />
            <ArrowUp className="w-4 h-4 relative z-10 text-[#1D1B16]" />
          </button>
        )}

        <button
          type="button"
          onClick={() => {
            setWaMenuOpen(false);
            setChatOpen(true);
          }}
          aria-label="Open Aura Mill Assistant chat"
          className="hidden sm:flex min-h-[44px] px-4 rounded-full bg-[#E3A21A] text-[#1D1B16] border-2 border-[#1F4D36] shadow-lg items-center gap-2 text-xs font-bold hover:bg-[#d19212] transition cursor-pointer"
        >
          <Sparkles className="w-4 h-4" />
          <span>{lang === 'ta' ? 'மில் உதவியாளர்' : 'Ask Mill'}</span>
        </button>

        <div className="relative">
          {waMenuOpen && (
            <div className="absolute bottom-13 right-0 w-56 rounded-2xl bg-white border-2 border-[#1D1B16] elevation-3 p-2 flex flex-col gap-1">
              <button
                type="button"
                onClick={() => {
                  setWaMenuOpen(false);
                  setChatOpen(true);
                }}
                className="min-h-[40px] px-3 rounded-xl hover:bg-[#F2E2B8] flex items-center gap-2 text-xs font-semibold text-[#1F4D36] text-left cursor-pointer"
              >
                <Sparkles className="w-4 h-4" /> {lang === 'ta' ? 'ஆரா AI உதவியாளர்' : 'Ask Mill Assistant'}
              </button>
              <a
                href={`https://wa.me/${(settings?.supportWhatsapp || '+919943517648').replace(/\D/g, '')}?text=Vanakkam%20Aura%20Chekku!`}
                target="_blank"
                rel="noreferrer"
                className="min-h-[40px] px-3 rounded-xl hover:bg-[#DDEBCB] flex items-center gap-2 text-xs font-semibold text-[#1F4D36]"
              >
                <MessageCircle className="w-4 h-4" /> Chat on WhatsApp
              </a>
              <a
                href={`tel:${(settings?.supportPhone || '+919944163620').replace(/\s+/g, '')}`}
                className="min-h-[40px] px-3 rounded-xl hover:bg-[#F2E2B8] flex items-center gap-2 text-xs font-semibold text-[#1D1B16]"
              >
                <Phone className="w-4 h-4" /> Call Mill ({settings?.supportPhone || '+91 99441 63620'})
              </a>
              <button
                type="button"
                onClick={() => {
                  setWaMenuOpen(false);
                  navigate('/track');
                }}
                className="min-h-[40px] px-3 rounded-xl hover:bg-[#F2E2B8] flex items-center gap-2 text-xs font-semibold text-[#1D1B16] text-left cursor-pointer"
              >
                <Package className="w-4 h-4" /> Check My Order
              </button>
            </div>
          )}
          <button
            type="button"
            onClick={() => setWaMenuOpen((v) => !v)}
            aria-label="WhatsApp and help menu"
            className="w-11 h-11 sm:w-13 sm:h-13 rounded-full bg-[#1F4D36] text-[#FFF6DE] border-2 border-[#E3A21A] shadow-lg flex items-center justify-center hover:scale-105 transition cursor-pointer"
          >
            <MessageCircle className="w-5 h-5 sm:w-6 sm:h-6" />
          </button>
        </div>
      </div>

      {/* Mobile Full-Screen Slide Drawer */}
      <Drawer open={mobileMenuOpen} onClose={() => setMobileMenuOpen(false)} title={t.brandName} side="left" widthClass="w-full max-w-xs">
        <nav className="flex flex-col gap-2">
          {[
            { label: t.mobileHome, path: '/' },
            { label: t.navShop, path: '/shop' },
            { label: t.navOffers, path: '/offers' },
            { label: t.navProcess, path: '/our-process' },
            { label: t.navWholesale, path: '/wholesale' },
            { label: t.navBlog, path: '/blog' },
            { label: t.navTrack, path: '/track' },
            { label: 'Aura Drops Loyalty', path: '/aura-drops' },
            { label: t.navAdmin, path: '/admin' },
          ].map((item, idx) => (
            <motion.button
              key={item.path}
              type="button"
              initial={{ opacity: 0, x: -12 }}
              animate={{ opacity: 1, x: 0 }}
              transition={{ delay: reducedMotion ? 0 : idx * 0.04 }}
              onClick={() => {
                setMobileMenuOpen(false);
                navigate(item.path);
              }}
              className="min-h-[46px] px-4 rounded-2xl text-left font-semibold text-[#1D1B16] hover:bg-[#F2E2B8] cursor-pointer"
            >
              {item.label}
            </motion.button>
          ))}
        </nav>
      </Drawer>

      {/* Search Overlay */}
      <Modal open={searchOpen} onClose={() => setSearchOpen(false)} title={lang === 'ta' ? 'எண்ணெய் தேடுக' : 'Search Aura Oils'} maxWidth="max-w-2xl">
        <div className="flex flex-col gap-4">
          <div className="flex items-center gap-2">
            <div className="relative flex-1">
              <Search className="w-4 h-4 absolute left-4 top-1/2 -translate-y-1/2 text-[#4B2E1A]/60" />
              <input
                ref={searchInputRef}
                type="search"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder={t.searchPlaceholder}
                aria-label="Search products"
                className="min-h-[48px] w-full pl-11 pr-4 rounded-full bg-white border border-[#4B2E1A]/25 text-sm focus:outline-none focus:ring-2 focus:ring-[#E3A21A]"
              />
            </div>
            <button
              type="button"
              onClick={handleVoiceSearch}
              aria-label="Tamil or English voice search"
              className={`w-12 h-12 rounded-full border border-[#4B2E1A]/20 flex items-center justify-center cursor-pointer ${
                listeningVoice ? 'bg-[#C7402D] text-white' : 'bg-white text-[#1F4D36] hover:bg-[#F2E2B8]'
              }`}
            >
              <Mic className="w-5 h-5" />
            </button>
          </div>

          {!searchQuery.trim() ? (
            <div className="space-y-3">
              <p className="text-xs font-bold uppercase text-[#4B2E1A]/70">Trending Searches</p>
              <div className="flex flex-wrap gap-2">
                {['Coconut Oil', 'Groundnut Oil', 'Gingelly', 'Ulundhu Kali', 'Ragi Malt', 'Jaggery', 'Health Mix'].map((term) => (
                  <button
                    key={term}
                    type="button"
                    onClick={() => setSearchQuery(term)}
                    className="min-h-[38px] px-4 rounded-full bg-white border border-[#4B2E1A]/20 text-xs font-semibold hover:bg-[#E3A21A] cursor-pointer"
                  >
                    {term}
                  </button>
                ))}
              </div>
            </div>
          ) : searchResults.length === 0 ? (
            <div className="flex flex-col items-center text-center py-6 gap-3">
              <OilDropMascot expression="thinking" size={88} />
              <p className="text-sm font-medium text-[#1D1B16]">{t.noSearchResults}</p>
              <a
                href={`https://wa.me/${(settings?.supportWhatsapp || '+919943517648').replace(/\D/g, '')}`}
                target="_blank"
                rel="noreferrer"
                className="min-h-[44px] px-5 rounded-full bg-[#1F4D36] text-[#FFF6DE] text-sm font-semibold inline-flex items-center gap-2"
              >
                <MessageCircle className="w-4 h-4" />
                {t.whatsappUs}
              </a>
            </div>
          ) : (
            <div className="space-y-2 max-h-80 overflow-y-auto">
              {searchResults.map((p) => {
                const v = p.variants[0];
                return (
                  <button
                    key={p.id}
                    type="button"
                    onClick={() => {
                      setSearchOpen(false);
                      navigate(`/product/${p.slug}`);
                    }}
                    className="w-full p-3 rounded-2xl bg-white hover:bg-[#F2E2B8]/50 border border-[#4B2E1A]/10 flex items-center gap-3 text-left cursor-pointer"
                  >
                    <img src={p.images[0]} alt={p.nameEn} className="w-14 h-14 rounded-xl object-cover shrink-0" />
                    <div className="flex-1 min-w-0">
                      <div className="font-semibold text-sm truncate">{lang === 'ta' ? p.nameTa : p.nameEn}</div>
                      <div className="text-xs text-[#4B2E1A]/75">{v.sizeLabel} · {formatINR(v.pricePaise)}</div>
                    </div>
                  </button>
                );
              })}
            </div>
          )}
        </div>
      </Modal>

      {/* Cart Drawer (420px right) */}
      <Drawer open={cartDrawerOpen} onClose={() => setCartDrawerOpen(false)} title={`${t.cart} (${totalCartItems})`} side="right">
        {cart.length === 0 ? (
          <div className="flex flex-col items-center text-center py-10 gap-3">
            <OilDropMascot expression="happy" size={110} />
            <h3 className="font-display text-xl font-bold">{t.emptyCartTitle}</h3>
            <p className="text-sm text-[#4B2E1A]/80 max-w-xs">{t.emptyCartDesc}</p>
            <Button
              className="mt-2"
              onClick={() => {
                setCartDrawerOpen(false);
                navigate('/shop');
              }}
            >
              {t.shopNow}
            </Button>
          </div>
        ) : (
          <div className="flex flex-col h-full gap-4">
            {/* Live Pincode & Madurai FREE vs Delhivery Rate Calculator */}
            {cartBreakdown && (
              <div className="rounded-2xl bg-white p-3.5 border border-[#4B2E1A]/15 space-y-2.5">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-xs font-bold text-[#1D1B16]">Delivery Pincode &amp; Rate</span>
                  <div className="flex items-center gap-1">
                    {[
                      { pin: '625001', label: 'Madurai (FREE)' },
                      { pin: '600001', label: 'Chennai' },
                      { pin: '560001', label: 'BLR' },
                    ].map((preset) => (
                      <button
                        key={preset.pin}
                        type="button"
                        onClick={() => setDeliveryPincode(preset.pin)}
                        className={`px-2 py-0.5 rounded-full text-[10px] font-bold cursor-pointer border ${
                          deliveryPincode === preset.pin
                            ? 'bg-[#1F4D36] text-[#FFF6DE] border-[#1F4D36]'
                            : 'bg-[#FFF6DE] text-[#4B2E1A] border-[#4B2E1A]/20'
                        }`}
                      >
                        {preset.label}
                      </button>
                    ))}
                  </div>
                </div>
                <div className="flex items-center gap-2">
                  <input
                    type="text"
                    maxLength={6}
                    value={deliveryPincode}
                    onChange={(e) => setDeliveryPincode(e.target.value)}
                    placeholder="Enter 6-digit pincode (e.g. 625001)"
                    aria-label="Delivery pincode"
                    className="w-28 min-h-[34px] px-3 rounded-xl bg-[#FFF6DE] border border-[#4B2E1A]/25 font-mono text-xs font-bold"
                  />
                  <div className="flex-1 text-xs">
                    {isMaduraiPincode(deliveryPincode) ? (
                      <span className="inline-flex items-center gap-1 font-bold text-[#1F4D36]">
                        <Check className="w-3.5 h-3.5" /> Inside Madurai ({deliveryPincode}) — FREE Delivery (₹0 · 1 Day)
                      </span>
                    ) : (
                      <span className="font-semibold text-[#4B2E1A]">
                        Outside Madurai · Delhivery Surface:{' '}
                        <strong className="text-[#1F4D36]">
                          {cartBreakdown.shippingPaise === 0 ? 'FREE' : formatINR(cartBreakdown.shippingPaise)}
                        </strong>{' '}
                        <span className="text-[10px] text-[#4B2E1A]/70">({cartBreakdown.billableWeightGrams || 500}g)</span>
                      </span>
                    )}
                  </div>
                </div>
                {!isMaduraiPincode(deliveryPincode) && (
                  <div>
                    <p className="text-[11px] font-semibold text-[#1F4D36] mb-1.5">
                      {cartBreakdown.freeDeliveryRemainingPaise === 0
                        ? t.freeDeliveryUnlocked
                        : t.freeDeliveryProgress.replace('{amount}', formatINR(cartBreakdown.freeDeliveryRemainingPaise))}
                    </p>
                    <div className="h-2 w-full rounded-full bg-[#F2E2B8] overflow-hidden">
                      <div
                        className="h-full bg-[#1F4D36] transition-all duration-300"
                        style={{ width: `${freeProgressPct}%` }}
                      />
                    </div>
                  </div>
                )}
              </div>
            )}

            {/* Line Items */}
            <div className="space-y-3 flex-1">
              {cart.map((line) => {
                const prod = products.find((p) => p.id === line.productId);
                const variant = prod?.variants.find((v) => v.id === line.variantId);
                if (!prod || !variant) return null;
                return (
                  <div key={line.variantId} className="rounded-2xl bg-white p-3 border border-[#4B2E1A]/12 flex gap-3">
                    <img src={getVariantImage(prod, variant)} alt={`${prod.nameEn} ${variant.sizeLabel}`} className="w-16 h-16 rounded-xl object-contain bg-[#F8F1DF] shrink-0" />
                    <div className="flex-1 min-w-0">
                      <div className="flex items-start justify-between gap-2">
                        <h4 className="font-semibold text-sm truncate">{lang === 'ta' ? prod.nameTa : prod.nameEn}</h4>
                        <button
                          type="button"
                          onClick={() => removeFromCart(variant.id)}
                          aria-label={`Remove ${prod.nameEn}`}
                          className="text-xs text-[#C7402D] font-semibold cursor-pointer"
                        >
                          Remove
                        </button>
                      </div>
                      <p className="text-xs text-[#4B2E1A]/75">
                        {variant.sizeLabel} {line.subscribeDays ? `· Every ${line.subscribeDays}d (-5%)` : ''}
                      </p>
                      <div className="mt-2 flex items-center justify-between">
                        <QuantityStepper
                          compact
                          qty={line.qty}
                          maxStock={Math.max(1, variant.onHand - variant.reserved)}
                          onChange={(q) => updateCartQty(variant.id, q)}
                        />
                        <span className="font-bold text-sm tabular-nums">{formatINR(variant.pricePaise * line.qty)}</span>
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>

            {/* Coupon Box */}
            <motion.form
              animate={couponErrorShake ? shakeAnimation : undefined}
              onSubmit={handleApplyCoupon}
              className="flex gap-2"
            >
              <input
                type="text"
                value={couponDraft}
                onChange={(e) => setCouponDraft(e.target.value)}
                placeholder="Coupon code (try AURA10)"
                aria-label="Coupon code"
                className="flex-1 min-h-[44px] px-4 rounded-full bg-white border border-[#4B2E1A]/25 text-xs uppercase font-semibold"
              />
              <Button type="submit" variant="secondary" size="sm">
                {t.applyCoupon}
              </Button>
            </motion.form>
            {cartBreakdown?.appliedCouponCode && (
              <div className="text-xs font-semibold text-[#1F4D36] flex items-center justify-between bg-[#DDEBCB] px-3 py-2 rounded-xl">
                <span className="inline-flex items-center gap-1"><Check className="w-3.5 h-3.5" /> {cartBreakdown.appliedCouponCode} saved {formatINR(cartBreakdown.couponDiscountPaise)}</span>
                <button type="button" onClick={() => setAppliedCoupon('')} className="underline cursor-pointer">Remove</button>
              </div>
            )}

            {/* Goes well with row */}
            {products.length > 2 && (
              <div className="pt-2 border-t border-[#4B2E1A]/15">
                <p className="text-xs font-bold text-[#4B2E1A] mb-2">Pairs well with</p>
                <div className="flex gap-2 overflow-x-auto no-scrollbar">
                  {products.slice(0, 3).map((p) => {
                    const v = p.variants[0];
                    return (
                      <button
                        key={p.id}
                        type="button"
                        onClick={() => addToCart(p.id, v.id, 1)}
                        className="min-w-[140px] p-2 rounded-xl bg-white border border-[#4B2E1A]/15 text-left hover:border-[#E3A21A] cursor-pointer"
                      >
                        <div className="text-xs font-semibold truncate">{p.nameEn}</div>
                        <div className="text-[11px] text-[#1F4D36] font-bold mt-0.5">+ Add {v.sizeLabel} ({formatINR(v.pricePaise)})</div>
                      </button>
                    );
                  })}
                </div>
              </div>
            )}

            {/* Summary & Sticky Checkout */}
            {cartBreakdown && (
              <div className="pt-3 border-t border-[#4B2E1A]/15 space-y-2 bg-[#FFF6DE]">
                {cartBreakdown.comboDiscountPaise > 0 && (
                  <div className="flex justify-between text-xs text-[#1F4D36] font-semibold">
                    <span>{cartBreakdown.appliedComboLabel}</span>
                    <span>-{formatINR(cartBreakdown.comboDiscountPaise)}</span>
                  </div>
                )}
                <div className="flex justify-between text-xs text-[#4B2E1A]">
                  <span>
                    {cartBreakdown.isInsideMadurai
                      ? `Madurai Local Mill Delivery (${deliveryPincode})`
                      : `Delhivery Surface (${deliveryPincode})`}
                  </span>
                  <span className="font-bold text-[#1F4D36]">
                    {cartBreakdown.shippingPaise === 0 ? 'FREE (₹0)' : formatINR(cartBreakdown.shippingPaise)}
                  </span>
                </div>
                <div className="flex justify-between text-base font-bold">
                  <span>Total (incl. Shipping &amp; GST)</span>
                  <span className="tabular-nums">{formatINR(cartBreakdown.totalPaise)}</span>
                </div>
                <Button
                  size="lg"
                  className="w-full"
                  onClick={() => {
                    setCartDrawerOpen(false);
                    navigate('/checkout');
                  }}
                >
                  {t.checkout} →
                </Button>
              </div>
            )}
          </div>
        )}
      </Drawer>

      {/* Quick View Modal */}
      <Modal
        open={!!quickViewProduct}
        onClose={() => setQuickViewProduct(null)}
        title={quickViewProduct ? (lang === 'ta' ? quickViewProduct.nameTa : quickViewProduct.nameEn) : ''}
      >
        {quickViewProduct && (() => {
          const qvVariant = quickViewProduct.variants.find((v) => v.id === qvVariantId) || quickViewProduct.variants[0];
          return (
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-5">
              <div className="space-y-2.5">
                <img
                  src={getVariantImage(quickViewProduct, qvVariant)}
                  alt={`${quickViewProduct.nameEn} ${qvVariant?.sizeLabel || ''}`.trim()}
                  className="w-full aspect-square rounded-2xl object-contain bg-[#F8F1DF] p-3 border border-[#4B2E1A]/15"
                />
                {quickViewProduct.images.length > 1 && (
                  <div className="flex items-center gap-2">
                    {quickViewProduct.images.map((imgUrl, idx) => {
                      const label = idx === 1 ? '500 mL' : '1 L';
                      const matchedVar =
                        quickViewProduct.variants.find((v) =>
                          idx === 1 ? /\b500\s*ml\b/i.test(v.sizeLabel) : /\b1\s*l\b/i.test(v.sizeLabel)
                        ) || quickViewProduct.variants[idx];
                      const activeThumb = matchedVar ? matchedVar.id === qvVariant?.id : idx === 0;
                      return (
                        <button
                          key={imgUrl}
                          type="button"
                          onClick={() => matchedVar && setQvVariantId(matchedVar.id)}
                          className={`flex items-center gap-1.5 px-2.5 py-1 rounded-xl border text-xs font-bold cursor-pointer transition ${
                            activeThumb
                              ? 'bg-[#1F4D36] text-[#FFF6DE] border-[#1F4D36]'
                              : 'bg-white text-[#4B2E1A] border-[#4B2E1A]/20 hover:border-[#E3A21A]'
                          }`}
                        >
                          <img src={imgUrl} alt={`${quickViewProduct.nameEn} ${label}`} className="w-7 h-7 rounded object-contain bg-[#F8F1DF]" />
                          <span>{label}</span>
                        </button>
                      );
                    })}
                  </div>
                )}
              </div>
              <div className="flex flex-col gap-3">
                <p className="text-sm text-[#4B2E1A]">
                  {lang === 'ta' ? quickViewProduct.descriptionTa : quickViewProduct.descriptionEn}
                </p>
                <SizeSelector
                  variants={quickViewProduct.variants}
                  selectedId={qvVariantId}
                  onSelect={setQvVariantId}
                />
                <div className="mt-auto flex flex-col gap-2 pt-3">
                <Button
                  onClick={() => {
                    addToCart(quickViewProduct.id, qvVariantId, 1);
                    setQuickViewProduct(null);
                  }}
                >
                  {t.addToCart}
                </Button>
                <Button
                  variant="ghost"
                  onClick={() => {
                    const slug = quickViewProduct.slug;
                    setQuickViewProduct(null);
                    navigate(`/product/${slug}`);
                  }}
                >
                  View full details & lab report
                </Button>
              </div>
            </div>
          </div>
          );
        })()}
      </Modal>

      {/* Dwell / Offer Popup */}
      <Modal
        open={offerPopupOpen}
        onClose={() => setOfferPopupOpen(false)}
        title={siteConfig?.popups[0]?.titleEn || 'First press perks?'}
        maxWidth="max-w-md"
      >
        <div className="flex flex-col items-center text-center gap-3">
          <OilDropMascot expression="celebrating" size={92} />
          <p className="text-sm text-[#4B2E1A]">
            {lang === 'ta' ? siteConfig?.popups[0]?.cheekyLineTa : siteConfig?.popups[0]?.cheekyLineEn}
          </p>
          <div className="px-5 py-2.5 rounded-2xl bg-[#F2E2B8] border-2 border-dashed border-[#4B2E1A] font-mono-num font-bold text-lg tracking-wider">
            {siteConfig?.popups[0]?.couponCode || 'FIRST100'}
          </div>
          <Button
            className="w-full"
            onClick={() => {
              const code = siteConfig?.popups[0]?.couponCode || 'FIRST100';
              setAppliedCoupon(code);
              setPopupBurst(true);
              pushToast('success', `Coupon ${code} saved for checkout!`);
              setTimeout(() => {
                setPopupBurst(false);
                setOfferPopupOpen(false);
              }, 1100);
            }}
          >
            <Sparkles className="w-4 h-4" /> Claim ₹100 Off
          </Button>
        </div>
      </Modal>

      {/* iOS PWA Guide Modal */}
      <Modal open={showIOSGuide} onClose={() => setShowIOSGuide(false)} title="Install Aura Chekku App" maxWidth="max-w-sm">
        <div className="space-y-3 text-sm text-[#1D1B16]">
          <p>1. Tap the <strong>Share</strong> icon in Safari toolbar.</p>
          <p>2. Scroll down and tap <strong>Add to Home Screen</strong>.</p>
          <Button className="w-full" onClick={() => setShowIOSGuide(false)}>Got it</Button>
        </div>
      </Modal>

      {/* Real-Time Firebase Authentication Modal (Phone SMS · Email/Password · Google) */}
      <Modal
        open={loginGateOpen && !customer}
        onClose={() => {
          sessionStorage.setItem('aura_login_gate_dismissed', '1');
          setLoginGateOpen(false);
        }}
        title="Sign In to Aura Chekku Oil Mill"
        maxWidth="max-w-md"
      >
        <div className="flex flex-col items-center text-center gap-3.5">
          <div className="flex items-center gap-3 w-full text-left bg-[#FFF6DE] p-3 rounded-2xl border border-[#4B2E1A]/15">
            <OilDropMascot expression="happy" size={56} />
            <div className="space-y-0.5">
              <div className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-[#DDEBCB] text-[#1F4D36] text-[10px] font-bold">
                <ShieldCheck className="w-3 h-3" /> Real-Time Firebase Auth
              </div>
              <h3 className="font-display text-base font-bold text-[#1D1B16]">Phone SMS, Email or Google</h3>
              <p className="text-[11px] text-[#4B2E1A]/85 leading-snug">
                Track live Delhivery AWB shipments, save addresses &amp; unlock FREE Madurai delivery.
              </p>
            </div>
          </div>

          {/* 3-Method Switcher */}
          <div className="w-full grid grid-cols-3 gap-1.5 p-1 rounded-2xl bg-[#FFF6DE] border border-[#4B2E1A]/20">
            {[
              { id: 'phone' as const, label: '+91 Phone SMS' },
              { id: 'email' as const, label: 'Email & Pass' },
              { id: 'google' as const, label: 'Google' },
            ].map((tab) => (
              <button
                key={tab.id}
                type="button"
                onClick={() => setGateMethod(tab.id)}
                className={`py-2 px-2 rounded-xl text-xs font-bold transition cursor-pointer ${
                  gateMethod === tab.id
                    ? 'bg-[#1F4D36] text-[#FFF6DE] shadow-sm'
                    : 'text-[#4B2E1A] hover:bg-[#F2E2B8]/60'
                }`}
              >
                {tab.label}
              </button>
            ))}
          </div>

          {/* TAB 1: Real-Time Firebase Phone SMS OTP */}
          {gateMethod === 'phone' && (
            <div className="w-full rounded-2xl bg-white border-2 border-[#1D1B16] shadow-[3px_3px_0_#1D1B16] p-4 text-left space-y-3">
              {!gateOtpSent ? (
                <form
                  onSubmit={async (e) => {
                    e.preventDefault();
                    setGateBusy(true);
                    try {
                      const res = await sendPhoneOtp(gatePhone, 'firebase-recaptcha-modal-container');
                      setGateConfirmResult(res.confirmationResult);
                      setGateOtpSent(true);
                      setGateOtpCode('');
                    } catch {
                      // Toast is already displayed by StoreContext
                    } finally {
                      setGateBusy(false);
                    }
                  }}
                  className="space-y-2.5"
                >
                  <div>
                    <label className="text-[11px] font-bold text-[#4B2E1A]">Your Name (optional)</label>
                    <input
                      type="text"
                      value={gatePhoneName}
                      onChange={(e) => setGatePhoneName(e.target.value)}
                      placeholder="e.g. Karthik Sundaram"
                      className="mt-1 w-full h-10 px-3 rounded-xl border border-[#4B2E1A]/30 bg-[#FFF6DE]/40 text-xs font-medium focus:outline-none focus:border-[#1F4D36]"
                    />
                  </div>
                  <div>
                    <label className="text-[11px] font-bold text-[#4B2E1A]">Mobile Number (+91 SMS Verification)</label>
                    <div className="flex mt-1">
                      <span className="inline-flex items-center px-3 rounded-l-xl bg-[#F2E2B8] border border-r-0 border-[#4B2E1A]/30 text-xs font-bold">
                        +91
                      </span>
                      <input
                        type="tel"
                        required
                        value={gatePhone}
                        onChange={(e) => setGatePhone(e.target.value.replace(/\D/g, '').slice(0, 10))}
                        placeholder="98765 43210"
                        className="w-full h-10 px-3 rounded-r-xl border border-[#4B2E1A]/30 bg-white text-xs font-mono-num focus:outline-none focus:border-[#1F4D36]"
                      />
                    </div>
                  </div>
                  <Button type="submit" size="sm" className="w-full" loading={gateBusy}>
                    Send Real-Time SMS OTP →
                  </Button>
                </form>
              ) : (
                <form
                  onSubmit={async (e) => {
                    e.preventDefault();
                    if (!gateConfirmResult) return;
                    setGateBusy(true);
                    try {
                      await verifyPhoneOtp(gateConfirmResult, gateOtpCode, gatePhoneName.trim() || undefined);
                      setGateOtpSent(false);
                      setGateConfirmResult(null);
                      setGateOtpCode('');
                      setLoginGateOpen(false);
                    } catch {
                      // Toast is already displayed by StoreContext
                    } finally {
                      setGateBusy(false);
                    }
                  }}
                  className="space-y-2.5"
                >
                  <div className="flex items-center justify-between">
                    <span className="text-xs font-bold text-[#1F4D36]">SMS sent to +91 {gatePhone}</span>
                    <button
                      type="button"
                      onClick={() => {
                        setGateOtpSent(false);
                        setGateConfirmResult(null);
                        setGateOtpCode('');
                      }}
                      className="text-[11px] text-[#C7402D] font-bold underline cursor-pointer"
                    >
                      Change number
                    </button>
                  </div>
                  <input
                    type="text"
                    inputMode="numeric"
                    maxLength={6}
                    required
                    value={gateOtpCode}
                    onChange={(e) => setGateOtpCode(e.target.value.replace(/\D/g, '').slice(0, 6))}
                    placeholder="Enter 6-digit SMS OTP"
                    className="w-full h-11 px-3 rounded-xl border-2 border-[#1F4D36] bg-[#FFF6DE]/40 text-center font-mono-num font-bold text-base tracking-[0.25em]"
                  />
                  <Button type="submit" size="sm" className="w-full" loading={gateBusy}>
                    Verify SMS &amp; Sign In →
                  </Button>
                </form>
              )}
              <div id="firebase-recaptcha-modal-container" className="flex justify-center" />
            </div>
          )}

          {/* TAB 2: Real-Time Firebase Email & Password */}
          {gateMethod === 'email' && (
            <div className="w-full rounded-2xl bg-white border-2 border-[#1D1B16] shadow-[3px_3px_0_#1D1B16] p-4 text-left space-y-2.5">
              <div className="flex items-center gap-1.5 border-b border-[#4B2E1A]/15 pb-2">
                {(['signin', 'signup', 'reset'] as const).map((m) => (
                  <button
                    key={m}
                    type="button"
                    onClick={() => setGateEmailMode(m)}
                    className={`px-2.5 py-1 rounded-lg text-[11px] font-bold cursor-pointer ${
                      gateEmailMode === m ? 'bg-[#E3A21A] text-[#1D1B16]' : 'text-[#4B2E1A]/75 hover:bg-[#FFF6DE]'
                    }`}
                  >
                    {m === 'signin' ? 'Sign In' : m === 'signup' ? 'Create Account' : 'Forgot Password'}
                  </button>
                ))}
              </div>

              <form
                onSubmit={async (e) => {
                  e.preventDefault();
                  setGateBusy(true);
                  try {
                    if (gateEmailMode === 'reset') {
                      await sendPasswordReset(gateEmail);
                      setGateEmailMode('signin');
                      return;
                    }
                    if (gateEmailMode === 'signup') {
                      await signUpWithEmail({
                        email: gateEmail,
                        password: gatePassword,
                        name: gateEmailName,
                        phone: gateEmailPhone,
                      });
                      setLoginGateOpen(false);
                    } else {
                      await signInWithEmail(gateEmail, gatePassword);
                      setLoginGateOpen(false);
                    }
                  } catch {
                    // Toast is already displayed by StoreContext
                  } finally {
                    setGateBusy(false);
                  }
                }}
                className="space-y-2"
              >
                {gateEmailMode === 'signup' && (
                  <>
                    <input
                      type="text"
                      required
                      value={gateEmailName}
                      onChange={(e) => setGateEmailName(e.target.value)}
                      placeholder="Your Full Name"
                      className="w-full h-10 px-3 rounded-xl border border-[#4B2E1A]/30 bg-[#FFF6DE]/40 text-xs font-medium"
                    />
                    <input
                      type="tel"
                      value={gateEmailPhone}
                      onChange={(e) => setGateEmailPhone(e.target.value.replace(/\D/g, '').slice(0, 10))}
                      placeholder="10-digit Mobile Number (optional)"
                      className="w-full h-10 px-3 rounded-xl border border-[#4B2E1A]/30 bg-[#FFF6DE]/40 text-xs font-mono-num"
                    />
                  </>
                )}
                <input
                  type="email"
                  required
                  value={gateEmail}
                  onChange={(e) => setGateEmail(e.target.value)}
                  placeholder="you@example.com"
                  className="w-full h-10 px-3 rounded-xl border border-[#4B2E1A]/30 bg-[#FFF6DE]/40 text-xs font-medium"
                />
                {gateEmailMode !== 'reset' && (
                  <input
                    type="password"
                    required
                    minLength={6}
                    value={gatePassword}
                    onChange={(e) => setGatePassword(e.target.value)}
                    placeholder="Password (min 6 characters)"
                    className="w-full h-10 px-3 rounded-xl border border-[#4B2E1A]/30 bg-[#FFF6DE]/40 text-xs font-medium"
                  />
                )}
                <Button type="submit" size="sm" className="w-full" loading={gateBusy}>
                  {gateEmailMode === 'signup'
                    ? 'Create Account →'
                    : gateEmailMode === 'reset'
                    ? 'Send Password Reset Email →'
                    : 'Sign In with Email →'}
                </Button>
              </form>
            </div>
          )}

          {/* TAB 3: Real-Time Firebase Google Sign-In */}
          {gateMethod === 'google' && (
            <div className="w-full rounded-2xl bg-white border-2 border-[#1D1B16] shadow-[3px_3px_0_#1D1B16] p-4 space-y-3">
              <button
                type="button"
                onClick={async () => {
                  setGateBusy(true);
                  await signInWithGoogle();
                  setGateBusy(false);
                }}
                disabled={gateBusy}
                className="w-full min-h-[46px] px-4 rounded-xl bg-[#FFF6DE] hover:bg-[#F2E2B8] text-[#1D1B16] font-bold text-xs border-2 border-[#1D1B16] shadow-[2px_2px_0_#1D1B16] flex items-center justify-center gap-2.5 cursor-pointer"
              >
                <GoogleGIcon className="w-4 h-4" />
                <span>{gateBusy ? 'Connecting to Google...' : 'Continue with Google Popup'}</span>
              </button>
              <p className="text-[11px] text-[#4B2E1A]/75">
                Uses official Firebase Google OAuth popup authentication.
              </p>
            </div>
          )}

          <div className="w-full flex items-center justify-between gap-2 pt-1">
            <Button
              variant="secondary"
              size="sm"
              className="flex-1"
              onClick={() => {
                sessionStorage.setItem('aura_login_gate_dismissed', '1');
                setLoginGateOpen(false);
                navigate('/login');
              }}
            >
              Open Full Sign-In Page
            </Button>
            <Button
              variant="ghost"
              size="sm"
              className="flex-1"
              onClick={() => {
                sessionStorage.setItem('aura_login_gate_dismissed', '1');
                setLoginGateOpen(false);
              }}
            >
              Continue as Guest
            </Button>
          </div>
        </div>
      </Modal>

      {/* Cookie Notice Bar (slim, clear of mobile WhatsApp FAB & first-fold stats) */}
      {!cookieAccepted && scrolled && !currentPath.startsWith('/admin') && (
        <div className="fixed bottom-[76px] md:bottom-5 left-3 right-20 md:left-6 md:right-auto z-20 md:max-w-sm rounded-2xl bg-[#1D1B16]/95 backdrop-blur-md text-[#FFF6DE] px-3.5 py-2.5 text-xs flex items-center justify-between gap-2.5 shadow-xl border border-[#FFF6DE]/10">
          <span className="leading-snug">DPDP cookies keep only your cart &amp; language saved.</span>
          <button
            type="button"
            onClick={() => {
              setCookieAccepted(true);
              localStorage.setItem('aura_cookie_ok', '1');
            }}
            className="px-3 py-1.5 rounded-full bg-[#E3A21A] text-[#1D1B16] font-bold shrink-0 cursor-pointer"
          >
            Accept
          </button>
        </div>
      )}

      {/* Global Overlays */}
      <AuraChatDrawer open={chatOpen} onClose={() => setChatOpen(false)} />
      <SeedBurst active={popupBurst} />
      <BottleToCartFlight items={flyingBottles} />
      <ToastViewport toasts={toasts} onDismiss={dismissToast} />
    </div>
  );
};
