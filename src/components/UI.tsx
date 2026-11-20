import React, { useEffect, useState } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import { Check, Eye, Heart, Minus, Plus, Star, Volume2, X } from 'lucide-react';
import { formatINR, getVariantImage } from '../shared/businessRules';
import type { BlogPost, Language, Product, ProductBadge, ProductVariant, Review } from '../shared/types';
import {
  MOTION_TOKENS,
  drawerLeftVariants,
  drawerRightVariants,
  modalVariants,
  shakeAnimation,
  sheetVariants,
  useReducedMotionSetting,
} from '../design-system/motion';
import { OilDropMascot } from './Mascot';

/* ==================== BUTTON ==================== */
interface ButtonProps extends React.ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: 'primary' | 'secondary' | 'ghost' | 'danger' | 'forest';
  size?: 'sm' | 'md' | 'lg';
  loading?: boolean;
}

export const Button: React.FC<ButtonProps> = ({
  variant = 'primary',
  size = 'md',
  loading = false,
  className = '',
  children,
  disabled,
  ...rest
}) => {
  const base =
    'inline-flex items-center justify-center gap-1.5 sm:gap-2 rounded-full font-semibold transition-all duration-150 focus-visible:outline-none focus-visible:ring-3 focus-visible:ring-[#E3A21A] focus-visible:ring-offset-2 focus-visible:ring-offset-[#FFF6DE] disabled:opacity-50 disabled:cursor-not-allowed max-w-full text-center leading-tight shrink-0 cursor-pointer select-none active:scale-[0.97]';
  const sizes = {
    sm: 'min-h-[38px] sm:min-h-[40px] px-3.5 sm:px-4 py-1.5 sm:py-2 text-xs',
    md: 'min-h-[42px] sm:min-h-[44px] px-4 sm:px-5 py-2 sm:py-2.5 text-xs sm:text-sm',
    lg: 'min-h-[46px] sm:min-h-[50px] px-4 sm:px-7 py-2.5 sm:py-3 text-sm sm:text-base',
  };
  const variants = {
    primary: 'bg-[#E3A21A] text-[#1D1B16] hover:bg-[#f0b128] hover:-translate-y-0.5 border-2 border-[#1D1B16] shadow-[3px_3px_0px_#1D1B16] active:shadow-[1px_1px_0px_#1D1B16]',
    secondary: 'bg-[#F2E2B8] text-[#1D1B16] hover:bg-[#ead49c] border-2 border-[#1D1B16] shadow-[2px_2px_0px_#1D1B16]',
    forest: 'bg-[#1F4D36] text-[#FFF6DE] hover:bg-[#163a28] hover:-translate-y-0.5 border-2 border-[#1D1B16] shadow-[3px_3px_0px_#1D1B16]',
    ghost: 'bg-white/75 text-[#1D1B16] hover:bg-[#F2E2B8] border-2 border-[#1D1B16]/25',
    danger: 'bg-[#C7402D] text-[#FFF6DE] hover:bg-[#aa3322] border-2 border-[#1D1B16] shadow-[3px_3px_0px_#1D1B16]',
  };

  return (
    <button
      disabled={disabled || loading}
      className={`${base} ${sizes[size]} ${variants[variant]} ${className}`}
      {...rest}
    >
      {loading ? (
        <span className="inline-flex items-center gap-1" aria-label="Loading">
          <span className="w-1.5 h-1.5 rounded-full bg-current animate-bounce" style={{ animationDelay: '0ms' }} />
          <span className="w-1.5 h-1.5 rounded-full bg-current animate-bounce" style={{ animationDelay: '120ms' }} />
          <span className="w-1.5 h-1.5 rounded-full bg-current animate-bounce" style={{ animationDelay: '240ms' }} />
        </span>
      ) : (
        children
      )}
    </button>
  );
};

/* ==================== CHIP ==================== */
export const Chip: React.FC<{
  active?: boolean;
  onClick?: () => void;
  children: React.ReactNode;
  className?: string;
}> = ({ active, onClick, children, className = '' }) => (
  <button
    type="button"
    onClick={onClick}
    className={`min-h-[38px] sm:min-h-[44px] px-3 sm:px-4 py-1.5 sm:py-2 rounded-full text-xs sm:text-sm font-medium transition-all duration-150 whitespace-nowrap shrink-0 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#E3A21A] ${
      active
        ? 'bg-[#1F4D36] text-[#FFF6DE] shadow-sm'
        : 'bg-white text-[#1D1B16] border border-[#4B2E1A]/20 hover:bg-[#F2E2B8]/60'
    } ${className}`}
  >
    {children}
  </button>
);

