import { z } from "zod";
import { handleFormPost, parseForm, unwrap, UserFacingError } from "@/lib/api/form-post-handler";
import { BASIS_FOR_KIND } from "@/lib/domain/market-labels";

const optionalText = z.string().trim().transform((v) => v || null);
const schema = z.object({
  kind: z.enum(["wholesaler", "middleman", "buyer_participant", "buyer"], { message: "区分を選択してください" }),
  code: z.string().trim().min(1, "コードを入力してください").max(10),
  name: z.string().trim().min(1, "名称を入力してください").max(60),
  basis_no: optionalText,
  valid_from: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "有効期間の開始日を入力してください"),
  valid_to: optionalText,
  daily_limit: z.string().trim().transform((v) => (v ? Number(v) : null)),
  payment_terms_days: z.coerce.number().int().min(0).max(60, "支払期日は0〜60日で入力してください"),
  contact_name: optionalText,
  phone: optionalText,
});

export async function POST(request: Request) {
  return handleFormPost(request, async ({ form, supabase }) => {
    const input = parseForm(schema, form);
    if (input.valid_to && input.valid_to < input.valid_from) throw new UserFacingError("終了日は開始日以降にしてください");
    if (input.daily_limit !== null && input.kind !== "buyer_participant") {
      throw new UserFacingError("参加上限は売買参加者にだけ設定できます");
    }
    const created = unwrap(
      await supabase.from("participants").insert({ ...input, basis: BASIS_FOR_KIND[input.kind] }).select("id").single(),
    );
    return { ok: `参加者 ${input.code} を登録しました`, redirectTo: `/participants/${created.id}` };
  });
}
