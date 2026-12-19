import { z } from "zod";
import { handleFormPost, parseForm, unwrap } from "@/lib/api/form-post-handler";

const schema = z.object({
  trade_id: z.uuid(),
  paid_date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "入金日を入力してください"),
});

export async function POST(request: Request) {
  return handleFormPost(request, async ({ form, supabase }) => {
    const input = parseForm(schema, form);
    unwrap(await supabase.rpc("record_payment", { p_trade_id: input.trade_id, p_paid_date: input.paid_date }));
    return { ok: "入金を記録しました" };
  });
}
