import { FlashMessage } from "@/components/flash-message";
import { Card, LinkButton, PageHeader, TextLink } from "@/components/ui-primitives";
import { resolveBusinessDate } from "@/lib/data/market-lookups";
import { formatYen } from "@/lib/format/format-japanese-values";
import { createSupabaseServerClient } from "@/lib/supabase/server-client";

export default async function HomePage({ searchParams }: PageProps<"/">) {
  const sp = await searchParams;
  const supabase = await createSupabaseServerClient();
  const date = await resolveBusinessDate(supabase, sp.date);

  const [trades, pendingCorrections, holds, lots, day] = await Promise.all([
    supabase.from("trades").select("deal_type, status, amount:effective_amount").eq("business_date", date),
    supabase.from("trade_corrections").select("id", { count: "exact", head: true }).eq("status", "pending"),
    supabase.from("deliveries").select("id", { count: "exact", head: true }).eq("status", "hold"),
    supabase.from("lots").select("available_qty").eq("business_date", date),
    supabase.from("business_days").select("status").eq("business_date", date).maybeSingle(),
  ]);

  const rows = (trades.data ?? []).filter((t) => t.status !== "cancelled");
  const sum = (type: string) => rows.filter((t) => t.deal_type === type).reduce((s, t) => s + Number(t.amount), 0);
  const pending = rows.filter((t) => t.status === "pending").length;
  const lotsOnSale = (lots.data ?? []).filter((l) => Number(l.available_qty) > 0).length;

  const tiles: [string, string, string][] = [
    ["相対取引 金額（訂正後）", formatYen(sum("aitai")), `/trades?date=${date}`],
    ["せり 金額（訂正後）", formatYen(sum("seri")), `/seri?date=${date}`],
    ["承認待ちの取引", `${pending}件`, "/trades/approvals"],
    ["承認待ちの訂正", `${pendingCorrections.count ?? 0}件`, "/corrections"],
    ["保留中の引渡し", `${holds.count ?? 0}件`, "/deliveries/holds"],
    ["残数量のあるロット", `${lotsOnSale}件`, `/lots?date=${date}`],
  ];

  return (
    <>
      <PageHeader title={`ホーム — 業務日 ${date}`} code="SCR-003">
        <LinkButton href="/trades/new" primary>相対取引を登録</LinkButton>
        <LinkButton href="/seri/new">せり結果を記録</LinkButton>
      </PageHeader>
      <FlashMessage ok={sp.ok} error={sp.error} />
      <form className="mb-4 flex items-center gap-2 text-sm">
        <label htmlFor="date" className="text-slate-600">業務日</label>
        <input id="date" name="date" type="date" defaultValue={date} className="rounded border border-slate-300 px-2 py-1" />
        <button className="rounded border border-slate-300 bg-white px-2 py-1">表示</button>
        <span className="ml-2 text-xs text-slate-500">状態: {day.data?.status === "closed" ? "締め済み" : "営業中"}</span>
      </form>
      <div className="mb-5 grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
        {tiles.map(([label, value, href]) => (
          <a key={label} href={href} className="rounded-lg border border-slate-200 bg-white p-4 shadow-sm hover:border-sky-300">
            <p className="text-xs text-slate-500">{label}</p>
            <p className="mt-1 text-2xl font-bold text-slate-900">{value}</p>
          </a>
        ))}
      </div>
      <Card title="このプロトタイプで確認できる主な業務ルール">
        <ul className="list-disc space-y-1 pl-5 text-sm text-slate-700">
          <li>仲卸は「許可」、売買参加者は「承認」— 別々の資格として登録・判定（<TextLink href="/participants">参加者</TextLink>）</li>
          <li>相対取引が主（約9割）、せりは担当者が最終結果だけを手入力（<TextLink href="/seri">せり</TextLink>）</li>
          <li>起票者と承認者は別の人（<TextLink href="/trades/approvals">取引承認</TextLink>・<TextLink href="/corrections">訂正申請</TextLink>）</li>
          <li>締め済みの業務日は直接変更不可、訂正申請のみ（<TextLink href="/settlement">日次照合・締め</TextLink>）</li>
          <li>引渡し時にも資格を再確認し、失効・停止なら保留（<TextLink href="/deliveries/holds">保留中の引渡し</TextLink>）</li>
          <li>完納奨励金は期間内に1件でも支払遅延があれば0円（<TextLink href="/incentives">完納奨励金</TextLink>）</li>
        </ul>
      </Card>
    </>
  );
}
