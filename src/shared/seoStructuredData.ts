import type { Product, Review } from './types.ts';
import { HOME_FAQ_ITEMS, buildFaqPageJsonLd } from './homeFaqData.ts';
import {
  COMPARISON_FAQ_ITEMS,
  PROGRAMMATIC_SEO_PAGES,
  findProgrammaticOilPage,
} from './seoProgrammaticData.ts';

export interface SeoBusinessSettings {
  businessName?: string;
  legalName?: string;
  gstin?: string;
  fssaiNumber?: string;
  supportPhone?: string;
  supportWhatsapp?: string;
  supportEmail?: string;
  address?: string;
}

export interface PageSeoMetadata {
  title: string;
  description: string;
  canonicalUrl: string;
  robots: 'index, follow' | 'noindex, nofollow';
  ogType: 'website' | 'product';
  ogImage: string;
  siteName: string;
  structuredData: Array<Record<string, unknown>>;
}

export const DEFAULT_MILL_SETTINGS: Required<SeoBusinessSettings> = {
  businessName: 'Aura Chekku Oil Mill',
  legalName: 'Aura Chekku Oil Mill',
  gstin: '33AABCA9842F1Z5',
  fssaiNumber: '12423008001942',
  supportPhone: '+91 99441 63620',
  supportWhatsapp: '+919943517648',
  supportEmail: 'care@aurachekku.in',
  address: '85, E Masi St, Kamarajar Salai, Madurai Main, Madurai, Tamil Nadu 625001',
};

export const MADURAI_MILL_GEO = {
  latitude: 9.9195,
  longitude: 78.1193,
} as const;

export const MADURAI_GOOGLE_MAPS_URL =
  'https://www.google.com/maps/search/?api=1&query=9.9195,78.1193';

export const PUBLIC_INDEXABLE_STATIC_PATHS = [
  '/',
  '/shop',
  '/compare',
  '/our-process',
  '/about',
  '/wholesale',
  '/blog',
  '/offers',
  '/aura-drops',
  '/contact',
  '/policies',
] as const;

const NOINDEX_PREFIXES = [
  '/admin',
  '/checkout',
  '/order-success',
  '/login',
  '/account',
  '/maintenance',
  '/offline',
] as const;

export function normalizeOrigin(origin: string): string {
  const trimmed = (origin || '').trim();
  if (!trimmed) return 'https://aurachekkuoilmill.in';
  return trimmed.replace(/\/+$/, '');
}

export function normalizePathname(rawPath: string): string {
  const withoutHash = (rawPath || '/').split('#')[0] || '/';
  const withoutQuery = withoutHash.split('?')[0] || '/';
  const collapsed = withoutQuery.replace(/\/{2,}/g, '/');
  if (!collapsed || collapsed === '/') return '/';
  const ensuredLeading = collapsed.startsWith('/') ? collapsed : `/${collapsed}`;
  return ensuredLeading.length > 1 ? ensuredLeading.replace(/\/+$/, '') : '/';
}

export function resolveCanonicalUrl(origin: string, rawPath: string): string {
  const base = normalizeOrigin(origin);
  const cleanPath = normalizePathname(rawPath);
  return cleanPath === '/' ? `${base}/` : `${base}${cleanPath}`;
}

