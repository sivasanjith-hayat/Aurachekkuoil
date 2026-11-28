import type { Address, CartLineInput, Customer, Order } from './types';

export type AuthProviderKind = 'google' | 'email' | 'phone';

export const BLUEPRINT_ID_REGEX = /^[a-zA-Z0-9_-]+$/;

export function sanitizeBlueprintId(raw: unknown, fallback = 'id-0'): string {
  const cleaned = String(raw || '')
    .trim()
    .replace(/[^a-zA-Z0-9_-]/g, '_')
    .slice(0, 128);
  return cleaned && BLUEPRINT_ID_REGEX.test(cleaned) ? cleaned : fallback;
}

export function clampString(raw: unknown, maxLen: number, fallback = ''): string {
  const s = String(raw ?? '').trim();
  if (!s) return fallback.slice(0, maxLen);
  return s.slice(0, maxLen);
}

export function clampNumber(raw: unknown, minVal: number, maxVal: number): number {
  const n = Number(raw);
  if (!Number.isFinite(n)) return minVal;
  return Math.max(minVal, Math.min(maxVal, Math.round(n)));
}

/**
 * Classifies whether a Firebase Auth error means the provider (Email/Password or Phone)
 * is not yet enabled in the Firebase Console or blocked by environment/billing,
 * so the client can seamlessly fall back to the verified server-side Supabase Auth flow.
 */
export function isFirebaseProviderUnavailableError(err: unknown): boolean {
  const code = typeof err === 'object' && err && 'code' in err ? String((err as { code?: unknown }).code || '') : '';
  const msg = err instanceof Error ? err.message : String(err || '');
  const haystack = `${code} ${msg}`.toLowerCase();
  return (
    haystack.includes('auth/operation-not-allowed') ||
    haystack.includes('auth/configuration-not-found') ||
    haystack.includes('auth/admin-restricted-operation') ||
    haystack.includes('auth/billing-not-enabled') ||
    haystack.includes('auth/captcha-check-failed') ||
    haystack.includes('auth/invalid-app-credential') ||
    haystack.includes('auth/missing-app-credential') ||
    haystack.includes('auth/unauthorized-domain') ||
    haystack.includes('auth/quota-exceeded')
  );
}

export function mapFirebaseAuthErrorMessage(err: unknown, fallback = 'Authentication failed. Please try again.'): string {
  const code = typeof err === 'object' && err && 'code' in err ? String((err as { code?: unknown }).code || '') : '';
  switch (code) {
    case 'auth/popup-closed-by-user':
      return 'Google sign-in popup was closed before finishing.';
    case 'auth/popup-blocked':
      return 'Popup was blocked by your browser. Please allow popups for this site and try again.';
    case 'auth/cancelled-popup-request':
      return 'Another sign-in window is already open. Please finish or close it first.';
    case 'auth/invalid-credential':
    case 'auth/wrong-password':
    case 'auth/user-not-found':
      return 'Invalid email address or password.';
    case 'auth/email-already-in-use':
      return 'An account with this email already exists. Please sign in instead.';
    case 'auth/weak-password':
      return 'Password must be at least 6 characters long.';
    case 'auth/invalid-email':
      return 'Please enter a valid email address.';
    case 'auth/invalid-verification-code':
      return 'Invalid 6-digit verification code. Please check and try again.';
    case 'auth/code-expired':
      return 'Verification code expired. Please request a new OTP.';
    case 'auth/too-many-requests':
      return 'Too many attempts. Please wait a minute and try again.';
    case 'auth/network-request-failed':
      return 'Network error while contacting Google Auth. Check your connection and retry.';
    default:
      if (err instanceof Error && err.message) return err.message;
      return fallback;
  }
}

export function resolveAuthProviderFromFirebase(providerIds: string[]): AuthProviderKind {
  if (providerIds.includes('google.com')) return 'google';
  if (providerIds.includes('phone')) return 'phone';
  return 'email';
}

export interface FirestoreUserProfilePayload {
  uid: string;
  customerId: string;
  name: string;
  email: string;
  phone: string;
  city: string;
  pincode: string;
  auraPoints: number;
  walletPaise: number;
  totalOrders: number;
  totalSpentPaise: number;
  photoURL?: string;
  authProvider: AuthProviderKind;
  createdAt?: unknown;
  updatedAt: unknown;
}

