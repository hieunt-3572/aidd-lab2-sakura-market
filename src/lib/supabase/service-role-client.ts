import "server-only";
import { createClient } from "@supabase/supabase-js";
import { supabaseUrl } from "./supabase-env";

/** Bypasses RLS. Use only in server code after the caller's role has been checked. */
export function createSupabaseServiceRoleClient() {
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!key) throw new Error("SUPABASE_SERVICE_ROLE_KEY が設定されていません");
  return createClient(supabaseUrl(), key, { auth: { persistSession: false, autoRefreshToken: false } });
}
