import { FlashMessage } from "@/components/flash-message";
import { Field, PostForm, RoleNotice, SubmitButton, TextInput } from "@/components/form-controls";
import { Card, PageHeader } from "@/components/ui-primitives";
import { hasRole, requireUser } from "@/lib/auth/current-user";

const DEFAULT_TIERS: [number, number][] = [[0, 0.2], [1_000_000, 0.3], [5_000_000, 0.5]];

export default async function NewRuleVersionPage({ searchParams }: PageProps<"/rules/new">) {
  const sp = await searchParams;
  const user = await requireUser();

  return (
    <>
      <PageHeader title="規程版の起票" code="SCR-702" />
      <FlashMessage ok={sp.ok} error={sp.error} />
      <Card>
        <RoleNotice allowed={hasRole(user, "rule_admin")} role="ルール管理者" />
        <PostForm action="/api/rules" back="/rules/new" className="max-w-2xl space-y-3">
          <Field label="適用開始日" hint="承認時点で明日以降である必要があります">
            <TextInput name="effective_from" type="date" required />
          </Field>
          <fieldset className="rounded border border-slate-200 p-3">
            <legend className="px-1 text-sm font-medium text-slate-700">段階料率（期間の税抜取引金額の下限 → 料率%）</legend>
            {DEFAULT_TIERS.map(([min, rate], i) => (
              <div key={i} className="mb-2 grid grid-cols-2 gap-3">
                <Field label={`段階${i + 1} 下限金額（円）`}><TextInput name={`min_${i}`} type="number" min={0} step={1} defaultValue={min} required /></Field>
                <Field label={`段階${i + 1} 料率（%）`}><TextInput name={`rate_${i}`} type="number" min={0} max={10} step={0.01} defaultValue={rate} required /></Field>
              </div>
            ))}
            <p className="text-xs text-slate-500">税係数は 110/100 固定（BR-INC-01）。段階1の下限は0円にしてください。</p>
          </fieldset>
          <Field label="備考・改定理由"><TextInput name="note" required maxLength={200} /></Field>
          <SubmitButton>起票する（承認待ち）</SubmitButton>
        </PostForm>
      </Card>
    </>
  );
}
