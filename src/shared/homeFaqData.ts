import type { Language } from './types.ts';

export type HomeFaqCategory = 'all' | 'benefits' | 'process' | 'purity' | 'ordering';

export interface HomeFaqCategoryOption {
  id: HomeFaqCategory;
  labelEn: string;
  labelTa: string;
}

export interface HomeFaqItem {
  id: string;
  category: Exclude<HomeFaqCategory, 'all'>;
  questionEn: string;
  questionTa: string;
  answerEn: string;
  answerTa: string;
  highlightsEn: string[];
  highlightsTa: string[];
  keywords: string[];
  relatedLink?: {
    labelEn: string;
    labelTa: string;
    href: string;
  };
}

export const HOME_FAQ_CATEGORIES: readonly HomeFaqCategoryOption[] = [
  { id: 'all', labelEn: 'All Questions', labelTa: 'அனைத்து கேள்விகள்' },
  { id: 'benefits', labelEn: 'Cold-Pressed Benefits', labelTa: 'குளிர் ஆட்டல் நன்மைகள்' },
  { id: 'process', labelEn: 'Wooden Chekku Process', labelTa: 'மரச்செக்கு செய்முறை' },
  { id: 'purity', labelEn: 'Purity & Storage', labelTa: 'சுத்தம் & சேமிப்பு' },
  { id: 'ordering', labelEn: 'Mill Ordering & Delivery', labelTa: 'ஆர்டர் & டெலிவரி' },
] as const;

