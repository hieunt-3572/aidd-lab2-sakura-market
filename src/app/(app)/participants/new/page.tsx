import { FlashMessage } from "@/components/flash-message";
import { Field, PostForm, RoleNotice, SelectInput, SubmitButton, TextInput } from "@/components/form-controls";
import { Card, PageHeader } from "@/components/ui-primitives";
import { hasRole, requireUser } from "@/lib/auth/current-user";
import { BASIS_FOR_KIND, BASIS_LABEL, KIND_LABEL } from "@/lib/domain/market-labels";

export default async function NewParticipantPage({ searchParams }: PageProps<"/participants/new">) {
  const sp = await searchParams;
  const user = await requireUser();
  const allowed = hasRole(user, "participant_admin");
  const kindOptions = Object.entries(KIND_LABEL).map(([k, label]) => [k, `${label}（資格: ${BASIS_LABEL[BASIS_FOR_KIND[k]]}）`] as [string, string]);

  return (
    <>
      <PageHeader title="参加者の登録" code="SCR-102" />
      <FlashMessage ok={sp.ok} error={sp.error} />
      <Card>
        <RoleNotice allowed={allowed} role="参加者管理" />
        <PostForm action="/api/participants" back="/participants/new" className="grid max-w-2xl gap-3 sm:grid-cols-2">
          <Field label="区分" hint="資格は区分から決まります。仲卸＝許可、売買参加者＝承認（同じものとして扱いません）">
            <SelectInput name="kind" options={kindOptions} required />
          </Field>
          <Field label="コード"><TextInput name="code" required maxLength={10} placeholder="M-05" /></Field>
          <Field label="名称"><TextInput name="name" required maxLength={60} /></Field>
          <Field label="資格番号（許可番号・承認番号など）"><TextInput name="basis_no" maxLength={20} /></Field>
          <Field label="有効期間 開始"><TextInput name="valid_from" type="date" required /></Field>
          <Field label="有効期間 終了" hint="期限なしの場合は空欄"><TextInput name="valid_to" type="date" /></Field>
          <Field label="参加上限（1日・円）" hint="売買参加者のみ"><TextInput name="daily_limit" type="number" min={0} step={1000} /></Field>
          <Field label="支払期日（取引日から何日後）"><TextInput name="payment_terms_days" type="number" min={0} max={60} defaultValue={10} required /></Field>
          <Field label="担当者名"><TextInput name="contact_name" maxLength={40} /></Field>
          <Field label="電話番号"><TextInput name="phone" maxLength={20} /></Field>
          <div className="sm:col-span-2"><SubmitButton>登録する</SubmitButton></div>
        </PostForm>
      </Card>
    </>
  );
}
