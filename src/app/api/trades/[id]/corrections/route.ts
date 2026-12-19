import { z } from "zod";
import { handleFormPost, parseForm, unwrap } from "@/lib/api/form-post-handler";

const schema = z.object({
  quantity: z.coerce.number().positive("数量は正の数で入力してください"),
  unit_price: z.coerce.number().int("単価は円単位の整数で入力してください").nonnegative(),
  reason: z.string().trim().min(1, "訂正理由を入力してください").max(200),
});

export async function POST(request: Request, ctx: RouteContext<"/api/trades/[id]/corrections">) {
  const { id } = await ctx.params;
  return handleFormPost(request, async ({ form, supabase }) => {
    const input = parseForm(schema, form);
    unwrap(await supabase.rpc("request_correction", {
      p_trade_id: id, p_quantity: input.quantity, p_unit_price: input.unit_price, p_reason: input.reason,
    }));
    return { ok: "訂正を申請しました。照合責任者（申請者以外）の承認で反映されます" };
  });
}
