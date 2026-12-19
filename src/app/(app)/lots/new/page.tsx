import { FlashMessage } from "@/components/flash-message";
import { Field, PostForm, RoleNotice, SelectInput, SubmitButton, TextInput } from "@/components/form-controls";
import { Card, PageHeader } from "@/components/ui-primitives";
import { hasRole, requireUser } from "@/lib/auth/current-user";
import { firstParam, listParticipants } from "@/lib/data/market-lookups";
import { todayInTokyo } from "@/lib/format/format-japanese-values";
import { createSupabaseServerClient } from "@/lib/supabase/server-client";

export default async function NewLotPage({ searchParams }: PageProps<"/lots/new">) {
  const sp = await searchParams;
  const user = await requireUser();
  const supabase = await createSupabaseServerClient();
  const wholesalers = (await listParticipants(supabase)).filter((p) => p.kind === "wholesaler");
  const date = firstParam(sp.date) ?? todayInTokyo();

  return (
    <>
      <PageHeader title="ロットの受付" code="SCR-201" />
      <FlashMessage ok={sp.ok} error={sp.error} />
      <Card>
        <RoleNotice allowed={hasRole(user, "intake")} role="受付担当" />
        <PostForm action="/api/lots" back="/lots/new" className="grid max-w-2xl gap-3 sm:grid-cols-2">
          <Field label="業務日"><TextInput name="business_date" type="date" defaultValue={date} required /></Field>
          <Field label="荷受（卸売業者）">
            <SelectInput name="wholesaler_id" options={wholesalers.map((w) => [w.id, `${w.code} ${w.name}`])} required />
          </Field>
          <Field label="品目"><TextInput name="item" required maxLength={40} placeholder="ぶり" /></Field>
          <Field label="出荷者"><TextInput name="shipper" required maxLength={40} /></Field>
          <Field label="数量"><TextInput name="quantity" type="number" min={0.1} step={0.1} required /></Field>
          <Field label="単位"><SelectInput name="unit" options={[["kg", "kg"], ["ケース", "ケース"], ["尾", "尾"]]} /></Field>
          <p className="text-xs text-slate-500 sm:col-span-2">鮮度・等級の評価は人が行い、ロット詳細画面で記録します（システムは判定しません）。</p>
          <div className="sm:col-span-2"><SubmitButton>受付する</SubmitButton></div>
        </PostForm>
      </Card>
    </>
  );
}
