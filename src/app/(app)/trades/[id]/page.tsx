import { notFound } from "next/navigation";
import { FlashMessage } from "@/components/flash-message";
import { TradeActionPanels } from "@/components/trade-action-panels";
import { Card, DataTable, DefinitionList, LinkButton, PageHeader, StatusBadge, TextLink } from "@/components/ui-primitives";
import { requireUser } from "@/lib/auth/current-user";
import { dueDateOf } from "@/lib/domain/incentive-calculation";
import { CORRECTION_STATUS_LABEL, DEAL_TYPE_LABEL, DELIVERY_STATUS_LABEL, TRADE_STATUS_LABEL } from "@/lib/domain/market-labels";
import { formatDateTime, formatQty, formatYen } from "@/lib/format/format-japanese-values";
import { createSupabaseServerClient } from "@/lib/supabase/server-client";

type Values = { quantity: number; unit_price: number; amount: number };
type TradeDetail = {
  id: string; trade_code: string; business_date: string; deal_type: string; quantity: number; unit_price: number;
  amount: number; status: string; created_by: string | null; created_at: string; decided_at: string | null; cancel_reason: string | null;
  lot: { id: string; lot_code: string; item: string; unit: string } | null;
  seller: { name: string } | null;
  buyer: { id: string; code: string; name: string; payment_terms_days: number } | null;
  creator: { display_name: string } | null;
  decider: { display_name: string } | null;
};

export default async function TradeDetailPage({ params, searchParams }: PageProps<"/trades/[id]">) {
  const [{ id }, sp, user] = await Promise.all([params, searchParams, requireUser()]);
  const supabase = await createSupabaseServerClient();
  const { data } = await supabase.from("trades").select(
    "*, lot:lots(id, lot_code, item, unit), seller:participants!trades_seller_id_fkey(name), " +
    "buyer:participants!trades_buyer_id_fkey(id, code, name, payment_terms_days), creator:profiles!trades_created_by_fkey(display_name), " +
    "decider:profiles!trades_decided_by_fkey(display_name)",
  ).eq("id", id).maybeSingle();
  if (!data) notFound();
  const t = data as unknown as TradeDetail;
  const [corrections, deliveries, payment, day] = await Promise.all([
    supabase.from("trade_corrections").select("*").eq("trade_id", id).order("requested_at", { ascending: false }),
    supabase.from("deliveries").select("*").eq("trade_id", id).order("seq"),
    supabase.from("payments").select("paid_date, amount").eq("trade_id", id).maybeSingle(),
    supabase.from("business_days").select("status").eq("business_date", t.business_date).maybeSingle(),
  ]);
  const delivered = (deliveries.data ?? []).filter((d) => d.status !== "exception").reduce((s, d) => s + Number(d.quantity), 0);
  const unit = t.lot?.unit ?? "kg";
  const due = dueDateOf(t.business_date, t.buyer?.payment_terms_days ?? 0);

  return (
    <>
      <PageHeader title={`${DEAL_TYPE_LABEL[t.deal_type]} ${t.trade_code}`} code="SCR-303 / SCR-321">
        {t.status === "confirmed" && <LinkButton href={`/deliveries/${id}`}>引渡しを記録</LinkButton>}
      </PageHeader>
      <FlashMessage ok={sp.ok} error={sp.error} />
      <Card title="取引内容">
        <DefinitionList items={[
          ["状態", <StatusBadge key="s" status={t.status} labels={TRADE_STATUS_LABEL} />],
          ["業務日", `${t.business_date}（${day.data?.status === "closed" ? "締め済み" : "営業中"}）`],
          ["ロット", <TextLink key="l" href={`/lots/${t.lot?.id}`}>{t.lot?.lot_code} {t.lot?.item}</TextLink>],
          ["売り手（卸売業者）", t.seller?.name],
          ["買い手", <TextLink key="b" href={`/participants/${t.buyer?.id}`}>{t.buyer?.code} {t.buyer?.name}</TextLink>],
          ["数量 × 単価", `${formatQty(t.quantity, unit)} × ${formatYen(t.unit_price)}`],
          ["金額（税抜）", formatYen(t.amount)],
          ["起票", `${t.creator?.display_name ?? "移行データ"}（${formatDateTime(t.created_at)}）`],
          ["承認・却下", t.decided_at ? `${t.decider?.display_name}（${formatDateTime(t.decided_at)}）` : "—"],
          ["取消理由", t.cancel_reason ?? "—"],
          ["支払期日 / 入金", `${due} / ${payment.data ? `${payment.data.paid_date} 入金済` : "未入金"}`],
          ["引渡し済み", `${formatQty(delivered, unit)} / ${formatQty(t.quantity, unit)}`],
        ]} />
      </Card>
      <TradeActionPanels trade={t} user={user} delivered={delivered} dayClosed={day.data?.status === "closed"} />
      <Card title="訂正履歴（変更前／変更後）">
        <DataTable head={["申請日時", "理由", "変更前", "変更後", "状態", "承認メモ"]} empty={!corrections.data?.length}>
          {corrections.data?.map((c) => {
            const b = c.before_values as Values;
            const a = c.after_values as Values;
            return (
              <tr key={c.id}>
                <td className="whitespace-nowrap">{formatDateTime(c.requested_at)}</td>
                <td>{c.reason}</td>
                <td className="text-xs">{formatQty(b.quantity, unit)} × {formatYen(b.unit_price)} = {formatYen(b.amount)}</td>
                <td className="text-xs">{formatQty(a.quantity, unit)} × {formatYen(a.unit_price)} = {formatYen(a.amount)}</td>
                <td><StatusBadge status={c.status} labels={CORRECTION_STATUS_LABEL} /></td>
                <td>{c.decision_note ?? "—"}</td>
              </tr>
            );
          })}
        </DataTable>
      </Card>
      <Card title="引渡し記録（分割引渡しに対応）">
        <DataTable head={["回", "数量", "状態", "メモ", "記録日時"]} empty={!deliveries.data?.length}>
          {deliveries.data?.map((d) => (
            <tr key={d.id}>
              <td>{d.seq}</td><td className="text-right">{formatQty(d.quantity, unit)}</td>
              <td><StatusBadge status={d.status} labels={DELIVERY_STATUS_LABEL} /></td>
              <td className="text-xs">{d.note ?? "—"}{d.release_reason ? ` / 解除: ${d.release_reason}` : ""}</td>
              <td className="whitespace-nowrap">{formatDateTime(d.recorded_at)}</td>
            </tr>
          ))}
        </DataTable>
      </Card>
    </>
  );
}
