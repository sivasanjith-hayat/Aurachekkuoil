import { allocateBatchesFEFO } from './businessRules.ts';
import type { Batch, CartLineInput, Product, StockReservation } from './types.ts';

export type VerifiedLineStatus = 'ok' | 'low_stock' | 'insufficient_stock' | 'unavailable';

export interface VerifiedCheckoutLine {
  productId: string;
  variantId: string;
  productName: string;
  sizeLabel: string;
  requestedQty: number;
  liveOnHand: number;
  reservedByOthers: number;
  liveFefoBatchQty: number;
  availableToOrder: number;
  unitPricePaise: number;
  lineTotalPaise: number;
  allocatedBatches: string[];
  status: VerifiedLineStatus;
  message: string;
}

export interface CheckoutVerificationIssue {
  code: 'EMPTY_CART' | 'PRODUCT_UNAVAILABLE' | 'INSUFFICIENT_STOCK' | 'PRICE_CHANGED';
  severity: 'error' | 'warning';
  variantId?: string;
  message: string;
  available?: number;
  requested?: number;
}

export interface CheckoutVerificationInput {
  lines: CartLineInput[];
  products: Product[];
  batches: Batch[];
  reservations?: StockReservation[];
  reservationId?: string;
  clientTotalPaise?: number;
  serverTotalPaise?: number;
  databaseMode?: string;
  verifiedAt?: string;
}

export interface CheckoutVerificationResult {
  ok: boolean;
  canSubmit: boolean;
  verifiedAt: string;
  databaseMode: string;
  items: VerifiedCheckoutLine[];
  issues: CheckoutVerificationIssue[];
  priceChanged: boolean;
  priceDeltaPaise: number;
  summary: string;
}

/**
 * Pure real-time checkout verification utility.
 * Validates every cart line against fresh database inventory (product status,
 * active variant stock, reservations held by other shoppers, and live FEFO batches)
 * plus optional client-vs-server total drift detection immediately before order submission.
 */
