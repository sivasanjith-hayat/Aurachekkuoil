import type { OrderStatus } from './types.ts';

export type OrderPipelineStage =
  | 'pending'
  | 'processing'
  | 'shipped'
  | 'delivered'
  | 'exception'
  | 'cancelled';

export interface OrderStatusBadgeMeta {
  stage: OrderPipelineStage;
  stageLabel: 'Pending' | 'Processing' | 'Shipped' | 'Delivered' | 'Failed / RTO' | 'Cancelled';
  label: string;
  subLabel?: string;
  badgeClass: string;
  dotClass: string;
  countChipClass: string;
}

export interface OrderPipelineCounts {
  total: number;
  pending: number;
  processing: number;
  shipped: number;
  delivered: number;
  exception: number;
  cancelled: number;
}

const PENDING_STATUSES = new Set<string>(['pending', 'pending_payment', 'cod_pending_otp']);
const PROCESSING_STATUSES = new Set<string>(['processing', 'confirmed', 'packed']);
const SHIPPED_STATUSES = new Set<string>(['shipped', 'out_for_delivery']);
const DELIVERED_STATUSES = new Set<string>(['delivered']);
const EXCEPTION_STATUSES = new Set<string>([
  'failed_delivery',
  'rto',
  'rto_received',
  'return_requested',
  'returned',
  'refunded',
]);
const CANCELLED_STATUSES = new Set<string>(['cancelled']);

export function getOrderStatusBadge(status: OrderStatus | string): OrderStatusBadgeMeta {
  const normalized = String(status || '').trim().toLowerCase();

  if (PENDING_STATUSES.has(normalized)) {
    return {
      stage: 'pending',
      stageLabel: 'Pending',
      label: 'Pending',
      subLabel:
        normalized === 'pending_payment'
          ? 'Payment'
          : normalized === 'cod_pending_otp'
            ? 'COD OTP'
            : undefined,
      badgeClass: 'bg-amber-100 text-amber-900 border-amber-300',
      dotClass: 'bg-amber-500',
      countChipClass: 'bg-amber-50 border-amber-300 text-amber-900',
    };
  }

  if (PROCESSING_STATUSES.has(normalized)) {
    return {
      stage: 'processing',
      stageLabel: 'Processing',
      label: 'Processing',
      subLabel:
        normalized === 'confirmed'
          ? 'Confirmed'
          : normalized === 'packed'
            ? 'Packed'
            : undefined,
      badgeClass: 'bg-blue-100 text-blue-900 border-blue-300',
      dotClass: 'bg-blue-600',
      countChipClass: 'bg-blue-50 border-blue-300 text-blue-900',
    };
  }

  if (SHIPPED_STATUSES.has(normalized)) {
    return {
      stage: 'shipped',
      stageLabel: 'Shipped',
      label: 'Shipped',
      subLabel: normalized === 'out_for_delivery' ? 'Out for Delivery' : undefined,
      badgeClass: 'bg-violet-100 text-violet-900 border-violet-300',
      dotClass: 'bg-violet-600',
      countChipClass: 'bg-violet-50 border-violet-300 text-violet-900',
    };
  }

  if (DELIVERED_STATUSES.has(normalized)) {
    return {
      stage: 'delivered',
      stageLabel: 'Delivered',
      label: 'Delivered',
      badgeClass: 'bg-emerald-100 text-emerald-900 border-emerald-300',
      dotClass: 'bg-emerald-600',
      countChipClass: 'bg-emerald-50 border-emerald-300 text-emerald-900',
    };
  }

  if (CANCELLED_STATUSES.has(normalized)) {
    return {
      stage: 'cancelled',
      stageLabel: 'Cancelled',
      label: 'Cancelled',
      badgeClass: 'bg-rose-100 text-rose-900 border-rose-300',
      dotClass: 'bg-rose-600',
      countChipClass: 'bg-rose-50 border-rose-300 text-rose-900',
    };
  }

  return {
    stage: 'exception',
    stageLabel: 'Failed / RTO',
    label: normalized ? normalized.replace(/_/g, ' ') : 'Exception',
    badgeClass: 'bg-orange-100 text-orange-900 border-orange-300',
    dotClass: 'bg-orange-600',
    countChipClass: 'bg-orange-50 border-orange-300 text-orange-900',
  };
}

export function matchesOrderStatusFilter(status: OrderStatus | string, filterKey: string): boolean {
  const key = String(filterKey || 'all').trim().toLowerCase();
  if (key === 'all' || !key) return true;

  const normalized = String(status || '').trim().toLowerCase();
  if (normalized === key) return true;

  if (key === 'pending') return PENDING_STATUSES.has(normalized);
  if (key === 'processing') return PROCESSING_STATUSES.has(normalized);
  if (key === 'shipped') return SHIPPED_STATUSES.has(normalized);
  if (key === 'delivered') return DELIVERED_STATUSES.has(normalized);
  if (key === 'failed_delivery' || key === 'exception') return EXCEPTION_STATUSES.has(normalized);
  if (key === 'cancelled') return CANCELLED_STATUSES.has(normalized);

  return false;
}

export function summarizeOrderPipeline(orders: Array<{ status: OrderStatus | string }>): OrderPipelineCounts {
  const counts: OrderPipelineCounts = {
    total: orders.length,
    pending: 0,
    processing: 0,
    shipped: 0,
    delivered: 0,
    exception: 0,
    cancelled: 0,
  };

  for (const order of orders) {
    const meta = getOrderStatusBadge(order.status);
    counts[meta.stage] += 1;
  }

  return counts;
}
