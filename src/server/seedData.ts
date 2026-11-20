import type {
  Address,
  AuditLogEntry,
  Batch,
  BlogPost,
  CodRemittance,
  CourierPartner,
  Customer,
  NotificationItem,
  Order,
  Poll,
  Product,
  PromotionVersion,
  ReturnClaim,
  Review,
  ShippingRule,
  Shipment,
  SiteConfig,
  StaffRole,
  StaffUser,
  StockMovement,
  StockReservation,
  StoreSettings,
  Subscription,
  SupportTicket,
} from '../shared/types.ts';

export const IMAGES = {
  heroMill: '/src/assets/images/hero_chekku_mill_1794881791871.jpg',
  heroBottles: '/src/assets/images/hero_oil_bottles_1794881791733.jpg',
  groundnut: '/src/assets/images/brochure/au-103-chekku-groundnut-oil-1l.jpg',
  groundnut500: '/src/assets/images/brochure/au-104-chekku-groundnut-oil-500ml.jpg',
  sesame: '/src/assets/images/brochure/au-105-chekku-gingelly-oil-1l.jpg',
  sesame500: '/src/assets/images/brochure/au-106-chekku-gingelly-oil-500ml.jpg',
  coconut: '/src/assets/images/brochure/au-101-chekku-coconut-oil-1l.jpg',
  coconut500: '/src/assets/images/brochure/au-102-chekku-coconut-oil-500ml.jpg',
  ulundhuKali: '/src/assets/images/brochure/au-201-sprouted-ulundhu-kali-mix.jpg',
  kavuniKali: '/src/assets/images/brochure/au-202-karuppu-kavuni-kali-mix.jpg',
  ragiMalt: '/src/assets/images/brochure/au-203-sprouted-ragi-malt.jpg',
  vendayaKali: '/src/assets/images/brochure/au-204-sprouted-vendaya-kali-mix.jpg',
  herbalJaggery: '/src/assets/images/brochure/au-205-herbal-jaggery-powder.jpg',
  healthMix: '/src/assets/images/brochure/au-206-health-mix.jpg',
  studioGroundnut: '/src/assets/images/product_groundnut_oil_1794881793093.jpg',
  studioSesame: '/src/assets/images/product_sesame_oil_1794881793020.jpg',
  studioCoconut: '/src/assets/images/product_coconut_oil_1794881792599.jpg',
};

export interface AuraDatabase {
  products: Product[];
  batches: Batch[];
  stockMovements: StockMovement[];
  stockReservations: StockReservation[];
  customers: Customer[];
  addresses: Address[];
  orders: Order[];
  courierPartners: CourierPartner[];
  shippingRule: ShippingRule;
  shipments: Shipment[];
  codRemittances: CodRemittance[];
  claims: ReturnClaim[];
  tickets: SupportTicket[];
  subscriptions: Subscription[];
  reviews: Review[];
  poll: Poll;
  blogPosts: BlogPost[];
  siteConfig: SiteConfig;
  promotionVersions: PromotionVersion[];
  staff: StaffUser[];
  auditLogs: AuditLogEntry[];
  notifications: NotificationItem[];
  settings: StoreSettings;
  stockAlerts: Array<{ id: string; variantId: string; phone: string; createdAt: string }>;
  newsletterSubscribers: Array<{ phone: string; consentAt: string }>;
  wholesaleEnquiries: Array<{
    id: string;
    businessName: string;
    gstNumber: string;
    email?: string;
    address?: string;
    product: string;
    qty: string;
    estimatedTotalInr?: number;
    phone: string;
    createdAt: string;
  }>;
  contactEnquiries: Array<{ id: string; name: string; phone: string; message: string; createdAt: string }>;
  eventSeq: number;
}

function makeBrochureOilVariants(
  productId: string,
  sku1L: string,
  sku500Ml: string,
  price1LPaise: number,
  price500MlPaise: number,
  stock1L: number,
  stock500Ml: number
) {
  return [
    {
      id: `${productId}-v1`,
      productId,
      sku: sku1L,
      sizeLabel: '1 L',
      volumeMl: 1000,
      weightGrams: 1060,
      boxDimensionsCm: { l: 11, w: 11, h: 28 },
      mrpPaise: Math.round((price1LPaise * 1.12) / 100) * 100,
      pricePaise: price1LPaise,
      costPaise: Math.round((price1LPaise * 0.68) / 100) * 100,
      barcode: `8908012${sku1L.replace('-', '')}`,
      onHand: stock1L,
      reserved: 0,
      minLevel: 12,
      isActive: true,
    },
    {
      id: `${productId}-v2`,
      productId,
      sku: sku500Ml,
      sizeLabel: '500 mL',
      volumeMl: 500,
      weightGrams: 580,
      boxDimensionsCm: { l: 9, w: 9, h: 22 },
      mrpPaise: Math.round((price500MlPaise * 1.12) / 100) * 100,
      pricePaise: price500MlPaise,
      costPaise: Math.round((price500MlPaise * 0.68) / 100) * 100,
      barcode: `8908012${sku500Ml.replace('-', '')}`,
      onHand: stock500Ml,
      reserved: 0,
      minLevel: 12,
      isActive: true,
    },
  ];
}

function makeBrochurePouchVariant(
  productId: string,
  skuCode: string,
  sizeLabel: string,
  grams: number,
  pricePaise: number,
  stock: number
) {
  return [
    {
      id: `${productId}-v1`,
      productId,
      sku: skuCode,
      sizeLabel,
      volumeMl: grams,
      weightGrams: grams + 35,
      boxDimensionsCm: { l: 16, w: 7, h: 23 },
      mrpPaise: Math.round((pricePaise * 1.15) / 100) * 100,
      pricePaise,
      costPaise: Math.round((pricePaise * 0.65) / 100) * 100,
      barcode: `8908012${skuCode.replace('-', '')}`,
      onHand: stock,
      reserved: 0,
      minLevel: 12,
      isActive: true,
    },
  ];
}

