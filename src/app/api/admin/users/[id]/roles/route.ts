import { handleFormPost, unwrap, UserFacingError } from "@/lib/api/form-post-handler";
import { ALL_ROLES } from "@/lib/domain/market-labels";

export async function POST(request: Request, ctx: RouteContext<"/api/admin/users/[id]/roles">) {
  const { id } = await ctx.params;
  return handleFormPost(request, async ({ form, supabase, userId }) => {
    const roles = form.getAll("roles").map(String);
    if (roles.some((r) => !ALL_ROLES.includes(r))) throw new UserFacingError("不正な権限が含まれています");
    if (id === userId && !roles.includes("sys_admin")) {
      throw new UserFacingError("自分自身のシステム管理者権限は外せません（管理者がいなくなるのを防ぐため）");
    }
    const updated = unwrap(await supabase.from("profiles").update({ roles }).eq("id", id).select("id"));
    if (updated.length === 0) throw new UserFacingError("権限を変更できませんでした（システム管理者のみ変更できます）");
    return { ok: "権限を保存しました" };
  });
}