/* ==================== BADGE ==================== */
export const Badge: React.FC<{
  kind: ProductBadge;
  lang: Language;
  className?: string;
}> = ({ kind, lang, className = '' }) => {
  const labels: Record<ProductBadge, { en: string; ta: string; style: string; heart?: boolean }> = {
    best_seller: { en: 'Best seller', ta: 'அதிகம் விற்பனை', style: 'bg-[#E3A21A] text-[#1D1B16] sticker-badge', heart: true },
    new: { en: 'New batch', ta: 'புதிய ஆட்டல்', style: 'bg-[#DDEBCB] text-[#1F4D36] border border-[#1F4D36]/30' },
    offer: { en: 'Offer', ta: 'சலுகை', style: 'bg-[#C7402D] text-[#FFF6DE]' },
    few_left: { en: 'Few left', ta: 'சில மட்டுமே', style: 'bg-[#C7402D] text-[#FFF6DE]' },
    cold_pressed: { en: 'Cold pressed', ta: 'மரச்செக்கு', style: 'bg-[#1F4D36] text-[#FFF6DE]' },
  };
  const cfg = labels[kind];
  return (
    <span className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-xs font-semibold tracking-tight ${cfg.style} ${className}`}>
      {cfg.heart && <Heart className="w-3 h-3 fill-[#C7402D] text-[#C7402D]" aria-hidden="true" />}
      {lang === 'ta' ? cfg.ta : cfg.en}
    </span>
  );
};

/* ==================== INPUT ==================== */
interface InputProps extends React.InputHTMLAttributes<HTMLInputElement> {
  label: string;
  error?: string;
}

export const Input: React.FC<InputProps> = ({ label, error, id, className = '', ...rest }) => {
  const inputId = id || `input-${label.toLowerCase().replace(/\s+/g, '-')}`;
  return (
    <div className={`flex flex-col gap-1.5 ${className}`}>
      <label htmlFor={inputId} className="text-xs font-semibold text-[#4B2E1A]">
        {label}
      </label>
      <motion.input
        id={inputId}
        animate={error ? shakeAnimation : undefined}
        className={`min-h-[44px] w-full rounded-2xl bg-white px-4 py-2.5 text-sm text-[#1D1B16] border transition-colors focus:outline-none focus:ring-2 ${
          error
            ? 'border-[#C7402D] focus:ring-[#C7402D]/40'
            : 'border-[#4B2E1A]/25 focus:border-[#E3A21A] focus:ring-[#E3A21A]/40'
        }`}
        {...(rest as Record<string, unknown>)}
      />
      {error && (
        <p role="alert" className="text-xs font-medium text-[#C7402D]">
          {error}
        </p>
      )}
    </div>
  );
};

/* ==================== SELECT ==================== */
interface SelectProps extends React.SelectHTMLAttributes<HTMLSelectElement> {
  label: string;
  options: Array<{ value: string; label: string }>;
}

export const Select: React.FC<SelectProps> = ({ label, options, id, className = '', ...rest }) => {
  const selectId = id || `select-${label.toLowerCase().replace(/\s+/g, '-')}`;
  return (
    <div className={`flex flex-col gap-1.5 ${className}`}>
      <label htmlFor={selectId} className="text-xs font-semibold text-[#4B2E1A]">
        {label}
      </label>
      <select
        id={selectId}
        className="min-h-[44px] w-full rounded-2xl bg-white px-4 py-2.5 text-sm text-[#1D1B16] border border-[#4B2E1A]/25 focus:outline-none focus:border-[#E3A21A] focus:ring-2 focus:ring-[#E3A21A]/40"
        {...rest}
      >
        {options.map((o) => (
          <option key={o.value} value={o.value}>
            {o.label}
          </option>
        ))}
      </select>
    </div>
  );
};

/* ==================== QUANTITY STEPPER ==================== */
export const QuantityStepper: React.FC<{
  qty: number;
  maxStock: number;
  onChange: (nextQty: number) => void;
  compact?: boolean;
}> = ({ qty, maxStock, onChange, compact = false }) => {
  const [limitHit, setLimitHit] = useState(false);

  const handleInc = () => {
    if (qty >= maxStock) {
      setLimitHit(true);
      setTimeout(() => setLimitHit(false), 1400);
      return;
    }
    onChange(qty + 1);
  };

  return (
    <div className={`inline-flex flex-col items-center gap-1 ${compact ? 'w-full sm:w-auto' : ''}`}>
      <motion.div
        animate={limitHit ? shakeAnimation : undefined}
        className={`inline-flex items-center justify-between sm:justify-center rounded-full border border-[#4B2E1A]/25 bg-[#FFF6DE] ${compact ? 'h-[36px] sm:h-[40px] px-1 w-full sm:w-auto' : 'h-[44px] px-1.5'}`}
      >
        <button
          type="button"
          onClick={() => onChange(qty - 1)}
          aria-label="Decrease quantity"
          className="w-8 h-8 sm:w-9 sm:h-9 rounded-full flex items-center justify-center hover:bg-[#F2E2B8] text-[#1D1B16] cursor-pointer"
        >
          <Minus className="w-3.5 h-3.5 sm:w-4 sm:h-4" />
        </button>
        <span className="w-7 sm:w-8 text-center text-xs sm:text-sm font-bold tabular-nums text-[#1D1B16]">{qty}</span>
        <button
          type="button"
          onClick={handleInc}
          aria-label="Increase quantity"
          className="w-8 h-8 sm:w-9 sm:h-9 rounded-full flex items-center justify-center hover:bg-[#F2E2B8] text-[#1D1B16] cursor-pointer"
        >
          <Plus className="w-3.5 h-3.5 sm:w-4 sm:h-4" />
        </button>
      </motion.div>
      {limitHit && <span className="text-[11px] font-semibold text-[#C7402D]">Only {maxStock} left</span>}
    </div>
  );
};

/* ==================== SIZE SELECTOR ==================== */
export const SizeSelector: React.FC<{
  variants: ProductVariant[];
  selectedId: string;
  onSelect: (variantId: string) => void;
  compact?: boolean;
}> = ({ variants, selectedId, onSelect, compact = false }) => (
  <div className="flex flex-wrap gap-1.5 sm:gap-2">
    {variants
      .filter((v) => v.isActive)
      .map((v) => {
        const active = v.id === selectedId;
        const available = v.onHand - v.reserved;
        const perLitrePaise = Math.round((v.pricePaise * 1000) / v.volumeMl);
        return (
          <button
            key={v.id}
            type="button"
            disabled={available <= 0}
            onClick={() => onSelect(v.id)}
            className={`rounded-xl sm:rounded-2xl border text-left transition-all cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#E3A21A] ${
              compact
                ? 'min-h-[30px] sm:min-h-[36px] px-2 sm:px-2.5 py-0.5 sm:py-1 text-[11px] sm:text-xs'
                : 'min-h-[48px] sm:min-h-[52px] px-3 sm:px-3.5 py-1.5 sm:py-2 text-xs sm:text-sm'
            } ${
              active
                ? 'bg-[#1F4D36] text-[#FFF6DE] border-[#1F4D36] shadow-sm'
                : available <= 0
                  ? 'bg-neutral-100 text-neutral-400 border-neutral-200 line-through cursor-not-allowed'
                  : 'bg-white text-[#1D1B16] border-[#4B2E1A]/25 hover:border-[#E3A21A]'
            }`}
          >
            <div className="font-semibold leading-tight">{v.sizeLabel}</div>
            {!compact && (
              <div className={`text-[10px] sm:text-[11px] tabular-nums ${active ? 'text-[#DDEBCB]' : 'text-[#4B2E1A]/75'}`}>
                {formatINR(v.pricePaise)} · {formatINR(perLitrePaise)}/{/\bg\b/i.test(v.sizeLabel) ? 'kg' : 'L'}
              </div>
            )}
          </button>
        );
      })}
  </div>
);

/* ==================== PRODUCT CARD ==================== */
export const ProductCard: React.FC<{
  product: Product;
  lang: Language;
  cartQty: number;
  wishlisted: boolean;
  preferredSize?: string;
  onSelectVariant?: (variantId: string) => void;
  onAddToCart: (variantId: string, rect?: DOMRect) => void;
  onUpdateQty: (variantId: string, qty: number) => void;
  onToggleWishlist: () => void;
  onQuickView: () => void;
  onNavigate: () => void;
}> = ({
  product,
  lang,
  cartQty,
  wishlisted,
  preferredSize,
  onAddToCart,
  onUpdateQty,
  onToggleWishlist,
  onQuickView,
  onNavigate,
}) => {
  const defaultVariant =
    (preferredSize && preferredSize !== 'all'
      ? product.variants.find((v) => v.sizeLabel === preferredSize)
      : undefined) ||
    product.variants.find((v) => v.sizeLabel === '1 L') ||
    product.variants[0];
  const [selectedVariantId, setSelectedVariantId] = useState(defaultVariant?.id || '');

  useEffect(() => {
    if (preferredSize && preferredSize !== 'all') {
      const matched = product.variants.find((v) => v.sizeLabel === preferredSize);
      if (matched) setSelectedVariantId(matched.id);
    }
  }, [preferredSize, product.variants]);

  const variant = product.variants.find((v) => v.id === selectedVariantId) || defaultVariant;
  const available = variant ? Math.max(0, variant.onHand - variant.reserved) : 0;
  const perLitrePaise = variant ? Math.round((variant.pricePaise * 1000) / variant.volumeMl) : 0;
  const reduced = useReducedMotionSetting();
  const cardImage = getVariantImage(product, variant);
  const v1L = product.variants.find((v) => /\b1\s*l\b/i.test(v.sizeLabel));
  const v500 = product.variants.find((v) => /\b500\s*ml\b/i.test(v.sizeLabel));

  return (
    <article className="group relative flex flex-col rounded-[18px] sm:rounded-[24px] bg-white tactile-card overflow-hidden">
      {/* Square photo */}
      <div className="relative aspect-square bg-[#F8F1DF] overflow-hidden border-b-2 border-[#1D1B16]">
        <a
          href={`/product/${product.slug}`}
          onClick={(e) => {
            e.preventDefault();
            onNavigate();
          }}
          className="block w-full h-full"
        >
          <img
            src={cardImage}
            alt={`${lang === 'ta' ? product.nameTa : product.nameEn} ${variant?.sizeLabel || ''}`.trim()}
            loading="lazy"
            referrerPolicy="no-referrer"
            className={`w-full h-full object-contain p-1.5 sm:p-2 transition-transform duration-300 ${reduced ? '' : 'group-hover:scale-105'}`}
          />
        </a>

        {/* Quick 1 L / 500 mL bottle photo switcher on sm+ (on mobile 2-col cards, SizeSelector right below switches variant & photo cleanly without crowding the image) */}
        {product.images.length > 1 && v1L && v500 && (
          <div className="hidden sm:flex absolute bottom-2.5 left-2.5 z-10 items-center gap-1 bg-white/95 backdrop-blur-sm p-1 rounded-xl border border-[#1D1B16]/25 shadow-sm">
            {[
              { img: product.images[0], v: v1L, label: '1 L' },
              { img: product.images[1], v: v500, label: '500 mL' },
            ].map((item) => {
              const activeThumb = variant?.id === item.v.id;
              return (
                <button
                  key={item.label}
                  type="button"
                  onClick={() => setSelectedVariantId(item.v.id)}
                  aria-label={`View ${product.nameEn} ${item.label} bottle`}
                  title={`${item.label} bottle photo`}
                  className={`flex items-center gap-1 px-1.5 py-0.5 rounded-lg text-[10px] font-bold border transition cursor-pointer ${
                    activeThumb
                      ? 'bg-[#1F4D36] text-[#FFF6DE] border-[#1D1B16]'
                      : 'bg-[#FFF6DE] text-[#4B2E1A] border-[#E5D4AA] hover:border-[#1D1B16]'
                  }`}
                >
                  <img
                    src={item.img}
                    alt={`${product.nameEn} ${item.label}`}
                    className="w-5 h-5 rounded object-contain bg-white"
                  />
                  <span>{item.label}</span>
                </button>
              );
            })}
          </div>
        )}

        {/* Top-left primary badge */}
        <div className="absolute top-1.5 sm:top-3 left-1.5 sm:left-3 flex flex-col items-start gap-1 max-w-[calc(100%-3rem)] pointer-events-none">
          {product.badges[0] && (
            <Badge kind={product.badges[0]} lang={lang} className="text-[10px] sm:text-xs px-2 sm:px-2.5 py-0.5 sm:py-1 truncate max-w-full" />
          )}
          {available > 0 && available <= 5 && (
            <span className="px-2 py-0.5 rounded-full bg-[#C7402D] text-[#FFF6DE] text-[10px] sm:text-[11px] font-semibold">
              {lang === 'ta' ? `${available} மட்டுமே` : `Only ${available} left`}
            </span>
          )}
        </div>

        {/* Top-right wishlist */}
        <button
          type="button"
          onClick={onToggleWishlist}
          aria-label={`Save ${product.nameEn} to wishlist`}
          className="absolute top-1.5 sm:top-3 right-1.5 sm:right-3 w-7 h-7 sm:w-10 sm:h-10 rounded-full bg-white/90 backdrop-blur-sm flex items-center justify-center shadow-sm hover:scale-105 transition cursor-pointer z-10"
        >
          <Heart className={`w-3.5 h-3.5 sm:w-5 sm:h-5 ${wishlisted ? 'fill-[#C7402D] text-[#C7402D]' : 'text-[#4B2E1A]'}`} />
        </button>

        {/* Quick view on hover / mobile tap */}
        <button
          type="button"
          onClick={onQuickView}
          aria-label={`Quick view ${product.nameEn}`}
          className="hidden md:flex opacity-0 group-hover:opacity-100 focus:opacity-100 transition-opacity absolute bottom-3 right-3 min-h-[38px] px-3.5 py-1.5 rounded-full bg-[#1D1B16]/85 text-[#FFF6DE] text-xs font-medium items-center gap-1.5 cursor-pointer"
        >
          <Eye className="w-3.5 h-3.5" />
          {lang === 'ta' ? 'விரைவு பார்வை' : 'Quick view'}
        </button>
      </div>

      {/* Body */}
      <div className="p-2.5 sm:p-4 flex flex-col flex-1 gap-1.5 sm:gap-2.5">
        <a
          href={`/product/${product.slug}`}
          onClick={(e) => {
            e.preventDefault();
            onNavigate();
          }}
          className="block focus:outline-none"
        >
          <h3 className="font-display text-[13px] sm:text-base md:text-lg font-bold text-[#1D1B16] leading-snug line-clamp-1">
            {lang === 'ta' ? product.nameTa : product.nameEn}
          </h3>
          <p className="text-[11px] sm:text-xs text-[#4B2E1A]/80 mt-0.5 line-clamp-1">
            {lang === 'ta' ? product.nameEn : product.nameTa}
          </p>
        </a>

        {/* Rating + purity metadata */}
        <div className="flex items-center flex-wrap gap-1 sm:gap-2 text-[11px] sm:text-xs text-[#4B2E1A]">
          <span className="inline-flex items-center gap-0.5 sm:gap-1 font-semibold text-[#1D1B16]">
            <Star className="w-3 h-3 sm:w-3.5 sm:h-3.5 fill-[#E3A21A] text-[#E3A21A]" />
            {product.rating.toFixed(1)}
          </span>
          <span className="text-[#4B2E1A]/55">({product.reviewCount})</span>
          <span aria-hidden="true" className="hidden sm:inline">·</span>
          <span className="text-[#1F4D36] font-semibold truncate max-w-full">
            {lang === 'ta' ? product.attributes.purityBadgeTa : product.attributes.purityBadgeEn}
          </span>
        </div>

        {/* Attribute row: Best for + Taste Strength dots */}
        <div className="hidden sm:flex items-center justify-between text-xs py-1.5 border-y border-[#F2E2B8]">
          <span className="text-[#4B2E1A] truncate max-w-[60%]">
            {lang === 'ta' ? product.attributes.bestForTa : product.attributes.bestForEn}
          </span>
          <span className="inline-flex items-center gap-1" title="Taste strength">
            {[1, 2, 3, 4, 5].map((dot) => (
              <span
                key={dot}
                className={`w-2 h-2 rounded-full ${dot <= product.attributes.strength ? 'bg-[#E3A21A]' : 'bg-[#F2E2B8]'}`}
              />
            ))}
          </span>
        </div>

        {/* Size chips */}
        <SizeSelector
          variants={product.variants.slice(0, 4)}
          selectedId={selectedVariantId}
          onSelect={setSelectedVariantId}
          compact
        />

        {/* Price + Add to cart */}
        <div className="mt-auto pt-1.5 sm:pt-2 flex flex-col sm:flex-row sm:items-center justify-between gap-2">
          <div>
            <div className="flex items-baseline gap-1.5">
              <span className="text-base sm:text-lg font-bold text-[#1D1B16] tabular-nums">
                {variant ? formatINR(variant.pricePaise) : ''}
              </span>
              {variant && variant.mrpPaise > variant.pricePaise && (
                <span className="text-[11px] sm:text-xs text-[#4B2E1A]/55 line-through tabular-nums">
                  {formatINR(variant.mrpPaise)}
                </span>
              )}
            </div>
            <div className="text-[10px] sm:text-[11px] text-[#4B2E1A]/75 tabular-nums">
              {formatINR(perLitrePaise)} / {variant && /\bg\b/i.test(variant.sizeLabel) ? 'kg' : 'L'}
            </div>
          </div>

          {available <= 0 ? (
            <Button variant="ghost" size="sm" className="w-full sm:w-auto" onClick={onNavigate}>
              {lang === 'ta' ? 'கையிருப்பு இல்லை' : 'Out of stock'}
            </Button>
          ) : cartQty > 0 && variant ? (
            <QuantityStepper
              compact
              qty={cartQty}
              maxStock={available}
              onChange={(next) => onUpdateQty(variant.id, next)}
            />
          ) : (
            <Button
              size="sm"
              className="w-full sm:w-auto"
              onClick={(e) => {
                if (!variant) return;
                onAddToCart(variant.id, e.currentTarget.getBoundingClientRect());
              }}
            >
              <span className="sm:hidden">{lang === 'ta' ? '+ சேர்' : '+ Add'}</span>
              <span className="hidden sm:inline">{lang === 'ta' ? 'கூடையில் சேர்' : 'Add to cart'}</span>
            </Button>
          )}
        </div>
      </div>
    </article>
  );
};

/* ==================== CATEGORY PHOTO CARD ==================== */
export const CategoryPhotoCard: React.FC<{
  titleEn: string;
  titleTa: string;
  subtitleEn: string;
  subtitleTa: string;
  image: string;
  lang: Language;
  onClick: () => void;
}> = ({ titleEn, titleTa, subtitleEn, subtitleTa, image, lang, onClick }) => (
  <button
    type="button"
    onClick={onClick}
    className="group relative text-left rounded-[20px] sm:rounded-[24px] overflow-hidden aspect-[3/4] min-w-[175px] sm:min-w-[230px] md:min-w-0 w-full tactile-card bg-[#F8F1DF] cursor-pointer focus-visible:outline-none focus-visible:ring-3 focus-visible:ring-[#E3A21A]"
  >
    <div className="w-full h-full bg-[#F8F1DF] flex items-start justify-center pt-3 sm:pt-5 pb-24 sm:pb-28 px-3 sm:px-4">
      <img
        src={image}
        alt={titleEn}
        loading="lazy"
        referrerPolicy="no-referrer"
        className="w-full h-full object-contain transition-transform duration-500 group-hover:scale-105 group-hover:rotate-1"
      />
    </div>
    <div className="absolute inset-x-0 bottom-0 top-[40%] bg-gradient-to-t from-[#1D1B16] via-[#1D1B16]/85 to-transparent" />
    <div className="absolute inset-x-0 bottom-0 p-3.5 sm:p-5 text-[#FFF6DE]">
      <p className="text-[11px] sm:text-xs font-medium text-[#F2E2B8] line-clamp-1">{lang === 'ta' ? titleEn : titleTa}</p>
      <h3 className="font-display text-lg sm:text-2xl font-bold mt-0.5 leading-tight">{lang === 'ta' ? titleTa : titleEn}</h3>
      <p className="text-[11px] sm:text-xs text-[#FFF6DE]/85 mt-1 line-clamp-1">{lang === 'ta' ? subtitleTa : subtitleEn}</p>
      <span className="mt-2 sm:mt-3 inline-flex items-center gap-1.5 px-3 sm:px-4 py-1.5 sm:py-2 rounded-full bg-[#E3A21A] text-[#1D1B16] border-2 border-[#1D1B16] shadow-[2px_2px_0_#1D1B16] text-[11px] sm:text-xs font-punch font-extrabold uppercase tracking-wide transition-transform duration-200 group-hover:translate-x-1">
        {lang === 'ta' ? 'வாங்க →' : 'Shop now →'}
      </span>
    </div>
  </button>
);

/* ==================== REVIEW CARD ==================== */
export const ReviewCard: React.FC<{ review: Review; lang: Language }> = ({ review, lang }) => {
  const [playingVoice, setPlayingVoice] = useState(false);

  return (
    <div className="min-w-[300px] max-w-[340px] rounded-[24px] bg-white p-5 tactile-card flex flex-col gap-3">
      <div className="flex items-center justify-between">
        <div className="flex items-center gap-1">
          {Array.from({ length: review.rating }).map((_, i) => (
            <Star key={i} className="w-4 h-4 fill-[#E3A21A] text-[#E3A21A]" />
          ))}
        </div>
        {review.verifiedPurchase && (
          <span className="text-[11px] font-semibold text-[#1F4D36] bg-[#DDEBCB] px-2.5 py-0.5 rounded-full">
            {lang === 'ta' ? 'சரிபார்க்கப்பட்ட வாங்குதல்' : 'Verified purchase'}
          </span>
        )}
      </div>

      <p className="text-sm text-[#1D1B16] leading-relaxed">
        “{lang === 'ta' && review.textTa ? review.textTa : review.textEn}”
      </p>

      {review.isVoiceTamil && (
        <button
          type="button"
          onClick={() => {
            setPlayingVoice((v) => !v);
            if (!playingVoice && typeof window !== 'undefined' && 'speechSynthesis' in window) {
              const utter = new SpeechSynthesisUtterance(review.textTa || review.textEn);
              utter.lang = 'ta-IN';
              utter.onend = () => setPlayingVoice(false);
              window.speechSynthesis.speak(utter);
            } else if (typeof window !== 'undefined' && 'speechSynthesis' in window) {
              window.speechSynthesis.cancel();
            }
          }}
          className="inline-flex items-center gap-2.5 px-3 py-2 rounded-2xl bg-[#FFF6DE] border border-[#4B2E1A]/20 text-xs font-semibold text-[#4B2E1A] cursor-pointer"
        >
          <Volume2 className="w-4 h-4 text-[#1F4D36]" />
          <span>{playingVoice ? 'Playing Tamil voice...' : `Tamil Voice Review (${review.voiceDurationSec || 15}s)`}</span>
          <span className="ml-auto flex items-end gap-0.5 h-4">
            {[4, 10, 7, 14, 9, 5].map((h, idx) => (
              <span
                key={idx}
                className={`w-1 rounded-full bg-[#E3A21A] ${playingVoice ? 'animate-pulse' : ''}`}
                style={{ height: `${h}px` }}
              />
            ))}
          </span>
        </button>
      )}

      <div className="mt-auto pt-2 flex items-center gap-3 border-t border-[#F2E2B8]">
        {review.photos[0] && (
          <img
            src={review.photos[0]}
            alt={review.customerName}
            loading="lazy"
            className="w-10 h-10 rounded-full object-cover border border-[#4B2E1A]/20"
          />
        )}
        <div>
          <div className="text-xs font-bold text-[#1D1B16]">{review.customerName}</div>
          <div className="text-[11px] text-[#4B2E1A]/75">{review.city}</div>
        </div>
      </div>
    </div>
  );
};

/* ==================== BLOG PHOTO-FRAME CARD ==================== */
export const BlogPhotoFrameCard: React.FC<{
  post: BlogPost;
  lang: Language;
  tiltClass?: string;
  onOpen: () => void;
}> = ({ post, lang, tiltClass = 'md:-rotate-1', onOpen }) => (
  <button
    type="button"
    onClick={onOpen}
    className={`group text-left bg-white p-3.5 pb-5 rounded-[24px] tactile-card hover:rotate-0 transition-all duration-300 cursor-pointer ${tiltClass}`}
  >
    <div className="aspect-[4/3] rounded-[16px] overflow-hidden bg-[#F2E2B8] border-2 border-[#1D1B16]">
      <img
        src={post.image}
        alt={lang === 'ta' ? post.titleTa : post.titleEn}
        loading="lazy"
        className="w-full h-full object-cover group-hover:scale-105 transition-transform duration-300"
      />
    </div>
    <div className="mt-3 px-1">
      <div className="text-xs text-[#4B2E1A]/75 flex items-center gap-2">
        <span className="font-semibold text-[#1F4D36]">{lang === 'ta' ? post.categoryTa : post.categoryEn}</span>
        <span aria-hidden="true">·</span>
        <span>{post.readingMinutes} min read</span>
      </div>
      <h3 className="font-display text-lg font-bold text-[#1D1B16] mt-1 line-clamp-2">
        {lang === 'ta' ? post.titleTa : post.titleEn}
      </h3>
      <p className="text-xs text-[#4B2E1A]/85 mt-1.5 line-clamp-2">
        {lang === 'ta' ? post.excerptTa : post.excerptEn}
      </p>
    </div>
  </button>
);

/* ==================== SKELETON / EMPTY / ERROR ==================== */
export const SkeletonCard: React.FC = () => (
  <div className="rounded-[24px] bg-white p-4 border border-[#4B2E1A]/10 flex flex-col gap-3">
    <div className="aspect-square rounded-[16px] aura-skeleton" />
    <div className="h-5 w-3/4 rounded aura-skeleton" />
    <div className="h-4 w-1/2 rounded aura-skeleton" />
    <div className="h-10 w-full rounded-full aura-skeleton mt-2" />
  </div>
);

export const EmptyState: React.FC<{
  title: string;
  description: string;
  actionLabel?: string;
  onAction?: () => void;
  secondaryLabel?: string;
  onSecondary?: () => void;
  expression?: 'happy' | 'thinking';
}> = ({ title, description, actionLabel, onAction, secondaryLabel, onSecondary, expression = 'thinking' }) => (
  <div className="flex flex-col items-center justify-center text-center py-12 px-6 rounded-[24px] bg-[#F2E2B8]/35 border border-[#4B2E1A]/15">
    <OilDropMascot expression={expression} size={104} />
    <h3 className="font-display text-xl font-bold text-[#1D1B16] mt-4">{title}</h3>
    <p className="text-sm text-[#4B2E1A]/85 max-w-md mt-1.5">{description}</p>
    <div className="flex flex-wrap items-center justify-center gap-3 mt-5">
      {actionLabel && onAction && <Button onClick={onAction}>{actionLabel}</Button>}
      {secondaryLabel && onSecondary && (
        <Button variant="forest" onClick={onSecondary}>
          {secondaryLabel}
        </Button>
      )}
    </div>
  </div>
);

export const ErrorState: React.FC<{
  title: string;
  message: string;
  onRetry?: () => void;
}> = ({ title, message, onRetry }) => (
  <div className="flex flex-col items-center justify-center text-center py-10 px-6 rounded-[24px] bg-white border-2 border-[#C7402D]/30">
    <OilDropMascot expression="sorry" size={96} />
    <h3 className="font-display text-xl font-bold text-[#C7402D] mt-3">{title}</h3>
    <p className="text-sm text-[#1D1B16] max-w-md mt-1.5">{message}</p>
    <div className="flex flex-wrap gap-3 mt-5">
      {onRetry && <Button onClick={onRetry}>Try again</Button>}
      <a
        href="https://wa.me/919943517648"
        target="_blank"
        rel="noreferrer"
        className="inline-flex items-center justify-center min-h-[44px] px-5 py-2.5 rounded-full bg-[#1F4D36] text-[#FFF6DE] text-sm font-semibold"
      >
        WhatsApp Help
      </a>
    </div>
  </div>
);

/* ==================== MODAL / DRAWER / BOTTOM SHEET ==================== */
export const Modal: React.FC<{
  open: boolean;
  onClose: () => void;
  title: string;
  children: React.ReactNode;
  maxWidth?: string;
}> = ({ open, onClose, title, children, maxWidth = 'max-w-xl' }) => {
  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open, onClose]);

  return (
    <AnimatePresence>
      {open && (
        <div
          className="fixed inset-0 z-50 flex items-end sm:items-center justify-center p-0 sm:p-4"
          role="dialog"
          aria-modal="true"
          aria-label={title}
        >
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            onClick={onClose}
            className="fixed inset-0 bg-[#1D1B16]/55 backdrop-blur-[2px]"
          />
          <motion.div
            variants={modalVariants}
            initial="initial"
            animate="animate"
            exit="exit"
            className={`relative z-10 w-full ${maxWidth} max-h-[88dvh] sm:max-h-[90vh] overflow-y-auto rounded-t-[28px] sm:rounded-[24px] bg-[#FFF6DE] border-t-2 sm:border border-[#4B2E1A]/20 elevation-3 p-4 sm:p-6 pb-6 sm:pb-6`}
          >
            {/* Mobile bottom-sheet grab handle */}
            <div className="w-12 h-1.5 rounded-full bg-[#4B2E1A]/25 mx-auto mb-3 sm:hidden" aria-hidden="true" />
            <div className="flex items-center justify-between gap-4 pb-3 sm:pb-4 border-b border-[#4B2E1A]/15">
              <h2 className="font-display text-lg sm:text-xl font-bold text-[#1D1B16]">{title}</h2>
              <button
                type="button"
                onClick={onClose}
                aria-label={`Close ${title}`}
                className="w-10 h-10 rounded-full hover:bg-[#F2E2B8] flex items-center justify-center cursor-pointer shrink-0"
              >
                <X className="w-5 h-5" />
              </button>
            </div>
            <div className="mt-3 sm:mt-4">{children}</div>
          </motion.div>
        </div>
      )}
    </AnimatePresence>
  );
};

