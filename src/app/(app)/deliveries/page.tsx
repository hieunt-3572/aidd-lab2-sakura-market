import { FlashMessage } from "@/components/flash-message";
import { DataTable, PageHeader, TextLink } from "@/components/ui-primitives";
import { resolveBusinessDate } from "@/lib/data/market-lookups";
import { formatQty } from "@/lib/format/format-japanese-values";
import { createSupabaseServerClient } from "@/lib/supabase/server-client";

type Row = {
  id: string; trade_code: string; quantity: number;
  lot: { item: string; unit: string } | null;
  buyer: { code: string; name: string } | null;
  deliveries: { quantity: number; status: string }[];
};

export default async function DeliveriesPage({ searchParams }: PageProps<"/deliveries">) {
  const sp = await searchParams;
  const supabase = await createSupabaseServerClient();
  const date = await resolveBusinessDate(supabase, sp.date);
  const { data } = await supabase
    .from("trades")
    .select("id, trade_code, quantity:effective_quantity, lot:lots(item, unit), buyer:participants!trades_buyer_id_fkey(code, name), deliveries(quantity, status)")
    .eq("business_date", date)
    .eq("status", "confirmed")
    .order("trade_code");
  const rows = (data ?? []) as unknown as Row[];

  return (
    <>
      <PageHeader title={`引渡し一覧 — ${date}`} code="SCR-401" />
      <FlashMessage ok={sp.ok} error={sp.error} />
      <form className="mb-3 flex items-center gap-2 text-sm">
        <input name="date" type="date" defaultValue={date} className="rounded border border-slate-300 px-2 py-1" />
        <button className="rounded border border-slate-300 bg-white px-2 py-1">表示</button>
      </form>
      <DataTable head={["取引コード", "品目", "買い手", "取引数量", "引渡し済み", "保留", "残り", ""]} empty={rows.length === 0}>
        {rows.map((t) => {
          const done = t.deliveries.filter((d) => d.status === "done").reduce((s, d) => s + Number(d.quantity), 0);
          const held = t.deliveries.filter((d) => d.status === "hold").reduce((s, d) => s + Number(d.quantity), 0);
          const remaining = Number(t.quantity) - done - held;
          return (
            <tr key={t.id}>
              <td className="font-mono"><TextLink href={`/trades/${t.id}`}>{t.trade_code}</TextLink></td>
              <td>{t.lot?.item}</td>
              <td>{t.buyer?.code} {t.buyer?.name}</td>
              <td className="text-right">{formatQty(t.quantity, t.lot?.unit)}</td>
              <td className="text-right">{formatQty(done, t.lot?.unit)}</td>
              <td className="text-right">{held > 0 ? <span className="text-amber-700">{formatQty(held, t.lot?.unit)}</span> : "—"}</td>
              <td className="text-right font-medium">{formatQty(remaining, t.lot?.unit)}</td>
              <td>{remaining > 0 && <TextLink href={`/deliveries/${t.id}`}>記録</TextLink>}</td>
            </tr>
          );
        })}
      </DataTable>
    </>
  );
}
