export type WholesaleCategory = 'chekku_oils' | 'sprouted_mixes' | 'pantry';

export interface WholesaleSku {
  code: string;
  category: WholesaleCategory;
  categoryLabelEn: string;
  categoryLabelTa: string;
  nameEn: string;
  nameTa: string;
  descEn: string;
  descTa: string;
  packSize: string;
  unitLabel: 'bottle' | 'set' | 'pc';
  unitsPerCase: number;
  casePackLabel: string;
  rateInr: number;
  tags: string[];
  image: string;
}

export const WHOLESALE_BROCHURE_URL = '/assets/aistudio/AURA_Wholesale_Catalog_3d5ffc74.pdf';

export const WHOLESALE_HIGHLIGHTS = [
  {
    num: '01',
    titleEn: 'Authentic Process',
    titleTa: 'பாரம்பரிய செயல்முறை',
    descEn: 'Traditional chekku wood-pressing for our oils and time-honoured recipes for our mixes.',
    descTa: 'பாரம்பரிய மரச்செக்கு எண்ணெய் மற்றும் கைப்பக்குவ சிறுதானிய உணவுப் பொருட்கள்.',
  },
  {
    num: '02',
    titleEn: 'Wholesome Ingredients',
    titleTa: 'இயற்கை மூலப்பொருட்கள்',
    descEn: 'Sprouted grains, millets, nuts and herbs — simple, recognisable food.',
    descTa: 'முளைகட்டிய தானியங்கள், சிறுதானியங்கள், பருப்புகள் & மூலிகைகள்.',
  },
  {
    num: '03',
    titleEn: 'Shelf-Ready Packaging',
    titleTa: 'கவர்ச்சியான பேக்கிங்',
    descEn: 'Premium zip-lock pouches and pour-cap bottles that stand out on the shelf.',
    descTa: 'பிரிமீயம் ஜிப்-லாக் பவுச் மற்றும் கசிவில்லா ஊற்றும் மூடி பாட்டில்கள்.',
  },
  {
    num: '04',
    titleEn: 'Easy Ordering',
    titleTa: 'எளிய மொத்த ஆர்டர்',
    descEn: 'Clear product codes, pack sizes and one simple price list for your team.',
    descTa: 'தெளிவான குறியீடுகள், கேஸ் பேக் விவரங்கள் & ஒரே விலைப்பட்டியல்.',
  },
];

