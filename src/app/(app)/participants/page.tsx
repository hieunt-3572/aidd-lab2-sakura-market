import { FlashMessage } from "@/components/flash-message";
import { DataTable, LinkButton, PageHeader, StatusBadge, TextLink } from "@/components/ui-primitives";
import { hasRole, requireUser } from "@/lib/auth/current-user";
import { buyerBlockReason } from "@/lib/domain/participant-eligibility";
import { BASIS_LABEL, KIND_LABEL, PARTICIPANT_STATUS_LABEL } from "@/lib/domain/market-labels";
import { firstParam, listParticipants } from "@/lib/data/market-lookups";
import { formatYen, todayInTokyo } from "@/lib/format/format-japanese-values";
import { createSupabaseServerClient } from "@/lib/supabase/server-client";

export default async function ParticipantsPage({ searchParams }: PageProps<"/participants">) {
  const sp = await searchParams;
  const user = await requireUser();
  const supabase = await createSupabaseServerClient();
  const kind = firstParam(sp.kind);
  const today = todayInTokyo();
  const participants = (await listParticipants(supabase)).filter((p) => !kind || p.kind === kind);

  return (
    <>
      <PageHeader title="参加者一覧" code="SCR-101">
        {hasRole(user, "participant_admin") && <LinkButton href="/participants/new" primary>参加者を登録</LinkButton>}
      </PageHeader>
      <FlashMessage ok={sp.ok} error={sp.error} />
      <div className="mb-3 flex flex-wrap gap-2 text-sm">
        <TextLink href="/participants">すべて</TextLink>
        {Object.entries(KIND_LABEL).map(([k, label]) => <TextLink key={k} href={`/participants?kind=${k}`}>{label}</TextLink>)}
      </div>
      <DataTable head={["コード", "区分", "名称", "資格", "有効期間", "状態", `本日（${today}）の取引可否`, "参加上限/日"]} empty={participants.length === 0}>
        {participants.map((p) => {
          const block = p.kind === "wholesaler" ? null : buyerBlockReason(p, today);
          return (
            <tr key={p.id}>
              <td className="font-mono"><TextLink href={`/participants/${p.id}`}>{p.code}</TextLink></td>
              <td>{KIND_LABEL[p.kind]}</td>
              <td>{p.name}</td>
              <td>{BASIS_LABEL[p.basis]} {p.basis_no && <span className="text-xs text-slate-500">{p.basis_no}</span>}</td>
              <td className="whitespace-nowrap text-xs">{p.valid_from} 〜 {p.valid_to ?? "期限なし"}</td>
              <td><StatusBadge status={p.status} labels={PARTICIPANT_STATUS_LABEL} /></td>
              <td className="text-xs">{p.kind === "wholesaler" ? "売り手" : block ? <span className="text-rose-700">{block}</span> : "可"}</td>
              <td className="text-right">{p.daily_limit ? formatYen(p.daily_limit) : "—"}</td>
            </tr>
          );
        })}
      </DataTable>
    </>
  );
}
