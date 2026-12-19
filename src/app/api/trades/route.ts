import { NextResponse } from "next/server";
import { z } from "zod";
import { handleFormPost, parseForm, unwrap } from "@/lib/api/form-post-handler";
import { listTrades } from "@/lib/data/trade-queries";
import { createSupabaseServerClient } from "@/lib/supabase/server-client";

const createSchema = z.object({
  deal_type: z.enum(["aitai", "seri"]),
  business_date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  lot_id: z.uuid("ロットを選択してください"),
  buyer_id: z.uuid("買い手を選択してください"),
  quantity: z.coerce.number().positive("数量は正の数で入力してください"),
  unit_price: z.coerce.number().int("単価は円単位の整数で入力してください").nonnegative(),
});

export async function POST(request: Request) {
  return handleFormPost(request, async ({ form, supabase }) => {
    const input = parseForm(createSchema, form);
    const tradeId = unwrap(await supabase.rpc("create_trade", {
      p_deal_type: input.deal_type, p_business_date: input.business_date, p_lot_id: input.lot_id,
      p_buyer_id: input.buyer_id, p_quantity: input.quantity, p_unit_price: input.unit_price,
    }));
    return { ok: "登録しました（確認待ち）。別の取引責任者の承認で確定します。", redirectTo: `/trades/${tradeId}` };
  });
}

const querySchema = z.object({
  date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional(),
  deal_type: z.enum(["aitai", "seri"]).optional(),
  status: z.enum(["pending", "confirmed", "cancelled", "under_correction"]).optional(),
});

/** JSON read API (same RLS as the screens): GET /api/trades?date=YYYY-MM-DD&deal_type=aitai|seri&status=... */
export async function GET(request: Request) {
  const params = Object.fromEntries(new URL(request.url).searchParams);
  const parsed = querySchema.safeParse(params);
  if (!parsed.success) return NextResponse.json({ error: "パラメータが不正です" }, { status: 400 });
  const supabase = await createSupabaseServerClient();
  const { data } = await supabase.auth.getClaims();
  if (!data?.claims?.sub) return NextResponse.json({ error: "ログインが必要です" }, { status: 401 });
  const trades = await listTrades(supabase, {
    date: parsed.data.date, dealType: parsed.data.deal_type, status: parsed.data.status, limit: 500,
  });
  return NextResponse.json({ count: trades.length, trades });
}
