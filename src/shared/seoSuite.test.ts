import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { createSeedDatabase } from '../server/seedData.ts';
import {
  COMPARISON_FAQ_ITEMS,
  OIL_COMPARISON_ROWS,
  PROGRAMMATIC_SEO_PAGES,
  analyzeSinglePageSeo,
  buildLlmsTxt,
  findProgrammaticOilPage,
  runFullSiteSeoAudit,
} from './seoSuite.ts';
import { buildRobotsTxt, buildSitemapXml, resolvePageSeoMetadata } from './seoStructuredData.ts';

describe('14-Pillar SEO Suite (GEO, Local, Maps, Hreflang, Competitor, Programmatic, Audit)', () => {
  const seed = createSeedDatabase();
  const origin = 'https://aurachekku.in';

  it('defines 12 unique programmatic city/oil SEO landing pages with local areas and FAQs', () => {
    assert.ok(PROGRAMMATIC_SEO_PAGES.length >= 12);
    const slugs = new Set(PROGRAMMATIC_SEO_PAGES.map((p) => p.slug));
    assert.equal(slugs.size, PROGRAMMATIC_SEO_PAGES.length);
    const madurai = findProgrammaticOilPage('wood-pressed-groundnut-oil-madurai');
    assert.ok(madurai);
    assert.equal(madurai.city, 'Madurai');
    assert.ok(madurai.localAreas.length >= 4);
    assert.ok(madurai.faq.length >= 1);
  });

  it('provides competitor comparison table rows and FAQs for /compare', () => {
    assert.ok(OIL_COMPARISON_ROWS.length >= 6);
    assert.ok(COMPARISON_FAQ_ITEMS.length >= 3);
    const meta = resolvePageSeoMetadata({
      origin,
      path: '/compare',
      products: seed.products,
      reviews: seed.reviews,
    });
    assert.equal(meta.robots, 'index, follow');
    assert.match(meta.title, /Chekku|Refined|Compare/i);
    assert.ok(meta.structuredData.some((s) => s['@type'] === 'FAQPage'));
  });

  it('resolves programmatic /oils/:slug metadata with FAQPage and BreadcrumbList JSON-LD', () => {
    const meta = resolvePageSeoMetadata({
      origin,
      path: '/oils/cold-pressed-groundnut-oil-chennai',
      products: seed.products,
      reviews: seed.reviews,
    });
    assert.equal(meta.canonicalUrl, `${origin}/oils/cold-pressed-groundnut-oil-chennai`);
    assert.equal(meta.robots, 'index, follow');
    assert.match(meta.title, /Chennai/i);
    assert.ok(meta.structuredData.some((s) => s['@type'] === 'FAQPage'));
    assert.ok(meta.structuredData.some((s) => s['@type'] === 'BreadcrumbList'));
  });

  it('generates citation-ready GEO /llms.txt and /llms-full.txt with FSSAI, GSTIN, and catalog', () => {
    const brief = buildLlmsTxt(origin, seed.products, seed.settings, false);
    const full = buildLlmsTxt(origin, seed.products, seed.settings, true);
    assert.match(brief, /Aura Chekku Oil Mill/);
    assert.match(brief, /12423008001942/);
    assert.match(brief, /\/compare/);
    assert.match(brief, /\/oils\/wood-pressed-groundnut-oil-madurai/);
    assert.ok(full.length > brief.length);
    assert.match(full, /Extraction Temperature/);
  });

  it('emits upgraded XML sitemap with programmatic pages, /compare, image:image, and xhtml hreflang', () => {
    const xml = buildSitemapXml(origin, seed.products);
    assert.match(xml, /xmlns:image="http:\/\/www\.google\.com\/schemas\/sitemap-image\/1\.1"/);
    assert.match(xml, /xmlns:xhtml="http:\/\/www\.w3\.org\/1999\/xhtml"/);
    assert.match(xml, /\/compare<\/loc>/);
    assert.match(xml, /\/oils\/wood-pressed-groundnut-oil-madurai<\/loc>/);
    assert.match(xml, /hreflang="ta-IN"/);
    assert.match(xml, /<image:image>/);
  });

  it('emits robots.txt welcoming AI search crawlers and linking sitemap + llms.txt', () => {
    const robots = buildRobotsTxt(origin);
    assert.match(robots, /GPTBot/);
    assert.match(robots, /PerplexityBot/);
    assert.match(robots, /Sitemap: https:\/\/aurachekku\.in\/sitemap\.xml/);
    assert.match(robots, /llms\.txt/);
  });

  it('runs Full Site Audit and Single Page Analysis covering all 14 pillars with high score', () => {
    const single = analyzeSinglePageSeo({
      origin,
      path: '/',
      products: seed.products,
      reviews: seed.reviews,
      settings: seed.settings,
    });
    assert.ok(single.score >= 85, `Expected single page score >= 85, got ${single.score}`);

    const report = runFullSiteSeoAudit({
      origin,
      products: seed.products,
      reviews: seed.reviews,
      settings: seed.settings,
    });
    assert.equal(report.pillars.length, 14);
    assert.ok(report.overallScore >= 85, `Expected site audit score >= 85, got ${report.overallScore}`);
    assert.ok(report.indexableUrlCount >= 20);
  });
});
