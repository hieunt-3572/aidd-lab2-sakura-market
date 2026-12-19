import { z } from "zod";
import { handleFormPost, parseForm, unwrap, UserFacingError } from "@/lib/api/form-post-handler";

const amount = z.coerce.number().int("下限金額は円単位の整数で入力してください").nonnegative();
const percent = z.coerce.number().min(0).max(10, "料率は0〜10%で入力してください");
const schema = z.object({
  effective_from: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "適用開始日を入力してください"),
  min_0: amount, rate_0: percent, min_1: amount, rate_1: percent, min_2: amount, rate_2: percent,
  note: z.string().trim().min(1, "備考・改定理由を入力してください").max(200),
});

export async function POST(request: Request) {
  return handleFormPost(request, async ({ form, supabase, userId }) => {
    const input = parseForm(schema, form);
    const tiers = [0, 1, 2].map((i) => ({
      min_amount: input[`min_${i}` as "min_0"],
      rate: Math.round(input[`rate_${i}` as "rate_0"] * 100) / 10_000,
    }));
    if (tiers[0].min_amount !== 0) throw new UserFacingError("段階1の下限金額は0円にしてください");
    if (!(tiers[0].min_amount < tiers[1].min_amount && tiers[1].min_amount < tiers[2].min_amount)) {
      throw new UserFacingError("下限金額は段階ごとに大きくしてください");
    }
    const created = unwrap(await supabase.from("rule_versions").insert({
      effective_from: input.effective_from, tiers,
      tax_factor: 1.1, note: input.note, status: "draft", created_by: userId,
    }).select("id").single());
    return { ok: "規程版を起票しました。別の承認者の承認で有効になります", redirectTo: `/rules/${created.id}` };
  });
}
