import { FlashMessage } from "@/components/flash-message";
import { TradeFilterForm, TradeListTable } from "@/components/trade-list-table";
import { LinkButton, PageHeader } from "@/components/ui-primitives";
import { hasRole, requireUser } from "@/lib/auth/current-user";
import { firstParam, resolveBusinessDate } from "@/lib/data/market-lookups";
import { listTrades } from "@/lib/data/trade-queries";
import { createSupabaseServerClient } from "@/lib/supabase/server-client";

export default async function SeriResultsPage({ searchParams }: PageProps<"/seri">) {
  const sp = await searchParams;
  const user = await requireUser();
  const supabase = await createSupabaseServerClient();
  const date = await resolveBusinessDate(supabase, sp.date);
  const status = firstParam(sp.status) || undefined;
  const trades = await listTrades(supabase, { date, dealType: "seri", status });

  return (
    <>
      <PageHeader title={`せり結果一覧 — ${date}`} code="SCR-312">
        {hasRole(user, "trade") && <LinkButton href={`/seri/new?date=${date}`} primary>せり結果を記録</LinkButton>}
      </PageHeader>
      <FlashMessage ok={sp.ok} error={sp.error} />
      <p className="mb-3 text-xs text-slate-500">せりは補助フロー（全体の約1割）。手やりの記号は自動認識せず、担当者が最終結果だけを入力します（FR-SERI-01）。</p>
      <TradeFilterForm date={date} status={status} />
      <TradeListTable trades={trades} />
    </>
  );
}