export const HOME_FAQ_ITEMS: readonly HomeFaqItem[] = [
  {
    id: 'cold-pressed-vs-refined',
    category: 'benefits',
    questionEn: 'Why is wooden Mara Chekku cold-pressed oil healthier than refined oil?',
    questionTa: 'சுத்திகரிக்கப்பட்ட எண்ணெயை விட மரச்செக்கு எண்ணெய் ஏன் ஆரோக்கியமானது?',
    answerEn:
      'Commercial refined oils are extracted at temperatures above 200°C using hexane chemical solvents, bleaching agents, and deodorizers that strip away natural nutrients. Our Madurai wooden Mara Chekku presses sun-dried seeds slowly below 42°C without chemicals, preserving natural Vitamin E, antioxidants, plant sterols, and heart-friendly MUFA/PUFA fats with zero trans fat.',
    answerTa:
      'சுத்திகரிக்கப்பட்ட எண்ணெய்கள் 200°C-க்கு மேல் வெப்பம் மற்றும் ரசாயன கரைப்பான்கள் மூலம் எடுக்கப்படுகின்றன. எங்கள் மதுரை மரச்செக்கு 42°C-க்கு கீழ் மெதுவாக ஆட்டுவதால் இயற்கை வைட்டமின் E, ஆன்டிஆக்ஸிடன்ட்கள் மற்றும் இதயத்திற்கு நல்ல கொழுப்புகள் அப்படியே பாதுகாக்கப்படுகின்றன.',
    highlightsEn: ['Pressed below 42°C', 'Zero hexane or bleaching', 'Retains natural Vitamin E & aroma'],
    highlightsTa: ['42°C-க்கு கீழ் குளிர் ஆட்டல்', 'ரசாயன கலப்பில்லை', 'இயற்கை வைட்டமின் E பாதுகாப்பு'],
    keywords: ['refined', 'health', 'benefits', 'vitamin e', 'antioxidants', 'trans fat', 'cholesterol', 'chemical', 'hexane'],
    relatedLink: {
      labelEn: 'Explore Cold-Pressed Oils',
      labelTa: 'மரச்செக்கு எண்ணெய்கள் பார்க்க',
      href: '/shop',
    },
  },
  {
    id: 'how-wooden-chekku-works',
    category: 'process',
    questionEn: 'How does Aura Chekku Oil Mill extract oil in a wooden Mara Chekku?',
    questionTa: 'ஆரா செக்கு எண்ணெய் ஆலையில் மரச்செக்கு எண்ணெய் எவ்வாறு தயாரிக்கப்படுகிறது?',
    answerEn:
      'We clean and sun-dry single-origin Tamil Nadu seeds, then feed them into our rotary chekku fitted with a seasoned Vaagai wooden pestle inside a rotating steel drum turning at a gentle ~14 RPM. The wood absorbs friction heat so the oil stays cool, then the freshly crushed oil rests naturally for 48 hours for gravity sedimentation before cloth-filtration and bottling.',
    answerTa:
      'சுத்தமான வெயிலில் உலர்த்திய விதைகளை 14 RPM மெதுவான சுழற்சியில் வாகை மர உலக்கை கொண்ட செக்கில் ஆட்டுகிறோம். மரம் வெப்பத்தை உறிஞ்சுவதால் எண்ணெய் சூடாகாது. பின்னர் 48 மணி நேரம் இயற்கையாக தெளிய வைத்து துணி வடிகட்டல் செய்து பாட்டிலில் அடைக்கிறோம்.',
    highlightsEn: ['Slow ~14 RPM Vaagai wooden pestle', '48-hour natural gravity settling', 'No high-heat expeller friction'],
    highlightsTa: ['14 RPM மெதுவான வாகை மர ஆட்டல்', '48 மணி நேரம் இயற்கை தெளிவு', 'அதிக வெப்ப எக்ஸ்பெல்லர் இல்லை'],
    keywords: ['process', 'chekku', 'vaagai', 'wood', 'wooden', 'rpm', 'temperature', 'extraction', 'drum', 'pestle', 'mill'],
    relatedLink: {
      labelEn: 'Walk Through Our 7-Stage Process',
      labelTa: '7-படி செய்முறை காண்க',
      href: '/our-process',
    },
  },
  {
    id: 'which-oil-for-cooking',
    category: 'benefits',
    questionEn: 'Which cold-pressed oil should I choose for daily frying, tempering, and South Indian cooking?',
    questionTa: 'தினசரி சமையல், தாளிப்பு மற்றும் வறுவலுக்கு எந்த மரச்செக்கு எண்ணெய் சிறந்தது?',
    answerEn:
      'Chekku Groundnut Oil has a naturally high smoke point and mild nutty taste, making it ideal for daily sautéing, pooris, and deep frying. Chekku Gingelly (Sesame) Oil shines in dosa, idli podi, kara kuzhambu, pickles, and traditional oil pulling. Chekku Coconut Oil adds clean aroma to poriyal, aviyal, coastal curries, and skin or hair care.',
    answerTa:
      'தினசரி வறுவல் மற்றும் ஆழமான பொரிப்புக்கு செக்கு கடலை எண்ணெய் சிறந்தது. தோசை, இட்லி பொடி, காரக்குழம்பு மற்றும் ஊறுகாய்க்கு செக்கு நல்லெண்ணெய் உகந்தது. பொரியல், அவியல் மற்றும் கூந்தல் பராமரிப்புக்கு செக்கு தேங்காய் எண்ணெய் சிறந்தது.',
    highlightsEn: ['Groundnut: deep frying & daily cooking', 'Gingelly: dosa, kuzhambu & pickles', 'Coconut: poriyal, baking & hair care'],
    highlightsTa: ['கடலை எண்ணெய்: வறுவல் & தினசரி சமையல்', 'நல்லெண்ணெய்: தோசை, குழம்பு & ஊறுகாய்', 'தேங்காய் எண்ணெய்: பொரியல் & கூந்தல் பராமரிப்பு'],
    keywords: ['groundnut', 'sesame', 'gingelly', 'coconut', 'frying', 'smoke point', 'dosa', 'cooking', 'daily'],
  },
  {
    id: 'why-palm-jaggery-in-sesame',
    category: 'process',
    questionEn: 'Why is palm jaggery (Karupatti) added while pressing sesame oil?',
    questionTa: 'நல்லெண்ணெய் ஆட்டும் போது பனை வெல்லம் (கருப்பட்டி) ஏன் சேர்க்கப்படுகிறது?',
    answerEn:
      'In traditional Madurai chekku milling, a small measure of pure Tirunelveli palm jaggery (Karupatti) is added with black sesame seeds during crushing. It binds the oilcake cleanly, reduces friction heat inside the mortar, and yields a smooth, non-bitter gingelly oil without leaving a sweet taste in the final oil.',
    answerTa:
      'பாரம்பரிய மதுரை செக்கு முறையில் கருப்பு எள்ளுடன் சிறிதளவு சுத்தமான கருப்பட்டி சேர்க்கப்படும். இது ஆட்டலின் வெப்பத்தை குறைத்து, புண்ணாக்கை சீராக பிணைத்து, கசப்பில்லாத நறுமணமான நல்லெண்ணெயை தருகிறது.',
    highlightsEn: ['Traditional Madurai technique', 'Reduces crushing friction', 'Zero sweetness in the poured oil'],
    highlightsTa: ['பாரம்பரிய மதுரை முறை', 'உராய்வு வெப்பத்தை குறைக்கும்', 'எண்ணெயில் இனிப்பு சுவை இருக்காது'],
    keywords: ['karupatti', 'palm jaggery', 'jaggery', 'sesame', 'gingelly', 'bitter', 'traditional', 'madurai'],
  },
  {
    id: 'sediment-and-foaming',
    category: 'purity',
    questionEn: 'Why does unrefined chekku oil have light sediment or gentle foam while frying?',
    questionTa: 'சுத்தமான மரச்செக்கு எண்ணெயில் லேசான வண்டல் மற்றும் நுரை ஏன் ஏற்படுகிறது?',
    answerEn:
      'Because we never use chemical anti-foaming agents (like silicone/TBHQ) or high-pressure micro-bleaching, microscopic natural seed fibres can settle at the bottom of the bottle and natural moisture can produce light foam on first heating. Both are authentic hallmarks of pure, unrefined wood-pressed oil.',
    answerTa:
      'நாங்கள் நுரை தடுக்கும் ரசாயனங்கள் (anti-foaming agents) எதுவும் சேர்ப்பதில்லை. இயற்கை விதை நுண்துகள்கள் அடியில் லேசாக படிவதும், முதலில் சூடாகும் போது மென்மையான நுரை வருவதும் கலப்படமில்லாத சுத்தமான செக்கு எண்ணெயின் அடையாளம்.',
    highlightsEn: ['Zero anti-foaming chemicals', 'Natural seed proteins settle gently', 'Indicator of unrefined purity'],
    highlightsTa: ['நுரை தடுக்கும் ரசாயனம் இல்லை', 'இயற்கை விதை துகள்கள்', 'சுத்தமான எண்ணெயின் அடையாளம்'],
    keywords: ['foam', 'foaming', 'sediment', 'cloudy', 'pure', 'unrefined', 'chemicals', 'tbhq'],
  },
  {
    id: 'lab-testing-and-shelf-life',
    category: 'purity',
    questionEn: 'Are batches lab-tested, and how should I store cold-pressed oils at home?',
    questionTa: 'ஒவ்வொரு பேட்சும் ஆய்வக பரிசோதனை செய்யப்படுகிறதா? எண்ணெயை எவ்வாறு சேமிக்க வேண்டும்?',
    answerEn:
      'Yes — every batch is FSSAI-compliant and NABL lab-checked for Free Fatty Acid (FFA), Peroxide Value, moisture, and 0% mineral or argemone oil adulteration. Store bottles in a cool, dry kitchen cupboard away from direct stove heat and sunlight, keep the cap tightly closed, and enjoy peak aroma within 6 to 9 months of the pressing date printed on the bottle.',
    answerTa:
      'ஆம் — ஒவ்வொரு பேட்சும் FSSAI மற்றும் NABL ஆய்வக பரிசோதனையில் FFA, பெராக்சைடு மற்றும் 0% கலப்படம் உறுதி செய்யப்படுகிறது. நேரடி வெயில் மற்றும் அடுப்பு வெப்பம் படாத குளிர்ந்த இடத்தில் மூடியை இறுக்கமாக மூடி வைத்தால் 6 முதல் 9 மாதங்கள் வரை சுவையும் மணமும் மாறாமல் இருக்கும்.',
    highlightsEn: ['NABL lab-checked per batch', 'FSSAI licensed Madurai mill', '6–9 months natural shelf life'],
    highlightsTa: ['பேட்ச் வாரியான NABL பரிசோதனை', 'FSSAI உரிமம் பெற்ற ஆலை', '6–9 மாத இயற்கை ஆயுள்'],
    keywords: ['lab', 'nabl', 'fssai', 'test', 'purity', 'storage', 'shelf life', 'expiry', 'preservatives'],
  },
  {
    id: 'direct-ordering-and-loyalty',
    category: 'ordering',
    questionEn: 'How do direct mill WhatsApp orders, Madurai delivery, and Loyalty Points work?',
    questionTa: 'நேரடி வாட்ஸ்அப் ஆர்டர், மதுரை டெலிவரி மற்றும் லாயல்டி பாயிண்ட்ஸ் எவ்வாறு செயல்படும்?',
    answerEn:
      'Add your preferred bottle sizes (250 ml to 5 L) to your cart and place your order directly with our East Masi Street, Madurai mill desk via WhatsApp with an instant GST invoice. Orders inside Madurai (625xxx) qualify for free local mill delivery, and every ₹10 spent on qualifying orders earns 1 Loyalty Point (Aura Drop) worth ₹1 toward future refills.',
    answerTa:
      'உங்களுக்கு தேவையான அளவுகளை (250 ml முதல் 5 L வரை) கார்ட்டில் சேர்த்து எங்கள் மதுரை கீழமாசி வீதி ஆலைக்கு நேரடியாக வாட்ஸ்அப் மூலம் GST பில்லுடன் ஆர்டர் செய்யலாம். மதுரை (625xxx) உள்ளூர் டெலிவரி இலவசம்; மேலும் ஒவ்வொரு ₹10 செலவிற்கும் ₹1 மதிப்புள்ள 1 லாயல்டி பாயிண்ட் கிடைக்கும்.',
    highlightsEn: ['Instant GST invoice on every order', 'Free local delivery inside Madurai (625xxx)', 'Earn 1 Loyalty Point per ₹10 spent'],
    highlightsTa: ['ஒவ்வொரு ஆர்டருக்கும் GST பில்', 'மதுரை (625xxx) இலவச டெலிவரி', 'ஒவ்வொரு ₹10-க்கும் 1 லாயல்டி பாயிண்ட்'],
    keywords: ['whatsapp', 'delivery', 'madurai', 'shipping', 'invoice', 'gst', 'loyalty', 'points', 'aura drops', 'order'],
    relatedLink: {
      labelEn: 'Check Your Loyalty Points',
      labelTa: 'உங்கள் லாயல்டி பாயிண்ட்ஸ் பார்க்க',
      href: '/account',
    },
  },
] as const;

