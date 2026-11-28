import type { Language } from './types.ts';

export interface TranslationKeys {
  brandName: string;
  tagline: string;
  navShop: string;
  navOffers: string;
  navProcess: string;
  navQuality: string;
  navWholesale: string;
  navBlog: string;
  navTrack: string;
  navAdmin: string;
  searchPlaceholder: string;
  login: string;
  account: string;
  cart: string;
  addToCart: string;
  buyNow: string;
  shopNow: string;
  outOfStock: string;
  notifyMe: string;
  fewLeft: string;
  bestSeller: string;
  coldPressed: string;
  freeDeliveryProgress: string;
  freeDeliveryUnlocked: string;
  checkout: string;
  subtotal: string;
  applyCoupon: string;
  trustFamilies: string;
  trustColdPressed: string;
  trustChemicals: string;
  trustLabTested: string;
  shopByOil: string;
  bestSellersTitle: string;
  howChekkuWorks: string;
  step1Title: string;
  step1Desc: string;
  step2Title: string;
  step2Desc: string;
  step3Title: string;
  step3Desc: string;
  step4Title: string;
  step4Desc: string;
  voteTitle: string;
  voteSubtitle: string;
  storyTitle: string;
  storyBody: string;
  auraDropsTitle: string;
  auraDropsSubtitle: string;
  qualityTitle: string;
  batchSearchPlaceholder: string;
  downloadReports: string;
  reviewsTitle: string;
  blogTitle: string;
  newsletterTitle: string;
  newsletterCheeky: string;
  subscribeBtn: string;
  subscribedSuccess: string;
  footerCourierNote: string;
  mobileHome: string;
  mobileShop: string;
  mobileOffers: string;
  mobileOrders: string;
  mobileAccount: string;
  offlineBanner: string;
  emptyCartTitle: string;
  emptyCartDesc: string;
  noSearchResults: string;
  whatsappUs: string;
  clearFilters: string;
  pincodeCheckLabel: string;
  pincodeBtn: string;
  subscribeAndSave: string;
  every15Days: string;
  every30Days: string;
  earnCollectRedeem: [string, string, string];
  joinNow: string;
  installApp: string;
  tasteStrength: string;
  bestFor: string;
  perLitre: string;
}

