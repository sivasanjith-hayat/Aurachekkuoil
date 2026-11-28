import React, { useMemo, useState } from 'react';
import {
  ArrowRight,
  ChevronDown,
  MessageCircle,
  RotateCcw,
  Search,
  X,
} from 'lucide-react';
import { useStore } from '../context/StoreContext';
import {
  HOME_FAQ_CATEGORIES,
  HOME_FAQ_ITEMS,
  countHomeFaqsByCategory,
  filterHomeFaqs,
  type HomeFaqCategory,
} from '../shared/homeFaqData';
import { DripUnderline } from './SignatureAnimations';

export const HomeFaqSection: React.FC = () => {
  const { lang, settings, navigate } = useStore();
  const [activeCategory, setActiveCategory] = useState<HomeFaqCategory>('all');
  const [searchQuery, setSearchQuery] = useState('');
  const [openFaqId, setOpenFaqId] = useState<string | null>(HOME_FAQ_ITEMS[0]?.id || null);

  const categoryCounts = useMemo(() => countHomeFaqsByCategory(HOME_FAQ_ITEMS), []);

  const filteredItems = useMemo(
    () => filterHomeFaqs(HOME_FAQ_ITEMS, activeCategory, searchQuery, lang),
    [activeCategory, searchQuery, lang]
  );

  // Keep an open item visible when filters narrow the list
  const effectiveOpenId = useMemo(() => {
    if (!openFaqId) return null;
    if (filteredItems.some((item) => item.id === openFaqId)) return openFaqId;
    return filteredItems[0]?.id ?? null;
  }, [filteredItems, openFaqId]);

  const handleCategoryChange = (category: HomeFaqCategory) => {
    setActiveCategory(category);
    const nextMatches = filterHomeFaqs(HOME_FAQ_ITEMS, category, searchQuery, lang);
    setOpenFaqId(nextMatches[0]?.id ?? null);
  };

  const handleResetFilters = () => {
    setActiveCategory('all');
    setSearchQuery('');
    setOpenFaqId(HOME_FAQ_ITEMS[0]?.id ?? null);
  };

  const waDigits = (settings?.supportWhatsapp || '+919943517648').replace(/\D/g, '');
  const isFiltered = activeCategory !== 'all' || searchQuery.trim().length > 0;

  return (
    <section
      id="faq"
      data-testid="home-faq-section"
      aria-labelledby="home-faq-heading"
      className="py-12 md:py-16 px-4 md:px-8 max-w-[1280px] mx-auto"
    >
      <div className="rounded-[28px] bg-white border-2 border-[#1D1B16] shadow-[6px_6px_0_#1D1B16] p-6 md:p-10">
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 lg:gap-10 items-start">
          {/* Left Editorial Summary & Live Filter Column */}
          <div className="lg:col-span-4 space-y-5">
            <div className="space-y-2">
              <p className="text-xs font-semibold uppercase tracking-[0.14em] text-[#1F4D36]">
                {lang === 'ta'
                  ? 'மரச்செக்கு வழிகாட்டி · மதுரை ஆலை'
                  : 'Cold-Pressed Oil Guide · Madurai Mill'}
              </p>
              <h2
                id="home-faq-heading"
                className="font-display text-3xl md:text-4xl font-bold text-[#1D1B16] leading-tight"
              >
                {lang === 'ta'
                  ? 'அடிக்கடி கேட்கப்படும் கேள்விகள்'
                  : 'Frequently Asked Questions'}
              </h2>
              <DripUnderline className="mt-1" />
              <p className="text-sm text-[#4B2E1A]/85 leading-relaxed pt-1">
                {lang === 'ta'
                  ? 'குளிர் ஆட்டல் நன்மைகள், எங்கள் 14 RPM வாகை மரச்செக்கு செய்முறை, ஆய்வக பரிசோதனை மற்றும் நேரடி ஆர்டர் குறித்த முழுமையான பதில்கள்.'
                  : 'Honest answers about cold-pressed oil nutrition, our 14 RPM Vaagai wooden Mara Chekku process, NABL purity checks, and direct Madurai delivery.'}
              </p>
            </div>

            {/* Instant Keyword Filter */}
            <div className="space-y-1.5">
              <label
                htmlFor="home-faq-search-input"
                className="block text-xs font-semibold text-[#1D1B16]"
              >
                {lang === 'ta' ? 'கேள்விகளைத் தேடுங்கள்' : 'Search questions or topics'}
              </label>
              <div className="relative">
                <Search
                  className="w-4 h-4 text-[#4B2E1A]/60 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none"
                  aria-hidden="true"
                />
                <input
                  id="home-faq-search-input"
                  data-testid="home-faq-search"
                  type="search"
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  placeholder={
                    lang === 'ta'
                      ? 'எ.கா. வெப்பநிலை, கருப்பட்டி, ஆய்வகம்...'
                      : 'e.g. temperature, karupatti, lab test...'
                  }
                  className="w-full min-h-[44px] pl-10 pr-10 rounded-xl bg-[#FFF6DE]/75 border border-[#4B2E1A]/25 text-sm text-[#1D1B16] placeholder:text-[#4B2E1A]/55 focus:outline-none focus:ring-2 focus:ring-[#1F4D36] focus:border-[#1F4D36]"
                />
                {searchQuery && (
                  <button
                    type="button"
                    onClick={() => setSearchQuery('')}
                    aria-label={lang === 'ta' ? 'தேடலை அழி' : 'Clear search'}
                    className="absolute right-2.5 top-1/2 -translate-y-1/2 p-1 text-[#4B2E1A]/70 hover:text-[#1D1B16] cursor-pointer"
                  >
                    <X className="w-4 h-4" />
                  </button>
                )}
              </div>
              <p
                className="text-xs text-[#4B2E1A]/75 tabular-nums"
                aria-live="polite"
              >
                {lang === 'ta'
                  ? `${HOME_FAQ_ITEMS.length}-இல் ${filteredItems.length} பதில்கள் காட்டப்படுகின்றன`
                  : `Showing ${filteredItems.length} of ${HOME_FAQ_ITEMS.length} answers`}
              </p>
            </div>

            {/* Direct Mill Support Strip */}
            <div className="rounded-2xl bg-[#FFF6DE] border border-[#4B2E1A]/15 p-4 space-y-2.5">
              <p className="text-xs font-bold text-[#1D1B16]">
                {lang === 'ta'
                  ? 'வேறு கேள்வி உள்ளதா?'
                  : 'Have a specific oil or batch question?'}
              </p>
              <p className="text-xs text-[#4B2E1A]/80 leading-relaxed">
                {lang === 'ta'
                  ? 'எங்கள் மதுரை ஆலை குழுவுடன் நேரடியாக வாட்ஸ்அப்பில் பேசுங்கள்.'
                  : 'Speak directly with our Madurai East Masi Street mill team for batch dates or cooking guidance.'}
              </p>
              <div className="flex flex-wrap items-center gap-3 pt-0.5">
                <a
                  href={`https://wa.me/${waDigits}?text=${encodeURIComponent(
                    'Vanakkam Aura Chekku Oil Mill, I have a question about your cold-pressed oils.'
                  )}`}
                  target="_blank"
                  rel="noreferrer"
                  className="inline-flex items-center gap-1.5 text-xs font-bold text-[#1F4D36] hover:underline"
                >
                  <MessageCircle className="w-3.5 h-3.5" aria-hidden="true" />
                  {lang === 'ta' ? 'வாட்ஸ்அப்பில் கேளுங்கள்' : 'Ask Mill Desk on WhatsApp'}
                </a>
                <button
                  type="button"
                  onClick={() => navigate('/our-process')}
                  className="inline-flex items-center gap-1 text-xs font-semibold text-[#4B2E1A] hover:text-[#1D1B16] hover:underline cursor-pointer"
                >
                  {lang === 'ta' ? 'செய்முறை காண்க' : 'See Chekku Process'}
                  <ArrowRight className="w-3.5 h-3.5" aria-hidden="true" />
                </button>
              </div>
            </div>
          </div>

          {/* Right Category Filter Tabs + Dynamic Accordion List */}
          <div className="lg:col-span-8 space-y-5">
            {/* Category Filter Buttons */}
            <div
              role="group"
              aria-label={lang === 'ta' ? 'கேள்வி பிரிவுகள்' : 'FAQ categories'}
              className="flex flex-wrap gap-2"
            >
              {HOME_FAQ_CATEGORIES.map((cat) => {
                const isActive = activeCategory === cat.id;
                const count = categoryCounts[cat.id];
                return (
                  <button
                    key={cat.id}
                    type="button"
                    aria-pressed={isActive}
                    onClick={() => handleCategoryChange(cat.id)}
                    className={`min-h-[38px] px-3.5 py-1.5 rounded-xl text-xs font-semibold border transition-colors cursor-pointer focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#1F4D36] ${
                      isActive
                        ? 'bg-[#1F4D36] text-[#FFF6DE] border-[#1F4D36]'
                        : 'bg-[#FFF6DE]/70 text-[#1D1B16] border-[#4B2E1A]/20 hover:bg-[#F2E2B8]'
                    }`}
                  >
                    <span>{lang === 'ta' ? cat.labelTa : cat.labelEn}</span>{' '}
                    <span
                      className={`ml-1 font-mono text-[11px] tabular-nums ${
                        isActive ? 'text-[#E3A21A]' : 'text-[#4B2E1A]/70'
                      }`}
                    >
                      {count}
                    </span>
                  </button>
                );
              })}
            </div>

            {/* Accordion List or Empty State */}
            {filteredItems.length === 0 ? (
              <div
                data-testid="home-faq-empty"
                className="rounded-2xl bg-[#FFF6DE]/70 border border-[#4B2E1A]/15 p-8 text-center space-y-3"
              >
                <p className="font-display text-lg font-bold text-[#1D1B16]">
                  {lang === 'ta'
                    ? 'பொருத்தமான கேள்விகள் எதுவும் இல்லை'
                    : 'No matching questions found'}
                </p>
                <p className="text-xs text-[#4B2E1A]/80 max-w-md mx-auto">
                  {lang === 'ta'
                    ? 'வேறு சொல்லை முயற்சிக்கவும் அல்லது அனைத்து கேள்விகளையும் காண வடிப்பான்களை மீட்டமைக்கவும்.'
                    : 'Try a broader keyword like "groundnut", "temperature", or "lab", or reset filters to view all answers.'}
                </p>
                {isFiltered && (
                  <button
                    type="button"
                    onClick={handleResetFilters}
                    className="inline-flex items-center gap-1.5 min-h-[40px] px-4 rounded-xl bg-[#1F4D36] text-[#FFF6DE] text-xs font-semibold hover:bg-[#163827] cursor-pointer"
                  >
                    <RotateCcw className="w-3.5 h-3.5" aria-hidden="true" />
                    {lang === 'ta' ? 'அனைத்தையும் காட்டு' : 'Reset filters'}
                  </button>
                )}
              </div>
            ) : (
              <div className="divide-y divide-[#4B2E1A]/15 border-y border-[#4B2E1A]/15">
                {filteredItems.map((item, idx) => {
                  const isOpen = effectiveOpenId === item.id;
                  const panelId = `home-faq-panel-${item.id}`;
                  const buttonId = `home-faq-btn-${item.id}`;
                  const question = lang === 'ta' ? item.questionTa : item.questionEn;
                  const answer = lang === 'ta' ? item.answerTa : item.answerEn;
                  const highlights = lang === 'ta' ? item.highlightsTa : item.highlightsEn;

                  return (
                    <div key={item.id} className="py-1">
                      <h3 className="m-0">
                        <button
                          id={buttonId}
                          type="button"
                          aria-expanded={isOpen}
                          aria-controls={panelId}
                          onClick={() => setOpenFaqId(isOpen ? null : item.id)}
                          className="w-full py-4 px-2 flex items-start justify-between gap-4 text-left group cursor-pointer rounded-xl focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#1F4D36]"
                        >
                          <div className="flex items-start gap-3.5 min-w-0">
                            <span className="font-mono text-xs font-bold text-[#1F4D36] tabular-nums pt-0.5 shrink-0">
                              {String(idx + 1).padStart(2, '0')}
                            </span>
                            <span className="font-display text-base md:text-lg font-bold text-[#1D1B16] group-hover:text-[#1F4D36] transition-colors">
                              {question}
                            </span>
                          </div>
                          <ChevronDown
                            className={`w-5 h-5 text-[#4B2E1A] shrink-0 mt-0.5 transition-transform duration-200 ${
                              isOpen ? 'rotate-180 text-[#1F4D36]' : ''
                            }`}
                            aria-hidden="true"
                          />
                        </button>
                      </h3>

                      {isOpen && (
                        <div
                          id={panelId}
                          role="region"
                          aria-labelledby={buttonId}
                          className="pb-5 pl-9 pr-3 space-y-3"
                        >
                          <p className="text-sm text-[#4B2E1A] leading-relaxed">
                            {answer}
                          </p>

                          <div className="text-xs font-medium text-[#1F4D36] flex flex-wrap items-center gap-x-2 gap-y-1">
                            {highlights.map((hl, hIdx) => (
                              <React.Fragment key={hl}>
                                {hIdx > 0 && (
                                  <span aria-hidden="true" className="text-[#4B2E1A]/40">
                                    ·
                                  </span>
                                )}
                                <span>{hl}</span>
                              </React.Fragment>
                            ))}
                          </div>

                          {item.relatedLink && (
                            <div className="pt-0.5">
                              <button
                                type="button"
                                onClick={() => navigate(item.relatedLink!.href)}
                                className="inline-flex items-center gap-1.5 text-xs font-bold text-[#1F4D36] hover:underline cursor-pointer"
                              >
                                {lang === 'ta'
                                  ? item.relatedLink.labelTa
                                  : item.relatedLink.labelEn}
                                <ArrowRight className="w-3.5 h-3.5" aria-hidden="true" />
                              </button>
                            </div>
                          )}
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        </div>
      </div>
    </section>
  );
};