export function buildFirestoreUserProfilePayload(params: {
  uid: string;
  customer: Customer;
  authProvider: AuthProviderKind;
  timestampToken: unknown;
  includeCreatedAt: boolean;
}): FirestoreUserProfilePayload {
  const { uid, customer, authProvider, timestampToken, includeCreatedAt } = params;
  const payload: FirestoreUserProfilePayload = {
    uid: sanitizeBlueprintId(uid),
    customerId: sanitizeBlueprintId(customer.id, `cust_${sanitizeBlueprintId(uid).slice(0, 24)}`),
    name: clampString(customer.name, 120, 'Aura Customer'),
    email: clampString(customer.email, 200, ''),
    phone: clampString(customer.phone, 24, ''),
    city: clampString(customer.city, 80, 'Madurai'),
    pincode: clampString(customer.pincode, 12, '625001'),
    auraPoints: clampNumber(customer.auraPoints, 0, 10_000_000),
    walletPaise: clampNumber(customer.walletPaise, 0, 1_000_000_000),
    totalOrders: clampNumber(customer.totalOrders, 0, 1_000_000),
    totalSpentPaise: clampNumber(customer.totalSpentPaise, 0, 10_000_000_000),
    authProvider,
    updatedAt: timestampToken,
  };
  const photo = clampString(customer.photoURL, 500, '');
  if (photo) {
    payload.photoURL = photo;
  }
  if (includeCreatedAt) {
    payload.createdAt = timestampToken;
  }
  return payload;
}

export interface FirestoreUserCartPayload {
  uid: string;
  customerId: string;
  lines: Array<{
    productId: string;
    variantId: string;
    qty: number;
    subscribeDays?: 15 | 30;
  }>;
  itemsCount: number;
  appliedCoupon: string;
  updatedAt: unknown;
}

export function buildFirestoreUserCartPayload(params: {
  uid: string;
  customerId: string;
  lines: CartLineInput[];
  appliedCoupon: string;
  timestampToken: unknown;
}): FirestoreUserCartPayload {
  const cleanLines = (Array.isArray(params.lines) ? params.lines : [])
    .filter((l) => l && typeof l.productId === 'string' && typeof l.variantId === 'string' && Number(l.qty) > 0)
    .slice(0, 50)
    .map((l) => {
      const entry: { productId: string; variantId: string; qty: number; subscribeDays?: 15 | 30 } = {
        productId: clampString(l.productId, 128, 'prod'),
        variantId: clampString(l.variantId, 128, 'var'),
        qty: clampNumber(l.qty, 1, 99),
      };
      if (l.subscribeDays === 15 || l.subscribeDays === 30) {
        entry.subscribeDays = l.subscribeDays;
      }
      return entry;
    });

  const itemsCount = clampNumber(
    cleanLines.reduce((sum, l) => sum + l.qty, 0),
    0,
    500
  );

  return {
    uid: sanitizeBlueprintId(params.uid),
    customerId: sanitizeBlueprintId(params.customerId),
    lines: cleanLines,
    itemsCount,
    appliedCoupon: clampString(params.appliedCoupon, 40, '').toUpperCase(),
    updatedAt: params.timestampToken,
  };
}

export interface FirestoreUserAddressPayload {
  id: string;
  uid: string;
  customerId: string;
  name: string;
  phone: string;
  line1: string;
  city: string;
  state: string;
  pincode: string;
  isDefault: boolean;
  updatedAt: unknown;
}

export function buildFirestoreUserAddressPayload(params: {
  uid: string;
  customerId: string;
  address: Address;
  timestampToken: unknown;
}): FirestoreUserAddressPayload {
  const { address } = params;
  const rawPin = String(address.pincode || '').replace(/\D/g, '').slice(0, 12);
  return {
    id: sanitizeBlueprintId(address.id, `addr_${Date.now()}`),
    uid: sanitizeBlueprintId(params.uid),
    customerId: sanitizeBlueprintId(params.customerId),
    name: clampString(address.name, 120, 'Aura Customer'),
    phone: clampString(address.phone, 24, ''),
    line1: clampString(address.line1, 300, 'Madurai'),
    city: clampString(address.city, 80, 'Madurai'),
    state: clampString(address.state, 80, 'Tamil Nadu'),
    pincode: rawPin.length >= 6 ? rawPin : '625001',
    isDefault: Boolean(address.isDefault),
    updatedAt: params.timestampToken,
  };
}

