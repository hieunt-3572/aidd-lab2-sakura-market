import { z } from "zod";
import { handleFormPost, parseForm, unwrap } from "@/lib/api/form-post-handler";

const schema = z.object({
  status: z.enum(["active", "suspended", "expired", "under_review"]),
  reason: z.string().trim().min(1, "変更理由を入力してください").max(200),
  valid_to: z.string().trim().transform((v) => v || null),
});

export async function POST(request: Request, ctx: RouteContext<"/api/participants/[id]/status">) {
  const { id } = await ctx.params;
  return handleFormPost(request, async ({ form, supabase }) => {
    const input = parseForm(schema, form);
    unwrap(await supabase.rpc("change_participant_status", {
      p_id: id, p_status: input.status, p_reason: input.reason, p_valid_to: input.valid_to,
    }));
    return { ok: "状態を変更し、履歴に記録しました" };
  });
}
