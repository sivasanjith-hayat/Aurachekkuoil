import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  Check,
  Copy,
  ExternalLink,
  FileText,
  MessageCircle,
  Package,
  Printer,
  RefreshCw,
  ShieldCheck,
  Truck,
} from 'lucide-react';
import { useStore } from '../../context/StoreContext';
import {
  calculatePriceAndDiscounts,
  formatINR,
  getVariantImage,
} from '../../shared/businessRules';
import {
  computeReconnectDelayMs,
  parseApiJsonResponse,
  shouldUseWebSocket,
} from '../../shared/liveSync';
import {
  buildOrderInvoiceUrl,
  buildOrderTrackUrl,
  buildWhatsappOrderTemplateFromOrder,
  buildWhatsappOrderUrl,
  type DeliverySlotId,
  type PackagingStyleId,
  type WhatsappMessageStyle,
} from '../../shared/whatsappOrder';
import { generateLuxuryTextInvoice } from '../../services/whatsappInvoiceService';
import type { Order } from '../../shared/types';
import { OilDropMascot } from '../../components/Mascot';
import { SeedBurst, TruckOnTimeline } from '../../components/SignatureAnimations';
import { CartDirectOrderPanel } from '../../components/CartDirectOrderPanel';
import { Button, EmptyState, ErrorState } from '../../components/UI';