const VALID_ORDER_STATUSES = new Set([
  'pending_payment',
  'cod_pending_otp',
  'confirmed',
  'packed',
  'shipped',
  'out_for_delivery',
  'delivered',
  'failed_delivery',
  'rto',
  'rto_received',
  'cancelled',
  'return_requested',
  'returned',
  'refunded',
]);

const VALID_PAYMENT_STATUSES = new Set([
  'none',
  'pending',
  'paid',
  'failed',
  'refunded',
  'cod_due',
  'cod_collected',
]);

const VALID_PAYMENT_METHODS = new Set(['direct', 'upi', 'card', 'netbanking', 'wallet', 'cod']);

export function buildFirestoreOrderPayload(params: {
  uid: string;
  order: Order;
  timestampToken: unknown;
}) {
  const { uid, order, timestampToken } = params;
  const orderId = sanitizeBlueprintId(order.id, `ord_${Date.now()}`);
  const orderNumber = sanitizeBlueprintId(order.orderNumber, `ORD_${Date.now()}`).slice(0, 48);
  const safeStatus = VALID_ORDER_STATUSES.has(order.status) ? order.status : 'confirmed';
  const safePayStatus = VALID_PAYMENT_STATUSES.has(order.paymentStatus) ? order.paymentStatus : 'pending';
  const safePayMethod = VALID_PAYMENT_METHODS.has(order.paymentMethod) ? order.paymentMethod : 'direct';

  return {
    id: orderId,
    orderNumber: orderNumber.length >= 3 ? orderNumber : `ORD_${orderNumber}`,
    invoiceNumber: clampString(order.invoiceNumber || orderNumber, 48, `INV-${orderNumber}`),
    customerId: sanitizeBlueprintId(order.customerId, `cust_${sanitizeBlueprintId(uid).slice(0, 24)}`),
    uid: sanitizeBlueprintId(uid),
    customerName: clampString(order.customerName, 120, 'Aura Customer'),
    customerEmail: clampString(order.customerEmail, 200, ''),
    customerPhone: clampString(order.customerPhone, 24, ''),
    status: safeStatus,
    paymentStatus: safePayStatus,
    paymentMethod: safePayMethod,
    subtotalPaise: clampNumber(order.subtotalPaise, 0, 1_000_000_000),
    shippingPaise: clampNumber(order.shippingPaise, 0, 100_000_000),
    taxPaise: clampNumber(order.taxPaise, 0, 100_000_000),
    totalPaise: clampNumber(order.totalPaise, 0, 1_000_000_000),
    courierName: clampString(order.courierName, 120, 'Aura Mill Direct'),
    source: clampString(order.source, 32, 'website'),
    address: {
      name: clampString(order.address?.name, 120, order.customerName || 'Aura Customer'),
      phone: clampString(order.address?.phone, 24, order.customerPhone || ''),
      line1: clampString(order.address?.line1, 300, ''),
      city: clampString(order.address?.city, 80, 'Madurai'),
      state: clampString(order.address?.state, 80, 'Tamil Nadu'),
      pincode: clampString(order.address?.pincode, 12, '625001'),
    },
    items: (Array.isArray(order.items) ? order.items : []).slice(0, 50).map((it) => ({
      productId: clampString(it.productId, 128, 'prod'),
      variantId: clampString(it.variantId, 128, 'var'),
      nameEn: clampString(it.nameEn, 160, 'Cold-Pressed Oil'),
      sizeLabel: clampString(it.sizeLabel, 40, '1L'),
      qty: clampNumber(it.qty, 1, 99),
      unitPricePaise: clampNumber(it.unitPricePaise, 0, 100_000_000),
    })),
    placedAt: clampString(order.placedAt || new Date().toISOString(), 40),
    createdAt: timestampToken,
    updatedAt: timestampToken,
  };
}

/**
 * Generates a stable signature for cart comparison to prevent real-time
 * onSnapshot -> write -> onSnapshot echo loops.
 */
export function buildCartSignature(lines: CartLineInput[], appliedCoupon: string): string {
  const normalized = (Array.isArray(lines) ? lines : [])
    .map((l) => `${l.productId}:${l.variantId}:${Number(l.qty) || 0}:${l.subscribeDays || 0}`)
    .sort()
    .join('|');
  return `${normalized}::${String(appliedCoupon || '').trim().toUpperCase()}`;
}
