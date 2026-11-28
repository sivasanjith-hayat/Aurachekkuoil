import React, { useMemo, useState } from 'react';
import { Award, Check, ChevronRight, ShoppingBag } from 'lucide-react';
import type { Order } from '../shared/types';
import { formatINR } from '../shared/businessRules';
import {
  LOYALTY_TIERS,
  computeLoyaltySummary,
} from '../shared/loyaltyPoints';
import { Button } from './UI';

export interface LoyaltyPointsTrackerProps {
  orders: Order[];
  accountPoints?: number;
  pointsPer10Rupees?: number;
  pointValuePaise?: number;
  onOpenRedeem?: () => void;
  onBrowseShop?: () => void;
}

export const LoyaltyPointsTracker: React.FC<LoyaltyPointsTrackerProps> = ({
  orders,
  accountPoints,
  pointsPer10Rupees,
  pointValuePaise,
  onOpenRedeem,
  onBrowseShop,
}) => {
  const [showAllHistory, setShowAllHistory] = useState(false);

  const summary = useMemo(
    () =>
      computeLoyaltySummary(orders, {
        accountPoints,
        pointsPer10Rupees,
        pointValuePaise,
      }),
    [orders, accountPoints, pointsPer10Rupees, pointValuePaise]
  );

  const visibleHistory = showAllHistory
    ? summary.orderBreakdown
    : summary.orderBreakdown.slice(0, 4);

  const progressLabel = summary.nextTier
    ? `${summary.lifetimePoints.toLocaleString('en-IN')} / ${summary.nextTier.minPoints.toLocaleString('en-IN')} pts toward ${summary.nextTier.name}`
    : `${summary.lifetimePoints.toLocaleString('en-IN')} pts · Top tier unlocked`;

  return (
    <section
      data-testid="loyalty-points-tracker"
      aria-labelledby="loyalty-points-heading"
      className="rounded-[24px] bg-white border border-[#4B2E1A]/15 p-6 md:p-7 space-y-6"
    >
      {/* Header Row */}
      <div className="flex flex-col md:flex-row md:items-start justify-between gap-4 border-b border-[#4B2E1A]/10 pb-5">
        <div className="space-y-1.5">
          <div className="flex items-center gap-2 text-xs font-semibold uppercase tracking-[0.12em] text-[#1F4D36]">
            <Award className="w-4 h-4 text-[#E3A21A]" aria-hidden="true" />
            <span>Loyalty Points</span>
            <span aria-hidden="true" className="text-[#4B2E1A]/40">·</span>
            <span className="text-[#4B2E1A]">{summary.currentTier.name}</span>
          </div>
          <h2
            id="loyalty-points-heading"
            className="font-display text-2xl md:text-3xl font-bold text-[#1D1B16] tabular-nums"
          >
            {summary.earnedFromHistory.toLocaleString('en-IN')}{' '}
            <span className="text-lg md:text-xl font-semibold text-[#4B2E1A]/85">
              points earned from {summary.eligibleOrderCount}{' '}
              {summary.eligibleOrderCount === 1 ? 'order' : 'orders'}
            </span>
          </h2>
          <p className="text-xs md:text-sm text-[#4B2E1A]/80">
            {summary.currentTier.perkSummary}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-4 md:text-right shrink-0">
          <div className="rounded-2xl bg-[#FFF6DE] border border-[#4B2E1A]/15 px-4 py-3 min-w-[152px]">
            <div className="text-[11px] font-semibold uppercase tracking-wider text-[#4B2E1A]/75">
              Available Balance
            </div>
            <div className="font-display text-xl font-bold text-[#1F4D36] tabular-nums mt-0.5">
              {summary.redeemablePoints.toLocaleString('en-IN')} pts
            </div>
            <div className="text-[11px] text-[#4B2E1A]/80 tabular-nums">
              Worth {formatINR(summary.redeemableValuePaise)} credit
            </div>
          </div>

          {onOpenRedeem && (
            <Button
              size="sm"
              variant={summary.redeemablePoints >= 50 ? 'primary' : 'secondary'}
              onClick={onOpenRedeem}
            >
              Redeem Points <ChevronRight className="w-3.5 h-3.5" aria-hidden="true" />
            </Button>
          )}
        </div>
      </div>

      {/* Visual Progress Bar */}
      <div className="space-y-3">
        <div className="flex flex-wrap items-baseline justify-between gap-2 text-xs md:text-sm">
          <span className="font-semibold text-[#1D1B16] tabular-nums">{progressLabel}</span>
          <span className="font-mono text-xs font-semibold text-[#1F4D36] tabular-nums">
            {summary.nextTier
              ? `${summary.tierProgressPercent}% · ${summary.pointsToNextTier.toLocaleString('en-IN')} pts to ${summary.nextTier.name}`
              : '100% · Madurai Gold achieved'}
          </span>
        </div>

        <div
          role="progressbar"
          data-testid="loyalty-progress-bar"
          aria-label="Loyalty points tier progress"
          aria-valuemin={0}
          aria-valuemax={100}
          aria-valuenow={summary.tierProgressPercent}
          className="h-3.5 w-full rounded-full bg-[#F2E2B8] border border-[#4B2E1A]/20 overflow-hidden"
        >
          <div
            className="h-full rounded-full bg-gradient-to-r from-[#1F4D36] via-[#2D6E4E] to-[#E3A21A] transition-[width] duration-500 ease-out"
            style={{ width: `${summary.tierProgressPercent}%` }}
          />
        </div>

        {/* Tier Milestones Scale */}
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5 pt-1">
          {LOYALTY_TIERS.map((tier) => {
            const achieved = summary.lifetimePoints >= tier.minPoints;
            const isCurrent = summary.currentTier.id === tier.id;
            return (
              <div
                key={tier.id}
                className={`rounded-xl px-3 py-2.5 border text-left transition-colors ${
                  isCurrent
                    ? 'bg-[#FFF6DE] border-[#1F4D36] text-[#1D1B16]'
                    : achieved
                    ? 'bg-[#F8F5EC] border-[#1F4D36]/30 text-[#1D1B16]'
                    : 'bg-white border-[#4B2E1A]/12 text-[#4B2E1A]/75'
                }`}
              >
                <div className="flex items-center justify-between gap-1">
                  <span className="font-mono text-[11px] font-bold tabular-nums text-[#1F4D36]">
                    {tier.minPoints}+ pts
                  </span>
                  {achieved && (
                    <Check
                      className="w-3.5 h-3.5 text-[#1F4D36]"
                      aria-label={`${tier.name} reached`}
                    />
                  )}
                </div>
                <div className="text-xs font-bold mt-0.5 truncate">{tier.name}</div>
              </div>
            );
          })}
        </div>
      </div>

      {/* Purchase History Points Ledger */}
      <div className="space-y-3 pt-1 border-t border-[#4B2E1A]/10">
        <div className="flex flex-wrap items-center justify-between gap-2 pt-2">
          <div>
            <h3 className="text-sm font-bold text-[#1D1B16]">
              Points Earned From Purchase History
            </h3>
            <p className="text-xs text-[#4B2E1A]/75 tabular-nums">
              Rate: {summary.pointsPer10Rupees} pt per ₹10 spent · Qualifying spend:{' '}
              {formatINR(summary.totalQualifyingSpendPaise)}
            </p>
          </div>

          {summary.orderBreakdown.length > 4 && (
            <button
              type="button"
              onClick={() => setShowAllHistory((prev) => !prev)}
              className="text-xs font-semibold text-[#1F4D36] hover:underline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#1F4D36] cursor-pointer"
            >
              {showAllHistory
                ? 'Show fewer orders'
                : `Show all ${summary.orderBreakdown.length} orders`}
            </button>
          )}
        </div>

        {summary.orderBreakdown.length === 0 ? (
          <div className="rounded-2xl bg-[#FFF6DE]/70 border border-[#4B2E1A]/15 p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
            <div className="space-y-1">
              <p className="text-sm font-bold text-[#1D1B16]">
                Start earning Loyalty Points on your first bottle
              </p>
              <p className="text-xs text-[#4B2E1A]/80">
                Every ₹10 spent on wood-pressed oils adds 1 Loyalty Point directly to your tracker. Reach 100 pts to unlock Pure Mill Member rewards.
              </p>
            </div>
            {onBrowseShop && (
              <Button size="sm" onClick={onBrowseShop} className="shrink-0">
                <ShoppingBag className="w-3.5 h-3.5" aria-hidden="true" />
                Browse Fresh Oils
              </Button>
            )}
          </div>
        ) : (
          <ul className="divide-y divide-[#4B2E1A]/10 rounded-2xl border border-[#4B2E1A]/12 bg-[#FFFDF8] overflow-hidden">
            {visibleHistory.map((entry) => (
              <li
                key={entry.orderId}
                className="px-4 py-3 flex flex-col sm:flex-row sm:items-center justify-between gap-2"
              >
                <div className="min-w-0">
                  <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-xs">
                    <span className="font-mono font-bold text-[#1D1B16]">
                      {entry.orderNumber}
                    </span>
                    <span aria-hidden="true" className="text-[#4B2E1A]/40">·</span>
                    <span className="text-[#4B2E1A]/75 tabular-nums">
                      {new Date(entry.placedAt).toLocaleDateString('en-IN', {
                        day: '2-digit',
                        month: 'short',
                        year: 'numeric',
                      })}
                    </span>
                    <span aria-hidden="true" className="text-[#4B2E1A]/40">·</span>
                    <span className="capitalize text-[#4B2E1A]/80">
                      {entry.status.replace(/_/g, ' ')}
                    </span>
                  </div>
                  <p className="text-xs text-[#4B2E1A]/85 truncate mt-0.5">
                    {entry.itemSummary}
                  </p>
                </div>

                <div className="flex items-center sm:flex-col sm:items-end justify-between gap-1 shrink-0">
                  <span
                    className={`font-mono text-sm font-bold tabular-nums ${
                      entry.eligible ? 'text-[#1F4D36]' : 'text-[#4B2E1A]/55'
                    }`}
                  >
                    {entry.eligible ? `+${entry.pointsEarned} pts` : '0 pts (excluded)'}
                  </span>
                  <span className="text-[11px] text-[#4B2E1A]/75 tabular-nums">
                    {formatINR(entry.totalPaise)}
                  </span>
                </div>
              </li>
            ))}
          </ul>
        )}
      </div>
    </section>
  );
};
