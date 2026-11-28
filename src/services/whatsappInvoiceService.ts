import { formatINR } from '../shared/businessRules.ts';
import { amountToIndianWords } from '../shared/maduraiInvoice.ts';
import type { Order, StoreSettings } from '../shared/types.ts';
import {
  buildOrderInvoiceUrl,
  buildOrderTrackUrl,
  buildWhatsappOrderUrl,
  DEFAULT_MILL_ADDRESS,
} from '../shared/whatsappOrder.ts';

export interface LuxuryTextInvoiceOptions {
  settings?: Partial<StoreSettings>;
  origin?: string;
  millWhatsapp?: string | null;
  includeLinks?: boolean;
}

export interface LuxuryTextInvoiceResult {
  orderNumber: string;
  invoiceNumber: string;
  invoiceUrl: string;
  trackUrl: string;
  whatsappUrl: string;
  textInvoice: string;
}

const LEDGER_WIDTH = 42;

/**
 * Strips any Unicode pictographic emoji characters so the generated invoice
 * uses strictly custom text symbols and box-drawing art.
 */
export function stripAllEmojis(raw: unknown): string {
  return String(raw ?? '')
    .replace(/[\p{Extended_Pictographic}\uFE0F]/gu, '')
    .replace(/\s{2,}/g, ' ')
    .trim();
}

function centerLine(text: string, width: number): string {
  const clean = text.trim();
  if (clean.length >= width) return clean.slice(0, width);
  const left = Math.floor((width - clean.length) / 2);
  const right = width - clean.length - left;
  return `${' '.repeat(left)}${clean}${' '.repeat(right)}`;
}

function padRight(text: string, width: number): string {
  if (text.length >= width) return text.slice(0, width);
  return text + ' '.repeat(width - text.length);
}

function padLeft(text: string, width: number): string {
  if (text.length >= width) return text;
  return ' '.repeat(width - text.length) + text;
}

function kvLedgerRow(label: string, value: string, width = LEDGER_WIDTH - 4): string {
  const cleanVal = value.trim();
  const maxLabelLen = Math.max(1, width - cleanVal.length - 1);
  const rawLabel = label.trim();
  const cleanLabel = rawLabel.length > maxLabelLen ? `${rawLabel.slice(0, Math.max(1, maxLabelLen - 1))}.` : rawLabel;
  const gap = Math.max(1, width - cleanLabel.length - cleanVal.length);
  return `│ ${cleanLabel}${' '.repeat(gap)}${cleanVal} │`;
}

function formatIssuedAt(iso?: string): string {
  const d = iso ? new Date(iso) : new Date();
  if (Number.isNaN(d.getTime())) return 'Recent';
  return `${d.toLocaleString('en-IN', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
    hour12: true,
    timeZone: 'Asia/Kolkata',
  })} IST`;
}

/**
 * Generates an artistic, high-end, zero-emoji text-based GST invoice formatted
 * specifically for WhatsApp's native typography (*bold*, _italic_, > quotes,
 * and ```monospace``` box-drawn ledgers) representing Aura Chekku Oil Mill, Madurai.
 */
