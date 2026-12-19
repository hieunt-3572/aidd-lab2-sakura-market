import { z } from "zod";
import { handleFormPost, parseForm, unwrap, UserFacingError } from "@/lib/api/form-post-handler";

const schema = z.object({
  decision: z.enum(["approve", "reject"]),
  note: z.string().trim().max(200).default(""),
});

export async function POST(request: Request, ctx: RouteContext<"/api/corrections/[id]/decision">) {
  const { id } = await ctx.params;
  return handleFormPost(request, async ({ form, supabase }) => {
    const input = parseForm(schema, form);
    if (input.decision === "reject" && !input.note) throw new UserFacingError("却下の理由をメモに入力してください");
    unwrap(await supabase.rpc("decide_correction", {
      p_correction_id: id, p_approve: input.decision === "approve", p_note: input.note || null,
    }));
    return { ok: input.decision === "approve" ? "訂正を承認し、取引に反映しました（変更前は履歴に残ります）" : "訂正を却下しました" };
  });
}
