import { GoogleGenAI, ThinkingLevel, type GenerateContentResponse } from '@google/genai';
import {
  buildSystemInstruction,
  getFallbackChatModel,
  normalizeGeminiChatHistory,
  resolveChatRole,
  sanitizeChatHistory,
  type ChatModelId,
  type ChatRoleId,
  type StoreGroundingContext,
} from '../shared/chatRoles.ts';
import type { AuraDatabase } from './seedData.ts';

function getGeminiClient(): GoogleGenAI | null {
  const apiKey = (process.env.GEMINI_API_KEY || '').trim();
  if (!apiKey || apiKey === 'MY_GEMINI_API_KEY') {
    return null;
  }
  return new GoogleGenAI({
    apiKey,
    httpOptions: {
      timeout: 12000,
      headers: {
        'User-Agent': 'aistudio-build',
      },
    },
  });
}

export function buildGroundingFromDb(db: AuraDatabase): StoreGroundingContext {
  const productsSummary = db.products
    .filter((p) => p.status === 'live')
    .map((p) => {
      const variantsText = p.variants
        .map((v) => `${v.sizeLabel}: ₹${Math.round(v.pricePaise / 100)}`)
        .join(', ');
      return `- ${p.nameEn} (${p.nameTa}): ${p.shortTagEn}. Packs: ${variantsText}`;
    })
    .join('\n');

  const activeCoupons = db.siteConfig.coupons
    .filter((c) => c.isActive)
    .map(
      (c) =>
        `${c.code} (${c.type === 'percent' ? `${c.value}% OFF` : `₹${Math.round(c.value / 100)} OFF`}, min order ₹${Math.round(c.minOrderPaise / 100)})`
    )
    .join('; ');

  return {
    productsSummary,
    activeCoupons,
    freeAboveInr: Math.round((db.shippingRule.freeAbovePaise || 149900) / 100),
    codFeeInr: Math.round((db.shippingRule.codFeePaise || 4900) / 100),
    millPhone: db.settings.supportPhone,
    millAddress: db.settings.address,
    fssaiNumber: db.settings.fssaiNumber,
    gstin: db.settings.gstin,
  };
}

export function mapGeminiError(
  err: unknown,
  activeModel?: ChatModelId
): { status: number; code: string; message: string } {
  const rawMsg = err instanceof Error ? err.message : String(err || 'Unknown Gemini API error');
  const statusFromErr = (err as { status?: number })?.status;

  if (
    rawMsg.includes('API_KEY_INVALID') ||
    rawMsg.includes('PERMISSION_DENIED') ||
    rawMsg.includes('GEMINI_API_KEY is not configured') ||
    statusFromErr === 403 ||
    statusFromErr === 401
  ) {
    return {
      status: 403,
      code: 'GEMINI_AUTH_ERROR',
      message: 'Unable to authenticate with Gemini. Please check your GEMINI_API_KEY in the Settings > Secrets panel.',
    };
  }

  if (rawMsg.includes('RESOURCE_EXHAUSTED') || statusFromErr === 429) {
    return {
      status: 429,
      code: 'GEMINI_QUOTA_EXCEEDED',
      message: 'Gemini request quota reached. Please wait a moment or check your billing-enabled API key in Settings > Secrets.',
    };
  }

  if (
    rawMsg.includes('UNAVAILABLE') ||
    rawMsg.includes('high demand') ||
    rawMsg.includes('timed out') ||
    rawMsg.includes('AbortError') ||
    rawMsg.includes('ETIMEDOUT') ||
    statusFromErr === 503 ||
    statusFromErr === 504
  ) {
    const suggestion =
      activeModel === 'gemini-3.1-flash-lite'
        ? 'Please tap Retry in a moment or switch to Oil Advisor (gemini-4-hydrogen).'
        : 'Please tap Retry in a moment or switch to Quick Mill Support (gemini-3.1-flash-lite).';
    return {
      status: 503,
      code: 'GEMINI_HIGH_DEMAND',
      message: `This Gemini model is experiencing temporary high demand. ${suggestion}`,
    };
  }

  if (rawMsg.includes('NOT_FOUND') || statusFromErr === 404) {
    return {
      status: 404,
      code: 'GEMINI_MODEL_NOT_FOUND',
      message: 'The requested Gemini model is unavailable right now. Please try another assistant role.',
    };
  }

  return {
    status: 502,
    code: 'GEMINI_UPSTREAM_ERROR',
    message: `Gemini service returned an error: ${rawMsg.slice(0, 220)}`,
  };
}

function isRetryableTransientError(err: unknown): boolean {
  const mapped = mapGeminiError(err);
  return mapped.status === 503 || mapped.status === 502;
}

async function withRetry<T>(fn: () => Promise<T>, maxAttempts = 2): Promise<T> {
  let lastErr: unknown;
  for (let attempt = 1; attempt <= maxAttempts; attempt++) {
    const startedAt = Date.now();
    try {
      return await fn();
    } catch (err) {
      lastErr = err;
      const elapsedMs = Date.now() - startedAt;
      // Only retry the same model when it failed quickly; slow timeouts should fail over immediately
      if (!isRetryableTransientError(err) || attempt === maxAttempts || elapsedMs > 5000) {
        throw err;
      }
      await new Promise((r) => setTimeout(r, 400 * attempt));
    }
  }
  throw lastErr;
}