export const Drawer: React.FC<{
  open: boolean;
  onClose: () => void;
  title: string;
  side?: 'left' | 'right';
  widthClass?: string;
  children: React.ReactNode;
}> = ({ open, onClose, title, side = 'right', widthClass = 'w-full sm:w-[420px]', children }) => {
  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open, onClose]);

  return (
    <AnimatePresence>
      {open && (
        <div className="fixed inset-0 z-50 flex" role="dialog" aria-modal="true" aria-label={title}>
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            onClick={onClose}
            className="fixed inset-0 bg-[#1D1B16]/50 backdrop-blur-[2px]"
          />
          <motion.div
            variants={side === 'right' ? drawerRightVariants : drawerLeftVariants}
            initial="initial"
            animate="animate"
            exit="exit"
            className={`relative z-10 h-full bg-[#FFF6DE] ${widthClass} ${
              side === 'right' ? 'ml-auto border-l' : 'mr-auto border-r'
            } border-[#4B2E1A]/20 elevation-3 flex flex-col`}
          >
            <div className="flex items-center justify-between px-5 py-4 border-b border-[#4B2E1A]/15 bg-white">
              <h2 className="font-display text-lg font-bold text-[#1D1B16]">{title}</h2>
              <button
                type="button"
                onClick={onClose}
                aria-label={`Close ${title}`}
                className="w-10 h-10 rounded-full hover:bg-[#F2E2B8] flex items-center justify-center cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>
            <div className="flex-1 overflow-y-auto p-5">{children}</div>
          </motion.div>
        </div>
      )}
    </AnimatePresence>
  );
};

