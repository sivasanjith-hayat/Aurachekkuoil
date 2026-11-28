export interface ProgrammaticOilPage {
  slug: string;
  city: string;
  state: string;
  oilKey: 'groundnut' | 'sesame' | 'coconut' | 'all';
  productSlug?: string;
  title: string;
  h1: string;
  metaDescription: string;
  deliveryEta: string;
  localAreas: string[];
  highlightBenefit: string;
  cookingUses: string[];
  faq: Array<{ q: string; a: string }>;
}

export const PROGRAMMATIC_SEO_PAGES: ProgrammaticOilPage[] = [
  {
    slug: 'wood-pressed-groundnut-oil-madurai',
    city: 'Madurai',
    state: 'Tamil Nadu',
    oilKey: 'groundnut',
    productSlug: 'wood-pressed-groundnut-oil',
    title: 'Wood-Pressed Groundnut Oil in Madurai — Aura Mill',
    h1: 'Pure Wood-Pressed Groundnut Oil in Madurai (Mara Chekku)',
    metaDescription:
      'Buy 100% pure rotary wooden Mara Chekku groundnut oil pressed fresh in East Masi Street, Madurai. Same-day Madurai delivery with NABL lab purity reports.',
    deliveryEta: 'Same-day / 4–6 hours across Madurai',
    localAreas: ['East Masi Street', 'KK Nagar', 'Anna Nagar', 'Simmakkal', 'Tallakulam', 'SS Colony', 'Thirunagar'],
    highlightBenefit: 'Cold-pressed below 42°C from sun-dried Pollachi & Theni groundnut kernels with 0% solvent extraction.',
    cookingUses: ['Deep frying vadai & bajji without foaming', 'Daily South Indian sambar & poriyal tempering', 'Authentic Madurai Kari Dosa & Pongal'],
    faq: [
      {
        q: 'How fast is groundnut oil delivered inside Madurai?',
        a: 'Orders placed from Madurai pincodes (625001–625020) are dispatched directly from our 85 East Masi Street mill within 4 to 6 hours.',
      },
      {
        q: 'Is Aura Chekku groundnut oil lab-tested for adulteration?',
        a: 'Yes. Every batch carries a NABL lab purity report confirming 0% mineral oil, 0% argemone oil, and low Free Fatty Acid (FFA < 0.2%).',
      },
    ],
  },
  {
    slug: 'wood-pressed-sesame-oil-madurai',
    city: 'Madurai',
    state: 'Tamil Nadu',
    oilKey: 'sesame',
    productSlug: 'wood-pressed-sesame-oil',
    title: 'Wood-Pressed Gingelly Sesame Oil Madurai — Aura',
    h1: 'Traditional Karuppu Ellu Nallennai (Sesame Oil) in Madurai',
    metaDescription:
      'Order pure palm-jaggery-infused wooden chekku black sesame oil (Nallennai) pressed fresh in Madurai. Ideal for idli podi, puliyodharai, and oil pulling.',
    deliveryEta: 'Same-day / 4–6 hours across Madurai',
    localAreas: ['Madurai Main', 'Goripalayam', 'Koodal Nagar', 'Bypass Road', 'Arapalayam', 'Vilangudi'],
    highlightBenefit: 'Pressed from heirloom Tamil Nadu black sesame seeds with a touch of palm jaggery for authentic aroma and sesamol antioxidants.',
    cookingUses: ['Idli milagai podi & dosa drizzle', 'Vatha kuzhambu, Kara kuzhambu & pickles', 'Traditional Saturday oil bath & oil pulling'],
    faq: [
      {
        q: 'Why does Aura Chekku add palm jaggery while pressing sesame oil?',
        a: 'Traditional Madurai Mara Chekku pressing adds a tiny measure of pure Karupatti (palm jaggery) to bind moisture, preserve natural sesamol antioxidants, and deepen the nutty aroma.',
      },
    ],
  },
  {
    slug: 'wood-pressed-coconut-oil-madurai',
    city: 'Madurai',
    state: 'Tamil Nadu',
    oilKey: 'coconut',
    productSlug: 'wood-pressed-coconut-oil',
    title: 'Wood-Pressed Coconut Oil in Madurai — Aura Mill',
    h1: 'Pure Sulphur-Free Wood-Pressed Coconut Oil in Madurai',
    metaDescription:
      'Shop 100% edible wood-pressed coconut oil milled from sun-dried Pollachi copra in Madurai. Rich in lauric acid for cooking, hair care, and baby massage.',
    deliveryEta: 'Same-day / 4–6 hours across Madurai',
    localAreas: ['East Masi Street', 'KK Nagar', 'Sellur', 'Avaniyapuram', 'Mattuthavani', 'Pasumalai'],
    highlightBenefit: 'Milled strictly from sulphur-free, sun-dried Pollachi ball copra at slow 12–14 RPM to keep lauric acid intact.',
    cookingUses: ['Avial, puttu & Kerala-style stir-fries', 'Daily hair nourishment & scalp massage', 'Gentle edible-grade skincare & baby massage'],
    faq: [
      {
        q: 'Does pure wood-pressed coconut oil solidify in cool weather?',
        a: 'Yes, pure unrefined coconut oil naturally solidifies below 24°C — that is a natural purity indicator confirming zero mineral oil dilution.',
      },
    ],
  },
  {
    slug: 'cold-pressed-groundnut-oil-chennai',
    city: 'Chennai',
    state: 'Tamil Nadu',
    oilKey: 'groundnut',
    productSlug: 'wood-pressed-groundnut-oil',
    title: 'Cold-Pressed Groundnut Oil in Chennai — Aura Mill',
    h1: 'Fresh Madurai Wood-Pressed Groundnut Oil Delivered to Chennai',
    metaDescription:
      'Order fresh Madurai Mara Chekku groundnut oil delivered across Chennai in 24–48 hours. Unrefined, chemical-free, and FSSAI-certified with batch lab reports.',
    deliveryEta: '24–48 hours across Chennai',
    localAreas: ['Adyar', 'Anna Nagar', 'Velachery', 'T. Nagar', 'Mylapore', 'OMR', 'Tambaram', 'Porur'],
    highlightBenefit: 'Pressed to order in Madurai and shipped in leak-proof food-grade tins and bottles straight to Chennai kitchens.',
    cookingUses: ['High-heat crispy dosa & bajji frying', 'Heart-healthy everyday Tamil cooking', 'Zero chemical aftertaste or foam'],
    faq: [
      {
        q: 'How is Aura Chekku oil packed for Chennai delivery?',
        a: 'Every bottle and 5L tin is double-sealed with tamper-evident induction caps and cushioned corrugated sleeves so it reaches Chennai leak-free.',
      },
    ],
  },
  {
    slug: 'cold-pressed-sesame-oil-coimbatore',
    city: 'Coimbatore',
    state: 'Tamil Nadu',
    oilKey: 'sesame',
    productSlug: 'wood-pressed-sesame-oil',
    title: 'Cold-Pressed Sesame Oil Coimbatore — Aura Chekku',
    h1: 'Authentic Madurai Mara Chekku Sesame Oil in Coimbatore',
    metaDescription:
      'Get pure wooden chekku Nallennai (gingelly sesame oil) delivered to Coimbatore in 24–48 hours. Sun-dried seeds, slow wood-pressed, 100% lab-tested.',
    deliveryEta: '24–48 hours across Coimbatore',
    localAreas: ['RS Puram', 'Race Course', 'Peelamedu', 'Saibaba Colony', 'Gandhipuram', 'Saravanampatti'],
    highlightBenefit: 'Naturally filtered through cotton cloth and gravity sedimentation — zero bleaching, zero deodorizing.',
    cookingUses: ['Kongu-style gravies & thokku pickles', 'Sesame oil pulling & traditional wellness', 'Daily cooking rich in Vitamin E'],
    faq: [
      {
        q: 'Do you supply bulk 5L and 15L tins to Coimbatore homes and restaurants?',
        a: 'Yes, we ship 500ml, 1L, and 5L packs across Coimbatore and also provide GST-invoiced wholesale drums via our Wholesale Desk.',
      },
    ],
  },
  {
    slug: 'cold-pressed-coconut-oil-trichy',
    city: 'Trichy',
    state: 'Tamil Nadu',
    oilKey: 'coconut',
    productSlug: 'wood-pressed-coconut-oil',
    title: 'Wood-Pressed Coconut Oil Trichy — Aura Oil Mill',
    h1: 'Pure Wood-Pressed Coconut Oil Delivered to Trichy',
    metaDescription:
      'Order fresh Pollachi copra wood-pressed coconut oil from Aura Chekku Oil Mill to Trichy. Fast 24-hour dispatch from Madurai with lab purity certificates.',
    deliveryEta: '24–36 hours across Trichy',
    localAreas: ['Thillai Nagar', 'Srirangam', 'Woraiyur', 'KK Nagar Trichy', 'Cantonment'],
    highlightBenefit: 'Single-press extraction with sweet natural coconut aroma and zero sulphur fumigation.',
    cookingUses: ['Traditional South Indian cooking & sweets', 'Pure hair oil & natural skincare', 'Oil pulling & Ayurvedic routines'],
    faq: [
      {
        q: 'How fresh is the coconut oil dispatched to Trichy?',
        a: 'Every bottle carries a pressed-on batch date milled within the last 7 days at our Madurai facility.',
      },
    ],
  },
  {
    slug: 'mara-chekku-groundnut-oil-bengaluru',
    city: 'Bengaluru',
    state: 'Karnataka',
    oilKey: 'groundnut',
    productSlug: 'wood-pressed-groundnut-oil',
    title: 'Mara Chekku Groundnut Oil Bengaluru — Aura Mill',
    h1: 'Authentic Madurai Mara Chekku Groundnut Oil in Bengaluru',
    metaDescription:
      'Shop direct-from-mill Madurai wooden chekku groundnut oil delivered to Bengaluru in 2–3 days. Unrefined, batch-tested, and rich in natural peanut aroma.',
    deliveryEta: '2–3 days across Bengaluru',
    localAreas: ['Indiranagar', 'Koramangala', 'Whitefield', 'Jayanagar', 'HSR Layout', 'Electronic City', 'Malleshwaram'],
    highlightBenefit: 'Direct farm-to-mill-to-kitchen pricing without supermarket middlemen or refinery heat damage.',
    cookingUses: ['Daily tadka, sambar & dry sabzis', 'Crispy snacks without oil absorption', 'Clean replacement for refined vegetable oils'],
    faq: [
      {
        q: 'Can Bengaluru families subscribe to monthly oil refills?',
        a: 'Yes, you can add 15-day or 30-day recurring refill packs straight from your cart or WhatsApp desk.',
      },
    ],
  },
  {
    slug: 'wood-pressed-gingelly-oil-salem',
    city: 'Salem',
    state: 'Tamil Nadu',
    oilKey: 'sesame',
    productSlug: 'wood-pressed-sesame-oil',
    title: 'Wood-Pressed Gingelly Oil Salem — Aura Chekku',
    h1: 'Pure Wood-Pressed Gingelly Oil Delivered to Salem',
    metaDescription:
      'Buy 100% pure cold-pressed black sesame oil (Nallennai) milled in Madurai wooden chekku and delivered across Salem with NABL purity guarantee.',
    deliveryEta: '24–48 hours across Salem',
    localAreas: ['Fairlands', 'Hasthampatti', 'Alagapuram', 'Ammapet', 'Shevapet'],
    highlightBenefit: 'Slow wooden mortar pressing retains natural lignans, Vitamin E, and healthy unsaturated fats.',
    cookingUses: ['Puliyodharai & sesame rice', 'Homemade mango & garlic pickles', 'Ayurvedic oil bath'],
    faq: [
      {
        q: 'What is the shelf life of Aura wood-pressed gingelly oil?',
        a: 'Stored in a cool, dry place away from direct sunlight, our pure sesame oil stays naturally fresh for 6 months without chemical preservatives.',
      },
    ],
  },
  {
    slug: 'cold-pressed-oils-thanjavur',
    city: 'Thanjavur',
    state: 'Tamil Nadu',
    oilKey: 'all',
    title: 'Cold-Pressed Chekku Oils Thanjavur — Aura Mill',
    h1: 'Madurai Wood-Pressed Chekku Oils Delivered to Thanjavur',
    metaDescription:
      'Shop pure wood-pressed groundnut, sesame, and coconut oils plus sprouted kali mixes delivered directly from Madurai to Thanjavur in 24–48 hours.',
    deliveryEta: '24–48 hours across Thanjavur',
    localAreas: ['Medical College Road', 'Membalam', 'Srinivasapuram', 'Kumbakonam', 'Pattukkottai'],
    highlightBenefit: 'Full Madurai chekku pantry — groundnut, sesame, coconut oils, sprouted ulundhu kali, and herbal jaggery.',
    cookingUses: ['Complete family cooking oil rotation', 'Post-partum & children nutrition mixes', 'Festive traditional sweets'],
    faq: [
      {
        q: 'Can I order a family combo pack to Thanjavur?',
        a: 'Yes, combine Groundnut, Sesame, and Coconut oils in one order for direct mill dispatch to Thanjavur.',
      },
    ],
  },
  {
    slug: 'wood-pressed-oils-tirunelveli',
    city: 'Tirunelveli',
    state: 'Tamil Nadu',
    oilKey: 'all',
    title: 'Wood-Pressed Oils Tirunelveli — Aura Chekku Mill',
    h1: 'Pure Wood-Pressed Mara Chekku Oils in Tirunelveli',
    metaDescription:
      'Order fresh Madurai wood-pressed groundnut, gingelly, and coconut oils delivered to Tirunelveli and Palayamkottai within 24 hours.',
    deliveryEta: '24 hours across Tirunelveli',
    localAreas: ['Palayamkottai', 'Vannarpettai', 'Tirunelveli Town', 'Melapalayam', 'Tuticorin'],
    highlightBenefit: 'Fast southern Tamil Nadu dispatch straight from our Madurai East Masi Street oil mill.',
    cookingUses: ['Tirunelveli traditional curries & snacks', 'Daily wholesome family meals', 'Direct WhatsApp repeat orders'],
    faq: [
      {
        q: 'Do you support direct WhatsApp ordering for Tirunelveli customers?',
        a: 'Yes! Build your cart online and send it in one tap to our Madurai WhatsApp order desk (+91 99435 17648).',
      },
    ],
  },
  {
    slug: 'cold-pressed-groundnut-oil-erode',
    city: 'Erode',
    state: 'Tamil Nadu',
    oilKey: 'groundnut',
    productSlug: 'wood-pressed-groundnut-oil',
    title: 'Cold-Pressed Groundnut Oil Erode — Aura Chekku',
    h1: 'Pure Cold-Pressed Groundnut Oil Delivered to Erode',
    metaDescription:
      'Buy 100% pure unrefined wooden chekku groundnut oil delivered across Erode with transparent batch lab tests and direct mill pricing.',
    deliveryEta: '24–48 hours across Erode',
    localAreas: ['Perundurai Road', 'Brough Road', 'Veerappanchatram', 'Gobichettipalayam', 'Bhavani'],
    highlightBenefit: 'Single-origin groundnuts slow-pressed in Vagai wood chekku for rich taste and zero cholesterol.',
    cookingUses: ['Daily cooking & stir frying', 'Traditional Kongu festival snacks', 'Healthy family nutrition'],
    faq: [
      {
        q: 'How can I verify my oil batch purity report?',
        a: 'Every bottle carries a batch code matching our NABL lab test values published on our Our Process page.',
      },
    ],
  },
  {
    slug: 'traditional-chekku-oils-hyderabad',
    city: 'Hyderabad',
    state: 'Telangana',
    oilKey: 'all',
    title: 'Traditional Chekku Oils Hyderabad — Aura Mill',
    h1: 'Authentic Madurai Mara Chekku Oils Delivered to Hyderabad',
    metaDescription:
      'Order traditional Tamil Nadu wood-pressed groundnut, sesame, and coconut oils shipped fresh from Madurai to Hyderabad in 2–4 days.',
    deliveryEta: '2–4 days across Hyderabad',
    localAreas: ['Gachibowli', 'HITEC City', 'Banjara Hills', 'Jubilee Hills', 'Madhapur', 'Kondapur', 'Secunderabad'],
    highlightBenefit: 'Authentic South Indian Mara Chekku aroma delivered pan-India in tamper-proof food-grade packaging.',
    cookingUses: ['Andhra & Telangana avakaya pickles (sesame oil)', 'Crispy deep frying (groundnut oil)', 'Pure edible & hair care (coconut oil)'],
    faq: [
      {
        q: 'Is Aura wood-pressed sesame oil good for homemade Andhra pickles?',
        a: 'Yes! Our unrefined karuppu ellu sesame oil has rich natural sesamol antioxidants that keep pickles aromatic and fresh for months.',
      },
    ],
  },
];