function createRoleChatSession(
  ai: GoogleGenAI,
  model: ChatModelId,
  normalizedHistory: Array<{ role: 'user' | 'model'; text: string }>,
  systemInstruction: string
) {
  return ai.chats.create({
    model,
    history: normalizedHistory.map((h) => ({
      role: h.role,
      parts: [{ text: h.text }],
    })),
    config: {
      systemInstruction,
      ...(model === 'gemini-4-hydrogen'
        ? { thinkingConfig: { thinkingLevel: ThinkingLevel.LOW } }
        : {}),
    },
  });
}

export interface ChatInvocationInput {
  db: AuraDatabase;
  message: string;
  history: unknown;
  roleId?: string;
  lang?: 'en' | 'ta';
}

export async function runGeminiChatTurn(input: ChatInvocationInput): Promise<{
  reply: string;
  model: ChatModelId;
  roleId: ChatRoleId;
}> {
  const ai = getGeminiClient();
  if (!ai) {
    throw Object.assign(
      new Error('GEMINI_API_KEY is not configured. Please add your key in the Settings > Secrets panel.'),
      { status: 403 }
    );
  }

  const roleCfg = resolveChatRole(input.roleId);
  const lang: 'en' | 'ta' = input.lang === 'ta' ? 'ta' : 'en';
  const normalizedHistory = normalizeGeminiChatHistory(sanitizeChatHistory(input.history));
  const systemInstruction = buildSystemInstruction(roleCfg.id, lang, buildGroundingFromDb(input.db));

  const candidateModels: ChatModelId[] = [roleCfg.model, getFallbackChatModel(roleCfg.model)];
  let lastErr: unknown = null;

  for (let i = 0; i < candidateModels.length; i++) {
    const model = candidateModels[i];
    try {
      const chat = createRoleChatSession(ai, model, normalizedHistory, systemInstruction);
      const response: GenerateContentResponse = await withRetry(
        () => chat.sendMessage({ message: input.message.trim() }),
        i === 0 ? 2 : 1
      );
      const reply = (response.text || '').trim();
      if (reply) {
        return {
          reply,
          model,
          roleId: roleCfg.id,
        };
      }
      throw new Error('Empty response returned from Gemini.');
    } catch (err) {
      lastErr = err;
      const errMsg = err instanceof Error ? err.message : String(err);
      const errStatus = (err as { status?: number })?.status;
      console.error(`[Gemini Chat] Model ${model} failed (status=${errStatus ?? 'unknown'}):`, errMsg.slice(0, 300));
      if (!isRetryableTransientError(err)) {
        throw err;
      }
    }
  }

  throw lastErr;
}

export async function streamGeminiChatTurn(
  input: ChatInvocationInput,
  onChunk: (textChunk: string) => void
): Promise<{ model: ChatModelId; roleId: ChatRoleId; fullText: string }> {
  const ai = getGeminiClient();
  if (!ai) {
    throw Object.assign(
      new Error('GEMINI_API_KEY is not configured. Please add your key in the Settings > Secrets panel.'),
      { status: 403 }
    );
  }

  const roleCfg = resolveChatRole(input.roleId);
  const lang: 'en' | 'ta' = input.lang === 'ta' ? 'ta' : 'en';
  const normalizedHistory = normalizeGeminiChatHistory(sanitizeChatHistory(input.history));
  const systemInstruction = buildSystemInstruction(roleCfg.id, lang, buildGroundingFromDb(input.db));

  const candidateModels: ChatModelId[] = [roleCfg.model, getFallbackChatModel(roleCfg.model)];
  let lastErr: unknown = null;

  for (let i = 0; i < candidateModels.length; i++) {
    const model = candidateModels[i];
    let emitted = false;
    try {
      const chat = createRoleChatSession(ai, model, normalizedHistory, systemInstruction);
      const stream = await withRetry(
        () => chat.sendMessageStream({ message: input.message.trim() }),
        i === 0 ? 2 : 1
      );

      let fullText = '';
      for await (const chunk of stream) {
        const c = chunk as GenerateContentResponse;
        const textPart = c.text || '';
        if (textPart) {
          emitted = true;
          fullText += textPart;
          onChunk(textPart);
        }
      }

      return {
        model,
        roleId: roleCfg.id,
        fullText,
      };
    } catch (err) {
      lastErr = err;
      const errMsg = err instanceof Error ? err.message : String(err);
      const errStatus = (err as { status?: number })?.status;
      console.error(`[Gemini Chat Stream] Model ${model} failed (status=${errStatus ?? 'unknown'}):`, errMsg.slice(0, 300));
      if (emitted || !isRetryableTransientError(err)) {
        throw err;
      }
    }
  }

  throw lastErr;
}
