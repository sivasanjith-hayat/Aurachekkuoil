import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Gauge, Pause, Play, Power, Thermometer } from 'lucide-react';
import type { Language } from '../shared/types';
import { useReducedMotionSetting } from '../design-system/motion';
import {
  advanceDrumAngle,
  CHEKKU_PART_HOTSPOTS,
  CHEKKU_SEED_PROFILES,
  computePestlePulse,
  projectCylinderPoint,
  type ChekkuPartId,
  type ChekkuSeedId,
} from '../shared/chekkuSimulation';

interface SeedParticleSpec {
  id: number;
  baseAngle: number;
  ringRatio: number;
  rx: number;
  ry: number;
  rotOffset: number;
  yJitter: number;
}

const SEED_PARTICLES: SeedParticleSpec[] = Array.from({ length: 30 }, (_, i) => ({
  id: i,
  baseAngle: (i * 137.5) % 360,
  ringRatio: 0.3 + ((i * 23) % 62) / 100,
  rx: 4.5 + (i % 3) * 1.2,
  ry: 2.4 + (i % 2) * 0.95,
  rotOffset: (i * 43) % 180,
  yJitter: ((i % 5) - 2) * 1.3,
}));

const DRUM_SEAM_ANGLES = [0, 45, 90, 135, 180, 225, 270, 315];
const DRUM_SHEEN_ANGLES = [12, 84, 156, 228, 300];
const WOOD_STREAK_ANGLES = [0, 45, 90, 135, 180, 225, 270, 315];
const FLANGE_BOLT_ANGLES = [0, 60, 120, 180, 240, 300];

const DRUM_CX = 248;
const DRUM_RIM_Y = 148;
const DRUM_WALL_BOT_Y = 196;
const DRUM_CONE_BOT_Y = 232;
const DRUM_TOP_RX = 122;
const DRUM_TOP_RY = 26;
const DRUM_BOT_RX = 57;
const DRUM_BOT_RY = 14;

/**
 * Interactive, anatomically faithful Rotary Wooden Chekku (Mara Chekku) machine
 * modeled 1:1 on the real Madurai stainless-steel rotating drum + Vaagai wood oil press.
 */
