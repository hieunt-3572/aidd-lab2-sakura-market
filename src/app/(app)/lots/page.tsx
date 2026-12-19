import { FlashMessage } from "@/components/flash-message";
import { DataTable, LinkButton, PageHeader, StatusBadge, TextLink } from "@/components/ui-primitives";
import { hasRole, requireUser } from "@/lib/auth/current-user";
import { LOT_STATUS_LABEL } from "@/lib/domain/market-labels";
import { resolveBusinessDate } from "@/lib/data/market-lookups";
import { formatQty } from "@/lib/format/format-japanese-values";
import { createSupabaseServerClient } from "@/lib/supabase/server-client";

export default async function LotsPage({ searchParams }: PageProps<"/lots">) {
  const sp = await searchParams;
  const user = await requireUser();
  const supabase = await createSupabaseServerClient();
  const date = await resolveBusinessDate(supabase, sp.date);
  const { data: lots } = await supabase
    .from("lots")
    .select("id, lot_code, item, shipper, quantity, available_qty, unit, status, participants(name)")
    .eq("business_date", date)
    .order("lot_code");

  return (
    <>
      <PageHeader title={`ロット一覧 — ${date}`} code="SCR-202">
        {hasRole(user, "intake") && <LinkButton href={`/lots/new?date=${date}`} primary>ロットを受付</LinkButton>}
      </PageHeader>
      <FlashMessage ok={sp.ok} error={sp.error} />
      <form className="mb-3 flex items-center gap-2 text-sm">
        <input name="date" type="date" defaultValue={date} className="rounded border border-slate-300 px-2 py-1" />
        <button className="rounded border border-slate-300 bg-white px-2 py-1">表示</button>
      </form>
      <DataTable head={["ロット", "品目", "出荷者", "荷受（卸売業者）", "数量", "残数量", "状態"]} empty={!lots?.length}>
        {lots?.map((l) => (
          <tr key={l.id}>
            <td className="font-mono"><TextLink href={`/lots/${l.id}`}>{l.lot_code}</TextLink></td>
            <td>{l.item}</td>
            <td>{l.shipper}</td>
            <td>{(l.participants as unknown as { name: string } | null)?.name}</td>
            <td className="text-right">{formatQty(l.quantity, l.unit)}</td>
            <td className="text-right font-medium">{formatQty(l.available_qty, l.unit)}</td>
            <td><StatusBadge status={l.status} labels={LOT_STATUS_LABEL} /></td>
          </tr>
        ))}
      </DataTable>
    </>
  );
}
