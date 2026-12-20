import type { SupabaseClient } from "@supabase/supabase-js";
import { activeRuleVersion, type RateTier } from "@/lib/domain/incentive-calculation";
import { summarizeIncentivesByBuyer, type BuyerIncentiveSummary, type TradeWithPayment } from "@/lib/domain/incentive-period-summary";
import { monthRange } from "@/lib/format/month-range";

export type RuleVersionRow = {
  id: string; version_no: number; effective_from: string; tiers: RateTier[]; tax_factor: number;
  status: string; note: string | null;
};

const TRADE_SELECT = "business_date, amount:effective_amount, trade_code, id, buyer:participants!trades_buyer_id_fkey(id, code, name, payment_terms_days), payments(paid_date)";

/** Trades and the rule version that applies to a period (the version effective on the period's last day). */
export async function loadIncentivePeriod(supabase: SupabaseClient, period: string, asOfDate: string, buyerId?: string) {
  const { from, to } = monthRange(period);
  let query = supabase.from("trades").select(TRADE_SELECT).eq("status", "confirmed")
    .gte("business_date", from).lte("business_date", to).order("business_date");
  if (buyerId) query = query.eq("buyer_id", buyerId);
  const [{ data: versions }, { data: trades, error }] = await Promise.all([
    supabase.from("rule_versions").select("*").order("version_no"),
    query,
  ]);
  if (error) throw new Error(error.message);
  const rule = activeRuleVersion((versions ?? []) as RuleVersionRow[], to);
  const rows = (trades ?? []) as unknown as (TradeWithPayment & { id: string; trade_code: string })[];
  const summaries: BuyerIncentiveSummary[] = rule ? summarizeIncentivesByBuyer(rows, rule, asOfDate) : [];
  return { rule, trades: rows, summaries, from, to };
}
