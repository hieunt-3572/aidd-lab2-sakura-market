import { dueDateOf } from "./incentive-calculation";
import type { TradeWithPayment } from "./incentive-period-summary";

/**
 * Why a period's 完納奨励金 cannot be saved yet, or null when it can.
 * A trade still within its payment terms could yet be paid on time, so the result is not final until every due date has passed.
 */
export function incentiveSaveBlocker(input: {
  trades: TradeWithPayment[];
  periodEnd: string;
  today: string;
  underCorrectionCount: number;
}): string | null {
  if (input.periodEnd >= input.today) return "期間が終わっていないため保存できません";
  if (input.underCorrectionCount > 0) {
    return `訂正中の取引が ${input.underCorrectionCount} 件あるため保存できません。訂正の承認・却下後に保存してください`;
  }
  const waiting = input.trades.filter(
    (t) => !t.payments && dueDateOf(t.business_date, t.buyer.payment_terms_days) >= input.today,
  );
  if (waiting.length > 0) {
    const lastDue = waiting.map((t) => dueDateOf(t.business_date, t.buyer.payment_terms_days)).sort().at(-1);
    return `支払期限前の未入金取引が ${waiting.length} 件あります。${lastDue} を過ぎてから保存してください`;
  }
  return null;
}
