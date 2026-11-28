const ROOT_SEO_PATHS = new Set(['/robots.txt', '/sitemap.xml', '/llms.txt', '/llms-full.txt']);

/**
 * Normalizes incoming Vercel serverless request URLs so root SEO routes
 * (/robots.txt, /sitemap.xml, /llms.txt, /llms-full.txt) hit Express directly
 * while stripped function paths (/v1/...) receive their /api prefix.
 */
export function normalizeVercelRequestUrl(rawUrl?: string): string {
  const url = String(rawUrl || '/');
  const qIdx = url.indexOf('?');
  const pathname = qIdx >= 0 ? url.slice(0, qIdx) : url;
  const query = qIdx >= 0 ? url.slice(qIdx) : '';

  if (ROOT_SEO_PATHS.has(pathname)) {
    return `${pathname}${query}`;
  }
  if (pathname === '/api' || pathname.startsWith('/api/')) {
    return `${pathname}${query}`;
  }
  const normalizedPath = pathname.startsWith('/') ? pathname : `/${pathname}`;
  return `/api${normalizedPath}${query}`;
}
