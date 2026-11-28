import { formatINR, isValidPincode, normalizeIndianPhone } from './businessRules.ts';
import { amountToIndianWords } from './maduraiInvoice.ts';
import type { Order, StoreSettings } from './types.ts';

export const DEFAULT_MILL_WHATSAPP = '919943517648';
export const DEFAULT_MILL_ADDRESS = '85, E Masi St, Kamarajar Salai, Madurai - 625001, Tamil Nadu';

export type DeliverySlotId = 'morning' | 'evening' | 'anytime';
export type PackagingStyleId = 'standard' | 'malli_gift';
export type WhatsappMessageStyle = 'heritage' | 'express';

export const DELIVERY_SLOT_LABELS: Record<DeliverySlotId, string> = {
  morning: 'Morning Fresh (8 AM - 12 PM)',
  evening: 'Evening Cool (4 PM - 8 PM)',
  anytime: 'Anytime Today',
};

export const PACKAGING_STYLE_LABELS: Record<PackagingStyleId, string> = {
  standard: 'Eco Mill Pack',
  malli_gift: 'Madurai Malli Gift Wrap & Blessing Card',
};

export interface DirectOrderFormInput {
  name: string;
  phone: string;
  line1: string;
  city: string;
  state?: string;
  pincode: string;
  note?: string;
}

export interface DirectOrderValidationResult {
  ok: boolean;
  error?: string;
  normalizedPhone?: string;
  cleanPincode?: string;
}

export interface WhatsappOrderItemSummary {
  nameEn: string;
  sizeLabel: string;
  qty: number;
  unitPricePaise: number;
  batchNumber?: string;
  hsnCode?: string;
}

export interface WhatsappOrderMessageInput {
  orderNumber: string;
  invoiceNumber?: string;
  invoiceUrl?: string;
  trackUrl?: string;
  placedAt?: string;
  status?: string;
  customerName: string;
  customerPhone: string;
  address: {
    line1: string;
    city: string;
    state?: string;
    pincode: string;
  };
  items: WhatsappOrderItemSummary[];
  subtotalPaise: number;
  discountPaise?: number;
  shippingPaise: number;
  taxPaise?: number;
  totalPaise: number;
  couponCode?: string;
  courierName?: string;
  deliverySlot?: DeliverySlotId | string;
  packagingStyle?: PackagingStyleId;
  note?: string;
  businessName?: string;
  millAddress?: string;
  millPhone?: string;
  style?: WhatsappMessageStyle;
}

export interface GeneratedWhatsappOrderTemplate {
  orderNumber: string;
  invoiceNumber: string;
  invoiceUrl: string;
  trackUrl: string;
  whatsappUrl: string;
  message: string;
}

/**
 * Normalizes a WhatsApp phone string to digits-only international format (defaulting 10-digit Indian numbers to 91...).
 */
export function sanitizeWhatsappNumber(raw?: string | null): string {
  const digits = String(raw || '').replace(/\D/g, '');
  if (!digits) return DEFAULT_MILL_WHATSAPP;
  if (digits.length === 10) return `91${digits}`;
  if (digits.length === 11 && digits.startsWith('0')) return `91${digits.slice(1)}`;
  return digits;
}

/**
 * Builds an absolute URL to the colorful Madurai Heritage GST Invoice endpoint.
 */
export function buildOrderInvoiceUrl(origin: string | null | undefined, orderNumberOrId: string): string {
  const cleanOrigin = String(origin || '').replace(/\/+$/, '');
  const path = `/api/v1/orders/${encodeURIComponent(orderNumberOrId)}/invoice`;
  return cleanOrigin ? `${cleanOrigin}${path}` : path;
}

/**
 * Builds an absolute URL to the live Order Tracking page for the given order number.
 */
export function buildOrderTrackUrl(origin: string | null | undefined, orderNumber: string): string {
  const cleanOrigin = String(origin || '').replace(/\/+$/, '');
  const path = `/track?order=${encodeURIComponent(orderNumber)}`;
  return cleanOrigin ? `${cleanOrigin}${path}` : path;
}

/**
 * Combines delivery slot, packaging touch, and custom note into a single order note string persisted on the order.
 */
export function composeOrderNoteWithPreferences(params: {
  deliverySlot?: DeliverySlotId;
  packagingStyle?: PackagingStyleId;
  customNote?: string;
}): string | undefined {
  const segments: string[] = [];
  if (params.deliverySlot && DELIVERY_SLOT_LABELS[params.deliverySlot]) {
    segments.push(`Delivery Slot: ${DELIVERY_SLOT_LABELS[params.deliverySlot]}`);
  }
  if (params.packagingStyle === 'malli_gift') {
    segments.push('Madurai Malli Gift Wrap & Blessing Card (மதுரை மல்லி வாழ்த்து அட்டை)');
  }
  const cleanCustom = String(params.customNote || '').trim();
  if (cleanCustom) {
    segments.push(cleanCustom);
  }
  return segments.length > 0 ? segments.join(' | ') : undefined;
}

