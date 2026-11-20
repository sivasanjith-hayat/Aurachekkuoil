import React, { useEffect, useRef, useState } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import gsap from 'gsap';
import { ScrollTrigger } from 'gsap/ScrollTrigger';
import { ArrowDown, ArrowUp, ChevronLeft, ChevronRight, Eye, Pause, Play, ShoppingBag, Sparkles } from 'lucide-react';
import { formatINR, getVariantImage } from '../shared/businessRules';
import type { Language, Product } from '../shared/types';
import { MOTION_TOKENS, heroSlideUpVariants, spotlightSlideVariants, useReducedMotionSetting } from '../design-system/motion';

if (typeof window !== 'undefined') {
  gsap.registerPlugin(ScrollTrigger);
}

/**
 * 1. Wavy Oil-Drop Section Divider
 */
export const WavyDivider: React.FC<{ fill?: string; className?: string; flip?: boolean }> = ({
  fill = '#4B2E1A',
  className = '',
  flip = false,
}) => (
  <div className={`w-full overflow-hidden leading-none pointer-events-none ${flip ? 'rotate-180' : ''} ${className}`} aria-hidden="true">
    <svg viewBox="0 0 1440 48" preserveAspectRatio="none" className="w-full h-8 md:h-12 block">
      <path
        d="M0,24 C180,48 360,0 540,24 C720,48 900,0 1080,24 C1260,48 1350,12 1440,24 L1440,48 L0,48 Z"
        fill={fill}
      />
    </svg>
  </div>
);

/**
 * 1B. Brets-Inspired Crisp Zig-Zag Sawtooth Divider
 */
export const SawtoothDivider: React.FC<{
  topColor?: string;
  bottomColor?: string;
  strokeColor?: string;
  className?: string;
}> = ({ topColor = 'transparent', bottomColor = '#FFF6DE', strokeColor = '#1D1B16', className = '' }) => {
  const teethCount = 36;
  const step = 1440 / teethCount;
  const points: string[] = [];
  for (let i = 0; i <= teethCount; i++) {
    const x = i * step;
    const y = i % 2 === 0 ? 4 : 26;
    points.push(`${x},${y}`);
  }
  const polyPath = `M0,30 L${points.join(' L')} L1440,30 Z`;
  const strokeLine = `M${points.join(' L')}`;

  return (
    <div className={`w-full overflow-hidden leading-none pointer-events-none select-none ${className}`} style={{ backgroundColor: topColor }} aria-hidden="true">
      <svg viewBox="0 0 1440 30" preserveAspectRatio="none" className="w-full h-5 md:h-7 block">
        <path d={polyPath} fill={bottomColor} />
        <path d={strokeLine} fill="none" stroke={strokeColor} strokeWidth="2.5" strokeLinejoin="miter" />
      </svg>
    </div>
  );
};

/**
 * 1C. Brets-Style High-Contrast Kinetic Marquee Ribbon
 */
export const KineticMarqueeStrip: React.FC<{
  items: string[];
  variant?: 'gold' | 'forest' | 'espresso';
  speed?: 'normal' | 'fast';
  tilt?: string;
}> = ({ items, variant = 'gold', speed = 'normal', tilt = '' }) => {
  const palette = {
    gold: 'bg-[#E3A21A] text-[#1D1B16] border-y-2 border-[#1D1B16]',
    forest: 'bg-[#1F4D36] text-[#FFF6DE] border-y-2 border-[#1D1B16]',
    espresso: 'bg-[#4B2E1A] text-[#FFF6DE] border-y-2 border-[#E3A21A]',
  }[variant];

  const starFill = variant === 'gold' ? '#1D1B16' : '#E3A21A';
  const repeated = [...items, ...items, ...items, ...items];

  return (
    <div className={`w-full overflow-hidden py-3 select-none ${palette} ${tilt}`} aria-hidden="true">
      <div className={`${speed === 'fast' ? 'animate-ticker-fast' : 'animate-ticker'} items-center gap-7 whitespace-nowrap`}>
        {repeated.map((label, idx) => (
          <span key={idx} className="inline-flex items-center gap-6 font-punch font-extrabold uppercase tracking-wider text-sm md:text-base">
            <span>{label}</span>
            <svg width="18" height="18" viewBox="0 0 24 24" className="shrink-0 animate-spin-slow" fill={starFill}>
              <path d="M12 1L14.8 9.2L23 12L14.8 14.8L12 23L9.2 14.8L1 12L9.2 9.2L12 1Z" />
            </svg>
          </span>
        ))}
      </div>
    </div>
  );
};

/**
 * 1D. GSAP ScrollTrigger Parallax Wrapper (transforms only — never traps opacity at 0)
 */
export const ScrollParallaxLayer: React.FC<{
  children: React.ReactNode;
  yOffset?: number;
  rotateDeg?: number;
  className?: string;
}> = ({ children, yOffset = -28, rotateDeg = 0, className = '' }) => {
  const ref = useRef<HTMLDivElement | null>(null);
  const reduced = useReducedMotionSetting();

  useEffect(() => {
    const el = ref.current;
    if (!el || reduced) return;
    const ctx = gsap.context(() => {
      gsap.fromTo(
        el,
        { y: -yOffset * 0.4, rotate: -rotateDeg },
        {
          y: yOffset * 0.6,
          rotate: rotateDeg,
          ease: 'none',
          scrollTrigger: {
            trigger: el,
            start: 'top bottom',
            end: 'bottom top',
            scrub: 0.7,
          },
        }
      );
    }, el);
    return () => ctx.revert();
  }, [yOffset, rotateDeg, reduced]);

  return (
    <div ref={ref} className={className}>
      {children}
    </div>
  );
};

/**
 * 2. Oil Drop Loader (1.2s golden drop falling into logo)
 */
export const OilDropLoader: React.FC<{ onDone?: () => void; label?: string }> = ({ onDone, label = 'Pressing fresh...' }) => {
  const reduced = useReducedMotionSetting();

  useEffect(() => {
    if (!onDone) return;
    const t = setTimeout(onDone, reduced ? 200 : 1150);
    return () => clearTimeout(t);
  }, [onDone, reduced]);

  return (
    <div className="flex flex-col items-center justify-center gap-3 py-6" role="status" aria-live="polite">
      <div className="relative w-16 h-16 flex items-center justify-center">
        <motion.div
          initial={reduced ? { opacity: 0.9 } : { y: -22, scale: 0.6, opacity: 0 }}
          animate={reduced ? { opacity: 1 } : { y: 0, scale: [0.6, 1.08, 1], opacity: 1 }}
          transition={{ duration: 0.85, ease: MOTION_TOKENS.ease.enter }}
        >
          <svg width="48" height="48" viewBox="0 0 48 48" fill="none">
            <path
              d="M24 5C24 5 10 21 10 30C10 37.732 16.268 44 24 44C31.732 44 38 37.732 38 30C38 21 24 5 24 5Z"
              fill="#E3A21A"
              stroke="#4B2E1A"
              strokeWidth="2.5"
            />
            <path d="M18 29C18 24 22 17 22 17C22 17 20 25 21 31C21.5 34 24 36 24 36C20 35 18 32 18 29Z" fill="#FFF6DE" fillOpacity="0.65" />
          </svg>
        </motion.div>
      </div>
      <span className="text-sm font-medium text-[#4B2E1A]">{label}</span>
    </div>
  );
};

