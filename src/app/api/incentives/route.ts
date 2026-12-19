import { z } from "zod";
import { handleFormPost, parseForm, unwrap, UserFacingError } from "@/lib/api/form-post-handler";
import { getCurrentUser, hasRole } from "@/lib/auth/current-user";
import { loadIncentivePeriod } from "@/lib/data/incentive-period-loader";
import { createSupabaseServiceRoleClient } from "@/lib/supabase/service-role-client";
import { todayInTokyo } from "@/lib/format/format-japanese-values";
import { incentiveSaveBlocker } from "@/lib/domain/incentive-save-readiness";

const schema = z.object({ period: z.string().regex(/^\d{4}-(0[1-9]|1[0-2])$/, "期間が不正です") });

/** Recomputes the period on the server (never trusts client numbers) and upserts one row per buyer with the service role. */
export async function POST(request: Request) {
  return handleFormPost(request, async ({ form, supabase, userId }) => {
    const user = await getCurrentUser();
    if (!user || !hasRole(user, "settlement")) throw new UserFacingError("照合事務の権限がありません");
    const { period } = parseForm(schema, form);
    const today = todayInTokyo();
    const { rule, summaries, trades, from, to } = await loadIncentivePeriod(supabase, period, today);
    const { count: underCorrectionCount } = await supabase.from("trades").select("id", { count: "exact", head: true })
      .eq("status", "under_correction").gte("business_date", from).lte("business_date", to);
    const blocker = incentiveSaveBlocker({ trades, periodEnd: to, today, underCorrectionCount: underCorrectionCount ?? 0 });
    if (blocker) throw new UserFacingError(blocker);
    if (!rule) throw new UserFacingError("この期間に適用できる承認済みの規程版がありません");
    if (summaries.length === 0) throw new UserFacingError("この期間の確定取引がありません");
    unwrap(await createSupabaseServiceRoleClient().from("incentive_results").upsert(
      summaries.map((s) => ({
        participant_id: s.buyer.id, period, eligible_amount: s.eligibleAmount, rate: s.rate,
        incentive_amount: s.incentive, trade_count: s.tradeCount, late_count: s.lateCount,
        rule_version_id: rule.id, computed_by: userId, computed_at: new Date().toISOString(),
      })),
      { onConflict: "participant_id,period" },
    ));
    return { ok: `${period} の奨励金を ${summaries.length} 件保存しました（規程 第${rule.version_no}版）` };
  });
}
