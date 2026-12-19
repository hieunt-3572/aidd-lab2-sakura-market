import { DataTable, StatusBadge, TextLink } from "@/components/ui-primitives";
import { DEAL_TYPE_LABEL, TRADE_STATUS_LABEL } from "@/lib/domain/market-labels";
import type { TradeListRow } from "@/lib/data/trade-queries";
import { formatQty, formatYen } from "@/lib/format/format-japanese-values";

export function TradeListTable({ trades, showDealType }: { trades: TradeListRow[]; showDealType?: boolean }) {
  const head = ["取引コード", "業務日", ...(showDealType ? ["種別"] : []), "ロット・品目", "買い手", "数量", "単価", "金額", "状態"];
  return (
    <DataTable head={head} empty={trades.length === 0}>
      {trades.map((t) => (
        <tr key={t.id}>
          <td className="font-mono"><TextLink href={`/trades/${t.id}`}>{t.trade_code}</TextLink></td>
          <td className="whitespace-nowrap">{t.business_date}</td>
          {showDealType && <td>{DEAL_TYPE_LABEL[t.deal_type]}</td>}
          <td className="whitespace-nowrap">{t.lot?.lot_code} {t.lot?.item}</td>
          <td>{t.buyer?.code} {t.buyer?.name}</td>
          <td className="text-right">{formatQty(t.quantity, t.lot?.unit)}</td>
          <td className="text-right">{formatYen(t.unit_price)}</td>
          <td className="text-right">{formatYen(t.amount)}</td>
          <td><StatusBadge status={t.status} labels={TRADE_STATUS_LABEL} /></td>
        </tr>
      ))}
    </DataTable>
  );
}

export function TradeFilterForm({ date, status }: { date: string; status?: string }) {
  return (
    <form className="mb-3 flex flex-wrap items-center gap-2 text-sm">
      <input name="date" type="date" defaultValue={date} className="rounded border border-slate-300 px-2 py-1" />
      <select name="status" defaultValue={status ?? ""} className="rounded border border-slate-300 px-2 py-1">
        <option value="">すべての状態</option>
        {Object.entries(TRADE_STATUS_LABEL).map(([v, l]) => <option key={v} value={v}>{l}</option>)}
      </select>
      <button className="rounded border border-slate-300 bg-white px-2 py-1">表示</button>
    </form>
  );
}