/**
 * 3. Bottle Fill Progress (Loops during payment processing)
 */
export const BottleFillProgress: React.FC<{ label?: string }> = ({ label = 'Do not close this page' }) => {
  const reduced = useReducedMotionSetting();
  return (
    <div className="flex flex-col items-center gap-4">
      <div className="relative w-20 h-32 rounded-b-3xl rounded-t-xl border-3 border-[#4B2E1A] bg-[#FFF6DE] overflow-hidden flex items-end">
        <motion.div
          className="w-full bg-gradient-to-t from-[#C9830E] via-[#E3A21A] to-[#F5C344]"
          initial={{ height: '15%' }}
          animate={reduced ? { height: '75%' } : { height: ['15%', '92%', '15%'] }}
          transition={reduced ? undefined : { duration: 2.2, repeat: Infinity, ease: 'easeInOut' }}
        />
        <div className="absolute inset-x-0 top-0 h-3 bg-[#4B2E1A]" />
      </div>
      <p className="text-sm font-semibold text-[#4B2E1A]">{label}</p>
    </div>
  );
};

/**
 * 4. Wooden Chekku Spin (8s slow rotation with falling seeds & dripping oil)
 */
export const WoodenChekkuSpin: React.FC<{ size?: number }> = ({ size = 140 }) => {
  const reduced = useReducedMotionSetting();
  return (
    <svg width={size} height={size} viewBox="0 0 140 140" fill="none" aria-label="Wooden chekku press turning">
      {/* Mortar base */}
      <path d="M35 80H105L95 122H45L35 80Z" fill="#4B2E1A" />
      <ellipse cx="70" cy="80" rx="35" ry="10" fill="#6B4226" stroke="#4B2E1A" strokeWidth="2.5" />
      {/* Turning wooden pestle */}
      <motion.g
        style={{ transformOrigin: '70px 80px' }}
        animate={reduced ? undefined : { rotate: 360 }}
        transition={reduced ? undefined : { duration: 8, repeat: Infinity, ease: 'linear' }}
      >
        <rect x="64" y="22" width="12" height="58" rx="6" fill="#C9830E" stroke="#4B2E1A" strokeWidth="2.5" />
        <path d="M70 36L112 50" stroke="#4B2E1A" strokeWidth="6" strokeLinecap="round" />
        <circle cx="112" cy="50" r="6" fill="#E3A21A" stroke="#4B2E1A" strokeWidth="2" />
      </motion.g>
      {/* Falling seeds */}
      {!reduced && (
        <motion.circle
          cx="54"
          cy="40"
          r="3"
          fill="#E3A21A"
          animate={{ y: [0, 34], opacity: [1, 0] }}
          transition={{ duration: 1.4, repeat: Infinity, ease: 'easeIn' }}
        />
      )}
      {/* Dripping oil drop */}
      <motion.path
        d="M70 122C70 122 65 129 65 132C65 134.8 67.2 137 70 137C72.8 137 75 134.8 75 132C75 129 70 122 70 122Z"
        fill="#E3A21A"
        animate={reduced ? undefined : { y: [0, 4, 0], opacity: [0.7, 1, 0.7] }}
        transition={reduced ? undefined : { duration: 1.8, repeat: Infinity }}
      />
    </svg>
  );
};

/**
 * 5. Drip Underline (wavy line drawing under section titles ending in a drop)
 */
export const DripUnderline: React.FC<{ className?: string }> = ({ className = '' }) => {
  const reduced = useReducedMotionSetting();
  return (
    <svg viewBox="0 0 220 18" className={`w-44 h-4 ${className}`} fill="none" aria-hidden="true">
      <motion.path
        d="M4 9C40 3 75 15 110 9C145 3 180 14 210 8"
        stroke="#E3A21A"
        strokeWidth="4"
        strokeLinecap="round"
        initial={reduced ? { pathLength: 1 } : { pathLength: 0 }}
        whileInView={{ pathLength: 1 }}
        viewport={{ once: true, amount: 0.4 }}
        transition={{ duration: 0.7, ease: MOTION_TOKENS.ease.enter }}
      />
      <motion.circle
        cx="212"
        cy="12"
        r="4"
        fill="#E3A21A"
        initial={reduced ? { scale: 1 } : { scale: 0 }}
        whileInView={{ scale: 1 }}
        viewport={{ once: true }}
        transition={{ delay: 0.6, duration: 0.2 }}
      />
    </svg>
  );
};

/**
 * 6. Seed Burst (2s sesame seeds & oil drops burst on order/reward/newsletter success)
 */
export const SeedBurst: React.FC<{ active: boolean }> = ({ active }) => {
  const reduced = useReducedMotionSetting();
  if (!active || reduced) return null;

  const particles = Array.from({ length: 14 }, (_, i) => {
    const angle = (i / 14) * Math.PI * 2;
    const dist = 54 + (i % 3) * 24;
    return {
      id: i,
      x: Math.cos(angle) * dist,
      y: Math.sin(angle) * dist - 12,
      color: i % 3 === 0 ? '#E3A21A' : i % 3 === 1 ? '#4B2E1A' : '#1F4D36',
    };
  });

  return (
    <div className="pointer-events-none fixed inset-0 z-50 flex items-center justify-center overflow-hidden" aria-hidden="true">
      {particles.map((p) => (
        <motion.span
          key={p.id}
          initial={{ x: 0, y: 0, scale: 1, opacity: 1 }}
          animate={{ x: p.x * 2, y: p.y * 2 + 40, scale: 0.3, opacity: 0 }}
          transition={{ duration: 1.6, ease: MOTION_TOKENS.ease.enter }}
          className="absolute w-3 h-3 rounded-full"
          style={{ backgroundColor: p.color }}
        />
      ))}
    </div>
  );
};

/**
 * 7. Count Up Number (1.2s ease-out once when scrolled into view)
 */
