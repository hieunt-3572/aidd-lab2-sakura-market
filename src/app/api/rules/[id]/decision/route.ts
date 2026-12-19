import { z } from "zod";
import { handleFormPost, parseForm, unwrap } from "@/lib/api/form-post-handler";

const schema = z.object({ action: z.enum(["approve", "rollback"]) });

export async function POST(request: Request, ctx: RouteContext<"/api/rules/[id]/decision">) {
  const { id } = await ctx.params;
  return handleFormPost(request, async ({ form, supabase }) => {
    const { action } = parseForm(schema, form);
    unwrap(await supabase.rpc("decide_rule_version", { p_id: id, p_action: action }));
    return { ok: action === "approve" ? "承認しました。適用開始日から有効になります" : "ロールバックしました。前の承認済みの版が適用されます" };
  });
}
