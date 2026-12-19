/**
 * Creates (or resets) the demo accounts and their roles. Run once after the migrations:
 *   npm run demo-users
 * Needs NEXT_PUBLIC_SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY in .env.local. Prints no secrets.
 */
import { createClient } from "@supabase/supabase-js";

const DEMO_PASSWORD = process.env.DEMO_PASSWORD ?? "Sakura-Demo-2026";

const DEMO_USERS = [
  { email: "demo-admin@example.com", name: "管理 太郎（システム管理・参加者管理）", roles: ["sys_admin", "participant_admin"] },
  { email: "demo-intake@example.com", name: "受付 花子（受付・評価・配送）", roles: ["intake", "judge", "delivery"] },
  { email: "demo-trader@example.com", name: "取引 一郎（取引担当・配送）", roles: ["trade", "delivery"] },
  { email: "demo-manager@example.com", name: "責任者 次郎（取引承認・訂正承認・締め・規程承認）", roles: ["trade_manager", "settlement_manager", "rule_approver"] },
  { email: "demo-settlement@example.com", name: "照合 三子（照合事務・ルール管理）", roles: ["settlement", "rule_admin"] },
];

async function main() {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!url || !key) throw new Error("NEXT_PUBLIC_SUPABASE_URL と SUPABASE_SERVICE_ROLE_KEY を .env.local に設定してください");
  const admin = createClient(url, key, { auth: { persistSession: false, autoRefreshToken: false } });

  const { data: list, error: listError } = await admin.auth.admin.listUsers({ perPage: 200 });
  if (listError) throw listError;

  for (const u of DEMO_USERS) {
    const existing = list.users.find((x) => x.email === u.email);
    const result = existing
      ? await admin.auth.admin.updateUserById(existing.id, { password: DEMO_PASSWORD, user_metadata: { display_name: u.name } })
      : await admin.auth.admin.createUser({ email: u.email, password: DEMO_PASSWORD, email_confirm: true, user_metadata: { display_name: u.name } });
    if (result.error || !result.data.user) throw result.error ?? new Error(`failed: ${u.email}`);
    const { error } = await admin.from("profiles").update({ display_name: u.name, roles: u.roles }).eq("id", result.data.user.id);
    if (error) throw error;
    console.log(`${existing ? "updated" : "created"}: ${u.email} [${u.roles.join(", ")}]`);
  }
}

main().catch((e) => {
  console.error(e instanceof Error ? e.message : e);
  process.exit(1);
});
