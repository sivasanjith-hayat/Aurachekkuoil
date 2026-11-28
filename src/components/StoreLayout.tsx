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
import { calculatePriceAndDiscounts, formatINR, fuzzyMatchProducts, getVariantImage } from '../shared/businessRules';
import { usePWAInstall } from '../hooks/usePWAInstall';
import { MOTION_TOKENS, shakeAnimation } from '../design-system/motion';
import { OilDropMascot } from './Mascot';
import { BottleToCartFlight, SeedBurst, WavyDivider } from './SignatureAnimations';
import { Button, Drawer, Modal, QuantityStepper, SizeSelector, ToastViewport } from './UI';
import { AuraChatDrawer } from './AuraChatDrawer';
import { CartDirectOrderPanel } from './CartDirectOrderPanel';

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
    customerOrders,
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

  // Google-only Sign-In Modal state
  const [gateBusy, setGateBusy] = useState(false);
  const [gateErr, setGateErr] = useState('');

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
      selectedShippingPaise: 0,
    });
  }, [cart, products, siteConfig, appliedCoupon, customer, shippingRule]);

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
      selectedShippingPaise: 0,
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

  // Offer Popup after 12s dwell (never on checkout, order-success, track, admin, wholesale, or open cart)
  const [offerPopupOpen, setOfferPopupOpen] = useState(false);
  const [popupBurst, setPopupBurst] = useState(false);
  useEffect(() => {
    const blockedRoute =
      currentPath.startsWith('/checkout') ||
      currentPath.startsWith('/order-success') ||
      currentPath.startsWith('/track') ||
      currentPath.startsWith('/admin') ||
      currentPath.startsWith('/wholesale');
    if (blockedRoute || cartDrawerOpen) {
      setOfferPopupOpen(false);
      return;
    }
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
  }, [currentPath, siteConfig, cartDrawerOpen]);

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
              className="flex items-center gap-1.5 sm:gap-2.5 whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#E3A21A] rounded-xl group"
            >
              <span className="h-9 w-12 sm:h-11 sm:w-14 rounded-xl bg-[#F6F3EC] border-2 border-[#1D1B16] shadow-[2px_2px_0_#1D1B16] overflow-hidden flex items-center justify-center group-hover:scale-[1.03] transition-transform shrink-0">
                <img
                  src="/assets/aistudio/auratm_16afcc77.jpg"
                  alt="Aura Chekku Oil Mill Logo"
                  className="w-full h-full object-cover scale-[1.45]"
                />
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
                {customer ? `Orders (${customerOrders.length}) · ${customer.auraPoints} Drops` : 'Google Account · Live Sync'}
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
            <div className="w-36 h-24 rounded-2xl bg-[#F6F3EC] border-2 border-[#E3A21A]/50 shadow-md overflow-hidden mb-3">
              <img
                src="/assets/aistudio/auratm_16afcc77.jpg"
                alt="Aura Chekku Oil Mill Official Logo"
                className="w-full h-full object-cover scale-[1.35]"
              />
            </div>
            <h3 className="font-display text-2xl font-bold text-[#E3A21A]">{t.brandName}</h3>
            <p className="text-sm text-[#F2E2B8] mt-1.5">{t.tagline}</p>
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
              <li><button type="button" onClick={() => navigate('/compare')} className="hover:underline cursor-pointer">Chekku vs Refined Oil</button></li>
              <li><button type="button" onClick={() => navigate('/track')} className="hover:underline cursor-pointer">Track Order</button></li>
              <li><button type="button" onClick={() => navigate('/contact')} className="hover:underline cursor-pointer">Contact & FAQ</button></li>
            </ul>
          </div>

          <div>
            <h4 className="font-semibold text-sm text-[#E3A21A] mb-3">Delivery Hubs & Compliance</h4>
            <ul className="space-y-2 text-sm text-[#FFF6DE]/85">
              <li><button type="button" onClick={() => navigate('/oils/wood-pressed-groundnut-oil-madurai')} className="hover:underline cursor-pointer">Madurai Chekku Oils</button></li>
              <li><button type="button" onClick={() => navigate('/oils/cold-pressed-groundnut-oil-chennai')} className="hover:underline cursor-pointer">Chennai Delivery</button></li>
              <li><button type="button" onClick={() => navigate('/oils/cold-pressed-sesame-oil-coimbatore')} className="hover:underline cursor-pointer">Coimbatore Delivery</button></li>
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
                Direct WhatsApp Mill Order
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
              onClick={() => setCartDrawerOpen(true)}
              className="min-h-[36px] px-3.5 rounded-xl bg-[#E3A21A] text-[#1D1B16] font-punch font-extrabold text-xs uppercase border border-[#1D1B16] shadow-[2px_2px_0_#1D1B16] inline-flex items-center gap-1 cursor-pointer"
            >
              <MessageCircle className="w-3.5 h-3.5" />
              <span>{lang === 'ta' ? 'வாட்ஸ்அப் ஆர்டர்' : 'Order WhatsApp'}</span>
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

            {/* Summary & Direct Cart -> WhatsApp + Supabase + Admin Order */}
            {cartBreakdown && (
              <div className="pt-3 border-t border-[#4B2E1A]/15 space-y-3 bg-[#FFF6DE]">
                <div className="space-y-1.5">
                  {cartBreakdown.comboDiscountPaise > 0 && (
                    <div className="flex justify-between text-xs text-[#1F4D36] font-semibold">
                      <span>{cartBreakdown.appliedComboLabel}</span>
                      <span>-{formatINR(cartBreakdown.comboDiscountPaise)}</span>
                    </div>
                  )}
                  <div className="flex justify-between text-xs text-[#4B2E1A]">
                    <span>Delivery</span>
                    <span className="font-bold text-[#1F4D36]">Direct via WhatsApp</span>
                  </div>
                  <div className="flex justify-between text-base font-bold">
                    <span>Total (incl. GST)</span>
                    <span className="tabular-nums">{formatINR(cartBreakdown.totalPaise)}</span>
                  </div>
                </div>

                <CartDirectOrderPanel
                  mode="drawer"
                  totalPaise={cartBreakdown.totalPaise}
                  shippingPaise={0}
                  onOrderSuccess={() => setCartDrawerOpen(false)}
                />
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

      {/* Google-Only Customer Sign-In Modal */}
      <Modal
        open={loginGateOpen && !customer}
        onClose={() => {
          sessionStorage.setItem('aura_login_gate_dismissed', '1');
          setGateErr('');
          setLoginGateOpen(false);
        }}
        title="Sign In to Aura Chekku Oil Mill"
        maxWidth="max-w-md"
      >
        <div className="flex flex-col items-center text-center gap-4">
          <div className="flex items-center gap-3 w-full text-left bg-[#FFF6DE] p-3.5 rounded-2xl border border-[#4B2E1A]/15">
            <div className="w-16 h-14 rounded-xl bg-[#F6F3EC] border border-[#4B2E1A]/20 overflow-hidden shrink-0">
              <img
                src="/assets/aistudio/auratm_16afcc77.jpg"
                alt="Aura Chekku Oil Mill Logo"
                className="w-full h-full object-cover scale-[1.38]"
              />
            </div>
            <div className="space-y-0.5">
              <div className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-[#DDEBCB] text-[#1F4D36] text-[10px] font-bold">
                <ShieldCheck className="w-3 h-3" /> Real-Time Cloud Account
              </div>
              <h3 className="font-display text-base font-bold text-[#1D1B16]">Sign in with Google</h3>
              <p className="text-[11px] text-[#4B2E1A]/85 leading-snug">
                Sign in or create your account in one tap. Your cart, orders &amp; saved addresses sync live across every device.
              </p>
            </div>
          </div>

          <button
            type="button"
            disabled={gateBusy}
            onClick={async () => {
              setGateErr('');
              setGateBusy(true);
              try {
                await signInWithGoogle();
                setLoginGateOpen(false);
              } catch (err) {
                setGateErr(err instanceof Error ? err.message : 'Google sign-in failed. Please try again.');
              } finally {
                setGateBusy(false);
              }
            }}
            className="w-full min-h-[48px] px-4 rounded-2xl bg-white border-2 border-[#1D1B16] shadow-[3px_3px_0_#1D1B16] hover:bg-[#FFF6DE] active:translate-y-0.5 transition flex items-center justify-center gap-2.5 text-sm font-bold text-[#1D1B16] disabled:opacity-60 cursor-pointer"
          >
            <svg className="w-5 h-5 shrink-0" viewBox="0 0 24 24" aria-hidden="true">
              <path fill="#4285F4" d="M22.56 12.25c0-.78-.07-1.53-.2-2.25H12v4.26h5.92c-.26 1.37-1.04 2.53-2.21 3.31v2.77h3.57c2.08-1.92 3.28-4.74 3.28-8.09z" />
              <path fill="#34A853" d="M12 23c2.97 0 5.46-.98 7.28-2.66l-3.57-2.77c-.98.66-2.23 1.06-3.71 1.06-2.86 0-5.29-1.93-6.16-4.53H2.18v2.84C3.99 20.53 7.7 23 12 23z" />
              <path fill="#FBBC05" d="M5.84 14.09c-.22-.66-.35-1.36-.35-2.09s.13-1.43.35-2.09V7.07H2.18C1.43 8.55 1 10.22 1 12s.43 3.45 1.18 4.93l2.85-2.22.81-.62z" />
              <path fill="#EA4335" d="M12 5.38c1.62 0 3.06.56 4.21 1.64l3.15-3.15C17.45 2.09 14.97 1 12 1 7.7 1 3.99 3.47 2.18 7.07l3.66 2.84c.87-2.6 3.3-4.53 6.16-4.53z" />
            </svg>
            <span>{gateBusy ? 'Signing in with Google...' : 'Continue with Google'}</span>
          </button>

          {gateErr && (
            <div className="w-full rounded-xl bg-[#C7402D]/10 border border-[#C7402D]/30 p-3 text-xs font-semibold text-[#C7402D]">
              {gateErr}
            </div>
          )}

          <div className="w-full flex items-center justify-center pt-1">
            <Button
              variant="ghost"
              size="sm"
              className="w-full"
              onClick={() => {
                sessionStorage.setItem('aura_login_gate_dismissed', '1');
                setGateErr('');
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
