import { notFound } from "next/navigation";
import { FlashMessage } from "@/components/flash-message";
import { Field, PostForm, RoleNotice, SelectInput, SubmitButton, TextInput } from "@/components/form-controls";
import { Card, DataTable, DefinitionList, LinkButton, PageHeader, StatusBadge, TextLink } from "@/components/ui-primitives";
import { hasRole, requireUser } from "@/lib/auth/current-user";
import { DEAL_TYPE_LABEL, LOT_STATUS_LABEL, TRADE_STATUS_LABEL } from "@/lib/domain/market-labels";
import { formatDateTime, formatQty, formatYen } from "@/lib/format/format-japanese-values";
import { createSupabaseServerClient } from "@/lib/supabase/server-client";

export default async function LotDetailPage({ params, searchParams }: PageProps<"/lots/[id]">) {
  const [{ id }, sp, user] = await Promise.all([params, searchParams, requireUser()]);
  const supabase = await createSupabaseServerClient();
  const { data: lot } = await supabase.from("lots").select("*, participants(name)").eq("id", id).maybeSingle();
  if (!lot) notFound();
  const [evaluations, trades] = await Promise.all([
    supabase.from("lot_evaluations").select("*, profiles(display_name)").eq("lot_id", id).order("evaluated_at", { ascending: false }),
    supabase.from("trades").select("id, trade_code, deal_type, quantity:effective_quantity, unit_price:effective_unit_price, amount:effective_amount, status, buyer:participants!trades_buyer_id_fkey(name)")
      .eq("lot_id", id).order("trade_code"),
  ]);
  const back = `/lots/${id}`;

  return (
    <>
      <PageHeader title={`ロット ${lot.lot_code}`} code="SCR-203 / SCR-204">
        {hasRole(user, "trade") && Number(lot.available_qty) > 0 && (
          <LinkButton href={`/trades/new?lot=${id}&date=${lot.business_date}`} primary>このロットで相対取引</LinkButton>
        )}
      </PageHeader>
      <FlashMessage ok={sp.ok} error={sp.error} />
      <div className="grid gap-5 lg:grid-cols-2">
        <Card title="ロット情報">
          <DefinitionList items={[
            ["業務日", lot.business_date],
            ["品目 / 出荷者", `${lot.item} / ${lot.shipper}`],
            ["荷受", lot.participants?.name],
            ["数量", formatQty(lot.quantity, lot.unit)],
            ["残数量", formatQty(lot.available_qty, lot.unit)],
            ["状態", <StatusBadge key="s" status={lot.status} labels={LOT_STATUS_LABEL} />],
          ]} />
        </Card>
        <Card title="下見・評価の記録（SCR-204）">
          <RoleNotice allowed={hasRole(user, "judge")} role="評価担当" />
          <PostForm action={`/api/lots/${id}/evaluations`} back={back} className="grid gap-3 sm:grid-cols-2">
            <Field label="鮮度"><SelectInput name="freshness" options={[["A", "A（良）"], ["B", "B（普通）"], ["C", "C（要注意）"]]} /></Field>
            <Field label="等級"><TextInput name="grade" required maxLength={20} placeholder="特選" /></Field>
            <div className="sm:col-span-2"><Field label="メモ"><TextInput name="note" maxLength={200} /></Field></div>
            <div><SubmitButton>評価を記録</SubmitButton></div>
          </PostForm>
        </Card>
      </div>
      <Card title="評価履歴（判定は人、システムは記録のみ）">
        <DataTable head={["日時", "鮮度", "等級", "メモ", "評価者"]} empty={!evaluations.data?.length}>
          {evaluations.data?.map((e) => (
            <tr key={e.id}>
              <td>{formatDateTime(e.evaluated_at)}</td><td>{e.freshness}</td><td>{e.grade}</td>
              <td>{e.note}</td><td>{e.profiles?.display_name ?? "移行データ"}</td>
            </tr>
          ))}
        </DataTable>
      </Card>
      <Card title="このロットの取引">
        <DataTable head={["取引コード", "種別", "買い手", "数量", "単価", "金額", "状態"]} empty={!trades.data?.length}>
          {trades.data?.map((t) => (
            <tr key={t.id}>
              <td className="font-mono"><TextLink href={`/trades/${t.id}`}>{t.trade_code}</TextLink></td>
              <td>{DEAL_TYPE_LABEL[t.deal_type]}</td>
              <td>{(t.buyer as unknown as { name: string } | null)?.name}</td>
              <td className="text-right">{formatQty(t.quantity, lot.unit)}</td>
              <td className="text-right">{formatYen(t.unit_price)}</td>
              <td className="text-right">{formatYen(t.amount)}</td>
              <td><StatusBadge status={t.status} labels={TRADE_STATUS_LABEL} /></td>
            </tr>
          ))}
        </DataTable>
      </Card>
    </>
  );
}
