import { NextResponse } from "next/server";
import { safeRelativePath } from "@/lib/api/form-post-handler";
import { createSupabaseServerClient } from "@/lib/supabase/server-client";

export async function POST(request: Request) {
  const form = await request.formData();
  const next = safeRelativePath(form.get("next"), "/");
  const email = String(form.get("email") ?? "").trim();
  const password = String(form.get("password") ?? "");

  const supabase = await createSupabaseServerClient();
  const { error } = await supabase.auth.signInWithPassword({ email, password });
  if (error) {
    const url = new URL("/login", request.url);
    url.searchParams.set("error", "メールアドレスまたはパスワードが正しくありません");
    if (next !== "/") url.searchParams.set("next", next);
    return NextResponse.redirect(url, 303);
  }
  return NextResponse.redirect(new URL(next, request.url), 303);
}
