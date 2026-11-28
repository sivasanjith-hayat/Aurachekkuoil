import React, { useEffect } from 'react';
import { useStore } from '../context/StoreContext';
import {
  resolvePageSeoMetadata,
  serializeJsonLdSafe,
} from '../shared/seoStructuredData';

const DYNAMIC_JSONLD_ATTR = 'data-aura-seo-jsonld';

function upsertMetaTag(
  attr: 'name' | 'property',
  key: string,
  content: string
): void {
  if (typeof document === 'undefined') return;
  let el = document.head.querySelector<HTMLMetaElement>(`meta[${attr}="${key}"]`);
  if (!el) {
    el = document.createElement('meta');
    el.setAttribute(attr, key);
    document.head.appendChild(el);
  }
  if (el.getAttribute('content') !== content) {
    el.setAttribute('content', content);
  }
}

function upsertCanonicalLink(href: string): void {
  if (typeof document === 'undefined') return;
  let link = document.head.querySelector<HTMLLinkElement>('link[rel="canonical"]');
  if (!link) {
    link = document.createElement('link');
    link.setAttribute('rel', 'canonical');
    document.head.appendChild(link);
  }
  if (link.getAttribute('href') !== href) {
    link.setAttribute('href', href);
  }
}

function upsertHreflangLinks(canonicalUrl: string, indexable: boolean): void {
  if (typeof document === 'undefined') return;
  const existing = document.head.querySelectorAll('link[rel="alternate"][hreflang]');
  existing.forEach((node) => node.remove());
  if (!indexable) return;
  const locales = ['en-IN', 'ta-IN', 'x-default'];
  for (const lang of locales) {
    const link = document.createElement('link');
    link.setAttribute('rel', 'alternate');
    link.setAttribute('hreflang', lang);
    link.setAttribute('href', canonicalUrl);
    link.setAttribute('data-aura-hreflang', 'true');
    document.head.appendChild(link);
  }
}

export const SeoManager: React.FC = () => {
  const { currentPath, products, reviews, settings, lang } = useStore();

  useEffect(() => {
    if (typeof window === 'undefined' || typeof document === 'undefined') return;

    const seo = resolvePageSeoMetadata({
      origin: window.location.origin,
      path: currentPath || window.location.pathname,
      products,
      reviews,
      settings,
    });

    document.title = seo.title;
    upsertCanonicalLink(seo.canonicalUrl);
    upsertHreflangLinks(seo.canonicalUrl, seo.robots === 'index, follow');
    upsertMetaTag('name', 'description', seo.description);
    upsertMetaTag('name', 'robots', seo.robots);

    // OpenGraph tags
    upsertMetaTag('property', 'og:type', seo.ogType);
    upsertMetaTag('property', 'og:site_name', seo.siteName);
    upsertMetaTag('property', 'og:title', seo.title);
    upsertMetaTag('property', 'og:description', seo.description);
    upsertMetaTag('property', 'og:url', seo.canonicalUrl);
    upsertMetaTag('property', 'og:image', seo.ogImage);
    upsertMetaTag('property', 'og:image:alt', seo.title);
    upsertMetaTag('property', 'og:locale', lang === 'ta' ? 'ta_IN' : 'en_IN');
    upsertMetaTag('property', 'og:locale:alternate', lang === 'ta' ? 'en_IN' : 'ta_IN');

    // Twitter / X card tags
    upsertMetaTag('name', 'twitter:card', 'summary_large_image');
    upsertMetaTag('name', 'twitter:title', seo.title);
    upsertMetaTag('name', 'twitter:description', seo.description);
    upsertMetaTag('name', 'twitter:image', seo.ogImage);

    // Replace dynamic JSON-LD blocks cleanly without duplicating static fallback
    const existingDynamic = document.head.querySelectorAll(
      `script[type="application/ld+json"][${DYNAMIC_JSONLD_ATTR}="true"]`
    );
    existingDynamic.forEach((node) => node.remove());

    // Remove static initial fallback once React SEO manager hydrates live route metadata
    const staticFallback = document.head.querySelector(
      'script[type="application/ld+json"][data-aura-static-jsonld="true"]'
    );
    if (staticFallback) {
      staticFallback.remove();
    }

    for (const schema of seo.structuredData) {
      const script = document.createElement('script');
      script.type = 'application/ld+json';
      script.setAttribute(DYNAMIC_JSONLD_ATTR, 'true');
      script.textContent = serializeJsonLdSafe(schema);
      document.head.appendChild(script);
    }
  }, [currentPath, products, reviews, settings, lang]);

  return null;
};

export default SeoManager;
