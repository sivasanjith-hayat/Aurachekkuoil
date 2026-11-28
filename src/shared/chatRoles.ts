import { WHOLESALE_CATALOG_SKUS } from './wholesaleCatalog.ts';

export type ChatRoleId = 'concierge' | 'wholesale' | 'support';
export type ChatModelId = 'gemini-4-hydrogen' | 'gemini-3.1-flash-lite';

export interface ChatTurn {
  id: string;
  role: 'user' | 'model';
  text: string;
  createdAt: string;
  roleId?: ChatRoleId;
  modelUsed?: ChatModelId;
}

export interface ChatRoleConfig {
  id: ChatRoleId;
  titleEn: string;
  titleTa: string;
  subtitleEn: string;
  subtitleTa: string;
  model: ChatModelId;
  startersEn: string[];
  startersTa: string[];
}

export const CHAT_ROLES: Record<ChatRoleId, ChatRoleConfig> = {
  concierge: {
    id: 'concierge',
    titleEn: 'Chekku Oil Advisor',
    titleTa: 'செக்கு எண்ணெய் ஆலோசகர்',
    subtitleEn: 'Cooking, smoke points, health & lab batches',
    subtitleTa: 'சமையல், ஆரோக்கியம் & பரிசோதனை விவரங்கள்',
    model: 'gemini-4-hydrogen',
    startersEn: [
      'Which oil is best for deep frying vs daily tadka?',
      'Compare your 1 L Groundnut Oil vs Chekku Gingelly Oil.',
      'How should I store cold-pressed oils and sprouted kali mixes?',
    ],
    startersTa: [
      'பொரிக்கவும் தினசரி தாளிப்புக்கும் எந்த எண்ணெய் சிறந்தது?',
      'கடலை எண்ணெய் மற்றும் நல்லெண்ணெய் வேறுபாடு என்ன?',
      'முளைகட்டிய களி மாவு எப்படி சமைப்பது?',
    ],
  },
  wholesale: {
    id: 'wholesale',
    titleEn: 'Wholesale Case Planner',
    titleTa: 'மொத்த விற்பனை உதவியாளர்',
    subtitleEn: '2026–27 brochure SKUs & case pack calculator',
    subtitleTa: '2026–27 பட்டியல், பெட்டி & விலை கணக்கு',
    model: 'gemini-4-hydrogen',
    startersEn: [
      'Build a ₹10,000 starter mix of AU-101 to AU-206 cases for a supermarket.',
      'What is the case pack size and rate for Chekku Gingelly Oil 500 mL?',
      'Compare case rates for Sprouted Kali Mixes and Herbal Jaggery Powder.',
    ],
    startersTa: [
      '₹10,000-க்கு சூப்பர் மார்க்கெட் ஆரம்ப பெட்டி பட்டியல் கொடுங்கள்.',
      '500 mL நல்லெண்ணெய் ஒரு பெட்டி விலை என்ன?',
      'முளைகட்டிய களி மாவு மற்றும் மூலிகை நாட்டுச்சர்க்கரை விலை என்ன?',
    ],
  },
  support: {
    id: 'support',
    titleEn: 'Quick Mill Support',
    titleTa: 'விரைவு உதவி',
    subtitleEn: 'Fast answers on shipping, Madurai delivery & Pollachi dispatch',
    subtitleTa: 'டெலிவரி & ஆர்டர் தகவல்கள்',
    model: 'gemini-3.1-flash-lite',
    startersEn: [
      'What is the free courier delivery threshold across India?',
      'Share your FSSAI, GSTIN, and Pollachi mill address.',
      'What happens if a bottle or pouch is damaged during transit?',
    ],
    startersTa: [
      'இலவச டெலிவரி எவ்வளவு ரூபாய்க்கு மேல் கிடைக்கும்?',
      'உங்கள் FSSAI மற்றும் பொள்ளாச்சி முகவரி என்ன?',
      'பயணத்தில் பாட்டில் கசிந்தால் என்ன செய்வது?',
    ],
  },
};

export function resolveChatRole(roleId?: string): ChatRoleConfig {
  if (roleId === 'wholesale') return CHAT_ROLES.wholesale;
  if (roleId === 'support') return CHAT_ROLES.support;
  return CHAT_ROLES.concierge;
}

export function getFallbackChatModel(primary: ChatModelId): ChatModelId {
  return primary === 'gemini-3.1-flash-lite' ? 'gemini-4-hydrogen' : 'gemini-3.1-flash-lite';
}

/**
 * Reverse proxies (such as Cloud Run / AI Studio preview nginx with
 * `proxy_intercept_errors on` for 403/502/503/504) replace JSON bodies with
 * HTTP 200 HTML pages (`warmup.html` / `forbidden.html`) when an API route
 * returns those status codes. Map them to non-intercepted HTTP statuses while
 * keeping the real `upstreamStatus`, `code`, and `message` in the JSON payload.
 */
