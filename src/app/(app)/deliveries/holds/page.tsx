import { FlashMessage } from "@/components/flash-message";
import { PostForm, RoleNotice, SubmitButton, TextInput } from "@/components/form-controls";
import { DataTable, PageHeader, TextLink } from "@/components/ui-primitives";
import { hasRole, requireUser } from "@/lib/auth/current-user";
import { buyerBlockReason } from "@/lib/domain/participant-eligibility";
import type { ParticipantRow } from "@/lib/data/market-lookups";
import { formatDateTime, formatQty, todayInTokyo } from "@/lib/format/format-japanese-values";
import { createSupabaseServerClient } from "@/lib/supabase/server-client";

type HoldRow = {
  id: string; quantity: number; note: string | null; recorded_at: string;
  trade: { id: string; trade_code: string; lot: { unit: string } | null; buyer: ParticipantRow | null } | null;
};

export default async function DeliveryHoldsPage({ searchParams }: PageProps<"/deliveries/holds">) {
  const sp = await searchParams;
  const user = await requireUser();
  const supabase = await createSupabaseServerClient();
  const { data } = await supabase
    .from("deliveries")
    .select("id, quantity, note, recorded_at, trade:trades(id, trade_code, lot:lots(unit), buyer:participants!trades_buyer_id_fkey(*))")
    .eq("status", "hold")
    .order("recorded_at");
  const holds = (data ?? []) as unknown as HoldRow[];
  const canRelease = hasRole(user, "participant_admin");
  const today = todayInTokyo();

  return (
    <>
      <PageHeader title="保留中の引渡し（資格の再確認）" code="SCR-403" />
      <FlashMessage ok={sp.ok} error={sp.error} />
      <p className="mb-3 text-xs text-slate-500">
        取引確定後に買い手の許可・承認が停止・失効した場合、引渡しは保留になります（FIG-014）。資格が回復するまで解除できません。
      </p>
      <RoleNotice allowed={canRelease} role="参加者管理" />
      <DataTable head={["取引", "買い手", "数量", "保留理由", "保留日時", "現在の資格", "解除"]} empty={holds.length === 0}>
        {holds.map((h) => {
          const buyer = h.trade?.buyer;
          const block = buyer ? buyerBlockReason(buyer, today) : "買い手不明";
          return (
            <tr key={h.id}>
              <td className="font-mono"><TextLink href={`/trades/${h.trade?.id}`}>{h.trade?.trade_code}</TextLink></td>
              <td>{buyer && <TextLink href={`/participants/${buyer.id}`}>{buyer.code} {buyer.name}</TextLink>}</td>
              <td className="text-right">{formatQty(h.quantity, h.trade?.lot?.unit)}</td>
              <td className="text-xs">{h.note}</td>
              <td className="whitespace-nowrap">{formatDateTime(h.recorded_at)}</td>
              <td className="text-xs">{block ? <span className="text-rose-700">{block}</span> : "回復済み"}</td>
              <td>
                {canRelease && !block ? (
                  <PostForm action={`/api/deliveries/${h.id}/release`} back="/deliveries/holds" className="flex gap-1">
                    <TextInput name="reason" placeholder="解除理由" required maxLength={200} />
                    <SubmitButton>解除</SubmitButton>
                  </PostForm>
                ) : <span className="text-xs text-slate-400">—</span>}
              </td>
            </tr>
          );
        })}
      </DataTable>
    </>
  );
}
