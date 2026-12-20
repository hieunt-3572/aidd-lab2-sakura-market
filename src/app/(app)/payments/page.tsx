import { FlashMessage } from "@/components/flash-message";
import { PostForm, RoleNotice, SubmitButton, TextInput } from "@/components/form-controls";
import { Badge, DataTable, PageHeader, TextLink } from "@/components/ui-primitives";
import { hasRole, requireUser } from "@/lib/auth/current-user";
import { dueDateOf } from "@/lib/domain/incentive-calculation";
import { firstParam } from "@/lib/data/market-lookups";
import { formatYen, todayInTokyo } from "@/lib/format/format-japanese-values";
import { createSupabaseServerClient } from "@/lib/supabase/server-client";
import { monthRange, resolvePeriod } from "@/lib/format/month-range";

type Row = {
  id: string; trade_code: string; business_date: string; amount: number;
  buyer: { code: string; name: string; payment_terms_days: number } | null;
  payments: { paid_date: string; amount: number } | null;
};

export default async function PaymentsPage({ searchParams }: PageProps<"/payments">) {
  const sp = await searchParams;
  const user = await requireUser();
  const supabase = await createSupabaseServerClient();
  const today = todayInTokyo();
  const period = resolvePeriod(sp.period, today.slice(0, 7));
  const unpaidOnly = firstParam(sp.unpaid) === "1";
  const { from, to } = monthRange(period);
  const { data } = await supabase
    .from("trades")
    .select("id, trade_code, business_date, amount:effective_amount, buyer:participants!trades_buyer_id_fkey(code, name, payment_terms_days), payments(paid_date, amount)")
    .eq("status", "confirmed").gte("business_date", from).lte("business_date", to)
    .order("business_date").order("trade_code");
  const rows = ((data ?? []) as unknown as Row[]).filter((t) => !unpaidOnly || !t.payments);
  const canRecord = hasRole(user, "settlement");
  const back = `/payments?period=${period}${unpaidOnly ? "&unpaid=1" : ""}`;

  return (
    <>
      <PageHeader title={`入金の記録 — ${period}`} code="SCR-504" />
      <FlashMessage ok={sp.ok} error={sp.error} />
      <form className="mb-3 flex flex-wrap items-center gap-2 text-sm">
        <input name="period" type="month" defaultValue={period} className="rounded border border-slate-300 px-2 py-1" />
        <label className="flex items-center gap-1"><input type="checkbox" name="unpaid" value="1" defaultChecked={unpaidOnly} />未入金のみ</label>
        <button className="rounded border border-slate-300 bg-white px-2 py-1">表示</button>
      </form>
      <RoleNotice allowed={canRecord} role="照合事務" />
      <p className="mb-3 text-xs text-slate-500">支払期日＝取引日＋参加者ごとの支払日数。期日を1日でも過ぎた入金は遅延となり、その期間の完納奨励金は0円になります。</p>
      <DataTable head={["取引", "取引日", "買い手", "金額", "支払期日", "入金日", "判定", "入金を記録"]} empty={rows.length === 0}>
        {rows.map((t) => {
          const due = dueDateOf(t.business_date, t.buyer?.payment_terms_days ?? 0);
          const paid = t.payments?.paid_date;
          const late = paid ? paid > due : today > due;
          return (
            <tr key={t.id}>
              <td className="font-mono"><TextLink href={`/trades/${t.id}`}>{t.trade_code}</TextLink></td>
              <td>{t.business_date}</td>
              <td>{t.buyer?.code} {t.buyer?.name}</td>
              <td className="text-right">
                {formatYen(t.amount)}
                {t.payments && Number(t.payments.amount) !== Number(t.amount) && (
                  <div className="text-xs text-amber-700">{`入金 ${formatYen(t.payments.amount)}（訂正後との差額 ${formatYen(Number(t.amount) - Number(t.payments.amount))}）`}</div>
                )}
              </td>
              <td>{due}</td>
              <td>{paid ?? "—"}</td>
              <td>{late ? <Badge tone="red">遅延</Badge> : paid ? <Badge tone="green">期日内</Badge> : <Badge>未入金</Badge>}</td>
              <td>
                {canRecord && !paid && (
                  <PostForm action="/api/payments" back={back} className="flex gap-1">
                    <input type="hidden" name="trade_id" value={t.id} />
                    <TextInput name="paid_date" type="date" defaultValue={today} max={today} required />
                    <SubmitButton tone="plain">記録</SubmitButton>
                  </PostForm>
                )}
              </td>
            </tr>
          );
        })}
      </DataTable>
    </>
  );
}