export const CountUpNumber: React.FC<{
  value: number;
  suffix?: string;
  prefix?: string;
  durationMs?: number;
}> = ({ value, suffix = '', prefix = '', durationMs = 1200 }) => {
  const reduced = useReducedMotionSetting();
  const [display, setDisplay] = useState(reduced ? value : 0);
  const ref = useRef<HTMLSpanElement | null>(null);
  const startedRef = useRef(false);

  useEffect(() => {
    if (reduced) {
      setDisplay(value);
      return;
    }
    const el = ref.current;
    if (!el || typeof IntersectionObserver === 'undefined') {
      setDisplay(value);
      return;
    }

    const runAnim = () => {
      if (startedRef.current) return;
      startedRef.current = true;
      const start = performance.now();
      const tick = (now: number) => {
        const p = Math.max(0, Math.min(1, (now - start) / durationMs));
        const eased = 1 - Math.pow(1 - p, 3);
        setDisplay(Math.round(eased * value));
        if (p < 1) requestAnimationFrame(tick);
      };
      requestAnimationFrame(tick);
    };

    const rect = el.getBoundingClientRect();
    if (rect.top < window.innerHeight + 120) {
      runAnim();
      return;
    }

    const obs = new IntersectionObserver(
      (entries) => {
        if (entries[0]?.isIntersecting) {
          runAnim();
          obs.disconnect();
        }
      },
      { threshold: 0.01 }
    );
    obs.observe(el);
    return () => obs.disconnect();
  }, [value, durationMs, reduced]);

  useEffect(() => {
    if (startedRef.current) setDisplay(value);
  }, [value]);

  return (
    <span ref={ref} className="tabular-nums">
      {prefix}
      {display.toLocaleString('en-IN')}
      {suffix}
    </span>
  );
};

/**
 * 8. Bottle-to-Cart Parabolic Flight Overlay
 */
export interface FlyingBottleItem {
  id: string;
  fromX: number;
  fromY: number;
}

export const BottleToCartFlight: React.FC<{ items: FlyingBottleItem[] }> = ({ items }) => {
  const reduced = useReducedMotionSetting();
  if (reduced || items.length === 0) return null;

  const targetX = typeof window !== 'undefined' ? window.innerWidth - 72 : 1200;
  const targetY = 28;

  return (
    <div className="pointer-events-none fixed inset-0 z-[70]" aria-hidden="true">
      {items.map((item) => (
        <motion.div
          key={item.id}
          initial={{ x: item.fromX, y: item.fromY, scale: 1, opacity: 1 }}
          animate={{ x: targetX, y: targetY, scale: 0.35, opacity: 0.2 }}
          transition={{ duration: 0.65, ease: MOTION_TOKENS.ease.standard }}
          className="fixed w-8 h-10 rounded-lg bg-[#E3A21A] border-2 border-[#4B2E1A] flex items-center justify-center shadow-lg"
        >
          <span className="w-2.5 h-2.5 rounded-full bg-[#FFF6DE]" />
        </motion.div>
      ))}
    </div>
  );
};

/**
 * 9. Brand Scrolling Ticker (stops with reduced motion)
 */
export const BrandTicker: React.FC<{ text?: string }> = ({ text = 'Aura Chekku Oil Mill · Pressed Slow · Poured Pure · Pollachi Wooden Mill' }) => {
  const items = Array.from({ length: 8 }, (_, i) => i);
  return (
    <div className="w-full overflow-hidden bg-[#4B2E1A] text-[#FFF6DE] py-3.5 border-y-2 border-[#1D1B16]">
      <div className="animate-ticker flex items-center gap-8 whitespace-nowrap">
        {items.map((idx) => (
          <span key={idx} className="inline-flex items-center gap-4 text-sm md:text-base font-medium tracking-wide">
            <span>{text}</span>
            <span className="inline-block w-2.5 h-3.5 rounded-full bg-[#E3A21A]" aria-hidden="true" />
          </span>
        ))}
      </div>
    </div>
  );
};

/**
 * 10. Truck On Timeline (moves smoothly to active step)
 */
export const TruckOnTimeline: React.FC<{ progressPercent: number }> = ({ progressPercent }) => {
  const reduced = useReducedMotionSetting();
  return (
    <div className="relative h-2 w-full bg-[#F2E2B8] rounded-full overflow-visible my-4">
      <motion.div
        className="h-full bg-[#1F4D36] rounded-full"
        initial={false}
        animate={{ width: `${Math.min(100, Math.max(4, progressPercent))}%` }}
        transition={{ duration: reduced ? 0.01 : 0.9, ease: MOTION_TOKENS.ease.standard }}
      />
      <motion.div
        className="absolute -top-3 -translate-x-1/2 w-8 h-8 rounded-full bg-[#E3A21A] border-2 border-[#4B2E1A] flex items-center justify-center shadow"
        initial={false}
        animate={{ left: `${Math.min(98, Math.max(4, progressPercent))}%` }}
        transition={{ duration: reduced ? 0.01 : 0.9, ease: MOTION_TOKENS.ease.standard }}
        aria-hidden="true"
      >
        <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="#1D1B16" strokeWidth="2.2">
          <path d="M1 3h15v13H1zM16 8h4l3 3v5h-7V8z" />
          <circle cx="5.5" cy="18.5" r="2.5" />
          <circle cx="18.5" cy="18.5" r="2.5" />
        </svg>
      </motion.div>
    </div>
  );
};

/**
 * 11. Brets-Inspired Center-Stage Interactive Oil Spotlight Carousel
 */
