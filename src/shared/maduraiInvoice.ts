import { formatINR } from './businessRules.ts';
import type { Order, StoreSettings } from './types.ts';

/**
 * Escapes untrusted text before interpolating into HTML/SVG templates.
 */
export function escapeHtml(value: unknown): string {
  return String(value ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

const ONES = [
  '',
  'One',
  'Two',
  'Three',
  'Four',
  'Five',
  'Six',
  'Seven',
  'Eight',
  'Nine',
  'Ten',
  'Eleven',
  'Twelve',
  'Thirteen',
  'Fourteen',
  'Fifteen',
  'Sixteen',
  'Seventeen',
  'Eighteen',
  'Nineteen',
];

const TENS = ['', '', 'Twenty', 'Thirty', 'Forty', 'Fifty', 'Sixty', 'Seventy', 'Eighty', 'Ninety'];

function twoDigitWords(n: number): string {
  if (n === 0) return '';
  if (n < 20) return ONES[n];
  const t = Math.floor(n / 10);
  const o = n % 10;
  return o ? `${TENS[t]} ${ONES[o]}` : TENS[t];
}

function threeDigitWords(n: number): string {
  const h = Math.floor(n / 100);
  const rem = n % 100;
  if (h && rem) return `${ONES[h]} Hundred and ${twoDigitWords(rem)}`;
  if (h) return `${ONES[h]} Hundred`;
  return twoDigitWords(rem);
}

/**
 * Converts an amount in paise to Indian numbering words (Crore, Lakh, Thousand, Hundred).
 */
export function amountToIndianWords(paise: number): string {
  const safe = Math.max(0, Math.round(Number(paise) || 0));
  const rupees = Math.floor(safe / 100);
  const remPaise = safe % 100;

  if (rupees === 0 && remPaise === 0) {
    return 'Rupees Zero Only';
  }

  const parts: string[] = [];
  const crore = Math.floor(rupees / 10000000);
  const lakh = Math.floor((rupees % 10000000) / 100000);
  const thousand = Math.floor((rupees % 100000) / 1000);
  const hundred = rupees % 1000;

  if (crore) parts.push(`${twoDigitWords(crore) || threeDigitWords(crore)} Crore`);
  if (lakh) parts.push(`${twoDigitWords(lakh)} Lakh`);
  if (thousand) parts.push(`${twoDigitWords(thousand)} Thousand`);
  if (hundred) parts.push(threeDigitWords(hundred));

  const rupeeStr = parts.length > 0 ? `Rupees ${parts.join(' ')}` : 'Rupees Zero';
  if (remPaise > 0) {
    return `${rupeeStr} and ${twoDigitWords(remPaise)} Paise Only`;
  }
  return `${rupeeStr} Only`;
}

export interface MaduraiInvoiceRenderParams {
  order: Order;
  settings: StoreSettings;
  invoiceUrl?: string;
  whatsappShareUrl?: string;
}

/**
 * Renders a vibrant, colorful Madurai Heritage GST Tax Invoice featuring:
 * - Madurai Meenakshi Amman Temple Polychrome Rajagopuram panorama
 * - Twin Sacred Green Parrots (பச்சைக் கிளி / Madurai Kili) with coral beaks & rose neck-rings
 * - Madurai Malli (மதுரை மல்லி) jasmine floral thoranam garland & golden kolam borders
 * - Full print-color-exact styling + instant Print/PDF & WhatsApp share toolbar
 */
export function renderMaduraiHeritageInvoiceHtml({
  order,
  settings,
  invoiceUrl,
  whatsappShareUrl,
}: MaduraiInvoiceRenderParams): string {
  const safeBiz = escapeHtml(settings.businessName || 'Aura Chekku Oil Mill');
  const safeLegal = escapeHtml(settings.legalName || 'Aura Chekku Oil Mill');
  const safeAddr = escapeHtml(settings.address || 'Madurai, Tamil Nadu');
  const safeGstin = escapeHtml(settings.gstin || '');
  const safeFssai = escapeHtml(settings.fssaiNumber || '');
  const safePhone = escapeHtml(settings.supportPhone || settings.supportWhatsapp || '');

  const safeInvNo = escapeHtml(order.invoiceNumber);
  const safeOrdNo = escapeHtml(order.orderNumber);
  const placedDate = new Date(order.placedAt || Date.now()).toLocaleDateString('en-IN', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
  });

  const safeCustName = escapeHtml(order.customerName);
  const safeCustPhone = escapeHtml(order.customerPhone);
  const safeCustEmail = escapeHtml(order.customerEmail || '');
  const safeAddress = escapeHtml(
    [order.address?.line1, order.address?.city, order.address?.state]
      .filter(Boolean)
      .join(', ') + (order.address?.pincode ? ` - ${order.address.pincode}` : '')
  );

  const totalDiscountPaise =
    (order.comboDiscountPaise || 0) +
    (order.couponDiscountPaise || 0) +
    (order.walletUsedPaise || 0) +
    (order.pointsDiscountPaise || 0);

  const isTamilNadu = !order.address?.state || /tamil\s*nadu/i.test(order.address.state);
  const halfTaxPaise = Math.round((order.taxPaise || 0) / 2);
  const otherHalfTaxPaise = Math.max(0, (order.taxPaise || 0) - halfTaxPaise);
  const amountWords = escapeHtml(amountToIndianWords(order.totalPaise));

  const giftOrNoteRaw = (order.giftMessage || '').trim();
  const hasMalliGift = /malli gift|மதுரை மல்லி/i.test(giftOrNoteRaw);

  const itemRowsHtml = order.items
    .map((item, idx) => {
      const lineTotal = item.unitPricePaise * item.qty;
      return `
        <tr>
          <td class="idx-col">${idx + 1}</td>
          <td class="item-col">
            <div class="item-name">${escapeHtml(item.nameEn)}</div>
            <div class="item-sub">${item.nameTa ? `${escapeHtml(item.nameTa)} · ` : ''}${escapeHtml(item.sizeLabel)}</div>
          </td>
          <td class="mono-col">${escapeHtml(item.hsnCode || '1513')}</td>
          <td class="mono-col">${escapeHtml(item.batchNumber || 'FRESH')}</td>
          <td class="num-col">${item.qty}</td>
          <td class="num-col">${escapeHtml(formatINR(item.unitPricePaise))}</td>
          <td class="num-col">${item.gstPercent}%</td>
          <td class="num-col amount-cell">${escapeHtml(formatINR(lineTotal))}</td>
        </tr>`;
    })
    .join('');

  const safeInvoiceUrlAttr = escapeHtml(invoiceUrl || '');
  const safeWhatsappHref = whatsappShareUrl ? escapeHtml(whatsappShareUrl) : '';

  return `<!doctype html>
<html lang="en">
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1" />
  <title>Madurai Heritage Tax Invoice ${safeInvNo} · ${safeBiz}</title>
  <style>
    :root {
      --temple-vermilion: #C8332B;
      --temple-crimson: #931F2D;
      --marigold: #F2A900;
      --turmeric: #FBD35B;
      --peacock-teal: #0D736B;
      --parrot-emerald: #178A47;
      --royal-indigo: #1D3B82;
      --lotus-pink: #D83E84;
      --malli-cream: #FFFDF6;
      --sandal-parchment: #FFF6E0;
      --ink: #221912;
      --muted: #5C4430;
    }

    * { box-sizing: border-box; }
    html, body {
      margin: 0;
      padding: 0;
      background: linear-gradient(135deg, #FBF0D9 0%, #F7E1BE 45%, #F0D9C8 100%);
      color: var(--ink);
      font-family: 'Segoe UI', system-ui, -apple-system, 'Noto Sans Tamil', sans-serif;
      -webkit-print-color-adjust: exact;
      print-color-adjust: exact;
    }

    .toolbar {
      max-width: 860px;
      margin: 18px auto 12px;
      padding: 12px 18px;
      border-radius: 16px;
      background: linear-gradient(90deg, #164935 0%, #0D736B 55%, #1D3B82 100%);
      color: #FFFDF6;
      display: flex;
      flex-wrap: wrap;
      align-items: center;
      justify-content: space-between;
      gap: 10px;
      box-shadow: 0 10px 26px rgba(29, 27, 22, 0.16);
    }

    .toolbar-title {
      font-weight: 700;
      font-size: 13px;
      letter-spacing: 0.02em;
    }

    .toolbar-actions {
      display: flex;
      flex-wrap: wrap;
      gap: 8px;
    }

    .tb-btn {
      appearance: none;
      border: none;
      border-radius: 999px;
      padding: 9px 16px;
      font-size: 12px;
      font-weight: 700;
      cursor: pointer;
      text-decoration: none;
      display: inline-flex;
      align-items: center;
      gap: 6px;
      transition: transform 0.12s ease, opacity 0.12s ease;
    }

    .tb-btn:hover { transform: translateY(-1px); }
    .tb-btn-gold { background: #F2A900; color: #1D1B16; }
    .tb-btn-wa { background: #25D366; color: #0B2E19; }
    .tb-btn-ghost { background: rgba(255,253,246,0.18); color: #FFFDF6; border: 1px solid rgba(255,253,246,0.35); }

    .invoice-shell {
      max-width: 860px;
      margin: 0 auto 32px;
      padding: 12px;
      border-radius: 26px;
      background: linear-gradient(135deg, #C8332B 0%, #F2A900 28%, #0D736B 55%, #D83E84 80%, #1D3B82 100%);
      box-shadow: 0 22px 54px rgba(75, 46, 26, 0.22);
    }

    .invoice-card {
      background: var(--malli-cream);
      border-radius: 18px;
      border: 3px double #C98A00;
      overflow: hidden;
      position: relative;
    }

    /* Kanjeevaram temple border ribbon */
    .zari-ribbon {
      height: 10px;
      background: repeating-linear-gradient(
        90deg,
        #C8332B 0 18px,
        #F2A900 18px 32px,
        #0D736B 32px 50px,
        #D83E84 50px 64px,
        #1D3B82 64px 82px,
        #FBD35B 82px 94px
      );
    }

    /* Hero Temple + Parrots + Malli Banner */
    .madurai-hero {
      background: linear-gradient(180deg, #FFF0C4 0%, #FFE4B5 38%, #FFF7E4 100%);
      border-bottom: 2px solid #E8B84B;
      padding: 14px 22px 10px;
      position: relative;
    }

    .auspicious-line {
      text-align: center;
      font-size: 12px;
      font-weight: 800;
      letter-spacing: 0.06em;
      color: var(--temple-crimson);
      margin-bottom: 4px;
    }

    .hero-artwork {
      width: 100%;
      display: block;
      max-height: 205px;
    }

    .brand-bar {
      display: flex;
      flex-wrap: wrap;
      justify-content: space-between;
      align-items: flex-start;
      gap: 16px;
      padding: 16px 26px;
      background: linear-gradient(90deg, rgba(255, 245, 214, 0.9) 0%, rgba(255, 253, 246, 1) 50%, rgba(231, 248, 243, 0.9) 100%);
      border-bottom: 1.5px dashed #D8A22E;
    }

    .brand-left h1 {
      margin: 0;
      font-size: 23px;
      font-weight: 900;
      color: #164935;
      letter-spacing: -0.01em;
    }

    .brand-ta {
      font-size: 13px;
      font-weight: 700;
      color: var(--temple-vermilion);
      margin-top: 2px;
    }

    .brand-meta {
      margin: 6px 0 0;
      font-size: 12px;
      line-height: 1.5;
      color: var(--muted);
    }

    .inv-badge-box {
      text-align: right;
      background: linear-gradient(135deg, #931F2D 0%, #C8332B 60%, #E05E22 100%);
      color: #FFFDF6;
      padding: 12px 18px;
      border-radius: 14px;
      border: 2px solid #FBD35B;
      min-width: 225px;
    }

    .inv-badge-label {
      font-size: 10px;
      letter-spacing: 0.14em;
      text-transform: uppercase;
      color: #FBD35B;
      font-weight: 800;
    }

    .inv-badge-no {
      font-size: 18px;
      font-weight: 900;
      font-family: ui-monospace, SFMono-Regular, Menlo, monospace;
      margin: 2px 0 6px;
    }

    .inv-badge-meta {
      font-size: 11px;
      opacity: 0.95;
      line-height: 1.45;
    }

    .content-body {
      padding: 18px 26px 22px;
    }

    .info-grid {
      display: grid;
      grid-template-columns: 1.35fr 1fr;
      gap: 14px;
      margin-bottom: 18px;
    }

    .info-box {
      border-radius: 14px;
      padding: 13px 15px;
      border: 1.5px solid #E6C77E;
      background: #FFFBF0;
    }

    .info-box.teal {
      background: #F0FAF7;
      border-color: #93D2C5;
    }

    .info-kicker {
      font-size: 10px;
      font-weight: 800;
      text-transform: uppercase;
      letter-spacing: 0.1em;
      color: var(--temple-crimson);
      margin-bottom: 5px;
    }

    .info-box.teal .info-kicker {
      color: var(--peacock-teal);
    }

    .info-strong {
      font-size: 15px;
      font-weight: 800;
      color: var(--ink);
    }

    .info-text {
      font-size: 12px;
      line-height: 1.5;
      color: var(--muted);
      margin-top: 3px;
    }

    .malli-gift-banner {
      margin-bottom: 16px;
      padding: 11px 16px;
      border-radius: 14px;
      background: linear-gradient(90deg, #FFF1F7 0%, #FFF8E1 52%, #E9FBF2 100%);
      border: 1.5px solid #E58BB5;
      display: flex;
      align-items: center;
      gap: 10px;
      font-size: 12.5px;
      color: #4A1931;
    }

    table.items-table {
      width: 100%;
      border-collapse: collapse;
      border-radius: 14px;
      overflow: hidden;
      border: 1.5px solid #D9B052;
      font-size: 12.5px;
    }

    table.items-table thead tr {
      background: linear-gradient(90deg, #164935 0%, #0D736B 55%, #1D3B82 100%);
      color: #FFFDF6;
    }

    table.items-table th {
      padding: 10px 9px;
      text-align: left;
      font-size: 11px;
      font-weight: 800;
      text-transform: uppercase;
      letter-spacing: 0.05em;
    }

    table.items-table td {
      padding: 10px 9px;
      border-bottom: 1px solid #EFE0B8;
      vertical-align: top;
    }

    table.items-table tbody tr:nth-child(even) {
      background: #FFF9EA;
    }

    .item-name { font-weight: 700; color: var(--ink); }
    .item-sub { font-size: 11px; color: var(--muted); margin-top: 2px; }
    .mono-col { font-family: ui-monospace, SFMono-Regular, Menlo, monospace; font-size: 11.5px; color: #3D2D1F; }
    .idx-col { text-align: center !important; font-variant-numeric: tabular-nums; }
    .num-col { text-align: right; font-variant-numeric: tabular-nums; white-space: nowrap; }
    .amount-cell { font-weight: 800; color: #164935; }

    .summary-row {
      display: grid;
      grid-template-columns: 1.15fr 1fr;
      gap: 18px;
      margin-top: 18px;
      align-items: stretch;
    }

    .words-and-seal {
      display: flex;
      flex-direction: column;
      justify-content: space-between;
      gap: 12px;
      background: linear-gradient(135deg, #FFF7E0 0%, #FDF2F8 100%);
      border: 1.5px solid #E5B95B;
      border-radius: 16px;
      padding: 14px 16px;
    }

    .words-title {
      font-size: 10px;
      font-weight: 800;
      text-transform: uppercase;
      letter-spacing: 0.1em;
      color: var(--temple-crimson);
    }

    .words-val {
      font-size: 13px;
      font-weight: 700;
      color: var(--ink);
      margin-top: 3px;
    }

    .seal-row {
      display: flex;
      align-items: center;
      gap: 12px;
      padding-top: 8px;
      border-top: 1px dashed #D9A73E;
    }

    .totals-box {
      border-radius: 16px;
      border: 1.5px solid #0D736B;
      background: #FFFFFF;
      overflow: hidden;
    }

    .totals-line {
      display: flex;
      justify-content: space-between;
      padding: 8px 15px;
      font-size: 12.5px;
      border-bottom: 1px solid #F3E8CE;
      font-variant-numeric: tabular-nums;
    }

    .totals-line.discount { color: #178A47; font-weight: 700; }
    .totals-line.muted { color: var(--muted); font-size: 11.5px; }

    .grand-total {
      display: flex;
      justify-content: space-between;
      align-items: center;
      padding: 13px 15px;
      background: linear-gradient(90deg, #C8332B 0%, #E06B14 55%, #F2A900 100%);
      color: #FFFDF6;
      font-size: 17px;
      font-weight: 900;
      font-variant-numeric: tabular-nums;
    }

    .footer-blessings {
      margin-top: 18px;
      padding: 14px 20px;
      border-radius: 16px;
      background: linear-gradient(90deg, #164935 0%, #0D736B 50%, #1D3B82 100%);
      color: #FFFDF6;
      display: flex;
      flex-wrap: wrap;
      align-items: center;
      justify-content: space-between;
      gap: 10px;
    }

    .footer-blessings .tamil-wish {
      font-size: 13.5px;
      font-weight: 800;
      color: #FBD35B;
    }

    .footer-blessings .sub-wish {
      font-size: 11px;
      opacity: 0.92;
      margin-top: 2px;
    }

    @media (max-width: 680px) {
      .info-grid, .summary-row { grid-template-columns: 1fr; }
      .inv-badge-box { text-align: left; width: 100%; }
      .brand-bar, .content-body { padding: 14px 15px; }
    }

    @media print {
      body { background: #FFFFFF !important; }
      .no-print { display: none !important; }
      .invoice-shell {
        margin: 0;
        padding: 6px;
        box-shadow: none;
        max-width: 100%;
      }
      .invoice-card { border-width: 2px; }
    }
  </style>
</head>
<body>
  <div class="toolbar no-print">
    <div class="toolbar-title">🪔 Madurai Heritage GST Invoice · ${safeInvNo}</div>
    <div class="toolbar-actions">
      <button type="button" class="tb-btn tb-btn-gold" onclick="window.print()">🖨️ Print / Save Colorful PDF</button>
      ${
        safeWhatsappHref
          ? `<a class="tb-btn tb-btn-wa" href="${safeWhatsappHref}" target="_blank" rel="noopener noreferrer">💬 Send Invoice on WhatsApp</a>`
          : ''
      }
      ${
        safeInvoiceUrlAttr
          ? `<button type="button" class="tb-btn tb-btn-ghost" onclick="navigator.clipboard&&navigator.clipboard.writeText('${safeInvoiceUrlAttr}').then(()=>{this.textContent='✓ Link Copied!'})">🔗 Copy Invoice Link</button>`
          : ''
      }
    </div>
  </div>

  <div class="invoice-shell">
    <div class="invoice-card">
      <div class="zari-ribbon"></div>

      <!-- Vibrant Madurai Meenakshi Amman Temple Gopuram + Twin Green Parrots + Madurai Malli Garland -->
      <div class="madurai-hero">
        <div class="auspicious-line">✿ ஸ்ரீ மீனாட்சி அம்மன் துணை · MADURAI HERITAGE WOOD-PRESSED MILL ✿</div>
        <svg class="hero-artwork" viewBox="0 0 820 198" xmlns="http://www.w3.org/2000/svg" role="img" aria-label="Madurai Meenakshi Amman Temple Gopuram flanked by sacred green parrots and Madurai Malli jasmine garland">
          <defs>
            <linearGradient id="skySun" x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%" stop-color="#FFE08A"/>
              <stop offset="55%" stop-color="#FFF2CC"/>
              <stop offset="100%" stop-color="#FFFDF5"/>
            </linearGradient>
            <radialGradient id="templeHalo" cx="50%" cy="62%" r="42%">
              <stop offset="0%" stop-color="#FBD35B" stop-opacity="0.9"/>
              <stop offset="55%" stop-color="#F6A732" stop-opacity="0.32"/>
              <stop offset="100%" stop-color="#F6A732" stop-opacity="0"/>
            </radialGradient>
            <linearGradient id="goldZari" x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%" stop-color="#FFE47A"/>
              <stop offset="50%" stop-color="#F2A900"/>
              <stop offset="100%" stop-color="#B86B00"/>
            </linearGradient>
            <linearGradient id="parrotWing" x1="0" y1="0" x2="1" y2="1">
              <stop offset="0%" stop-color="#22C55E"/>
              <stop offset="55%" stop-color="#15803D"/>
              <stop offset="100%" stop-color="#0D736B"/>
            </linearGradient>
            <linearGradient id="parrotBody" x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%" stop-color="#4ADE80"/>
              <stop offset="65%" stop-color="#16A34A"/>
              <stop offset="100%" stop-color="#15803D"/>
            </linearGradient>
            <!-- Reusable Madurai Malli Jasmine Blossom -->
            <g id="malliFlower">
              <circle cx="0" cy="-7" r="4.6" fill="#FFFFFF" stroke="#D8C9A3" stroke-width="0.7"/>
              <circle cx="6.5" cy="-2" r="4.6" fill="#FFFDF6" stroke="#D8C9A3" stroke-width="0.7"/>
              <circle cx="4.2" cy="5.8" r="4.6" fill="#FFFFFF" stroke="#D8C9A3" stroke-width="0.7"/>
              <circle cx="-4.2" cy="5.8" r="4.6" fill="#FFFDF6" stroke="#D8C9A3" stroke-width="0.7"/>
              <circle cx="-6.5" cy="-2" r="4.6" fill="#FFFFFF" stroke="#D8C9A3" stroke-width="0.7"/>
              <circle cx="0" cy="0" r="3.1" fill="#F2A900"/>
              <circle cx="0" cy="0" r="1.4" fill="#C8332B"/>
            </g>
            <!-- Reusable Green Parrot (Madurai Kili / பச்சைக் கிளி) facing right -->
            <g id="maduraiParrot">
              <!-- Mango-leaf & jasmine perch -->
              <path d="M-38 42 Q 10 26 62 34" stroke="#6B3E1D" stroke-width="4.2" fill="none" stroke-linecap="round"/>
              <ellipse cx="-24" cy="40" rx="14" ry="5" transform="rotate(-18 -24 40)" fill="#16A34A"/>
              <ellipse cx="48" cy="36" rx="13" ry="4.5" transform="rotate(14 48 36)" fill="#15803D"/>
              <!-- Long vibrant tail feathers -->
              <path d="M-12 24 C-36 38 -58 58 -70 74 C-52 66 -28 50 -6 32 Z" fill="#0D736B"/>
              <path d="M-8 26 C-28 42 -48 64 -58 78 C-40 66 -18 48 0 32 Z" fill="#22C55E"/>
              <!-- Plump emerald body -->
              <path d="M-10 18 C-14 -6 4 -24 22 -22 C35 -20 42 -6 36 14 C30 30 6 38 -10 24 Z" fill="url(#parrotBody)"/>
              <!-- Layered turquoise & gold-tipped wing -->
              <path d="M-6 12 C-2 -6 14 -14 26 -6 C28 10 14 24 -4 22 Z" fill="url(#parrotWing)"/>
              <path d="M2 6 C8 -4 18 -6 22 2 C20 12 10 18 0 16 Z" fill="#34D399" opacity="0.55"/>
              <!-- Head -->
              <circle cx="27" cy="-21" r="14.5" fill="#22C55E"/>
              <!-- Rose-ringed neck collar (authentic Madurai Rose-Ringed Parakeet) -->
              <path d="M14 -13 Q26 -7 38 -15" stroke="#D83E84" stroke-width="3.2" fill="none" stroke-linecap="round"/>
              <path d="M16 -10 Q26 -5 36 -12" stroke="#1D1B16" stroke-width="1.3" fill="none" stroke-linecap="round"/>
              <!-- Curved coral-red beak -->
              <path d="M39 -26 C53 -26 57 -15 48 -8 C46 -13 42 -15 37 -15 Z" fill="#E11D48"/>
              <path d="M38 -16 C44 -14 47 -11 45 -8 C40 -9 38 -12 37 -15 Z" fill="#9F1239"/>
              <!-- Bright eye -->
              <circle cx="32" cy="-23" r="3.4" fill="#FFFDF6"/>
              <circle cx="33" cy="-23" r="1.9" fill="#1D1B16"/>
              <circle cx="33.6" cy="-23.7" r="0.6" fill="#FFFFFF"/>
              <!-- Jasmine bud held near beak -->
              <g transform="translate(55,-7) scale(0.72)">
                <use href="#malliFlower"/>
              </g>
              <!-- Claws gripping branch -->
              <path d="M10 30 L12 36 M16 29 L18 35" stroke="#D97706" stroke-width="2.4" stroke-linecap="round"/>
            </g>
          </defs>

          <!-- Radiant Madurai Sunrise Backdrop -->
          <rect x="0" y="0" width="820" height="198" rx="14" fill="url(#skySun)"/>
          <circle cx="410" cy="112" r="145" fill="url(#templeHalo)"/>

          <!-- Sunburst Temple Rays -->
          <g stroke="#F2A900" stroke-width="1.4" opacity="0.32">
            <line x1="410" y1="112" x2="220" y2="28"/>
            <line x1="410" y1="112" x2="275" y2="14"/>
            <line x1="410" y1="112" x2="340" y2="6"/>
            <line x1="410" y1="112" x2="480" y2="6"/>
            <line x1="410" y1="112" x2="545" y2="14"/>
            <line x1="410" y1="112" x2="600" y2="28"/>
          </g>

          <!-- Madurai Malli (Jasmine) Festive Top Thoranam Garland -->
          <path d="M18 14 Q115 44 212 18 Q310 44 410 14 Q510 44 608 18 Q705 44 802 14" stroke="#15803D" stroke-width="3.2" fill="none"/>
          <g>
            <use href="#malliFlower" transform="translate(46,21) scale(0.95)"/>
            <use href="#malliFlower" transform="translate(88,29) scale(1.05)"/>
            <use href="#malliFlower" transform="translate(132,30) scale(1.0)"/>
            <use href="#malliFlower" transform="translate(176,24) scale(0.95)"/>
            <use href="#malliFlower" transform="translate(216,19) scale(0.9)"/>
            <use href="#malliFlower" transform="translate(258,28) scale(0.95)"/>
            <use href="#malliFlower" transform="translate(302,31) scale(0.95)"/>
            <use href="#malliFlower" transform="translate(518,31) scale(0.95)"/>
            <use href="#malliFlower" transform="translate(562,28) scale(0.95)"/>
            <use href="#malliFlower" transform="translate(604,19) scale(0.9)"/>
            <use href="#malliFlower" transform="translate(644,24) scale(0.95)"/>
            <use href="#malliFlower" transform="translate(688,30) scale(1.0)"/>
            <use href="#malliFlower" transform="translate(732,29) scale(1.05)"/>
            <use href="#malliFlower" transform="translate(774,21) scale(0.95)"/>
          </g>
          <!-- Hanging Marigold & Lotus Tassels on Garland -->
          <g>
            <circle cx="110" cy="40" r="4.5" fill="#F2A900"/><circle cx="110" cy="48" r="3.5" fill="#D83E84"/>
            <circle cx="280" cy="40" r="4.2" fill="#F2A900"/><circle cx="280" cy="47" r="3.2" fill="#C8332B"/>
            <circle cx="540" cy="40" r="4.2" fill="#F2A900"/><circle cx="540" cy="47" r="3.2" fill="#C8332B"/>
            <circle cx="710" cy="40" r="4.5" fill="#F2A900"/><circle cx="710" cy="48" r="3.5" fill="#D83E84"/>
          </g>

          <!-- ===== MADURAI MEENAKSHI AMMAN TEMPLE POLYCHROME RAJAGOPURAM (CENTER) ===== -->
          <g id="meenakshiGopuram">
            <!-- Base Mandapam Platform -->
            <rect x="278" y="172" width="264" height="16" rx="3" fill="#931F2D"/>
            <rect x="286" y="166" width="248" height="8" fill="#F2A900"/>
            <!-- Main Entrance Gateway Arch -->
            <rect x="302" y="138" width="216" height="30" fill="#1D3B82"/>
            <rect x="312" y="142" width="196" height="24" fill="#C8332B"/>
            <!-- Sculpted Pillar Niche Dots (Base Tier) -->
            <g fill="#FBD35B">
              <rect x="318" y="146" width="10" height="18" rx="2"/>
              <rect x="334" y="146" width="10" height="18" rx="2"/>
              <rect x="350" y="146" width="10" height="18" rx="2"/>
              <rect x="460" y="146" width="10" height="18" rx="2"/>
              <rect x="476" y="146" width="10" height="18" rx="2"/>
              <rect x="492" y="146" width="10" height="18" rx="2"/>
            </g>
            <!-- Central Sanctum Portal -->
            <path d="M388 168 L388 144 Q410 132 432 144 L432 168 Z" fill="#1D1B16"/>
            <path d="M393 168 L393 147 Q410 138 427 147 L427 168 Z" fill="#F2A900" opacity="0.22"/>
            <!-- Sacred Oil Lamp Flame inside Portal -->
            <path d="M410 147 C414 152 414 157 410 159 C406 157 406 152 410 147 Z" fill="#FBD35B"/>
            <rect x="405" y="159" width="10" height="5" rx="1" fill="#F2A900"/>

            <!-- Tier 2 (Peacock Teal & Lotus Pink) -->
            <polygon points="310,138 510,138 500,118 320,118" fill="#0D736B"/>
            <rect x="318" y="115" width="184" height="5" fill="#F2A900"/>
            <g>
              <circle cx="332" cy="128" r="4" fill="#D83E84"/><circle cx="350" cy="128" r="4" fill="#FBD35B"/>
              <circle cx="368" cy="128" r="4" fill="#D83E84"/><circle cx="386" cy="128" r="4" fill="#FBD35B"/>
              <circle cx="410" cy="127" r="5" fill="#FFFDF6" stroke="#F2A900" stroke-width="1.5"/>
              <circle cx="434" cy="128" r="4" fill="#FBD35B"/><circle cx="452" cy="128" r="4" fill="#D83E84"/>
              <circle cx="470" cy="128" r="4" fill="#FBD35B"/><circle cx="488" cy="128" r="4" fill="#D83E84"/>
            </g>

            <!-- Tier 3 (Vermilion & Royal Indigo) -->
            <polygon points="324,115 496,115 486,96 334,96" fill="#C8332B"/>
            <rect x="332" y="93" width="156" height="5" fill="#FBD35B"/>
            <g>
              <rect x="342" y="100" width="9" height="11" rx="2" fill="#1D3B82"/>
              <rect x="358" y="100" width="9" height="11" rx="2" fill="#16A34A"/>
              <rect x="374" y="100" width="9" height="11" rx="2" fill="#FBD35B"/>
              <rect x="390" y="100" width="9" height="11" rx="2" fill="#D83E84"/>
              <rect x="405" y="99" width="10" height="13" rx="2" fill="#FFFDF6"/>
              <rect x="421" y="100" width="9" height="11" rx="2" fill="#D83E84"/>
              <rect x="437" y="100" width="9" height="11" rx="2" fill="#FBD35B"/>
              <rect x="453" y="100" width="9" height="11" rx="2" fill="#16A34A"/>
              <rect x="469" y="100" width="9" height="11" rx="2" fill="#1D3B82"/>
            </g>

            <!-- Tier 4 (Lotus Magenta & Emerald) -->
            <polygon points="338,93 482,93 473,75 347,75" fill="#D83E84"/>
            <rect x="345" y="72" width="130" height="5" fill="#F2A900"/>
            <g>
              <circle cx="358" cy="84" r="3.6" fill="#FBD35B"/>
              <circle cx="375" cy="84" r="3.6" fill="#22C55E"/>
              <circle cx="392" cy="84" r="3.6" fill="#FFFDF6"/>
              <circle cx="410" cy="84" r="4.2" fill="#1D3B82"/>
              <circle cx="428" cy="84" r="3.6" fill="#FFFDF6"/>
              <circle cx="445" cy="84" r="3.6" fill="#22C55E"/>
              <circle cx="462" cy="84" r="3.6" fill="#FBD35B"/>
            </g>

            <!-- Tier 5 (Royal Indigo & Marigold) -->
            <polygon points="352,72 468,72 460,55 360,55" fill="#1D3B82"/>
            <rect x="358" y="52" width="104" height="4.5" fill="#FBD35B"/>
            <g fill="#FBD35B">
              <circle cx="372" cy="63" r="3.2"/><circle cx="391" cy="63" r="3.2"/>
              <circle cx="410" cy="63" r="3.8" fill="#C8332B"/>
              <circle cx="429" cy="63" r="3.2"/><circle cx="448" cy="63" r="3.2"/>
            </g>

            <!-- Tier 6 (Emerald & Gold Crown Base) -->
            <polygon points="365,52 455,52 448,38 372,38" fill="#15803D"/>
            <rect x="370" y="35" width="80" height="4" fill="#F2A900"/>

            <!-- Barrel-Vaulted Shikhara Crown -->
            <path d="M368 35 C372 19 448 19 452 35 Z" fill="url(#goldZari)" stroke="#931F2D" stroke-width="1.4"/>
            <circle cx="372" cy="31" r="5" fill="#C8332B" stroke="#FBD35B" stroke-width="1.2"/>
            <circle cx="448" cy="31" r="5" fill="#C8332B" stroke="#FBD35B" stroke-width="1.2"/>

            <!-- 7 Sacred Golden Kalasams on Gopuram Crest -->
            <g fill="url(#goldZari)" stroke="#931F2D" stroke-width="0.6">
              <path d="M380 23 L382 14 L384 23 Z"/><circle cx="382" cy="14" r="1.8"/>
              <path d="M390 21 L392 11 L394 21 Z"/><circle cx="392" cy="11" r="2.0"/>
              <path d="M400 20 L402 9 L404 20 Z"/><circle cx="402" cy="9" r="2.1"/>
              <path d="M408 19 L410 6 L412 19 Z"/><circle cx="410" cy="6" r="2.5"/>
              <path d="M416 20 L418 9 L420 20 Z"/><circle cx="418" cy="9" r="2.1"/>
              <path d="M426 21 L428 11 L430 21 Z"/><circle cx="428" cy="11" r="2.0"/>
              <path d="M436 23 L438 14 L440 23 Z"/><circle cx="438" cy="14" r="1.8"/>
            </g>
          </g>

          <!-- ===== LEFT SACRED GREEN PARROT (பச்சைக் கிளி) ===== -->
          <g transform="translate(152, 114) scale(1.06)">
            <use href="#maduraiParrot"/>
          </g>

          <!-- ===== RIGHT SACRED GREEN PARROT (MIRRORED FACING TEMPLE) ===== -->
          <g transform="translate(668, 114) scale(-1.06, 1.06)">
            <use href="#maduraiParrot"/>
          </g>

          <!-- Bottom Madurai Malli & Lotus Floral Border -->
          <g>
            <use href="#malliFlower" transform="translate(36,178) scale(0.9)"/>
            <use href="#malliFlower" transform="translate(238,178) scale(0.85)"/>
            <use href="#malliFlower" transform="translate(582,178) scale(0.85)"/>
            <use href="#malliFlower" transform="translate(784,178) scale(0.9)"/>
          </g>
        </svg>
      </div>

      <!-- Brand & Tax Invoice Header -->
      <div class="brand-bar">
        <div class="brand-left" style="display:flex;align-items:flex-start;gap:14px;">
          <div style="width:84px;height:62px;border-radius:12px;overflow:hidden;border:1.5px solid #c9a227;background:#f6f3ec;flex-shrink:0;">
            <img src="/assets/aistudio/auratm_16afcc77.jpg" alt="${safeBiz} Logo" style="width:100%;height:100%;object-fit:cover;transform:scale(1.36);" />
          </div>
          <div>
            <h1>${safeBiz}</h1>
            <div class="brand-ta">ஆரா மரச்செக்கு எண்ணெய் ஆலை · தூய மதுரை மரச்செக்கு</div>
            <p class="brand-meta">
              ${safeAddr}<br/>
              <strong>GSTIN:</strong> ${safeGstin} &nbsp;·&nbsp; <strong>FSSAI:</strong> ${safeFssai}<br/>
              <strong>WhatsApp &amp; Mill Desk:</strong> ${safePhone}
            </p>
          </div>
        </div>

        <div class="inv-badge-box">
          <div class="inv-badge-label">GST TAX INVOICE · வரி ரசீது</div>
          <div class="inv-badge-no">${safeInvNo}</div>
          <div class="inv-badge-meta">
            Order No: <strong>${safeOrdNo}</strong><br/>
            Date: <strong>${escapeHtml(placedDate)}</strong><br/>
            Mode: <strong>Direct Mill · WhatsApp</strong>
          </div>
        </div>
      </div>

      <!-- Main Invoice Body -->
      <div class="content-body">
        <div class="info-grid">
          <div class="info-box">
            <div class="info-kicker">Billed &amp; Delivered To · வாடிக்கையாளர்</div>
            <div class="info-strong">${safeCustName}</div>
            <div class="info-text">
              Phone: <strong>${safeCustPhone}</strong>${safeCustEmail ? ` · ${safeCustEmail}` : ''}<br/>
              ${safeAddress}
            </div>
          </div>

          <div class="info-box teal">
            <div class="info-kicker">Order &amp; Dispatch Details · விநியோக விபரம்</div>
            <div class="info-strong">Freshly Pressed · Madurai Mill</div>
            <div class="info-text">
              Status: <strong style="text-transform:uppercase;color:#0D736B;">${escapeHtml(order.status.replace(/_/g, ' '))}</strong><br/>
              Place of Supply: <strong>${escapeHtml(order.address?.state || 'Tamil Nadu')}</strong><br/>
              Delivery: <strong>Direct Mill / WhatsApp Coordination</strong>
            </div>
          </div>
        </div>

        ${
          giftOrNoteRaw
            ? `<div class="malli-gift-banner">
                <span style="font-size:18px;">${hasMalliGift ? '🌸' : '📝'}</span>
                <div>
                  <strong>${hasMalliGift ? 'Madurai Malli Gift &amp; Delivery Preference:' : 'Customer Delivery Note:'}</strong>
                  ${escapeHtml(giftOrNoteRaw)}
                </div>
              </div>`
            : ''
        }

        <table class="items-table">
          <thead>
            <tr>
              <th class="idx-col" style="width:36px;">#</th>
              <th>Cold-Pressed Oil / Item</th>
              <th>HSN</th>
              <th>Batch</th>
              <th class="num-col">Qty</th>
              <th class="num-col">Rate</th>
              <th class="num-col">GST</th>
              <th class="num-col">Amount</th>
            </tr>
          </thead>
          <tbody>
            ${itemRowsHtml}
          </tbody>
        </table>

        <div class="summary-row">
          <div class="words-and-seal">
            <div>
              <div class="words-title">Amount In Words (INR)</div>
              <div class="words-val">${amountWords}</div>
            </div>

            <div class="seal-row">
              <!-- Madurai Malli Heritage Certified Seal -->
              <svg width="66" height="66" viewBox="0 0 80 80" xmlns="http://www.w3.org/2000/svg" aria-label="Aura Madurai Verified Stamp">
                <circle cx="40" cy="40" r="36" fill="#FFF8E1" stroke="#C8332B" stroke-width="2.5" stroke-dasharray="4 2"/>
                <circle cx="40" cy="40" r="29" fill="none" stroke="#164935" stroke-width="1.6"/>
                <text x="40" y="29" text-anchor="middle" font-size="7.5" font-weight="800" fill="#C8332B">MADURAI</text>
                <text x="40" y="42" text-anchor="middle" font-size="9" font-weight="900" fill="#164935">100% PURE</text>
                <text x="40" y="54" text-anchor="middle" font-size="7" font-weight="800" fill="#0D736B">CHEKKU OIL</text>
              </svg>
              <div style="font-size:11.5px;line-height:1.45;color:#4B2E1A;">
                <strong>For ${safeLegal}</strong><br/>
                100% Wood-Pressed · Zero Chemicals · Cold Extracted in Madurai.<br/>
                <span style="font-size:10.5px;color:#0D736B;font-weight:700;">Computer-generated GST Tax Invoice · Verified via Supabase</span>
              </div>
            </div>
          </div>

          <div class="totals-box">
            <div class="totals-line">
              <span>Subtotal</span>
              <span>${escapeHtml(formatINR(order.subtotalPaise))}</span>
            </div>
            ${
              totalDiscountPaise > 0
                ? `<div class="totals-line discount">
                    <span>Savings / Discount${order.couponCode ? ` (${escapeHtml(order.couponCode)})` : ''}</span>
                    <span>-${escapeHtml(formatINR(totalDiscountPaise))}</span>
                  </div>`
                : ''
            }
            <div class="totals-line">
              <span>Delivery</span>
              <strong style="color:#178A47;">${order.shippingPaise === 0 ? 'FREE (Direct Mill)' : escapeHtml(formatINR(order.shippingPaise))}</strong>
            </div>
            <div class="totals-line muted">
              <span>Taxable Value</span>
              <span>${escapeHtml(formatINR(order.taxableValuePaise))}</span>
            </div>
            ${
              isTamilNadu
                ? `<div class="totals-line muted">
                    <span>CGST (2.5%) + SGST (2.5%) Included</span>
                    <span>${escapeHtml(formatINR(halfTaxPaise))} + ${escapeHtml(formatINR(otherHalfTaxPaise))}</span>
                  </div>`
                : `<div class="totals-line muted">
                    <span>IGST (5%) Included</span>
                    <span>${escapeHtml(formatINR(order.taxPaise))}</span>
                  </div>`
            }
            <div class="grand-total">
              <span>Grand Total</span>
              <span>${escapeHtml(formatINR(order.totalPaise))}</span>
            </div>
          </div>
        </div>

        <div class="footer-blessings">
          <div style="flex:1;min-width:240px;">
            <div class="tamil-wish">🌸 நன்றி! மீண்டும் வருக · மதுரை மல்லி போல் மணம் வீசும் தூய மரச்செக்கு எண்ணெய் 🦜</div>
            <div class="sub-wish">Thank you for choosing ${safeBiz}, Madurai · Pure Vaagai Wood-Pressed Oils · Keep in a cool, dry place</div>
          </div>
          <div style="font-size:11px;font-weight:800;color:#FBD35B;text-align:right;white-space:nowrap;">
            MADURAI · TAMIL NADU
          </div>
        </div>
      </div>

      <div class="zari-ribbon"></div>
    </div>
  </div>
</body>
</html>`;
}