export function verifyCheckoutInventoryAndPricing(
  input: CheckoutVerificationInput
): CheckoutVerificationResult {
  const verifiedAt = input.verifiedAt || new Date().toISOString();
  const databaseMode = input.databaseMode || 'supabase_postgres';
  const lines = Array.isArray(input.lines) ? input.lines : [];
  const items: VerifiedCheckoutLine[] = [];
  const issues: CheckoutVerificationIssue[] = [];

  if (lines.length === 0) {
    issues.push({
      code: 'EMPTY_CART',
      severity: 'error',
      message: 'Your cart is empty. Add at least one product before submitting an order.',
    });
    return {
      ok: false,
      canSubmit: false,
      verifiedAt,
      databaseMode,
      items,
      issues,
      priceChanged: false,
      priceDeltaPaise: 0,
      summary: 'Cart is empty — cannot verify checkout.',
    };
  }

  // Sum quantities currently held by THIS shopper's active reservation so we don't double-penalize them
  const ownReservedByVariant = new Map<string, number>();
  if (input.reservationId && Array.isArray(input.reservations)) {
    const activeResv = input.reservations.find(
      (r) => r.id === input.reservationId && r.status === 'active'
    );
    if (activeResv) {
      for (const ri of activeResv.items || []) {
        ownReservedByVariant.set(
          ri.variantId,
          (ownReservedByVariant.get(ri.variantId) || 0) + Number(ri.qty || 0)
        );
      }
    }
  }

  // Aggregate duplicate cart lines by variantId so cumulative requested qty is checked accurately
  const requestedByVariant = new Map<string, { productId: string; variantId: string; qty: number }>();
  for (const line of lines) {
    const qty = Math.max(1, Math.floor(Number(line.qty || 0)));
    const existing = requestedByVariant.get(line.variantId);
    if (existing) {
      existing.qty += qty;
    } else {
      requestedByVariant.set(line.variantId, {
        productId: line.productId,
        variantId: line.variantId,
        qty,
      });
    }
  }

  for (const line of requestedByVariant.values()) {
    const product = input.products.find((p) => p.id === line.productId);
    const variant = product?.variants.find((v) => v.id === line.variantId);

    if (!product || !variant || product.status !== 'live' || variant.isActive === false) {
      const msg = product
        ? `${product.nameEn}${variant ? ` (${variant.sizeLabel})` : ''} is currently unavailable.`
        : `Item (${line.variantId}) is no longer available in the catalog.`;
      items.push({
        productId: line.productId,
        variantId: line.variantId,
        productName: product?.nameEn || 'Unavailable Product',
        sizeLabel: variant?.sizeLabel || '-',
        requestedQty: line.qty,
        liveOnHand: 0,
        reservedByOthers: 0,
        liveFefoBatchQty: 0,
        availableToOrder: 0,
        unitPricePaise: variant?.pricePaise || 0,
        lineTotalPaise: 0,
        allocatedBatches: [],
        status: 'unavailable',
        message: msg,
      });
      issues.push({
        code: 'PRODUCT_UNAVAILABLE',
        severity: 'error',
        variantId: line.variantId,
        requested: line.qty,
        available: 0,
        message: msg,
      });
      continue;
    }

    const liveOnHand = Math.max(0, Number(variant.onHand || 0));
    const ownHeld = ownReservedByVariant.get(variant.id) || 0;
    const reservedByOthers = Math.max(0, Number(variant.reserved || 0) - ownHeld);
    const liveFefoBatchQty = input.batches
      .filter((b) => b.variantId === variant.id && b.status !== 'exhausted')
      .reduce((sum, b) => sum + Math.max(0, Number(b.qtyAvailable || 0)), 0);
    const fefo = allocateBatchesFEFO(input.batches, variant.id, line.qty);
    const variantNetAvailable = Math.max(0, liveOnHand - reservedByOthers);
    const availableToOrder = Math.min(variantNetAvailable, fefo.ok ? liveFefoBatchQty : fefo.available);

    const lineTotalPaise = variant.pricePaise * line.qty;

    if (availableToOrder < line.qty || !fefo.ok) {
      const msg =
        availableToOrder <= 0
          ? `${product.nameEn} (${variant.sizeLabel}) just sold out in live inventory.`
          : `Only ${availableToOrder} left for ${product.nameEn} (${variant.sizeLabel}), but ${line.qty} requested.`;
      items.push({
        productId: product.id,
        variantId: variant.id,
        productName: product.nameEn,
        sizeLabel: variant.sizeLabel,
        requestedQty: line.qty,
        liveOnHand,
        reservedByOthers,
        liveFefoBatchQty,
        availableToOrder,
        unitPricePaise: variant.pricePaise,
        lineTotalPaise,
        allocatedBatches: [],
        status: 'insufficient_stock',
        message: msg,
      });
      issues.push({
        code: 'INSUFFICIENT_STOCK',
        severity: 'error',
        variantId: variant.id,
        requested: line.qty,
        available: availableToOrder,
        message: msg,
      });
      continue;
    }

    const allocatedBatches = fefo.allocations.map((a) => a.batchNumber);
    const remainingAfterOrder = availableToOrder - line.qty;
    const isLow = remainingAfterOrder <= Math.max(2, Number(variant.minLevel || 0) > 0 ? 3 : 2);

    items.push({
      productId: product.id,
      variantId: variant.id,
      productName: product.nameEn,
      sizeLabel: variant.sizeLabel,
      requestedQty: line.qty,
      liveOnHand,
      reservedByOthers,
      liveFefoBatchQty,
      availableToOrder,
      unitPricePaise: variant.pricePaise,
      lineTotalPaise,
      allocatedBatches,
      status: isLow ? 'low_stock' : 'ok',
      message: isLow
        ? `Verified live (${availableToOrder} left · Batch ${allocatedBatches.join(', ')})`
        : `In stock (${availableToOrder} available · Batch ${allocatedBatches.join(', ')})`,
    });
  }

  let priceChanged = false;
  let priceDeltaPaise = 0;
  if (
    typeof input.clientTotalPaise === 'number' &&
    typeof input.serverTotalPaise === 'number' &&
    input.clientTotalPaise !== input.serverTotalPaise
  ) {
    priceChanged = true;
    priceDeltaPaise = input.serverTotalPaise - input.clientTotalPaise;
    const dir = priceDeltaPaise > 0 ? 'increased' : 'decreased';
    const rupees = (Math.abs(priceDeltaPaise) / 100).toFixed(2);
    issues.push({
      code: 'PRICE_CHANGED',
      severity: 'warning',
      message: `Live order total ${dir} by ₹${rupees} after recalculating with latest database pricing & shipping.`,
    });
  }

  const hasBlockingError = issues.some((i) => i.severity === 'error');
  const ok = !hasBlockingError;

  const summary = hasBlockingError
    ? issues
        .filter((i) => i.severity === 'error')
        .map((i) => i.message)
        .join(' ')
    : priceChanged
      ? `All ${items.length} item(s) verified in live stock, and totals were updated to the latest server price.`
      : `All ${items.length} item(s) verified against live ${databaseMode} inventory.`;

  return {
    ok,
    canSubmit: ok,
    verifiedAt,
    databaseMode,
    items,
    issues,
    priceChanged,
    priceDeltaPaise,
    summary,
  };
}
