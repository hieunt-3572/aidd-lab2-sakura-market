"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";

const GROUPS: { title: string; items: [string, string][] }[] = [
  { title: "", items: [["/", "ホーム"]] },
  { title: "参加者・ロット", items: [["/participants", "参加者"], ["/lots", "ロット"]] },
  { title: "取引", items: [["/trades", "相対取引"], ["/seri", "せり"], ["/trades/approvals", "取引承認"], ["/corrections", "訂正申請"]] },
  { title: "引渡し", items: [["/deliveries", "引渡し"], ["/deliveries/holds", "保留中の引渡し"]] },
  { title: "照合・精算", items: [["/settlement", "日次照合・締め"], ["/payments", "入金"], ["/incentives", "完納奨励金"]] },
  { title: "管理", items: [["/rules", "規程版"], ["/audit", "監査ログ"], ["/admin/users", "ユーザー・権限"]] },
];

function isActive(pathname: string, href: string): boolean {
  if (href === "/") return pathname === "/";
  if (href === "/trades") return pathname === "/trades" || /^\/trades\/(new|[0-9a-f-]{36})/.test(pathname);
  if (href === "/deliveries") return pathname === "/deliveries" || /^\/deliveries\/[0-9a-f-]{36}/.test(pathname);
  return pathname === href || pathname.startsWith(`${href}/`);
}

export function AppSidebarNav() {
  const pathname = usePathname();
  return (
    <nav className="space-y-4 text-sm">
      {GROUPS.map((g) => (
        <div key={g.title || "home"}>
          {g.title && <p className="mb-1 px-2 text-xs font-semibold text-slate-400">{g.title}</p>}
          <ul>
            {g.items.map(([href, label]) => (
              <li key={href}>
                <Link
                  href={href}
                  className={`block rounded px-2 py-1.5 ${isActive(pathname, href) ? "bg-sky-50 font-semibold text-sky-800" : "text-slate-700 hover:bg-slate-100"}`}
                >
                  {label}
                </Link>
              </li>
            ))}
          </ul>
        </div>
      ))}
    </nav>
  );
}
