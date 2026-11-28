import React, { useEffect, useMemo, useState } from 'react';
import {
  ChevronDown,
  ChevronUp,
  Clock,
  Eye,
  FileText,
  Gift,
  Loader2,
  MessageCircle,
  ShieldCheck,
  Sparkles,
} from 'lucide-react';
import { useStore } from '../context/StoreContext';
import { formatINR } from '../shared/businessRules';
import { parseApiJsonResponse } from '../shared/liveSync';
import {
  buildOrderInvoiceUrl,
  buildOrderTrackUrl,
  buildWhatsappOrderMessage,
  composeOrderNoteWithPreferences,
  type DeliverySlotId,
  type PackagingStyleId,
  validateDirectOrderForm,
} from '../shared/whatsappOrder';
import type { Order } from '../shared/types';

interface CartDirectOrderPanelProps {
  mode?: 'drawer' | 'page';
  totalPaise: number;
  shippingPaise: number;
  useWalletPaise?: number;
  usePoints?: number;
  onOrderSuccess?: (orderNumber: string) => void;
}

const DELIVERY_SLOTS: Array<{ id: DeliverySlotId; short: string; detail: string }> = [
  { id: 'morning', short: 'Morning 8–12', detail: 'Fresh press AM' },
  { id: 'evening', short: 'Evening 4–8', detail: 'Cool evening' },
  { id: 'anytime', short: 'Anytime', detail: 'Fastest mill dispatch' },
];

const PACK_STYLES: Array<{ id: PackagingStyleId; label: string; sub: string }> = [
  { id: 'standard', label: 'Eco Mill Pack', sub: 'Sealed glass/tin' },
  { id: 'malli_gift', label: 'Madurai Malli Gift', sub: 'Festive jasmine card' },
];

/**
 * Compact hand-crafted Madurai Heritage Crest SVG (Meenakshi Gopuram + Green Parrots + Madurai Malli)
 */
const MaduraiHeritageCrest: React.FC = () => (
  <svg
    viewBox="0 0 220 56"
    className="w-full max-w-[200px] h-10 shrink-0"
    xmlns="http://www.w3.org/2000/svg"
    aria-hidden="true"
  >
    {/* Mini Polychrome Meenakshi Gopuram */}
    <rect x="82" y="45" width="56" height="7" rx="1.5" fill="#931F2D" />
    <polygon points="86,45 134,45 130,36 90,36" fill="#0D736B" />
    <polygon points="91,36 129,36 125,27 95,27" fill="#C8332B" />
    <polygon points="96,27 124,27 120,19 100,19" fill="#D83E84" />
    <polygon points="101,19 119,19 116,12 104,12" fill="#1D3B82" />
    <path d="M103 12 C105 6 115 6 117 12 Z" fill="#F2A900" />
    <circle cx="106" cy="7" r="1.4" fill="#F2A900" />
    <circle cx="110" cy="5.5" r="1.8" fill="#F2A900" />
    <circle cx="114" cy="7" r="1.4" fill="#F2A900" />
    <path d="M106 52 L106 41 Q110 38 114 41 L114 52 Z" fill="#1D1B16" />

    {/* Left Green Parrot */}
    <g transform="translate(46,32)">
      <path d="M-14 14 C-22 19 -28 23 -32 26 C-24 22 -14 17 -8 12 Z" fill="#0D736B" />
      <ellipse cx="0" cy="5" rx="11" ry="8" transform="rotate(-18)" fill="#16A34A" />
      <circle cx="9" cy="-4" r="6" fill="#22C55E" />
      <path d="M4 -1 Q9 2 14 -2" stroke="#D83E84" stroke-width="1.6" fill="none" />
      <path d="M14 -6 C20 -6 21 -1 17 2 C15 0 14 -2 13 -3 Z" fill="#E11D48" />
      <circle cx="11" cy="-5" r="1.2" fill="#1D1B16" />
    </g>

    {/* Right Green Parrot (Mirrored) */}
    <g transform="translate(174,32) scale(-1,1)">
      <path d="M-14 14 C-22 19 -28 23 -32 26 C-24 22 -14 17 -8 12 Z" fill="#0D736B" />
      <ellipse cx="0" cy="5" rx="11" ry="8" transform="rotate(-18)" fill="#16A34A" />
      <circle cx="9" cy="-4" r="6" fill="#22C55E" />
      <path d="M4 -1 Q9 2 14 -2" stroke="#D83E84" stroke-width="1.6" fill="none" />
      <path d="M14 -6 C20 -6 21 -1 17 2 C15 0 14 -2 13 -3 Z" fill="#E11D48" />
      <circle cx="11" cy="-5" r="1.2" fill="#1D1B16" />
    </g>

    {/* Madurai Malli Jasmine Buds flanking base */}
    {[16, 70, 150, 204].map((cx) => (
      <g key={cx} transform={`translate(${cx},44)`}>
        <circle cx="0" cy="-3.5" r="2.4" fill="#FFFDF6" stroke="#D8C28D" strokeWidth="0.6" />
        <circle cx="3.2" cy="-1" r="2.4" fill="#FFFFFF" stroke="#D8C28D" strokeWidth="0.6" />
        <circle cx="2" cy="3" r="2.4" fill="#FFFDF6" stroke="#D8C28D" strokeWidth="0.6" />
        <circle cx="-2" cy="3" r="2.4" fill="#FFFFFF" stroke="#D8C28D" strokeWidth="0.6" />
        <circle cx="-3.2" cy="-1" r="2.4" fill="#FFFDF6" stroke="#D8C28D" strokeWidth="0.6" />
        <circle cx="0" cy="0" r="1.6" fill="#F2A900" />
      </g>
    ))}
  </svg>
);

