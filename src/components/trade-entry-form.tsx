import type { SupabaseClient } from "@supabase/supabase-js";
import { Field, PostForm, RoleNotice, SelectInput, SubmitButton, TextInput } from "@/components/form-controls";
import { Card } from "@/components/ui-primitives";
import { KIND_LABEL } from "@/lib/domain/market-labels";
import { buyerBlockReason } from "@/lib/domain/participant-eligibility";
import { listBuyers } from "@/lib/data/market-lookups";
import { formatQty } from "@/lib/format/format-japanese-values";

const SERI_BUYER_KINDS = ["middleman", "buyer_participant"];

/** Shared entry form for 相対取引 and せり results. The database re-checks every rule shown here. */
export async function TradeEntryForm(props: {
  supabase: SupabaseClient; dealType: "aitai" | "seri"; date: string; lotId?: string; allowed: boolean; back: string;
}) {
  const { supabase, dealType, date, lotId, allowed, back } = props;
  const [{ data: lots }, buyers] = await Promise.all([
    supabase.from("lots").select("id, lot_code, item, available_qty, unit").eq("business_date", date).gt("available_qty", 0).order("lot_code"),
    listBuyers(supabase, dealType === "seri" ? SERI_BUYER_KINDS : undefined),
  ]);
  const buyerOptions = buyers.map((b) => {
    const block = buyerBlockReason(b, date);
    return [b.id, `${b.code} ${b.name}（${KIND_LABEL[b.kind]}）${block ? ` — 取引不可: ${block}` : ""}`] as [string, string];
  });

  return (
    <Card>
      <RoleNotice allowed={allowed} role="取引担当" />
      {!lots?.length ? (
        <p className="text-sm text-slate-500">{date} に残数量のあるロットがありません。業務日を変えるか、ロットを受付してください。</p>
      ) : (
        <PostForm action="/api/trades" back={back} className="grid max-w-2xl gap-3 sm:grid-cols-2">
          <input type="hidden" name="deal_type" value={dealType} />
          <input type="hidden" name="business_date" value={date} />
          <div className="sm:col-span-2">
            <Field label="ロット">
              <SelectInput name="lot_id" defaultValue={lotId} required
                options={lots.map((l) => [l.id, `${l.lot_code} ${l.item}（残 ${formatQty(l.available_qty, l.unit)}）`])} />
            </Field>
          </div>
          <div className="sm:col-span-2">
            <Field label={dealType === "seri" ? "落札者（仲卸・売買参加者のみ）" : "買い手"}
              hint="資格（許可・承認）の有効性と参加上限は登録時にデータベースでも再確認します">
              <SelectInput name="buyer_id" options={buyerOptions} required />
            </Field>
          </div>
          <Field label="数量"><TextInput name="quantity" type="number" min={0.1} step={0.1} required /></Field>
          <Field label="単価（円）"><TextInput name="unit_price" type="number" min={0} step={1} required /></Field>
          <p className="text-xs text-slate-500 sm:col-span-2">
            登録すると「確認待ち」になり、別の取引責任者が承認して確定します（起票者本人は承認できません）。
          </p>
          <div className="sm:col-span-2"><SubmitButton>{dealType === "seri" ? "せり結果を記録" : "相対取引を登録"}</SubmitButton></div>
        </PostForm>
      )}
    </Card>
  );
}
