import { FlashMessage } from "@/components/flash-message";
import { Badge, Card, DataTable, DefinitionList, PageHeader, TextLink } from "@/components/ui-primitives";
import { requireUser } from "@/lib/auth/current-user";
import { dueDateOf } from "@/lib/domain/incentive-calculation";
import { loadIncentivePeriod } from "@/lib/data/incentive-period-loader";
import { formatRate, formatYen, todayInTokyo, formatTaxFactor } from "@/lib/format/format-japanese-values";
import { resolvePeriod } from "@/lib/format/month-range";
import { createSupabaseServerClient } from "@/lib/supabase/server-client";

export default async function IncentiveDetailPage({ params, searchParams }: PageProps<"/incentives/[participantId]/[period]">) {
  const [{ participantId, period: rawPeriod }, sp] = await Promise.all([params, searchParams, requireUser()]);
  const supabase = await createSupabaseServerClient();
  const today = todayInTokyo();
  const period = resolvePeriod(rawPeriod, today.slice(0, 7));
  const { rule, trades, summaries } = await loadIncentivePeriod(supabase, period, today, participantId);
  const s = summaries[0];

  return (
    <>
      <PageHeader title={`完納奨励金 明細 — ${s ? `${s.buyer.code} ${s.buyer.name}` : participantId} / ${period}`} code="SCR-602" />
      <FlashMessage ok={sp.ok} error={sp.error} />
      {!s || !rule ? (
        <Card><p className="text-sm text-slate-500">この期間の確定取引、または適用できる規程版がありません。</p></Card>
      ) : (
        <>
          <Card title="計算の内訳">
            <DefinitionList items={[
              ["規程版", <TextLink key="r" href={`/rules/${rule.id}`}>第{rule.version_no}版</TextLink>],
              ["対象金額（税抜）", formatYen(s.eligibleAmount)],
              ["段階料率", formatRate(s.rate)],
              ["税係数", formatTaxFactor(rule.tax_factor)],
              ["計算式", `${formatYen(s.eligibleAmount)} × ${formatRate(s.rate)} × ${formatTaxFactor(rule.tax_factor)} → 円未満切捨て`],
              ["遅延・期日超過の未入金", `${s.lateCount}件`],
              ["奨励金", <b key="i" className={s.incentive === 0 ? "text-rose-700" : ""}>{formatYen(s.incentive)}{s.lateCount > 0 && "（遅延があるため0円）"}</b>],
            ]} />
          </Card>
          <Card title="対象取引と入金状況">
            <DataTable head={["取引", "取引日", "金額", "支払期日", "入金日", "判定"]}>
              {trades.map((t) => {
                const due = dueDateOf(t.business_date, t.buyer.payment_terms_days);
                const paid = t.payments?.paid_date;
                const late = paid ? paid > due : today > due;
                return (
                  <tr key={t.id}>
                    <td className="font-mono"><TextLink href={`/trades/${t.id}`}>{t.trade_code}</TextLink></td>
                    <td>{t.business_date}</td>
                    <td className="text-right">{formatYen(t.amount)}</td>
                    <td>{due}</td>
                    <td>{paid ?? "—"}</td>
                    <td>{late ? <Badge tone="red">遅延</Badge> : paid ? <Badge tone="green">期日内</Badge> : <Badge>未入金</Badge>}</td>
                  </tr>
                );
              })}
            </DataTable>
          </Card>
        </>
      )}
    </>
  );
}