export const WHOLESALE_CATALOG_SKUS: WholesaleSku[] = [
  // 01 — CHEKKU OILS (6 SKUs)
  {
    code: 'AU-101',
    category: 'chekku_oils',
    categoryLabelEn: 'Chekku Oils',
    categoryLabelTa: 'செக்கு எண்ணெய்',
    nameEn: 'Chekku Coconut Oil',
    nameTa: 'செக்கு தேங்காய் எண்ணெய்',
    descEn: 'Wood-pressed coconut oil with a natural coconut aroma. For everyday cooking and traditional use.',
    descTa: 'இயற்கை தேங்காய் மணத்துடன் கூடிய சுத்தமான மரச்செக்கு தேங்காய் எண்ணெய்.',
    packSize: '1 L',
    unitLabel: 'bottle',
    unitsPerCase: 12,
    casePackLabel: '12 pcs (12 L)',
    rateInr: 350,
    tags: ['Wood-pressed', 'Pour cap'],
    image: '/src/assets/images/brochure/au-101-chekku-coconut-oil-1l.jpg',
  },
  {
    code: 'AU-102',
    category: 'chekku_oils',
    categoryLabelEn: 'Chekku Oils',
    categoryLabelTa: 'செக்கு எண்ணெய்',
    nameEn: 'Chekku Coconut Oil',
    nameTa: 'செக்கு தேங்காய் எண்ணெய்',
    descEn: 'Wood-pressed coconut oil in a handy pour-cap bottle. Light, natural and aromatic.',
    descTa: 'எளிதாகப் பயன்படுத்தும் ஊற்றும் மூடியுடன் 500 mL மரச்செக்கு தேங்காய் எண்ணெய்.',
    packSize: '500 mL',
    unitLabel: 'bottle',
    unitsPerCase: 24,
    casePackLabel: '24 pcs (12 L)',
    rateInr: 185,
    tags: ['Wood-pressed', 'Pour cap'],
    image: '/src/assets/images/brochure/au-102-chekku-coconut-oil-500ml.jpg',
  },
  {
    code: 'AU-103',
    category: 'chekku_oils',
    categoryLabelEn: 'Chekku Oils',
    categoryLabelTa: 'செக்கு எண்ணெய்',
    nameEn: 'Chekku Groundnut Oil',
    nameTa: 'செக்கு கடலை எண்ணெய்',
    descEn: 'Wood-pressed groundnut oil with a full, nutty taste. A kitchen staple for everyday cooking.',
    descTa: 'அசல் நிலக்கடலை சுவையும் மணமும் கொண்ட தினசரி சமையல் கடலை எண்ணெய்.',
    packSize: '1 L',
    unitLabel: 'bottle',
    unitsPerCase: 12,
    casePackLabel: '12 pcs (12 L)',
    rateInr: 250,
    tags: ['Wood-pressed', 'Pour cap'],
    image: '/src/assets/images/brochure/au-103-chekku-groundnut-oil-1l.jpg',
  },
  {
    code: 'AU-104',
    category: 'chekku_oils',
    categoryLabelEn: 'Chekku Oils',
    categoryLabelTa: 'செக்கு எண்ணெய்',
    nameEn: 'Chekku Groundnut Oil',
    nameTa: 'செக்கு கடலை எண்ணெய்',
    descEn: 'Wood-pressed groundnut oil in a convenient 500 mL pour-cap bottle, with the same full, nutty taste.',
    descTa: 'வசதியான 500 mL ஊற்றும் மூடி பாட்டிலில் சுத்தமான மரச்செக்கு கடலை எண்ணெய்.',
    packSize: '500 mL',
    unitLabel: 'bottle',
    unitsPerCase: 24,
    casePackLabel: '24 pcs (12 L)',
    rateInr: 135,
    tags: ['Wood-pressed', 'Pour cap'],
    image: '/src/assets/images/brochure/au-104-chekku-groundnut-oil-500ml.jpg',
  },
  {
    code: 'AU-105',
    category: 'chekku_oils',
    categoryLabelEn: 'Chekku Oils',
    categoryLabelTa: 'செக்கு எண்ணெய்',
    nameEn: 'Chekku Gingelly Oil',
    nameTa: 'செக்கு நல்லெண்ணெய்',
    descEn: 'Wood-pressed gingelly (sesame) oil with a rich colour and classic flavour. Ideal for cooking and pickles.',
    descTa: 'சமையல் மற்றும் ஊறுகாய்க்கு உகந்த பாரம்பரிய மரச்செக்கு நல்லெண்ணெய்.',
    packSize: '1 L',
    unitLabel: 'bottle',
    unitsPerCase: 12,
    casePackLabel: '12 pcs (12 L)',
    rateInr: 360,
    tags: ['Wood-pressed', 'Pour cap'],
    image: '/src/assets/images/brochure/au-105-chekku-gingelly-oil-1l.jpg',
  },
  {
    code: 'AU-106',
    category: 'chekku_oils',
    categoryLabelEn: 'Chekku Oils',
    categoryLabelTa: 'செக்கு எண்ணெய்',
    nameEn: 'Chekku Gingelly Oil',
    nameTa: 'செக்கு நல்லெண்ணெய்',
    descEn: 'Wood-pressed gingelly (sesame) oil in a convenient 500 mL pour-cap bottle.',
    descTa: '500 mL ஊற்றும் மூடி பாட்டிலில் சுத்தமான மரச்செக்கு நல்லெண்ணெய்.',
    packSize: '500 mL',
    unitLabel: 'bottle',
    unitsPerCase: 24,
    casePackLabel: '24 pcs (12 L)',
    rateInr: 190,
    tags: ['Wood-pressed', 'Pour cap'],
    image: '/src/assets/images/brochure/au-106-chekku-gingelly-oil-500ml.jpg',
  },

  // 02 — SPROUTED MIXES (4 SKUs)
  {
    code: 'AU-201',
    category: 'sprouted_mixes',
    categoryLabelEn: 'Sprouted Mixes',
    categoryLabelTa: 'முளைகட்டிய மாவு வகைகள்',
    nameEn: 'Sprouted Ulundhu Kali Mix',
    nameTa: 'முளைகட்டிய உளுந்தங் களி மாவு',
    descEn: 'A traditional sprouted urad (ulundhu) kali mix. Simple to prepare, with a home-style taste.',
    descTa: 'வீட்டுச் சுவையில் எளிதாகக் கிளறும் பாரம்பரிய முளைகட்டிய உளுந்தங்களி மாவு.',
    packSize: '200 g',
    unitLabel: 'set',
    unitsPerCase: 12,
    casePackLabel: '12 sets (24 pcs)',
    rateInr: 110,
    tags: ['Sprouted', 'Set of 2 pouches'],
    image: '/src/assets/images/brochure/au-201-sprouted-ulundhu-kali-mix.jpg',
  },
  {
    code: 'AU-202',
    category: 'sprouted_mixes',
    categoryLabelEn: 'Sprouted Mixes',
    categoryLabelTa: 'முளைகட்டிய மாவு வகைகள்',
    nameEn: 'Karuppu Kavuni Sprouted Ulundhan Kali Mix',
    nameTa: 'கருப்பு கவுனி முளைகட்டிய உளுந்தங்களி மாவு',
    descEn: 'Black kavuni rice with sprouted urad. A traditional kali mix with a rich, earthy taste.',
    descTa: 'கருப்பு கவுனி அரிசி மற்றும் முளைகட்டிய உளுந்து சேர்ந்த சத்தான களி மாவு.',
    packSize: '200 g',
    unitLabel: 'set',
    unitsPerCase: 12,
    casePackLabel: '12 sets (24 pcs)',
    rateInr: 120,
    tags: ['Sprouted', 'Set of 2 pouches'],
    image: '/src/assets/images/brochure/au-202-karuppu-kavuni-kali-mix.jpg',
  },
  {
    code: 'AU-203',
    category: 'sprouted_mixes',
    categoryLabelEn: 'Sprouted Mixes',
    categoryLabelTa: 'முளைகட்டிய மாவு வகைகள்',
    nameEn: 'Sprouted Ragi Malt',
    nameTa: 'முளைகட்டிய கேழ்வரகு கூழ் மாவு',
    descEn: 'Sprouted ragi (finger millet) malt with nuts. A wholesome, perfect start for your day.',
    descTa: 'நட்ஸ் & முளைகட்டிய ராகி சேர்ந்த சத்தான காலை பான மாவு.',
    packSize: '200 g',
    unitLabel: 'set',
    unitsPerCase: 12,
    casePackLabel: '12 sets (24 pcs)',
    rateInr: 120,
    tags: ['Sprouted', 'Set of 2 pouches'],
    image: '/src/assets/images/brochure/au-203-sprouted-ragi-malt.jpg',
  },
  {
    code: 'AU-204',
    category: 'sprouted_mixes',
    categoryLabelEn: 'Sprouted Mixes',
    categoryLabelTa: 'முளைகட்டிய மாவு வகைகள்',
    nameEn: 'Sprouted Vendaya Kali Mix',
    nameTa: 'முளைகட்டிய வெந்தயக் களி மாவு',
    descEn: 'Sprouted vendhayam (fenugreek) kali mix, prepared in the traditional way.',
    descTa: 'பாரம்பரிய முறையில் தயாரிக்கப்பட்ட முளைகட்டிய வெந்தயக் களி மாவு.',
    packSize: '200 g',
    unitLabel: 'set',
    unitsPerCase: 12,
    casePackLabel: '12 sets (24 pcs)',
    rateInr: 110,
    tags: ['Sprouted', 'Set of 2 pouches'],
    image: '/src/assets/images/brochure/au-204-sprouted-vendaya-kali-mix.jpg',
  },

  // 03 — JAGGERY & HEALTH MIX (2 SKUs)
  {
    code: 'AU-205',
    category: 'pantry',
    categoryLabelEn: 'Jaggery & Health Mix',
    categoryLabelTa: 'நாட்டுச்சர்க்கரை & சத்துமாவு',
    nameEn: 'Herbal Jaggery Powder',
    nameTa: 'மூலிகை நாட்டுச்சர்க்கரை',
    descEn: 'Herbal nattu sarkarai (jaggery) powder blended with traditional herbs and spices.',
    descTa: 'பாரம்பரிய மூலிகைகள் மற்றும் நறுமணப் பொருட்கள் கலந்த நாட்டுச்சர்க்கரை.',
    packSize: '400 g',
    unitLabel: 'pc',
    unitsPerCase: 24,
    casePackLabel: '24 pcs',
    rateInr: 65,
    tags: ['Herbal', 'Zip-lock pouch'],
    image: '/src/assets/images/brochure/au-205-herbal-jaggery-powder.jpg',
  },
  {
    code: 'AU-206',
    category: 'pantry',
    categoryLabelEn: 'Jaggery & Health Mix',
    categoryLabelTa: 'நாட்டுச்சர்க்கரை & சத்துமாவு',
    nameEn: 'Health Mix',
    nameTa: 'பாரம்பரிய சத்துமாவு',
    descEn: 'Traditional multi-millet health mix made with 40+ natural ingredients, grains and nuts.',
    descTa: '40+ இயற்கை தானியங்கள், சிறுதானியங்கள் & பருப்புகள் சேர்ந்த பாரம்பரிய சத்துமாவு.',
    packSize: '200 g',
    unitLabel: 'pc',
    unitsPerCase: 24,
    casePackLabel: '24 pcs',
    rateInr: 120,
    tags: ['Multi-millet', 'Zip-lock pouch'],
    image: '/src/assets/images/brochure/au-206-health-mix.jpg',
  },
];

