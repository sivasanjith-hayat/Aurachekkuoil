export type ChekkuSeedId = 'groundnut' | 'sesame' | 'coconut';

export type ChekkuPartId = 'drum' | 'pestle' | 'scraper' | 'spout';

export interface ChekkuSeedProfile {
  id: ChekkuSeedId;
  nameEn: string;
  nameTa: string;
  seedLabelEn: string;
  seedLabelTa: string;
  pressTempC: number;
  rpm: number;
  oilPrimary: string;
  oilHighlight: string;
  oilDeep: string;
  seedBase: string;
  seedAccent: string;
  cakeColor: string;
  noteEn: string;
  noteTa: string;
}

export interface ChekkuPartHotspot {
  id: ChekkuPartId;
  titleEn: string;
  titleTa: string;
  detailEn: string;
  detailTa: string;
  /** Coordinates in the 560x520 SVG viewBox */
  pinX: number;
  pinY: number;
}

export const CHEKKU_SEED_PROFILES: Record<ChekkuSeedId, ChekkuSeedProfile> = {
  groundnut: {
    id: 'groundnut',
    nameEn: 'Groundnut',
    nameTa: 'நிலக்கடலை',
    seedLabelEn: 'Pollachi Red-Skin Groundnuts',
    seedLabelTa: 'பொள்ளாச்சி நாட்டு நிலக்கடலை',
    pressTempC: 38.4,
    rpm: 14,
    oilPrimary: '#E3A21A',
    oilHighlight: '#FDE073',
    oilDeep: '#A66706',
    seedBase: '#C88D55',
    seedAccent: '#9A5B2C',
    cakeColor: '#B57B42',
    noteEn: 'Slow-crushed with natural palm jaggery for rich nutty aroma.',
    noteTa: 'இயற்கை பனை வெல்லத்துடன் மெதுவாக ஆட்டப்பட்ட நறுமணக் கடலை எண்ணெய்.',
  },
  sesame: {
    id: 'sesame',
    nameEn: 'Gingelly',
    nameTa: 'நல்லெண்ணெய்',
    seedLabelEn: 'Tindivanam Black Sesame',
    seedLabelTa: 'திண்டிவனம் கருப்பு எள்',
    pressTempC: 40.2,
    rpm: 14,
    oilPrimary: '#C86A14',
    oilHighlight: '#F4A63B',
    oilDeep: '#7A3706',
    seedBase: '#3A312C',
    seedAccent: '#5B4B40',
    cakeColor: '#4A3C33',
    noteEn: 'Pressed with Karupatti palm jaggery for deep heritage flavor.',
    noteTa: 'கருப்பட்டியுடன் ஆட்டப்படும் பாரம்பரிய தூய நல்லெண்ணெய்.',
  },
  coconut: {
    id: 'coconut',
    nameEn: 'Coconut',
    nameTa: 'தேங்காய்',
    seedLabelEn: 'Sun-Dried Pollachi Copra',
    seedLabelTa: 'வெயிலில் உலர்த்திய பொள்ளாச்சி கொப்பரை',
    pressTempC: 36.8,
    rpm: 14,
    oilPrimary: '#F3D26A',
    oilHighlight: '#FFF6C8',
    oilDeep: '#C79B2A',
    seedBase: '#F4EBD7',
    seedAccent: '#C9B189',
    cakeColor: '#E8D9BC',
    noteEn: 'Sulphur-free sun-dried copra pressed cool for crystal-clear purity.',
    noteTa: 'சல்பர் இல்லாத உலர்ந்த கொப்பரையில் ஆட்டப்படும் தூய தேங்காய் எண்ணெய்.',
  },
};