export const translations: Record<Language, TranslationKeys> = {
  en: {
    brandName: 'Aura Chekku Oil Mill',
    tagline: 'Pressed slow. Poured pure.',
    navShop: 'Shop',
    navOffers: 'Offers',
    navProcess: 'Our Process',
    navQuality: 'Quality',
    navWholesale: 'Wholesale',
    navBlog: 'Blog',
    navTrack: 'Track Order',
    navAdmin: 'Admin',
    searchPlaceholder: 'Search coconut, groundnut, gingelly, kali mix, ragi, jaggery...',
    login: 'Login',
    account: 'Account',
    cart: 'Cart',
    addToCart: 'Add to cart',
    buyNow: 'Buy now',
    shopNow: 'Shop now',
    outOfStock: 'Out of stock',
    notifyMe: 'Notify me when back',
    fewLeft: 'Few left',
    bestSeller: 'Best seller',
    coldPressed: '100% Cold Pressed',
    freeDeliveryProgress: 'Add {amount} more for free delivery',
    freeDeliveryUnlocked: 'Free delivery unlocked!',
    checkout: 'Proceed to checkout',
    subtotal: 'Subtotal',
    applyCoupon: 'Apply',
    trustFamilies: 'Happy Families',
    trustColdPressed: 'Cold Pressed',
    trustChemicals: 'Added Chemicals',
    trustLabTested: 'Batch Lab Tested',
    shopByOil: 'Shop brochure range',
    bestSellersTitle: 'Kitchen favourites',
    howChekkuWorks: 'How our wooden chekku works',
    step1Title: 'Seeds selected',
    step1Desc: 'Sun-dried Tamil Nadu farm seeds hand-sorted for moisture and plumpness.',
    step2Title: 'Slow wooden press',
    step2Desc: 'Vaagai wood mortar turns at 14 RPM so oil stays cool below 42°C.',
    step3Title: 'Natural settling',
    step3Desc: 'Gravity-settled for 48 hours in steel tanks—never bleached or refined.',
    step4Title: 'Filled fresh',
    step4Desc: 'Bottled in small batches with QR-linked lab reports and sealed leak-proof.',
    voteTitle: 'Vote your favourite item',
    voteSubtitle: 'Which Aura brochure staple rules your kitchen? One vote per phone number.',
    storyTitle: 'Our story, our vibe',
    storyBody:
      'Born in Pollachi with three wooden chekkus and a stubborn refusal to rush. We press small batches every morning, test every batch in NABL labs, and ship straight to your doorstep via trusted couriers.',
    auraDropsTitle: 'Aura Drops Loyalty',
    auraDropsSubtitle: 'Collect golden drops on every litre, review, and friend referral.',
    qualityTitle: 'Quality & batch lab reports',
    batchSearchPlaceholder: 'Enter batch number (e.g. BATCH-GN-2610)',
    downloadReports: 'Download all reports',
    reviewsTitle: 'Voices from Tamil Nadu kitchens',
    blogTitle: 'Kitchen notes & health recipes',
    newsletterTitle: 'Fresh batch alerts & WhatsApp offers',
    newsletterCheeky: 'No daily spam—only fresh press alerts and honest festive discounts.',
    subscribeBtn: 'Send me offers',
    subscribedSuccess: 'You are in! Watch WhatsApp.',
    footerCourierNote: 'Fresh wood-pressed oils packed safely and ordered directly from our Madurai mill via WhatsApp.',
    mobileHome: 'Home',
    mobileShop: 'Shop',
    mobileOffers: 'Offers',
    mobileOrders: 'Orders',
    mobileAccount: 'Account',
    offlineBanner: 'You are offline. Your cart is safely saved.',
    emptyCartTitle: 'Your pantry basket is empty',
    emptyCartDesc: 'Add Chekku Coconut, Groundnut & Gingelly Oils, Sprouted Kali Mixes, Ragi Malt, or Herbal Jaggery.',
    noSearchResults: 'No brochure items matched that spelling—shall we help you on WhatsApp?',
    whatsappUs: 'WhatsApp us',
    clearFilters: 'Clear filters',
    pincodeCheckLabel: 'Check delivery & courier charge',
    pincodeBtn: 'Check',
    subscribeAndSave: 'Subscribe & save 5%',
    every15Days: 'Every 15 days',
    every30Days: 'Every 30 days',
    earnCollectRedeem: ['Earn on every order', 'Collect with reviews', 'Redeem at checkout'],
    joinNow: 'Join Aura Drops',
    installApp: 'Install App',
    tasteStrength: 'Taste strength',
    bestFor: 'Best for',
    perLitre: '/ L',
  },
  ta: {
    brandName: 'ஆரா செக்கு எண்ணெய் ஆலை',
    tagline: 'மெதுவான ஆட்டல். சுத்தமான ஊற்றல்.',
    navShop: 'பொருட்கள்',
    navOffers: 'சலுகைகள்',
    navProcess: 'எங்கள் முறை',
    navQuality: 'தரச் சான்று',
    navWholesale: 'மொத்த விற்பனை',
    navBlog: 'குறிப்புகள்',
    navTrack: 'ஆர்டர் நிலை',
    navAdmin: 'நிர்வாகம்',
    searchPlaceholder: 'தேங்காய், கடலை, நல்லெண்ணெய், களி மாவு, நாட்டுச்சர்க்கரை தேடுக...',
    login: 'உள்நுழைக',
    account: 'கணக்கு',
    cart: 'கூடை',
    addToCart: 'கூடையில் சேர்',
    buyNow: 'இப்போதே வாங்கு',
    shopNow: 'வாங்க',
    outOfStock: 'கையிருப்பு இல்லை',
    notifyMe: 'வந்ததும் அறிவிக்கவும்',
    fewLeft: 'சில மட்டுமே உள்ளன',
    bestSeller: 'அதிகம் விற்பனை',
    coldPressed: '100% மரச்செக்கு',
    freeDeliveryProgress: 'இலவச டெலிவரிக்கு இன்னும் {amount} சேர்க்கவும்',
    freeDeliveryUnlocked: 'இலவச டெலிவரி கிடைத்தது!',
    checkout: 'பணம் செலுத்த செல்லவும்',
    subtotal: 'கூட்டுத்தொகை',
    applyCoupon: 'பயன்படுத்து',
    trustFamilies: 'மகிழ்ச்சியான குடும்பங்கள்',
    trustColdPressed: 'மரச்செக்கு ஆட்டல்',
    trustChemicals: 'ரசாயன கலப்பு',
    trustLabTested: 'ஆய்வக பரிசோதனை',
    shopByOil: 'தயாரிப்பு வகைகள்',
    bestSellersTitle: 'சமையலறை விருப்பங்கள்',
    howChekkuWorks: 'எங்கள் வாகை மரச்செக்கு செயல்முறை',
    step1Title: 'விதைத் தேர்வு',
    step1Desc: 'பொள்ளாச்சி மற்றும் திண்டிவனம் விவசாயிகளிடம் இருந்து சூரிய ஒளியில் உலர்ந்த விதைகள்.',
    step2Title: 'மெதுவான மரச்செக்கு',
    step2Desc: 'வாகை மர உரலில் நிமிடத்திற்கு 14 சுற்றுகள்—சூடேறாமல் சத்துக்கள் காக்கப்படுகின்றன.',
    step3Title: 'இயற்கை தெளிவு',
    step3Desc: '48 மணி நேரம் இயற்கையாக தெளிய வைக்கப்படுகிறது—எந்த ரசாயன சுத்திகரிப்பும் இல்லை.',
    step4Title: 'புதிய பேக்கிங்',
    step4Desc: 'QR ஆய்வக அறிக்கையுடன் கசிவில்லாத பாதுகாப்பான பாட்டில்களில் நிரப்பப்படுகிறது.',
    voteTitle: 'உங்கள் விருப்ப எண்ணெய்க்கு வாக்களியுங்கள்',
    voteSubtitle: 'உங்கள் சமையலறையின் நாயகன் எது? ஒரு எண்ணிற்கு ஒரு வாக்கு.',
    storyTitle: 'எங்கள் கதை, எங்கள் நம்பிக்கை',
    storyBody:
      'பொள்ளாச்சியில் மூன்று வாகை மரச்செக்குகளுடன் தொடங்கிய பயணம். தினமும் சிறிய அளவில் ஆட்டி, NABL ஆய்வகத்தில் பரிசோதித்து, நம்பகமான கூரியர் மூலம் உங்கள் வீடு தேடி அனுப்புகிறோம்.',
    auraDropsTitle: 'ஆரா துளிகள் (Aura Drops)',
    auraDropsSubtitle: 'ஒவ்வொரு ஆர்டர், கருத்து மற்றும் பரிந்துரைக்கும் தங்கத் துளிகள் பெறுங்கள்.',
    qualityTitle: 'தரம் மற்றும் ஆய்வக அறிக்கைகள்',
    batchSearchPlaceholder: 'பேட்ச் எண் உள்ளிடவும் (எ.கா. BATCH-GN-2610)',
    downloadReports: 'அறிக்கைகளை பதிவிறக்கு',
    reviewsTitle: 'தமிழ்நாடு இல்லத்தரசிகளின் குரல்கள்',
    blogTitle: 'ஆரோக்கிய குறிப்புகள் & சமையல்',
    newsletterTitle: 'புதிய பேட்ச் & வாட்ஸ்அப் சலுகைகள்',
    newsletterCheeky: 'தொல்லை தரும் செய்திகள் இல்லை—புதிய செக்கு ஆட்டல் & பண்டிகை தள்ளுபடி மட்டுமே.',
    subscribeBtn: 'சலுகைகள் பெறுக',
    subscribedSuccess: 'இணைந்துவிட்டீர்கள்! வாட்ஸ்அப்பை பாருங்கள்.',
    footerCourierNote: 'மதுரை ஆரா செக்கு ஆலையிலிருந்து நேரடியாக வாட்ஸ்அப் மூலம் பாதுகாப்பான டெலிவரி.',
    mobileHome: 'முகப்பு',
    mobileShop: 'கடை',
    mobileOffers: 'சலுகை',
    mobileOrders: 'ஆர்டர்கள்',
    mobileAccount: 'கணக்கு',
    offlineBanner: 'இணைய இணைப்பு இல்லை. உங்கள் கூடை பாதுகாப்பாக உள்ளது.',
    emptyCartTitle: 'உங்கள் கூடை காலியாக உள்ளது',
    emptyCartDesc: 'புதிய மரச்செக்கு கடலை, நல்லெண்ணெய் அல்லது தேங்காய் எண்ணெய் சேர்க்கவும்.',
    noSearchResults: 'தேடிய எண்ணெய் கிடைக்கவில்லை—வாட்ஸ்அப்பில் கேட்கலாமா?',
    whatsappUs: 'வாட்ஸ்அப் உதவி',
    clearFilters: 'வடிகட்டியை நீக்கு',
    pincodeCheckLabel: 'பின்கோடு டெலிவரி & கட்டணம் சரிபார்க்க',
    pincodeBtn: 'சரிபார்',
    subscribeAndSave: 'மாதாந்திர சந்தா — 5% சேமிப்பு',
    every15Days: '15 நாட்களுக்கு ஒருமுறை',
    every30Days: '30 நாட்களுக்கு ஒருமுறை',
    earnCollectRedeem: ['ஆர்டரில் சம்பாதிக்கவும்', 'கருத்துக்களில் சேகரிக்கவும்', 'கூடையில் கழிக்கவும்'],
    joinNow: 'இப்போதே சேருங்கள்',
    installApp: 'செயலியை நிறுவு',
    tasteStrength: 'சுவை அடர்த்தி',
    bestFor: 'சிறந்தது',
    perLitre: '/ லிட்டர்',
  },
};
