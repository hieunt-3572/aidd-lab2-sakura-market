import Link from "next/link";
import type { ReactNode } from "react";

export function PageHeader({ title, code, children }: { title: string; code?: string; children?: ReactNode }) {
  return (
    <div className="mb-5 flex flex-wrap items-end justify-between gap-3 border-b border-slate-200 pb-3">
      <div>
        {code && <p className="text-xs font-mono text-slate-400">{code}</p>}
        <h1 className="text-xl font-bold text-slate-900">{title}</h1>
      </div>
      {children && <div className="flex flex-wrap gap-2">{children}</div>}
    </div>
  );
}

export function Card({ title, children }: { title?: string; children: ReactNode }) {
  return (
    <section className="mb-5 rounded-lg border border-slate-200 bg-white p-4 shadow-sm">
      {title && <h2 className="mb-3 text-sm font-bold text-slate-700">{title}</h2>}
      {children}
    </section>
  );
}

export function DataTable({ head, children, empty }: { head: string[]; children: ReactNode; empty?: boolean }) {
  return (
    <div className="overflow-x-auto rounded-lg border border-slate-200 bg-white">
      <table className="w-full text-sm">
        <thead className="bg-slate-50 text-left text-xs text-slate-500">
          <tr>{head.map((h) => <th key={h} className="whitespace-nowrap px-3 py-2 font-medium">{h}</th>)}</tr>
        </thead>
        <tbody className="divide-y divide-slate-100 [&_td]:px-3 [&_td]:py-2">
          {empty ? (
            <tr><td colSpan={head.length} className="text-center text-slate-400">該当するデータはありません</td></tr>
          ) : children}
        </tbody>
      </table>
    </div>
  );
}

const BADGE_TONE: Record<string, string> = {
  green: "bg-emerald-50 text-emerald-700 ring-emerald-200",
  amber: "bg-amber-50 text-amber-800 ring-amber-200",
  red: "bg-rose-50 text-rose-700 ring-rose-200",
  blue: "bg-sky-50 text-sky-700 ring-sky-200",
  gray: "bg-slate-100 text-slate-600 ring-slate-200",
};

export function Badge({ tone = "gray", children }: { tone?: keyof typeof BADGE_TONE; children: ReactNode }) {
  return (
    <span className={`inline-flex whitespace-nowrap rounded px-1.5 py-0.5 text-xs ring-1 ring-inset ${BADGE_TONE[tone]}`}>
      {children}
    </span>
  );
}

export const STATUS_TONE: Record<string, keyof typeof BADGE_TONE> = {
  active: "green", confirmed: "green", done: "green", approved: "green", open: "blue",
  pending: "amber", under_review: "amber", under_correction: "amber", draft: "amber", hold: "amber",
  suspended: "red", expired: "red", cancelled: "gray", rejected: "red", exception: "red",
  rolled_back: "gray", closed: "gray", on_sale: "blue", sold_out: "gray", evaluated: "blue", received: "gray",
};

export function StatusBadge({ status, labels }: { status: string; labels: Record<string, string> }) {
  return <Badge tone={STATUS_TONE[status] ?? "gray"}>{labels[status] ?? status}</Badge>;
}

export function LinkButton({ href, children, primary }: { href: string; children: ReactNode; primary?: boolean }) {
  const tone = primary ? "bg-sky-700 text-white hover:bg-sky-800" : "border border-slate-300 bg-white text-slate-700 hover:bg-slate-50";
  return <Link href={href} className={`rounded px-3 py-1.5 text-sm font-medium ${tone}`}>{children}</Link>;
}

export function TextLink({ href, children }: { href: string; children: ReactNode }) {
  return <Link href={href} className="text-sky-700 underline-offset-2 hover:underline">{children}</Link>;
}

export function DefinitionList({ items }: { items: [string, ReactNode][] }) {
  return (
    <dl className="grid grid-cols-[9rem_1fr] gap-x-4 gap-y-2 text-sm">
      {items.map(([k, v]) => (
        <div key={k} className="contents">
          <dt className="text-slate-500">{k}</dt>
          <dd className="text-slate-900">{v}</dd>
        </div>
      ))}
    </dl>
  );
}