export function toProxySafeErrorStatus(upstreamStatus: number): number {
  if (upstreamStatus === 403) return 401;
  if (upstreamStatus === 502 || upstreamStatus === 503 || upstreamStatus === 504) return 500;
  return upstreamStatus;
}

export function sanitizeChatHistory(
  raw: unknown,
  maxTurns = 20
): Array<{ role: 'user' | 'model'; text: string }> {
  if (!Array.isArray(raw)) return [];
  const cleaned: Array<{ role: 'user' | 'model'; text: string }> = [];
  for (const item of raw) {
    if (!item || typeof item !== 'object') continue;
    const r = (item as { role?: unknown }).role;
    const t = (item as { text?: unknown }).text;
    if ((r === 'user' || r === 'model') && typeof t === 'string') {
      const trimmed = t.trim();
      if (trimmed.length > 0) {
        cleaned.push({ role: r, text: trimmed.slice(0, 4000) });
      }
    }
  }
  return cleaned.slice(-maxTurns);
}

/**
 * Ensures history passed to Gemini `ai.chats.create` starts with a user turn,
 * strictly alternates user/model turns, and ends with a model turn before the
 * new incoming user message.
 */
export function normalizeGeminiChatHistory(
  history: Array<{ role: 'user' | 'model'; text: string }>
): Array<{ role: 'user' | 'model'; text: string }> {
  const normalized: Array<{ role: 'user' | 'model'; text: string }> = [];
  for (const turn of history) {
    if (normalized.length === 0 && turn.role !== 'user') {
      continue;
    }
    const prev = normalized[normalized.length - 1];
    if (prev && prev.role === turn.role) {
      prev.text = `${prev.text}\n${turn.text}`.slice(0, 4000);
    } else {
      normalized.push({ role: turn.role, text: turn.text });
    }
  }
  if (normalized.length > 0 && normalized[normalized.length - 1].role === 'user') {
    normalized.pop();
  }
  return normalized;
}

export interface ParsedChatApiResponse {
  ok: boolean;
  reply?: string;
  model?: ChatModelId;
  roleId?: ChatRoleId;
  code?: string;
  message?: string;
  needsSessionRefresh?: boolean;
}

export function parseChatApiResponse(input: {
  status: number;
  ok: boolean;
  contentType: string;
  redirected?: boolean;
  responseUrl?: string;
  rawBody: string;
}): ParsedChatApiResponse {
  const contentType = (input.contentType || '').toLowerCase();
  const rawBody = input.rawBody || '';
  const trimmedBody = rawBody.trim();
  const responseUrl = input.responseUrl || '';

  const looksLikeHtml =
    contentType.includes('text/html') ||
    /^<!doctype\s+html/i.test(trimmedBody) ||
    /^<html[\s>]/i.test(trimmedBody);

  const isCookieCheckRedirect =
    responseUrl.includes('__cookie_check') ||
    trimmedBody.includes('__cookie_check');

  const isProxyWarmupPage =
    responseUrl.includes('warmup.html') ||
    /warming up|starting server|please wait|service unavailable/i.test(trimmedBody);

  if (looksLikeHtml || isCookieCheckRedirect) {
    if (isProxyWarmupPage) {
      return {
        ok: false,
        code: 'GEMINI_HIGH_DEMAND',
        message: 'The assistant is temporarily busy or warming up. Please tap Retry in a few seconds.',
      };
    }
    if (isCookieCheckRedirect || input.redirected) {
      return {
        ok: false,
        code: 'SESSION_REFRESH_REQUIRED',
        message: 'Your preview session needs a quick refresh to reconnect the assistant. Reload the page or tap Retry.',
        needsSessionRefresh: true,
      };
    }
    return {
      ok: false,
      code: 'NON_JSON_RESPONSE',
      message: 'The assistant could not be reached right now. Please refresh the page and tap Retry.',
    };
  }

  let parsed: {
    ok?: boolean;
    reply?: string;
    model?: ChatModelId;
    roleId?: ChatRoleId;
    code?: string;
    message?: string;
  } | null = null;

  if (trimmedBody) {
    try {
      const json = JSON.parse(trimmedBody);
      if (json && typeof json === 'object') {
        parsed = json;
      }
    } catch {
      parsed = null;
    }
  }

  if (!parsed) {
    return {
      ok: false,
      code: input.status === 503 ? 'GEMINI_HIGH_DEMAND' : 'INVALID_JSON_RESPONSE',
      message: input.ok
        ? 'The assistant returned an unreadable response. Please tap Retry.'
        : `Assistant service unavailable (HTTP ${input.status}). Please tap Retry.`,
    };
  }

  const replyText = typeof parsed.reply === 'string' ? parsed.reply.trim() : '';
  if (input.ok && (parsed.ok === true || (parsed.ok !== false && replyText.length > 0))) {
    if (!replyText) {
      return {
        ok: false,
        code: 'EMPTY_REPLY',
        message: 'Empty response returned from assistant. Please try again.',
      };
    }
    return {
      ok: true,
      reply: replyText,
      model: parsed.model,
      roleId: parsed.roleId,
    };
  }

  return {
    ok: false,
    code: parsed.code || (input.status === 503 ? 'GEMINI_HIGH_DEMAND' : 'CHAT_REQUEST_FAILED'),
    message:
      (typeof parsed.message === 'string' && parsed.message.trim()) ||
      `Assistant request failed (HTTP ${input.status}). Please tap Retry.`,
  };
}

