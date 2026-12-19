import { FlashMessage } from "@/components/flash-message";
import { PostForm, RoleNotice, SubmitButton } from "@/components/form-controls";
import { DataTable, PageHeader } from "@/components/ui-primitives";
import { hasRole, requireUser } from "@/lib/auth/current-user";
import { ALL_ROLES, ROLE_LABEL } from "@/lib/domain/market-labels";
import { createSupabaseServerClient } from "@/lib/supabase/server-client";

export default async function UserRolesPage({ searchParams }: PageProps<"/admin/users">) {
  const sp = await searchParams;
  const user = await requireUser();
  const supabase = await createSupabaseServerClient();
  const { data: profiles } = await supabase.from("profiles").select("id, email, display_name, roles").order("email");
  const canEdit = hasRole(user, "sys_admin");

  return (
    <>
      <PageHeader title="ユーザー・権限" code="SCR-A01 / SCR-A02" />
      <FlashMessage ok={sp.ok} error={sp.error} />
      <RoleNotice allowed={canEdit} role="システム管理者" />
      <p className="mb-3 text-xs text-slate-500">
        権限は役割ごとに付与します。取引の起票と承認、訂正の申請と承認、規程の起票と承認は、同じ人が両方を持っていても本人の分は承認できません。
        ユーザーの追加はこのプロトタイプでは対象外です（Supabase の管理画面またはスクリプトで作成）。
      </p>
      <DataTable head={["ユーザー", "権限", ""]} empty={!profiles?.length}>
        {profiles?.map((p) => (
          <tr key={p.id}>
            <td className="align-top">
              <p className="font-medium">{p.display_name}</p>
              <p className="text-xs text-slate-500">{p.email}</p>
            </td>
            <td colSpan={2}>
              <PostForm action={`/api/admin/users/${p.id}/roles`} back="/admin/users" className="flex flex-wrap items-center gap-x-3 gap-y-1">
                {ALL_ROLES.map((r) => (
                  <label key={r} className="flex items-center gap-1 text-xs">
                    <input type="checkbox" name="roles" value={r} defaultChecked={p.roles?.includes(r)} disabled={!canEdit} />
                    {ROLE_LABEL[r]}
                  </label>
                ))}
                {canEdit && <SubmitButton tone="plain">保存</SubmitButton>}
              </PostForm>
            </td>
          </tr>
        ))}
      </DataTable>
    </>
  );
}
