import { FlashMessage } from "@/components/flash-message";
import { PostForm, RoleNotice, SubmitButton } from "@/components/form-controls";
import { DataTable, PageHeader, TextLink } from "@/components/ui-primitives";
import { hasRole, requireUser } from "@/lib/auth/current-user";
import { DEAL_TYPE_LABEL } from "@/lib/domain/market-labels";
import { formatDateTime, formatQty, formatYen } from "@/lib/format/format-japanese-values";
import { createSupabaseServerClient } from "@/lib/supabase/server-client";

type PendingTrade = {
  id: string; trade_code: string; business_date: string; deal_type: string; quantity: number; amount: number;
  created_by: string | null; created_at: string;
  lot: { lot_code: string; item: string; unit: string } | null;
  buyer: { code: string; name: string } | null;
  creator: { display_name: string } | null;
};

export default async function TradeApprovalsPage({ searchParams }: PageProps<"/trades/approvals">) {
  const sp = await searchParams;
  const user = await requireUser();
  const supabase = await createSupabaseServerClient();
  const { data } = await supabase
    .from("trades")
    .select("id, trade_code, business_date, deal_type, quantity, amount, created_by, created_at, lot:lots(lot_code, item, unit), buyer:participants!trades_buyer_id_fkey(code, name), creator:profiles!trades_created_by_fkey(display_name)")
    .eq("status", "pending")
    .order("created_at");
  const trades = (data ?? []) as unknown as PendingTrade[];
  const canDecide = hasRole(user, "trade_manager");

  return (
    <>
      <PageHeader title="取引承認（確認待ち）" code="SCR-304" />
      <FlashMessage ok={sp.ok} error={sp.error} />
      <RoleNotice allowed={canDecide} role="取引責任者" />
      <p className="mb-3 text-xs text-slate-500">却下は理由が必要なため、取引詳細から行います。自分が起票した取引は承認できません。</p>
      <DataTable head={["取引コード", "業務日", "種別", "ロット・品目", "買い手", "数量", "金額", "起票者", ""]} empty={trades.length === 0}>
        {trades.map((t) => (
          <tr key={t.id}>
            <td className="font-mono"><TextLink href={`/trades/${t.id}`}>{t.trade_code}</TextLink></td>
            <td>{t.business_date}</td>
            <td>{DEAL_TYPE_LABEL[t.deal_type]}</td>
            <td>{t.lot?.lot_code} {t.lot?.item}</td>
            <td>{t.buyer?.code} {t.buyer?.name}</td>
            <td className="text-right">{formatQty(t.quantity, t.lot?.unit)}</td>
            <td className="text-right">{formatYen(t.amount)}</td>
            <td className="text-xs">{t.creator?.display_name ?? "移行データ"}<br />{formatDateTime(t.created_at)}</td>
            <td>
              {canDecide && t.created_by !== user.id ? (
                <PostForm action={`/api/trades/${t.id}/decision`} back="/trades/approvals">
                  <SubmitButton name="decision" value="approve">承認</SubmitButton>
                </PostForm>
              ) : <span className="text-xs text-slate-400">{t.created_by === user.id ? "本人起票" : "—"}</span>}
            </td>
          </tr>
        ))}
      </DataTable>
    </>
  );
}