export const BottomSheet: React.FC<{
  open: boolean;
  onClose: () => void;
  title: string;
  children: React.ReactNode;
}> = ({ open, onClose, title, children }) => (
  <AnimatePresence>
    {open && (
      <div className="fixed inset-0 z-50 flex items-end" role="dialog" aria-modal="true" aria-label={title}>
        <motion.div
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          onClick={onClose}
          className="fixed inset-0 bg-[#1D1B16]/50"
        />
        <motion.div
          variants={sheetVariants}
          initial="initial"
          animate="animate"
          exit="exit"
          className="relative z-10 w-full max-h-[85vh] overflow-y-auto rounded-t-[24px] bg-[#FFF6DE] p-5 elevation-3"
        >
          <div className="w-12 h-1.5 rounded-full bg-[#4B2E1A]/25 mx-auto mb-3" />
          <div className="flex items-center justify-between pb-3 border-b border-[#4B2E1A]/15">
            <h2 className="font-display text-lg font-bold text-[#1D1B16]">{title}</h2>
            <button type="button" onClick={onClose} aria-label="Close" className="w-10 h-10 rounded-full hover:bg-[#F2E2B8] flex items-center justify-center">
              <X className="w-5 h-5" />
            </button>
          </div>
          <div className="mt-4">{children}</div>
        </motion.div>
      </div>
    )}
  </AnimatePresence>
);

