import { z } from "zod";
import { handleFormPost, parseForm, unwrap } from "@/lib/api/form-post-handler";

const schema = z.object({
  business_date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "業務日を入力してください"),
  wholesaler_id: z.uuid("荷受を選択してください"),
  item: z.string().trim().min(1, "品目を入力してください").max(40),
  shipper: z.string().trim().min(1, "出荷者を入力してください").max(40),
  quantity: z.coerce.number().positive("数量は正の数で入力してください"),
  unit: z.enum(["kg", "ケース", "尾"]),
});

export async function POST(request: Request) {
  return handleFormPost(request, async ({ form, supabase }) => {
    const input = parseForm(schema, form);
    const lotId = unwrap(await supabase.rpc("create_lot", {
      p_business_date: input.business_date, p_item: input.item, p_shipper: input.shipper,
      p_wholesaler_id: input.wholesaler_id, p_quantity: input.quantity, p_unit: input.unit,
    }));
    return { ok: "ロットを受け付けました", redirectTo: `/lots/${lotId}` };
  });
}