export const BULK_TIN_SLABS: Array<{ name: string; slab1: number; slab2: number; slab3: number }> = [];

export interface WholesaleEstimateLine {
  code: string;
  nameEn: string;
  packSize: string;
  casePackLabel: string;
  caseQty: number;
  totalUnits: number;
  rateInr: number;
  unitLabel: WholesaleSku['unitLabel'];
  lineTotalInr: number;
}

export interface WholesaleEstimate {
  lines: WholesaleEstimateLine[];
  totalCases: number;
  totalUnits: number;
  subtotalInr: number;
  summaryText: string;
}

export function calculateWholesaleEstimate(caseQtyMap: Record<string, number>): WholesaleEstimate {
  const lines: WholesaleEstimateLine[] = [];
  let totalCases = 0;
  let totalUnits = 0;
  let subtotalInr = 0;

  for (const sku of WHOLESALE_CATALOG_SKUS) {
    const rawQty = Number(caseQtyMap[sku.code] || 0);
    const caseQty = Number.isFinite(rawQty) && rawQty > 0 ? Math.floor(rawQty) : 0;
    if (caseQty <= 0) continue;

    const units = caseQty * sku.unitsPerCase;
    const lineTotalInr = units * sku.rateInr;

    totalCases += caseQty;
    totalUnits += units;
    subtotalInr += lineTotalInr;

    lines.push({
      code: sku.code,
      nameEn: sku.nameEn,
      packSize: sku.packSize,
      casePackLabel: sku.casePackLabel,
      caseQty,
      totalUnits: units,
      rateInr: sku.rateInr,
      unitLabel: sku.unitLabel,
      lineTotalInr,
    });
  }

  const summaryText =
    lines.length === 0
      ? ''
      : lines
          .map(
            (l) =>
              `${l.code} ${l.nameEn} (${l.packSize}): ${l.caseQty} case${l.caseQty > 1 ? 's' : ''} [${l.totalUnits} ${l.unitLabel}${l.totalUnits > 1 ? 's' : ''}] @ ₹${l.rateInr} = ₹${l.lineTotalInr.toLocaleString('en-IN')}`
          )
          .join(' | ');

  return {
    lines,
    totalCases,
    totalUnits,
    subtotalInr,
    summaryText,
  };
}
