import { z } from "zod";
import { handleFormPost, parseForm, unwrap, UserFacingError } from "@/lib/api/form-post-handler";

const schema = z.object({
  trade_id: z.uuid(),
  quantity: z.coerce.number().positive("数量は正の数で入力してください"),
  status: z.enum(["done", "exception"]),
  note: z.string().trim().max(200).default(""),
});

export async function POST(request: Request) {
  return handleFormPost(request, async ({ form, supabase, userId }) => {
    const input = parseForm(schema, form);
    if (input.status === "exception" && !input.note) throw new UserFacingError("例外の内容をメモに入力してください");
    const row = unwrap(await supabase.from("deliveries").insert({
      trade_id: input.trade_id, seq: 0, quantity: input.quantity, status: input.status,
      note: input.note || null, recorded_by: userId,
    }).select("status, note").single());
    if (row.status === "hold") {
      return { ok: `資格確認で問題があったため「保留」として記録しました: ${row.note}` };
    }
    return { ok: input.status === "exception" ? "例外として記録しました" : "引渡しを記録しました" };
  });
}
