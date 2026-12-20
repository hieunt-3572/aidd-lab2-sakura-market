import { FlashMessage } from "@/components/flash-message";
import { PostForm, RoleNotice, SubmitButton } from "@/components/form-controls";
import { Card, DataTable, PageHeader, StatusBadge, TextLink } from "@/components/ui-primitives";
import { hasRole, requireUser } from "@/lib/auth/current-user";
import { DEAL_TYPE_LABEL } from "@/lib/domain/market-labels";
import { resolveBusinessDate } from "@/lib/data/market-lookups";
import { summarizeSettlementDay, type PostedAdjustment } from "@/lib/domain/settlement-day-summary";
import { formatQty, formatYen } from "@/lib/format/format-japanese-values";
import { createSupabaseServerClient } from "@/lib/supabase/server-client";

type TradeRow = {
  id: string; trade_code: string; deal_type: string; status: string; quantity: number;
  booked_amount: number; lot: { unit: string } | null; deliveries: { quantity: number; status: string }[];
};

const DAY_LABEL = { open: "営業中", closed: "締め済み" };

export default async function SettlementPage({ searchParams }: PageProps<"/settlement">) {
  const sp = await searchParams;
  const user = await requireUser();
  const supabase = await createSupabaseServerClient();
  const date = await resolveBusinessDate(supabase, sp.date);
  const [{ data }, { data: posted }, { data: day }, { data: recentDays }] = await Promise.all([
    supabase.from("trades").select(
      "id, trade_code, deal_type, status, quantity:effective_quantity, booked_amount:amount, lot:lots(unit), deliveries(quantity, status)",
    ).eq("business_date", date),
    supabase.from("trade_adjustments").select("amount_delta, trade:trades(trade_code, deal_type, status)").eq("posted_business_date", date),
    supabase.from("business_days").select("status, closed_at").eq("business_date", date).maybeSingle(),
    supabase.from("business_days").select("business_date, status").order("business_date", { ascending: false }).limit(12),
  ]);
  const trades = (data ?? []) as unknown as TradeRow[];
  const live = trades.filter((t) => t.status !== "cancelled");
  const pending = live.filter((t) => t.status === "pending").length;
  const underCorrection = live.filter((t) => t.status === "under_correction").length;
  const { byType, correctedTradeCount } = summarizeSettlementDay(trades, (posted ?? []) as unknown as PostedAdjustment[]);
  const gaps = live.filter((t) => t.status === "confirmed").map((t) => {
    const done = t.deliveries.filter((d) => d.status === "done").reduce((s, d) => s + Number(d.quantity), 0);
    const held = t.deliveries.filter((d) => d.status === "hold").reduce((s, d) => s + Number(d.quantity), 0);
    return { ...t, done, held, gap: Number(t.quantity) - done };
  }).filter((t) => t.gap !== 0);
  const isClosed = day?.status === "closed";

  return (
    <>
      <PageHeader title={`日次照合・締め — ${date}`} code="SCR-501 / SCR-502" />
      <FlashMessage ok={sp.ok} error={sp.error} />
      <form className="mb-4 flex items-center gap-2 text-sm">
        <input name="date" type="date" defaultValue={date} className="rounded border border-slate-300 px-2 py-1" />
        <button className="rounded border border-slate-300 bg-white px-2 py-1">表示</button>
        <StatusBadge status={isClosed ? "closed" : "open"} labels={DAY_LABEL} />
      </form>
      <div className="grid gap-5 lg:grid-cols-2">
        <Card title="取引の集計（取消を除く）">
          <DataTable head={["種別", "件数", "当日計上", "訂正調整", "合計（税抜）"]}>
            {(["aitai", "seri"] as const).map((type) => (
              <tr key={type}>
                <td>{DEAL_TYPE_LABEL[type]}</td>
                <td className="text-right">{byType[type].count}件</td>
                <td className="text-right">{formatYen(byType[type].booked)}</td>
                <td className="text-right">{byType[type].adjustment ? formatYen(byType[type].adjustment) : "—"}</td>
                <td className="text-right font-medium">{formatYen(byType[type].total)}</td>
              </tr>
            ))}
          </DataTable>
          <p className="mt-2 text-xs text-slate-500">
            {`訂正調整 = この業務日に承認された訂正の反対仕訳と再計上（${correctedTradeCount}件の取引）。元の業務日の集計は変わりません。`}
          </p>
          <p className="mt-2 text-sm">確認待ち: <b>{pending}件</b> ／ 訂正申請中: <b>{underCorrection}件</b></p>
        </Card>
        <Card title="締め処理">
          <RoleNotice allowed={hasRole(user, "settlement_manager")} role="照合責任者" />
          {isClosed ? (
            <p className="text-sm text-slate-600">この業務日は締め済みです。以後の修正は訂正申請と承認でのみ行えます。</p>
          ) : (
            <>
              <p className="mb-2 text-sm text-slate-600">確認待ちの取引が残っていると締められません。締めた後は取引を直接変更できなくなります。</p>
              <PostForm action="/api/settlement/close" back={`/settlement?date=${date}`}>
                <input type="hidden" name="business_date" value={date} />
                <SubmitButton tone="danger">{date} を締める</SubmitButton>
              </PostForm>
            </>
          )}
        </Card>
      </div>
      <Card title="取引数量と引渡しの照合（差異のある取引）">
        <DataTable head={["取引", "取引数量", "引渡し完了", "保留", "差異"]} empty={gaps.length === 0}>
          {gaps.map((t) => (
            <tr key={t.id}>
              <td className="font-mono"><TextLink href={`/trades/${t.id}`}>{t.trade_code}</TextLink></td>
              <td className="text-right">{formatQty(t.quantity, t.lot?.unit)}</td>
              <td className="text-right">{formatQty(t.done, t.lot?.unit)}</td>
              <td className="text-right">{t.held ? formatQty(t.held, t.lot?.unit) : "—"}</td>
              <td className="text-right font-medium text-amber-700">{formatQty(t.gap, t.lot?.unit)}</td>
            </tr>
          ))}
        </DataTable>
      </Card>
      <Card title="最近の業務日">
        <div className="flex flex-wrap gap-2 text-sm">
          {recentDays?.map((d) => (
            <TextLink key={d.business_date} href={`/settlement?date=${d.business_date}`}>
              {d.business_date}（{DAY_LABEL[d.status as keyof typeof DAY_LABEL]}）
            </TextLink>
          ))}
        </div>
      </Card>
    </>
  );
}
