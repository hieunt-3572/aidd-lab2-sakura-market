import { FlashMessage } from "@/components/flash-message";
import { RoleNotice } from "@/components/form-controls";
import { DataTable, PageHeader, TextLink } from "@/components/ui-primitives";
import { hasRole, requireUser } from "@/lib/auth/current-user";
import { firstParam } from "@/lib/data/market-lookups";
import { formatDateTime } from "@/lib/format/format-japanese-values";
import { createSupabaseServerClient } from "@/lib/supabase/server-client";

const TABLES = ["trades", "trade_corrections", "deliveries", "payments", "participants", "lots", "rule_versions", "business_days", "incentive_results", "profiles"];
const IGNORED_KEYS = new Set(["updated_at", "created_at", "recorded_at"]);

/** Only the fields that changed, so a reviewer sees before → after at a glance. */
function changedFields(before: Record<string, unknown> | null, after: Record<string, unknown> | null): string {
  if (!before) return "新規作成";
  if (!after) return "削除";
  return Object.keys(after)
    .filter((k) => !IGNORED_KEYS.has(k) && JSON.stringify(before[k]) !== JSON.stringify(after[k]))
    .map((k) => `${k}: ${JSON.stringify(before[k])} → ${JSON.stringify(after[k])}`)
    .join(" ／ ") || "（変更なし）";
}

export default async function AuditLogPage({ searchParams }: PageProps<"/audit">) {
  const sp = await searchParams;
  const user = await requireUser();
  const supabase = await createSupabaseServerClient();
  const table = firstParam(sp.table);
  let query = supabase.from("audit_logs").select("*").order("id", { ascending: false }).limit(200);
  if (table && TABLES.includes(table)) query = query.eq("table_name", table);
  const [{ data: logs }, { data: profiles }] = await Promise.all([query, supabase.from("profiles").select("id, display_name")]);
  const nameOf = new Map((profiles ?? []).map((p) => [p.id, p.display_name]));

  return (
    <>
      <PageHeader title="監査ログ（最新200件）" code="SCR-901" />
      <FlashMessage ok={sp.ok} error={sp.error} />
      <RoleNotice allowed={hasRole(user, "sys_admin", "settlement_manager")} role="システム管理者・照合責任者" />
      <p className="mb-3 text-xs text-slate-500">すべての登録・変更はデータベースのトリガーで自動記録され、画面からは変更・削除できません。</p>
      <div className="mb-3 flex flex-wrap gap-2 text-sm">
        <TextLink href="/audit">すべて</TextLink>
        {TABLES.map((t) => <TextLink key={t} href={`/audit?table=${t}`}>{t}</TextLink>)}
      </div>
      <DataTable head={["日時", "操作者", "テーブル", "操作", "変更内容"]} empty={!logs?.length}>
        {logs?.map((l) => (
          <tr key={l.id}>
            <td className="whitespace-nowrap">{formatDateTime(l.at)}</td>
            <td>{l.actor ? nameOf.get(l.actor) ?? l.actor.slice(0, 8) : "システム/移行"}</td>
            <td className="font-mono text-xs">{l.table_name}</td>
            <td>{l.action}</td>
            <td className="max-w-xl break-all font-mono text-xs">{changedFields(l.before_values, l.after_values)}</td>
          </tr>
        ))}
      </DataTable>
    </>
  );
}
