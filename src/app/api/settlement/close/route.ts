import { z } from "zod";
import { handleFormPost, parseForm, unwrap } from "@/lib/api/form-post-handler";

const schema = z.object({ business_date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/) });

export async function POST(request: Request) {
  return handleFormPost(request, async ({ form, supabase }) => {
    const input = parseForm(schema, form);
    unwrap(await supabase.rpc("close_business_day", { p_business_date: input.business_date }));
    return { ok: `${input.business_date} を締めました。以後の修正は訂正申請で行います` };
  });
}
