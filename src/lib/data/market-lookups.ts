import type { SupabaseClient } from "@supabase/supabase-js";
import { todayInTokyo } from "@/lib/format/format-japanese-values";

export type ParticipantRow = {
  id: string; code: string; kind: string; name: string; basis: string; basis_no: string | null;
  valid_from: string; valid_to: string | null; status: string; daily_limit: number | null;
  payment_terms_days: number; contact_name: string | null; phone: string | null;
};

/** The requested business date if valid, otherwise the latest day that has data (or today). */
export async function resolveBusinessDate(supabase: SupabaseClient, requested?: string | string[]): Promise<string> {
  const value = Array.isArray(requested) ? requested[0] : requested;
  if (value && /^\d{4}-\d{2}-\d{2}$/.test(value)) return value;
  const { data } = await supabase.from("business_days").select("business_date").order("business_date", { ascending: false }).limit(1);
  return data?.[0]?.business_date ?? todayInTokyo();
}

export async function listParticipants(supabase: SupabaseClient): Promise<ParticipantRow[]> {
  const { data } = await supabase.from("participants").select("*").order("code");
  return (data ?? []) as ParticipantRow[];
}

export async function listBuyers(supabase: SupabaseClient, kinds = ["middleman", "buyer_participant", "buyer"]): Promise<ParticipantRow[]> {
  const all = await listParticipants(supabase);
  return all.filter((p) => kinds.includes(p.kind));
}

export function firstParam(value: string | string[] | undefined): string | undefined {
  return Array.isArray(value) ? value[0] : value;
}