export const BretsOilSpotlightStage: React.FC<{
  products: Product[];
  lang: Language;
  onAddToCart: (productId: string, variantId: string, rect?: DOMRect) => void;
  onQuickView: (product: Product) => void;
  onNavigate: (slug: string) => void;
}> = ({ products, lang, onAddToCart, onQuickView, onNavigate }) => {
  const spotlightProducts = products.slice(0, 5);
  const [idx, setIdx] = useState(0);
  const [direction, setDirection] = useState(1);
  const reduced = useReducedMotionSetting();

  if (spotlightProducts.length === 0) return null;
  const active = spotlightProducts[idx % spotlightProducts.length];
  const defaultVariant = active.variants.find((v) => v.sizeLabel === '1 L') || active.variants[0];

  const stepSlide = (delta: number) => {
    setDirection(delta);
    setIdx((prev) => (prev + delta + spotlightProducts.length) % spotlightProducts.length);
  };

  const accentColors = ['#1F4D36', '#C7402D', '#4B2E1A', '#9A6304'];
  const titleAccent = accentColors[idx % accentColors.length];
  const purityGrades = ['A+', 'A', 'B'];
  const strengthSegments = [1, 2, 3, 4, 5];

  return (
    <div className="relative">
      <div className="flex items-center justify-center gap-3 md:gap-5">
        {/* Prev square tactile button */}
        <button
          type="button"
          onClick={() => stepSlide(-1)}
          aria-label="Previous featured oil"
          className="hidden sm:flex w-12 h-12 rounded-2xl bg-[#FFF6DE] tactile-card-sm items-center justify-center hover:bg-[#E3A21A] transition-colors cursor-pointer shrink-0 z-20"
        >
          <ChevronLeft className="w-5 h-5 text-[#1D1B16]" />
        </button>

        {/* Main Tactile Spotlight Card (Brets-inspired layout with mobile swipe) */}
        <motion.div
          drag={reduced ? false : 'x'}
          dragConstraints={{ left: 0, right: 0 }}
          dragElastic={0.22}
          onDragEnd={(_e, info) => {
            if (info.offset.x < -40) stepSlide(1);
            else if (info.offset.x > 40) stepSlide(-1);
          }}
          className="relative w-full max-w-[960px] rounded-[22px] sm:rounded-[28px] bg-white border-2 border-[#1D1B16] shadow-[4px_4px_0px_#1D1B16] sm:shadow-[6px_6px_0px_#1D1B16] p-4 sm:p-8 md:p-10 overflow-visible"
        >
          <div className="grid grid-cols-1 md:grid-cols-12 gap-4 sm:gap-6 md:gap-8 items-center">
            {/* Overlapping kinetic product frame */}
            <div className="md:col-span-5 flex justify-center relative">
              <AnimatePresence mode="wait" custom={direction}>
                <motion.div
                  key={active.id}
                  custom={direction}
                  variants={reduced ? undefined : spotlightSlideVariants}
                  initial={reduced ? undefined : 'enter'}
                  animate="center"
                  exit={reduced ? undefined : 'exit'}
                  whileHover={reduced ? undefined : { rotate: 0, scale: 1.03 }}
                  className="relative w-full max-w-[235px] sm:max-w-[300px] aspect-[4/5] rounded-[20px] sm:rounded-[24px] overflow-hidden border-2 border-[#1D1B16] shadow-[4px_4px_0px_#E3A21A] sm:shadow-[5px_5px_0px_#E3A21A] bg-[#F2E2B8] cursor-pointer"
                  onClick={() => onNavigate(active.slug)}
                >
                  <img
                    src={active.images[0]}
                    alt={lang === 'ta' ? active.nameTa : active.nameEn}
                    className="w-full h-full object-contain bg-[#F8F1DF] p-2"
                  />
                  <div className="absolute top-2.5 sm:top-3 left-2.5 sm:left-3 px-2.5 sm:px-3 py-0.5 sm:py-1 rounded-lg bg-[#E3A21A] border-2 border-[#1D1B16] text-[10px] sm:text-[11px] font-punch font-extrabold uppercase tracking-wider text-[#1D1B16]">
                    {active.useType === 'chekku_oils'
                      ? (lang === 'ta' ? '14 RPM செக்கு' : '14 RPM Fresh Batch')
                      : active.useType === 'sprouted_mixes'
                        ? (lang === 'ta' ? 'முளைகட்டிய மாவு' : 'Sprouted Heritage Mix')
                        : (lang === 'ta' ? 'ஆரா சத்து & சர்க்கரை' : '40+ Ingredient Pantry')}
                  </div>
                  <div className="absolute inset-x-0 bottom-0 p-2.5 sm:p-3 bg-gradient-to-t from-[#1D1B16]/85 via-[#1D1B16]/40 to-transparent text-[#FFF6DE] flex items-center justify-between">
                    <span className="text-xs font-semibold">{defaultVariant?.sizeLabel}</span>
                    <span className="font-mono-num text-sm sm:text-base font-bold text-[#E3A21A]">
                      {defaultVariant ? formatINR(defaultVariant.pricePaise) : ''}
                    </span>
                  </div>
                </motion.div>
              </AnimatePresence>
            </div>

            {/* Right Interactive Aroma / Purity Card Specs */}
            <div className="md:col-span-7 flex flex-col gap-4">
              <div>
                <div className="text-xs font-punch font-extrabold uppercase tracking-[0.18em] text-[#4B2E1A]/75">
                  {lang === 'ta' ? 'சுவை & தரம்' : 'AROMA & PURITY PROFILE'}
                </div>
                <h3
                  className="font-punch text-3xl sm:text-4xl font-extrabold uppercase tracking-tight mt-1 leading-[1.05]"
                  style={{ color: titleAccent }}
                >
                  {lang === 'ta' ? active.nameTa : active.nameEn}
                </h3>
                <p className="text-xs sm:text-sm text-[#4B2E1A]/85 mt-1.5">
                  {lang === 'ta' ? active.attributes.bestForTa : active.attributes.bestForEn} ·{' '}
                  <span className="font-semibold text-[#1F4D36]">
                    {lang === 'ta' ? active.attributes.purityBadgeTa : active.attributes.purityBadgeEn}
                  </span>
                </p>
              </div>

              {/* Lab Grade Row (Brets Nutri-score style tactile scale) */}
              <div className="flex items-center justify-between py-2 border-y border-[#1D1B16]/12">
                <span className="text-xs font-bold uppercase tracking-wide text-[#1D1B16]">
                  {lang === 'ta' ? 'ஆய்வக தரம்' : 'Lab Purity Grade'}
                </span>
                <div className="flex items-center gap-1.5">
                  {purityGrades.map((grade, gIdx) => (
                    <span
                      key={grade}
                      className={`w-8 h-8 rounded-full flex items-center justify-center text-xs font-punch font-extrabold ${
                        gIdx === 0
                          ? 'bg-[#E3A21A] text-[#1D1B16] border-2 border-[#1D1B16] shadow-[2px_2px_0_#1D1B16]'
                          : 'text-[#4B2E1A]/45 font-semibold'
                      }`}
                    >
                      {grade}
                    </span>
                  ))}
                </div>
              </div>

              {/* Aroma & Strength Segmented Bar */}
              <div className="space-y-1.5">
                <div className="flex justify-between text-xs font-bold text-[#1D1B16]">
                  <span>{lang === 'ta' ? 'மென்மை' : 'Mild'}</span>
                  <span className="text-[#4B2E1A]/70 uppercase tracking-wider text-[11px]">
                    {lang === 'ta' ? 'மணம் வலிமை' : 'Nutty Aroma Strength'}
                  </span>
                  <span>{lang === 'ta' ? 'வலிமை' : 'Bold'}</span>
                </div>
                <div className="grid grid-cols-5 gap-1.5 p-1 rounded-full border-2 border-[#1D1B16] bg-[#FFF6DE]">
                  {strengthSegments.map((seg) => (
                    <div
                      key={seg}
                      className={`h-3.5 rounded-full transition-colors duration-300 ${
                        seg <= active.attributes.strength ? 'bg-[#1F4D36]' : 'bg-[#DDEBCB]/60'
                      }`}
                    />
                  ))}
                </div>
              </div>

              {/* Slow Press Heritage Slider Bar */}
              <div className="space-y-1.5">
                <div className="flex justify-between text-xs font-bold text-[#1D1B16]">
                  <span>{lang === 'ta' ? 'பாரம்பரிய செக்கு' : 'Classic Heritage'}</span>
                  <span>{lang === 'ta' ? 'குளிர் ஆட்டல்' : '42°C Max Cold Press'}</span>
                </div>
                <div className="h-5 rounded-full border-2 border-[#1D1B16] bg-[#FFF6DE] p-0.5 flex items-center">
                  <motion.div
                    key={active.id}
                    initial={reduced ? { width: '78%' } : { width: '30%' }}
                    animate={{ width: `${58 + (active.attributes.strength * 8)}%` }}
                    transition={{ duration: 0.55, ease: MOTION_TOKENS.ease.enter }}
                    className="h-full rounded-full bg-[#E3A21A] border border-[#1D1B16]"
                  />
                </div>
              </div>

              {/* Tactile Actions */}
              <div className="pt-2 flex flex-wrap items-center gap-3">
                {defaultVariant && (
                  <button
                    type="button"
                    onClick={(e) => onAddToCart(active.id, defaultVariant.id, e.currentTarget.getBoundingClientRect())}
                    className="flex-1 min-w-[180px] min-h-[48px] px-6 rounded-2xl bg-[#E3A21A] hover:bg-[#f0b128] text-[#1D1B16] font-punch font-extrabold uppercase tracking-wide text-sm border-2 border-[#1D1B16] shadow-[3px_3px_0px_#1D1B16] active:translate-y-0.5 active:shadow-[1px_1px_0px_#1D1B16] transition-all flex items-center justify-center gap-2 cursor-pointer"
                  >
                    <ShoppingBag className="w-4 h-4" />
                    {lang === 'ta' ? 'கூடையில் சேர்க்க' : `Add ${defaultVariant.sizeLabel} · ${formatINR(defaultVariant.pricePaise)}`}
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => onQuickView(active)}
                  className="min-h-[48px] px-4 rounded-2xl bg-[#FFF6DE] hover:bg-[#F2E2B8] text-[#1D1B16] font-semibold text-sm border-2 border-[#1D1B16] shadow-[3px_3px_0px_#1D1B16] transition-all flex items-center gap-1.5 cursor-pointer"
                >
                  <Eye className="w-4 h-4" />
                  {lang === 'ta' ? 'விரைவு பார்வை' : 'Quick View'}
                </button>
              </div>
            </div>
          </div>
        </motion.div>

        {/* Next square tactile button */}
        <button
          type="button"
          onClick={() => stepSlide(1)}
          aria-label="Next featured oil"
          className="hidden sm:flex w-12 h-12 rounded-2xl bg-[#FFF6DE] tactile-card-sm items-center justify-center hover:bg-[#E3A21A] transition-colors cursor-pointer shrink-0 z-20"
        >
          <ChevronRight className="w-5 h-5 text-[#1D1B16]" />
        </button>
      </div>

      {/* Tactile selector dots & mobile arrows */}
      <div className="mt-6 flex items-center justify-center gap-2 flex-wrap">
        <button
          type="button"
          onClick={() => stepSlide(-1)}
          aria-label="Previous featured oil"
          className="sm:hidden w-10 h-10 rounded-xl bg-[#FFF6DE] tactile-card-sm flex items-center justify-center cursor-pointer"
        >
          <ChevronLeft className="w-4 h-4" />
        </button>
        {spotlightProducts.map((p, pIdx) => (
          <button
            key={p.id}
            type="button"
            onClick={() => {
              setDirection(pIdx > idx ? 1 : -1);
              setIdx(pIdx);
            }}
            className={`min-h-[36px] px-3.5 rounded-full text-xs font-bold transition-all cursor-pointer border-2 border-[#1D1B16] ${
              pIdx === idx % spotlightProducts.length
                ? 'bg-[#1F4D36] text-[#FFF6DE] shadow-[2px_2px_0_#1D1B16]'
                : 'bg-white text-[#1D1B16] hover:bg-[#F2E2B8]'
            }`}
          >
            {(lang === 'ta' ? p.nameTa : p.nameEn)
              .replace(/^(Chekku|Sprouted|செக்கு|முளைகட்டிய)\s+/i, '')
              .split(' ')
              .slice(0, 2)
              .join(' ')}
          </button>
        ))}
        <button
          type="button"
          onClick={() => stepSlide(1)}
          aria-label="Next featured oil"
          className="sm:hidden w-10 h-10 rounded-xl bg-[#FFF6DE] tactile-card-sm flex items-center justify-center cursor-pointer"
        >
          <ChevronRight className="w-4 h-4" />
        </button>
      </div>
    </div>
  );
};

/**
 * 12. Kervan-Inspired Circular Emblem Orbit Showcase (Pollachi Mill Process)
 */
export const KervanOrbitShowcase: React.FC<{
  lang: Language;
  title: string;
  images: { heroMill: string; groundnut: string; sesame: string; coconut: string; sproutedMix: string };
  onPlayVideo: () => void;
  onExploreProcess: () => void;
}> = ({ lang, title, images, onPlayVideo, onExploreProcess }) => {
  const orbitRef = useRef<HTMLDivElement | null>(null);
  const reduced = useReducedMotionSetting();

  useEffect(() => {
    const el = orbitRef.current;
    if (!el || reduced) return;
    const ctx = gsap.context(() => {
      gsap.fromTo(
        '.orbit-satellite',
        { y: 14 },
        {
          y: -14,
          ease: 'none',
          stagger: 0.12,
          scrollTrigger: {
            trigger: el,
            start: 'top bottom',
            end: 'bottom top',
            scrub: 0.8,
          },
        }
      );
    }, el);
    return () => ctx.revert();
  }, [reduced]);

  return (
    <div ref={orbitRef} className="grid grid-cols-1 lg:grid-cols-12 gap-8 lg:gap-10 items-center">
      {/* Left Narrative + Rounded Video Preview Card (Kervan style) */}
      <div className="lg:col-span-5 space-y-5">
        <div className="inline-flex items-center gap-2 text-xs font-punch font-extrabold uppercase tracking-[0.18em] text-[#1F4D36]">
          <Sparkles className="w-3.5 h-3.5 text-[#E3A21A]" />
          {lang === 'ta' ? 'பொள்ளாச்சி மரச்செக்கு' : 'POLLACHI VAAGAI WOOD MILL'}
        </div>
        <h2 className="font-display text-3xl sm:text-4xl md:text-5xl font-bold text-[#1D1B16] leading-[1.08]">
          {title}
        </h2>
        <p className="text-sm sm:text-base text-[#4B2E1A]/90 leading-relaxed">
          {lang === 'ta'
            ? '14 RPM மெதுவான வாகை மரச்செக்கில் 42°C-க்கு மிகாமல் ஆட்டப்படுவதால் இயற்கையான வைட்டமின் E மற்றும் நறுமணம் முழுமையாகப் பாதுகாக்கப்படுகிறது.'
            : 'Crushed at a serene 14 RPM inside seasoned Vaagai wood mortars with zero friction heat above 42°C—preserving raw Vitamin E, polyphenols, and unmistakable heritage aroma.'}
        </p>

        {/* Rounded Dark Video Preview Card + Spin Metric */}
        <div className="flex flex-col sm:flex-row items-stretch gap-3">
          <button
            type="button"
            onClick={onPlayVideo}
            className="group relative rounded-2xl overflow-hidden border-2 border-[#1D1B16] shadow-[4px_4px_0_#1D1B16] bg-[#1D1B16] text-left flex-1 min-h-[104px] p-4 flex items-center gap-3.5 cursor-pointer hover:-translate-y-0.5 transition-transform"
          >
            <img
              src={images.heroMill}
              alt="Pollachi Wooden Chekku"
              className="absolute inset-0 w-full h-full object-cover opacity-45 group-hover:scale-105 transition-transform duration-500"
            />
            <span className="relative z-10 w-12 h-12 rounded-full bg-[#C7402D] text-[#FFF6DE] border-2 border-[#FFF6DE] flex items-center justify-center shrink-0 group-hover:scale-105 transition-transform">
              <Play className="w-5 h-5 fill-current ml-0.5" />
            </span>
            <div className="relative z-10 text-[#FFF6DE]">
              <div className="font-bold text-sm">{lang === 'ta' ? '45s செக்கு ஆட்டல் வீடியோ' : '45s Mill Tour Film'}</div>
              <div className="text-[11px] text-[#F2E2B8] mt-0.5">{lang === 'ta' ? 'நேரடி மரச்செக்கு செயல்முறை' : 'Watch raw seeds become gold'}</div>
            </div>
          </button>

          <button
            type="button"
            onClick={onExploreProcess}
            className="rounded-2xl bg-[#1F4D36] text-[#FFF6DE] border-2 border-[#1D1B16] shadow-[4px_4px_0_#1D1B16] px-5 py-3 flex items-center justify-center gap-3 hover:bg-[#163a28] transition-colors cursor-pointer"
          >
            <WoodenChekkuSpin size={54} />
            <div className="text-left">
              <div className="font-mono-num text-lg font-bold text-[#E3A21A]">14 RPM</div>
              <div className="text-[11px] font-medium text-[#DDEBCB] whitespace-nowrap">7-Stage Guide →</div>
            </div>
          </button>
        </div>
      </div>

      {/* Right Signature Orbit Sphere (Kervan red/gold circle + floating cutout pods) */}
      <div className="lg:col-span-7 relative flex items-center justify-center py-6 sm:py-10 overflow-hidden sm:overflow-visible">
        {/* Giant bold brand sphere */}
        <div className="relative w-[235px] h-[235px] sm:w-[340px] sm:h-[340px] rounded-full bg-[#C7402D] border-3 border-[#1D1B16] shadow-[5px_5px_0_#1D1B16] sm:shadow-[8px_8px_0_#1D1B16] flex items-center justify-center">
          <div className="w-[84%] h-[84%] rounded-full border-2 border-dashed border-[#FFF6DE]/40 flex flex-col items-center justify-center text-center p-4 sm:p-6 text-[#FFF6DE]">
            <WoodenChekkuSpin size={84} />
            <span className="font-punch font-extrabold uppercase tracking-wider text-[10px] sm:text-xs text-[#E3A21A] mt-1.5 sm:mt-2">
              {lang === 'ta' ? 'குளிர் அழுத்த சத்தியம்' : 'COLD PRESSED BELOW 42°C'}
            </span>
            <p className="text-[11px] sm:text-xs text-[#FFF6DE]/90 mt-1 max-w-[160px] sm:max-w-[180px]">
              {lang === 'ta' ? 'ரசாயனம் இல்லை · வெப்ப சுத்திகரிப்பு இல்லை' : 'Zero hexane · Zero bleaching · Zero refining'}
            </p>
          </div>

          {/* 4 Orbiting Brochure Pack Pods */}
          <div className="orbit-satellite absolute -top-3 -left-3 sm:-top-5 sm:-left-10 w-18 h-18 sm:w-28 sm:h-28 rounded-2xl overflow-hidden border-2 border-[#1D1B16] shadow-[3px_3px_0_#1D1B16] sm:shadow-[4px_4px_0_#1D1B16] bg-[#F8F1DF] -rotate-6 animate-float-slow">
            <img src={images.groundnut} alt="Chekku Groundnut Oil" className="w-full h-full object-contain p-1" />
          </div>
          <div
            className="orbit-satellite absolute -top-3 -right-3 sm:-top-4 sm:-right-10 w-16 h-16 sm:w-26 sm:h-26 rounded-full overflow-hidden border-2 border-[#1D1B16] shadow-[3px_3px_0_#1D1B16] sm:shadow-[4px_4px_0_#1D1B16] bg-[#F8F1DF] rotate-6 animate-float-slow"
            style={{ animationDelay: '0.8s' }}
          >
            <img src={images.sesame} alt="Chekku Gingelly Oil" className="w-full h-full object-contain p-1" />
          </div>
          <div
            className="orbit-satellite absolute -bottom-3 -left-3 sm:-bottom-5 sm:-left-8 w-16 h-16 sm:w-26 sm:h-26 rounded-full overflow-hidden border-2 border-[#1D1B16] shadow-[3px_3px_0_#1D1B16] sm:shadow-[4px_4px_0_#1D1B16] bg-[#F8F1DF] rotate-3 animate-float-slow"
            style={{ animationDelay: '1.4s' }}
          >
            <img src={images.coconut} alt="Chekku Coconut Oil" className="w-full h-full object-contain p-1" />
          </div>
          <div
            className="orbit-satellite absolute -bottom-4 -right-3 sm:-bottom-6 sm:-right-8 w-18 h-18 sm:w-28 sm:h-28 rounded-2xl overflow-hidden border-2 border-[#1D1B16] shadow-[3px_3px_0_#1D1B16] sm:shadow-[4px_4px_0_#1D1B16] bg-[#F8F1DF] -rotate-3 animate-float-slow"
            style={{ animationDelay: '2.1s' }}
          >
            <img src={images.sproutedMix} alt="Sprouted Ulundhu Kali Mix" className="w-full h-full object-contain p-1" />
          </div>
        </div>
      </div>
    </div>
  );
};

/**
 * 13. Hero Slide-Up Swap Card Deck (Starts with Chekku Coconut Oil, supports Auto Slide-Up + Manual Swap/Drag Up)
 */
export const HeroSlideUpCardDeck: React.FC<{
  products: Product[];
  lang: Language;
  accentImage: string;
  onAddToCart: (productId: string, variantId: string, rect?: DOMRect) => void;
  onNavigate: (slug: string) => void;
}> = ({ products, lang, accentImage, onAddToCart, onNavigate }) => {
  const reduced = useReducedMotionSetting();

  // Always prioritize Chekku Coconut Oil first in the deck
  const deckProducts = React.useMemo(() => {
    const coconut = products.find((p) => p.id === 'prod-coconut' || p.slug.includes('coconut'));
    if (!coconut) return products;
    return [coconut, ...products.filter((p) => p.id !== coconut.id)];
  }, [products]);

  const [deckIdx, setDeckIdx] = useState(0);
  const [swapDir, setSwapDir] = useState(1);
  const [autoPlay, setAutoPlay] = useState(true);
  const [hovered, setHovered] = useState(false);
  const [variantChoiceMap, setVariantChoiceMap] = useState<Record<string, string>>({});

  useEffect(() => {
    if (!autoPlay || hovered || reduced || deckProducts.length <= 1) return;
    const id = setInterval(() => {
      setSwapDir(1);
      setDeckIdx((i) => (i + 1) % deckProducts.length);
    }, 4200);
    return () => clearInterval(id);
  }, [autoPlay, hovered, reduced, deckProducts.length]);

  if (deckProducts.length === 0) return null;

  const total = deckProducts.length;
  const safeIdx = ((deckIdx % total) + total) % total;
  const activeProduct = deckProducts[safeIdx];
  const nextProduct = deckProducts[(safeIdx + 1) % total];
  const thirdProduct = deckProducts[(safeIdx + 2) % total];

  const defaultVariant = activeProduct.variants.find((v) => v.sizeLabel === '1 L') || activeProduct.variants[0];
  const chosenVariant =
    activeProduct.variants.find((v) => v.id === variantChoiceMap[activeProduct.id]) || defaultVariant;

  const swapUp = (manual = true) => {
    if (manual) {
      // keep manual responsiveness fluid
    }
    setSwapDir(1);
    setDeckIdx((i) => (i + 1) % total);
  };

  const swapDown = () => {
    setSwapDir(-1);
    setDeckIdx((i) => (i - 1 + total) % total);
  };

  const jumpTo = (targetIdx: number) => {
    setSwapDir(targetIdx >= safeIdx ? 1 : -1);
    setDeckIdx(targetIdx);
    setAutoPlay(false);
  };

  return (
    <div
      className="relative w-full max-w-[335px] sm:max-w-[365px] mx-auto lg:ml-auto lg:mr-0 select-none"
      onMouseEnter={() => setHovered(true)}
      onMouseLeave={() => setHovered(false)}
      aria-label="Chekku Coconut Oil and Brochure Slide Cards"
    >
      {/* Floating secondary bottle accent */}
      <div className="hidden sm:block absolute top-16 -left-9 w-16 h-16 rounded-2xl overflow-hidden border-2 border-[#1D1B16] shadow-[4px_4px_0_#E3A21A] bg-white -rotate-6 z-30 pointer-events-none">
        <img src={accentImage} alt="Cold pressed oil bottles" className="w-full h-full object-cover" />
      </div>

      {/* Stacked Deck Layers Behind Active Card */}
      <div className="relative pt-1 pb-5 sm:pb-6">
        {total > 2 && thirdProduct && (
          <div
            aria-hidden="true"
            className="absolute inset-x-3 top-4 bottom-1 rounded-[24px] sm:rounded-[28px] bg-[#E5D4AA] border-2 border-[#1D1B16] rotate-3 opacity-85 pointer-events-none"
          />
        )}
        {total > 1 && nextProduct && (
          <div
            aria-hidden="true"
            onClick={() => swapUp(true)}
            className="absolute inset-x-1.5 top-2.5 bottom-3 rounded-[24px] sm:rounded-[28px] bg-[#F2E2B8] border-2 border-[#1D1B16] shadow-[4px_4px_0_#1D1B16] sm:shadow-[5px_5px_0_#1D1B16] -rotate-2 opacity-95 cursor-pointer"
          />
        )}

        {/* Active Draggable / Swappable Top Card with Slide-Up Transition */}
        <div className="relative z-20 min-h-[345px] sm:min-h-[378px]">
          <AnimatePresence mode="wait" custom={swapDir} initial={false}>
            <motion.div
              key={activeProduct.id}
              custom={swapDir}
              variants={reduced ? undefined : heroSlideUpVariants}
              initial={reduced ? undefined : 'enter'}
              animate="center"
              exit={reduced ? undefined : 'exit'}
              drag={reduced || total <= 1 ? false : 'y'}
              dragConstraints={{ top: 0, bottom: 0 }}
              dragElastic={0.38}
              onDragEnd={(_e, info) => {
                if (info.offset.y < -34 || info.velocity.y < -220) {
                  setAutoPlay(false);
                  swapUp(true);
                } else if (info.offset.y > 34 || info.velocity.y > 220) {
                  setAutoPlay(false);
                  swapDown();
                }
              }}
              className="rounded-[24px] sm:rounded-[28px] bg-[#FFF6DE] text-[#1D1B16] p-3.5 sm:p-4 border-2 border-[#1D1B16] shadow-[5px_5px_0_#E3A21A] sm:shadow-[7px_7px_0_#E3A21A] cursor-grab active:cursor-grabbing"
            >
              {/* Drag Handle + Deck Counter */}
              <div className="flex items-center justify-between gap-2 mb-2.5">
                <span className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full bg-[#1F4D36] text-[#FFF6DE] text-[10px] font-mono-num font-bold border border-[#1D1B16]">
                  0{safeIdx + 1} / 0{total}
                </span>
                <span className="inline-flex items-center gap-1 text-[10px] font-punch font-extrabold uppercase tracking-wider text-[#4B2E1A]/80">
                  <ArrowUp className="w-3 h-3 text-[#C7402D]" />
                  {lang === 'ta' ? 'மேலே இழு / மாற்று' : 'Swipe or Swap'}
                </span>
              </div>

              {/* Studio Product Frame */}
              <button
                type="button"
                onClick={() => onNavigate(activeProduct.slug)}
                aria-label={`View ${lang === 'ta' ? activeProduct.nameTa : activeProduct.nameEn}`}
                className="w-full block text-left aspect-[4/3] rounded-[20px] overflow-hidden border-2 border-[#1D1B16] bg-[#F8F1DF] cursor-pointer relative group"
              >
                <img
                  src={getVariantImage(activeProduct, chosenVariant)}
                  alt={`${lang === 'ta' ? activeProduct.nameTa : activeProduct.nameEn} ${chosenVariant?.sizeLabel || ''}`.trim()}
                  className="w-full h-full object-contain p-2 group-hover:scale-105 transition-transform duration-300"
                />
                <span className="absolute top-2.5 right-2.5 px-2 py-0.5 rounded-lg bg-white/95 text-[#1D1B16] text-[10px] font-bold border border-[#1D1B16]">
                  {activeProduct.rating.toFixed(1)} ★
                </span>
                {nextProduct && (
                  <span className="absolute bottom-2 left-2.5 px-2 py-0.5 rounded-md bg-[#FFF6DE]/95 border border-[#1D1B16]/40 text-[10px] font-semibold text-[#4B2E1A] truncate max-w-[72%]">
                    Next: {nextProduct.nameEn.replace(/^Chekku\s+/i, '')}
                  </span>
                )}
              </button>

              {/* Info & Variant Switcher */}
              <div className="mt-3 space-y-2">
                <div>
                  <div className="text-[10px] font-punch font-extrabold uppercase tracking-wider text-[#1F4D36]">
                    {activeProduct.id === 'prod-coconut'
                      ? (lang === 'ta' ? 'முதன்மை செக்கு தேங்காய்' : 'SIGNATURE CHEKKU PRESS')
                      : (lang === 'ta' ? 'இன்றைய ஆரா தயாரிப்பு' : 'TODAY’S FRESH BATCH')}
                  </div>
                  <button
                    type="button"
                    onClick={() => onNavigate(activeProduct.slug)}
                    className="font-display font-bold text-base leading-snug text-left hover:text-[#1F4D36] cursor-pointer line-clamp-1"
                  >
                    {lang === 'ta' ? activeProduct.nameTa : activeProduct.nameEn}
                  </button>
                </div>

                {/* Variant Size Pills if multiple */}
                {activeProduct.variants.length > 1 && chosenVariant && (
                  <div className="flex items-center gap-1.5">
                    {activeProduct.variants.map((v) => (
                      <button
                        key={v.id}
                        type="button"
                        onClick={() => setVariantChoiceMap((prev) => ({ ...prev, [activeProduct.id]: v.id }))}
                        className={`px-2.5 py-0.5 rounded-full text-[11px] font-bold border cursor-pointer transition-colors ${
                          v.id === chosenVariant.id
                            ? 'bg-[#1F4D36] text-[#FFF6DE] border-[#1D1B16]'
                            : 'bg-white text-[#4B2E1A] border-[#4B2E1A]/25 hover:bg-[#F2E2B8]'
                        }`}
                      >
                        {v.sizeLabel}
                      </button>
                    ))}
                  </div>
                )}

                {chosenVariant && (
                  <div className="flex items-center justify-between gap-2 pt-1.5 border-t border-[#1D1B16]/12">
                    <div className="text-sm text-[#4B2E1A] font-mono-num font-bold">
                      {chosenVariant.sizeLabel} · {formatINR(chosenVariant.pricePaise)}
                    </div>
                    <button
                      type="button"
                      onClick={(e) =>
                        onAddToCart(activeProduct.id, chosenVariant.id, e.currentTarget.getBoundingClientRect())
                      }
                      className="shrink-0 min-h-[38px] px-4 rounded-xl bg-[#E3A21A] hover:bg-[#f0b128] text-[#1D1B16] font-punch font-extrabold text-xs uppercase border-2 border-[#1D1B16] shadow-[2px_2px_0_#1D1B16] cursor-pointer"
                    >
                      + Add
                    </button>
                  </div>
                )}
              </div>
            </motion.div>
          </AnimatePresence>
        </div>
      </div>

      {/* Manual Swap Controls + Auto/Manual Mode Bar */}
      <div className="relative z-20 flex items-center justify-between gap-2 rounded-2xl bg-[#FFF6DE]/95 text-[#1D1B16] border-2 border-[#1D1B16] shadow-[4px_4px_0_#1D1B16] p-2">
        <div className="flex items-center gap-1.5">
          <button
            type="button"
            onClick={() => {
              setAutoPlay(false);
              swapDown();
            }}
            aria-label="Previous slide card"
            className="w-9 h-9 rounded-xl bg-white hover:bg-[#F2E2B8] border-2 border-[#1D1B16] flex items-center justify-center cursor-pointer"
          >
            <ArrowDown className="w-4 h-4" />
          </button>
          <button
            type="button"
            onClick={() => {
              setAutoPlay(false);
              swapUp(true);
            }}
            aria-label="Swap card slide up"
            className="h-9 px-3 rounded-xl bg-[#E3A21A] hover:bg-[#f0b128] border-2 border-[#1D1B16] text-xs font-punch font-extrabold uppercase flex items-center gap-1 cursor-pointer"
          >
            <ArrowUp className="w-3.5 h-3.5" />
            <span>{lang === 'ta' ? 'அடுத்தது' : 'Swap Up'}</span>
          </button>
        </div>

        {/* Manual / Auto toggle button */}
        <button
          type="button"
          onClick={() => setAutoPlay((a) => !a)}
          aria-label={autoPlay ? 'Switch to manual card mode' : 'Enable auto slide animation'}
          className={`h-9 px-2.5 rounded-xl border-2 border-[#1D1B16] text-[11px] font-bold flex items-center gap-1 cursor-pointer transition-colors ${
            autoPlay ? 'bg-[#1F4D36] text-[#FFF6DE]' : 'bg-white text-[#1D1B16] hover:bg-[#F2E2B8]'
          }`}
        >
          {autoPlay ? <Pause className="w-3 h-3" /> : <Play className="w-3 h-3" />}
          <span>{autoPlay ? 'Auto' : 'Manual'}</span>
        </button>
      </div>

      {/* Quick Card Dots */}
      <div className="mt-2.5 flex items-center justify-center gap-1.5 flex-wrap">
        {deckProducts.map((p, idx) => (
          <button
            key={p.id}
            type="button"
            aria-label={`Select card ${p.nameEn}`}
            onClick={() => jumpTo(idx)}
            className={`h-2.5 rounded-full transition-all border border-[#1D1B16] cursor-pointer ${
              idx === safeIdx ? 'w-6 bg-[#E3A21A]' : 'w-2.5 bg-[#FFF6DE]/70 hover:bg-[#FFF6DE]'
            }`}
          />
        ))}
      </div>
    </div>
  );
};
