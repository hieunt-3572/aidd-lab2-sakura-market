import { calculateIncentive, dueDateOf, type IncentiveResult, type RateTier } from "./incentive-calculation";

export type BuyerForIncentive = { id: string; code: string; name: string; payment_terms_days: number };
export type TradeWithPayment = {
  business_date: string;
  amount: number;
  buyer: BuyerForIncentive;
  payments: { paid_date: string } | null;
};
export type RuleForIncentive = { tiers: RateTier[]; tax_factor: number };
export type BuyerIncentiveSummary = IncentiveResult & { buyer: BuyerForIncentive };

/** 完納奨励金 for one period, per buyer; each trade's due date uses that buyer's payment terms. */
export function summarizeIncentivesByBuyer(
  trades: TradeWithPayment[],
  rule: RuleForIncentive,
  asOfDate: string,
): BuyerIncentiveSummary[] {
  const byBuyer = new Map<string, TradeWithPayment[]>();
  for (const t of trades) byBuyer.set(t.buyer.id, [...(byBuyer.get(t.buyer.id) ?? []), t]);

  return [...byBuyer.values()]
    .map((list) => {
      const buyer = list[0].buyer;
      const result = calculateIncentive(
        list.map((t) => ({
          amount: Number(t.amount),
          dueDate: dueDateOf(t.business_date, buyer.payment_terms_days),
          paidDate: t.payments?.paid_date ?? null,
        })),
        rule.tiers,
        Number(rule.tax_factor),
        asOfDate,
      );
      return { buyer, ...result };
    })
    .sort((a, b) => a.buyer.code.localeCompare(b.buyer.code));
}
