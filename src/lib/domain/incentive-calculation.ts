/** 完納奨励金 (BR-INC-01): floor(税抜金額 × 段階料率 × 110/100). One late payment in the period makes it 0. */

export type RateTier = { min_amount: number; rate: number };
export type TradeForIncentive = { amount: number; dueDate: string; paidDate: string | null };
export type RuleVersionLike = { id: string; status: string; effective_from: string };

export type IncentiveResult = {
  eligibleAmount: number;
  rate: number;
  incentive: number;
  tradeCount: number;
  lateCount: number;
  unpaidCount: number;
};

export function pickRate(tiers: RateTier[], eligibleAmount: number): number {
  const reached = tiers.filter((t) => eligibleAmount >= t.min_amount);
  if (reached.length === 0) return 0;
  return reached.reduce((best, t) => (t.min_amount > best.min_amount ? t : best)).rate;
}

export function dueDateOf(businessDate: string, paymentTermsDays: number): string {
  const d = new Date(`${businessDate}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + paymentTermsDays);
  return d.toISOString().slice(0, 10);
}

export function calculateIncentive(
  trades: TradeForIncentive[],
  tiers: RateTier[],
  taxFactor: number,
  asOfDate: string,
): IncentiveResult {
  const eligibleAmount = trades.reduce((sum, t) => sum + t.amount, 0);
  const lateCount = trades.filter((t) => (t.paidDate ? t.paidDate > t.dueDate : asOfDate > t.dueDate)).length;
  const unpaidCount = trades.filter((t) => !t.paidDate && asOfDate <= t.dueDate).length;
  const rate = pickRate(tiers, eligibleAmount);
  const qualifies = trades.length > 0 && lateCount === 0 && unpaidCount === 0;
  return {
    eligibleAmount,
    rate,
    incentive: qualifies ? floorYen(eligibleAmount, rate, taxFactor) : 0,
    tradeCount: trades.length,
    lateCount,
    unpaidCount,
  };
}

function floorYen(amount: number, rate: number, taxFactor: number): number {
  const rateBasisPoints = BigInt(Math.round(rate * 10_000));
  const taxPercent = BigInt(Math.round(taxFactor * 100));
  return Number((BigInt(Math.round(amount)) * rateBasisPoints * taxPercent) / BigInt(1_000_000));
}

export function activeRuleVersion<T extends RuleVersionLike>(versions: T[], onDate: string): T | null {
  const candidates = versions.filter((v) => v.status === "approved" && v.effective_from <= onDate);
  if (candidates.length === 0) return null;
  return candidates.reduce((latest, v) => (v.effective_from > latest.effective_from ? v : latest));
}