/* ==================== TOAST VIEWPORT ==================== */
export interface ToastMessage {
  id: string;
  type: 'success' | 'error' | 'info';
  message: string;
  actionLabel?: string;
  onAction?: () => void;
}

export const ToastViewport: React.FC<{
  toasts: ToastMessage[];
  onDismiss: (id: string) => void;
}> = ({ toasts, onDismiss }) => (
  <div
    className="fixed bottom-20 left-1/2 -translate-x-1/2 md:translate-x-0 md:left-auto md:bottom-5 md:right-5 z-[60] flex flex-col gap-2 w-[92vw] max-w-sm pointer-events-none"
    aria-live="polite"
  >
    <AnimatePresence>
      {toasts.map((t) => (
        <motion.div
          key={t.id}
          initial={{ opacity: 0, y: 12 }}
          animate={{ opacity: 1, y: 0 }}
          exit={{ opacity: 0, y: -8 }}
          transition={{ duration: MOTION_TOKENS.duration.base }}
          className={`pointer-events-auto relative overflow-hidden rounded-2xl px-4 py-3 shadow-lg border flex items-center justify-between gap-3 ${
            t.type === 'error'
              ? 'bg-[#C7402D] text-[#FFF6DE] border-[#4B2E1A]'
              : t.type === 'success'
                ? 'bg-[#1F4D36] text-[#FFF6DE] border-[#E3A21A]'
                : 'bg-[#1D1B16] text-[#FFF6DE] border-[#4B2E1A]'
          }`}
        >
          <div className="flex items-center gap-2 text-sm font-medium">
            {t.type === 'success' && <Check className="w-4 h-4 text-[#E3A21A] shrink-0" />}
            <span>{t.message}</span>
          </div>
          <div className="flex items-center gap-2 shrink-0">
            {t.actionLabel && t.onAction && (
              <button
                type="button"
                onClick={() => {
                  t.onAction?.();
                  onDismiss(t.id);
                }}
                className="text-xs font-bold underline text-[#E3A21A] cursor-pointer"
              >
                {t.actionLabel}
              </button>
            )}
            <button type="button" onClick={() => onDismiss(t.id)} aria-label="Dismiss toast" className="p-1 opacity-80 hover:opacity-100 cursor-pointer">
              <X className="w-4 h-4" />
            </button>
          </div>
        </motion.div>
      ))}
    </AnimatePresence>
  </div>
);
