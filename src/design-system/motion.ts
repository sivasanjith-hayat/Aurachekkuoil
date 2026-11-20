import { useEffect, useState } from 'react';
import type { Transition, Variants } from 'motion/react';

/**
 * Section 15.2 Timing and Curve Tokens
 */
export const MOTION_TOKENS = {
  duration: {
    instant: 0.1, // 100ms - Button press, checkbox
    fast: 0.16, // 160ms - Hover, tooltip, chip
    base: 0.24, // 240ms - Cards, dropdowns, tabs
    slow: 0.4, // 400ms - Drawers, modals, page parts
    slower: 0.7, // 700ms - Hero text, big reveals
    hero: 1.2, // 1200ms - Counters, signature moments
  },
  ease: {
    standard: [0.2, 0, 0, 1] as [number, number, number, number],
    enter: [0, 0, 0.2, 1] as [number, number, number, number],
    exit: [0.4, 0, 1, 1] as [number, number, number, number],
  },
  spring: {
    type: 'spring' as const,
    stiffness: 300,
    damping: 24,
  } satisfies Transition,
  tactileSpring: {
    type: 'spring' as const,
    stiffness: 380,
    damping: 22,
  } satisfies Transition,
  staggerGap: 0.05,
};

export function useReducedMotionSetting(override?: boolean): boolean {
  const [osPrefers, setOsPrefers] = useState(false);

  useEffect(() => {
    if (typeof window === 'undefined' || !window.matchMedia) return;
    const mq = window.matchMedia('(prefers-reduced-motion: reduce)');
    setOsPrefers(mq.matches);
    const listener = (e: MediaQueryListEvent) => setOsPrefers(e.matches);
    mq.addEventListener('change', listener);
    return () => mq.removeEventListener('change', listener);
  }, []);

  return Boolean(override || osPrefers);
}

export const fadeVariants: Variants = {
  initial: { opacity: 0 },
  animate: { opacity: 1, transition: { duration: MOTION_TOKENS.duration.base, ease: MOTION_TOKENS.ease.enter } },
  exit: { opacity: 0, transition: { duration: MOTION_TOKENS.duration.fast, ease: MOTION_TOKENS.ease.exit } },
};

export const riseVariants: Variants = {
  initial: { opacity: 0, y: 12 },
  animate: { opacity: 1, y: 0, transition: { duration: MOTION_TOKENS.duration.base, ease: MOTION_TOKENS.ease.enter } },
  exit: { opacity: 0, y: 6, transition: { duration: MOTION_TOKENS.duration.fast, ease: MOTION_TOKENS.ease.exit } },
};

export const scrollRevealVariants: Variants = {
  hidden: { opacity: 0, y: 24 },
  visible: {
    opacity: 1,
    y: 0,
    transition: { duration: MOTION_TOKENS.duration.slow, ease: MOTION_TOKENS.ease.enter },
  },
};

export const staggerContainerVariants: Variants = {
  hidden: { opacity: 0 },
  visible: {
    opacity: 1,
    transition: { staggerChildren: MOTION_TOKENS.staggerGap },
  },
};

export const drawerRightVariants: Variants = {
  initial: { x: '100%', opacity: 0.8 },
  animate: { x: 0, opacity: 1, transition: { duration: MOTION_TOKENS.duration.slow, ease: MOTION_TOKENS.ease.standard } },
  exit: { x: '100%', opacity: 0.8, transition: { duration: MOTION_TOKENS.duration.base, ease: MOTION_TOKENS.ease.exit } },
};

export const drawerLeftVariants: Variants = {
  initial: { x: '-100%', opacity: 0.8 },
  animate: { x: 0, opacity: 1, transition: { duration: MOTION_TOKENS.duration.slow, ease: MOTION_TOKENS.ease.standard } },
  exit: { x: '-100%', opacity: 0.8, transition: { duration: MOTION_TOKENS.duration.base, ease: MOTION_TOKENS.ease.exit } },
};

export const modalVariants: Variants = {
  initial: { opacity: 0, scale: 0.96, y: 12 },
  animate: { opacity: 1, scale: 1, y: 0, transition: { duration: MOTION_TOKENS.duration.base, ease: MOTION_TOKENS.ease.enter } },
  exit: { opacity: 0, scale: 0.97, y: 8, transition: { duration: MOTION_TOKENS.duration.fast, ease: MOTION_TOKENS.ease.exit } },
};

export const sheetVariants: Variants = {
  initial: { y: '100%' },
  animate: { y: 0, transition: { duration: MOTION_TOKENS.duration.slow, ease: MOTION_TOKENS.ease.standard } },
  exit: { y: '100%', transition: { duration: MOTION_TOKENS.duration.base, ease: MOTION_TOKENS.ease.exit } },
};

export const springPopVariants: Variants = {
  initial: { scale: 0.8, opacity: 0 },
  animate: { scale: 1, opacity: 1, transition: MOTION_TOKENS.spring },
};

export const shakeAnimation = {
  x: [0, -6, 6, -4, 4, 0],
  transition: { duration: 0.32 },
};

export const spotlightSlideVariants: Variants = {
  enter: (direction: number) => ({
    x: direction > 0 ? 48 : -48,
    rotate: direction > 0 ? 3 : -3,
    scale: 0.94,
    opacity: 0,
  }),
  center: {
    x: 0,
    rotate: -2,
    scale: 1,
    opacity: 1,
    transition: { type: 'spring', stiffness: 280, damping: 24 },
  },
  exit: (direction: number) => ({
    x: direction > 0 ? -48 : 48,
    rotate: direction > 0 ? -3 : 3,
    scale: 0.94,
    opacity: 0,
    transition: { duration: 0.18 },
  }),
};

export const heroSlideUpVariants: Variants = {
  enter: (direction: number) => ({
    y: direction >= 0 ? 44 : -56,
    scale: 0.94,
    rotate: direction >= 0 ? 1.8 : -2,
    opacity: 0,
  }),
  center: {
    y: 0,
    scale: 1,
    rotate: 0,
    opacity: 1,
    transition: { type: 'spring', stiffness: 330, damping: 25 },
  },
  exit: (direction: number) => ({
    y: direction >= 0 ? -96 : 44,
    scale: 0.92,
    rotate: direction >= 0 ? -3 : 2,
    opacity: 0,
    transition: { duration: 0.22, ease: [0.2, 0, 0, 1] },
  }),
};

/**
 * Optional chime helper (used only when sound toggle is explicitly enabled by user/admin)
 */
export function playGentleChime(kind: 'order' | 'coin' | 'scan_ok' | 'scan_err') {
  try {
    const AudioCtx = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
    if (!AudioCtx) return;
    const ctx = new AudioCtx();
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.connect(gain);
    gain.connect(ctx.destination);
    if (kind === 'scan_err') {
      osc.type = 'sawtooth';
      osc.frequency.setValueAtTime(190, ctx.currentTime);
    } else if (kind === 'coin') {
      osc.type = 'sine';
      osc.frequency.setValueAtTime(880, ctx.currentTime);
      osc.frequency.exponentialRampToValueAtTime(1320, ctx.currentTime + 0.14);
    } else {
      osc.type = 'triangle';
      osc.frequency.setValueAtTime(587.33, ctx.currentTime);
      osc.frequency.setValueAtTime(880, ctx.currentTime + 0.1);
    }
    gain.gain.setValueAtTime(0.08, ctx.currentTime);
    gain.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + 0.25);
    osc.start();
    osc.stop(ctx.currentTime + 0.26);
  } catch {
    // AudioContext blocked or unsupported
  }
}