export const CartDirectOrderPanel: React.FC<CartDirectOrderPanelProps> = ({
  mode = 'drawer',
  totalPaise,
  shippingPaise,
  useWalletPaise = 0,
  usePoints = 0,
  onOrderSuccess,
}) => {
  const {
    cart,
    products,
    appliedCoupon,
    customer,
    addresses,
    deliveryPincode,
    setDeliveryPincode,
    authFetch,
    recordConfirmedOrder,
    pushToast,
    navigate,
  } = useStore();

  const defaultAddr = addresses.find((a) => a.isDefault) || addresses[0];

  const [name, setName] = useState(customer?.name || defaultAddr?.name || '');
  const [phone, setPhone] = useState(
    customer?.phone && !customer.phone.startsWith('+910000')
      ? customer.phone
      : defaultAddr?.phone || ''
  );
  const [line1, setLine1] = useState(defaultAddr?.line1 || '');
  const [city, setCity] = useState(defaultAddr?.city || 'Madurai');
  const [stateName, setStateName] = useState(defaultAddr?.state || 'Tamil Nadu');
  const [pincode, setPincode] = useState(defaultAddr?.pincode || deliveryPincode || '625001');
  const [deliverySlot, setDeliverySlot] = useState<DeliverySlotId>('morning');
  const [packagingStyle, setPackagingStyle] = useState<PackagingStyleId>('standard');
  const [note, setNote] = useState('');
  const [previewOpen, setPreviewOpen] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [errorMsg, setErrorMsg] = useState('');

  // Keep pincode synced when user updates saved address
  useEffect(() => {
    if (deliveryPincode && deliveryPincode !== pincode) {
      setPincode(deliveryPincode);
    }
  }, [deliveryPincode]); // eslint-disable-line react-hooks/exhaustive-deps

  // Auto-fill when signed-in customer or saved address hydrates
  useEffect(() => {
    if (customer) {
      if (!name.trim() && customer.name) setName(customer.name);
      if (!phone.trim() && customer.phone && !customer.phone.startsWith('+910000')) {
        setPhone(customer.phone);
      }
    }
    if (defaultAddr) {
      if (!line1.trim() && defaultAddr.line1) setLine1(defaultAddr.line1);
      if (!city.trim() && defaultAddr.city) setCity(defaultAddr.city);
      if (defaultAddr.state) setStateName(defaultAddr.state);
    }
  }, [customer, defaultAddr]); // eslint-disable-line react-hooks/exhaustive-deps

  // Live preview of the exact WhatsApp message + Madurai Invoice URL the customer will send
  const liveWhatsappPreview = useMemo(() => {
    const origin = typeof window !== 'undefined' ? window.location.origin : '';
    const items = cart
      .map((line) => {
        const p = products.find((pr) => pr.id === line.productId);
        const v = p?.variants.find((vr) => vr.id === line.variantId);
        if (!p || !v) return null;
        return {
          nameEn: p.nameEn,
          sizeLabel: v.sizeLabel,
          qty: line.qty,
          unitPricePaise: v.pricePaise,
        };
      })
      .filter((x): x is NonNullable<typeof x> => Boolean(x));

    const subtotalPaise = items.reduce((s, it) => s + it.unitPricePaise * it.qty, 0);
    const estimatedTaxPaise = Math.round((totalPaise * 5) / 105);
    return buildWhatsappOrderMessage({
      orderNumber: 'AURA-2026-NEXT',
      invoiceNumber: 'AURA-INV-LIVE',
      invoiceUrl: buildOrderInvoiceUrl(origin, 'AURA-2026-NEXT'),
      trackUrl: buildOrderTrackUrl(origin, 'AURA-2026-NEXT'),
      placedAt: new Date().toISOString(),
      status: 'confirmed',
      customerName: name.trim() || 'Your Name',
      customerPhone: phone.trim() || '+91 XXXXX XXXXX',
      address: {
        line1: line1.trim() || 'Your Street / Landmark',
        city: city.trim() || 'Madurai',
        state: stateName.trim() || 'Tamil Nadu',
        pincode: pincode.trim() || '625001',
      },
      items,
      subtotalPaise: subtotalPaise || totalPaise,
      discountPaise: Math.max(0, subtotalPaise - totalPaise),
      shippingPaise,
      taxPaise: estimatedTaxPaise,
      totalPaise,
      courierName: 'Direct Mill / WhatsApp',
      deliverySlot,
      packagingStyle,
      note: note.trim() || undefined,
    });
  }, [cart, products, name, phone, line1, city, stateName, pincode, totalPaise, shippingPaise, deliverySlot, packagingStyle, note]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg('');

    if (cart.length === 0) {
      setErrorMsg('Your cart is empty. Add at least one item to place an order.');
      return;
    }

    const validation = validateDirectOrderForm({
      name,
      phone,
      line1,
      city,
      state: stateName,
      pincode,
      note,
    });
    if (!validation.ok || !validation.normalizedPhone || !validation.cleanPincode) {
      const msg = validation.error || 'Please complete your delivery details.';
      setErrorMsg(msg);
      pushToast('error', msg);
      return;
    }

    setSubmitting(true);
    try {
      const cleanName = name.trim();
      const cleanLine1 = line1.trim();
      const cleanCity = city.trim();
      const cleanState = stateName.trim() || 'Tamil Nadu';
      const courierName = 'Direct Mill / WhatsApp';
      const combinedNote = composeOrderNoteWithPreferences({
        deliverySlot,
        packagingStyle,
        customNote: note,
      });

      const res = await authFetch('/api/v1/checkout/confirm', {
        method: 'POST',
        headers: {
          'Idempotency-Key': `wa-direct-${Date.now()}-${cart.map((c) => `${c.variantId}:${c.qty}`).join('-')}`,
        },
        body: JSON.stringify({
          lines: cart,
          customerId: customer?.id,
          uid: customer?.uid,
          customerEmail: customer?.email,
          phone: validation.normalizedPhone,
          customerName: cleanName,
          address: {
            id: defaultAddr?.id || `addr-${Date.now()}`,
            customerId: customer?.id || '',
            name: cleanName,
            phone: validation.normalizedPhone,
            line1: cleanLine1,
            city: cleanCity,
            state: cleanState,
            pincode: validation.cleanPincode,
            isDefault: true,
          },
          paymentMethod: 'direct',
          source: 'whatsapp',
          couponCode: appliedCoupon,
          useWalletPaise,
          usePoints,
          selectedCourierName: courierName,
          selectedShippingPaise: 0,
          deliverySlot,
          packagingStyle,
          giftMessage: combinedNote,
        }),
      });

      const parsed = await parseApiJsonResponse<{
        ok?: boolean;
        order?: Order;
        invoiceUrl?: string;
        whatsappUrl?: string;
        whatsappMessage?: string;
        customer?: typeof customer;
        addresses?: typeof addresses;
        sessionToken?: string;
        message?: string;
      }>(res);

      if (!parsed.ok || !parsed.data?.order) {
        const err =
          parsed.error ||
          parsed.data?.message ||
          'Order could not be saved right now. Your cart is safely kept — please retry.';
        setErrorMsg(err);
        pushToast('error', err);
        return;
      }

      const data = parsed.data;
      if (typeof window !== 'undefined') {
        try {
          sessionStorage.setItem(
            `aura_wa_order_${data.order!.orderNumber}`,
            JSON.stringify({
              whatsappUrl: data.whatsappUrl || '',
              whatsappMessage: data.whatsappMessage || '',
              invoiceUrl: data.invoiceUrl || '',
              deliverySlot,
              packagingStyle,
            })
          );
        } catch {
          // ignore storage quota errors
        }
      }

      recordConfirmedOrder({
        order: data.order!,
        customer: data.customer,
        addresses: data.addresses,
        sessionToken: data.sessionToken,
      });

      pushToast('success', `Order ${data.order!.orderNumber} saved with Madurai GST Invoice!`);
      onOrderSuccess?.(data.order!.orderNumber);
      navigate(`/order-success/${data.order!.orderNumber}`);
    } catch {
      const msg = 'Unable to reach Aura server right now. Please check your connection and try again.';
      setErrorMsg(msg);
      pushToast('error', msg);
    } finally {
      setSubmitting(false);
    }
  };

  const isDrawer = mode === 'drawer';
  const idPrefix = isDrawer ? 'cart-direct' : 'page-direct';

  return (
    <form
      onSubmit={handleSubmit}
      noValidate
      data-testid="direct-whatsapp-order-form"
      className={
        isDrawer
          ? 'rounded-2xl bg-[#FFFDF8] border border-[#C98A00]/45 overflow-hidden shadow-sm'
          : 'rounded-[24px] bg-[#FFFDF8] border border-[#C98A00]/45 overflow-hidden shadow-sm'
      }
    >
      {/* Madurai Heritage Header Strip */}
      <div className="bg-gradient-to-r from-[#FFF0C4] via-[#FFF8E6] to-[#E6F7F1] border-b border-[#E2B74B]/60 px-4 py-3">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
          <div>
            <p className="text-[10px] font-extrabold uppercase tracking-[0.14em] text-[#931F2D]">
              ஸ்ரீ மீனாட்சி அம்மன் துணை · Madurai Mill Slip
            </p>
            <h3 className={isDrawer ? 'font-display text-sm font-bold text-[#1D1B16]' : 'font-display text-2xl font-bold text-[#1D1B16]'}>
              {isDrawer ? 'Direct WhatsApp + Madurai Invoice' : 'Confirm Delivery — WhatsApp + Madurai Invoice'}
            </h3>
            <p className="text-[11px] text-[#4B2E1A]/80 mt-0.5">
              Zero payment step. Saves to Supabase &amp; Admin and attaches your colorful Madurai GST Invoice.
            </p>
          </div>
          {!isDrawer && <MaduraiHeritageCrest />}
        </div>
        {isDrawer && (
          <div className="mt-1.5 flex justify-center">
            <MaduraiHeritageCrest />
          </div>
        )}
      </div>

      <div className={isDrawer ? 'p-3.5 space-y-3' : 'p-6 space-y-4'}>
        {/* Customer & Delivery Fields */}
        <div className={isDrawer ? 'grid grid-cols-1 gap-2' : 'grid grid-cols-1 sm:grid-cols-2 gap-3'}>
          <label htmlFor={`${idPrefix}-name`} className="block space-y-1">
            <span className="text-[11px] font-bold text-[#4B2E1A]">Full Name *</span>
            <input
              id={`${idPrefix}-name`}
              type="text"
              required
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder="Your full name"
              className="w-full min-h-[38px] px-3 rounded-xl bg-white border border-[#4B2E1A]/20 text-xs font-medium text-[#1D1B16] focus:outline-none focus:border-[#0D736B]"
            />
          </label>

          <label htmlFor={`${idPrefix}-phone`} className="block space-y-1">
            <span className="text-[11px] font-bold text-[#4B2E1A]">Mobile / WhatsApp (+91) *</span>
            <input
              id={`${idPrefix}-phone`}
              type="tel"
              required
              value={phone}
              onChange={(e) => setPhone(e.target.value)}
              placeholder="+91 98765 43210"
              className="w-full min-h-[38px] px-3 rounded-xl bg-white border border-[#4B2E1A]/20 text-xs font-medium text-[#1D1B16] focus:outline-none focus:border-[#0D736B]"
            />
          </label>
        </div>

        <label htmlFor={`${idPrefix}-line1`} className="block space-y-1">
          <span className="text-[11px] font-bold text-[#4B2E1A]">Delivery Address (House / Street / Area) *</span>
          <input
            id={`${idPrefix}-line1`}
            type="text"
            required
            value={line1}
            onChange={(e) => setLine1(e.target.value)}
            placeholder="Door no., street name, landmark"
            className="w-full min-h-[38px] px-3 rounded-xl bg-white border border-[#4B2E1A]/20 text-xs font-medium text-[#1D1B16] focus:outline-none focus:border-[#0D736B]"
          />
        </label>

        <div className={isDrawer ? 'grid grid-cols-2 gap-2' : 'grid grid-cols-1 sm:grid-cols-3 gap-3'}>
          <label htmlFor={`${idPrefix}-city`} className="block space-y-1">
            <span className="text-[11px] font-bold text-[#4B2E1A]">City *</span>
            <input
              id={`${idPrefix}-city`}
              type="text"
              required
              value={city}
              onChange={(e) => setCity(e.target.value)}
              placeholder="Madurai"
              className="w-full min-h-[38px] px-3 rounded-xl bg-white border border-[#4B2E1A]/20 text-xs font-medium text-[#1D1B16] focus:outline-none focus:border-[#0D736B]"
            />
          </label>

          {!isDrawer && (
            <label htmlFor={`${idPrefix}-state`} className="block space-y-1">
              <span className="text-[11px] font-bold text-[#4B2E1A]">State</span>
              <input
                id={`${idPrefix}-state`}
                type="text"
                value={stateName}
                onChange={(e) => setStateName(e.target.value)}
                placeholder="Tamil Nadu"
                className="w-full min-h-[38px] px-3 rounded-xl bg-white border border-[#4B2E1A]/20 text-xs font-medium text-[#1D1B16] focus:outline-none focus:border-[#0D736B]"
              />
            </label>
          )}

          <label htmlFor={`${idPrefix}-pincode`} className="block space-y-1">
            <span className="text-[11px] font-bold text-[#4B2E1A]">6-Digit Pincode *</span>
            <input
              id={`${idPrefix}-pincode`}
              type="text"
              inputMode="numeric"
              maxLength={6}
              required
              value={pincode}
              onChange={(e) => {
                const clean = e.target.value.replace(/\D/g, '').slice(0, 6);
                setPincode(clean);
                if (clean.length === 6) setDeliveryPincode(clean);
                if (clean.startsWith('625')) setCity('Madurai');
              }}
              placeholder="625001"
              className="w-full min-h-[38px] px-3 rounded-xl bg-white border border-[#4B2E1A]/20 font-mono text-xs font-bold text-[#1D1B16] focus:outline-none focus:border-[#0D736B]"
            />
          </label>
        </div>

        {/* 1-Tap Madurai Mill Delivery Window */}
        <div className="space-y-1.5">
          <span className="text-[11px] font-bold text-[#4B2E1A] flex items-center gap-1.5">
            <Clock className="w-3.5 h-3.5 text-[#0D736B]" /> Preferred Delivery Window
          </span>
          <div className="grid grid-cols-3 gap-1.5" role="radiogroup" aria-label="Preferred delivery window">
            {DELIVERY_SLOTS.map((slot) => {
              const active = deliverySlot === slot.id;
              return (
                <button
                  key={slot.id}
                  type="button"
                  onClick={() => setDeliverySlot(slot.id)}
                  data-testid={`slot-${slot.id}`}
                  aria-pressed={active}
                  className={`px-2 py-2 rounded-xl border text-left transition cursor-pointer ${
                    active
                      ? 'bg-[#0D736B] text-[#FFFDF6] border-[#0D736B] shadow-sm'
                      : 'bg-white text-[#1D1B16] border-[#4B2E1A]/20 hover:border-[#0D736B]/50'
                  }`}
                >
                  <div className="text-[11px] font-bold leading-tight">{slot.short}</div>
                  <div className={`text-[9.5px] mt-0.5 ${active ? 'text-[#FFFDF6]/85' : 'text-[#4B2E1A]/65'}`}>
                    {slot.detail}
                  </div>
                </button>
              );
            })}
          </div>
        </div>

        {/* 1-Tap Packaging Touch */}
        <div className="space-y-1.5">
          <span className="text-[11px] font-bold text-[#4B2E1A] flex items-center gap-1.5">
            <Gift className="w-3.5 h-3.5 text-[#C8332B]" /> Mill Packing Touch
          </span>
          <div className="grid grid-cols-2 gap-2" role="radiogroup" aria-label="Mill packing style">
            {PACK_STYLES.map((pk) => {
              const active = packagingStyle === pk.id;
              return (
                <button
                  key={pk.id}
                  type="button"
                  onClick={() => setPackagingStyle(pk.id)}
                  data-testid={`pack-${pk.id}`}
                  aria-pressed={active}
                  className={`px-3 py-2 rounded-xl border text-left transition cursor-pointer ${
                    active
                      ? 'bg-[#931F2D] text-[#FFFDF6] border-[#931F2D] shadow-sm'
                      : 'bg-white text-[#1D1B16] border-[#4B2E1A]/20 hover:border-[#C8332B]/50'
                  }`}
                >
                  <div className="text-[11px] font-bold flex items-center gap-1">
                    {pk.id === 'malli_gift' && <Sparkles className="w-3 h-3 text-[#FBD35B]" />}
                    <span>{pk.label}</span>
                  </div>
                  <div className={`text-[9.5px] mt-0.5 ${active ? 'text-[#FFFDF6]/85' : 'text-[#4B2E1A]/65'}`}>
                    {pk.sub}
                  </div>
                </button>
              );
            })}
          </div>
        </div>

        <label htmlFor={`${idPrefix}-note`} className="block space-y-1">
          <span className="text-[11px] font-bold text-[#4B2E1A]">
            {packagingStyle === 'malli_gift' ? 'Madurai Malli Gift Blessing / Mill Note' : 'Note for Mill (Optional)'}
          </span>
          <input
            id={`${idPrefix}-note`}
            type="text"
            value={note}
            onChange={(e) => setNote(e.target.value)}
            placeholder={
              packagingStyle === 'malli_gift'
                ? 'e.g., Wishing you prosperity & health from Madurai!'
                : 'Landmark, gate instructions, or fresh batch note'
            }
            className="w-full min-h-[36px] px-3 rounded-xl bg-white border border-[#4B2E1A]/20 text-xs text-[#1D1B16] focus:outline-none focus:border-[#0D736B]"
          />
        </label>

        {/* Interactive Live Preview of WhatsApp Message + Madurai Heritage GST Invoice */}
        <div className="rounded-xl border border-[#0D736B]/30 bg-[#F3FAF7] overflow-hidden">
          <button
            type="button"
            onClick={() => setPreviewOpen((v) => !v)}
            data-testid="toggle-wa-invoice-preview"
            className="w-full px-3 py-2 flex items-center justify-between text-left text-[11px] font-bold text-[#164935] hover:bg-[#E6F5EE] cursor-pointer transition"
          >
            <span className="inline-flex items-center gap-1.5">
              <Eye className="w-3.5 h-3.5 text-[#0D736B]" />
              <span>Preview WhatsApp Message &amp; Madurai Invoice Link</span>
            </span>
            {previewOpen ? <ChevronUp className="w-3.5 h-3.5" /> : <ChevronDown className="w-3.5 h-3.5" />}
          </button>

          {previewOpen && (
            <div data-testid="wa-live-preview-box" className="px-3 pb-3 pt-1 space-y-2 border-t border-[#0D736B]/15">
              <pre className="whitespace-pre-wrap font-mono text-[10.5px] leading-relaxed bg-[#E7FFDB] text-[#111B21] p-2.5 rounded-xl border border-[#25D366]/40 max-h-56 overflow-y-auto">
                {liveWhatsappPreview}
              </pre>
              <div className="flex items-center gap-2 text-[10.5px] text-[#4B2E1A] bg-[#FFF8E1] px-2.5 py-1.5 rounded-lg border border-[#E5B95B]">
                <FileText className="w-3.5 h-3.5 text-[#C8332B] shrink-0" />
                <span>
                  Includes your live colorful <strong>Madurai Heritage GST Invoice</strong> (Meenakshi Temple, Parrots &amp; Madurai Malli) ready to open or save as PDF.
                </span>
              </div>
            </div>
          )}
        </div>

        {errorMsg && (
          <div
            role="alert"
            data-testid="direct-order-error"
            className="rounded-xl bg-rose-50 border border-rose-300 px-3 py-2 text-xs font-semibold text-rose-800"
          >
            {errorMsg}
          </div>
        )}

        <button
          type="submit"
          disabled={submitting}
          data-testid="direct-whatsapp-order-btn"
          className="w-full min-h-[48px] px-4 rounded-2xl bg-[#164935] hover:bg-[#0F3828] disabled:opacity-60 text-[#FFFDF6] font-bold text-sm border-2 border-[#1D1B16] shadow-[3px_3px_0_#1D1B16] flex items-center justify-center gap-2 cursor-pointer transition active:translate-y-0.5"
        >
          {submitting ? (
            <>
              <Loader2 className="w-4 h-4 animate-spin" />
              <span>Saving Order &amp; Generating Madurai Invoice...</span>
            </>
          ) : (
            <>
              <MessageCircle className="w-4 h-4 text-[#FBD35B]" />
              <span>Confirm &amp; Send on WhatsApp ({formatINR(totalPaise)})</span>
            </>
          )}
        </button>

        <p className="text-[10px] text-center text-[#4B2E1A]/75 flex items-center justify-center gap-1">
          <ShieldCheck className="w-3.5 h-3.5 text-[#164935] shrink-0" />
          <span>Saved in Supabase &amp; Admin · Colorful Madurai GST Invoice attached automatically</span>
        </p>
      </div>
    </form>
  );
};