export const CHEKKU_PART_HOTSPOTS: ChekkuPartHotspot[] = [
  {
    id: 'drum',
    titleEn: 'Rotating Silver Drum',
    titleTa: 'சுழலும் சில்வர் உருளை',
    detailEn: 'Food-grade 304 stainless-steel hopper bowl bolted directly to the Vaagai wooden mortar—rotates smoothly at 14 RPM.',
    detailTa: 'வாகை மர உரலுடன் இணைக்கப்பட்ட 304 ஸ்டெயின்லெஸ் ஸ்டீல் டிரம் 14 RPM வேகத்தில் மெதுவாகச் சுழலும்.',
    pinX: 194,
    pinY: 162,
  },
  {
    id: 'pestle',
    titleEn: 'Vaagai Wood Pestle & Spring',
    titleTa: 'வாகை மர உலக்கை & அழுத்தக் கம்பி',
    detailEn: 'Stationary tilted Vaagai wood pestle (Ulakkai) pressed downward by the rear spring lever absorbs friction heat below 42°C.',
    detailTa: 'சாய்வாக நிற்கும் வாகை மர உலக்கை மற்றும் பின்புற ஸ்பிரிங் அழுத்தம் 42°C-க்கு கீழ் வெப்பத்தைக் கட்டுப்படுத்தும்.',
    pinX: 308,
    pinY: 102,
  },
  {
    id: 'scraper',
    titleEn: 'Stationary Wood Scraper',
    titleTa: 'மரக் கழிவுத் தள்ளி',
    detailEn: 'Fixed wooden paddle guides freshly crushed seeds back into the mortar wall on every turn of the silver drum.',
    detailTa: 'சில்வர் டிரம் சுழலும் போதெல்லாம் அரைபட்ட விதைகளை உரலின் மையத்திற்குள் தொடர்ந்து தள்ளிவிடும்.',
    pinX: 214,
    pinY: 112,
  },
  {
    id: 'spout',
    titleEn: 'Silver Catch Pan & Pour Spout',
    titleTa: 'எண்ணெய் சேகரிப்புத் தட்டு & குழாய்',
    detailEn: 'Pure unrefined oil drains from the wooden barrel base into the steel pan and pours directly from the front spout.',
    detailTa: 'உரலின் அடியில் இருந்து வடிந்த சுத்தமான எண்ணெய் சில்வர் தட்டில் சேர்ந்து முன்பக்கக் குழாயில் நேரடியாக ஊற்றும்.',
    pinX: 132,
    pinY: 360,
  },
];

/**
 * Advances the drum rotation angle in degrees [0, 360) based on RPM and elapsed milliseconds.
 * At 14 RPM, angular velocity is 14 * 360 / 60 = 84 deg/sec.
 */
export function advanceDrumAngle(
  currentDeg: number,
  deltaMs: number,
  rpm: number,
  isRunning: boolean
): number {
  const normalized = ((currentDeg % 360) + 360) % 360;
  if (!isRunning || deltaMs <= 0 || rpm <= 0) return normalized;
  const clampedDeltaMs = Math.min(deltaMs, 250); // avoid huge jumps on tab switch
  const degPerMs = (rpm * 360) / 60000;
  return (normalized + clampedDeltaMs * degPerMs) % 360;
}

export interface CylinderProjection {
  x: number;
  y: number;
  /** Depth in [-1, 1]; > 0 is front-facing toward viewer, < 0 is rear */
  depth: number;
  visibleOnFront: boolean;
  /** Subtle foreshortening factor in [0.72, 1.0] */
  scale: number;
}

/**
 * Projects a point on a rotating vertical cylinder or elliptical rim onto 2D SVG coordinates.
 * Angle 0° is at the right edge; 90° is dead-center front; 180° is left edge; 270° is dead-center back.
 */
export function projectCylinderPoint(
  angleDeg: number,
  radiusX: number,
  radiusY: number,
  centerX: number,
  centerY: number
): CylinderProjection {
  const rad = (angleDeg * Math.PI) / 180;
  const cos = Math.cos(rad);
  const sin = Math.sin(rad);
  const x = centerX + cos * radiusX;
  const y = centerY + sin * radiusY;
  const depth = sin;
  return {
    x,
    y,
    depth,
    visibleOnFront: depth >= -0.04,
    scale: 0.86 + 0.14 * depth,
  };
}

export interface PestleMechanicalPulse {
  tiltOffsetDeg: number;
  springCompressionPx: number;
  oilFlowPulse: number;
}

/**
 * Computes subtle authentic crushing resistance pulse on the tilted pestle,
 * rear tension spring, and oil spout stream synced to drum rotation.
 */
export function computePestlePulse(angleDeg: number, isRunning: boolean): PestleMechanicalPulse {
  if (!isRunning) {
    return { tiltOffsetDeg: 0, springCompressionPx: 0, oilFlowPulse: 0 };
  }
  const rad = (angleDeg * Math.PI) / 180;
  const wave = Math.sin(rad * 2) * 0.65 + Math.cos(rad * 3) * 0.35;
  return {
    tiltOffsetDeg: Number((wave * 0.85).toFixed(3)),
    springCompressionPx: Number(((wave + 1) * 1.1).toFixed(3)),
    oilFlowPulse: Number((0.5 + 0.5 * Math.sin(rad * 4)).toFixed(3)),
  };
}
