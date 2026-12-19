import { FlashMessage } from "@/components/flash-message";
import { TradeEntryForm } from "@/components/trade-entry-form";
import { PageHeader } from "@/components/ui-primitives";
import { hasRole, requireUser } from "@/lib/auth/current-user";
import { firstParam, resolveBusinessDate } from "@/lib/data/market-lookups";
import { createSupabaseServerClient } from "@/lib/supabase/server-client";

export default async function NewAitaiTradePage({ searchParams }: PageProps<"/trades/new">) {
  const sp = await searchParams;
  const user = await requireUser();
  const supabase = await createSupabaseServerClient();
  const date = await resolveBusinessDate(supabase, sp.date);
  const lotId = firstParam(sp.lot);

  return (
    <>
      <PageHeader title={`相対取引の登録 — ${date}`} code="SCR-301" />
      <FlashMessage ok={sp.ok} error={sp.error} />
      <TradeEntryForm supabase={supabase} dealType="aitai" date={date} lotId={lotId}
        allowed={hasRole(user, "trade")} back={`/trades/new?date=${date}${lotId ? `&lot=${lotId}` : ""}`} />
    </>
  );
}