export function createSeedDatabase(): AuraDatabase {
  const products: Product[] = [
    // 01 — CHEKKU OILS (AU-101 to AU-106)
    {
      id: 'prod-coconut',
      slug: 'chekku-coconut-oil',
      categorySlug: 'chekku-oils',
      useType: 'chekku_oils',
      nameEn: 'Chekku Coconut Oil',
      nameTa: 'செக்கு தேங்காய் எண்ணெய்',
      shortTagEn: 'Wood-pressed · Pour cap bottle (1 L & 500 mL)',
      shortTagTa: 'இயற்கை தேங்காய் மணம் · மரச்செக்கு ஆட்டல்',
      descriptionEn:
        'Wood-pressed coconut oil with a natural coconut aroma. For everyday cooking and traditional use in a handy pour-cap bottle.',
      descriptionTa:
        'இயற்கை தேங்காய் மணத்துடன் கூடிய சுத்தமான மரச்செக்கு தேங்காய் எண்ணெய். தினசரி சமையல் மற்றும் பாரம்பரிய பயன்பாட்டிற்கு சிறந்தது.',
      benefitsEn: [
        'Wood-pressed at low temperature for natural coconut aroma',
        'Over 48% natural lauric acid for immunity and cooking wellness',
        'Available in 1 L (AU-101) & 500 mL (AU-102) pour-cap bottles',
      ],
      benefitsTa: [
        'இயற்கை தேங்காய் மணம் மாறாமல் குறைந்த வெப்பத்தில் ஆட்டப்பட்டது',
        'சமையல் மற்றும் பாரம்பரிய பயன்பாட்டிற்கு ஏற்ற தூய எண்ணெய்',
        '1 L (AU-101) மற்றும் 500 mL (AU-102) ஊற்றும் மூடி பாட்டில்களில்',
      ],
      howToUseEn: 'For everyday cooking, traditional South Indian dishes, and traditional household use.',
      howToUseTa: 'தினசரி சமையல், அவியல், கூட்டு மற்றும் பாரம்பரிய பயன்பாட்டிற்கு ஏற்றது.',
      nutrition: { energyKcal: 862, totalFatG: 100, mufaG: 6, pufaG: 2, transFatG: 0 },
      storageEn: 'Store in a cool, dry place with pour cap closed tightly.',
      storageTa: 'சூரிய ஒளி படாத குளிர்ந்த உலர்ந்த இடத்தில் மூடி வைக்கவும்.',
      shelfLifeDays: 270,
      hsnCode: '1513',
      gstPercent: 5,
      attributes: {
        bestForEn: 'Cooking & Traditional Use',
        bestForTa: 'சமையல் & பாரம்பரியம்',
        strength: 2,
        purityBadgeEn: 'Wood-Pressed · Pour Cap',
        purityBadgeTa: 'மரச்செக்கு · 1L & 500mL',
      },
      badges: ['best_seller', 'cold_pressed'],
      images: [IMAGES.coconut, IMAGES.coconut500, IMAGES.studioCoconut],
      videoUrl: 'chekku-press-preview',
      status: 'live',
      rating: 4.9,
      reviewCount: 214,
      salesLast30Days: 0,
      seoTitle: 'Chekku Coconut Oil (AU-101 / AU-102) | Aura Chekku',
      seoDescription: 'Wood-pressed AURA Chekku Coconut Oil in 1 L and 500 mL pour-cap bottles.',
      variants: makeBrochureOilVariants('prod-coconut', 'AU-101', 'AU-102', 39000, 22500, 48, 60),
    },
    {
      id: 'prod-groundnut',
      slug: 'chekku-groundnut-oil',
      categorySlug: 'chekku-oils',
      useType: 'chekku_oils',
      nameEn: 'Chekku Groundnut Oil',
      nameTa: 'செக்கு கடலை எண்ணெய்',
      shortTagEn: 'Wood-pressed · Full nutty taste (1 L & 500 mL)',
      shortTagTa: 'அசல் நிலக்கடலை சுவை · தினசரி சமையலுக்கு',
      descriptionEn:
        'Wood-pressed groundnut oil with a full, nutty taste. A kitchen staple for everyday cooking in 1 L & 500 mL pour-cap bottles.',
      descriptionTa:
        'அசல் நிலக்கடலை சுவையும் மணமும் கொண்ட தினசரி சமையல் கடலை எண்ணெய். மரச்செக்கில் ஆட்டப்பட்டது.',
      benefitsEn: [
        'Naturally nutty taste ideal for daily Indian cooking and frying',
        'Zero hexane, zero bleaching, zero added preservatives',
        'Available in 1 L (AU-103) & 500 mL (AU-104) pour-cap bottles',
      ],
      benefitsTa: [
        'வறுவல், தாளிப்பு மற்றும் தினசரி சமையலுக்கு ஏற்ற இயற்கை சுவை',
        'ரசாயன சுத்திகரிப்பு இல்லாத 100% மரச்செக்கு ஆட்டல்',
        '1 L (AU-103) மற்றும் 500 mL (AU-104) அளவுகளில் கிடைக்கும்',
      ],
      howToUseEn: 'Use for everyday South Indian curries, dosas, shallow frying, and festive sweets.',
      howToUseTa: 'தோசை, பொரியல், குழம்பு மற்றும் பலகாரங்கள் செய்ய தினமும் பயன்படுத்தலாம்.',
      nutrition: { energyKcal: 884, totalFatG: 100, mufaG: 46, pufaG: 32, transFatG: 0 },
      storageEn: 'Store in a cool, dry place away from direct sunlight.',
      storageTa: 'சூரிய ஒளி படாத குளிர்ந்த, உலர்ந்த இடத்தில் மூடி வைக்கவும்.',
      shelfLifeDays: 180,
      hsnCode: '1508',
      gstPercent: 5,
      attributes: {
        bestForEn: 'Everyday Cooking & Frying',
        bestForTa: 'தினசரி சமையல் & வறுவல்',
        strength: 3,
        purityBadgeEn: 'Wood-Pressed · Pour Cap',
        purityBadgeTa: 'மரச்செக்கு · 1L & 500mL',
      },
      badges: ['best_seller', 'cold_pressed'],
      images: [IMAGES.groundnut, IMAGES.groundnut500, IMAGES.studioGroundnut],
      videoUrl: 'chekku-press-preview',
      status: 'live',
      rating: 4.9,
      reviewCount: 286,
      salesLast30Days: 0,
      seoTitle: 'Chekku Groundnut Oil (AU-103 / AU-104) | Aura Chekku',
      seoDescription: 'Wood-pressed AURA Chekku Groundnut Oil in 1 L and 500 mL pour-cap bottles.',
      variants: makeBrochureOilVariants('prod-groundnut', 'AU-103', 'AU-104', 29000, 17500, 56, 72),
    },
    {
      id: 'prod-sesame',
      slug: 'chekku-gingelly-oil',
      categorySlug: 'chekku-oils',
      useType: 'chekku_oils',
      nameEn: 'Chekku Gingelly Oil',
      nameTa: 'செக்கு நல்லெண்ணெய்',
      shortTagEn: 'Wood-pressed · Classic flavour (1 L & 500 mL)',
      shortTagTa: 'சமையல் மற்றும் ஊறுகாய்க்கு உகந்த பாரம்பரிய நல்லெண்ணெய்',
      descriptionEn:
        'Wood-pressed gingelly (sesame) oil with a rich colour and classic flavour. Ideal for cooking and pickles.',
      descriptionTa:
        'சமையல் மற்றும் ஊறுகாய்க்கு உகந்த செழுமையான நிறமும் பாரம்பரிய சுவையும் கொண்ட மரச்செக்கு நல்லெண்ணெய்.',
      benefitsEn: [
        'Rich colour and classic flavour perfect for curries & pickles',
        'Cold-pressed slowly below 42°C to retain full sesame aroma',
        'Available in 1 L (AU-105) & 500 mL (AU-106) pour-cap bottles',
      ],
      benefitsTa: [
        'ஊறுகாய், காரக்குழம்பு மற்றும் இட்லி பொடிக்கு ஏற்ற பாரம்பரிய சுவை',
        '42°C-க்கு கீழ் ஆட்டப்படுவதால் நறுமணம் மாறாமல் இருக்கும்',
        '1 L (AU-105) மற்றும் 500 mL (AU-106) ஊற்றும் மூடி பாட்டில்களில்',
      ],
      howToUseEn: 'Ideal for daily cooking, tempering gravies, idli podi, and traditional pickles.',
      howToUseTa: 'இட்லி பொடி, குழம்பு மற்றும் வீட்டு ஊறுகாய்களுக்கு பயன்படுத்தவும்.',
      nutrition: { energyKcal: 884, totalFatG: 100, mufaG: 40, pufaG: 41, transFatG: 0 },
      storageEn: 'Keep sealed in cool pantry away from moisture.',
      storageTa: 'ஈரப்பதம் இல்லாத குளிர்ந்த இடத்தில் மூடி சேமிக்கவும்.',
      shelfLifeDays: 240,
      hsnCode: '1515',
      gstPercent: 5,
      attributes: {
        bestForEn: 'Cooking & Pickles',
        bestForTa: 'சமையல் & ஊறுகாய்',
        strength: 5,
        purityBadgeEn: 'Wood-Pressed · Pour Cap',
        purityBadgeTa: 'மரச்செக்கு · 1L & 500mL',
      },
      badges: ['best_seller', 'cold_pressed'],
      images: [IMAGES.sesame, IMAGES.sesame500, IMAGES.studioSesame],
      videoUrl: 'chekku-press-preview',
      status: 'live',
      rating: 4.9,
      reviewCount: 315,
      salesLast30Days: 0,
      seoTitle: 'Chekku Gingelly Oil (AU-105 / AU-106) | Aura Chekku',
      seoDescription: 'Wood-pressed AURA Chekku Gingelly Oil in 1 L and 500 mL pour-cap bottles.',
      variants: makeBrochureOilVariants('prod-sesame', 'AU-105', 'AU-106', 40000, 23000, 44, 58),
    },

    // 02 — SPROUTED MIXES (AU-201 to AU-204)
    {
      id: 'prod-ulundhu-kali',
      slug: 'sprouted-ulundhu-kali-mix',
      categorySlug: 'sprouted-mixes',
      useType: 'sprouted_mixes',
      nameEn: 'Sprouted Ulundhu Kali Mix',
      nameTa: 'முளைகட்டிய உளுந்தங் களி மாவு',
      shortTagEn: 'Sprouted · 200 g (Set of 2 pouches)',
      shortTagTa: 'வீட்டுச் சுவை · 200 கிராம் (2 பவுச் தொகுப்பு)',
      descriptionEn:
        'A traditional sprouted urad (ulundhu) kali mix. Simple to prepare, with a wholesome home-style taste.',
      descriptionTa:
        'வீட்டுச் சுவையில் எளிதாகக் கிளறும் பாரம்பரிய முளைகட்டிய கருப்பு உளுந்தங்களி மாவு.',
      benefitsEn: [
        'Made from sprouted whole urad dal for high digestibility & iron',
        'Quick 8-minute preparation with palm jaggery & Chekku Gingelly Oil',
        'No artificial colours, flavours, or preservatives (AU-201)',
      ],
      benefitsTa: [
        'முளைகட்டிய உளுந்து என்பதால் எளிதில் செரிமானம் & உடல் வலிமை தரும்',
        'நல்லெண்ணெய் & நாட்டுச்சர்க்கரையுடன் 8 நிமிடத்தில் தயாரிக்கலாம்',
        'செயற்கை நிறமிகள் மற்றும் ரசாயனங்கள் இல்லாதது (AU-201)',
      ],
      howToUseEn: 'Whisk 1 cup mix with water, simmer gently while stirring, and serve warm with AURA Chekku Gingelly Oil & Herbal Jaggery.',
      howToUseTa: 'மாவுடன் தண்ணீர் சேர்த்து கட்டியின்றி கலந்து மிதமான தீயில் கிளறி நல்லெண்ணெய் ஊற்றி பரிமாறவும்.',
      nutrition: { energyKcal: 360, totalFatG: 2, mufaG: 1, pufaG: 1, transFatG: 0 },
      storageEn: 'Reseal zip-lock pouch after opening and store in a cool dry jar.',
      storageTa: 'பயன்படுத்திய பின் ஜிப்-லாக் பையை நன்கு மூடி உலர்ந்த இடத்தில் வைக்கவும்.',
      shelfLifeDays: 180,
      hsnCode: '1901',
      gstPercent: 5,
      attributes: {
        bestForEn: 'Morning Kali & Bone Strength',
        bestForTa: 'காலை சத்தான களி',
        strength: 3,
        purityBadgeEn: 'Sprouted · Set of 2',
        purityBadgeTa: 'முளைகட்டியது · 2 பவுச்',
      },
      badges: ['best_seller', 'new'],
      images: [IMAGES.ulundhuKali],
      status: 'live',
      rating: 4.9,
      reviewCount: 162,
      salesLast30Days: 0,
      seoTitle: 'Sprouted Ulundhu Kali Mix (AU-201) | Aura Chekku',
      seoDescription: 'Traditional sprouted urad ulundhu kali mix in 200 g set of 2 pouches.',
      variants: makeBrochurePouchVariant('prod-ulundhu-kali', 'AU-201', '200 g (Set of 2)', 200, 14000, 52),
    },
    {
      id: 'prod-kavuni-kali',
      slug: 'karuppu-kavuni-sprouted-ulundhan-kali-mix',
      categorySlug: 'sprouted-mixes',
      useType: 'sprouted_mixes',
      nameEn: 'Karuppu Kavuni Sprouted Ulundhan Kali Mix',
      nameTa: 'கருப்பு கவுனி முளைகட்டிய உளுந்தங்களி மாவு',
      shortTagEn: 'Black Kavuni Rice + Sprouted Urad · 200 g (Set of 2)',
      shortTagTa: 'கருப்பு கவுனி அரிசி + முளைகட்டிய உளுந்து · 200g',
      descriptionEn:
        'Black kavuni rice with sprouted urad. A traditional kali mix with a rich, earthy taste and antioxidant anthocyanins.',
      descriptionTa:
        'பாரம்பரிய கருப்பு கவுனி அரிசி மற்றும் முளைகட்டிய உளுந்து சேர்ந்த செழுமையான சத்து நிறைந்த களி மாவு.',
      benefitsEn: [
        'Heirloom Karuppu Kavuni rice blended with sprouted urad dal',
        'Naturally rich in dietary fibre and deep roasted aroma',
        'Set of 2 home-made 200 g pouches (AU-202)',
      ],
      benefitsTa: [
        'பாரம்ரிய கருப்பு கவுனி அரிசி மற்றும் முளைகட்டிய உளுந்தின் கூட்டுச் சத்து',
        'நார்ச்சத்து மற்றும் ஆன்டி-ஆக்ஸிடன்ட்கள் நிறைந்தது',
        '200 கிராம் 2 பவுச் தொகுப்பு (AU-202)',
      ],
      howToUseEn: 'Cook with water for 8–10 minutes on low flame and finish with herbal jaggery and Chekku Gingelly Oil.',
      howToUseTa: 'நீரில் கரைத்து சிறு தீயில் வேகவைத்து நாட்டுச்சர்க்கரை & நல்லெண்ணெய் சேர்த்து சுவைக்கவும்.',
      nutrition: { energyKcal: 368, totalFatG: 2, mufaG: 1, pufaG: 1, transFatG: 0 },
      storageEn: 'Store tightly sealed in cool dry cabinet.',
      storageTa: 'உலர்ந்த காற்றுப் புகாத இடத்தில் சேமிக்கவும்.',
      shelfLifeDays: 180,
      hsnCode: '1901',
      gstPercent: 5,
      attributes: {
        bestForEn: 'Antioxidant Traditional Meal',
        bestForTa: 'பாரம்பரிய சத்தான உணவு',
        strength: 4,
        purityBadgeEn: 'Sprouted · Set of 2',
        purityBadgeTa: 'கருப்பு கவுனி · 2 பவுச்',
      },
      badges: ['best_seller', 'new'],
      images: [IMAGES.kavuniKali],
      status: 'live',
      rating: 4.9,
      reviewCount: 144,
      salesLast30Days: 0,
      seoTitle: 'Karuppu Kavuni Sprouted Ulundhan Kali Mix (AU-202) | Aura',
      seoDescription: 'Black kavuni rice with sprouted urad kali mix — 200 g set of 2 pouches.',
      variants: makeBrochurePouchVariant('prod-kavuni-kali', 'AU-202', '200 g (Set of 2)', 200, 15000, 44),
    },
    {
      id: 'prod-ragi-malt',
      slug: 'sprouted-ragi-malt',
      categorySlug: 'sprouted-mixes',
      useType: 'sprouted_mixes',
      nameEn: 'Sprouted Ragi Malt',
      nameTa: 'முளைகட்டிய கேழ்வரகு கூழ் மாவு',
      shortTagEn: 'Sprouted Ragi + Nuts · 200 g (Set of 2 pouches)',
      shortTagTa: 'நட்ஸ் & முளைகட்டிய ராகி · காலை சத்து பானம்',
      descriptionEn:
        'Sprouted ragi (finger millet) malt with nuts. A wholesome, calcium-rich start for your family’s morning.',
      descriptionTa:
        'முளைகட்டிய கேழ்வரகு மற்றும் பாதாம் முந்திரி நட்ஸ் சேர்ந்த சத்தான, சுவையான காலை பான மாவு.',
      benefitsEn: [
        'Sprouted finger millet naturally unlocks iron & calcium absorption',
        'Blended with roasted almonds, cashews & cardamom—no artificial flavour',
        'Comes in a convenient 200 g set of 2 pouches (AU-203)',
      ],
      benefitsTa: [
        'கால்சியம் மற்றும் இரும்புச்சத்து எளிதில் கிடைக்க முளைகட்டிய கேழ்வரகு',
        'பாதாம், முந்திரி & ஏலக்காய் சுவையுடன் குழந்தைகள் முதல் பெரியவர் வரை ஏற்றது',
        '200 கிராம் 2 பவுச் தொகுப்பு (AU-203)',
      ],
      howToUseEn: 'Mix 2 tbsp in cold milk or water, bring to a gentle simmer for 3 minutes, and sweeten with Herbal Jaggery Powder.',
      howToUseTa: 'பால் அல்லது நீரில் 2 ஸ்பூன் கலந்து 3 நிமிடம் கொதிக்க வைத்து நாட்டுச்சர்க்கரை சேர்த்துப் பருகவும்.',
      nutrition: { energyKcal: 382, totalFatG: 4, mufaG: 2, pufaG: 1, transFatG: 0 },
      storageEn: 'Keep pouch tightly sealed in a cool pantry.',
      storageTa: 'குளிர்ந்த உலர்ந்த இடத்தில் மூடி வைக்கவும்.',
      shelfLifeDays: 180,
      hsnCode: '1901',
      gstPercent: 5,
      attributes: {
        bestForEn: 'Kids & Family Breakfast Drink',
        bestForTa: 'காலை சத்து பானம்',
        strength: 2,
        purityBadgeEn: 'Sprouted · Set of 2',
        purityBadgeTa: 'நட்ஸ் கலந்தது · 2 பவுச்',
      },
      badges: ['new', 'offer'],
      images: [IMAGES.ragiMalt],
      status: 'live',
      rating: 4.8,
      reviewCount: 118,
      salesLast30Days: 0,
      seoTitle: 'Sprouted Ragi Malt (AU-203) | Aura Chekku',
      seoDescription: 'Sprouted ragi finger millet malt with nuts in 200 g set of 2 pouches.',
      variants: makeBrochurePouchVariant('prod-ragi-malt', 'AU-203', '200 g (Set of 2)', 200, 15000, 40),
    },
    {
      id: 'prod-vendaya-kali',
      slug: 'sprouted-vendaya-kali-mix',
      categorySlug: 'sprouted-mixes',
      useType: 'sprouted_mixes',
      nameEn: 'Sprouted Vendaya Kali Mix',
      nameTa: 'முளைகட்டிய வெந்தயக் களி மாவு',
      shortTagEn: 'Sprouted Fenugreek Cooling Kali · 200 g (Set of 2)',
      shortTagTa: 'உடல் சூட்டை தணிக்கும் வெந்தயக் களி · 200g',
      descriptionEn:
        'Sprouted vendhayam (fenugreek) kali mix, prepared in the traditional way for body cooling and gut harmony.',
      descriptionTa:
        'உடல் சூட்டைத் தணித்து செரிமானத்தை சீராக்கும் பாரம்பரிய முளைகட்டிய வெந்தயக் களி மாவு.',
      benefitsEn: [
        'Traditional cooling Tamil Nadu breakfast packed with sprouted fenugreek',
        'Zero synthetic bitterness suppressors or preservatives',
        'Set of 2 sealed pouches of 200 g (AU-204)',
      ],
      benefitsTa: [
        'பாரம்பரிய முறையில் உடல் குளிர்ச்சி தரும் முளைகட்டிய வெந்தயக் களி',
        'செயற்கை ரசாயனங்கள் எதுவும் சேர்க்கப்படாதது',
        '200 கிராம் 2 பவுச் தொகுப்பு (AU-204)',
      ],
      howToUseEn: 'Stir with water until smooth, cook on low heat, and top generously with palm/herbal jaggery and Chekku Gingelly Oil.',
      howToUseTa: 'தண்ணீரில் கரைத்து மிதமான தீயில் கிளறி வெல்லம் & நல்லெண்ணெயுடன் பரிமாறவும்.',
      nutrition: { energyKcal: 352, totalFatG: 3, mufaG: 1, pufaG: 1, transFatG: 0 },
      storageEn: 'Keep sealed in a dry container away from steam.',
      storageTa: 'ஈரமின்றி உலர்ந்த பாத்திரத்தில் மூடி வைக்கவும்.',
      shelfLifeDays: 180,
      hsnCode: '1901',
      gstPercent: 5,
      attributes: {
        bestForEn: 'Body Cooling & Gut Health',
        bestForTa: 'உடல் குளிர்ச்சி',
        strength: 4,
        purityBadgeEn: 'Sprouted · Set of 2',
        purityBadgeTa: 'முளைகட்டியது · 2 பவுச்',
      },
      badges: ['new'],
      images: [IMAGES.vendayaKali],
      status: 'live',
      rating: 4.8,
      reviewCount: 92,
      salesLast30Days: 0,
      seoTitle: 'Sprouted Vendaya Kali Mix (AU-204) | Aura Chekku',
      seoDescription: 'Traditional sprouted fenugreek vendaya kali mix in 200 g set of 2 pouches.',
      variants: makeBrochurePouchVariant('prod-vendaya-kali', 'AU-204', '200 g (Set of 2)', 200, 14000, 34),
    },

    // 03 — JAGGERY & HEALTH MIX (AU-205 to AU-206)
    {
      id: 'prod-herbal-jaggery',
      slug: 'herbal-jaggery-powder',
      categorySlug: 'pantry',
      useType: 'pantry',
      nameEn: 'Herbal Jaggery Powder',
      nameTa: 'மூலிகை நாட்டுச்சர்க்கரை',
      shortTagEn: 'Herbal Nattu Sarkarai · 400 g Zip-lock Pouch',
      shortTagTa: 'சுக்கு & மூலிகைகள் கலந்த நாட்டுச்சர்க்கரை · 400g',
      descriptionEn:
        'Herbal nattu sarkarai (jaggery) powder blended with traditional immunity herbs and aromatic spices in a shelf-ready zip-lock pouch.',
      descriptionTa:
        'பாரம்பரிய மூலிகைகள் மற்றும் நறுமணப் பொருட்கள் கலந்த சுத்தமான நாட்டுச்சர்க்கரை 400 கிராம் ஜிப்-லாக் பவுச்.',
      benefitsEn: [
        'Unrefined sugarcane jaggery infused with dry ginger, tulsi & herbs',
        'Ideal natural sweetener for coffee, ragi malt, kali, and panagam',
        'Resealable 400 g zip-lock standee pouch (AU-205)',
      ],
      benefitsTa: [
        'சுக்கு, துளசி & பாரம்பரிய மூலிகைகள் கலந்த ரசாயனமில்லா இனிப்பு',
        'காபி, கேழ்வரகு கூழ் மற்றும் களி உணவுகளுக்கு மிக உகந்தது',
        '400 கிராம் ஜிப்-லாக் பவுச் (AU-205)',
      ],
      howToUseEn: 'Stir 1–2 tsp into warm milk, filter coffee, herbal tea, or drizzle over cooked kali mixes.',
      howToUseTa: 'சூடான பால், காபி, தேநீர் அல்லது களியுடன் 1–2 ஸ்பூன் சேர்த்துப் பயன்படுத்தவும்.',
      nutrition: { energyKcal: 383, totalFatG: 0, mufaG: 0, pufaG: 0, transFatG: 0 },
      storageEn: 'Zip lock tightly after every scoop to keep crystals free-flowing.',
      storageTa: 'ஒவ்வொரு முறையும் ஜிப்-லாக்கை இறுக்கமாக மூடி வைக்கவும்.',
      shelfLifeDays: 270,
      hsnCode: '1701',
      gstPercent: 5,
      attributes: {
        bestForEn: 'Tea, Coffee & Kali Sweetener',
        bestForTa: 'தேநீர் & களி இனிப்பு',
        strength: 3,
        purityBadgeEn: 'Herbal · Zip-Lock',
        purityBadgeTa: 'மூலிகை · 400g',
      },
      badges: ['best_seller', 'offer'],
      images: [IMAGES.herbalJaggery],
      status: 'live',
      rating: 4.9,
      reviewCount: 185,
      salesLast30Days: 0,
      seoTitle: 'Herbal Jaggery Powder 400g (AU-205) | Aura Chekku',
      seoDescription: 'Herbal nattu sarkarai jaggery powder blended with traditional herbs and spices.',
      variants: makeBrochurePouchVariant('prod-herbal-jaggery', 'AU-205', '400 g', 400, 9500, 68),
    },
    {
      id: 'prod-health-mix',
      slug: 'health-mix',
      categorySlug: 'pantry',
      useType: 'pantry',
      nameEn: 'Health Mix',
      nameTa: 'பாரம்பரிய சத்துமாவு',
      shortTagEn: '40+ Natural Millets, Grains & Nuts · 200 g Pouch',
      shortTagTa: '40+ சிறுதானியங்கள் & பருப்புகள் · 200g சத்துமாவு',
      descriptionEn:
        'Traditional multi-millet health mix made with 40+ natural ingredients, sprouted grains, pulses, and nuts for high protein and fibre.',
      descriptionTa:
        '40-க்கும் மேற்பட்ட சிறுதானியங்கள், தானியங்கள் மற்றும் பாதாம் முந்திரி பருப்புகளால் தயாரிக்கப்பட்ட பாரம்பரிய சத்துமாவு.',
      benefitsEn: [
        '40+ slow-roasted millets, grains, nuts & natural spices',
        'High protein & high fibre multi-millet formula with zero preservatives',
        'Resealable 200 g zip-lock standee pouch (AU-206)',
      ],
      benefitsTa: [
        '40+ சிறுதானியங்கள், பயறு வகைகள் மற்றும் நட்ஸ் சேர்ந்த முழுமையான சத்து',
        'புரதம் & நார்ச்சத்து நிறைந்த செயற்கை நிறமி இல்லாத தயாரிப்பு',
        '200 கிராம் ஜிப்-லாக் பவுச் (AU-206)',
      ],
      howToUseEn: 'Whisk 2 tbsp into 200 ml water or milk, simmer 4 minutes while stirring, and sweeten with Herbal Jaggery Powder.',
      howToUseTa: '200 மி.லி பால் அல்லது நீரில் 2 ஸ்பூன் கலந்து 4 நிமிடம் கொதிக்க வைத்து பரிமாறவும்.',
      nutrition: { energyKcal: 392, totalFatG: 5, mufaG: 2, pufaG: 2, transFatG: 0 },
      storageEn: 'Close zip-lock seal tightly after use; refrigerate or keep in a cool cabinet.',
      storageTa: 'பயன்படுத்திய பின் ஜிப்-லாக் பையை நன்கு மூடி சேமிக்கவும்.',
      shelfLifeDays: 180,
      hsnCode: '1901',
      gstPercent: 5,
      attributes: {
        bestForEn: 'Daily Family Nutrition Drink',
        bestForTa: 'குடும்ப தினசரி சத்துபானம்',
        strength: 3,
        purityBadgeEn: '40+ Multi-Millet',
        purityBadgeTa: '40+ பொருட்கள் · 200g',
      },
      badges: ['best_seller', 'few_left'],
      images: [IMAGES.healthMix],
      status: 'live',
      rating: 5.0,
      reviewCount: 204,
      salesLast30Days: 0,
      seoTitle: 'AURA 40+ Ingredient Health Mix 200g (AU-206) | Aura Chekku',
      seoDescription: 'Traditional multi-millet health mix with 40+ natural ingredients, grains and nuts.',
      variants: makeBrochurePouchVariant('prod-health-mix', 'AU-206', '200 g', 200, 15000, 6),
    },
  ];

  // Generate FEFO batches for every active brochure variant (2 batches per variant: older first-out + fresher batch)
  const batches: Batch[] = [];
  let bIdx = 1;
  for (const prod of products) {
    for (const v of prod.variants) {
      const olderQty = Math.max(1, Math.floor(v.onHand * 0.35));
      const newerQty = Math.max(0, v.onHand - olderQty);
      const code = prod.slug.includes('groundnut')
        ? 'GN'
        : prod.slug.includes('gingelly')
          ? 'SE'
          : prod.slug.includes('coconut')
            ? 'CC'
            : prod.slug.includes('ulundhu-kali')
              ? 'UK'
              : prod.slug.includes('kavuni')
                ? 'KK'
                : prod.slug.includes('ragi')
                  ? 'RM'
                  : prod.slug.includes('vendaya')
                    ? 'VK'
                    : prod.slug.includes('jaggery')
                      ? 'HJ'
                      : 'HM';
      batches.push({
        id: `batch-${bIdx++}`,
        batchNumber: code === 'GN' && v.sizeLabel === '1 L' ? 'BATCH-GN-2610' : `BATCH-${code}-26${String(10 + (bIdx % 8)).padStart(2, '0')}`,
        productId: prod.id,
        productNameEn: prod.nameEn,
        variantId: v.id,
        sizeLabel: v.sizeLabel,
        pressedOn: '2026-10-08',
        bestBefore: '2027-04-08',
        seedSource: code === 'SE' ? 'Tindivanam Farms, TN' : 'Pollachi Farms, TN',
        qtyMade: olderQty + 25,
        qtyAvailable: olderQty,
        labReportUrl: `/api/v1/batches/${code === 'GN' && v.sizeLabel === '1 L' ? 'BATCH-GN-2610' : `BATCH-${code}-2610`}/report`,
        labSummary: {
          ffaPercent: prod.useType === 'chekku_oils' ? '0.18%' : 'Moisture 4.2%',
          peroxideValue: prod.useType === 'chekku_oils' ? '1.2 meq/kg' : 'Zero Preservatives',
          moisturePercent: '0.04%',
          adulterationTest: 'Passed — 0% Mineral/Argemone Oil',
          testedLab: 'Coimbatore NABL Certified Food Lab',
        },
        status: olderQty <= 5 ? 'near_expiry' : 'active',
      });
      if (newerQty > 0) {
        batches.push({
          id: `batch-${bIdx++}`,
          batchNumber: `BATCH-${code}-2611-${bIdx}`,
          productId: prod.id,
          productNameEn: prod.nameEn,
          variantId: v.id,
          sizeLabel: v.sizeLabel,
          pressedOn: '2026-11-05',
          bestBefore: '2027-05-05',
          seedSource: code === 'SE' ? 'Tindivanam Farms, TN' : 'Pollachi Farms, TN',
          qtyMade: newerQty + 15,
          qtyAvailable: newerQty,
          labReportUrl: `/api/v1/batches/BATCH-${code}-2611-${bIdx}/report`,
          labSummary: {
            ffaPercent: prod.useType === 'chekku_oils' ? '0.15%' : 'Moisture 3.9%',
            peroxideValue: prod.useType === 'chekku_oils' ? '0.9 meq/kg' : 'Zero Preservatives',
            moisturePercent: '0.03%',
            adulterationTest: 'Passed — 0% Mineral/Argemone Oil',
            testedLab: 'Coimbatore NABL Certified Food Lab',
          },
          status: 'active',
        });
      }
    }
  }

  const customers: Customer[] = [];
  const addresses: Address[] = [];
  const orders: Order[] = [];

  const courierPartners: CourierPartner[] = [
    {
      id: 'cour-delhivery',
      code: 'delhivery',
      name: 'Delhivery Surface (Business Rate)',
      isActive: true,
      priority: 1,
      accountStatus: 'connected',
      pickupAddress: '85, E Masi St, Kamarajar Salai, Madurai Main, Madurai, TN 625001',
      pickupPincode: '625001',
      walletBalancePaise: 0,
      baseRatePaise: 7800,
      per500gPaise: 2550,
      avgDeliveryDays: 3.0,
      failureRatePercent: 0,
      damageRatePercent: 0,
      avgCostPaise: 7800,
    },
    {
      id: 'cour-dtdc',
      code: 'dtdc',
      name: 'Delhivery Express Air',
      isActive: true,
      priority: 2,
      accountStatus: 'connected',
      pickupAddress: '85, E Masi St, Kamarajar Salai, Madurai Main, Madurai, TN 625001',
      pickupPincode: '625001',
      walletBalancePaise: 0,
      baseRatePaise: 10100,
      per500gPaise: 3300,
      avgDeliveryDays: 2.0,
      failureRatePercent: 0,
      damageRatePercent: 0,
      avgCostPaise: 10100,
    },
    {
      id: 'cour-shiprocket',
      code: 'shiprocket',
      name: 'Shiprocket Aggregator',
      isActive: true,
      priority: 3,
      accountStatus: 'connected',
      pickupAddress: '85, E Masi St, Kamarajar Salai, Madurai Main, Madurai, TN 625001',
      pickupPincode: '625001',
      walletBalancePaise: 0,
      baseRatePaise: 8500,
      per500gPaise: 2400,
      avgDeliveryDays: 3.2,
      failureRatePercent: 0,
      damageRatePercent: 0,
      avgCostPaise: 8500,
    },
    {
      id: 'cour-indiapost',
      code: 'indiapost',
      name: 'India Post Parcel',
      isActive: false,
      priority: 4,
      accountStatus: 'sandbox',
      pickupAddress: '85, E Masi St, Kamarajar Salai, Madurai Main, Madurai, TN 625001',
      pickupPincode: '625001',
      walletBalancePaise: 0,
      baseRatePaise: 6500,
      per500gPaise: 1800,
      avgDeliveryDays: 5.1,
      failureRatePercent: 0,
      damageRatePercent: 0,
      avgCostPaise: 6500,
    },
    {
      id: 'cour-local',
      code: 'local',
      name: 'Madurai Local Mill Delivery (FREE)',
      isActive: true,
      priority: 0,
      accountStatus: 'connected',
      pickupAddress: '85, E Masi St, Kamarajar Salai, Madurai Main, Madurai, TN 625001',
      pickupPincode: '625001',
      walletBalancePaise: 0,
      baseRatePaise: 0,
      per500gPaise: 0,
      avgDeliveryDays: 1.0,
      failureRatePercent: 0,
      damageRatePercent: 0,
      avgCostPaise: 0,
    },
  ];

  const shippingRule: ShippingRule = {
    freeAbovePaise: 149900,
    flatLocalPaise: 7800,
    flatNationalPaise: 12400,
    codEnabled: true,
    codFeePaise: 4000,
    codMaxOrderPaise: 500000,
    codAllowedPincodePrefixes: ['6', '5', '4', '3', '2', '1', '7', '8'],
    blockedPincodes: ['999999', '110999'],
    selectionStrategy: 'cheapest',
  };

  const shipments: Shipment[] = [];
  const codRemittances: CodRemittance[] = [];
  const claims: ReturnClaim[] = [];
  const tickets: SupportTicket[] = [];
  const subscriptions: Subscription[] = [];

  const reviews: Review[] = [
    {
      id: 'rev-1',
      productId: 'prod-groundnut',
      customerName: 'Lakshmi Narayanan',
      city: 'Chennai',
      rating: 5,
      textEn: 'The aroma while tempering mustard seeds takes me back to my grandmother’s kitchen in Pollachi. Zero foam while frying!',
      textTa: 'கடுகு தாளிக்கும் போது வரும் மணம் அற்புதம். பொரிக்கும் போது நுரை வரவே இல்லை.',
      photos: [IMAGES.groundnut],
      verifiedPurchase: true,
      status: 'approved',
      createdAt: '2026-11-10T10:00:00Z',
    },
    {
      id: 'rev-2',
      productId: 'prod-sesame',
      customerName: 'Karpagam V.',
      city: 'Madurai',
      rating: 5,
      textEn: 'Authentic chekku gingelly oil with deep classic taste. Voice review in Tamil recorded after 3rd bottle!',
      textTa: 'மூன்றாவது முறையாக வாங்குகிறேன். பாரம்பரிய நல்லெண்ணெய் மணம் மிக அருமை!',
      photos: [IMAGES.sesame],
      isVoiceTamil: true,
      voiceDurationSec: 18,
      verifiedPurchase: true,
      status: 'approved',
      createdAt: '2026-11-12T14:20:00Z',
    },
    {
      id: 'rev-3',
      productId: 'prod-kavuni-kali',
      customerName: 'Dr. Anandhi R.',
      city: 'Coimbatore',
      rating: 5,
      textEn: 'The Karuppu Kavuni Sprouted Kali Mix and Herbal Jaggery make our family breakfast effortless and nourishing.',
      textTa: 'கருப்பு கவுனி களி மாவு மற்றும் மூலிகை நாட்டுச்சர்க்கரை குடும்ப காலை உணவிற்கு அருமை.',
      photos: [IMAGES.kavuniKali],
      verifiedPurchase: true,
      status: 'approved',
      createdAt: '2026-11-14T09:15:00Z',
    },
  ];

  const poll: Poll = {
    id: 'poll-fav-oil',
    questionEn: 'Which AURA range staple rules your kitchen?',
    questionTa: 'உங்கள் சமையலறையின் விருப்பமான ஆரா தயாரிப்பு எது?',
    options: [
      { id: 'opt-gn', productSlug: 'chekku-groundnut-oil', labelEn: 'Chekku Groundnut Oil', labelTa: 'செக்கு கடலை எண்ணெய்', image: IMAGES.groundnut, votes: 0 },
      { id: 'opt-se', productSlug: 'chekku-gingelly-oil', labelEn: 'Chekku Gingelly Oil', labelTa: 'செக்கு நல்லெண்ணெய்', image: IMAGES.sesame, votes: 0 },
      { id: 'opt-cc', productSlug: 'chekku-coconut-oil', labelEn: 'Chekku Coconut Oil', labelTa: 'செக்கு தேங்காய் எண்ணெய்', image: IMAGES.coconut, votes: 0 },
      { id: 'opt-kk', productSlug: 'karuppu-kavuni-sprouted-ulundhan-kali-mix', labelEn: 'Karuppu Kavuni Kali Mix', labelTa: 'கருப்பு கவுனி களி மாவு', image: IMAGES.kavuniKali, votes: 0 },
    ],
    votedPhones: [],
  };

  const blogPosts: BlogPost[] = [
    {
      id: 'blog-1',
      slug: 'why-wooden-chekku-stays-cool',
      categoryEn: 'Mill Craft',
      categoryTa: 'செக்கு அறிவியல்',
      titleEn: 'Why Vaagai Wood Keeps Cold-Pressed Oil Below 42°C',
      titleTa: 'வாகை மரச்செக்கு ஏன் எண்ணெயை சூடேற்றாமல் ஆட்டுகிறது?',
      excerptEn: 'Inside the physics of slow 14 RPM wooden crushing versus 200°C industrial expellers.',
      excerptTa: '14 சுற்றுகள் கொண்ட மரச்செக்கிற்கும் 200°C தொழிற்சாலை இயந்திரத்திற்கும் உள்ள வித்தியாசம்.',
      contentEn: [
        'When oilseeds are crushed in high-speed steel expellers, friction pushes temperatures above 180°C—destroying natural tocopherols, phytosterols, and nutty aroma.',
        'Our traditional Vaagai wood (Albizia lebbeck) mortar absorbs friction heat while turning at just 14 revolutions per minute. Every drop settles naturally for 48 hours without bleaching earth or hexane.',
      ],
      contentTa: [
        'வேகமான இரும்பு எக்ஸ்பெல்லர்களில் ஆட்டும் போது 180°C வரை வெப்பம் உயர்ந்து இயற்கை வைட்டமின்கள் அழிந்துவிடும்.',
        'பாரம்பரிய வாகை மர உரல் வெப்பத்தை உறிஞ்சி நிமிடத்திற்கு 14 சுற்றுகளில் மெதுவாக ஆட்டுவதால் சத்துக்கள் முழுமையாகக் கிடைக்கின்றன.',
      ],
      image: IMAGES.heroMill,
      readingMinutes: 4,
      publishedAt: '2026-11-08',
      relatedProductSlug: 'chekku-groundnut-oil',
    },
    {
      id: 'blog-2',
      slug: 'kongu-groundnut-chutney-recipe',
      categoryEn: 'Kitchen Recipe',
      categoryTa: 'சமையல் குறிப்பு',
      titleEn: 'Pollachi Grandmother’s Roasted Peanut & Gingelly Chutney',
      titleTa: 'பொள்ளாச்சி பாட்டி கைப்பக்குவ வறுகடலை - நல்லெண்ணெய் சட்னி',
      excerptEn: 'A 10-minute breakfast pairing where raw cold-pressed gingelly oil makes all the difference.',
      excerptTa: 'இட்லி தோசைக்கு அட்டகாசமான சுத்தமான நல்லெண்ணெய் தாளிப்பு சட்னி.',
      contentEn: [
        'Slow-roast skinless Pollachi peanuts in 1 tbsp Aura Chekku Groundnut Oil with dry red chillies and tamarind.',
        'Finish the chutney with a generous swirl of raw Aura Chekku Gingelly Oil and crackling mustard seeds for deep nutty depth.',
      ],
      contentTa: [
        'பொள்ளாச்சி நிலக்கடலையை ஒரு ஸ்பூன் ஆரா கடலை எண்ணெயில் பொன்னிறமாக வறுத்து வரமிளகாய், புளியுடன் அரைக்கவும்.',
        'இறுதியில் பச்சை நல்லெண்ணெயில் கடுகு தாளித்து ஊற்றினால் மணமும் சுவையும் அள்ளும்.',
      ],
      image: IMAGES.groundnut,
      readingMinutes: 3,
      publishedAt: '2026-11-11',
      relatedProductSlug: 'chekku-gingelly-oil',
    },
    {
      id: 'blog-3',
      slug: 'how-to-read-oil-lab-report',
      categoryEn: 'Purity Guide',
      categoryTa: 'தர வழிகாட்டி',
      titleEn: 'How to Read Your Bottle’s Batch Lab Report in 60 Seconds',
      titleTa: 'உங்கள் பாட்டில் ஆய்வக அறிக்கையை 60 வினாடிகளில் சரிபார்ப்பது எப்படி?',
      excerptEn: 'Understanding Free Fatty Acid (FFA), Peroxide Value, and why zero mineral oil matters.',
      excerptTa: 'FFA அளவு, பெராக்சைடு மதிப்பு மற்றும் கலப்படமற்ற சோதனைகளை எளிதில் புரிந்துகொள்ளுங்கள்.',
      contentEn: [
        'Every Aura bottle carries a batch stamp like BATCH-GN-2610. Scan the QR code or enter it on our Quality page to inspect FFA (<0.5% indicates fresh, clean seeds) and Peroxide Value (<2 meq/kg proves zero rancidity).',
      ],
      contentTa: [
        'ஒவ்வொரு ஆரா பாட்டிலிலும் உள்ள பேட்ச் எண்ணை எங்கள் தரச் சான்று பக்கத்தில் உள்ளிட்டு FFA மற்றும் பெராக்சைடு அளவுகளை நேரடியாகச் சரிபார்க்கலாம்.',
      ],
      image: IMAGES.sesame,
      readingMinutes: 5,
      publishedAt: '2026-11-14',
      relatedProductSlug: 'chekku-coconut-oil',
    },
  ];

  const siteConfig: SiteConfig = {
    announcements: [
      {
        id: 'ann-1',
        textEn: 'FREE Delivery Inside Madurai (625xxx) · Pan-India Delhivery Business Shipping Outside Madurai!',
        textTa: 'மதுரைக்குள் (625xxx) இலவச டெலிவரி! வெளியிடங்களுக்கு Delhivery கூரியர் சேவை.',
        link: '/shop',
        bgColor: '#1F4D36',
        countdownEnd: new Date(Date.now() + 72 * 3600000).toISOString(),
        isActive: true,
      },
      {
        id: 'ann-2',
        textEn: 'Use code AURA10 for 10% OFF (up to ₹200) on Chekku Oils, Kali Mixes & Health Mix',
        textTa: 'செக்கு எண்ணெய், களி மாவு & சத்துமாவு ஆர்டர்களுக்கு AURA10 குறியீட்டில் 10% தள்ளுபடி',
        link: '/offers',
        bgColor: '#1F4D36',
        isActive: true,
      },
    ],
    heroSlides: [
      {
        id: 'slide-1',
        order: 1,
        headlineEn: 'Pressed slow. Poured pure.',
        headlineTa: 'மெதுவான ஆட்டல். சுத்தமான ஊற்றல்.',
        sublineEn: 'Traditional wood-pressed chekku oils, sprouted kali mixes, herbal jaggery & 40+ millet health mix from our official 2026–27 range.',
        sublineTa: 'மரச்செக்கு எண்ணெய்கள், முளைகட்டிய களி மாவு, மூலிகை நாட்டுச்சர்க்கரை & 40+ சத்துமாவு—நேரடியாக உங்கள் வீடு தேடி.',
        ctaTextEn: 'Shop Brochure Range',
        ctaTextTa: 'பொருட்கள் வாங்க',
        ctaLink: '/shop',
        desktopImage: IMAGES.heroMill,
        mobileImage: IMAGES.heroMill,
        altTextEn: 'Traditional wooden chekku oil press extracting golden groundnut oil',
        altTextTa: 'வாகை மரச்செக்கில் கடலை எண்ணெய் ஆட்டும் காட்சி',
        startDate: '2026-01-01',
        endDate: '2027-12-31',
        language: 'both',
        abVariant: 'A',
        views: 0,
        clicks: 0,
        ordersCount: 0,
        isActive: true,
        status: 'published',
      },
      {
        id: 'slide-2',
        order: 2,
        headlineEn: 'From Madurai Mill to your pantry.',
        headlineTa: 'மதுரை ஆலையிலிருந்து உங்கள் சமையலறைக்கு.',
        sublineEn: 'Chekku Coconut, Groundnut & Gingelly Oils plus Sprouted Ulundhu, Karuppu Kavuni, Vendaya Kali & Ragi Malt.',
        sublineTa: 'செக்கு தேங்காய், கடலை, நல்லெண்ணெய் மற்றும் முளைகட்டிய களி மாவு வகைகள்.',
        ctaTextEn: 'Explore All 9 Items',
        ctaTextTa: 'அனைத்தையும் பார்',
        ctaLink: '/shop',
        desktopImage: IMAGES.heroBottles,
        mobileImage: IMAGES.heroBottles,
        altTextEn: 'Bottles of AURA Chekku Coconut, Groundnut, and Gingelly oils',
        altTextTa: 'ஆரா செக்கு எண்ணெய் பாட்டில்கள்',
        startDate: '2026-01-01',
        endDate: '2027-12-31',
        language: 'both',
        abVariant: 'B',
        views: 0,
        clicks: 0,
        ordersCount: 0,
        isActive: true,
        status: 'published',
      },
      {
        id: 'slide-3',
        order: 3,
        headlineEn: '14 RPM wooden chekku. Pure cold-pressed.',
        headlineTa: '14 RPM மரச்செக்கு. சுத்தமான ஆட்டல்.',
        sublineEn: 'Crafted from sun-dried Pollachi groundnuts, Tindivanam sesame, and ball copra at our Madurai store & mill.',
        sublineTa: 'பொள்ளாச்சி நிலக்கடலை, திண்டிவனம் எள் மற்றும் கொப்பரை தேங்காயிலிருந்து ஆட்டப்பட்டது.',
        ctaTextEn: 'See Our Chekku Process',
        ctaTextTa: 'செக்கு செயல்முறை பார்',
        ctaLink: '/our-process',
        desktopImage: IMAGES.studioGroundnut,
        mobileImage: IMAGES.studioGroundnut,
        altTextEn: 'Pure golden Chekku Groundnut Oil',
        altTextTa: 'சுத்தமான கடலை எண்ணெய்',
        startDate: '2026-01-01',
        endDate: '2027-12-31',
        language: 'both',
        abVariant: 'A',
        views: 0,
        clicks: 0,
        ordersCount: 0,
        isActive: true,
        status: 'published',
      },
    ],
    popups: [
      {
        id: 'pop-1',
        titleEn: 'First press perks? Yes, please.',
        titleTa: 'முதல் ஆட்டல் சலுகை வேண்டுமா?',
        cheekyLineEn: 'Take ₹100 off your first pantry order of Chekku Oils, Sprouted Kali Mixes, or Herbal Jaggery.',
        cheekyLineTa: 'முதல் ஆர்டரில் ₹100 தள்ளுபடி பெறுங்கள்.',
        couponCode: 'FIRST100',
        trigger: 'delay_12s',
        showCount: 0,
        signupCount: 0,
        isActive: true,
      },
    ],
    flashSales: [
      {
        id: 'flash-1',
        titleEn: 'Weekend Fresh Press Flash Sale',
        titleTa: 'வார இறுதி புதிய செக்கு சிறப்பு சலுகை',
        productIds: ['prod-coconut', 'prod-groundnut', 'prod-sesame', 'prod-ulundhu-kali'],
        discountPercent: 10,
        startsAt: '2026-01-01T00:00:00Z',
        endsAt: new Date(Date.now() + 48 * 3600000).toISOString(),
        stockLimit: 100,
        soldCount: 0,
        badgeTextEn: '10% Flash Off',
        badgeTextTa: '10% தள்ளுபடி',
        isActive: false,
        approvalStatus: 'approved',
      },
    ],
    coupons: [
      {
        id: 'cp-aura10',
        code: 'AURA10',
        type: 'percent',
        value: 10,
        minOrderPaise: 50000,
        maxDiscountPaise: 20000,
        usageLimit: 500,
        usedCount: 0,
        perCustomerLimit: 3,
        customerGroup: 'All',
        firstOrderOnly: false,
        stackable: false,
        startsAt: '2026-01-01T00:00:00Z',
        endsAt: '2028-01-01T00:00:00Z',
        revenuePaise: 0,
        isActive: true,
        approvalStatus: 'approved',
      },
      {
        id: 'cp-first100',
        code: 'FIRST100',
        type: 'flat',
        value: 10000,
        minOrderPaise: 70000,
        maxDiscountPaise: 10000,
        usageLimit: 300,
        usedCount: 0,
        perCustomerLimit: 1,
        customerGroup: 'All',
        firstOrderOnly: true,
        stackable: false,
        startsAt: '2026-01-01T00:00:00Z',
        endsAt: '2028-01-01T00:00:00Z',
        revenuePaise: 0,
        isActive: true,
        approvalStatus: 'approved',
      },
      {
        id: 'cp-pongal15',
        code: 'PONGAL15',
        type: 'percent',
        value: 15,
        minOrderPaise: 120000,
        maxDiscountPaise: 30000,
        usageLimit: 200,
        usedCount: 0,
        perCustomerLimit: 2,
        customerGroup: 'All',
        firstOrderOnly: false,
        stackable: false,
        startsAt: '2026-01-01T00:00:00Z',
        endsAt: '2028-01-01T00:00:00Z',
        revenuePaise: 0,
        isActive: true,
        approvalStatus: 'approved',
      },
    ],
    combos: [
      {
        id: 'combo-1',
        titleEn: 'Family Pantry Bundle (3+ Packs Save 5%)',
        titleTa: 'குடும்ப சேமிப்பு (3+ பொருட்களுக்கு 5% தள்ளுபடி)',
        ruleTextEn: 'Optional bundle offer for 3 or more bottles or pouches',
        ruleTextTa: '3 அல்லது அதற்கு மேற்பட்ட பொருட்களுக்கு 5% சலுகை',
        minQty: 3,
        discountPercent: 5,
        autoApply: false,
        isActive: false,
      },
    ],
    festivals: [
      {
        id: 'fest-pongal',
        name: 'Thai Pongal Harvest Special',
        festival: 'Pongal',
        themeAccent: '#E3A21A',
        bannerHeadlineEn: 'Celebrate Pongal with Fresh Harvest Chekku Oils',
        bannerHeadlineTa: 'தைப் பொங்கல் சிறப்பு புதிய செக்கு எண்ணெய் தொகுப்பு',
        couponCode: 'PONGAL15',
        startsAt: '2027-01-05',
        endsAt: '2027-01-18',
        isActive: false,
      },
      {
        id: 'fest-deepavali',
        name: 'AURA Kitchen Essentials Offer',
        festival: 'Deepavali',
        themeAccent: '#C7402D',
        bannerHeadlineEn: 'Chekku Oils + Sprouted Kali Mixes + Herbal Jaggery',
        bannerHeadlineTa: 'செக்கு எண்ணெய் + முளைகட்டிய களி மாவு + நாட்டுச்சர்க்கரை · குறியீடு: AURA10',
        couponCode: 'AURA10',
        startsAt: '2026-10-25',
        endsAt: '2026-11-18',
        isActive: true,
      },
    ],
    landingPages: [
      {
        id: 'lp-1',
        slug: 'pongal-family-pack',
        headlineEn: 'Build Your Monthly Chekku & Pantry Box — Save Up to 15%',
        headlineTa: 'உங்கள் குடும்பத்திற்கான மாதாந்திர செக்கு & சத்துமாவு பெட்டி',
        productIds: ['prod-groundnut', 'prod-sesame', 'prod-coconut', 'prod-health-mix'],
        couponCode: 'AURA10',
        visits: 0,
        orders: 0,
        isActive: true,
      },
    ],
    messageCampaigns: [],
    adSpends: [],
    homeSections: [
      { id: 'hero', label: 'Hero Slider', visible: true, order: 1 },
      { id: 'trust', label: 'Trust Numbers Band', visible: true, order: 2 },
      { id: 'shopByOil', label: 'Shop by Oil', visible: true, order: 3 },
      { id: 'bestSellers', label: 'Best Sellers', visible: true, order: 4 },
      { id: 'offersStrip', label: 'Offers & Flash Sale Strip', visible: true, order: 5 },
      { id: 'howItWorks', label: 'How Wooden Chekku Works', visible: true, order: 6 },
      { id: 'poll', label: 'Vote Your Favourite Oil Poll', visible: true, order: 7 },
      { id: 'story', label: 'Our Story, Our Vibe', visible: true, order: 8 },
      { id: 'auraDrops', label: 'Aura Drops Loyalty', visible: true, order: 9 },
      { id: 'reviews', label: 'Customer Reviews', visible: true, order: 10 },
      { id: 'blog', label: 'Blog & Recipes', visible: true, order: 11 },
      { id: 'newsletter', label: 'Newsletter & WhatsApp Offers', visible: true, order: 12 },
      { id: 'ticker', label: 'Scrolling Brand Ticker', visible: true, order: 13 },
    ],
    maintenanceMode: false,
    maintenanceExpectedTime: '30 minutes',
    version: 2,
  };

  const promotionVersions: PromotionVersion[] = [];

  const staffTimestamp = new Date().toISOString();
  const staff: StaffUser[] = [
    { id: 'st-owner', name: 'Sivasanjith R.', email: 'owner@aurachekku.in', phone: '+919944163620', role: 'Owner', isActive: true, twoFactorEnabled: true, lastLoginAt: staffTimestamp },
    { id: 'st-manager', name: 'Kaviyarasan M.', email: 'manager@aurachekku.in', phone: '+919943517648', role: 'Manager', isActive: true, twoFactorEnabled: true, lastLoginAt: staffTimestamp },
    { id: 'st-packing', name: 'Selvam K.', email: 'packing@aurachekku.in', phone: '+919944163621', role: 'Packing', isActive: true, twoFactorEnabled: false, lastLoginAt: staffTimestamp },
    { id: 'st-marketing', name: 'Divya Bharathi', email: 'marketing@aurachekku.in', phone: '+919944163622', role: 'Marketing', isActive: true, twoFactorEnabled: false, lastLoginAt: staffTimestamp },
    { id: 'st-support', name: 'Arun Kumar', email: 'support@aurachekku.in', phone: '+919943517649', role: 'Support', isActive: true, twoFactorEnabled: false, lastLoginAt: staffTimestamp },
    { id: 'st-accountant', name: 'Natarajan S.', email: 'accounts@aurachekku.in', phone: '+919944163623', role: 'Accountant', isActive: true, twoFactorEnabled: false, lastLoginAt: staffTimestamp },
    { id: 'st-editor', name: 'Tamilselvi P.', email: 'content@aurachekku.in', phone: '+919944163624', role: 'Content editor', isActive: true, twoFactorEnabled: false, lastLoginAt: staffTimestamp },
  ];

  const stockMovements: StockMovement[] = [];
  const auditLogs: AuditLogEntry[] = [];
  const notifications: NotificationItem[] = [];

  const settings: StoreSettings = {
    businessName: 'Aura Chekku Oil Mill',
    legalName: 'Aura Chekku Oil Mill',
    gstin: '33AABCA9842F1Z5',
    fssaiNumber: '12423008001942',
    grievanceOfficer: 'Kaviyarasan M. (care@aurachekku.in)',
    supportPhone: '+91 99441 63620',
    supportWhatsapp: '+919943517648',
    supportEmail: 'care@aurachekku.in',
    address: '85, E Masi St, Kamarajar Salai, Madurai Main, Madurai, Tamil Nadu 625001',
    invoicePrefix: 'INV-2627-',
    minProfitMarginPercent: 18,
    discountApprovalLimitPercent: 15,
    refundApprovalLimitPaise: 150000,
    stockReservationMinutes: 10,
    roundOffTotal: true,
    pointsPer10Rupees: 1,
    pointValuePaise: 100, // 1 Aura Drop = Re 1
    dailySalesGoalPaise: 5000000, // Rs 50,000 daily goal
    razorpay: {
      enabled: false,
      mode: 'test',
      merchantName: 'Aura Chekku Oil Mill',
      upiIntentEnabled: true,
      autoCapture: true,
      webhookPath: '/api/v1/payments/razorpay/webhook',
    },
    templates: [
      {
        key: 'order_confirmed',
        label: 'Order Confirmed',
        en: 'Vanakkam {{name}}! Your Aura Chekku order {{order_number}} ({{amount}}) is confirmed. Packing starts shortly.',
        ta: 'வணக்கம் {{name}}! உங்கள் ஆரா செக்கு ஆர்டர் {{order_number}} ({{amount}}) உறுதி செய்யப்பட்டது.',
      },
      {
        key: 'order_shipped',
        label: 'Order Shipped',
        en: 'Good news {{name}}! Order {{order_number}} is shipped via {{courier}}. Track here: {{tracking_link}}',
        ta: 'நற்செய்தி {{name}}! ஆர்டர் {{order_number}} {{courier}} மூலம் அனுப்பப்பட்டது: {{tracking_link}}',
      },
      {
        key: 'order_delivered',
        label: 'Order Delivered',
        en: 'Delivered! Enjoy fresh wood-pressed oils, {{name}}. You earned {{points}} Aura Drops!',
        ta: 'டெலிவரி முடிந்தது! சுத்தமான மரச்செக்கு எண்ணெயை மகிழ்ந்து பயன்படுத்துங்கள் {{name}}.',
      },
    ],
  };

  return {
    products,
    batches,
    stockMovements,
    stockReservations: [],
    customers,
    addresses,
    orders,
    courierPartners,
    shippingRule,
    shipments,
    codRemittances,
    claims,
    tickets,
    subscriptions,
    reviews,
    poll,
    blogPosts,
    siteConfig,
    promotionVersions,
    staff,
    auditLogs,
    notifications,
    settings,
    stockAlerts: [],
    newsletterSubscribers: [],
    wholesaleEnquiries: [],
    contactEnquiries: [],
    eventSeq: 1,
  };
}
