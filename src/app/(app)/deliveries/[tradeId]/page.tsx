import { notFound } from "next/navigation";
import { FlashMessage } from "@/components/flash-message";
import { Field, PostForm, RoleNotice, SelectInput, SubmitButton, TextInput } from "@/components/form-controls";
import { Card, DataTable, DefinitionList, PageHeader, StatusBadge, TextLink } from "@/components/ui-primitives";
import { hasRole, requireUser } from "@/lib/auth/current-user";
import { DELIVERY_STATUS_LABEL } from "@/lib/domain/market-labels";
import { buyerBlockReason } from "@/lib/domain/participant-eligibility";
import type { ParticipantRow } from "@/lib/data/market-lookups";
import { formatDateTime, formatQty, todayInTokyo } from "@/lib/format/format-japanese-values";
import { createSupabaseServerClient } from "@/lib/supabase/server-client";

type TradeForDelivery = {
  id: string; trade_code: string; quantity: number; status: string;
  lot: { item: string; unit: string } | null;
  buyer: ParticipantRow | null;
  deliveries: { id: string; seq: number; quantity: number; status: string; note: string | null; recorded_at: string }[];
};

export default async function RecordDeliveryPage({ params, searchParams }: PageProps<"/deliveries/[tradeId]">) {
  const [{ tradeId }, sp, user] = await Promise.all([params, searchParams, requireUser()]);
  const supabase = await createSupabaseServerClient();
  const { data } = await supabase
    .from("trades")
    .select("id, trade_code, quantity:effective_quantity, status, lot:lots(item, unit), buyer:participants!trades_buyer_id_fkey(*), deliveries(id, seq, quantity, status, note, recorded_at)")
    .eq("id", tradeId)
    .maybeSingle();
  if (!data) notFound();
  const t = data as unknown as TradeForDelivery;
  const unit = t.lot?.unit ?? "kg";
  const recorded = t.deliveries.filter((d) => d.status !== "exception").reduce((s, d) => s + Number(d.quantity), 0);
  const remaining = Number(t.quantity) - recorded;
  const block = t.buyer ? buyerBlockReason(t.buyer, todayInTokyo()) : null;

  return (
    <>
      <PageHeader title={`引渡しの記録 — ${t.trade_code}`} code="SCR-402" />
      <FlashMessage ok={sp.ok} error={sp.error} />
      <div className="grid gap-5 lg:grid-cols-2">
        <Card title="取引">
          <DefinitionList items={[
            ["取引", <TextLink key="t" href={`/trades/${t.id}`}>{t.trade_code}</TextLink>],
            ["品目", t.lot?.item],
            ["買い手", `${t.buyer?.code} ${t.buyer?.name}`],
            ["本日の資格確認", block ? <span key="b" className="text-rose-700">{block} → 記録すると保留になります</span> : "問題なし"],
            ["取引数量 / 記録済み", `${formatQty(t.quantity, unit)} / ${formatQty(recorded, unit)}`],
            ["残り", formatQty(remaining, unit)],
          ]} />
        </Card>
        <Card title="今回の引渡し（分割可）">
          <RoleNotice allowed={hasRole(user, "delivery")} role="配送担当" />
          {remaining > 0 && t.status === "confirmed" ? (
            <PostForm action="/api/deliveries" back={`/deliveries/${t.id}`}>
              <input type="hidden" name="trade_id" value={t.id} />
              <Field label={`数量（残り ${formatQty(remaining, unit)} まで）`}>
                <TextInput name="quantity" type="number" min={0.1} step={0.1} max={remaining} defaultValue={remaining} required />
              </Field>
              <Field label="結果">
                <SelectInput name="status" options={[["done", "完了"], ["exception", "例外（不足・破損など）"]]} />
              </Field>
              <Field label="メモ（例外時は必須）"><TextInput name="note" maxLength={200} /></Field>
              <SubmitButton>記録する</SubmitButton>
            </PostForm>
          ) : <p className="text-sm text-slate-500">この取引に記録できる残数量はありません。</p>}
        </Card>
      </div>
      <Card title="記録済みの引渡し">
        <DataTable head={["回", "数量", "状態", "メモ", "記録日時"]} empty={t.deliveries.length === 0}>
          {[...t.deliveries].sort((a, b) => a.seq - b.seq).map((d) => (
            <tr key={d.id}>
              <td>{d.seq}</td><td className="text-right">{formatQty(d.quantity, unit)}</td>
              <td><StatusBadge status={d.status} labels={DELIVERY_STATUS_LABEL} /></td>
              <td className="text-xs">{d.note ?? "—"}</td><td>{formatDateTime(d.recorded_at)}</td>
            </tr>
          ))}
        </DataTable>
      </Card>
    </>
  );
}
