import crypto from 'node:crypto';
import type { RazorpayConfig, StoreSettings } from '../shared/types.ts';

export const DEFAULT_RAZORPAY_CONFIG: RazorpayConfig = {
  enabled: false,
  mode: 'test',
  merchantName: 'Aura Chekku Oil Mill',
  upiIntentEnabled: true,
  autoCapture: true,
  webhookPath: '/api/v1/payments/razorpay/webhook',
};

export interface RazorpayEnvStatus {
  hasKeyId: boolean;
  hasKeySecret: boolean;
  envConfigured: boolean;
  keyId: string | null;
  keyPrefix: string | null;
}

export function getRazorpayEnvStatus(): RazorpayEnvStatus {
  const rawKeyId = (process.env.RAZORPAY_KEY_ID || '').trim();
  const rawKeySecret = (process.env.RAZORPAY_KEY_SECRET || '').trim();
  const isPlaceholderId = !rawKeyId || rawKeyId.includes('xxxxxxxx');
  const isPlaceholderSecret = !rawKeySecret || rawKeySecret === 'MY_RAZORPAY_SECRET';
  const hasKeyId = !isPlaceholderId && rawKeyId.startsWith('rzp_');
  const hasKeySecret = !isPlaceholderSecret && rawKeySecret.length >= 8;
  return {
    hasKeyId,
    hasKeySecret,
    envConfigured: hasKeyId && hasKeySecret,
    keyId: hasKeyId ? rawKeyId : null,
    keyPrefix: hasKeyId ? `${rawKeyId.slice(0, 12)}...` : null,
  };
}

export function getPublicRazorpayStatus(settings: StoreSettings) {
  const cfg = settings.razorpay || DEFAULT_RAZORPAY_CONFIG;
  const env = getRazorpayEnvStatus();
  return {
    enabled: cfg.enabled,
    mode: cfg.mode,
    merchantName: cfg.merchantName || settings.businessName || 'Aura Chekku Oil Mill',
    upiIntentEnabled: cfg.upiIntentEnabled,
    autoCapture: cfg.autoCapture,
    connectedAt: cfg.connectedAt || null,
    webhookPath: cfg.webhookPath || '/api/v1/payments/razorpay/webhook',
    envConfigured: env.envConfigured,
    hasKeyId: env.hasKeyId,
    hasKeySecret: env.hasKeySecret,
    keyId: cfg.enabled && env.envConfigured ? env.keyId : null,
    keyPrefix: env.keyPrefix,
    liveReady: cfg.enabled && env.envConfigured,
  };
}

export function verifyRazorpaySignature(params: {
  razorpayOrderId: string;
  razorpayPaymentId: string;
  razorpaySignature: string;
  keySecret: string;
}): boolean {
  const { razorpayOrderId, razorpayPaymentId, razorpaySignature, keySecret } = params;
  if (!razorpayOrderId || !razorpayPaymentId || !razorpaySignature || !keySecret) {
    return false;
  }
  const payload = `${razorpayOrderId}|${razorpayPaymentId}`;
  const expected = crypto.createHmac('sha256', keySecret).update(payload).digest('hex');
  const a = Buffer.from(expected, 'utf8');
  const b = Buffer.from(razorpaySignature.trim(), 'utf8');
  if (a.length !== b.length) return false;
  return crypto.timingSafeEqual(a, b);
}

export async function createRazorpayRemoteOrder(params: {
  amountPaise: number;
  receipt: string;
  notes?: Record<string, string>;
}): Promise<{ ok: true; order: { id: string; amount: number; currency: string; receipt: string } } | { ok: false; status: number; message: string }> {
  const env = getRazorpayEnvStatus();
  const keySecret = (process.env.RAZORPAY_KEY_SECRET || '').trim();
  if (!env.envConfigured || !env.keyId || !keySecret) {
    return {
      ok: false,
      status: 503,
      message: 'Razorpay server keys (RAZORPAY_KEY_ID / RAZORPAY_KEY_SECRET) are not configured in server environment.',
    };
  }

  const amountPaise = Math.max(100, Math.round(params.amountPaise));
  const auth = Buffer.from(`${env.keyId}:${keySecret}`).toString('base64');

  const response = await fetch('https://api.razorpay.com/v1/orders', {
    method: 'POST',
    headers: {
      Authorization: `Basic ${auth}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({
      amount: amountPaise,
      currency: 'INR',
      receipt: params.receipt.slice(0, 40),
      payment_capture: 1,
      notes: params.notes || {},
    }),
  });

  const data = (await response.json().catch(() => ({}))) as {
    id?: string;
    amount?: number;
    currency?: string;
    receipt?: string;
    error?: { description?: string };
  };

  if (!response.ok || !data.id) {
    return {
      ok: false,
      status: response.status || 502,
      message: data.error?.description || 'Failed to create Razorpay order.',
    };
  }

  return {
    ok: true,
    order: {
      id: data.id,
      amount: data.amount ?? amountPaise,
      currency: data.currency || 'INR',
      receipt: data.receipt || params.receipt,
    },
  };
}