/**
 * Validates customer delivery fields required to save an order in Supabase & send on WhatsApp.
 */
export function validateDirectOrderForm(input: DirectOrderFormInput): DirectOrderValidationResult {
  const cleanName = String(input.name || '').trim();
  if (cleanName.length < 2) {
    return { ok: false, error: 'Please enter your full name.' };
  }

  const normalizedPhone = normalizeIndianPhone(input.phone || '');
  if (!normalizedPhone) {
    return { ok: false, error: 'Please enter a valid 10-digit Indian mobile number.' };
  }

  const cleanLine1 = String(input.line1 || '').trim();
  if (cleanLine1.length < 5) {
    return { ok: false, error: 'Please enter your house/street delivery address.' };
  }

  const cleanCity = String(input.city || '').trim();
  if (cleanCity.length < 2) {
    return { ok: false, error: 'Please enter your delivery city.' };
  }

  const cleanPincode = String(input.pincode || '').replace(/\D/g, '').slice(0, 6);
  if (!isValidPincode(cleanPincode)) {
    return { ok: false, error: 'Please enter a valid 6-digit Indian pincode.' };
  }

  return {
    ok: true,
    normalizedPhone,
    cleanPincode,
  };
}

/**
 * Strips Unicode emoji pictographs so WhatsApp order messages remain strictly zero-emoji and executive-grade.
 */
function stripEmojis(text: string): string {
  return text.replace(/[\p{Extended_Pictographic}\uFE0F]/gu, '').replace(/\s{2,}/g, ' ').trim();
}

function padRight(str: string, width: number): string {
  if (str.length >= width) return str.slice(0, width);
  return str + ' '.repeat(width - str.length);
}

function padLeft(str: string, width: number): string {
  if (str.length >= width) return str;
  return ' '.repeat(width - str.length) + str;
}

function formatReceiptRow(label: string, value: string, width = 38): string {
  const cleanLabel = label.trim();
  const cleanValue = value.trim();
  const gap = Math.max(1, width - cleanLabel.length - cleanValue.length);
  return `${cleanLabel}${' '.repeat(gap)}${cleanValue}`;
}

function formatOrderTimestamp(iso?: string): string {
  const date = iso ? new Date(iso) : new Date();
  if (Number.isNaN(date.getTime())) return '';
  return date.toLocaleString('en-IN', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
    hour12: true,
    timeZone: 'Asia/Kolkata',
  });
}

/**
 * Formats a visually rich, strictly zero-emoji, structured WhatsApp order message
 * using box-drawing typography, WhatsApp native bold/italic/blockquotes, and an aligned
 * monospace receipt ledger — complete with summary, amount in words, and direct invoice/tracking links.
 */
