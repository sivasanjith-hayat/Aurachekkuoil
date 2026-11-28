import type { Order, OrderStatus } from './types.ts';

export const DEFAULT_POINTS_PER_10_RUPEES = 1;
export const DEFAULT_POINT_VALUE_PAISE = 100;

export const EXCLUDED_LOYALTY_STATUSES: ReadonlySet<OrderStatus> = new Set<OrderStatus>([
  'cancelled',
  'refunded',
  'failed_delivery',
  'rto',
  'rto_received',
  'returned',
]);

export type LoyaltyTierId = 'seedling' | 'pure_member' | 'chekku_patron' | 'madurai_gold';

export interface LoyaltyTier {
  id: LoyaltyTierId;
  name: string;
  minPoints: number;
  nextThreshold: number | null;
  perkSummary: string;
}

export const LOYALTY_TIERS: readonly LoyaltyTier[] = [
  {
    id: 'seedling',
    name: 'Seedling',
    minPoints: 0,
    nextThreshold: 100,
    perkSummary: 'Earn 1 Loyalty Point for every ₹10 spent on wood-pressed oils.',
  },
  {
    id: 'pure_member',
    name: 'Pure Mill Member',
    minPoints: 100,
    nextThreshold: 300,
    perkSummary: 'Redeem ₹100+ instant wallet credit on fresh oil refills.',
  },
  {
    id: 'chekku_patron',
    name: 'Chekku Patron',
    minPoints: 300,
    nextThreshold: 700,
    perkSummary: 'Priority morning batch pressing and festival combo savings.',
  },
  {
    id: 'madurai_gold',
    name: 'Madurai Gold',
    minPoints: 700,
    nextThreshold: null,
    perkSummary: 'Highest patronage tier — maximum Madurai mill rewards unlocked.',
  },
] as const;

export const LOYALTY_MILESTONES: readonly number[] = [0, 100, 300, 700];

export interface OrderPointsEntry {
  orderId: string;
  orderNumber: string;
  placedAt: string;
  status: OrderStatus;
  totalPaise: number;
  pointsEarned: number;
  eligible: boolean;
  itemSummary: string;
}

export interface LoyaltyProgressSummary {
  earnedFromHistory: number;
  redeemablePoints: number;
  lifetimePoints: number;
  redeemableValuePaise: number;
  eligibleOrderCount: number;
  totalOrderCount: number;
  totalQualifyingSpendPaise: number;
  currentTier: LoyaltyTier;
  nextTier: LoyaltyTier | null;
  tierProgressPercent: number;
  overallProgressPercent: number;
  pointsToNextTier: number;
  pointsPer10Rupees: number;
  orderBreakdown: OrderPointsEntry[];
}

export function isOrderEligibleForLoyalty(order: Pick<Order, 'status'>): boolean {
  return !EXCLUDED_LOYALTY_STATUSES.has(order.status);
}

export function calculateOrderEarnedPoints(
  order: Pick<Order, 'status' | 'totalPaise'>,
  pointsPer10Rupees: number = DEFAULT_POINTS_PER_10_RUPEES
): number {
  if (!isOrderEligibleForLoyalty(order)) return 0;
  const safePaise = Number.isFinite(order.totalPaise) ? Math.max(0, order.totalPaise) : 0;
  const safeRate = Number.isFinite(pointsPer10Rupees) && pointsPer10Rupees > 0 ? pointsPer10Rupees : DEFAULT_POINTS_PER_10_RUPEES;
  return Math.floor(safePaise / 1000) * safeRate;
}

export function resolveLoyaltyTier(points: number): {
  currentTier: LoyaltyTier;
  nextTier: LoyaltyTier | null;
} {
  const safePoints = Number.isFinite(points) ? Math.max(0, Math.floor(points)) : 0;
  let currentIndex = 0;
  for (let i = 0; i < LOYALTY_TIERS.length; i += 1) {
    if (safePoints >= LOYALTY_TIERS[i].minPoints) {
      currentIndex = i;
    }
  }
  return {
    currentTier: LOYALTY_TIERS[currentIndex],
    nextTier: currentIndex < LOYALTY_TIERS.length - 1 ? LOYALTY_TIERS[currentIndex + 1] : null,
  };
}

export function computeLoyaltySummary(
  orders: Order[],
  options?: {
    accountPoints?: number;
    pointsPer10Rupees?: number;
    pointValuePaise?: number;
  }
): LoyaltyProgressSummary {
  const pointsPer10Rupees =
    options?.pointsPer10Rupees && options.pointsPer10Rupees > 0
      ? options.pointsPer10Rupees
      : DEFAULT_POINTS_PER_10_RUPEES;
  const pointValuePaise =
    options?.pointValuePaise && options.pointValuePaise > 0
      ? options.pointValuePaise
      : DEFAULT_POINT_VALUE_PAISE;

  const sortedOrders = [...(orders || [])].sort(
    (a, b) => new Date(b.placedAt).getTime() - new Date(a.placedAt).getTime()
  );

  let earnedFromHistory = 0;
  let eligibleOrderCount = 0;
  let totalQualifyingSpendPaise = 0;

  const orderBreakdown: OrderPointsEntry[] = sortedOrders.map((order) => {
    const eligible = isOrderEligibleForLoyalty(order);
    const pointsEarned = calculateOrderEarnedPoints(order, pointsPer10Rupees);
    if (eligible) {
      eligibleOrderCount += 1;
      earnedFromHistory += pointsEarned;
      totalQualifyingSpendPaise += Math.max(0, order.totalPaise || 0);
    }
    const itemSummary =
      order.items && order.items.length > 0
        ? order.items.map((it) => `${it.qty}× ${it.nameEn} (${it.sizeLabel})`).join(', ')
        : 'Wood-pressed oil order';

    return {
      orderId: order.id,
      orderNumber: order.orderNumber,
      placedAt: order.placedAt,
      status: order.status,
      totalPaise: Math.max(0, order.totalPaise || 0),
      pointsEarned,
      eligible,
      itemSummary,
    };
  });

  const hasExplicitAccountPoints =
    typeof options?.accountPoints === 'number' && Number.isFinite(options.accountPoints);
  const redeemablePoints = hasExplicitAccountPoints
    ? Math.max(0, Math.floor(options!.accountPoints!))
    : earnedFromHistory;

  const lifetimePoints = Math.max(earnedFromHistory, redeemablePoints);
  const { currentTier, nextTier } = resolveLoyaltyTier(lifetimePoints);

  let tierProgressPercent = 100;
  let pointsToNextTier = 0;
  if (nextTier) {
    const span = Math.max(1, nextTier.minPoints - currentTier.minPoints);
    const gainedInTier = Math.max(0, lifetimePoints - currentTier.minPoints);
    tierProgressPercent = Math.min(100, Math.max(0, Math.round((gainedInTier / span) * 100)));
    pointsToNextTier = Math.max(0, nextTier.minPoints - lifetimePoints);
  }

  const maxMilestone = LOYALTY_MILESTONES[LOYALTY_MILESTONES.length - 1];
  const overallProgressPercent = Math.min(
    100,
    Math.max(0, Math.round((lifetimePoints / maxMilestone) * 100))
  );

  return {
    earnedFromHistory,
    redeemablePoints,
    lifetimePoints,
    redeemableValuePaise: redeemablePoints * pointValuePaise,
    eligibleOrderCount,
    totalOrderCount: sortedOrders.length,
    totalQualifyingSpendPaise,
    currentTier,
    nextTier,
    tierProgressPercent,
    overallProgressPercent,
    pointsToNextTier,
    pointsPer10Rupees,
    orderBreakdown,
  };
}
