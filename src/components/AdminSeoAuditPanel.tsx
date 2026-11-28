import React, { useMemo, useState } from 'react';
import { CheckCircle2, ExternalLink, Globe, Search, Sparkles } from 'lucide-react';
import { useStore } from '../context/StoreContext';
import {
  PROGRAMMATIC_SEO_PAGES,
  analyzeSinglePageSeo,
  runFullSiteSeoAudit,
} from '../shared/seoSuite';

export const AdminSeoAuditPanel: React.FC = () => {
  const { products, reviews, settings, navigate } = useStore();
  const origin = typeof window !== 'undefined' ? window.location.origin : 'https://aurachekkuoilmill.in';

  const [selectedPath, setSelectedPath] = useState<string>('/');

  const report = useMemo(
    () =>
      runFullSiteSeoAudit({
        origin,
        products,
        reviews,
        settings,
      }),
    [origin, products, reviews, settings]
  );

  const singlePageAudit = useMemo(
    () =>
      analyzeSinglePageSeo({
        origin,
        path: selectedPath,
        products,
        reviews,
        settings,
      }),
    [origin, selectedPath, products, reviews, settings]
  );

  const auditablePaths = useMemo(() => {
    const base = ['/', '/shop', '/compare', '/our-process', '/about', '/contact', '/wholesale', '/blog'];
    const prodPaths = products
      .filter((p) => p.status === 'live')
      .slice(0, 5)
      .map((p) => `/product/${p.slug}`);
    const progPaths = PROGRAMMATIC_SEO_PAGES.slice(0, 6).map((p) => `/oils/${p.slug}`);
    return [...base, ...prodPaths, ...progPaths];
  }, [products]);

  return (
    <div className="rounded-[24px] bg-white border border-[#4B2E1A]/15 p-5 md:p-6 space-y-6">
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <div className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-[#DDEBCB] text-[#1F4D36] text-[11px] font-bold">
            <Sparkles className="w-3.5 h-3.5" /> 14-Pillar SEO, GEO &amp; Programmatic Growth Suite
          </div>
          <h3 className="font-display text-xl font-bold text-[#1D1B16] mt-1.5">
            Full Site SEO Audit &amp; Single-Page Analyzer
          </h3>
          <p className="text-xs text-[#4B2E1A]/80 mt-0.5">
            Live audit across Technical SEO, E-E-A-T, Schema Markup, GEO (/llms.txt), Local &amp; Maps Intelligence,
            Hreflang (en-IN / ta-IN), Competitor Comparison, and Programmatic City Pages.
          </p>
        </div>
        <div className="flex items-center gap-3">
          <div className="px-4 py-2 rounded-2xl bg-[#1F4D36] text-[#FFF6DE] text-center">
            <div className="text-[10px] uppercase tracking-wider text-[#DDEBCB]">Site SEO Score</div>
            <div className="font-display text-2xl font-bold text-[#E3A21A] tabular-nums">{report.overallScore}/100</div>
          </div>
          <div className="px-4 py-2 rounded-2xl bg-[#FFF6DE] border border-[#4B2E1A]/15 text-center">
            <div className="text-[10px] uppercase tracking-wider text-[#4B2E1A]">Indexable URLs</div>
            <div className="font-display text-2xl font-bold text-[#1D1B16] tabular-nums">{report.indexableUrlCount}</div>
          </div>
        </div>
      </div>

      {/* Quick Verification Endpoints */}
      <div className="flex flex-wrap gap-2">
        {[
          { label: 'Sitemap XML', href: '/sitemap.xml', external: true },
          { label: 'Robots.txt (AI Ready)', href: '/robots.txt', external: true },
          { label: 'GEO llms.txt', href: '/llms.txt', external: true },
          { label: 'GEO llms-full.txt', href: '/llms-full.txt', external: true },
          { label: 'Chekku vs Refined (/compare)', href: '/compare', external: false },
          { label: 'Madurai Oil Guide', href: '/oils/wood-pressed-groundnut-oil-madurai', external: false },
        ].map((item) =>
          item.external ? (
            <a
              key={item.href}
              href={item.href}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-[#FFF6DE] border border-[#4B2E1A]/20 text-xs font-bold text-[#1D1B16] hover:border-[#1F4D36]"
            >
              <Globe className="w-3.5 h-3.5 text-[#1F4D36]" /> {item.label} <ExternalLink className="w-3 h-3" />
            </a>
          ) : (
            <button
              key={item.href}
              type="button"
              onClick={() => navigate(item.href)}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-[#DDEBCB]/60 border border-[#1F4D36]/25 text-xs font-bold text-[#1F4D36] hover:bg-[#DDEBCB] cursor-pointer"
            >
              {item.label} →
            </button>
          )
        )}
      </div>

      {/* Single Page On-Page Analyzer (Pillar #8) */}
      <div className="rounded-2xl bg-[#FFF6DE]/60 border border-[#4B2E1A]/15 p-4 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2">
            <Search className="w-4 h-4 text-[#1F4D36]" />
            <h4 className="font-bold text-sm text-[#1D1B16]">Single Page On-Page SEO Analyzer</h4>
          </div>
          <div className="flex items-center gap-2">
            <select
              value={selectedPath}
              onChange={(e) => setSelectedPath(e.target.value)}
              aria-label="Select route to audit"
              className="h-9 px-3 rounded-xl border border-[#4B2E1A]/25 bg-white text-xs font-mono font-semibold"
            >
              {auditablePaths.map((p) => (
                <option key={p} value={p}>
                  {p}
                </option>
              ))}
            </select>
            <span className="px-2.5 py-1 rounded-lg bg-[#1F4D36] text-[#FFF6DE] text-xs font-bold tabular-nums">
              {singlePageAudit.score}/100
            </span>
          </div>
        </div>
        <div className="grid grid-cols-1 md:grid-cols-2 gap-2.5">
          {singlePageAudit.checks.map((chk) => (
            <div
              key={chk.id}
              className="rounded-xl bg-white border border-[#4B2E1A]/10 px-3 py-2.5 flex items-start gap-2.5 text-xs"
            >
              <CheckCircle2
                className={`w-4 h-4 shrink-0 mt-0.5 ${
                  chk.status === 'pass'
                    ? 'text-[#1F4D36]'
                    : chk.status === 'warn'
                    ? 'text-[#E3A21A]'
                    : 'text-[#C7402D]'
                }`}
              />
              <div className="min-w-0">
                <div className="font-bold text-[#1D1B16]">{chk.label}</div>
                <div className="text-[11px] text-[#4B2E1A]/80 truncate" title={chk.detail}>
                  {chk.detail}
                </div>
              </div>
            </div>
          ))}
        </div>
      </div>

      {/* All 14 SEO Skills Matrix */}
      <div className="overflow-x-auto">
        <table className="w-full text-left border-collapse text-xs">
          <thead>
            <tr className="bg-[#FFF6DE] text-[#4B2E1A] uppercase tracking-wider">
              <th className="p-2.5 font-bold">#</th>
              <th className="p-2.5 font-bold">SEO Skill</th>
              <th className="p-2.5 font-bold">Purpose</th>
              <th className="p-2.5 font-bold">Live Implementation</th>
              <th className="p-2.5 font-bold">Status</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-[#4B2E1A]/10">
            {report.pillars.map((pillar) => (
              <tr key={pillar.no} className="hover:bg-[#FFF6DE]/40">
                <td className="p-2.5 font-mono font-bold text-[#4B2E1A]">{pillar.no}.</td>
                <td className="p-2.5 font-bold text-[#1D1B16] whitespace-nowrap">{pillar.skill}</td>
                <td className="p-2.5 text-[#4B2E1A] whitespace-nowrap">{pillar.purpose}</td>
                <td className="p-2.5 text-[#4B2E1A]/90">{pillar.implementation}</td>
                <td className="p-2.5">
                  <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-[#DDEBCB] text-[#1F4D36] font-bold">
                    <CheckCircle2 className="w-3 h-3" /> Active
                  </span>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
};
