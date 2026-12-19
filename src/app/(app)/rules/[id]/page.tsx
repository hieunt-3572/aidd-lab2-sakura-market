import { notFound } from "next/navigation";
import { FlashMessage } from "@/components/flash-message";
import { PostForm, RoleNotice, SubmitButton } from "@/components/form-controls";
import { Card, DataTable, DefinitionList, PageHeader, StatusBadge } from "@/components/ui-primitives";
import { hasRole, requireUser } from "@/lib/auth/current-user";
import { RULE_STATUS_LABEL } from "@/lib/domain/market-labels";
import { formatDateTime, formatRate, formatYen, formatTaxFactor } from "@/lib/format/format-japanese-values";
import { createSupabaseServerClient } from "@/lib/supabase/server-client";

type RuleDetail = {
  id: string; version_no: number; effective_from: string; tiers: { min_amount: number; rate: number }[]; tax_factor: number;
  note: string | null; status: string; created_by: string | null; created_at: string; approved_at: string | null; rolled_back_at: string | null;
  creator: { display_name: string } | null; approver: { display_name: string } | null;
};

export default async function RuleVersionDetailPage({ params, searchParams }: PageProps<"/rules/[id]">) {
  const [{ id }, sp, user] = await Promise.all([params, searchParams, requireUser()]);
  const supabase = await createSupabaseServerClient();
  const { data } = await supabase.from("rule_versions")
    .select("*, creator:profiles!rule_versions_created_by_fkey(display_name), approver:profiles!rule_versions_approved_by_fkey(display_name)")
    .eq("id", id).maybeSingle();
  if (!data) notFound();
  const r = data as unknown as RuleDetail;
  const canDecide = hasRole(user, "rule_approver");
  const back = `/rules/${id}`;

  return (
    <>
      <PageHeader title={`規程 第${r.version_no}版`} code="SCR-703" />
      <FlashMessage ok={sp.ok} error={sp.error} />
      <div className="grid gap-5 lg:grid-cols-2">
        <Card title="内容">
          <DefinitionList items={[
            ["状態", <StatusBadge key="s" status={r.status} labels={RULE_STATUS_LABEL} />],
            ["適用開始日", r.effective_from],
            ["税係数", formatTaxFactor(r.tax_factor)],
            ["備考", r.note ?? "—"],
            ["起票", `${r.creator?.display_name ?? "移行データ"}（${formatDateTime(r.created_at)}）`],
            ["承認", r.approved_at ? `${r.approver?.display_name ?? "移行データ"}（${formatDateTime(r.approved_at)}）` : "—"],
            ["ロールバック", r.rolled_back_at ? formatDateTime(r.rolled_back_at) : "—"],
          ]} />
          <div className="mt-3">
            <DataTable head={["段階", "下限金額", "料率"]}>
              {r.tiers.map((t, i) => (
                <tr key={i}><td>{i + 1}</td><td className="text-right">{formatYen(t.min_amount)}</td><td className="text-right">{formatRate(t.rate)}</td></tr>
              ))}
            </DataTable>
          </div>
        </Card>
        <Card title="承認・ロールバック（照合部門長）">
          <RoleNotice allowed={canDecide} role="照合部門長" />
          {r.status === "draft" && (
            <PostForm action={`/api/rules/${id}/decision`} back={back}>
              {r.created_by === user.id && <p className="text-xs text-amber-800">あなたが起票した版です。承認は別の人が行います。</p>}
              <SubmitButton name="action" value="approve">承認する</SubmitButton>
            </PostForm>
          )}
          {r.status === "approved" && (
            <PostForm action={`/api/rules/${id}/decision`} back={back}>
              <p className="text-xs text-slate-500">この版で確定した奨励金がある場合はロールバックできません。</p>
              <SubmitButton name="action" value="rollback" tone="danger">ロールバックする</SubmitButton>
            </PostForm>
          )}
          {r.status === "rolled_back" && <p className="text-sm text-slate-500">この版はロールバック済みです。</p>}
        </Card>
      </div>
    </>
  );
}
