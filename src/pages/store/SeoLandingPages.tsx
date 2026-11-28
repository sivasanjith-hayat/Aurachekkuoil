import React from 'react';
import {
  ArrowRight,
  Award,
  CheckCircle2,
  FlaskConical,
  MapPin,
  ShieldCheck,
  ShoppingBag,
  Truck,
  XCircle,
} from 'lucide-react';
import { useStore } from '../../context/StoreContext';
import { formatINR } from '../../shared/businessRules';
import {
  COMPARISON_FAQ_ITEMS,
  OIL_COMPARISON_ROWS,
  PROGRAMMATIC_SEO_PAGES,
  findProgrammaticOilPage,
} from '../../shared/seoProgrammaticData';
import { MADURAI_GOOGLE_MAPS_URL } from '../../shared/seoStructuredData';
import { Button } from '../../components/UI';

/* ==================== COMPETITOR & ALTERNATIVE COMPARISON PAGE (/compare) ==================== */
export const CompareOilsPage: React.FC = () => {
  const { products, addToCart, navigate } = useStore();
  const featuredOils = products.filter((p) => p.categorySlug === 'chekku-oils' && p.status === 'live').slice(0, 3);

  return (
    <div className="max-w-[1160px] mx-auto px-4 md:px-8 py-8 md:py-12 space-y-10">
      {/* Hero */}
      <section className="rounded-[28px] bg-[#1F4D36] text-[#FFF6DE] p-6 md:p-10 space-y-4">
        <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full bg-white/15 text-[#E3A21A] text-xs font-bold">
          <FlaskConical className="w-3.5 h-3.5" /> Lab-Verified Oil Comparison Guide
        </div>
        <h1 className="font-display text-3xl md:text-5xl font-bold leading-tight">
          Wood-Pressed Mara Chekku Oil vs Refined &amp; Steel Expeller Oils
        </h1>
        <p className="text-sm md:text-base text-[#DDEBCB] max-w-3xl leading-relaxed">
          Not all &ldquo;cold-pressed&rdquo; oils are created equal. Compare our traditional Madurai Vagai wooden
          Mara Chekku pressing (below 42°C) against high-heat refined supermarket oils and metal screw expellers across
          temperature, chemical solvents, antioxidants, and NABL lab transparency.
        </p>
        <div className="flex flex-wrap gap-3 pt-2">
          <Button onClick={() => navigate('/shop')}>
            Shop Fresh Chekku Oils <ArrowRight className="w-4 h-4" />
          </Button>
          <Button variant="secondary" onClick={() => navigate('/our-process')}>
            Inspect NABL Lab Reports
          </Button>
        </div>
      </section>

      {/* Side-by-Side Comparison Matrix */}
      <section className="rounded-[24px] bg-white border border-[#4B2E1A]/15 overflow-hidden shadow-sm">
        <div className="p-5 md:p-6 border-b border-[#4B2E1A]/10 flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="font-display text-xl md:text-2xl font-bold text-[#1D1B16]">
              7-Point Purity &amp; Nutrition Benchmark
            </h2>
            <p className="text-xs text-[#4B2E1A]/80 mt-0.5">
              Audited against FSSAI License #12423008001942 &amp; Coimbatore NABL Lab Reports
            </p>
          </div>
          <span className="inline-flex items-center gap-1.5 text-xs font-bold text-[#1F4D36] bg-[#DDEBCB] px-3 py-1.5 rounded-full">
            <ShieldCheck className="w-4 h-4" /> 0% Hexane · 0% Mineral Oil
          </span>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse text-sm">
            <thead>
              <tr className="bg-[#FFF6DE] text-[#4B2E1A] text-xs uppercase tracking-wider">
                <th className="p-4 font-bold">Evaluation Factor</th>
                <th className="p-4 font-bold text-[#1F4D36] bg-[#DDEBCB]/60">Aura Mara Chekku (Wood-Pressed)</th>
                <th className="p-4 font-bold">Steel Expeller Oil</th>
                <th className="p-4 font-bold">Refined Supermarket Oil</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#4B2E1A]/10">
              {OIL_COMPARISON_ROWS.map((row) => (
                <tr key={row.criterion} className="hover:bg-[#FFF6DE]/40">
                  <td className="p-4 font-bold text-[#1D1B16]">{row.criterion}</td>
                  <td className="p-4 bg-[#DDEBCB]/20 font-semibold text-[#1F4D36]">
                    <span className="inline-flex items-start gap-2">
                      <CheckCircle2 className="w-4 h-4 shrink-0 mt-0.5 text-[#1F4D36]" />
                      <span>{row.auraChekku}</span>
                    </span>
                  </td>
                  <td className="p-4 text-[#4B2E1A]">{row.steelExpeller}</td>
                  <td className="p-4 text-[#4B2E1A]/80">
                    <span className="inline-flex items-start gap-2">
                      <XCircle className="w-4 h-4 shrink-0 mt-0.5 text-[#C7402D]" />
                      <span>{row.refinedOil}</span>
                    </span>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>

      {/* Featured Chekku Oils */}
      {featuredOils.length > 0 && (
        <section className="space-y-4">
          <h2 className="font-display text-2xl font-bold text-[#1D1B16]">Switch Your Kitchen to Pure Wood-Pressed Oils</h2>
          <div className="grid grid-cols-1 md:grid-cols-3 gap-5">
            {featuredOils.map((prod) => {
              const v = prod.variants.find((vr) => vr.isActive) || prod.variants[0];
              if (!v) return null;
              return (
                <article
                  key={prod.id}
                  className="rounded-[24px] bg-white border border-[#4B2E1A]/15 p-4 flex flex-col justify-between gap-4"
                >
                  <div className="space-y-3">
                    {prod.images[0] && (
                      <img
                        src={prod.images[0]}
                        alt={`${prod.nameEn} pressed fresh at Aura Chekku Oil Mill Madurai`}
                        loading="lazy"
                        width={400}
                        height={300}
                        className="w-full h-44 object-cover rounded-2xl bg-[#FFF6DE]"
                      />
                    )}
                    <div>
                      <h3 className="font-display text-lg font-bold text-[#1D1B16]">{prod.nameEn}</h3>
                      <p className="text-xs text-[#4B2E1A]/80 mt-1 line-clamp-2">{prod.descriptionEn}</p>
                    </div>
                  </div>
                  <div className="flex items-center justify-between pt-2 border-t border-[#4B2E1A]/10">
                    <div>
                      <span className="font-display text-lg font-bold text-[#1F4D36]">{formatINR(v.pricePaise)}</span>
                      <span className="text-xs text-[#4B2E1A]/70 ml-1">/ {v.sizeLabel}</span>
                    </div>
                    <Button size="sm" onClick={() => addToCart(prod.id, v.id, 1)}>
                      <ShoppingBag className="w-3.5 h-3.5" /> Add
                    </Button>
                  </div>
                </article>
              );
            })}
          </div>
        </section>
      )}

      {/* Comparison FAQs (E-E-A-T + GEO Citation-Ready) */}
      <section className="rounded-[24px] bg-white border border-[#4B2E1A]/15 p-6 md:p-8 space-y-4">
        <h2 className="font-display text-2xl font-bold text-[#1D1B16]">Frequently Asked Comparison Questions</h2>
        <div className="space-y-3">
          {COMPARISON_FAQ_ITEMS.map((item) => (
            <div key={item.q} className="rounded-2xl bg-[#FFF6DE]/60 border border-[#4B2E1A]/10 p-4">
              <h3 className="font-bold text-sm text-[#1D1B16]">{item.q}</h3>
              <p className="text-xs md:text-sm text-[#4B2E1A] mt-1.5 leading-relaxed">{item.a}</p>
            </div>
          ))}
        </div>
      </section>
    </div>
  );
};

/* ==================== PROGRAMMATIC LOCAL SEO PAGE (/oils/:slug) ==================== */
export const ProgrammaticOilLandingPage: React.FC<{ slug: string }> = ({ slug }) => {
  const { products, addToCart, navigate } = useStore();
  const page = findProgrammaticOilPage(slug) || PROGRAMMATIC_SEO_PAGES[0];

  const matchedProducts = products.filter((p) => {
    if (p.status !== 'live') return false;
    if (page.productSlug && p.slug === page.productSlug) return true;
    if (page.oilKey === 'all') return p.categorySlug === 'chekku-oils';
    return p.categorySlug === 'chekku-oils';
  });

  return (
    <div className="max-w-[1160px] mx-auto px-4 md:px-8 py-8 md:py-12 space-y-10">
      {/* Breadcrumb */}
      <nav aria-label="Breadcrumb" className="text-xs text-[#4B2E1A]/80 flex items-center gap-2">
        <button type="button" onClick={() => navigate('/')} className="hover:underline cursor-pointer">
          Home
        </button>
        <span>/</span>
        <button type="button" onClick={() => navigate('/shop')} className="hover:underline cursor-pointer">
          Shop Oils
        </button>
        <span>/</span>
        <span className="font-bold text-[#1D1B16]">{page.city} Delivery</span>
      </nav>

      {/* Hero */}
      <section className="rounded-[28px] bg-[#1F4D36] text-[#FFF6DE] p-6 md:p-10 space-y-4">
        <div className="flex flex-wrap items-center gap-2">
          <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-white/15 text-[#E3A21A] text-xs font-bold">
            <MapPin className="w-3.5 h-3.5" /> {page.city}, {page.state}
          </span>
          <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-white/10 text-[#DDEBCB] text-xs font-semibold">
            <Truck className="w-3.5 h-3.5" /> {page.deliveryEta}
          </span>
        </div>
        <h1 className="font-display text-3xl md:text-5xl font-bold leading-tight">{page.h1}</h1>
        <p className="text-sm md:text-base text-[#DDEBCB] max-w-3xl leading-relaxed">{page.highlightBenefit}</p>
        <div className="flex flex-wrap gap-3 pt-2">
          <Button onClick={() => navigate('/shop')}>
            Order Fresh Batch Now <ArrowRight className="w-4 h-4" />
          </Button>
          <Button variant="secondary" onClick={() => navigate('/compare')}>
            Compare Chekku vs Refined
          </Button>
          <a
            href={MADURAI_GOOGLE_MAPS_URL}
            target="_blank"
            rel="noopener noreferrer"
            className="inline-flex items-center gap-1.5 px-4 py-2 rounded-full bg-white/15 text-[#FFF6DE] text-xs font-bold hover:bg-white/25"
          >
            <MapPin className="w-3.5 h-3.5" /> Madurai Mill on Google Maps
          </a>
        </div>
      </section>

      {/* Local SEO Proof & E-E-A-T Trust Strip */}
      <section className="grid grid-cols-1 md:grid-cols-3 gap-4">
        <div className="rounded-[22px] bg-white p-5 border border-[#4B2E1A]/15 space-y-2">
          <Truck className="w-5 h-5 text-[#1F4D36]" />
          <h2 className="font-display text-base font-bold">Areas Served in {page.city}</h2>
          <p className="text-xs text-[#4B2E1A] leading-relaxed">{page.localAreas.join(' · ')}</p>
        </div>
        <div className="rounded-[22px] bg-white p-5 border border-[#4B2E1A]/15 space-y-2">
          <Award className="w-5 h-5 text-[#E3A21A]" />
          <h2 className="font-display text-base font-bold">Ideal Kitchen Uses</h2>
          <ul className="text-xs text-[#4B2E1A] space-y-1">
            {page.cookingUses.map((use) => (
              <li key={use} className="flex items-start gap-1.5">
                <CheckCircle2 className="w-3.5 h-3.5 text-[#1F4D36] shrink-0 mt-0.5" />
                <span>{use}</span>
              </li>
            ))}
          </ul>
        </div>
        <div className="rounded-[22px] bg-white p-5 border border-[#4B2E1A]/15 space-y-2">
          <ShieldCheck className="w-5 h-5 text-[#1F4D36]" />
          <h2 className="font-display text-base font-bold">Direct Madurai Mill Credentials</h2>
          <p className="text-xs text-[#4B2E1A] leading-relaxed">
            85, E Masi St, Kamarajar Salai, Madurai 625001 · FSSAI #12423008001942 · GSTIN 33AABCA9842F1Z5 · NABL Lab
            Tested every batch.
          </p>
        </div>
      </section>

      {/* Live Orderable Products */}
      <section className="space-y-4">
        <h2 className="font-display text-2xl font-bold text-[#1D1B16]">
          Fresh Wood-Pressed Oils Available for {page.city} Delivery
        </h2>
        <div className="grid grid-cols-1 md:grid-cols-3 gap-5">
          {matchedProducts.slice(0, 3).map((prod) => {
            const v = prod.variants.find((vr) => vr.isActive) || prod.variants[0];
            if (!v) return null;
            return (
              <article
                key={prod.id}
                className="rounded-[24px] bg-white border border-[#4B2E1A]/15 p-4 flex flex-col justify-between gap-4"
              >
                <div className="space-y-3">
                  {prod.images[0] && (
                    <img
                      src={prod.images[0]}
                      alt={`${prod.nameEn} delivered to ${page.city} from Aura Chekku Oil Mill`}
                      loading="lazy"
                      width={400}
                      height={300}
                      className="w-full h-44 object-cover rounded-2xl bg-[#FFF6DE]"
                    />
                  )}
                  <div>
                    <button
                      type="button"
                      onClick={() => navigate(`/product/${prod.slug}`)}
                      className="font-display text-lg font-bold text-[#1D1B16] hover:text-[#1F4D36] text-left cursor-pointer"
                    >
                      {prod.nameEn}
                    </button>
                    <p className="text-xs text-[#4B2E1A]/80 mt-1 line-clamp-2">{prod.descriptionEn}</p>
                  </div>
                </div>
                <div className="flex items-center justify-between pt-2 border-t border-[#4B2E1A]/10">
                  <div>
                    <span className="font-display text-lg font-bold text-[#1F4D36]">{formatINR(v.pricePaise)}</span>
                    <span className="text-xs text-[#4B2E1A]/70 ml-1">/ {v.sizeLabel}</span>
                  </div>
                  <Button size="sm" onClick={() => addToCart(prod.id, v.id, 1)}>
                    <ShoppingBag className="w-3.5 h-3.5" /> Add to Cart
                  </Button>
                </div>
              </article>
            );
          })}
        </div>
      </section>

      {/* City FAQs */}
      <section className="rounded-[24px] bg-white border border-[#4B2E1A]/15 p-6 space-y-3">
        <h2 className="font-display text-xl font-bold text-[#1D1B16]">{page.city} Ordering &amp; Purity FAQs</h2>
        {page.faq.map((f) => (
          <div key={f.q} className="rounded-2xl bg-[#FFF6DE]/60 border border-[#4B2E1A]/10 p-4">
            <h3 className="font-bold text-sm text-[#1D1B16]">{f.q}</h3>
            <p className="text-xs md:text-sm text-[#4B2E1A] mt-1 leading-relaxed">{f.a}</p>
          </div>
        ))}
      </section>

      {/* Internal Linking Hub Across All Programmatic City Pages */}
      <section className="rounded-[24px] bg-[#FFF6DE] border border-[#4B2E1A]/15 p-6 space-y-3">
        <h2 className="font-display text-lg font-bold text-[#1D1B16]">Explore Other South India Delivery Hubs</h2>
        <div className="flex flex-wrap gap-2">
          {PROGRAMMATIC_SEO_PAGES.map((other) => (
            <button
              key={other.slug}
              type="button"
              onClick={() => navigate(`/oils/${other.slug}`)}
              className={`px-3 py-1.5 rounded-full text-xs font-bold transition cursor-pointer ${
                other.slug === page.slug
                  ? 'bg-[#1F4D36] text-[#FFF6DE]'
                  : 'bg-white text-[#4B2E1A] border border-[#4B2E1A]/20 hover:border-[#1F4D36]'
              }`}
            >
              {other.city} · {other.oilKey === 'all' ? 'All Chekku Oils' : `${other.oilKey[0].toUpperCase()}${other.oilKey.slice(1)} Oil`}
            </button>
          ))}
        </div>
      </section>
    </div>
  );
};
