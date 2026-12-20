export type SettlementTrade = { trade_code: string; deal_type: string; status: string; booked_amount: number };
export type PostedAdjustment = { amount_delta: number; trade: { trade_code: string; deal_type: string; status: string } | null };
export type DealTypeTotals = { count: number; booked: number; adjustment: number; total: number };

const DEAL_TYPES = ["aitai", "seri"] as const;

/**
 * One business day's reconciliation (ADR-005): amounts booked on the day plus corrections posted on the day.
 * A closed day's totals never change, because corrections are posted on the day that was open at approval.
 * Cancelled trades drop out of both columns, so a cancelled corrected trade nets to zero.
 */
export function summarizeSettlementDay(trades: SettlementTrade[], adjustments: PostedAdjustment[]) {
  const live = trades.filter((t) => t.status !== "cancelled");
  const liveAdjustments = adjustments.filter((a) => a.trade && a.trade.status !== "cancelled");
  const byType = Object.fromEntries(DEAL_TYPES.map((type) => {
    const ofType = live.filter((t) => t.deal_type === type);
    const booked = ofType.reduce((s, t) => s + Number(t.booked_amount), 0);
    const adjustment = liveAdjustments.filter((a) => a.trade?.deal_type === type).reduce((s, a) => s + Number(a.amount_delta), 0);
    return [type, { count: ofType.length, booked, adjustment, total: booked + adjustment }];
  })) as Record<(typeof DEAL_TYPES)[number], DealTypeTotals>;
  const correctedTradeCount = new Set(liveAdjustments.map((a) => a.trade?.trade_code)).size;
  return { byType, correctedTradeCount };
}
