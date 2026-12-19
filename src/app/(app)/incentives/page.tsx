import { FlashMessage } from "@/components/flash-message";
import { PostForm, RoleNotice, SubmitButton } from "@/components/form-controls";
import { Badge, Card, DataTable, PageHeader, TextLink } from "@/components/ui-primitives";
import { hasRole, requireUser } from "@/lib/auth/current-user";
import { loadIncentivePeriod } from "@/lib/data/incentive-period-loader";
import { formatRate, formatYen, todayInTokyo } from "@/lib/format/format-japanese-values";
import { resolvePeriod } from "@/lib/format/month-range";
import { createSupabaseServerClient } from "@/lib/supabase/server-client";

function previousMonth(today: string): string {
  const d = new Date(`${today.slice(0, 7)}-01T00:00:00Z`);
  d.setUTCMonth(d.getUTCMonth() - 1);
  return d.toISOString().slice(0, 7);
}

export default async function IncentivesPage({ searchParams }: PageProps<"/incentives">) {
  const sp = await searchParams;
  const user = await requireUser();
  const supabase = await createSupabaseServerClient();
  const today = todayInTokyo();
  const period = resolvePeriod(sp.period, previousMonth(today));
  const [{ rule, summaries, to }, { data: saved }] = await Promise.all([
    loadIncentivePeriod(supabase, period, today),
    supabase.from("incentive_results").select("participant_id, incentive_amount, computed_at").eq("period", period),
  ]);
  const savedBy = new Map((saved ?? []).map((r) => [r.participant_id, r]));
  const periodOpen = to >= today;

  return (
    <>
      <PageHeader title={`完納奨励金 — ${period}`} code="SCR-601" />
      <FlashMessage ok={sp.ok} error={sp.error} />
      <form className="mb-3 flex items-center gap-2 text-sm">
        <input name="period" type="month" defaultValue={period} className="rounded border border-slate-300 px-2 py-1" />
        <button className="rounded border border-slate-300 bg-white px-2 py-1">表示</button>
      </form>
      <Card title="計算ルール（BR-INC-01）">
        <p className="text-sm text-slate-700">
          奨励金 ＝ 期間の税抜取引金額 × 段階料率 × 110/100（円未満切捨て）。期間内に1件でも支払期日を過ぎた入金・未入金があれば0円。
        </p>
        <p className="mt-1 text-sm">
          適用する規程版:{" "}
          {rule ? <TextLink href={`/rules/${rule.id}`}>第{rule.version_no}版（{rule.effective_from} 適用）</TextLink> : <b className="text-rose-700">該当なし（承認済みの版がありません）</b>}
        </p>
      </Card>
      <Card title="買い手別の計算結果（入力値から都度計算）">
        <DataTable head={["買い手", "取引件数", "対象金額", "料率", "遅延", "未入金（期日前）", "奨励金", "保存済み"]} empty={summaries.length === 0}>
          {summaries.map((s) => (
            <tr key={s.buyer.id}>
              <td><TextLink href={`/incentives/${s.buyer.id}/${period}`}>{s.buyer.code} {s.buyer.name}</TextLink></td>
              <td className="text-right">{s.tradeCount}</td>
              <td className="text-right">{formatYen(s.eligibleAmount)}</td>
              <td className="text-right">{formatRate(s.rate)}</td>
              <td className="text-right">{s.lateCount > 0 ? <Badge tone="red">{s.lateCount}件</Badge> : "0"}</td>
              <td className="text-right">{s.unpaidCount}</td>
              <td className="text-right font-bold">{formatYen(s.incentive)}</td>
              <td className="text-right text-xs">{savedBy.has(s.buyer.id) ? formatYen(savedBy.get(s.buyer.id)!.incentive_amount) : "—"}</td>
            </tr>
          ))}
        </DataTable>
      </Card>
      <Card title="結果の確定・保存">
        <RoleNotice allowed={hasRole(user, "settlement")} role="照合事務" />
        {periodOpen ? (
          <p className="text-sm text-slate-500">期間が終わっていないため保存できません（{to} 以降に保存できます）。</p>
        ) : (
          <PostForm action="/api/incentives" back={`/incentives?period=${period}`}>
            <input type="hidden" name="period" value={period} />
            <p className="mb-2 text-xs text-slate-500">サーバー側で同じ計算をやり直して保存します。保存済みの期間は上書きされ、変更前は監査ログに残ります。</p>
            <SubmitButton>{period} の結果を保存</SubmitButton>
          </PostForm>
        )}
      </Card>
    </>
  );
}
