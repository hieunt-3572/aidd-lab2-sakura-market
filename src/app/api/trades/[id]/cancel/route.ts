import { z } from "zod";
import { handleFormPost, parseForm, unwrap } from "@/lib/api/form-post-handler";

const schema = z.object({ reason: z.string().trim().min(1, "取消理由を入力してください").max(200) });

export async function POST(request: Request, ctx: RouteContext<"/api/trades/[id]/cancel">) {
  const { id } = await ctx.params;
  return handleFormPost(request, async ({ form, supabase }) => {
    const input = parseForm(schema, form);
    unwrap(await supabase.rpc("cancel_trade", { p_trade_id: id, p_reason: input.reason }));
    return { ok: "取引を取消し、ロットの残数量を戻しました" };
  });
}