/* ==================== SIMPLE 1-STEP DIRECT WHATSAPP ORDER PAGE ==================== */
export const CheckoutPage: React.FC = () => {
  const {
    lang,
    products,
    siteConfig,
    shippingRule,
    cart,
    appliedCoupon,
    setAppliedCoupon,
    customer,
    navigate,
  } = useStore();

  const [useWallet, setUseWallet] = useState(false);
  const [usePoints, setUsePoints] = useState(false);
  const [couponInput, setCouponInput] = useState(appliedCoupon);

  const breakdown = useMemo(() => {
    if (!shippingRule) return null;
    return calculatePriceAndDiscounts({
      lines: cart,
      products,
      flashSales: siteConfig?.flashSales || [],
      combos: siteConfig?.combos || [],
      coupons: siteConfig?.coupons || [],
      couponCode: appliedCoupon,
      customer,
      useWalletPaise: useWallet && customer ? customer.walletPaise : 0,
      usePoints: usePoints && customer ? customer.auraPoints : 0,
      pointValuePaise: 100,
      shippingRule,
      selectedShippingPaise: 0,
      isCod: false,
      stateCode: 'Tamil Nadu',
      roundOffTotal: true,
    });
  }, [cart, products, siteConfig, appliedCoupon, customer, useWallet, usePoints, shippingRule]);

  if (cart.length === 0) {
    return (
      <div className="max-w-2xl mx-auto px-4 py-16">
        <EmptyState
          title="Your cart is empty"
          description="Add cold-pressed oils to order directly via WhatsApp with your Madurai Heritage GST Invoice."
          actionLabel="Browse Oils"
          onAction={() => navigate('/shop')}
        />
      </div>
    );
  }

  return (
    <div className="max-w-[1160px] mx-auto px-4 md:px-8 py-8">
      <div className="mb-6">
        <p className="text-xs font-extrabold uppercase tracking-[0.14em] text-[#931F2D]">
          Direct Mill Ordering · Zero Online Payment Step
        </p>
        <h1 className="font-display text-2xl md:text-3xl font-bold text-[#1D1B16] mt-1">
          Order on WhatsApp with Colorful Madurai GST Invoice
        </h1>
        <p className="text-sm text-[#4B2E1A]/80 mt-0.5">
          Your order is recorded instantly in Supabase &amp; Aura Admin, then ready to send on WhatsApp along with your Madurai Heritage Invoice.
        </p>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 items-start">
        <div className="lg:col-span-7">
          {breakdown && (
            <CartDirectOrderPanel
              mode="page"
              totalPaise={breakdown.totalPaise}
              shippingPaise={0}
              useWalletPaise={useWallet && customer ? customer.walletPaise : 0}
              usePoints={usePoints && customer ? customer.auraPoints : 0}
            />
          )}
        </div>

        {/* Always Visible Order Summary */}
        <aside className="lg:col-span-5 rounded-[24px] bg-white p-6 border border-[#4B2E1A]/15 elevation-1 space-y-4 lg:sticky lg:top-[84px]">
          <div className="flex items-center justify-between gap-2">
            <h2 className="font-display text-xl font-bold">
              Order Summary ({cart.reduce((s, c) => s + c.qty, 0)} items)
            </h2>
            <span className="inline-flex items-center gap-1 text-[11px] font-bold text-[#164935]">
              <ShieldCheck className="w-3.5 h-3.5" /> Direct Mill
            </span>
          </div>

          <div className="space-y-3 max-h-60 overflow-y-auto pr-1">
            {cart.map((line) => {
              const p = products.find((pr) => pr.id === line.productId);
              const v = p?.variants.find((vr) => vr.id === line.variantId);
              if (!p || !v) return null;
              return (
                <div key={v.id} className="flex items-center gap-3 text-xs">
                  <img
                    src={getVariantImage(p, v)}
                    alt={`${p.nameEn} ${v.sizeLabel}`}
                    className="w-12 h-12 rounded-xl object-contain bg-[#F8F1DF] shrink-0"
                  />
                  <div className="flex-1 min-w-0">
                    <div className="font-bold truncate">{lang === 'ta' ? p.nameTa : p.nameEn}</div>
                    <div className="text-[#4B2E1A]/75">
                      {v.sizeLabel} × {line.qty}
                    </div>
                  </div>
                  <div className="font-bold tabular-nums">{formatINR(v.pricePaise * line.qty)}</div>
                </div>
              );
            })}
          </div>

          {/* Coupon & Loyalty Toggles */}
          <div className="flex gap-2 pt-2 border-t border-[#F2E2B8]">
            <input
              type="text"
              value={couponInput}
              onChange={(e) => setCouponInput(e.target.value)}
              placeholder="Coupon (AURA10)"
              aria-label="Coupon code"
              className="flex-1 min-h-[40px] px-3 rounded-full bg-[#FFF6DE] border border-[#4B2E1A]/20 text-xs font-bold uppercase"
            />
            <Button
              type="button"
              size="sm"
              variant="secondary"
              onClick={() => setAppliedCoupon(couponInput.trim().toUpperCase())}
            >
              Apply
            </Button>
          </div>

          {customer && (customer.walletPaise > 0 || customer.auraPoints > 0) && (
            <div className="space-y-2 text-xs bg-[#DDEBCB]/40 p-3 rounded-2xl">
              {customer.walletPaise > 0 && (
                <label className="flex items-center justify-between cursor-pointer">
                  <span>Use Wallet Balance ({formatINR(customer.walletPaise)})</span>
                  <input
                    type="checkbox"
                    checked={useWallet}
                    onChange={(e) => setUseWallet(e.target.checked)}
                    className="accent-[#1F4D36]"
                  />
                </label>
              )}
              {customer.auraPoints > 0 && (
                <label className="flex items-center justify-between cursor-pointer">
                  <span>
                    Redeem {customer.auraPoints} Aura Drops ({formatINR(customer.auraPoints * 100)})
                  </span>
                  <input
                    type="checkbox"
                    checked={usePoints}
                    onChange={(e) => setUsePoints(e.target.checked)}
                    className="accent-[#1F4D36]"
                  />
                </label>
              )}
            </div>
          )}

          {breakdown && (
            <div className="pt-3 border-t border-[#F2E2B8] space-y-1.5 text-sm">
              <div className="flex justify-between">
                <span>Subtotal</span>
                <span className="tabular-nums">{formatINR(breakdown.subtotalPaise)}</span>
              </div>
              {breakdown.comboDiscountPaise > 0 && (
                <div className="flex justify-between text-[#1F4D36]">
                  <span>{breakdown.appliedComboLabel}</span>
                  <span>-{formatINR(breakdown.comboDiscountPaise)}</span>
                </div>
              )}
              {breakdown.couponDiscountPaise > 0 && (
                <div className="flex justify-between text-[#1F4D36]">
                  <span>Coupon ({breakdown.appliedCouponCode})</span>
                  <span>-{formatINR(breakdown.couponDiscountPaise)}</span>
                </div>
              )}
              {breakdown.walletUsedPaise > 0 && (
                <div className="flex justify-between text-[#1F4D36]">
                  <span>Wallet Used</span>
                  <span>-{formatINR(breakdown.walletUsedPaise)}</span>
                </div>
              )}
              {breakdown.pointsDiscountPaise > 0 && (
                <div className="flex justify-between text-[#1F4D36]">
                  <span>Aura Drops ({breakdown.pointsUsed})</span>
                  <span>-{formatINR(breakdown.pointsDiscountPaise)}</span>
                </div>
              )}
              <div className="flex justify-between">
                <span>Delivery</span>
                <span className="font-bold text-[#1F4D36]">Direct via WhatsApp</span>
              </div>
              <div className="flex justify-between text-xs text-[#4B2E1A]/75">
                <span>GST Included (5%)</span>
                <span>{formatINR(breakdown.taxPaise)}</span>
              </div>
              <div className="flex justify-between text-lg font-bold pt-2 border-t border-[#F2E2B8]">
                <span>Total</span>
                <span className="tabular-nums">{formatINR(breakdown.totalPaise)}</span>
              </div>
            </div>
          )}
        </aside>
      </div>
    </div>
  );
};