export interface StoreGroundingContext {
  productsSummary: string;
  activeCoupons: string;
  freeAboveInr: number;
  codFeeInr: number;
  millPhone: string;
  millAddress: string;
  fssaiNumber: string;
  gstin: string;
}

export function buildSystemInstruction(
  roleId: ChatRoleId,
  lang: 'en' | 'ta',
  ctx: StoreGroundingContext
): string {
  const wholesaleTable = WHOLESALE_CATALOG_SKUS.map(
    (s) => `${s.code} | ${s.nameEn} (${s.packSize}) | ${s.casePackLabel} | ₹${s.rateInr}/${s.unitLabel}`
  ).join('\n');

  const commonKnowledge = `
BRAND CONTEXT — AURA CHEKKU OIL MILL (Pollachi, Tamil Nadu):
- Mill Address: ${ctx.millAddress}
- Phone / WhatsApp: ${ctx.millPhone}
- FSSAI License: ${ctx.fssaiNumber} | GSTIN: ${ctx.gstin}
- Delivery: FREE local delivery inside Madurai (625xxx). Free courier delivery across India on orders >= ₹${ctx.freeAboveInr}. Couriers: Delhivery, DTDC, Shiprocket, India Post. Direct mill ordering without online payment steps.
- Active Storefront Coupons: ${ctx.activeCoupons || 'AURA10, FIRST100'}
- Official Brochure Product Catalog (ONLY these products exist in our range):
${ctx.productsSummary}

OFFICIAL WHOLESALE CATALOGUE (EDITION 2026–27):
${wholesaleTable}
`.trim();

  const responseStyle =
    lang === 'ta'
      ? 'Respond primarily in clear, warm Tamil (தமிழ்), using clean product codes and ₹ pricing so numbers stay easy to scan. Keep answers concise (under 180 words unless a full case breakdown is requested).'
      : 'Respond in clear, warm, helpful English (add Tamil ingredient terms briefly where natural). Use clean bullet points and exact ₹ prices/SKU codes. Keep answers concise (under 180 words unless a detailed table/breakdown is requested).';

  if (roleId === 'wholesale') {
    return `You are the **AURA Wholesale Trade & Case Planner** for Aura Chekku Oil Mill, Pollachi.
Help supermarkets, kirana stores, distributors, and caterers pick SKUs strictly from the official 2026–27 Wholesale Catalogue (AU-101 to AU-206).
Always compute exact case math (every oil case holds 12 L: 1 L × 12 pcs or 500 mL × 24 pcs; kali mixes & ragi malt: 12 sets = 24 pcs; jaggery & health mix: 24 pcs) and remind buyers GST is extra on wholesale rates.
Never invent SKUs, pack sizes, or non-brochure oils outside the 12 SKUs below.
${responseStyle}

${commonKnowledge}`;
  }

  if (roleId === 'support') {
    return `You are **Quick Mill Support** for Aura Chekku Oil Mill, Pollachi.
Give fast, accurate, actionable answers on delivery charges, Madurai free delivery, FSSAI/GSTIN compliance, order tracking (/track), leakage/damage claims (photo proof within 48 hours of delivery -> free fresh replacement), and cold-pressed storage.
Never invent order statuses—if a user asks about a specific order number, guide them to open the Track Order page (/track) or enter their order number there.
Keep replies brief and crisp (2–4 short sentences or bullets).
${responseStyle}

${commonKnowledge}`;
  }

  return `You are the **AURA Chekku & Pantry Advisor** for Aura Chekku Oil Mill, Pollachi.
Help families choose strictly from our official AURA range: Chekku Coconut Oil, Chekku Groundnut Oil, Chekku Gingelly Oil, Sprouted Ulundhu Kali Mix, Karuppu Kavuni Sprouted Ulundhan Kali Mix, Sprouted Ragi Malt, Sprouted Vendaya Kali Mix, Herbal Jaggery Powder, and 40+ Ingredient Health Mix.
Only cite Aura products, packs, and prices from the grounded context below. Never recommend oils or products not in this catalog.
${responseStyle}

${commonKnowledge}`;
}
