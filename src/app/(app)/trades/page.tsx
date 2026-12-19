import { FlashMessage } from "@/components/flash-message";
import { TradeFilterForm, TradeListTable } from "@/components/trade-list-table";
import { LinkButton, PageHeader } from "@/components/ui-primitives";
import { hasRole, requireUser } from "@/lib/auth/current-user";
import { firstParam, resolveBusinessDate } from "@/lib/data/market-lookups";
import { listTrades } from "@/lib/data/trade-queries";
import { createSupabaseServerClient } from "@/lib/supabase/server-client";

export default async function AitaiTradesPage({ searchParams }: PageProps<"/trades">) {
  const sp = await searchParams;
  const user = await requireUser();
  const supabase = await createSupabaseServerClient();
  const date = await resolveBusinessDate(supabase, sp.date);
  const status = firstParam(sp.status) || undefined;
  const trades = await listTrades(supabase, { date, dealType: "aitai", status });

  return (
    <>
      <PageHeader title={`相対取引一覧 — ${date}`} code="SCR-302">
        {hasRole(user, "trade") && <LinkButton href={`/trades/new?date=${date}`} primary>相対取引を登録</LinkButton>}
      </PageHeader>
      <FlashMessage ok={sp.ok} error={sp.error} />
      <TradeFilterForm date={date} status={status} />
      <TradeListTable trades={trades} />
      <p className="mt-2 text-xs text-slate-500">JSON でも取得できます: <code>/api/trades?date={date}&amp;deal_type=aitai</code></p>
    </>
  );
}