/* ==================== ORDER SUCCESS PAGE (DIRECT WHATSAPP + MADURAI HERITAGE INVOICE) ==================== */
export const OrderSuccessPage: React.FC<{ orderNumber: string }> = ({ orderNumber }) => {
  const { lastOrderPlaced, setLastOrderPlaced, settings, authFetch, navigate, pushToast } = useStore();
  const [order, setOrder] = useState<Order | null>(
    lastOrderPlaced?.orderNumber === orderNumber ? lastOrderPlaced : null
  );
  const [verifyState, setVerifyState] = useState<'verifying' | 'verified' | 'not_found' | 'offline'>('verifying');
  const [burst, setBurst] = useState(true);
  const [msgStyle, setMsgStyle] = useState<WhatsappMessageStyle | 'luxury_invoice'>('luxury_invoice');
  const [showMsgPreview, setShowMsgPreview] = useState(true);
  const [showInvoicePreview, setShowInvoicePreview] = useState(true);

  const cachedMeta = useMemo(() => {
    if (typeof window === 'undefined') return null;
    try {
      const raw = sessionStorage.getItem(`aura_wa_order_${orderNumber}`);
      return raw
        ? (JSON.parse(raw) as {
            whatsappUrl?: string;
            whatsappMessage?: string;
            invoiceUrl?: string;
            deliverySlot?: DeliverySlotId;
            packagingStyle?: PackagingStyleId;
          })
        : null;
    } catch {
      return null;
    }
  }, [orderNumber]);

  const verifyOrderLive = useCallback(async () => {
    setVerifyState('verifying');
    try {
      const res = await authFetch(`/api/v1/orders/${encodeURIComponent(orderNumber)}/track`);
      if (res.status === 404) {
        setOrder(null);
        setVerifyState('not_found');
        return;
      }
      if (!res.ok) {
        setVerifyState('offline');
        return;
      }
      const parsed = await parseApiJsonResponse<{ order?: Order }>(res);
      if (parsed.ok && parsed.data?.order?.id) {
        setOrder(parsed.data.order);
        setLastOrderPlaced(parsed.data.order);
        setVerifyState('verified');
      } else if (res.status === 404) {
        setOrder(null);
        setVerifyState('not_found');
      } else {
        setVerifyState('offline');
      }
    } catch {
      setVerifyState('offline');
    }
  }, [authFetch, orderNumber, setLastOrderPlaced]);

  useEffect(() => {
    const t = setTimeout(() => setBurst(false), 2200);
    void verifyOrderLive();
    return () => clearTimeout(t);
  }, [verifyOrderLive]);

  const invoicePath = `/api/v1/orders/${encodeURIComponent(order?.orderNumber || orderNumber)}/invoice`;
  const origin = typeof window !== 'undefined' ? window.location.origin : '';
  const fullInvoiceUrl = useMemo(
    () => buildOrderInvoiceUrl(origin, order?.orderNumber || orderNumber),
    [origin, order?.orderNumber, orderNumber]
  );
  const fullTrackUrl = useMemo(
    () => buildOrderTrackUrl(origin, order?.orderNumber || orderNumber),
    [origin, order?.orderNumber, orderNumber]
  );

  const { whatsappMessage, whatsappUrl } = useMemo(() => {
    if (order) {
      if (msgStyle === 'luxury_invoice') {
        const luxury = generateLuxuryTextInvoice(order, {
          origin,
          settings: settings || undefined,
        });
        return {
          whatsappMessage: luxury.textInvoice,
          whatsappUrl: luxury.whatsappUrl,
        };
      }
      const generated = buildWhatsappOrderTemplateFromOrder(order, {
        origin,
        settings: settings || undefined,
        deliverySlot: cachedMeta?.deliverySlot,
        packagingStyle: cachedMeta?.packagingStyle,
        style: msgStyle,
      });
      return {
        whatsappMessage: generated.message,
        whatsappUrl: generated.whatsappUrl,
      };
    }

    if (cachedMeta?.whatsappUrl) {
      return {
        whatsappMessage:
          cachedMeta.whatsappMessage ||
          `VANAKKAM | AURA CHEKKU OIL MILL, MADURAI\nOrder No: *${orderNumber}*\nMadurai GST Invoice: ${fullInvoiceUrl}\nTrack Live Order: ${fullTrackUrl}`,
        whatsappUrl: cachedMeta.whatsappUrl,
      };
    }

    const fallbackMsg = [
      '*AURA CHEKKU OIL MILL · MADURAI*',
      '──────────────────────────────',
      `*Order No:* ${orderNumber}`,
      `• Madurai GST Invoice: ${fullInvoiceUrl}`,
      `• Track Live Order: ${fullTrackUrl}`,
      'Please confirm dispatch.',
    ].join('\n');
    return {
      whatsappMessage: fallbackMsg,
      whatsappUrl: buildWhatsappOrderUrl(settings?.supportWhatsapp, fallbackMsg),
    };
  }, [order, orderNumber, origin, fullInvoiceUrl, fullTrackUrl, cachedMeta, msgStyle, settings]);

  const copyNum = () => {
    navigator.clipboard?.writeText(orderNumber);
    pushToast('success', `Copied ${orderNumber}`);
  };

  const copyWhatsappText = () => {
    navigator.clipboard?.writeText(whatsappMessage);
    pushToast('success', 'Order message + Madurai Invoice link copied!');
  };

  const copyInvoiceLink = () => {
    navigator.clipboard?.writeText(fullInvoiceUrl);
    pushToast('success', 'Colorful Madurai Invoice link copied!');
  };

  if (verifyState === 'not_found') {
    return (
      <div className="max-w-2xl mx-auto px-4 py-12">
        <ErrorState
          title={`Order ${orderNumber} was not found in Supabase`}
          message="We could not locate this order in the live database. If you just placed an order, please retry verification or check your cart."
          onRetry={() => void verifyOrderLive()}
        />
      </div>
    );
  }

  return (
    <div className="max-w-4xl mx-auto px-4 py-8 space-y-6">
      <SeedBurst active={burst} />

      <div className="rounded-[26px] bg-white p-6 sm:p-8 border border-[#C98A00]/35 elevation-2 space-y-5">
        <div className="flex flex-col sm:flex-row items-center justify-between gap-4 border-b border-[#F2E2B8] pb-5">
          <div className="flex items-center gap-4 text-left">
            <OilDropMascot expression="celebrating" size={86} />
            <div>
              <div className="flex flex-wrap items-center gap-2 text-xs font-bold">
                <span className="inline-flex items-center gap-1 text-[#164935]">
                  <Check className="w-4 h-4" /> Order Confirmed
                </span>
                {verifyState === 'verified' && (
                  <span
                    data-testid="order-saved-supabase-badge"
                    className="inline-flex items-center gap-1 text-[#0D736B]"
                  >
                    · <ShieldCheck className="w-3.5 h-3.5" /> Saved in Supabase &amp; Admin
                  </span>
                )}
                {verifyState === 'verifying' && (
                  <span className="inline-flex items-center gap-1 text-[#4B2E1A]/75">
                    · <RefreshCw className="w-3 h-3 animate-spin" /> Verifying...
                  </span>
                )}
              </div>
              <h1 className="font-display text-2xl sm:text-3xl font-bold text-[#1D1B16] mt-1">
                வணக்கம்! Order Saved — Send on WhatsApp
              </h1>
              <p className="text-xs text-[#4B2E1A] mt-1">
                Order No:{' '}
                <button
                  type="button"
                  onClick={copyNum}
                  className="inline-flex items-center gap-1 font-mono font-bold text-[#164935] underline cursor-pointer"
                >
                  {orderNumber} <Copy className="w-3 h-3" />
                </button>
                {order?.invoiceNumber && (
                  <span className="ml-2 text-[#931F2D] font-mono font-bold">
                    · Invoice {order.invoiceNumber}
                  </span>
                )}
              </p>
            </div>
          </div>

          <div className="flex flex-wrap gap-2">
            <a
              href={invoicePath}
              target="_blank"
              rel="noopener noreferrer"
              data-testid="open-madurai-invoice-btn"
              className="min-h-[42px] px-4 rounded-xl bg-[#931F2D] hover:bg-[#7A1723] text-[#FFFDF6] text-xs font-bold inline-flex items-center gap-1.5 transition"
            >
              <Printer className="w-3.5 h-3.5 text-[#FBD35B]" />
              <span>Open Colorful Invoice / PDF</span>
              <ExternalLink className="w-3 h-3 opacity-80" />
            </a>
            <Button size="sm" variant="secondary" onClick={() => navigate(`/track?order=${orderNumber}`)}>
              <Truck className="w-3.5 h-3.5" /> Track Order
            </Button>
          </div>
        </div>

        {/* Primary Direct WhatsApp + Invoice Handoff Card */}
        <div className="rounded-2xl bg-[#EEF8F3] border-2 border-[#164935] p-4 sm:p-5 space-y-3.5 text-left">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-start gap-2.5">
              <MessageCircle className="w-5 h-5 text-[#164935] shrink-0 mt-0.5" />
              <div>
                <div className="font-bold text-sm text-[#164935]">
                  Send Order + Colorful Madurai GST Invoice on WhatsApp
                </div>
                <p className="text-xs text-[#4B2E1A] mt-0.5">
                  Your message automatically includes your items, delivery window, address, and direct link to your Madurai Heritage Invoice.
                </p>
              </div>
            </div>

            {/* Message Style Switcher */}
            <div className="inline-flex flex-wrap rounded-xl bg-white border border-[#164935]/25 p-0.5 text-[11px] font-bold">
              <button
                type="button"
                data-testid="msg-style-luxury-invoice"
                onClick={() => setMsgStyle('luxury_invoice')}
                className={`px-2.5 py-1 rounded-lg cursor-pointer transition ${
                  msgStyle === 'luxury_invoice' ? 'bg-[#164935] text-[#FFFDF6]' : 'text-[#4B2E1A]'
                }`}
              >
                Luxury Text Invoice
              </button>
              <button
                type="button"
                data-testid="msg-style-heritage"
                onClick={() => setMsgStyle('heritage')}
                className={`px-2.5 py-1 rounded-lg cursor-pointer transition ${
                  msgStyle === 'heritage' ? 'bg-[#164935] text-[#FFFDF6]' : 'text-[#4B2E1A]'
                }`}
              >
                Madurai Heritage (EN+தமிழ்)
              </button>
              <button
                type="button"
                data-testid="msg-style-express"
                onClick={() => setMsgStyle('express')}
                className={`px-2.5 py-1 rounded-lg cursor-pointer transition ${
                  msgStyle === 'express' ? 'bg-[#164935] text-[#FFFDF6]' : 'text-[#4B2E1A]'
                }`}
              >
                Quick Express
              </button>
            </div>
          </div>

          <div className="flex flex-wrap gap-2.5">
            <a
              href={whatsappUrl}
              target="_blank"
              rel="noopener noreferrer"
              data-testid="send-order-whatsapp-link"
              className="flex-1 min-w-[230px] min-h-[48px] px-5 rounded-2xl bg-[#164935] hover:bg-[#0F3828] text-[#FFFDF6] font-bold text-sm border-2 border-[#1D1B16] shadow-[3px_3px_0_#1D1B16] inline-flex items-center justify-center gap-2 transition"
            >
              <MessageCircle className="w-4 h-4 text-[#FBD35B]" />
              <span>Send Order + Invoice on WhatsApp</span>
            </a>
            <button
              type="button"
              onClick={copyWhatsappText}
              className="min-h-[48px] px-4 rounded-2xl bg-white hover:bg-[#FFF6DE] text-[#1D1B16] text-xs font-bold border border-[#4B2E1A]/25 inline-flex items-center justify-center gap-1.5 cursor-pointer"
            >
              <Copy className="w-3.5 h-3.5" />
              <span>Copy Message</span>
            </button>
            <button
              type="button"
              onClick={copyInvoiceLink}
              className="min-h-[48px] px-4 rounded-2xl bg-white hover:bg-[#FFF6DE] text-[#931F2D] text-xs font-bold border border-[#931F2D]/30 inline-flex items-center justify-center gap-1.5 cursor-pointer"
            >
              <FileText className="w-3.5 h-3.5" />
              <span>Copy Invoice Link</span>
            </button>
          </div>

          {/* WhatsApp Message Preview */}
          <div>
            <button
              type="button"
              onClick={() => setShowMsgPreview((v) => !v)}
              className="text-[11px] font-bold text-[#0D736B] underline cursor-pointer"
            >
              {showMsgPreview ? 'Hide WhatsApp message preview' : 'Show WhatsApp message preview'}
            </button>
            {showMsgPreview && (
              <pre
                data-testid="success-wa-message-preview"
                className="mt-2 whitespace-pre-wrap font-mono text-[11px] leading-relaxed bg-[#E7FFDB] text-[#111B21] p-3.5 rounded-xl border border-[#25D366]/45 max-h-72 overflow-y-auto"
              >
                {whatsappMessage}
              </pre>
            )}
          </div>
        </div>

        {/* Live Embedded Colorful Madurai Heritage GST Invoice Preview */}
        <div className="rounded-2xl border-2 border-[#E2B74B] bg-[#FFFDF6] overflow-hidden">
          <div className="px-4 py-3 bg-gradient-to-r from-[#FFF0C4] via-[#FFF8E6] to-[#E6F7F1] border-b border-[#E2B74B] flex flex-wrap items-center justify-between gap-2">
            <div className="text-left">
              <div className="text-xs font-extrabold text-[#931F2D]">
                🎨 Live Madurai Heritage GST Invoice Preview
              </div>
              <div className="text-[11px] text-[#4B2E1A]/80">
                Featuring Meenakshi Amman Temple Gopuram, Sacred Green Parrots &amp; Madurai Malli
              </div>
            </div>
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => setShowInvoicePreview((v) => !v)}
                className="px-3 py-1.5 rounded-lg bg-white border border-[#4B2E1A]/20 text-[11px] font-bold text-[#1D1B16] cursor-pointer"
              >
                {showInvoicePreview ? 'Collapse Preview' : 'Expand Preview'}
              </button>
              <a
                href={invoicePath}
                target="_blank"
                rel="noopener noreferrer"
                className="px-3 py-1.5 rounded-lg bg-[#164935] text-[#FFFDF6] text-[11px] font-bold inline-flex items-center gap-1"
              >
                <ExternalLink className="w-3 h-3" /> Fullscreen / Print
              </a>
            </div>
          </div>

          {showInvoicePreview && (
            <iframe
              title={`Madurai Heritage Invoice ${orderNumber}`}
              src={invoicePath}
              data-testid="madurai-invoice-iframe"
              className="w-full h-[640px] bg-white border-0"
            />
          )}
        </div>
      </div>
    </div>
  );
};