export function filterHomeFaqs(
  items: readonly HomeFaqItem[],
  category: HomeFaqCategory,
  searchQuery: string,
  lang: Language = 'en'
): HomeFaqItem[] {
  const normalizedQuery = (searchQuery || '').trim().toLowerCase();
  const terms = normalizedQuery ? normalizedQuery.split(/\s+/).filter(Boolean) : [];

  return items.filter((item) => {
    if (category !== 'all' && item.category !== category) {
      return false;
    }
    if (terms.length === 0) return true;

    const haystack = [
      item.questionEn,
      item.answerEn,
      item.questionTa,
      item.answerTa,
      ...item.highlightsEn,
      ...item.highlightsTa,
      ...item.keywords,
      lang === 'ta' ? item.questionTa : item.questionEn,
    ]
      .join(' ')
      .toLowerCase();

    return terms.every((term) => haystack.includes(term));
  });
}

export function countHomeFaqsByCategory(
  items: readonly HomeFaqItem[]
): Record<HomeFaqCategory, number> {
  const counts: Record<HomeFaqCategory, number> = {
    all: items.length,
    benefits: 0,
    process: 0,
    purity: 0,
    ordering: 0,
  };
  for (const item of items) {
    counts[item.category] += 1;
  }
  return counts;
}

export function buildFaqPageJsonLd(
  items: readonly HomeFaqItem[] = HOME_FAQ_ITEMS,
  lang: Language = 'en',
  origin?: string
): Record<string, unknown> {
  const base = origin ? origin.trim().replace(/\/+$/, '') : '';
  return {
    '@context': 'https://schema.org',
    '@type': 'FAQPage',
    ...(base ? { '@id': `${base}/#faq` } : {}),
    inLanguage: lang === 'ta' ? 'ta-IN' : 'en-IN',
    mainEntity: items.map((item) => ({
      '@type': 'Question',
      name: lang === 'ta' ? item.questionTa : item.questionEn,
      acceptedAnswer: {
        '@type': 'Answer',
        text: lang === 'ta' ? item.answerTa : item.answerEn,
      },
    })),
  };
}