export function findProgrammaticOilPage(slug: string): ProgrammaticOilPage | undefined {
  const clean = String(slug || '').trim().toLowerCase();
  return PROGRAMMATIC_SEO_PAGES.find((p) => p.slug === clean);
}

export interface ComparisonRow {
  criterion: string;
  auraChekku: string;
  refinedOil: string;
  steelExpeller: string;
  winner: 'aura';
}

export const OIL_COMPARISON_ROWS: ComparisonRow[] = [
  {
    criterion: 'Extraction Temperature',
    auraChekku: 'Cool 36°C–42°C (Slow 12–14 RPM Vagai Wood)',
    refinedOil: '200°C–260°C (High-heat refining & deodorizing)',
    steelExpeller: '85°C–120°C (High friction metal screw)',
    winner: 'aura',
  },
  {
    criterion: 'Chemical Solvents (Hexane)',
    auraChekku: '0% — Strictly mechanical wooden pressing',
    refinedOil: 'Uses petroleum-derived hexane solvent',
    steelExpeller: '0% solvent, but heat-degraded nutrients',
    winner: 'aura',
  },
  {
    criterion: 'Bleaching, Deodorizing & Anti-Foaming',
    auraChekku: 'None — Naturally sun-settled & cloth-filtered',
    refinedOil: 'Caustic soda, bleaching earth & TBHQ preservatives',
    steelExpeller: 'Often hot-filtered with filter-aid powders',
    winner: 'aura',
  },
  {
    criterion: 'Natural Antioxidants (Vitamin E / Sesamol / Lauric Acid)',
    auraChekku: '100% preserved intact in raw oil',
    refinedOil: 'Stripped during refining; synthetic vitamins added back',
    steelExpeller: 'Partially oxidized by metal friction heat',
    winner: 'aura',
  },
  {
    criterion: 'Batch Lab Purity Transparency',
    auraChekku: 'NABL lab report per batch (FFA, Peroxide, 0% Mineral Oil)',
    refinedOil: 'Blended bulk tanker lots; no batch report',
    steelExpeller: 'Rarely lab-tested per batch',
    winner: 'aura',
  },
  {
    criterion: 'Aroma, Taste & Kitchen Yield',
    auraChekku: 'Rich natural aroma — uses 25–30% less oil per dish',
    refinedOil: 'Odorless, bland, heavy absorption in fried food',
    steelExpeller: 'Mild roasted smell; lighter nutrient density',
    winner: 'aura',
  },
  {
    criterion: 'Source Traceability',
    auraChekku: 'Direct Madurai Mill (85 East Masi St, FSSAI 12423008001942)',
    refinedOil: 'Anonymous multi-country commodity pools',
    steelExpeller: 'Contract-packed reseller brands',
    winner: 'aura',
  },
];

export const COMPARISON_FAQ_ITEMS = [
  {
    q: 'Why is Aura wood-pressed chekku oil slightly costlier than refined supermarket oil?',
    a: 'It takes roughly 2.5 to 3 kg of high-grade sun-dried groundnuts or sesame seeds to cold-press 1 litre of pure Mara Chekku oil without chemical solvents. Because it is nutrient-dense and unblended, families typically use 25–30% less oil per meal.',
  },
  {
    q: 'Is cold-pressed groundnut oil safe for Indian deep frying?',
    a: 'Yes! Unrefined wood-pressed groundnut oil has a high natural smoke point (~215°C–225°C) and rich monounsaturated fats (MUFA), making it ideal for tadka, dosa, and deep-frying snacks without foaming.',
  },
  {
    q: 'What is the difference between steel expeller cold-pressed oil and wooden Mara Chekku oil?',
    a: 'Even "cold-pressed" steel expellers generate 85°C–110°C friction heat inside metal barrels. Our traditional wooden Vagai Mara Chekku rotates slowly at 12–14 RPM, keeping the oil genuinely cool below 42°C.',
  },
];