export const AuthenticChekkuMachine: React.FC<{
  lang: Language;
  compact?: boolean;
}> = ({ lang, compact = false }) => {
  const reduced = useReducedMotionSetting();
  const [seedId, setSeedId] = useState<ChekkuSeedId>('groundnut');
  const [isRunning, setIsRunning] = useState<boolean>(!reduced);
  const [slowMo, setSlowMo] = useState<boolean>(false);
  const [activePart, setActivePart] = useState<ChekkuPartId>('drum');
  const [drumAngle, setDrumAngle] = useState<number>(28);

  const rootRef = useRef<HTMLDivElement | null>(null);
  const lastFrameRef = useRef<number | null>(null);
  const lastCommitRef = useRef<number>(0);
  const [inView, setInView] = useState<boolean>(true);
  const seed = CHEKKU_SEED_PROFILES[seedId];
  const effectiveRpm = slowMo ? 5 : seed.rpm;

  useEffect(() => {
    const el = rootRef.current;
    if (!el || typeof IntersectionObserver === 'undefined') return;
    const obs = new IntersectionObserver(
      (entries) => {
        setInView(entries[0]?.isIntersecting ?? true);
      },
      { threshold: 0.05 }
    );
    obs.observe(el);
    return () => obs.disconnect();
  }, []);

  useEffect(() => {
    if (reduced || !isRunning || !inView) {
      lastFrameRef.current = null;
      return;
    }
    let rafId = 0;
    const tick = (now: number) => {
      if (lastFrameRef.current === null) {
        lastFrameRef.current = now;
        lastCommitRef.current = now;
      } else if (now - lastCommitRef.current >= 32) {
        const dt = now - lastFrameRef.current;
        lastFrameRef.current = now;
        lastCommitRef.current = now;
        setDrumAngle((prev) => advanceDrumAngle(prev, dt, effectiveRpm, true));
      }
      rafId = requestAnimationFrame(tick);
    };
    rafId = requestAnimationFrame(tick);
    return () => {
      cancelAnimationFrame(rafId);
      lastFrameRef.current = null;
    };
  }, [reduced, isRunning, inView, effectiveRpm]);

  const pulse = useMemo(() => computePestlePulse(drumAngle, isRunning && !reduced), [drumAngle, isRunning, reduced]);

  // Project swirling seeds inside the open rotating stainless-steel drum cavity
  const { backSeeds, frontSeeds } = useMemo(() => {
    const back: Array<SeedParticleSpec & { x: number; y: number; scale: number }> = [];
    const front: Array<SeedParticleSpec & { x: number; y: number; scale: number }> = [];
    for (const p of SEED_PARTICLES) {
      const a = (p.baseAngle + drumAngle) % 360;
      const proj = projectCylinderPoint(
        a,
        (DRUM_TOP_RX - 14) * p.ringRatio,
        (DRUM_TOP_RY - 3) * p.ringRatio,
        DRUM_CX,
        DRUM_RIM_Y + 7 + p.yJitter
      );
      const item = { ...p, x: proj.x, y: proj.y, scale: proj.scale };
      if (proj.depth < 0) back.push(item);
      else front.push(item);
    }
    return { backSeeds: back, frontSeeds: front };
  }, [drumAngle]);

  // High-contrast moving chrome specular reflection bands across the rotating silver drum wall
  const drumSheenStrips = useMemo(() => {
    return DRUM_SHEEN_ANGLES.map((offset, idx) => {
      const a = (offset + drumAngle) % 360;
      const top = projectCylinderPoint(a, DRUM_TOP_RX - 1.5, DRUM_TOP_RY, DRUM_CX, DRUM_RIM_Y);
      const mid = projectCylinderPoint(a, DRUM_TOP_RX - 2.5, DRUM_TOP_RY, DRUM_CX, DRUM_WALL_BOT_Y);
      const bot = projectCylinderPoint(a, DRUM_BOT_RX, DRUM_BOT_RY, DRUM_CX, DRUM_CONE_BOT_Y);
      return { idx, top, mid, bot, isDark: idx % 2 === 1, visible: top.visibleOnFront && top.depth > 0.04 };
    }).filter((s) => s.visible);
  }, [drumAngle]);

  // Rotating machined steel vertical seam ribs & rolled-lip rivets around the silver drum
  const drumSeamMarks = useMemo(() => {
    return DRUM_SEAM_ANGLES.map((offset, idx) => {
      const a = (offset + drumAngle) % 360;
      const top = projectCylinderPoint(a, DRUM_TOP_RX - 1, DRUM_TOP_RY, DRUM_CX, DRUM_RIM_Y + 2);
      const mid = projectCylinderPoint(a, DRUM_TOP_RX - 1.5, DRUM_TOP_RY, DRUM_CX, DRUM_WALL_BOT_Y - 1);
      const bot = projectCylinderPoint(a, DRUM_BOT_RX, DRUM_BOT_RY, DRUM_CX, DRUM_CONE_BOT_Y - 1);
      const rivet = projectCylinderPoint(a, DRUM_TOP_RX - 1, DRUM_TOP_RY, DRUM_CX, DRUM_RIM_Y + 12);
      const lowerBead = projectCylinderPoint(a, DRUM_TOP_RX - 2, DRUM_TOP_RY - 0.5, DRUM_CX, DRUM_WALL_BOT_Y - 5);
      return { idx, top, mid, bot, rivet, lowerBead, visible: top.visibleOnFront && top.depth > 0.06 };
    }).filter((s) => s.visible);
  }, [drumAngle]);

  // Synchronized rotating wood-grain streaks & coil sheen on the Vaagai mortar barrel & shaft
  const woodStreaks = useMemo(() => {
    return WOOD_STREAK_ANGLES.map((offset, idx) => {
      const a = (offset + drumAngle) % 360;
      const barrelTop = projectCylinderPoint(a, 52, 11, DRUM_CX, 234);
      const barrelBot = projectCylinderPoint(a, 48, 10, DRUM_CX, 278);
      const shaftTop = projectCylinderPoint(a, 24, 6, DRUM_CX, 289);
      const shaftBot = projectCylinderPoint(a, 24, 6, DRUM_CX, 344);
      return { idx, barrelTop, barrelBot, shaftTop, shaftBot, visible: barrelTop.depth > 0.08 };
    }).filter((s) => s.visible);
  }, [drumAngle]);

  // Rotating steel bolts on the lower wooden flange inside the catch tray
  const flangeBolts = useMemo(() => {
    return FLANGE_BOLT_ANGLES.map((offset, idx) => {
      const a = (offset + drumAngle) % 360;
      const pt = projectCylinderPoint(a, 28, 7.5, DRUM_CX, 345);
      return { idx, pt };
    }).filter((b) => b.pt.depth > 0.04);
  }, [drumAngle]);

  // Animated golden oil droplets & ripples falling from front-left spout into brass vessel
  const dropPhase1 = (drumAngle / 110) % 1;
  const dropPhase2 = ((drumAngle + 55) / 110) % 1;
  const rippleScale = 0.72 + 0.38 * ((drumAngle % 90) / 90);
  const rippleOpacity = Math.max(0.14, 0.8 - ((drumAngle % 90) / 90) * 0.68);

  const selectedHotspot = CHEKKU_PART_HOTSPOTS.find((h) => h.id === activePart) || CHEKKU_PART_HOTSPOTS[0];
  const uid = compact ? 'chk-mini' : 'chk-main';

  return (
    <div
      ref={rootRef}
      data-testid="authentic-chekku-machine"
      data-running={isRunning && !reduced ? 'true' : 'false'}
      data-seed={seedId}
      className="rounded-[28px] bg-[#FFFDF7] border-2 border-[#1D1B16] shadow-[6px_6px_0_#1D1B16] overflow-hidden"
    >
      {/* Top Interactive Seed & Motor Control Bar */}
      <div className="px-4 sm:px-6 pt-4 pb-3 border-b border-[#1D1B16]/12 flex flex-wrap items-center justify-between gap-3 bg-[#FAF4E4]">
        <div
          role="group"
          aria-label={lang === 'ta' ? 'எண்ணெய் விதை தேர்வு' : 'Select oilseed batch'}
          className="inline-flex items-center gap-1 p-1 rounded-xl bg-white border border-[#1D1B16]/15"
        >
          {(Object.keys(CHEKKU_SEED_PROFILES) as ChekkuSeedId[]).map((id) => {
            const prof = CHEKKU_SEED_PROFILES[id];
            const active = seedId === id;
            return (
              <button
                key={id}
                type="button"
                data-testid={`chekku-seed-${id}`}
                onClick={() => setSeedId(id)}
                className={`px-3 py-1.5 rounded-lg text-xs font-bold whitespace-nowrap shrink-0 transition cursor-pointer ${
                  active
                    ? 'bg-[#1F4D36] text-[#FFFDF7]'
                    : 'text-[#4B2E1A] hover:bg-[#FAF4E4]'
                }`}
              >
                {lang === 'ta' ? prof.nameTa : prof.nameEn}
              </button>
            );
          })}
        </div>

        <div className="flex items-center gap-2">
          <button
            type="button"
            data-testid="chekku-speed-toggle"
            onClick={() => setSlowMo((v) => !v)}
            className={`px-3 py-1.5 rounded-lg text-xs font-mono font-bold border whitespace-nowrap shrink-0 transition cursor-pointer inline-flex items-center gap-1.5 ${
              slowMo
                ? 'bg-[#E3A21A] text-[#1D1B16] border-[#1D1B16]'
                : 'bg-white text-[#4B2E1A] border-[#1D1B16]/20 hover:bg-[#FFF6DE]'
            }`}
          >
            <Gauge className="w-3.5 h-3.5" />
            <span>{slowMo ? '5 RPM Inspect' : '14 RPM Live'}</span>
          </button>

          <button
            type="button"
            data-testid="chekku-power-toggle"
            onClick={() => setIsRunning((r) => !r)}
            aria-label={isRunning ? 'Pause wooden chekku motor' : 'Start wooden chekku motor'}
            className={`px-3 py-1.5 rounded-lg text-xs font-bold border whitespace-nowrap shrink-0 transition cursor-pointer inline-flex items-center gap-1.5 ${
              isRunning
                ? 'bg-[#1D1B16] text-[#FFFDF7] border-[#1D1B16]'
                : 'bg-[#C7402D] text-[#FFFDF7] border-[#1D1B16]'
            }`}
          >
            {isRunning ? <Pause className="w-3.5 h-3.5" /> : <Play className="w-3.5 h-3.5" />}
            <span>{isRunning ? (lang === 'ta' ? 'நிறுத்து' : 'Pause') : lang === 'ta' ? 'இயக்கு' : 'Run Mill'}</span>
          </button>
        </div>
      </div>

      {/* Main Photorealistic Rotary Mara Chekku Stage */}
      <div className="relative px-3 sm:px-6 pt-3 pb-2 bg-[radial-gradient(circle_at_48%_40%,#FFFFFF_0%,#FCF7EA_66%,#F2E7CF_100%)]">
        {/* Clean unboxed mechanical readout strip */}
        <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-1 text-xs text-[#4B2E1A]/85 px-1 pb-1">
          <span className="font-semibold text-[#1D1B16]">
            {lang === 'ta' ? seed.seedLabelTa : seed.seedLabelEn}
          </span>
          <div className="flex items-center gap-3 font-mono tabular-nums text-[11px] font-bold">
            <span className="inline-flex items-center gap-1 text-[#1F4D36]">
              <Thermometer className="w-3.5 h-3.5" />
              {seed.pressTempC.toFixed(1)}°C (&lt;42°C)
            </span>
            <span aria-hidden="true" className="text-[#4B2E1A]/35">·</span>
            <span className="text-[#4B2E1A]">
              {isRunning && !reduced ? `${effectiveRpm} RPM Rotary Drum` : 'Motor Paused'}
            </span>
          </div>
        </div>

        <svg
          viewBox="0 0 560 508"
          className="w-full max-w-[560px] h-auto mx-auto block select-none"
          role="img"
          aria-label="Authentic Aura Rotary Wooden Chekku oil mill machine with rotating stainless-steel silver drum, Vaagai wooden pestle, scraper paddle, and golden oil pouring from lower silver spout"
        >
          <defs>
            {/* Glossy Polished Teak / Vaagai Hardwood Cabinet Gradients (1:1 match to reference photo) */}
            <linearGradient id={`${uid}-wood-side`} x1="0%" y1="0%" x2="100%" y2="85%">
              <stop offset="0%" stopColor="#C8752B" />
              <stop offset="22%" stopColor="#9A4916" />
              <stop offset="46%" stopColor="#D68335" />
              <stop offset="72%" stopColor="#8C3E12" />
              <stop offset="90%" stopColor="#B86222" />
              <stop offset="100%" stopColor="#6A2B0A" />
            </linearGradient>

            <linearGradient id={`${uid}-wood-front`} x1="0%" y1="0%" x2="100%" y2="15%">
              <stop offset="0%" stopColor="#6B2D0C" />
              <stop offset="42%" stopColor="#8F4316" />
              <stop offset="78%" stopColor="#6E2E0C" />
              <stop offset="100%" stopColor="#4F1E06" />
            </linearGradient>

            <linearGradient id={`${uid}-wood-top`} x1="0%" y1="0%" x2="100%" y2="100%">
              <stop offset="0%" stopColor="#DC8E40" />
              <stop offset="50%" stopColor="#B36122" />
              <stop offset="100%" stopColor="#7C3810" />
            </linearGradient>

            <linearGradient id={`${uid}-wood-barrel`} x1="0%" y1="0%" x2="100%" y2="0%">
              <stop offset="0%" stopColor="#4F2008" />
              <stop offset="20%" stopColor="#8D4115" />
              <stop offset="46%" stopColor="#CD7933" />
              <stop offset="68%" stopColor="#9E4B19" />
              <stop offset="88%" stopColor="#692C0C" />
              <stop offset="100%" stopColor="#3B1605" />
            </linearGradient>

            <linearGradient id={`${uid}-pestle-oilwood`} x1="0%" y1="0%" x2="100%" y2="0%">
              <stop offset="0%" stopColor="#2A180E" />
              <stop offset="32%" stopColor="#5C3B26" />
              <stop offset="58%" stopColor="#3F2617" />
              <stop offset="84%" stopColor="#26140B" />
              <stop offset="100%" stopColor="#1B0E07" />
            </linearGradient>

            <linearGradient id={`${uid}-scraper-wood`} x1="0%" y1="0%" x2="100%" y2="0%">
              <stop offset="0%" stopColor="#B78352" />
              <stop offset="44%" stopColor="#E1BC8F" />
              <stop offset="100%" stopColor="#86532A" />
            </linearGradient>

            {/* Mirror-Chrome 304 Stainless-Steel Silver Drum Gradients (high-contrast real metal reflections) */}
            <linearGradient id={`${uid}-steel-outer`} x1="0%" y1="0%" x2="100%" y2="0%">
              <stop offset="0%" stopColor="#283548" />
              <stop offset="7%" stopColor="#CBD5E1" />
              <stop offset="14%" stopColor="#1E293B" />
              <stop offset="22%" stopColor="#F8FAFC" />
              <stop offset="32%" stopColor="#64748B" />
              <stop offset="44%" stopColor="#E2E8F0" />
              <stop offset="55%" stopColor="#475569" />
              <stop offset="67%" stopColor="#FFFFFF" />
              <stop offset="77%" stopColor="#334155" />
              <stop offset="88%" stopColor="#CBD5E1" />
              <stop offset="96%" stopColor="#475569" />
              <stop offset="100%" stopColor="#1E293B" />
            </linearGradient>

            <linearGradient id={`${uid}-steel-cone`} x1="0%" y1="0%" x2="100%" y2="0%">
              <stop offset="0%" stopColor="#1E293B" />
              <stop offset="16%" stopColor="#94A3B8" />
              <stop offset="30%" stopColor="#1E293B" />
              <stop offset="48%" stopColor="#CBD5E1" />
              <stop offset="64%" stopColor="#334155" />
              <stop offset="82%" stopColor="#F1F5F9" />
              <stop offset="100%" stopColor="#1E293B" />
            </linearGradient>

            <linearGradient id={`${uid}-steel-inner`} x1="0%" y1="0%" x2="100%" y2="0%">
              <stop offset="0%" stopColor="#64748B" />
              <stop offset="18%" stopColor="#F8FAFC" />
              <stop offset="38%" stopColor="#334155" />
              <stop offset="62%" stopColor="#CBD5E1" />
              <stop offset="84%" stopColor="#F1F5F9" />
              <stop offset="100%" stopColor="#475569" />
            </linearGradient>

            <linearGradient id={`${uid}-steel-pan`} x1="0%" y1="0%" x2="100%" y2="0%">
              <stop offset="0%" stopColor="#1E293B" />
              <stop offset="14%" stopColor="#E2E8F0" />
              <stop offset="32%" stopColor="#475569" />
              <stop offset="54%" stopColor="#FFFFFF" />
              <stop offset="76%" stopColor="#64748B" />
              <stop offset="92%" stopColor="#CBD5E1" />
              <stop offset="100%" stopColor="#1E293B" />
            </linearGradient>

            <linearGradient id={`${uid}-coiled-band`} x1="0%" y1="0%" x2="100%" y2="0%">
              <stop offset="0%" stopColor="#4C4F42" />
              <stop offset="22%" stopColor="#9EA28E" />
              <stop offset="50%" stopColor="#D8DBC7" />
              <stop offset="78%" stopColor="#777B68" />
              <stop offset="100%" stopColor="#373A2F" />
            </linearGradient>

            <linearGradient id={`${uid}-brass-pot`} x1="0%" y1="0%" x2="100%" y2="0%">
              <stop offset="0%" stopColor="#704309" />
              <stop offset="25%" stopColor="#E0A52E" />
              <stop offset="48%" stopColor="#FCE08B" />
              <stop offset="74%" stopColor="#B57515" />
              <stop offset="100%" stopColor="#522F04" />
            </linearGradient>

            <linearGradient id={`${uid}-oil-stream`} x1="0%" y1="0%" x2="0%" y2="100%">
              <stop offset="0%" stopColor={seed.oilHighlight} />
              <stop offset="48%" stopColor={seed.oilPrimary} />
              <stop offset="100%" stopColor={seed.oilDeep} />
            </linearGradient>

            {/* Rich Organic Hardwood Grain Pattern (warm dark teak streaks like real machine) */}
            <pattern id={`${uid}-wood-grain`} width="36" height="58" patternUnits="userSpaceOnUse">
              <path
                d="M4 0 C9 18, 1 38, 6 58 M14 0 C10 20, 20 38, 13 58 M24 0 C29 16, 21 34, 26 58 M32 0 C28 22, 35 42, 31 58"
                stroke="#431805"
                strokeOpacity="0.28"
                strokeWidth="1.45"
                fill="none"
              />
              <path
                d="M9 0 C13 20, 6 40, 10 58 M20 0 C17 24, 24 44, 19 58"
                stroke="#F3B76B"
                strokeOpacity="0.16"
                strokeWidth="1.1"
                fill="none"
              />
            </pattern>

            <clipPath id={`${uid}-drum-wall-clip`}>
              <path
                d={`M ${DRUM_CX - DRUM_TOP_RX} ${DRUM_RIM_Y}
                    A ${DRUM_TOP_RX} ${DRUM_TOP_RY} 0 0 0 ${DRUM_CX + DRUM_TOP_RX} ${DRUM_RIM_Y}
                    L ${DRUM_CX + DRUM_TOP_RX - 2} ${DRUM_WALL_BOT_Y}
                    L ${DRUM_CX + DRUM_BOT_RX} ${DRUM_CONE_BOT_Y}
                    A ${DRUM_BOT_RX} ${DRUM_BOT_RY} 0 0 1 ${DRUM_CX - DRUM_BOT_RX} ${DRUM_CONE_BOT_Y}
                    L ${DRUM_CX - DRUM_TOP_RX + 2} ${DRUM_WALL_BOT_Y} Z`}
              />
            </clipPath>

            <clipPath id={`${uid}-bowl-inner-clip`}>
              <ellipse cx={DRUM_CX} cy={DRUM_RIM_Y} rx={DRUM_TOP_RX - 5} ry={DRUM_TOP_RY - 2.5} />
            </clipPath>
          </defs>

          {/* Ground Contact Shadows */}
          <ellipse cx="290" cy="466" rx="202" ry="26" fill="#3D220E" fillOpacity="0.16" />
          <ellipse cx="110" cy="480" rx="45" ry="9" fill="#3D220E" fillOpacity="0.22" />

          {/* ================================================================ */}
          {/* 1. UNIFIED POLISHED VAAGAI WOOD CABINET & REAR GEARBOX HOUSING   */}
          {/* ================================================================ */}
          <g aria-label="Vaagai wood cabinet base and rear motor housing">
            {/* Lower base top deck */}
            <polygon
              points="152,326 336,282 442,318 228,386"
              fill={`url(#${uid}-wood-top)`}
              stroke="#461B06"
              strokeWidth="1.6"
            />
            {/* Lower base front-left dark-wood panel */}
            <polygon
              points="152,326 228,386 228,470 152,400"
              fill={`url(#${uid}-wood-front)`}
              stroke="#461B06"
              strokeWidth="1.6"
            />
            <polygon points="152,326 228,386 228,470 152,400" fill={`url(#${uid}-wood-grain)`} />

            {/* Lower base long right-side polished wood face */}
            <polygon
              points="228,386 436,316 426,398 228,470"
              fill={`url(#${uid}-wood-side)`}
              stroke="#461B06"
              strokeWidth="1.6"
            />
            <polygon points="228,386 436,316 426,398 228,470" fill={`url(#${uid}-wood-grain)`} />

            {/* Glossy wood-varnish edge bevel highlights */}
            <line x1="228" y1="386" x2="228" y2="469" stroke="#F0B166" strokeOpacity="0.45" strokeWidth="1.4" />
            <line x1="228" y1="386" x2="435" y2="316" stroke="#F2BC78" strokeOpacity="0.4" strokeWidth="1.3" />

            {/* Subtle wood-burned Aura Madurai signature along lower cabinet side */}
            <text
              x="248"
              y="423"
              transform="rotate(-19.5 248 423)"
              fill="#3F1704"
              fillOpacity="0.62"
              fontSize="11.5"
              fontFamily="Georgia, serif"
              fontWeight="700"
              letterSpacing="1.15"
            >
              AURA CHEKKU · MADURAI · 14 RPM
            </text>

            {/* Riveted hardwood bolts along bottom rail of cabinet */}
            {[0, 1, 2, 3, 4, 5, 6].map((i) => {
              const bx = 244 + i * 28;
              const by = 453 - i * 10;
              return (
                <g key={i}>
                  <circle cx={bx} cy={by} r="3.6" fill="#4D1E07" />
                  <circle cx={bx - 0.7} cy={by - 0.7} r="1.5" fill="#E39D52" />
                </g>
              );
            })}

            {/* Mid-Rear Vertical Gearbox Cabinet (flush with lower base, no floating seams) */}
            <polygon
              points="342,246 446,220 436,316 336,350"
              fill={`url(#${uid}-wood-side)`}
              stroke="#461B06"
              strokeWidth="1.6"
            />
            <polygon points="342,246 446,220 436,316 336,350" fill={`url(#${uid}-wood-grain)`} />
            <line x1="342" y1="246" x2="336" y2="349" stroke="#EFA95A" strokeOpacity="0.4" strokeWidth="1.3" />

            {/* Mid-Rear Front Face behind mortar stem */}
            <polygon
              points="266,226 342,246 336,350 264,322"
              fill={`url(#${uid}-wood-front)`}
              stroke="#461B06"
              strokeWidth="1.5"
            />
            <polygon points="266,226 342,246 336,350 264,322" fill={`url(#${uid}-wood-grain)`} />

            {/* Upper-Rear Motor & Spring Housing Block */}
            <polygon
              points="346,138 456,149 446,224 342,246"
              fill={`url(#${uid}-wood-side)`}
              stroke="#461B06"
              strokeWidth="1.6"
            />
            <polygon points="346,138 456,149 446,224 342,246" fill={`url(#${uid}-wood-grain)`} />
            <polygon
              points="324,132 434,139 456,149 346,140"
              fill={`url(#${uid}-wood-top)`}
              stroke="#461B06"
              strokeWidth="1.3"
            />

            {/* Twin Heavy Vertical Hardwood Pivot Uprights on Top Deck */}
            <path
              d="M366 139 L374 86 C376 80 396 80 398 87 L402 141 Z"
              fill={`url(#${uid}-wood-front)`}
              stroke="#461B06"
              strokeWidth="1.5"
            />
            <path
              d="M398 141 L404 88 C406 82 426 82 428 89 L426 145 Z"
              fill={`url(#${uid}-wood-side)`}
              stroke="#461B06"
              strokeWidth="1.5"
            />

            {/* Rear Tension Threaded Rod & Heavy Coiled Compression Spring */}
            <g transform={`translate(0, ${pulse.springCompressionPx * 0.48})`}>
              <line x1="418" y1="139" x2="448" y2="108" stroke="#53311A" strokeWidth="4.8" strokeLinecap="round" />
              {[0, 1, 2, 3, 4].map((c) => (
                <ellipse
                  key={c}
                  cx={418 + c * 4.3}
                  cy={133 - c * 1.45}
                  rx="5"
                  ry="8.8"
                  transform={`rotate(-26 ${418 + c * 4.3} ${133 - c * 1.45})`}
                  fill="none"
                  stroke="#94A3B8"
                  strokeWidth="2.5"
                />
              ))}
            </g>

            {/* Authentic White Industrial Power Starter Box on Right Side (Clickable ON/OFF!) */}
            <g
              role="button"
              tabIndex={0}
              aria-label={isRunning ? 'Power switch on — click to pause mill' : 'Power switch off — click to start mill'}
              onClick={() => setIsRunning((r) => !r)}
              onKeyDown={(e) => {
                if (e.key === 'Enter' || e.key === ' ') {
                  e.preventDefault();
                  setIsRunning((r) => !r);
                }
              }}
              className="cursor-pointer"
            >
              {/* Curved grey electrical conduit cable looping into wood housing */}
              <path
                d="M428 197 C428 216, 440 220, 437 207 C435 203, 424 207, 421 204"
                fill="none"
                stroke="#94A3B8"
                strokeWidth="5.8"
                strokeLinecap="round"
              />
              <path
                d="M428 197 C428 216, 440 220, 437 207"
                fill="none"
                stroke="#F1F5F9"
                strokeWidth="1.8"
                strokeLinecap="round"
              />
              {/* 3D White Starter Box */}
              <polygon points="410,164 419,161 419,196 410,199" fill="#CBD5E1" stroke="#475569" strokeWidth="1.1" />
              <polygon points="419,161 446,166 441,200 415,195" fill="#F8FAFC" stroke="#475569" strokeWidth="1.2" />
              <rect
                x="429"
                y="183"
                width="9.5"
                height="6.2"
                rx="1.2"
                transform="rotate(9 429 183)"
                fill={isRunning ? '#15803D' : '#DC2626'}
              />
              <circle cx="426" cy="173" r="2.5" fill={isRunning ? '#22C55E' : '#94A3B8'} />
            </g>
          </g>

          {/* ================================================================ */}
          {/* 2. LOWER MIRROR-STEEL OIL CATCH PAN & FRONT-LEFT V-POUR SPOUT    */}
          {/* ================================================================ */}
          <g
            aria-label="Lower stainless steel oil catch pan and front pouring spout"
            onClick={() => setActivePart('spout')}
            className="cursor-pointer"
          >
            {/* Cast shadow of steel pan onto wooden deck */}
            <ellipse cx={DRUM_CX - 6} cy="384" rx="79" ry="23" fill="#3B1504" fillOpacity="0.34" />

            {/* Back rim of circular stainless-steel catch pan */}
            <ellipse
              cx={DRUM_CX - 6}
              cy="346"
              rx="76"
              ry="24"
              fill={`url(#${uid}-steel-inner)`}
              stroke="#334155"
              strokeWidth="1.6"
            />
            {/* Shimmering golden oil pool inside catch pan */}
            <ellipse cx={DRUM_CX - 6} cy="356" rx="69" ry="19" fill={seed.oilPrimary} fillOpacity="0.92" />
            <ellipse cx={DRUM_CX - 18} cy="355" rx="45" ry="10" fill={seed.oilHighlight} fillOpacity="0.48" />
            <ellipse
              cx={DRUM_CX - 6}
              cy="356"
              rx={38 + (drumAngle % 60) * 0.36}
              ry={9 + (drumAngle % 60) * 0.11}
              fill="none"
              stroke={seed.oilHighlight}
              strokeWidth="1.4"
              strokeOpacity={isRunning ? 0.6 : 0.2}
            />

            {/* Lower rotating bearing sleeve & turned wooden mortar stem */}
            <g aria-label="Rotating lower wooden mortar shaft and bearing">
              <rect x={DRUM_CX - 22} y="346" width="44" height="22" rx="4" fill={`url(#${uid}-steel-outer)`} stroke="#1E293B" strokeWidth="1.1" />
              <ellipse cx={DRUM_CX} cy="347" rx="31" ry="9" fill="#63290C" stroke="#361304" strokeWidth="1.2" />
              <ellipse cx={DRUM_CX} cy="342" rx="31" ry="9" fill={`url(#${uid}-wood-barrel)`} stroke="#461B06" strokeWidth="1.2" />
              {flangeBolts.map(({ idx, pt }) => (
                <circle
                  key={idx}
                  cx={pt.x}
                  cy={pt.y - 2}
                  r={2.2 * pt.scale}
                  fill="#F1F5F9"
                  stroke="#334155"
                  strokeWidth="0.7"
                />
              ))}
              <path
                d={`M ${DRUM_CX - 25} 284 L ${DRUM_CX - 25} 341 A 25 7 0 0 0 ${DRUM_CX + 25} 341 L ${DRUM_CX + 25} 284 Z`}
                fill={`url(#${uid}-wood-barrel)`}
                stroke="#461B06"
                strokeWidth="1.5"
              />
              {woodStreaks.map((s) => (
                <line
                  key={`sh-${s.idx}`}
                  x1={s.shaftTop.x}
                  y1={s.shaftTop.y}
                  x2={s.shaftBot.x}
                  y2={s.shaftBot.y}
                  stroke="#3F1604"
                  strokeOpacity={0.38 * s.shaftTop.depth}
                  strokeWidth="1.9"
                />
              ))}
              {/* Glossy oil drainage trail from mortar port */}
              <path
                d={`M ${DRUM_CX - 7} 314 C ${DRUM_CX - 5} 324, ${DRUM_CX - 9} 333, ${DRUM_CX - 6} 342`}
                stroke={seed.oilPrimary}
                strokeWidth="3.4"
                strokeLinecap="round"
                strokeOpacity="0.9"
              />
            </g>

            {/* Front mirror-steel cylindrical wall of the lower catch pan */}
            <path
              d={`M ${DRUM_CX - 82} 346
                  A 76 24 0 0 0 ${DRUM_CX + 70} 346
                  L ${DRUM_CX + 70} 377
                  A 76 24 0 0 1 ${DRUM_CX - 82} 377 Z`}
              fill={`url(#${uid}-steel-pan)`}
              stroke="#1E293B"
              strokeWidth="1.5"
            />
            {/* Rolled bright top rim of lower pan */}
            <path
              d={`M ${DRUM_CX - 82} 346 A 76 24 0 0 0 ${DRUM_CX + 70} 346`}
              fill="none"
              stroke="#FFFFFF"
              strokeWidth="2.2"
              strokeOpacity="0.85"
            />
            {/* Bolted steel clamp lugs securing pan to cabinet */}
            <ellipse cx="228" cy="398" rx="9.5" ry="4.6" fill="#E2E8F0" stroke="#334155" strokeWidth="1.1" />
            <circle cx="228" cy="397" r="2.3" fill="#334155" />
            <ellipse cx="316" cy="377" rx="8.5" ry="4.2" fill="#E2E8F0" stroke="#334155" strokeWidth="1.1" />
            <circle cx="316" cy="376" r="2.1" fill="#334155" />

            {/* Iconic Front-Left Mirror-Steel Angled V-Spout (bold exact silhouette from photo) */}
            <g>
              <polygon
                points="178,350 104,380 116,408 192,380"
                fill={`url(#${uid}-steel-cone)`}
                stroke="#1E293B"
                strokeWidth="1.5"
              />
              <polygon
                points="178,350 200,365 121,394 104,380"
                fill={`url(#${uid}-steel-inner)`}
                stroke="#334155"
                strokeWidth="1.3"
              />
              {/* Bright metallic corner facet on left lip of spout */}
              <polygon points="104,380 121,394 116,408 102,392" fill="#CBD5E1" stroke="#334155" strokeWidth="1" />
              {/* Rich flowing golden oil ribbon inside V-spout trough */}
              <path
                d="M187 360 Q152 372 111 386"
                stroke={`url(#${uid}-oil-stream)`}
                strokeWidth="8"
                strokeLinecap="round"
                fill="none"
              />
              <path
                d="M184 359 Q150 370 112 384"
                stroke={seed.oilHighlight}
                strokeWidth="2.4"
                strokeLinecap="round"
                strokeOpacity="0.9"
                fill="none"
              />
              <line x1="104" y1="380" x2="178" y2="350" stroke="#FFFFFF" strokeWidth="1.8" strokeOpacity="0.92" />
            </g>
          </g>

          {/* ================================================================ */}
          {/* 3. CONTINUOUS GOLDEN OIL STREAM & MADURAI BRASS CATCH VESSEL     */}
          {/* ================================================================ */}
          <g aria-label="Fresh cold-pressed golden oil pouring into brass vessel">
            <path
              d="M74 432 C70 448, 74 470, 89 478 L131 478 C146 470, 150 448, 146 432 Z"
              fill={`url(#${uid}-brass-pot)`}
              stroke="#4D2B04"
              strokeWidth="1.5"
            />
            <ellipse cx="110" cy="432" rx="37" ry="9.2" fill="#B87A19" stroke="#4D2B04" strokeWidth="1.4" />
            <ellipse cx="110" cy="433" rx="32" ry="6.6" fill={seed.oilPrimary} />
            <ellipse
              cx="110"
              cy="433"
              rx={10.5 * rippleScale}
              ry={3 * rippleScale}
              fill="none"
              stroke={seed.oilHighlight}
              strokeWidth="1.7"
              strokeOpacity={isRunning ? rippleOpacity : 0.25}
            />

            {/* Lustrous continuous golden oil stream from spout tip (110, 386) into brass pot */}
            <path
              d={`M111 386 Q${108.5 + pulse.oilFlowPulse * 1.5} 409 110 433`}
              stroke={`url(#${uid}-oil-stream)`}
              strokeWidth={isRunning ? 6 + pulse.oilFlowPulse : 3.4}
              strokeLinecap="round"
              fill="none"
              strokeOpacity={isRunning ? 0.96 : 0.42}
            />
            <path
              d={`M110 387 Q${108 + pulse.oilFlowPulse * 1.1} 409 109.5 431`}
              stroke={seed.oilHighlight}
              strokeWidth="2"
              strokeLinecap="round"
              fill="none"
              strokeOpacity={isRunning ? 0.92 : 0.35}
            />

            {isRunning && !reduced && (
              <>
                <ellipse
                  cx="110"
                  cy={390 + dropPhase1 * 42}
                  rx="3.6"
                  ry="5.5"
                  fill={seed.oilHighlight}
                  fillOpacity={1 - dropPhase1 * 0.45}
                />
                <ellipse
                  cx="110.5"
                  cy={390 + dropPhase2 * 42}
                  rx="2.8"
                  ry="4.5"
                  fill={seed.oilPrimary}
                  fillOpacity={0.95 - dropPhase2 * 0.42}
                />
              </>
            )}
          </g>

          {/* ================================================================ */}
          {/* 4. ROTATING VAAGAI WOODEN MORTAR BARREL (URAL) & TENSION COILS   */}
          {/* ================================================================ */}
          <g aria-label="Rotating Vaagai wood mortar barrel with tension coils">
            <path
              d={`M ${DRUM_CX - 49} 264
                  C ${DRUM_CX - 43} 278, ${DRUM_CX - 30} 284, ${DRUM_CX - 25} 290
                  L ${DRUM_CX + 25} 290
                  C ${DRUM_CX + 30} 284, ${DRUM_CX + 43} 278, ${DRUM_CX + 49} 264 Z`}
              fill={`url(#${uid}-wood-barrel)`}
              stroke="#461B06"
              strokeWidth="1.5"
            />
            <path
              d={`M ${DRUM_CX - 55} 226
                  A 55 13 0 0 0 ${DRUM_CX + 55} 226
                  L ${DRUM_CX + 51} 268
                  A 51 12 0 0 1 ${DRUM_CX - 51} 268 Z`}
              fill={`url(#${uid}-wood-barrel)`}
              stroke="#461B06"
              strokeWidth="1.5"
            />
            {/* Signature Coiled Steel/Nylon Tension Band Wrapped Around Mortar Waist */}
            <path
              d={`M ${DRUM_CX - 54} 233
                  A 54 12.5 0 0 0 ${DRUM_CX + 54} 233
                  L ${DRUM_CX + 52} 262
                  A 52 12 0 0 1 ${DRUM_CX - 52} 262 Z`}
              fill={`url(#${uid}-coiled-band)`}
              stroke="#3E4135"
              strokeWidth="1.15"
            />
            {[0, 1, 2, 3, 4, 5, 6].map((r) => (
              <path
                key={r}
                d={`M ${DRUM_CX - 53 + r * 0.25} ${237 + r * 4}
                    A ${53 - r * 0.25} 11.5 0 0 0 ${DRUM_CX + 53 - r * 0.25} ${237 + r * 4}`}
                fill="none"
                stroke="#36392E"
                strokeOpacity="0.52"
                strokeWidth="0.95"
              />
            ))}
            {woodStreaks.map((s) => (
              <line
                key={`br-${s.idx}`}
                x1={s.barrelTop.x}
                y1={s.barrelTop.y + 3}
                x2={s.barrelBot.x}
                y2={s.barrelBot.y - 12}
                stroke="#FFFFFF"
                strokeOpacity={0.26 * s.barrelTop.depth}
                strokeWidth="2.4"
              />
            ))}

            {/* Heavy Horizontal Hardwood Collar Stabilizer Block jutting out from mid-housing */}
            <g>
              <polygon points="296,236 374,229 384,240 308,248" fill="#CCA06E" stroke="#4D2910" strokeWidth="1.3" />
              <polygon points="308,248 384,240 380,266 306,275" fill="#A6713E" stroke="#4D2910" strokeWidth="1.3" />
              <polygon points="296,236 308,248 306,275 294,262" fill="#DFBE95" stroke="#4D2910" strokeWidth="1.3" />
            </g>
          </g>

          {/* ================================================================ */}
          {/* 5. ROTATING MIRROR-STEEL SILVER DRUM (INTERIOR + SWIRLING SEEDS) */}
          {/* ================================================================ */}
          <g
            aria-label="Rotating stainless steel silver hopper drum"
            onClick={() => setActivePart('drum')}
            className="cursor-pointer"
          >
            {/* Concave gleaming mirror-steel inner wall of drum */}
            <ellipse
              cx={DRUM_CX}
              cy={DRUM_RIM_Y}
              rx={DRUM_TOP_RX}
              ry={DRUM_TOP_RY}
              fill={`url(#${uid}-steel-inner)`}
              stroke="#334155"
              strokeWidth="2.2"
            />
            {/* Crushed oilseed bed inside rotating hopper */}
            <ellipse
              cx={DRUM_CX}
              cy={DRUM_RIM_Y + 7}
              rx={DRUM_TOP_RX - 9}
              ry={DRUM_TOP_RY - 4}
              fill={seed.cakeColor}
              fillOpacity="0.94"
            />

            {/* Swirling concentric crushed mash rings + back-layer seeds */}
            <g clipPath={`url(#${uid}-bowl-inner-clip)`}>
              {[0.84, 0.64, 0.44].map((ratio, idx) => (
                <ellipse
                  key={idx}
                  cx={DRUM_CX}
                  cy={DRUM_RIM_Y + 7.5}
                  rx={(DRUM_TOP_RX - 12) * ratio}
                  ry={(DRUM_TOP_RY - 4) * ratio}
                  fill="none"
                  stroke={idx === 1 ? seed.oilPrimary : seed.seedAccent}
                  strokeWidth={idx === 1 ? '3.8' : '2.1'}
                  strokeDasharray={idx === 1 ? '28 14 18 12' : '18 15'}
                  strokeDashoffset={-drumAngle * (1.25 + idx * 0.35)}
                  strokeOpacity="0.7"
                />
              ))}

              {backSeeds.map((p) => (
                <ellipse
                  key={`bs-${p.id}`}
                  cx={p.x}
                  cy={p.y}
                  rx={p.rx * p.scale}
                  ry={p.ry * p.scale}
                  transform={`rotate(${(p.rotOffset + drumAngle) % 360} ${p.x} ${p.y})`}
                  fill={p.id % 2 === 0 ? seed.seedBase : seed.seedAccent}
                  stroke="#361E0D"
                  strokeWidth="0.65"
                />
              ))}
            </g>

            {/* ============================================================== */}
            {/* 6. STATIONARY LEFT WOODEN SCRAPER PADDLE & HORIZONTAL BAR      */}
            {/* ============================================================== */}
            <g
              aria-label="Stationary wooden scraper paddle"
              onClick={(e) => {
                e.stopPropagation();
                setActivePart('scraper');
              }}
              className="cursor-pointer"
            >
              <polygon
                points="214,104 376,114 376,124 214,114"
                fill={`url(#${uid}-wood-top)`}
                stroke="#461B06"
                strokeWidth="1.3"
              />
              <path
                d="M192 68 L220 71 L216 173 L190 170 Z"
                fill={`url(#${uid}-scraper-wood)`}
                stroke="#4F2B11"
                strokeWidth="1.6"
              />
              <polygon points="220,71 226,74 222,173 216,173" fill="#774821" stroke="#4F2B11" strokeWidth="1" />
              <circle cx="206" cy="84" r="3.2" fill="#475569" stroke="#E2E8F0" strokeWidth="0.9" />
            </g>

            {/* ============================================================== */}
            {/* 7. TILTED VAAGAI WOODEN PESTLE (ULAKKAI) & TOP PRESSURE LEVER  */}
            {/* ============================================================== */}
            <g
              aria-label="Tilted Vaagai wooden pestle and spring pressure lever"
              transform={`rotate(${pulse.tiltOffsetDeg} 266 170)`}
              onClick={(e) => {
                e.stopPropagation();
                setActivePart('pestle');
              }}
              className="cursor-pointer"
            >
              {/* Diagonal pressure lever linkage to twin rear wooden uprights */}
              <path
                d="M316 64 L400 116 L394 127 L309 76 Z"
                fill={`url(#${uid}-wood-side)`}
                stroke="#461B06"
                strokeWidth="1.5"
              />
              <circle cx="385" cy="115" r="7" fill="#753310" stroke="#361304" strokeWidth="1.4" />
              <circle cx="385" cy="115" r="2.8" fill="#E2E8F0" />

              {/* Thick dark oil-seasoned lower Vaagai wooden pestle shaft entering drum */}
              <path
                d="M273 111 L322 125 L299 178 L250 175 Z"
                fill={`url(#${uid}-pestle-oilwood)`}
                stroke="#1F0F07"
                strokeWidth="1.6"
              />
              {/* Glossy stepped upper Vaagai wooden collar sleeve */}
              <path
                d="M277 84 L332 99 L321 132 L266 117 Z"
                fill={`url(#${uid}-wood-barrel)`}
                stroke="#461B06"
                strokeWidth="1.6"
              />
              {/* Brass thrust washer ring */}
              <ellipse
                cx="307"
                cy="89"
                rx="21"
                ry="6.2"
                transform="rotate(16 307 89)"
                fill="#E3A21A"
                stroke="#744505"
                strokeWidth="1.3"
              />
              {/* Heavy chunky top wooden swivel head */}
              <path
                d="M294 54 L334 65 L325 90 L285 79 Z"
                fill={`url(#${uid}-wood-side)`}
                stroke="#461B06"
                strokeWidth="1.6"
              />
              <ellipse
                cx="314"
                cy="60"
                rx="20"
                ry="5.8"
                transform="rotate(16 314 60)"
                fill="#CE823A"
                stroke="#461B06"
                strokeWidth="1.3"
              />
            </g>

            {/* Front-half swirling oilseeds passing in front of pestle & scraper */}
            <g clipPath={`url(#${uid}-bowl-inner-clip)`}>
              {frontSeeds.map((p) => (
                <ellipse
                  key={`fs-${p.id}`}
                  cx={p.x}
                  cy={p.y}
                  rx={p.rx * p.scale}
                  ry={p.ry * p.scale}
                  transform={`rotate(${(p.rotOffset + drumAngle) % 360} ${p.x} ${p.y})`}
                  fill={p.id % 3 === 0 ? seed.oilPrimary : p.id % 2 === 0 ? seed.seedBase : seed.seedAccent}
                  stroke="#361E0D"
                  strokeWidth="0.65"
                />
              ))}
            </g>

            {/* ============================================================== */}
            {/* 8. FRONT OUTER WALL OF ROTATING MIRROR-STEEL SILVER DRUM       */}
            {/* ============================================================== */}
            {/* Upper cylindrical stainless-steel wall */}
            <path
              d={`M ${DRUM_CX - DRUM_TOP_RX} ${DRUM_RIM_Y}
                  A ${DRUM_TOP_RX} ${DRUM_TOP_RY} 0 0 0 ${DRUM_CX + DRUM_TOP_RX} ${DRUM_RIM_Y}
                  L ${DRUM_CX + DRUM_TOP_RX - 2} ${DRUM_WALL_BOT_Y}
                  A ${DRUM_TOP_RX - 2} ${DRUM_TOP_RY - 1} 0 0 1 ${DRUM_CX - DRUM_TOP_RX + 2} ${DRUM_WALL_BOT_Y} Z`}
              fill={`url(#${uid}-steel-outer)`}
              stroke="#1E293B"
              strokeWidth="1.8"
            />
            {/* Conical tapered lower stainless-steel hopper skirt */}
            <path
              d={`M ${DRUM_CX - DRUM_TOP_RX + 2} ${DRUM_WALL_BOT_Y}
                  A ${DRUM_TOP_RX - 2} ${DRUM_TOP_RY - 1} 0 0 0 ${DRUM_CX + DRUM_TOP_RX - 2} ${DRUM_WALL_BOT_Y}
                  L ${DRUM_CX + DRUM_BOT_RX} ${DRUM_CONE_BOT_Y}
                  A ${DRUM_BOT_RX} ${DRUM_BOT_RY} 0 0 1 ${DRUM_CX - DRUM_BOT_RX} ${DRUM_CONE_BOT_Y} Z`}
              fill={`url(#${uid}-steel-cone)`}
              stroke="#1E293B"
              strokeWidth="1.6"
            />

            {/* HIGH-CONTRAST ROTATING 3D CHROME REFLECTIONS + RIVETS + SEAMS */}
            <g clipPath={`url(#${uid}-drum-wall-clip)`}>
              {/* Traveling mirror-chrome light & dark reflection bands sweeping around cylinder */}
              {drumSheenStrips.map((s) => (
                <path
                  key={`sh-${s.idx}`}
                  d={`M ${s.top.x - 13 * s.top.scale} ${s.top.y - 3}
                      L ${s.top.x + 13 * s.top.scale} ${s.top.y - 3}
                      L ${s.mid.x + 13 * s.mid.scale} ${s.mid.y}
                      L ${s.bot.x + 6 * s.bot.scale} ${s.bot.y + 2}
                      L ${s.bot.x - 6 * s.bot.scale} ${s.bot.y + 2}
                      L ${s.mid.x - 13 * s.mid.scale} ${s.mid.y} Z`}
                  fill={s.isDark ? '#0F172A' : '#FFFFFF'}
                  fillOpacity={(s.isDark ? 0.24 : 0.44) * s.top.depth}
                />
              ))}

              {/* Rotating stainless-steel seam grooves, upper rivets & lower bead studs */}
              {drumSeamMarks.map((m) => (
                <g key={`sm-${m.idx}`} opacity={Math.min(1, 0.32 + m.top.depth * 0.68)}>
                  <path
                    d={`M ${m.top.x} ${m.top.y} L ${m.mid.x} ${m.mid.y} L ${m.bot.x} ${m.bot.y}`}
                    fill="none"
                    stroke="#1E293B"
                    strokeWidth="1.4"
                    strokeOpacity="0.58"
                  />
                  <path
                    d={`M ${m.top.x + 1.6} ${m.top.y} L ${m.mid.x + 1.6} ${m.mid.y} L ${m.bot.x + 1.3} ${m.bot.y}`}
                    fill="none"
                    stroke="#FFFFFF"
                    strokeWidth="1.4"
                    strokeOpacity="0.78"
                  />
                  <ellipse
                    cx={m.rivet.x}
                    cy={m.rivet.y}
                    rx={3.4 * m.rivet.scale}
                    ry={2.8}
                    fill="#F8FAFC"
                    stroke="#1E293B"
                    strokeWidth="0.95"
                  />
                  <circle cx={m.rivet.x - 0.8} cy={m.rivet.y - 0.7} r="1.1" fill="#FFFFFF" />
                  <ellipse
                    cx={m.lowerBead.x}
                    cy={m.lowerBead.y}
                    rx={2.4 * m.lowerBead.scale}
                    ry={1.9}
                    fill="#E2E8F0"
                    stroke="#334155"
                    strokeWidth="0.75"
                  />
                </g>
              ))}

              {/* Crisp horizontal rolled crease between cylindrical wall and conical skirt */}
              <path
                d={`M ${DRUM_CX - DRUM_TOP_RX + 2} ${DRUM_WALL_BOT_Y}
                    A ${DRUM_TOP_RX - 2} ${DRUM_TOP_RY - 1} 0 0 0 ${DRUM_CX + DRUM_TOP_RX - 2} ${DRUM_WALL_BOT_Y}`}
                fill="none"
                stroke="#FFFFFF"
                strokeWidth="2"
                strokeOpacity="0.82"
              />
            </g>

            {/* Gleaming Mirror-Steel Rolled Top Rim Lip */}
            <path
              d={`M ${DRUM_CX - DRUM_TOP_RX} ${DRUM_RIM_Y}
                  A ${DRUM_TOP_RX} ${DRUM_TOP_RY} 0 0 0 ${DRUM_CX + DRUM_TOP_RX} ${DRUM_RIM_Y}`}
              fill="none"
              stroke="#FFFFFF"
              strokeWidth="4.6"
              strokeLinecap="round"
            />
            <path
              d={`M ${DRUM_CX - DRUM_TOP_RX} ${DRUM_RIM_Y + 2.3}
                  A ${DRUM_TOP_RX} ${DRUM_TOP_RY} 0 0 0 ${DRUM_CX + DRUM_TOP_RX} ${DRUM_RIM_Y + 2.3}`}
              fill="none"
              stroke="#334155"
              strokeWidth="1.35"
            />
          </g>

          {/* ================================================================ */}
          {/* 9. CLEAN DIRECTIONAL ROTATION ARC & SINGLE ACTIVE FOCUS RING     */}
          {/* ================================================================ */}
          {!compact && (
            <g aria-label="Rotation indicator and active part focus ring" pointerEvents="none">
              <path
                d="M 110 186 C 122 206, 158 220, 206 225"
                fill="none"
                stroke="#1F4D36"
                strokeWidth="2"
                strokeDasharray="5 4"
                strokeOpacity="0.72"
              />
              <polygon points="211,225 201,220 202,230" fill="#1F4D36" fillOpacity="0.85" />
              <text
                x="52"
                y="196"
                fill="#1F4D36"
                fontSize="11"
                fontWeight="800"
                fontFamily="ui-monospace, SFMono-Regular, Menlo, monospace"
              >
                {effectiveRpm} RPM
              </text>
              <text x="44" y="210" fill="#4B2E1A" fontSize="9.5" fontWeight="700">
                Rotating Drum
              </text>

              {/* Single clean focus ring on the currently inspected part (keeps machine uncluttered!) */}
              <circle
                cx={selectedHotspot.pinX}
                cy={selectedHotspot.pinY}
                r="17"
                fill="none"
                stroke="#E3A21A"
                strokeWidth="2.4"
                strokeDasharray="4 3"
              />
              <circle
                cx={selectedHotspot.pinX}
                cy={selectedHotspot.pinY}
                r="5.5"
                fill="#1F4D36"
                stroke="#FFFDF7"
                strokeWidth="2"
              />
            </g>
          )}
        </svg>
      </div>

      {/* Bottom Interactive Machine Anatomy Inspector Strip */}
      {!compact && (
        <div className="px-4 sm:px-6 py-4 bg-white border-t border-[#1D1B16]/12 space-y-3">
          <div className="flex flex-wrap items-center gap-1.5">
            {CHEKKU_PART_HOTSPOTS.map((spot, idx) => {
              const active = activePart === spot.id;
              return (
                <button
                  key={spot.id}
                  type="button"
                  data-testid={`chekku-part-${spot.id}`}
                  onClick={() => setActivePart(spot.id)}
                  className={`px-3 py-1.5 rounded-lg text-xs font-bold whitespace-nowrap shrink-0 transition cursor-pointer border ${
                    active
                      ? 'bg-[#1F4D36] text-[#FFFDF7] border-[#1F4D36]'
                      : 'bg-[#FAF4E4] text-[#4B2E1A] border-[#1D1B16]/15 hover:bg-[#F2E6CB]'
                  }`}
                >
                  0{idx + 1}. {lang === 'ta' ? spot.titleTa : spot.titleEn}
                </button>
              );
            })}
          </div>

          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 pt-1">
            <div className="space-y-0.5">
              <div className="text-sm font-bold text-[#1D1B16]" data-testid="chekku-active-part-title">
                {lang === 'ta' ? selectedHotspot.titleTa : selectedHotspot.titleEn}
              </div>
              <p className="text-xs text-[#4B2E1A]/85 leading-relaxed max-w-xl">
                {lang === 'ta' ? selectedHotspot.detailTa : selectedHotspot.detailEn}
              </p>
            </div>
            <div className="inline-flex items-center gap-1.5 text-[11px] font-semibold text-[#1F4D36] shrink-0">
              <Power className="w-3.5 h-3.5" />
              <span>{lang === 'ta' ? 'பக்க சுவிட்சை அழுத்தி இயக்கலாம்' : 'Tap side switch to toggle'}</span>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
