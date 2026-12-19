import type { Metadata } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: "桜水産市場 取引管理（プロトタイプ）",
  description: "AIDD LAB 2 prototype — mock data only",
  robots: { index: false, follow: false },
};

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html lang="ja" className="h-full antialiased">
      <body className="min-h-full bg-slate-50 text-slate-900">{children}</body>
    </html>
  );
}
