import { notFound } from "next/navigation";
import { FlashMessage } from "@/components/flash-message";
import { Field, PostForm, RoleNotice, SelectInput, SubmitButton, TextInput } from "@/components/form-controls";
import { Card, DataTable, DefinitionList, PageHeader, StatusBadge, TextLink } from "@/components/ui-primitives";
import { hasRole, requireUser } from "@/lib/auth/current-user";
import { BASIS_LABEL, DEAL_TYPE_LABEL, KIND_LABEL, PARTICIPANT_STATUS_LABEL, TRADE_STATUS_LABEL } from "@/lib/domain/market-labels";
import { buyerBlockReason } from "@/lib/domain/participant-eligibility";
import type { ParticipantRow } from "@/lib/data/market-lookups";
import { formatDateTime, formatYen, todayInTokyo } from "@/lib/format/format-japanese-values";
import { createSupabaseServerClient } from "@/lib/supabase/server-client";

export default async function ParticipantDetailPage({ params, searchParams }: PageProps<"/participants/[id]">) {
  const [{ id }, sp, user] = await Promise.all([params, searchParams, requireUser()]);
  const supabase = await createSupabaseServerClient();
  const { data } = await supabase.from("participants").select("*").eq("id", id).maybeSingle();
  if (!data) notFound();
  const p = data as ParticipantRow;
  const [history, trades] = await Promise.all([
    supabase.from("participant_status_history").select("*, profiles(display_name)").eq("participant_id", id).order("changed_at", { ascending: false }),
    supabase.from("trades").select("id, trade_code, business_date, deal_type, amount:effective_amount, status")
      .or(`buyer_id.eq.${id},seller_id.eq.${id}`).order("business_date", { ascending: false }).limit(10),
  ]);
  const today = todayInTokyo();
  const block = p.kind === "wholesaler" ? null : buyerBlockReason(p, today);
  const back = `/participants/${id}`;

  return (
    <>
      <PageHeader title={`${p.name}（${p.code}）`} code="SCR-102 / SCR-103" />
      <FlashMessage ok={sp.ok} error={sp.error} />
      <div className="grid gap-5 lg:grid-cols-2">
        <Card title="基本情報">
          <DefinitionList items={[
            ["区分", KIND_LABEL[p.kind]],
            ["資格", `${BASIS_LABEL[p.basis]} ${p.basis_no ?? ""}`],
            ["有効期間", `${p.valid_from} 〜 ${p.valid_to ?? "期限なし"}`],
            ["状態", <StatusBadge key="s" status={p.status} labels={PARTICIPANT_STATUS_LABEL} />],
            [`本日（${today}）`, p.kind === "wholesaler" ? "売り手" : block ? <span key="b" className="text-rose-700">{block}</span> : "取引可"],
            ["参加上限/日", p.daily_limit ? formatYen(p.daily_limit) : "—"],
            ["支払期日", `取引日から${p.payment_terms_days}日後`],
            ["担当者・電話", `${p.contact_name ?? "—"} / ${p.phone ?? "—"}`],
          ]} />
        </Card>
        <Card title="状態の変更（停止・失効・再審査・更新）">
          <RoleNotice allowed={hasRole(user, "participant_admin")} role="参加者管理" />
          <PostForm action={`/api/participants/${id}/status`} back={back}>
            <Field label="新しい状態">
              <SelectInput name="status" defaultValue={p.status} options={Object.entries(PARTICIPANT_STATUS_LABEL)} />
            </Field>
            <Field label="有効期間 終了（更新する場合のみ）"><TextInput name="valid_to" type="date" /></Field>
            <Field label="理由"><TextInput name="reason" required maxLength={200} /></Field>
            <SubmitButton>変更して履歴に記録</SubmitButton>
          </PostForm>
        </Card>
      </div>
      <Card title="状態の変更履歴">
        <DataTable head={["日時", "変更前", "変更後", "理由", "変更者"]} empty={!history.data?.length}>
          {history.data?.map((h) => (
            <tr key={h.id}>
              <td className="whitespace-nowrap">{formatDateTime(h.changed_at)}</td>
              <td>{PARTICIPANT_STATUS_LABEL[h.from_status]}</td>
              <td>{PARTICIPANT_STATUS_LABEL[h.to_status]}</td>
              <td>{h.reason}</td>
              <td>{h.profiles?.display_name ?? "移行データ"}</td>
            </tr>
          ))}
        </DataTable>
      </Card>
      <Card title="最近の取引（10件）">
        <DataTable head={["取引コード", "業務日", "種別", "金額", "状態"]} empty={!trades.data?.length}>
          {trades.data?.map((t) => (
            <tr key={t.id}>
              <td className="font-mono"><TextLink href={`/trades/${t.id}`}>{t.trade_code}</TextLink></td>
              <td>{t.business_date}</td>
              <td>{DEAL_TYPE_LABEL[t.deal_type]}</td>
              <td className="text-right">{formatYen(t.amount)}</td>
              <td><StatusBadge status={t.status} labels={TRADE_STATUS_LABEL} /></td>
            </tr>
          ))}
        </DataTable>
      </Card>
    </>
  );
}
