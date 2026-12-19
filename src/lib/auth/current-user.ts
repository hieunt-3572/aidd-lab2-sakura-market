import { cache } from "react";
import { redirect } from "next/navigation";
import { createSupabaseServerClient } from "@/lib/supabase/server-client";

export type CurrentUser = { id: string; email: string; displayName: string; roles: string[] };

export const getCurrentUser = cache(async (): Promise<CurrentUser | null> => {
  const supabase = await createSupabaseServerClient();
  const { data } = await supabase.auth.getClaims();
  const userId = data?.claims?.sub;
  if (!userId) return null;
  const { data: profile } = await supabase
    .from("profiles")
    .select("email, display_name, roles")
    .eq("id", userId)
    .single();
  if (!profile) return null;
  return { id: userId, email: profile.email, displayName: profile.display_name, roles: profile.roles ?? [] };
});

export async function requireUser(): Promise<CurrentUser> {
  const user = await getCurrentUser();
  if (!user) redirect("/login");
  return user;
}

export function hasRole(user: CurrentUser, ...roles: string[]): boolean {
  return roles.some((r) => user.roles.includes(r));
}