export function buildWhatsappOrderMessage(input: WhatsappOrderMessageInput): string {
  const businessTitle = stripEmojis(input.businessName || 'AURA CHEKKU OIL MILL').toUpperCase();
  const millAddress = stripEmojis(input.millAddress || DEFAULT_MILL_ADDRESS);
  const cleanCustomerName = stripEmojis(input.customerName || 'Customer');
  const cleanCustomerPhone = stripEmojis(input.customerPhone || '');
  const cleanNote = input.note ? stripEmojis(input.note) : '';
  const cleanCourier = stripEmojis(input.courierName || 'Direct Mill / WhatsApp');
  const cleanStatus = stripEmojis((input.status || 'confirmed').replace(/_/g, ' ')).toUpperCase();

  const addressParts = [
    stripEmojis(input.address.line1 || ''),
    stripEmojis(input.address.city || ''),
    input.address.state ? stripEmojis(input.address.state) : '',
  ].filter(Boolean);
  const fullAddress = `${addressParts.join(', ')} - ${stripEmojis(input.address.pincode || '')}`;

  const deliveryLabel = input.shippingPaise === 0 ? 'FREE (₹0)' : formatINR(input.shippingPaise);
  const totalQty = input.items.reduce((sum, item) => sum + Math.max(1, Number(item.qty || 1)), 0);

  const resolvedSlot =
    input.deliverySlot && input.deliverySlot in DELIVERY_SLOT_LABELS
      ? DELIVERY_SLOT_LABELS[input.deliverySlot as DeliverySlotId]
      : input.deliverySlot
        ? stripEmojis(String(input.deliverySlot))
        : undefined;

  const placedFormatted = input.placedAt ? formatOrderTimestamp(input.placedAt) : '';

  if (input.style === 'express') {
    const compactItems = input.items.map(
      (item, idx) =>
        `${idx + 1}. ${stripEmojis(item.nameEn)} (${stripEmojis(item.sizeLabel)}) x ${item.qty}  —  *${formatINR(item.unitPricePaise * item.qty)}*`
    );

    const expressLines: string[] = [
      `*${businessTitle} · MADURAI*`,
      '──────────────────────────────',
      `*ORDER:* ${input.orderNumber}${input.invoiceNumber ? `  |  *INV:* ${input.invoiceNumber}` : ''}`,
      '',
      '*ITEMS:*',
      ...compactItems,
      '──────────────────────────────',
      `*TOTAL:* ${formatINR(input.totalPaise)}  (${totalQty} ${totalQty === 1 ? 'unit' : 'units'} · Delivery: ${deliveryLabel})`,
      '',
      `> *Customer:* ${cleanCustomerName} (${cleanCustomerPhone})`,
      `> *Address:* ${fullAddress}`,
    ];

    if (resolvedSlot) expressLines.push(`> *Slot:* ${resolvedSlot}`);
    if (input.packagingStyle === 'malli_gift') {
      expressLines.push(`> *Pack:* ${PACKAGING_STYLE_LABELS.malli_gift}`);
    }
    if (cleanNote) expressLines.push(`> *Note:* ${cleanNote}`);

    if (input.invoiceUrl || input.trackUrl) {
      expressLines.push('');
      expressLines.push('*LINKS:*');
      if (input.invoiceUrl) expressLines.push(`• Madurai GST Invoice: ${input.invoiceUrl}`);
      if (input.trackUrl) expressLines.push(`• Live Order Status: ${input.trackUrl}`);
    }

    return expressLines.join('\n');
  }

  // ===== HERITAGE EDITION (100x VISUALLY RICH, ZERO-EMOJI EDITORIAL RECEIPT) =====
  const TABLE_W = 38;
  const ledgerLines: string[] = [
    '#  ITEM                     QTY    AMT',
    '--------------------------------------',
  ];

  input.items.forEach((item, idx) => {
    const numStr = padRight(String(idx + 1), 3);
    const nameClean = stripEmojis(item.nameEn);
    const shortName = nameClean.length > 22 ? `${nameClean.slice(0, 21)}.` : nameClean;
    const qtyStr = padLeft(`x${item.qty}`, 4);
    const amtStr = padLeft(formatINR(item.unitPricePaise * item.qty), 8);
    ledgerLines.push(`${numStr}${padRight(shortName, 23)}${qtyStr}${amtStr}`);

    const detailParts = [stripEmojis(item.sizeLabel)];
    if (item.batchNumber) detailParts.push(`Batch ${stripEmojis(item.batchNumber)}`);
    if (item.hsnCode) detailParts.push(`HSN ${stripEmojis(item.hsnCode)}`);
    ledgerLines.push(`   ${detailParts.join(' | ')}`);
  });

  ledgerLines.push('--------------------------------------');
  ledgerLines.push(formatReceiptRow(`Subtotal (${totalQty} ${totalQty === 1 ? 'unit' : 'units'})`, formatINR(input.subtotalPaise), TABLE_W));

  if (input.discountPaise && input.discountPaise > 0) {
    const discLabel = input.couponCode ? `Savings (${stripEmojis(input.couponCode)})` : 'Savings / Discount';
    ledgerLines.push(formatReceiptRow(discLabel, `-${formatINR(input.discountPaise)}`, TABLE_W));
  }

  ledgerLines.push(formatReceiptRow('Delivery (Direct Mill)', deliveryLabel, TABLE_W));

  if (input.taxPaise && input.taxPaise > 0) {
    ledgerLines.push(formatReceiptRow('GST Included (5%)', formatINR(input.taxPaise), TABLE_W));
  }

  ledgerLines.push('======================================');
  ledgerLines.push(formatReceiptRow('GRAND TOTAL', formatINR(input.totalPaise), TABLE_W));

  const words = amountToIndianWords(input.totalPaise);

  const lines: string[] = [
    '┏━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━┓',
    `  *${businessTitle} · MADURAI*`,
    '  _ஆரா மரச்செக்கு எண்ணெய் ஆலை_',
    '  _Sri Meenakshi Amman Thunai_',
    '┗━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━┛',
    '',
    '*VANAKKAM | வணக்கம்*',
    '_Fresh Vaagai Wood-Pressed Direct Mill Order_',
    '',
    '*ORDER REFERENCE*',
    `> *Order No:* *${input.orderNumber}*`,
  ];

  if (input.invoiceNumber) {
    lines.push(`> *Invoice No:* ${input.invoiceNumber}`);
  }
  if (placedFormatted) {
    lines.push(`> *Placed On:* ${placedFormatted} IST`);
  }
  lines.push(`> *Status:* ${cleanStatus}  |  *Dispatch:* ${cleanCourier}`);

  lines.push('');
  lines.push('*ORDER SUMMARY*');
  lines.push('```');
  lines.push(...ledgerLines);
  lines.push('```');
  lines.push(`_In Words: ${words}_`);

  lines.push('');
  lines.push('*DELIVERY & PACKING DETAILS*');
  lines.push(`> *Customer:* ${cleanCustomerName}`);
  lines.push(`> *Mobile:* ${cleanCustomerPhone}`);
  lines.push(`> *Address:* ${fullAddress}`);

  if (resolvedSlot) {
    lines.push(`> *Preferred Slot:* ${resolvedSlot}`);
  }
  if (input.packagingStyle === 'malli_gift') {
    lines.push(`> *Mill Packing:* ${PACKAGING_STYLE_LABELS.malli_gift}`);
  }
  if (cleanNote) {
    lines.push(`> *Customer Note:* ${cleanNote}`);
  }

  if (input.invoiceUrl || input.trackUrl) {
    lines.push('');
    lines.push('*DIRECT LINKS*');
    if (input.invoiceUrl) {
      lines.push('• *Madurai Heritage GST Invoice (View / Print PDF):*');
      lines.push(`  ${input.invoiceUrl}`);
    }
    if (input.trackUrl) {
      lines.push('• *Track Live Order Status:*');
      lines.push(`  ${input.trackUrl}`);
    }
  }

  lines.push('');
  lines.push('━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━');
  lines.push('_Saved in Aura Supabase Ledger & Mill Admin Queue._');
  lines.push('_Please reply CONFIRM to schedule fresh dispatch._');
  lines.push(`_${millAddress}_`);

  return lines.join('\n');
}

