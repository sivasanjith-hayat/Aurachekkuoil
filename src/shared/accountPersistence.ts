import type { Address, CartLineInput, Customer, Order } from './types.ts';
import { normalizeIndianPhone } from './businessRules.ts';

export interface CustomerCartRecord {
  customerId: string;
  uid?: string;
  lines: CartLineInput[];
  appliedCoupon?: string;
  updatedAt: string;
}

export function sanitizeCartLines(rawLines: unknown): CartLineInput[] {
  if (!Array.isArray(rawLines)) return [];
  const byVariant = new Map<string, CartLineInput>();
  for (const item of rawLines) {
    if (!item || typeof item !== 'object') continue;
    const raw = item as Partial<CartLineInput>;
    const productId = String(raw.productId || '').trim();
    const variantId = String(raw.variantId || '').trim();
    const qty = Math.floor(Number(raw.qty || 0));
    if (!productId || !variantId || !Number.isFinite(qty) || qty <= 0) continue;
    const subscribeDays = raw.subscribeDays === 15 || raw.subscribeDays === 30 ? raw.subscribeDays : undefined;
    const existing = byVariant.get(variantId);
    if (existing) {
      existing.qty += qty;
      if (subscribeDays) existing.subscribeDays = subscribeDays;
    } else {
      byVariant.set(variantId, {
        productId,
        variantId,
        qty,
        ...(subscribeDays ? { subscribeDays } : {}),
      });
    }
  }
  return Array.from(byVariant.values());
}

/**
 * Merges a signed-in account's persisted server cart with any items the shopper added
 * before signing in (or right after creating an account), deduplicating by variantId.
 */
export function mergeCartLines(serverLines: CartLineInput[], localLines: CartLineInput[]): CartLineInput[] {
  const cleanServer = sanitizeCartLines(serverLines);
  const cleanLocal = sanitizeCartLines(localLines);
  if (cleanServer.length === 0) return cleanLocal;
  if (cleanLocal.length === 0) return cleanServer;

  const merged = new Map<string, CartLineInput>();
  for (const line of cleanServer) {
    merged.set(line.variantId, { ...line });
  }
  for (const line of cleanLocal) {
    const existing = merged.get(line.variantId);
    if (existing) {
      // Keep the larger quantity rather than blindly doubling when the same device reloads
      existing.qty = Math.max(existing.qty, line.qty);
      if (line.subscribeDays) existing.subscribeDays = line.subscribeDays;
    } else {
      merged.set(line.variantId, { ...line });
    }
  }
  return Array.from(merged.values());
}

export interface CustomerMatchQuery {
  customerId?: string;
  uid?: string;
  email?: string;
  phone?: string;
}

/**
 * Finds an existing customer safely by id, account uid, lowercased email,
 * or normalized E.164 phone. Never matches empty strings.
 */
export function matchCustomerAccount(
  customers: Customer[],
  query: CustomerMatchQuery
): Customer | undefined {
  const cleanId = String(query.customerId || '').trim();
  const cleanUid = String(query.uid || '').trim();
  const cleanEmail = String(query.email || '').trim().toLowerCase();
  const normalizedPhone = query.phone ? normalizeIndianPhone(query.phone) : null;

  if (cleanId) {
    const byId = customers.find((c) => c.id === cleanId);
    if (byId) return byId;
  }
  if (cleanUid) {
    const byUid = customers.find((c) => Boolean(c.uid) && c.uid === cleanUid);
    if (byUid) return byUid;
  }
  if (cleanEmail) {
    const byEmail = customers.find(
      (c) => Boolean(c.email) && c.email.trim().toLowerCase() === cleanEmail
    );
    if (byEmail) return byEmail;
  }
  if (normalizedPhone) {
    const byPhone = customers.find((c) => {
      const custPhone = c.phone ? normalizeIndianPhone(c.phone) || c.phone.trim() : '';
      return Boolean(custPhone) && custPhone === normalizedPhone;
    });
    if (byPhone) return byPhone;
  }
  return undefined;
}

