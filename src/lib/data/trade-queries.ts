import type { SupabaseClient } from "@supabase/supabase-js";

export type TradeListRow = {
  id: string; trade_code: string; business_date: string; deal_type: string; quantity: number; unit_price: number;
  amount: number; status: string; created_at: string;
  lot: { lot_code: string; item: string; unit: string } | null;
  buyer: { code: string; name: string } | null;
};

const TRADE_LIST_SELECT =
  "id, trade_code, business_date, deal_type, quantity:effective_quantity, unit_price:effective_unit_price, " +
  "amount:effective_amount, status, created_at, " +
  "lot:lots(lot_code, item, unit), buyer:participants!trades_buyer_id_fkey(code, name)";

export async function listTrades(
  supabase: SupabaseClient,
  filter: { date?: string; dealType?: string; status?: string; limit?: number },
): Promise<TradeListRow[]> {
  let query = supabase.from("trades").select(TRADE_LIST_SELECT).order("trade_code", { ascending: false });
  if (filter.date) query = query.eq("business_date", filter.date);
  if (filter.dealType) query = query.eq("deal_type", filter.dealType);
  if (filter.status) query = query.eq("status", filter.status);
  const { data, error } = await query.limit(filter.limit ?? 300);
  if (error) throw new Error(error.message);
  return (data ?? []) as unknown as TradeListRow[];
}
