import { AppSidebarNav } from "@/components/app-sidebar-nav";
import { requireUser } from "@/lib/auth/current-user";
import { ROLE_LABEL } from "@/lib/domain/market-labels";

export default async function SignedInLayout({ children }: { children: React.ReactNode }) {
  const user = await requireUser();
  return (
    <div className="flex min-h-screen">
      <aside className="hidden w-56 shrink-0 border-r border-slate-200 bg-white p-3 md:block">
        <p className="mb-1 px-2 text-sm font-bold text-sky-900">桜水産市場</p>
        <p className="mb-4 px-2 text-xs text-slate-400">取引管理 プロトタイプ</p>
        <AppSidebarNav />
      </aside>
      <div className="flex min-w-0 flex-1 flex-col">
        <header className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-200 bg-white px-5 py-2 text-sm">
          <span className="rounded bg-amber-100 px-2 py-0.5 text-xs text-amber-900">デモ環境 — 架空データのみ</span>
          <div className="flex items-center gap-3">
            <span className="text-slate-700">{user.displayName}</span>
            <span className="hidden text-xs text-slate-400 lg:inline">
              {user.roles.map((r) => ROLE_LABEL[r] ?? r).join("・") || "権限なし（閲覧のみ）"}
            </span>
            <form action="/api/auth/logout" method="post">
              <button className="rounded border border-slate-300 px-2 py-1 text-xs hover:bg-slate-50">ログアウト</button>
            </form>
          </div>
        </header>
        <main className="flex-1 p-5">{children}</main>
      </div>
    </div>
  );
}