/**
 * Returns all orders belonging to a customer across customerId, account uid,
 * customerEmail, and non-empty normalized phone (sorted newest-first).
 * Guards against empty phone/email false matches for new email accounts.
 */
export function filterOrdersForCustomer(orders: Order[], customer: Customer): Order[] {
  const cleanId = String(customer.id || '').trim();
  const cleanUid = String(customer.uid || '').trim();
  const cleanEmail = String(customer.email || '').trim().toLowerCase();
  const normalizedPhone = customer.phone ? normalizeIndianPhone(customer.phone) || customer.phone.trim() : '';

  return orders
    .filter((o) => {
      if (cleanId && o.customerId === cleanId) return true;
      if (cleanUid && o.uid && o.uid === cleanUid) return true;
      if (cleanEmail && o.customerEmail && o.customerEmail.trim().toLowerCase() === cleanEmail) return true;
      if (normalizedPhone) {
        const orderPhone = o.customerPhone ? normalizeIndianPhone(o.customerPhone) || o.customerPhone.trim() : '';
        if (orderPhone && orderPhone === normalizedPhone) return true;
      }
      return false;
    })
    .sort((a, b) => new Date(b.placedAt).getTime() - new Date(a.placedAt).getTime());
}

/**
 * Inserts or updates a customer's saved delivery address (deduplicated by normalized line1 + pincode)
 * so addresses entered during checkout are immediately persisted and retrievable on /account.
 */
export function upsertCustomerAddress(
  addresses: Address[],
  customerId: string,
  incoming: Partial<Address> & { line1: string; city: string; pincode: string }
): { addresses: Address[]; savedAddress: Address; inserted: boolean } {
  const cleanCustomerId = String(customerId || '').trim();
  const normLine1 = String(incoming.line1 || '').trim().toLowerCase().replace(/\s+/g, ' ');
  const normPin = String(incoming.pincode || '').replace(/\D/g, '').slice(0, 6);

  const existing = addresses.find(
    (a) =>
      a.customerId === cleanCustomerId &&
      a.line1.trim().toLowerCase().replace(/\s+/g, ' ') === normLine1 &&
      a.pincode.replace(/\D/g, '').slice(0, 6) === normPin
  );

  if (existing) {
    const updated: Address = {
      ...existing,
      name: incoming.name || existing.name,
      phone: incoming.phone || existing.phone,
      city: incoming.city || existing.city,
      state: incoming.state || existing.state || 'Tamil Nadu',
      line2: incoming.line2 ?? existing.line2,
      landmark: incoming.landmark ?? existing.landmark,
    };
    const nextList = addresses.map((a) => (a.id === existing.id ? updated : a));
    return { addresses: nextList, savedAddress: updated, inserted: false };
  }

  const hasExistingForCustomer = addresses.some((a) => a.customerId === cleanCustomerId);
  const savedAddress: Address = {
    id: incoming.id && !addresses.some((a) => a.id === incoming.id) ? incoming.id : `addr-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
    customerId: cleanCustomerId,
    name: incoming.name || 'Customer',
    phone: incoming.phone || '',
    line1: incoming.line1.trim(),
    line2: incoming.line2 || '',
    landmark: incoming.landmark || '',
    city: incoming.city.trim(),
    state: (incoming.state || 'Tamil Nadu').trim(),
    pincode: normPin || incoming.pincode.trim(),
    isDefault: incoming.isDefault ?? !hasExistingForCustomer,
  };

  const nextList = savedAddress.isDefault
    ? [
        savedAddress,
        ...addresses.map((a) => (a.customerId === cleanCustomerId ? { ...a, isDefault: false } : a)),
      ]
    : [savedAddress, ...addresses];

  return { addresses: nextList, savedAddress, inserted: true };
}
