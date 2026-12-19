import type { ReactNode } from "react";

const INPUT = "w-full rounded border border-slate-300 bg-white px-2.5 py-1.5 text-sm focus:border-sky-600 focus:outline-none focus:ring-1 focus:ring-sky-600";

/** A plain HTML form that posts to a Next.js API route; `back` is where the route redirects with a flash message. */
export function PostForm({ action, back, children, className }: { action: string; back: string; children: ReactNode; className?: string }) {
  return (
    <form action={action} method="post" className={className ?? "space-y-3"}>
      <input type="hidden" name="_back" value={back} />
      {children}
    </form>
  );
}

export function Field({ label, hint, children }: { label: string; hint?: string; children: ReactNode }) {
  return (
    <label className="block text-sm">
      <span className="mb-1 block font-medium text-slate-700">{label}</span>
      {children}
      {hint && <span className="mt-1 block text-xs text-slate-500">{hint}</span>}
    </label>
  );
}

export function TextInput(props: React.InputHTMLAttributes<HTMLInputElement>) {
  return <input {...props} className={INPUT} />;
}

export function SelectInput({ options, ...props }: React.SelectHTMLAttributes<HTMLSelectElement> & { options: [string, string][] }) {
  return (
    <select {...props} className={INPUT}>
      {options.map(([value, label]) => <option key={value} value={value}>{label}</option>)}
    </select>
  );
}

export function TextArea(props: React.TextareaHTMLAttributes<HTMLTextAreaElement>) {
  return <textarea rows={2} {...props} className={INPUT} />;
}

export function SubmitButton({ children, tone = "primary", name, value }: { children: ReactNode; tone?: "primary" | "danger" | "plain"; name?: string; value?: string }) {
  const style = {
    primary: "bg-sky-700 text-white hover:bg-sky-800",
    danger: "bg-rose-600 text-white hover:bg-rose-700",
    plain: "border border-slate-300 bg-white text-slate-700 hover:bg-slate-50",
  }[tone];
  return (
    <button type="submit" name={name} value={value} className={`rounded px-3 py-1.5 text-sm font-medium ${style}`}>
      {children}
    </button>
  );
}

export function RoleNotice({ allowed, role }: { allowed: boolean; role: string }) {
  if (allowed) return null;
  return <p className="rounded bg-slate-50 px-3 py-2 text-xs text-slate-500">この操作には「{role}」の権限が必要です（表示のみ）。</p>;
}
