import { z } from "zod";
import { handleFormPost, parseForm, unwrap } from "@/lib/api/form-post-handler";

const schema = z.object({
  freshness: z.enum(["A", "B", "C"], { message: "鮮度を選択してください" }),
  grade: z.string().trim().min(1, "等級を入力してください").max(20),
  note: z.string().trim().max(200),
});

export async function POST(request: Request, ctx: RouteContext<"/api/lots/[id]/evaluations">) {
  const { id } = await ctx.params;
  return handleFormPost(request, async ({ form, supabase }) => {
    const input = parseForm(schema, form);
    unwrap(await supabase.rpc("record_lot_evaluation", {
      p_lot_id: id, p_freshness: input.freshness, p_grade: input.grade, p_note: input.note,
    }));
    return { ok: "評価を記録しました" };
  });
}