export function resolveAbsoluteAssetUrl(origin: string, assetPath?: string | null): string {
  const base = normalizeOrigin(origin);
  const trimmed = (assetPath || '').trim();
  if (!trimmed) return `${base}/pwa-512x512.png`;
  if (/^https?:\/\//i.test(trimmed)) return trimmed;
  if (trimmed.startsWith('/')) return `${base}${trimmed}`;
  return `${base}/${trimmed}`;
}

export function resolveRobotsDirective(rawPath: string): 'index, follow' | 'noindex, nofollow' {
  const cleanPath = normalizePathname(rawPath).toLowerCase();
  for (const prefix of NOINDEX_PREFIXES) {
    if (cleanPath === prefix || cleanPath.startsWith(`${prefix}/`)) {
      return 'noindex, nofollow';
    }
  }
  return 'index, follow';
}

export function formatPaiseToInrDecimal(paise: number): string {
  const safe = Number.isFinite(paise) ? Math.max(0, paise) : 0;
  return (safe / 100).toFixed(2);
}

export function mapProductCategoryLabel(categorySlug: string): string {
  switch (categorySlug) {
    case 'chekku-oils':
      return 'Wood-Pressed Chekku Oils';
    case 'sprouted-mixes':
      return 'Traditional Sprouted Health Mixes';
    case 'pantry':
      return 'Natural Jaggery & Pantry Essentials';
    default:
      return 'Cold-Pressed Oils & Traditional Foods';
  }
}

export function serializeJsonLdSafe(data: unknown): string {
  return JSON.stringify(data)
    .replace(/</g, '\\u003c')
    .replace(/>/g, '\\u003e')
    .replace(/&/g, '\\u0026')
    .replace(/\u2028/g, '\\u2028')
    .replace(/\u2029/g, '\\u2029');
}

function mergeSettings(settings?: SeoBusinessSettings | null): Required<SeoBusinessSettings> {
  return {
    businessName: settings?.businessName?.trim() || DEFAULT_MILL_SETTINGS.businessName,
    legalName: settings?.legalName?.trim() || DEFAULT_MILL_SETTINGS.legalName,
    gstin: settings?.gstin?.trim() || DEFAULT_MILL_SETTINGS.gstin,
    fssaiNumber: settings?.fssaiNumber?.trim() || DEFAULT_MILL_SETTINGS.fssaiNumber,
    supportPhone: settings?.supportPhone?.trim() || DEFAULT_MILL_SETTINGS.supportPhone,
    supportWhatsapp: settings?.supportWhatsapp?.trim() || DEFAULT_MILL_SETTINGS.supportWhatsapp,
    supportEmail: settings?.supportEmail?.trim() || DEFAULT_MILL_SETTINGS.supportEmail,
    address: settings?.address?.trim() || DEFAULT_MILL_SETTINGS.address,
  };
}

export function buildLocalBusinessJsonLd(
  origin: string,
  settings?: SeoBusinessSettings | null
): Record<string, unknown> {
  const base = normalizeOrigin(origin);
  const s = mergeSettings(settings);
  const waDigits = s.supportWhatsapp.replace(/\D/g, '');
  const identifiers: Array<Record<string, string>> = [];

  if (s.fssaiNumber) {
    identifiers.push({
      '@type': 'PropertyValue',
      name: 'FSSAI License',
      value: s.fssaiNumber,
    });
  }
  if (s.gstin) {
    identifiers.push({
      '@type': 'PropertyValue',
      name: 'GSTIN',
      value: s.gstin,
    });
  }

  return {
    '@context': 'https://schema.org',
    '@type': ['LocalBusiness', 'Store'],
    '@id': `${base}/#localbusiness`,
    name: s.businessName,
    legalName: s.legalName,
    alternateName: 'ஆரா மரச்செக்கு எண்ணெய் ஆலை',
    description:
      'Traditional Madurai rotary wooden Mara Chekku oil mill crafting pure cold-pressed groundnut, gingelly sesame, and coconut oils, sprouted traditional mixes, and herbal jaggery.',
    url: `${base}/`,
    logo: resolveAbsoluteAssetUrl(base, '/assets/aistudio/auratm_16afcc77.jpg'),
    image: [
      resolveAbsoluteAssetUrl(base, '/assets/aistudio/image_321b9757.png'),
      resolveAbsoluteAssetUrl(base, '/assets/aistudio/auratm_16afcc77.jpg'),
    ],
    telephone: s.supportPhone,
    email: s.supportEmail,
    priceRange: '₹₹',
    currenciesAccepted: 'INR',
    paymentAccepted: 'Cash, UPI, Direct WhatsApp Order',
    address: {
      '@type': 'PostalAddress',
      streetAddress: '85, E Masi St, Kamarajar Salai, Madurai Main',
      addressLocality: 'Madurai',
      addressRegion: 'Tamil Nadu',
      postalCode: '625001',
      addressCountry: 'IN',
    },
    geo: {
      '@type': 'GeoCoordinates',
      latitude: MADURAI_MILL_GEO.latitude,
      longitude: MADURAI_MILL_GEO.longitude,
    },
    hasMap: MADURAI_GOOGLE_MAPS_URL,
    serviceArea: {
      '@type': 'GeoCircle',
      geoMidpoint: {
        '@type': 'GeoCoordinates',
        latitude: MADURAI_MILL_GEO.latitude,
        longitude: MADURAI_MILL_GEO.longitude,
      },
      geoRadius: '50000',
    },
    knowsAbout: [
      'Wood-Pressed Mara Chekku Oil Extraction',
      'Cold-Pressed Groundnut Oil',
      'Traditional Black Sesame Oil (Nallennai)',
      'Sulphur-Free Wood-Pressed Coconut Oil',
      'NABL Edible Oil Purity Testing',
    ],
    areaServed: [
      { '@type': 'City', name: 'Madurai' },
      { '@type': 'City', name: 'Chennai' },
      { '@type': 'City', name: 'Coimbatore' },
      { '@type': 'City', name: 'Trichy' },
      { '@type': 'City', name: 'Bengaluru' },
      { '@type': 'State', name: 'Tamil Nadu' },
      { '@type': 'Country', name: 'India' },
    ],
    openingHoursSpecification: [
      {
        '@type': 'OpeningHoursSpecification',
        dayOfWeek: ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'],
        opens: '09:00',
        closes: '20:30',
      },
    ],
    contactPoint: [
      {
        '@type': 'ContactPoint',
        contactType: 'customer service',
        telephone: s.supportPhone,
        email: s.supportEmail,
        availableLanguage: ['English', 'Tamil'],
        areaServed: 'IN',
      },
      ...(waDigits
        ? [
            {
              '@type': 'ContactPoint',
              contactType: 'sales',
              telephone: s.supportWhatsapp,
              url: `https://wa.me/${waDigits}`,
              availableLanguage: ['English', 'Tamil'],
              areaServed: 'IN',
            },
          ]
        : []),
    ],
    ...(identifiers.length > 0 ? { identifier: identifiers } : {}),
  };
}

export function buildWebsiteJsonLd(
  origin: string,
  settings?: SeoBusinessSettings | null
): Record<string, unknown> {
  const base = normalizeOrigin(origin);
  const s = mergeSettings(settings);
  return {
    '@context': 'https://schema.org',
    '@type': 'WebSite',
    '@id': `${base}/#website`,
    name: s.businessName,
    url: `${base}/`,
    inLanguage: ['en-IN', 'ta-IN'],
    publisher: { '@id': `${base}/#localbusiness` },
    potentialAction: {
      '@type': 'SearchAction',
      target: {
        '@type': 'EntryPoint',
        urlTemplate: `${base}/shop?q={search_term_string}`,
      },
      'query-input': 'required name=search_term_string',
    },
  };
}

export function buildProductJsonLd(
  origin: string,
  product: Product,
  reviews: Review[] = [],
  settings?: SeoBusinessSettings | null
): Record<string, unknown> {
  const base = normalizeOrigin(origin);
  const s = mergeSettings(settings);
  const productUrl = resolveCanonicalUrl(base, `/product/${product.slug}`);
  const activeVariants = product.variants.filter((v) => v.isActive);
  const variants = activeVariants.length > 0 ? activeVariants : product.variants;
  const primaryVariant = variants[0];

  const images =
    product.images && product.images.length > 0
      ? product.images.map((img) => resolveAbsoluteAssetUrl(base, img))
      : [resolveAbsoluteAssetUrl(base, '/pwa-512x512.png')];

  const variantOffers = variants.map((v) => {
    const availableQty = Math.max(0, v.onHand - v.reserved);
    return {
      '@type': 'Offer',
      sku: v.sku,
      name: `${product.nameEn} (${v.sizeLabel})`,
      url: productUrl,
      priceCurrency: 'INR',
      price: formatPaiseToInrDecimal(v.pricePaise),
      availability:
        availableQty > 0 ? 'https://schema.org/InStock' : 'https://schema.org/OutOfStock',
      itemCondition: 'https://schema.org/NewCondition',
      seller: { '@id': `${base}/#localbusiness` },
    };
  });

  const anyInStock = variants.some((v) => Math.max(0, v.onHand - v.reserved) > 0);
  const prices = variants.map((v) => v.pricePaise).filter((p) => Number.isFinite(p) && p >= 0);
  const lowPricePaise = prices.length > 0 ? Math.min(...prices) : 0;
  const highPricePaise = prices.length > 0 ? Math.max(...prices) : lowPricePaise;

  const offersField: Record<string, unknown> =
    variantOffers.length > 1
      ? {
          '@type': 'AggregateOffer',
          url: productUrl,
          priceCurrency: 'INR',
          lowPrice: formatPaiseToInrDecimal(lowPricePaise),
          highPrice: formatPaiseToInrDecimal(highPricePaise),
          offerCount: variantOffers.length,
          availability: anyInStock
            ? 'https://schema.org/InStock'
            : 'https://schema.org/OutOfStock',
          offers: variantOffers,
        }
      : variantOffers[0] || {
          '@type': 'Offer',
          url: productUrl,
          priceCurrency: 'INR',
          price: '0.00',
          availability: 'https://schema.org/OutOfStock',
          seller: { '@id': `${base}/#localbusiness` },
        };

  const approvedProductReviews = reviews
    .filter((r) => r.productId === product.id && r.status === 'approved')
    .slice(0, 5);

  const schema: Record<string, unknown> = {
    '@context': 'https://schema.org',
    '@type': 'Product',
    '@id': `${productUrl}#product`,
    name: product.nameEn,
    ...(product.nameTa ? { alternateName: product.nameTa } : {}),
    description: product.seoDescription || product.descriptionEn,
    url: productUrl,
    image: images,
    sku: primaryVariant?.sku || product.id,
    category: mapProductCategoryLabel(product.categorySlug),
    brand: {
      '@type': 'Brand',
      name: s.businessName,
    },
    manufacturer: { '@id': `${base}/#localbusiness` },
    offers: offersField,
  };

  if (primaryVariant?.barcode && /^\d{13}$/.test(primaryVariant.barcode)) {
    schema.gtin13 = primaryVariant.barcode;
  }

  if (product.rating > 0 && product.reviewCount > 0) {
    schema.aggregateRating = {
      '@type': 'AggregateRating',
      ratingValue: Number(product.rating.toFixed(1)),
      bestRating: 5,
      worstRating: 1,
      reviewCount: product.reviewCount,
    };
  }

  if (approvedProductReviews.length > 0) {
    schema.review = approvedProductReviews.map((rev) => ({
      '@type': 'Review',
      author: {
        '@type': 'Person',
        name: rev.customerName,
      },
      datePublished: rev.createdAt.slice(0, 10),
      reviewBody: rev.textEn || rev.textTa || '',
      reviewRating: {
        '@type': 'Rating',
        ratingValue: rev.rating,
        bestRating: 5,
        worstRating: 1,
      },
    }));
  }

  return schema;
}

export function buildProductCatalogItemListJsonLd(
  origin: string,
  products: Product[],
  reviews: Review[] = [],
  settings?: SeoBusinessSettings | null
): Record<string, unknown> {
  const base = normalizeOrigin(origin);
  const liveProducts = products.filter((p) => p.status === 'live');
  return {
    '@context': 'https://schema.org',
    '@type': 'ItemList',
    '@id': `${base}/shop#catalog`,
    name: 'Aura Chekku Oil Mill — Wood-Pressed Oils & Traditional Pantry Catalog',
    numberOfItems: liveProducts.length,
    itemListElement: liveProducts.map((product, index) => ({
      '@type': 'ListItem',
      position: index + 1,
      url: resolveCanonicalUrl(base, `/product/${product.slug}`),
      item: buildProductJsonLd(base, product, reviews, settings),
    })),
  };
}

export function buildBreadcrumbJsonLd(
  origin: string,
  rawPath: string,
  product?: Product | null
): Record<string, unknown> | null {
  const base = normalizeOrigin(origin);
  const cleanPath = normalizePathname(rawPath);
  if (cleanPath === '/') return null;

  const items: Array<{ name: string; url: string }> = [
    { name: 'Home', url: `${base}/` },
  ];

  if (cleanPath.startsWith('/product/') && product) {
    items.push({ name: 'Shop', url: `${base}/shop` });
    items.push({ name: product.nameEn, url: `${base}/product/${product.slug}` });
  } else if (cleanPath.startsWith('/oils/')) {
    const progSlug = cleanPath.replace(/^\/oils\//, '');
    const progPage = findProgrammaticOilPage(progSlug);
    if (!progPage) return null;
    items.push({ name: 'Shop', url: `${base}/shop` });
    items.push({ name: `${progPage.city} Delivery`, url: `${base}${cleanPath}` });
  } else {
    const labelMap: Record<string, string> = {
      '/shop': 'Shop Chekku Oils',
      '/compare': 'Chekku vs Refined Oil Comparison',
      '/our-process': 'Our Wooden Chekku Process',
      '/about': 'About Aura Chekku Oil Mill',
      '/wholesale': 'Wholesale & Bulk Orders',
      '/blog': 'Oil Purity Journal',
      '/offers': 'Mill Combos & Offers',
      '/aura-drops': 'Aura Drops Rewards',
      '/contact': 'Contact Our Madurai Mill',
      '/policies': 'Store Policies',
      '/track': 'Track Order',
    };
    const label = labelMap[cleanPath];
    if (!label) return null;
    items.push({ name: label, url: `${base}${cleanPath}` });
  }

  return {
    '@context': 'https://schema.org',
    '@type': 'BreadcrumbList',
    itemListElement: items.map((item, idx) => ({
      '@type': 'ListItem',
      position: idx + 1,
      name: item.name,
      item: item.url,
    })),
  };
}

export function resolvePageSeoMetadata(params: {
  origin: string;
  path: string;
  products: Product[];
  reviews?: Review[];
  settings?: SeoBusinessSettings | null;
}): PageSeoMetadata {
  const base = normalizeOrigin(params.origin);
  const cleanPath = normalizePathname(params.path);
  const s = mergeSettings(params.settings);
  const canonicalUrl = resolveCanonicalUrl(base, cleanPath);
  const robots = resolveRobotsDirective(cleanPath);
  const defaultOgImage = resolveAbsoluteAssetUrl(base, '/assets/aistudio/image_321b9757.png');
  const reviews = params.reviews || [];

  const localBusiness = buildLocalBusinessJsonLd(base, s);
  const website = buildWebsiteJsonLd(base, s);

  if (cleanPath.startsWith('/product/')) {
    const slug = cleanPath.replace(/^\/product\//, '');
    const product = params.products.find((p) => p.slug === slug);
    if (product) {
      const title =
        product.seoTitle?.trim() || `${product.nameEn} — ${s.businessName}`;
      const description =
        product.seoDescription?.trim() ||
        `${product.descriptionEn} Pressed fresh in Madurai at ${s.businessName} with direct WhatsApp ordering.`;
      const ogImage = product.images?.[0]
        ? resolveAbsoluteAssetUrl(base, product.images[0])
        : defaultOgImage;
      const breadcrumb = buildBreadcrumbJsonLd(base, cleanPath, product);
      const productSchema = buildProductJsonLd(base, product, reviews, s);

      return {
        title,
        description,
        canonicalUrl,
        robots,
        ogType: 'product',
        ogImage,
        siteName: s.businessName,
        structuredData: [
          localBusiness,
          productSchema,
          ...(breadcrumb ? [breadcrumb] : []),
        ],
      };
    }
  }

  if (cleanPath.startsWith('/oils/')) {
    const progSlug = cleanPath.replace(/^\/oils\//, '');
    const progPage = findProgrammaticOilPage(progSlug);
    if (progPage) {
      const breadcrumb = buildBreadcrumbJsonLd(base, cleanPath);
      const faqSchema = {
        '@context': 'https://schema.org',
        '@type': 'FAQPage',
        mainEntity: progPage.faq.map((f) => ({
          '@type': 'Question',
          name: f.q,
          acceptedAnswer: {
            '@type': 'Answer',
            text: f.a,
          },
        })),
      };
      const matchedProduct = progPage.productSlug
        ? params.products.find((p) => p.slug === progPage.productSlug)
        : undefined;
      return {
        title: progPage.title,
        description: progPage.metaDescription,
        canonicalUrl,
        robots,
        ogType: 'website',
        ogImage: matchedProduct?.images?.[0]
          ? resolveAbsoluteAssetUrl(base, matchedProduct.images[0])
          : defaultOgImage,
        siteName: s.businessName,
        structuredData: [
          localBusiness,
          ...(matchedProduct ? [buildProductJsonLd(base, matchedProduct, reviews, s)] : []),
          faqSchema,
          ...(breadcrumb ? [breadcrumb] : []),
        ],
      };
    }
  }

  const staticMeta: Record<string, { title: string; description: string }> = {
    '/': {
      title: 'Aura Chekku Oil Mill — Madurai Wood-Pressed Oils',
      description:
        'Shop 100% pure wooden Mara Chekku groundnut, gingelly sesame, and coconut oils pressed fresh in Madurai with lab reports and direct WhatsApp ordering.',
    },
    '/shop': {
      title: 'Shop Wood-Pressed Oils & Mixes — Aura Chekku',
      description:
        'Browse cold-pressed chekku groundnut, sesame, and coconut oils plus sprouted kali mixes and herbal jaggery milled fresh in Madurai.',
    },
    '/compare': {
      title: 'Wood-Pressed Chekku vs Refined Oil — Aura Mill',
      description:
        'Compare Madurai rotary Mara Chekku wood-pressed oil against refined supermarket and steel expeller oils on temperature, hexane solvents, antioxidants, and lab purity.',
    },
    '/our-process': {
      title: 'How Our Wooden Chekku Works — Aura Oil Mill',
      description:
        'Explore our slow-rotating Madurai Mara Chekku wood-pressing process, sun-dried farm seeds, and batch-wise lab purity reports.',
    },
    '/about': {
      title: 'About Aura Chekku Oil Mill — Madurai Heritage',
      description:
        'Discover Aura Chekku Oil Mill on East Masi Street, Madurai. FSSAI-licensed traditional wood-pressed oil mill committed to unrefined purity.',
    },
    '/wholesale': {
      title: 'Wholesale Cold-Pressed Oils — Aura Chekku Mill',
      description:
        'Order bulk wooden chekku groundnut, gingelly, and coconut oils with GST billing for restaurants, sweet shops, and retailers across Tamil Nadu.',
    },
    '/blog': {
      title: 'Wood-Pressed Oil Journal & Recipes — Aura Chekku',
      description:
        'Learn how to read oil lab purity reports, why slow Mara Chekku extraction stays cool, and traditional South Indian recipes.',
    },
    '/contact': {
      title: 'Contact Aura Chekku Oil Mill — Madurai Store',
      description:
        'Visit our mill at 85 East Masi Street, Madurai or message our WhatsApp order desk for fresh cold-pressed wood-pressed oils.',
    },
    '/offers': {
      title: 'Mill Combos & Offers — Aura Chekku Oil Mill',
      description:
        'Save on curated Madurai wood-pressed oil family combos and sprouted pantry packs directly from Aura Chekku Oil Mill.',
    },
    '/aura-drops': {
      title: 'Aura Drops Loyalty Rewards — Aura Chekku Mill',
      description:
        'Earn Aura Drops rewards on every pure wood-pressed oil order placed directly with Aura Chekku Oil Mill.',
    },
    '/policies': {
      title: 'Purity, Privacy & Order Policies — Aura Chekku',
      description:
        'Read Aura Chekku Oil Mill quality assurance, direct WhatsApp order processing, GST invoicing, and customer privacy policies.',
    },
    '/track': {
      title: 'Track Your Oil Mill Order — Aura Chekku',
      description:
        'Check live packing and dispatch status for your Aura Chekku Oil Mill order using your order number.',
    },
  };

  if (cleanPath.startsWith('/admin')) {
    return {
      title: `Admin Console — ${s.businessName}`,
      description: `Internal mill operations console for ${s.businessName}.`,
      canonicalUrl,
      robots: 'noindex, nofollow',
      ogType: 'website',
      ogImage: defaultOgImage,
      siteName: s.businessName,
      structuredData: [],
    };
  }

  const matched = staticMeta[cleanPath] || staticMeta['/'];
  const breadcrumb = buildBreadcrumbJsonLd(base, cleanPath);
  const approvedReviews = reviews.filter((r) => r.status === 'approved');
  const enrichedLocalBusiness: Record<string, unknown> =
    approvedReviews.length > 0
      ? {
          ...localBusiness,
          aggregateRating: {
            '@type': 'AggregateRating',
            ratingValue: Number(
              (approvedReviews.reduce((sum, r) => sum + r.rating, 0) / approvedReviews.length).toFixed(1)
            ),
            bestRating: 5,
            worstRating: 1,
            reviewCount: approvedReviews.length,
          },
        }
      : localBusiness;

  const structuredData: Array<Record<string, unknown>> = [enrichedLocalBusiness, website];

  if ((cleanPath === '/' || cleanPath === '/shop') && params.products.length > 0) {
    structuredData.push(
      buildProductCatalogItemListJsonLd(base, params.products, reviews, s)
    );
  }
  if (cleanPath === '/') {
    structuredData.push(buildFaqPageJsonLd(HOME_FAQ_ITEMS, 'en', base));
    structuredData.push({
      '@context': 'https://schema.org',
      '@type': 'WebPage',
      '@id': `${canonicalUrl}#webpage`,
      url: canonicalUrl,
      name: matched.title,
      speakable: {
        '@type': 'SpeakableSpecification',
        cssSelector: ['h1', 'main p'],
      },
    });
  }
  if (cleanPath === '/compare') {
    structuredData.push({
      '@context': 'https://schema.org',
      '@type': 'FAQPage',
      mainEntity: COMPARISON_FAQ_ITEMS.map((item) => ({
        '@type': 'Question',
        name: item.q,
        acceptedAnswer: {
          '@type': 'Answer',
          text: item.a,
        },
      })),
    });
  }
  if (breadcrumb) {
    structuredData.push(breadcrumb);
  }

  return {
    title: matched.title,
    description: matched.description,
    canonicalUrl,
    robots,
    ogType: 'website',
    ogImage: defaultOgImage,
    siteName: s.businessName,
    structuredData,
  };
}

function escapeXml(value: string): string {
  return value
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&apos;');
}

export function buildSitemapXml(
  origin: string,
  products: Product[],
  lastModDate: string = new Date().toISOString().slice(0, 10)
): string {
  const base = normalizeOrigin(origin);
  const entries: Array<{
    loc: string;
    changefreq: string;
    priority: string;
    imageUrl?: string;
    imageTitle?: string;
  }> = PUBLIC_INDEXABLE_STATIC_PATHS.map((p) => ({
    loc: resolveCanonicalUrl(base, p),
    changefreq: p === '/' || p === '/shop' ? 'daily' : 'weekly',
    priority: p === '/' ? '1.0' : p === '/shop' ? '0.9' : p === '/compare' ? '0.85' : '0.7',
    ...(p === '/'
      ? {
          imageUrl: resolveAbsoluteAssetUrl(base, '/assets/aistudio/image_321b9757.png'),
          imageTitle: 'Aura Chekku Oil Mill Madurai Wooden Mara Chekku',
        }
      : {}),
  }));

  for (const prod of products) {
    if (prod.status !== 'live' || !prod.slug) continue;
    entries.push({
      loc: resolveCanonicalUrl(base, `/product/${prod.slug}`),
      changefreq: 'weekly',
      priority: '0.85',
      imageUrl: prod.images?.[0] ? resolveAbsoluteAssetUrl(base, prod.images[0]) : undefined,
      imageTitle: prod.nameEn,
    });
  }

  for (const prog of PROGRAMMATIC_SEO_PAGES) {
    entries.push({
      loc: resolveCanonicalUrl(base, `/oils/${prog.slug}`),
      changefreq: 'weekly',
      priority: '0.8',
    });
  }

  const urlsXml = entries
    .map((entry) => {
      const hreflangXml = [
        `    <xhtml:link rel="alternate" hreflang="en-IN" href="${escapeXml(entry.loc)}" />`,
        `    <xhtml:link rel="alternate" hreflang="ta-IN" href="${escapeXml(entry.loc)}" />`,
        `    <xhtml:link rel="alternate" hreflang="x-default" href="${escapeXml(entry.loc)}" />`,
      ].join('\n');
      const imageXml = entry.imageUrl
        ? `\n    <image:image>\n      <image:loc>${escapeXml(entry.imageUrl)}</image:loc>${
            entry.imageTitle ? `\n      <image:title>${escapeXml(entry.imageTitle)}</image:title>` : ''
          }\n    </image:image>`
        : '';
      return `  <url>\n    <loc>${escapeXml(entry.loc)}</loc>\n    <lastmod>${escapeXml(lastModDate)}</lastmod>\n    <changefreq>${entry.changefreq}</changefreq>\n    <priority>${entry.priority}</priority>\n${hreflangXml}${imageXml}\n  </url>`;
    })
    .join('\n');

  return `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9" xmlns:xhtml="http://www.w3.org/1999/xhtml" xmlns:image="http://www.google.com/schemas/sitemap-image/1.1">\n${urlsXml}\n</urlset>\n`;
}

export function buildRobotsTxt(origin: string): string {
  const base = normalizeOrigin(origin);
  return [
    'User-agent: *',
    'Allow: /',
    'Disallow: /admin',
    'Disallow: /checkout',
    'Disallow: /order-success',
    'Disallow: /account',
    'Disallow: /login',
    'Disallow: /api/',
    '',
    '# AI Search & GEO Crawlers (Explicitly Allowed for Public Storefront)',
    'User-agent: GPTBot',
    'Allow: /',
    'Disallow: /admin',
    'Disallow: /api/',
    '',
    'User-agent: OAI-SearchBot',
    'Allow: /',
    'Disallow: /admin',
    'Disallow: /api/',
    '',
    'User-agent: PerplexityBot',
    'Allow: /',
    'Disallow: /admin',
    'Disallow: /api/',
    '',
    'User-agent: ClaudeBot',
    'Allow: /',
    'Disallow: /admin',
    'Disallow: /api/',
    '',
    `Sitemap: ${base}/sitemap.xml`,
    `# AI Search Discovery: ${base}/llms.txt`,
    '',
  ].join('\n');
}
