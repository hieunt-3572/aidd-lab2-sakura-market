import { FlashMessage } from "@/components/flash-message";
import { PostForm, RoleNotice, SubmitButton, TextInput } from "@/components/form-controls";
import { DataTable, PageHeader, StatusBadge, TextLink } from "@/components/ui-primitives";
import { hasRole, requireUser } from "@/lib/auth/current-user";
import { CORRECTION_STATUS_LABEL } from "@/lib/domain/market-labels";
import { formatDateTime, formatYen } from "@/lib/format/format-japanese-values";
import { createSupabaseServerClient } from "@/lib/supabase/server-client";

type Values = { quantity: number; unit_price: number; amount: number };
type CorrectionRow = {
  id: string; reason: string; status: string; requested_by: string; requested_at: string; decision_note: string | null;
  before_values: Values; after_values: Values;
  trade: { id: string; trade_code: string; business_date: string } | null;
  requester: { display_name: string } | null;
};

export default async function CorrectionsPage({ searchParams }: PageProps<"/corrections">) {
  const sp = await searchParams;
  const user = await requireUser();
  const supabase = await createSupabaseServerClient();
  const { data } = await supabase
    .from("trade_corrections")
    .select("id, reason, status, requested_by, requested_at, decision_note, before_values, after_values, trade:trades(id, trade_code, business_date), requester:profiles!trade_corrections_requested_by_fkey(display_name)")
    .order("requested_at", { ascending: false })
    .limit(100);
  const rows = (data ?? []) as unknown as CorrectionRow[];
  const canDecide = hasRole(user, "settlement_manager");

  return (
    <>
      <PageHeader title="訂正申請（確定後の修正）" code="SCR-322" />
      <FlashMessage ok={sp.ok} error={sp.error} />
      <RoleNotice allowed={canDecide} role="照合責任者" />
      <p className="mb-3 text-xs text-slate-500">確定・締め済みの取引は直接書き換えず、申請と承認で反映します。変更前の値は履歴と監査ログに残ります。</p>
      <DataTable head={["申請日時", "取引", "理由", "変更前 → 変更後（金額）", "申請者", "状態", "承認・却下"]} empty={rows.length === 0}>
        {rows.map((c) => (
          <tr key={c.id}>
            <td className="whitespace-nowrap">{formatDateTime(c.requested_at)}</td>
            <td className="font-mono"><TextLink href={`/trades/${c.trade?.id}`}>{c.trade?.trade_code}</TextLink></td>
            <td>{c.reason}</td>
            <td className="whitespace-nowrap text-xs">{formatYen(c.before_values.amount)} → {formatYen(c.after_values.amount)}</td>
            <td>{c.requester?.display_name}</td>
            <td><StatusBadge status={c.status} labels={CORRECTION_STATUS_LABEL} /></td>
            <td>
              {c.status === "pending" && canDecide && c.requested_by !== user.id ? (
                <PostForm action={`/api/corrections/${c.id}/decision`} back="/corrections" className="flex flex-wrap items-center gap-1">
                  <TextInput name="note" placeholder="メモ（却下時は必須）" maxLength={200} />
                  <SubmitButton name="decision" value="approve">承認</SubmitButton>
                  <SubmitButton name="decision" value="reject" tone="danger">却下</SubmitButton>
                </PostForm>
              ) : (
                <span className="text-xs text-slate-500">{c.status === "pending" && c.requested_by === user.id ? "本人申請" : c.decision_note ?? "—"}</span>
              )}
            </td>
          </tr>
        ))}
      </DataTable>
    </>
  );
}
