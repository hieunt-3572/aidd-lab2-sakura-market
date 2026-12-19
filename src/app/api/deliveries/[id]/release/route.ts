import { z } from "zod";
import { handleFormPost, parseForm, unwrap } from "@/lib/api/form-post-handler";

const schema = z.object({ reason: z.string().trim().min(1, "解除理由を入力してください").max(200) });

export async function POST(request: Request, ctx: RouteContext<"/api/deliveries/[id]/release">) {
  const { id } = await ctx.params;
  return handleFormPost(request, async ({ form, supabase }) => {
    const input = parseForm(schema, form);
    unwrap(await supabase.rpc("release_delivery_hold", { p_delivery_id: id, p_reason: input.reason }));
    return { ok: "保留を解除し、引渡し完了にしました" };
  });
}
