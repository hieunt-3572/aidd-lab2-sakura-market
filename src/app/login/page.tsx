import { FlashMessage } from "@/components/flash-message";
import { Field, SubmitButton, TextInput } from "@/components/form-controls";

export default async function LoginPage({ searchParams }: PageProps<"/login">) {
  const { next, error } = await searchParams;
  return (
    <main className="flex min-h-screen items-center justify-center p-4">
      <div className="w-full max-w-sm rounded-lg border border-slate-200 bg-white p-6 shadow-sm">
        <p className="text-xs font-mono text-slate-400">SCR-001</p>
        <h1 className="mb-1 text-lg font-bold">桜水産市場 取引管理</h1>
        <p className="mb-5 text-xs text-slate-500">プロトタイプ（架空データ）。デモアカウントは README を参照してください。</p>
        <FlashMessage error={error} />
        <form action="/api/auth/login" method="post" className="space-y-3">
          <input type="hidden" name="next" value={typeof next === "string" ? next : "/"} />
          <Field label="メールアドレス">
            <TextInput name="email" type="email" autoComplete="username" required />
          </Field>
          <Field label="パスワード">
            <TextInput name="password" type="password" autoComplete="current-password" required />
          </Field>
          <SubmitButton>ログイン</SubmitButton>
        </form>
      </div>
    </main>
  );
}