/* ==================== TRACK ORDER PAGE ==================== */
const TIMELINE_STEPS = [
  { key: 'confirmed', label: 'Confirmed', pct: 24 },
  { key: 'packed', label: 'Packed', pct: 44 },
  { key: 'shipped', label: 'Shipped', pct: 64 },
  { key: 'out_for_delivery', label: 'Out for delivery', pct: 84 },
  { key: 'delivered', label: 'Delivered', pct: 100 },
];

export const TrackOrderPage: React.FC = () => {
  const { authFetch, settings, pushToast } = useStore();
  const params = new URLSearchParams(typeof window !== 'undefined' ? window.location.search : '');
  const [orderNum, setOrderNum] = useState(params.get('order') || '');
  const [phone, setPhone] = useState('');
  const [order, setOrder] = useState<Order | null>(null);
  const [err, setErr] = useState('');
  const [loading, setLoading] = useState(false);

  const lookup = useCallback(async (e?: React.FormEvent, silent = false) => {
    e?.preventDefault();
    if (!orderNum.trim()) return;
    if (!silent) {
      setErr('');
      setLoading(true);
    }
    try {
      const url = `/api/v1/orders/${encodeURIComponent(orderNum.trim())}/track${phone ? `?phone=${encodeURIComponent(phone)}` : ''}`;
      const res = await authFetch(url);
      const parsed = await parseApiJsonResponse<{ order?: Order; message?: string }>(res);
      if (!parsed.ok || !parsed.data?.order) {
        if (!silent) {
          setOrder(null);
          setErr(parsed.error || parsed.data?.message || 'Order not found');
        }
      } else {
        setOrder(parsed.data.order);
      }
    } catch {
      if (!silent) setErr('Unable to reach order tracking server. Please retry.');
    } finally {
      if (!silent) setLoading(false);
    }
  }, [authFetch, orderNum, phone]);

  useEffect(() => {
    if (orderNum.trim()) void lookup();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Subscribe to real-time WebSocket updates with HTTP polling fallback for serverless/proxy hosts
  useEffect(() => {
    if (!order) return;
    let ws: WebSocket | null = null;
    let reconnectTimer: ReturnType<typeof setTimeout> | null = null;
    let closed = false;
    let failedAttempts = 0;

    const connect = () => {
      if (closed || !shouldUseWebSocket(window.location.hostname)) return;
      const proto = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
      try {
        ws = new WebSocket(`${proto}//${window.location.host}/ws?rooms=order:${order.orderNumber}`);
      } catch {
        return;
      }
      ws.onopen = () => {
        failedAttempts = 0;
      };
      ws.onmessage = (m) => {
        try {
          const evt = JSON.parse(m.data);
          if (evt.type === 'order.status_changed' && evt.payload?.orderNumber === order.orderNumber) {
            setOrder(evt.payload);
            pushToast('info', `Order ${order.orderNumber} updated to ${evt.payload.status.replace(/_/g, ' ')}`);
          }
        } catch {
          // ignore
        }
      };
      ws.onclose = () => {
        if (!closed) {
          const delay = computeReconnectDelayMs(failedAttempts);
          failedAttempts += 1;
          reconnectTimer = setTimeout(connect, delay);
        }
      };
    };

    connect();
    const poll = setInterval(() => {
      if (document.visibilityState === 'visible') {
        void lookup(undefined, true);
      }
    }, 15000);

    return () => {
      closed = true;
      clearInterval(poll);
      if (reconnectTimer) clearTimeout(reconnectTimer);
      try {
        ws?.close();
      } catch {
        // ignore
      }
    };
  }, [lookup, order?.orderNumber, pushToast]);

  const handleCancelOrder = async () => {
    if (!order) return;
    const res = await authFetch(`/api/v1/orders/${order.id}/cancel`, {
      method: 'POST',
      body: JSON.stringify({ reason: 'Cancelled by customer from Track page' }),
    });
    const parsed = await parseApiJsonResponse<{ order?: Order; message?: string }>(res);
    if (!parsed.ok || !parsed.data?.order) {
      pushToast('error', parsed.error || parsed.data?.message || 'Could not cancel order.');
      return;
    }
    setOrder(parsed.data.order);
    pushToast('success', 'Order cancelled and stock restored.');
  };

  const activeIdx = order ? TIMELINE_STEPS.findIndex((s) => s.key === order.status) : -1;
  const pct = activeIdx >= 0 ? TIMELINE_STEPS[activeIdx].pct : order?.status === 'pending_payment' ? 10 : 50;

  const supportWaUrl = order
    ? buildWhatsappOrderUrl(
        settings?.supportWhatsapp,
        `Vanakkam Aura Chekku Oil Mill, Madurai.\nOrder Support Request — Order No: *${order.orderNumber}* (${order.customerName}).\nPlease assist with dispatch details.`
      )
    : '';

  return (
    <div className="max-w-4xl mx-auto px-4 md:px-8 py-10 space-y-6">
      <div>
        <h1 className="font-display text-3xl font-bold">Track Your Order</h1>
        <p className="text-sm text-[#4B2E1A]/80 mt-1">Enter your Aura Chekku Oil Mill order number from your WhatsApp confirmation.</p>
      </div>

      <form onSubmit={lookup} className="rounded-[24px] bg-white p-5 border border-[#4B2E1A]/15 flex flex-col sm:flex-row gap-3">
        <input
          type="text"
          value={orderNum}
          onChange={(e) => setOrderNum(e.target.value)}
          placeholder="Order Number (e.g. AURA-2026-1046)"
          className="flex-1 min-h-[44px] px-4 rounded-full bg-[#FFF6DE] border border-[#4B2E1A]/20 text-sm font-mono font-bold uppercase"
        />
        <input
          type="tel"
          value={phone}
          onChange={(e) => setPhone(e.target.value)}
          placeholder="Phone (optional)"
          className="sm:w-48 min-h-[44px] px-4 rounded-full bg-[#FFF6DE] border border-[#4B2E1A]/20 text-sm"
        />
        <Button type="submit" loading={loading}>Track Order</Button>
      </form>

      {err && <p className="text-sm font-semibold text-[#C7402D]">{err}</p>}

      {order && (
        <div className="rounded-[24px] bg-white p-6 border border-[#4B2E1A]/15 elevation-1 space-y-6">
          <div className="flex flex-wrap items-start justify-between gap-4 border-b border-[#F2E2B8] pb-4">
            <div>
              <span className="text-xs font-bold uppercase text-[#1F4D36]">{order.status.replace(/_/g, ' ')}</span>
              <h2 className="font-display text-2xl font-bold mt-0.5">{order.orderNumber}</h2>
              <p className="text-xs text-[#4B2E1A]/80 mt-1">
                Delivery: <strong>Direct Mill / WhatsApp</strong>
              </p>
            </div>
            <div className="flex flex-wrap gap-2">
              <a
                href={`/api/v1/orders/${encodeURIComponent(order.orderNumber)}/invoice`}
                target="_blank"
                rel="noopener noreferrer"
                className="min-h-[40px] px-4 rounded-full bg-[#931F2D] text-[#FFFDF6] text-xs font-bold inline-flex items-center gap-1.5"
              >
                <FileText className="w-3.5 h-3.5 text-[#FBD35B]" /> Colorful Madurai Invoice
              </a>
              <a
                href={supportWaUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="min-h-[40px] px-4 rounded-full bg-[#164935] text-[#FFFDF6] text-xs font-bold inline-flex items-center gap-1.5"
              >
                <MessageCircle className="w-3.5 h-3.5 text-[#FBD35B]" /> WhatsApp Mill Support
              </a>
              {['pending_payment', 'cod_pending_otp', 'confirmed'].includes(order.status) && (
                <Button size="sm" variant="danger" onClick={handleCancelOrder}>Cancel Order</Button>
              )}
            </div>
          </div>

          {order.status !== 'cancelled' && (
            <div>
              <TruckOnTimeline progressPercent={pct} />
              <div className="grid grid-cols-5 gap-2 text-center text-[11px] font-semibold mt-2">
                {TIMELINE_STEPS.map((st, idx) => (
                  <div key={st.key} className={idx <= activeIdx ? 'text-[#1F4D36]' : 'text-[#4B2E1A]/45'}>
                    {st.label}
                  </div>
                ))}
              </div>
            </div>
          )}

          {/* Event Timeline */}
          <div className="space-y-2.5">
            <h3 className="text-xs font-bold uppercase text-[#4B2E1A]/75">Live Order Updates</h3>
            {order.events.slice().reverse().map((ev) => (
              <div key={ev.id} className="flex items-start gap-3 text-xs p-3 rounded-xl bg-[#FFF6DE]/60">
                <Package className="w-4 h-4 text-[#1F4D36] shrink-0 mt-0.5" />
                <div className="flex-1">
                  <div className="font-semibold text-[#1D1B16]">{ev.message}</div>
                  <div className="text-[#4B2E1A]/70 mt-0.5">{ev.actorName} · {new Date(ev.createdAt).toLocaleString('en-IN')}</div>
                </div>
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  );
};
