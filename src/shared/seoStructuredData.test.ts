import test from 'node:test';
import assert from 'node:assert/strict';
import {
  buildBreadcrumbJsonLd,
  buildLocalBusinessJsonLd,
  buildProductCatalogItemListJsonLd,
  buildProductJsonLd,
  buildRobotsTxt,
  buildSitemapXml,
  resolveCanonicalUrl,
  resolvePageSeoMetadata,
  resolveRobotsDirective,
  serializeJsonLdSafe,
} from './seoStructuredData.ts';
import type { Product, Review } from './types.ts';

const SAMPLE_PRODUCT: Product = {
  id: 'prod-coconut',
  slug: 'chekku-coconut-oil',
  categorySlug: 'chekku-oils',
  useType: 'chekku_oils',
  nameEn: 'Chekku Coconut Oil',
  nameTa: 'செக்கு தேங்காய் எண்ணெய்',
  shortTagEn: 'Wood-pressed · Pour cap bottle',
  shortTagTa: 'மரச்செக்கு தேங்காய் எண்ணெய்',
  descriptionEn: 'Wood-pressed coconut oil with natural aroma pressed fresh in Madurai.',
  descriptionTa: 'இயற்கை தேங்காய் மணம் கொண்ட மரச்செக்கு எண்ணெய்.',
  benefitsEn: ['Cold-pressed below 42°C'],
  benefitsTa: ['குளிர் ஆட்டல்'],
  howToUseEn: 'Daily cooking',
  howToUseTa: 'தினசரி சமையல்',
  nutrition: { energyKcal: 862, totalFatG: 100, mufaG: 6, pufaG: 2, transFatG: 0 },
  storageEn: 'Store in a cool dry place.',
  storageTa: 'குளிர்ந்த இடத்தில் வைக்கவும்.',
  shelfLifeDays: 270,
  hsnCode: '1513',
  gstPercent: 5,
  attributes: {
    bestForEn: 'Cooking',
    bestForTa: 'சமையல்',
    strength: 3,
    purityBadgeEn: '100% Pure',
    purityBadgeTa: '100% சுத்தம்',
  },
  badges: ['best_seller'],
  images: ['/assets/coconut-1l.jpg'],
  status: 'live',
  rating: 4.9,
  reviewCount: 42,
  salesLast30Days: 120,
  seoTitle: 'Wood-Pressed Chekku Coconut Oil — Aura Madurai',
  seoDescription: 'Buy 100% pure wood-pressed Chekku Coconut Oil milled fresh in Madurai with lab reports and direct WhatsApp ordering.',
  variants: [
    {
      id: 'v1',
      productId: 'prod-coconut',
      sku: 'AU-101',
      sizeLabel: '1 L',
      volumeMl: 1000,
      weightGrams: 1060,
      boxDimensionsCm: { l: 11, w: 11, h: 28 },
      mrpPaise: 42000,
      pricePaise: 38000,
      costPaise: 26000,
      barcode: '8908012000101',
      onHand: 30,
      reserved: 2,
      minLevel: 10,
      isActive: true,
    },
    {
      id: 'v2',
      productId: 'prod-coconut',
      sku: 'AU-102',
      sizeLabel: '500 mL',
      volumeMl: 500,
      weightGrams: 580,
      boxDimensionsCm: { l: 9, w: 9, h: 22 },
      mrpPaise: 22000,
      pricePaise: 19500,
      costPaise: 13500,
      barcode: '8908012000102',
      onHand: 18,
      reserved: 0,
      minLevel: 10,
      isActive: true,
    },
  ],
};

const SAMPLE_REVIEWS: Review[] = [
  {
    id: 'rev-1',
    productId: 'prod-coconut',
    customerName: 'Meenakshi Sundaram',
    city: 'Madurai',
    rating: 5,
    textEn: 'Pure Madurai coconut aroma! Freshly milled.',
    photos: [],
    verifiedPurchase: true,
    status: 'approved',
    createdAt: '2026-11-10T09:00:00.000Z',
  },
];

test('resolveCanonicalUrl strips query params, hashes, and trailing slashes', () => {
  assert.equal(resolveCanonicalUrl('https://aurachekku.in/', '/'), 'https://aurachekku.in/');
  assert.equal(
    resolveCanonicalUrl('https://aurachekku.in/', '/product/chekku-coconut-oil/?utm_source=wa#reviews'),
    'https://aurachekku.in/product/chekku-coconut-oil'
  );
  assert.equal(
    resolveCanonicalUrl('https://aurachekku.in', '//shop//'),
    'https://aurachekku.in/shop'
  );
});

test('resolveRobotsDirective marks private/transactional paths noindex and public routes index', () => {
  assert.equal(resolveRobotsDirective('/'), 'index, follow');
  assert.equal(resolveRobotsDirective('/shop'), 'index, follow');
  assert.equal(resolveRobotsDirective('/product/chekku-coconut-oil'), 'index, follow');
  assert.equal(resolveRobotsDirective('/admin'), 'noindex, nofollow');
  assert.equal(resolveRobotsDirective('/admin/orders'), 'noindex, nofollow');
  assert.equal(resolveRobotsDirective('/checkout'), 'noindex, nofollow');
  assert.equal(resolveRobotsDirective('/order-success/AURA-2026-1001'), 'noindex, nofollow');
});

