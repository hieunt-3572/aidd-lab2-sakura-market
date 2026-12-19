import { NextResponse } from "next/server";
import type { SupabaseClient } from "@supabase/supabase-js";
import { z } from "zod";
import { createSupabaseServerClient } from "@/lib/supabase/server-client";

export type FormActionContext = { form: FormData; supabase: SupabaseClient; userId: string };
export type FormActionResult = { ok: string; redirectTo?: string };

const PROBE_ORIGIN = "http://same-origin.invalid";

/**
 * Only same-site relative paths, so a crafted form cannot redirect elsewhere.
 * URL parsing strips tabs/newlines ("/\t/evil.com" → "//evil.com"), so control characters are refused first.
 */
export function safeRelativePath(value: FormDataEntryValue | null, fallback: string): string {
  const v = typeof value === "string" ? value : "";
  if (!v.startsWith("/") || /[\u0000-\u001f\u007f\\]/.test(v)) return fallback;
  try {
    const url = new URL(v, PROBE_ORIGIN);
    return url.origin === PROBE_ORIGIN ? `${url.pathname}${url.search}` : fallback;
  } catch {
    return fallback;
  }
}

function withFlash(request: Request, path: string, key: "ok" | "error", message: string): URL {
  const url = new URL(path, request.url);
  url.searchParams.delete("ok");
  url.searchParams.delete("error");
  url.searchParams.set(key, message);
  return url;
}

export class UserFacingError extends Error {}

const GENERIC_FAILURE = "処理に失敗しました。もう一度お試しください。";
const DB_ERROR_MESSAGES: Record<string, string> = {
  "42501": "この操作を行う権限がありません",
  "23505": "同じコードのデータが既にあります",
  "23514": "入力値が登録条件を満たしていません",
};

/** Business-rule messages raised by our SQL functions (P0001) are shown as is; other database errors are not exposed. */
export function userMessageForDbError(error: { code?: string; message: string }): string {
  if (error.code === "P0001") return error.message;
  return (error.code && DB_ERROR_MESSAGES[error.code]) || GENERIC_FAILURE;
}

export function unwrap<R extends { data: unknown; error: { code?: string; message: string } | null }>(result: R): NonNullable<R["data"]> {
  if (result.error) {
    if (result.error.code !== "P0001") console.error("database error", result.error);
    throw new UserFacingError(userMessageForDbError(result.error));
  }
  return result.data as NonNullable<R["data"]>;
}

export function parseForm<S extends z.ZodType>(schema: S, form: FormData): z.infer<S> {
  const parsed = schema.safeParse(Object.fromEntries(form.entries()));
  if (!parsed.success) {
    throw new UserFacingError(parsed.error.issues.map((i) => i.message).join(" / "));
  }
  return parsed.data;
}

/** Shared POST flow for HTML forms: auth check → action → 303 back with a flash message. */
export async function handleFormPost(
  request: Request,
  action: (ctx: FormActionContext) => Promise<FormActionResult>,
): Promise<NextResponse> {
  const form = await request.formData();
  const back = safeRelativePath(form.get("_back"), "/");
  const supabase = await createSupabaseServerClient();
  const { data } = await supabase.auth.getClaims();
  const userId = data?.claims?.sub;
  if (!userId) return NextResponse.redirect(new URL("/login", request.url), 303);

  try {
    const result = await action({ form, supabase, userId });
    return NextResponse.redirect(withFlash(request, result.redirectTo ?? back, "ok", result.ok), 303);
  } catch (e) {
    const message = e instanceof UserFacingError ? e.message : GENERIC_FAILURE;
    if (!(e instanceof UserFacingError)) console.error("form action failed", e);
    return NextResponse.redirect(withFlash(request, back, "error", message), 303);
  }
}
