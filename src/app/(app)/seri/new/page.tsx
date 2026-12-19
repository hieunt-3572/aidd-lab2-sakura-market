import { FlashMessage } from "@/components/flash-message";
import { TradeEntryForm } from "@/components/trade-entry-form";
import { PageHeader } from "@/components/ui-primitives";
import { hasRole, requireUser } from "@/lib/auth/current-user";
import { resolveBusinessDate } from "@/lib/data/market-lookups";
import { createSupabaseServerClient } from "@/lib/supabase/server-client";

export default async function NewSeriResultPage({ searchParams }: PageProps<"/seri/new">) {
  const sp = await searchParams;
  const user = await requireUser();
  const supabase = await createSupabaseServerClient();
  const date = await resolveBusinessDate(supabase, sp.date);

  return (
    <>
      <PageHeader title={`せり結果の記録 — ${date}`} code="SCR-311" />
      <FlashMessage ok={sp.ok} error={sp.error} />
      <p className="mb-3 text-sm text-slate-600">
        せり人が確定した最終結果（落札者・数量・単価）だけを入力します。手やりの記号や写真からの自動読み取りはしません（FR-SERI-01）。
      </p>
      <TradeEntryForm supabase={supabase} dealType="seri" date={date} allowed={hasRole(user, "trade")} back={`/seri/new?date=${date}`} />
    </>
  );
}
