import { z } from "zod";
import { handleFormPost, parseForm, unwrap, UserFacingError } from "@/lib/api/form-post-handler";

const schema = z.object({
  decision: z.enum(["approve", "reject"]),
  reason: z.string().trim().max(200).default(""),
});

export async function POST(request: Request, ctx: RouteContext<"/api/trades/[id]/decision">) {
  const { id } = await ctx.params;
  return handleFormPost(request, async ({ form, supabase }) => {
    const input = parseForm(schema, form);
    if (input.decision === "reject" && !input.reason) throw new UserFacingError("却下理由を入力してください");
    unwrap(await supabase.rpc("decide_trade", {
      p_trade_id: id, p_approve: input.decision === "approve", p_reason: input.reason || null,
    }));
    return { ok: input.decision === "approve" ? "承認し、取引を確定しました" : "却下しました（取消・数量はロットに戻りました）" };
  });
}