test('buildLocalBusinessJsonLd generates Madurai Oil Mill LocalBusiness schema with geo, address, and FSSAI/GST identifiers', () => {
  const lb = buildLocalBusinessJsonLd('https://aurachekku.in');
  assert.equal(lb['@context'], 'https://schema.org');
  assert.deepEqual(lb['@type'], ['LocalBusiness', 'Store']);
  assert.equal(lb.name, 'Aura Chekku Oil Mill');
  const address = lb.address as Record<string, string>;
  assert.equal(address.addressLocality, 'Madurai');
  assert.equal(address.addressRegion, 'Tamil Nadu');
  assert.equal(address.postalCode, '625001');
  const geo = lb.geo as Record<string, number>;
  assert.equal(typeof geo.latitude, 'number');
  assert.equal(typeof geo.longitude, 'number');
  const ids = lb.identifier as Array<Record<string, string>>;
  assert.ok(ids.some((i) => i.name === 'FSSAI License'));
  assert.ok(ids.some((i) => i.name === 'GSTIN'));
});

test('buildProductJsonLd produces AggregateOffer in INR, ratings, GTIN13, and approved reviews', () => {
  const schema = buildProductJsonLd('https://aurachekku.in', SAMPLE_PRODUCT, SAMPLE_REVIEWS);
  assert.equal(schema['@type'], 'Product');
  assert.equal(schema.name, 'Chekku Coconut Oil');
  assert.equal(schema.sku, 'AU-101');
  assert.equal(schema.gtin13, '8908012000101');
  const offers = schema.offers as Record<string, unknown>;
  assert.equal(offers['@type'], 'AggregateOffer');
  assert.equal(offers.priceCurrency, 'INR');
  assert.equal(offers.lowPrice, '195.00');
  assert.equal(offers.highPrice, '380.00');
  assert.equal(offers.offerCount, 2);
  const rating = schema.aggregateRating as Record<string, unknown>;
  assert.equal(rating.ratingValue, 4.9);
  assert.equal(rating.reviewCount, 42);
  const revs = schema.review as Array<Record<string, unknown>>;
  assert.equal(revs.length, 1);
});

test('buildProductCatalogItemListJsonLd and resolvePageSeoMetadata attach Product and LocalBusiness schemas', () => {
  const catalog = buildProductCatalogItemListJsonLd('https://aurachekku.in', [SAMPLE_PRODUCT], SAMPLE_REVIEWS);
  assert.equal(catalog['@type'], 'ItemList');
  assert.equal(catalog.numberOfItems, 1);

  const pdpSeo = resolvePageSeoMetadata({
    origin: 'https://aurachekku.in',
    path: '/product/chekku-coconut-oil?variant=v1',
    products: [SAMPLE_PRODUCT],
    reviews: SAMPLE_REVIEWS,
  });
  assert.equal(pdpSeo.canonicalUrl, 'https://aurachekku.in/product/chekku-coconut-oil');
  assert.equal(pdpSeo.ogType, 'product');
  assert.equal(pdpSeo.robots, 'index, follow');
  assert.ok(pdpSeo.structuredData.some((d) => d['@type'] === 'Product'));
  assert.ok(pdpSeo.structuredData.some((d) => Array.isArray(d['@type']) && (d['@type'] as string[]).includes('LocalBusiness')));
  assert.ok(pdpSeo.structuredData.some((d) => d['@type'] === 'BreadcrumbList'));

  const breadcrumb = buildBreadcrumbJsonLd('https://aurachekku.in', '/shop');
  assert.equal(breadcrumb?.['@type'], 'BreadcrumbList');
});

test('serializeJsonLdSafe escapes HTML script breakouts safely', () => {
  const raw = serializeJsonLdSafe({ name: '</script><img onerror=alert(1)>' });
  assert.ok(!raw.includes('</script>'));
  assert.ok(raw.includes('\\u003c/script\\u003e'));
});

test('buildSitemapXml and buildRobotsTxt include canonical storefront & live product URLs', () => {
  const xml = buildSitemapXml('https://aurachekku.in', [SAMPLE_PRODUCT], '2026-11-25');
  assert.ok(xml.includes('<loc>https://aurachekku.in/</loc>'));
  assert.ok(xml.includes('<loc>https://aurachekku.in/shop</loc>'));
  assert.ok(xml.includes('<loc>https://aurachekku.in/product/chekku-coconut-oil</loc>'));

  const robots = buildRobotsTxt('https://aurachekku.in');
  assert.ok(robots.includes('Disallow: /admin'));
  assert.ok(robots.includes('Sitemap: https://aurachekku.in/sitemap.xml'));
});

test('resolvePageSeoMetadata includes FAQPage JSON-LD on the home page', () => {
  const homeSeo = resolvePageSeoMetadata({
    origin: 'https://aurachekku.in',
    path: '/',
    products: [SAMPLE_PRODUCT],
    reviews: SAMPLE_REVIEWS,
  });
  const faqSchema = homeSeo.structuredData.find((item) => item['@type'] === 'FAQPage');
  assert.ok(faqSchema, 'Expected FAQPage JSON-LD schema on home page');
  const questions = faqSchema.mainEntity as Array<Record<string, unknown>>;
  assert.ok(Array.isArray(questions) && questions.length >= 7);
});