export function formatLuxuryWhatsappInvoiceText(
  order: Order,
  options: LuxuryTextInvoiceOptions = {}
): string {
  const businessName = stripAllEmojis(options.settings?.businessName || 'AURA CHEKKU OIL MILL').toUpperCase();
  const millAddress = stripAllEmojis(options.settings?.address || DEFAULT_MILL_ADDRESS);
  const gstin = stripAllEmojis(options.settings?.gstin || '33AABCA9842F1Z5');
  const fssai = stripAllEmojis(options.settings?.fssaiNumber || '12423008001942');
  const millPhone = stripAllEmojis(options.settings?.supportPhone || options.settings?.supportWhatsapp || '+91 99435 17648');

  const safeOrderNo = stripAllEmojis(order.orderNumber || order.id);
  const safeInvoiceNo = stripAllEmojis(order.invoiceNumber || `INV-${safeOrderNo}`);
  const safeCustomerName = stripAllEmojis(order.customerName || 'Valued Customer');
  const safeCustomerPhone = stripAllEmojis(order.customerPhone || '');
  const safeStatus = stripAllEmojis((order.status || 'confirmed').replace(/_/g, ' ')).toUpperCase();
  const safeCourier = stripAllEmojis(order.courierName || 'Direct Mill / WhatsApp');
  const safeNote = stripAllEmojis(order.giftMessage || '');

  const placeOfSupply = stripAllEmojis(order.address?.state || 'Tamil Nadu');
  const isTamilNadu = /tamil\s*nadu/i.test(placeOfSupply);
  const fullAddress = [
    stripAllEmojis(order.address?.line1 || ''),
    stripAllEmojis(order.address?.city || ''),
    placeOfSupply,
  ]
    .filter(Boolean)
    .join(', ') + (order.address?.pincode ? ` - ${stripAllEmojis(order.address.pincode)}` : '');

  const totalDiscountPaise =
    (order.comboDiscountPaise || 0) +
    (order.couponDiscountPaise || 0) +
    (order.walletUsedPaise || 0) +
    (order.pointsDiscountPaise || 0);
  const totalQty = (order.items || []).reduce((sum, item) => sum + Math.max(1, Number(item.qty || 1)), 0);
  const halfTaxPaise = Math.round((order.taxPaise || 0) / 2);
  const otherHalfTaxPaise = Math.max(0, (order.taxPaise || 0) - halfTaxPaise);
  const deliveryLabel = order.shippingPaise === 0 ? 'FREE (₹0)' : formatINR(order.shippingPaise);
  const amountWords = amountToIndianWords(order.totalPaise);

  const innerW = LEDGER_WIDTH - 2; // 40 chars inside ║ ... ║

  // 1. Artistic Gopuram & Luxury Brand Crest Plaque (monospace)
  const crestPlaque = [
    '```',
    `╔${'═'.repeat(innerW)}╗`,
    `║${centerLine('· ✦ ╱╲ ✦ ·', innerW)}║`,
    `║${centerLine('▄█████████▄', innerW)}║`,
    `║${centerLine('▄█████████████▄', innerW)}║`,
    `║${centerLine('▄███████▄░▄███████▄', innerW)}║`,
    `║${centerLine(`◈ ${businessName} ◈`, innerW)}║`,
    `║${centerLine('MADURAI · VAAGAI WOOD-PRESSED', innerW)}║`,
    `╠${'═'.repeat(innerW)}╣`,
    `║${centerLine('OFFICIAL GST TAX INVOICE', innerW)}║`,
    `╚${'═'.repeat(innerW)}╝`,
    '```',
  ];

  // 2. Itemized & Tax Ledger Box (monospace)
  const contentW = LEDGER_WIDTH - 4; // 38 chars inside │ ... │
  const ledgerRows: string[] = [
    '```',
    `┌${'─'.repeat(innerW)}┐`,
    `│ ${padRight('#  ITEM', 25)}${padLeft('QTY', 4)}${padLeft('AMOUNT', 9)} │`,
    `├${'─'.repeat(innerW)}┤`,
  ];

  (order.items || []).forEach((item, idx) => {
    const cleanName = stripAllEmojis(item.nameEn || 'Cold-Pressed Oil');
    const shortName = cleanName.length > 22 ? `${cleanName.slice(0, 21)}.` : cleanName;
    const lineAmt = formatINR(item.unitPricePaise * item.qty);
    ledgerRows.push(
      `│ ${padRight(`${idx + 1}.`, 3)}${padRight(shortName, 22)}${padLeft(`x${item.qty}`, 4)}${padLeft(lineAmt, 9)} │`
    );

    const metaBits = [
      stripAllEmojis(item.sizeLabel || ''),
      `${formatINR(item.unitPricePaise)}/u`,
      `GST ${item.gstPercent}%`,
    ].filter(Boolean);
    ledgerRows.push(`│    ${padRight(metaBits.join(' · '), contentW - 3)} │`);

    const traceBits = [
      item.batchNumber ? `Batch ${stripAllEmojis(item.batchNumber)}` : '',
      item.hsnCode ? `HSN ${stripAllEmojis(item.hsnCode)}` : '',
    ].filter(Boolean);
    if (traceBits.length > 0) {
      ledgerRows.push(`│    ${padRight(traceBits.join(' | '), contentW - 3)} │`);
    }
  });

  ledgerRows.push(`├${'─'.repeat(innerW)}┤`);
  ledgerRows.push(kvLedgerRow(`Subtotal (${totalQty} ${totalQty === 1 ? 'unit' : 'units'})`, formatINR(order.subtotalPaise)));

  if (totalDiscountPaise > 0) {
    const discountLabel = order.couponCode
      ? `Savings (${stripAllEmojis(order.couponCode)})`
      : 'Savings / Discount';
    ledgerRows.push(kvLedgerRow(discountLabel, `-${formatINR(totalDiscountPaise)}`));
  }

  ledgerRows.push(kvLedgerRow('Delivery (Direct Mill)', deliveryLabel));
  ledgerRows.push(kvLedgerRow('Taxable Value', formatINR(order.taxableValuePaise)));

  if (isTamilNadu) {
    ledgerRows.push(kvLedgerRow('CGST (2.5%)', formatINR(halfTaxPaise)));
    ledgerRows.push(kvLedgerRow('SGST (2.5%)', formatINR(otherHalfTaxPaise)));
  } else {
    ledgerRows.push(kvLedgerRow('IGST (5%) Included', formatINR(order.taxPaise)));
  }

  ledgerRows.push(`╞${'═'.repeat(innerW)}╡`);
  ledgerRows.push(kvLedgerRow('GRAND TOTAL (INR)', formatINR(order.totalPaise)));
  ledgerRows.push(`└${'─'.repeat(innerW)}┘`);
  ledgerRows.push('```');

  // 3. Assemble Complete WhatsApp Luxury Brand Experience
  const invoiceUrl = buildOrderInvoiceUrl(options.origin, safeOrderNo);
  const trackUrl = buildOrderTrackUrl(options.origin, safeOrderNo);
  const includeLinks = options.includeLinks !== false;

  const sections: string[] = [
    ...crestPlaque,
    '',
    '*✦ ஸ்ரீ மீனாட்சி அம்மன் துணை ✦*',
    '_ஆரா மரச்செக்கு எண்ணெய் ஆலை · தூய மதுரை மரச்செக்கு_',
    '',
    '*❖ INVOICE & ORDER DETAILS*',
    `> ◈ *Invoice No:* ${safeInvoiceNo}`,
    `> ◈ *Order No:* *${safeOrderNo}*`,
    `> ◈ *Issued On:* ${formatIssuedAt(order.placedAt)}`,
    `> ◈ *Order Status:* ${safeStatus}`,
    `> ◈ *Dispatch Mode:* ${safeCourier}`,
    '',
    '*❖ BILLED & DELIVERED TO*',
    `> ◈ *Customer:* ${safeCustomerName}`,
    `> ◈ *Mobile:* ${safeCustomerPhone}`,
    `> ◈ *Address:* ${fullAddress}`,
    `> ◈ *Place of Supply:* ${placeOfSupply}`,
  ];

  if (safeNote) {
    sections.push(`> ◈ *Preferences / Note:* ${safeNote}`);
  }

  sections.push('');
  sections.push('*❖ ITEMIZED TAX LEDGER*');
  sections.push(...ledgerRows);
  sections.push(`_In Words: ${amountWords}_`);

  sections.push('');
  sections.push('*❖ MILL CREDENTIALS & PURITY SEAL*');
  sections.push(`> ◇ *GSTIN:* ${gstin}  |  *FSSAI:* ${fssai}`);
  sections.push(`> ◇ *Mill Desk:* ${millPhone}`);
  sections.push(`> ◇ *Origin:* ${millAddress}`);
  sections.push('_✦ Cold-Pressed Below 42°C · Unrefined · Zero Preservatives ✦_');

  if (includeLinks) {
    sections.push('');
    sections.push('*❖ DIGITAL LINKS*');
    sections.push(`• *Colorful Madurai GST Invoice (Print / PDF):*`);
    sections.push(`  ${invoiceUrl}`);
    sections.push(`• *Track Live Order Status:*`);
    sections.push(`  ${trackUrl}`);
  }

  sections.push('');
  sections.push('━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━');
  sections.push('*நன்றி! மீண்டும் வருக · THANK YOU FOR CHOOSING AURA*');
  sections.push('_Verified in Aura Supabase Ledger · Reply CONFIRM for fresh dispatch._');

  return sections.join('\n');
}

/**
 * Service function that accepts an Order object and returns the complete
 * artistic zero-emoji text invoice payload ready for WhatsApp sharing.
 */
export function generateLuxuryTextInvoice(
  order: Order,
  options: LuxuryTextInvoiceOptions = {}
): LuxuryTextInvoiceResult {
  const safeOrderNo = stripAllEmojis(order.orderNumber || order.id);
  const safeInvoiceNo = stripAllEmojis(order.invoiceNumber || `INV-${safeOrderNo}`);
  const invoiceUrl = buildOrderInvoiceUrl(options.origin, safeOrderNo);
  const trackUrl = buildOrderTrackUrl(options.origin, safeOrderNo);
  const textInvoice = formatLuxuryWhatsappInvoiceText(order, options);
  const whatsappUrl = buildWhatsappOrderUrl(
    options.millWhatsapp ?? options.settings?.supportWhatsapp,
    textInvoice
  );

  return {
    orderNumber: safeOrderNo,
    invoiceNumber: safeInvoiceNo,
    invoiceUrl,
    trackUrl,
    whatsappUrl,
    textInvoice,
  };
}
