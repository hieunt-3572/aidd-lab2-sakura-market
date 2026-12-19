import { FlashMessage } from "@/components/flash-message";
import { DataTable, LinkButton, PageHeader, StatusBadge, TextLink } from "@/components/ui-primitives";
import { hasRole, requireUser } from "@/lib/auth/current-user";
import { activeRuleVersion } from "@/lib/domain/incentive-calculation";
import { RULE_STATUS_LABEL } from "@/lib/domain/market-labels";
import type { RuleVersionRow } from "@/lib/data/incentive-period-loader";
import { formatRate, formatYen, todayInTokyo } from "@/lib/format/format-japanese-values";
import { createSupabaseServerClient } from "@/lib/supabase/server-client";

export default async function RuleVersionsPage({ searchParams }: PageProps<"/rules">) {
  const sp = await searchParams;
  const user = await requireUser();
  const supabase = await createSupabaseServerClient();
  const { data } = await supabase.from("rule_versions").select("*").order("version_no", { ascending: false });
  const versions = (data ?? []) as RuleVersionRow[];
  const current = activeRuleVersion(versions, todayInTokyo());

  return (
    <>
      <PageHeader title="規程版（完納奨励金の料率表）" code="SCR-701">
        {hasRole(user, "rule_admin") && <LinkButton href="/rules/new" primary>新しい版を起票</LinkButton>}
      </PageHeader>
      <FlashMessage ok={sp.ok} error={sp.error} />
      <p className="mb-3 text-xs text-slate-500">
        規程の変更はコードを変えず、版の起票→承認（起票者以外）で行います。適用開始日は明日以降に限り、確定済みの期間には遡りません（11-04）。
      </p>
      <DataTable head={["版", "適用開始日", "料率（下限金額→料率）", "状態", "備考"]} empty={versions.length === 0}>
        {versions.map((v) => (
          <tr key={v.id}>
            <td><TextLink href={`/rules/${v.id}`}>第{v.version_no}版</TextLink>{current?.id === v.id && <span className="ml-1 text-xs text-emerald-700">（現在適用中）</span>}</td>
            <td>{v.effective_from}</td>
            <td className="text-xs">{v.tiers.map((t) => `${formatYen(t.min_amount)}〜 ${formatRate(t.rate)}`).join(" ／ ")}</td>
            <td><StatusBadge status={v.status} labels={RULE_STATUS_LABEL} /></td>
            <td className="text-xs">{v.note}</td>
          </tr>
        ))}
      </DataTable>
    </>
  );
}