/**
 * Pure helper that builds the complete structured WhatsApp template, invoice URL, tracking URL,
 * and wa.me handoff link directly from a Supabase Order record.
 */
export function buildWhatsappOrderTemplateFromOrder(
  order: Order,
  options?: {
    origin?: string;
    millWhatsapp?: string | null;
    settings?: Partial<StoreSettings>;
    deliverySlot?: DeliverySlotId | string;
    packagingStyle?: PackagingStyleId;
    style?: WhatsappMessageStyle;
  }
): GeneratedWhatsappOrderTemplate {
  const invoiceUrl = buildOrderInvoiceUrl(options?.origin, order.orderNumber);
  const trackUrl = buildOrderTrackUrl(options?.origin, order.orderNumber);
  const totalDiscountPaise =
    (order.comboDiscountPaise || 0) +
    (order.couponDiscountPaise || 0) +
    (order.walletUsedPaise || 0) +
    (order.pointsDiscountPaise || 0);

  const detectedMalliGift =
    options?.packagingStyle ||
    (/malli gift|மதுரை மல்லி/i.test(order.giftMessage || '') ? 'malli_gift' : undefined);

  const message = buildWhatsappOrderMessage({
    orderNumber: order.orderNumber,
    invoiceNumber: order.invoiceNumber,
    invoiceUrl,
    trackUrl,
    placedAt: order.placedAt,
    status: order.status,
    customerName: order.customerName,
    customerPhone: order.customerPhone,
    address: order.address,
    items: (order.items || []).map((item) => ({
      nameEn: item.nameEn,
      sizeLabel: item.sizeLabel,
      qty: item.qty,
      unitPricePaise: item.unitPricePaise,
      batchNumber: item.batchNumber,
      hsnCode: item.hsnCode,
    })),
    subtotalPaise: order.subtotalPaise,
    discountPaise: totalDiscountPaise,
    shippingPaise: order.shippingPaise,
    taxPaise: order.taxPaise,
    totalPaise: order.totalPaise,
    couponCode: order.couponCode,
    courierName: order.courierName || 'Direct Mill / WhatsApp',
    deliverySlot: options?.deliverySlot,
    packagingStyle: detectedMalliGift,
    note: order.giftMessage,
    businessName: options?.settings?.businessName,
    millAddress: options?.settings?.address,
    millPhone: options?.settings?.supportPhone,
    style: options?.style || 'heritage',
  });

  const whatsappUrl = buildWhatsappOrderUrl(
    options?.millWhatsapp ?? options?.settings?.supportWhatsapp,
    message
  );

  return {
    orderNumber: order.orderNumber,
    invoiceNumber: order.invoiceNumber,
    invoiceUrl,
    trackUrl,
    whatsappUrl,
    message,
  };
}

/**
 * Builds the https://wa.me/<millWhatsapp>?text=<encoded> URL for one-tap WhatsApp ordering.
 */
export function buildWhatsappOrderUrl(
  millWhatsapp: string | null | undefined,
  message: string
): string {
  const digits = sanitizeWhatsappNumber(millWhatsapp);
  return `https://wa.me/${digits}?text=${encodeURIComponent(message)}`;
}
