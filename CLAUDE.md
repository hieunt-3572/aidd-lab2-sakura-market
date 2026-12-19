@AGENTS.md

# CLAUDE.md — 桜水産市場 prototype (AIDD LAB 2, Product A)

Prototype for a fish wholesale market trading system. Mock data only. UI in Japanese; repo docs in Vietnamese.

## Commands

- `npm run dev` / `npm run build` / `npm run lint` / `npm run typecheck`
- `npm test` — vitest unit tests (`src/**/*.test.ts`)
- `npm run test:db` — database rule tests on a throwaway Postgres in Docker
- `npx supabase start` — local Supabase (applies `supabase/migrations` + `seed.sql`); `npm run demo-users` creates demo accounts
- `bash scripts/http-smoke-test-local.sh <url>` — end-to-end checks; writes data, local stack only

## Architecture rules

- Next.js 16: middleware is `src/proxy.ts`; `params`/`searchParams`/`cookies()` are async. Read `node_modules/next/dist/docs/` before using an unfamiliar API.
- Screens are Server Components under `src/app/(app)/` and read through RLS with `createSupabaseServerClient()`.
- Every write goes through an API route in `src/app/api/**` using `handleFormPost` (zod validation → Supabase → 303 redirect with `ok`/`error`).
- Business rules live in the database (RPC functions, triggers, RLS) so the REST API cannot bypass them. When adding a rule, add it in SQL and a case in `supabase/tests/business-rules-db-test.sql`.
- Pure calculations (完納奨励金, eligibility, periods) live in `src/lib/domain/` with tests. The SQL `buyer_block_reason` mirrors `participant-eligibility.ts`; change both together.
- The service-role client is server-only and used only after checking the caller's role (saving incentive results, demo user script).

## Domain traps (from the RFP — do not "simplify" them away)

- 許可 (仲卸) and 承認 (売買参加者) are different bases; never merge them.
- 相対取引 is the main flow (~90%); せり results are typed in by a person, never recognized automatically; only 仲卸 and 売買参加者 win せり.
- Maker ≠ checker for trades, corrections and rule versions.
- A closed business day is never edited directly; only corrections that keep before/after values.
- Eligibility is re-checked at delivery; an ineligible buyer's delivery is held (FIG-014).
- 完納奨励金 = floor(amount × tier rate × 110/100), and 0 for the whole period if any payment is late.

## Secrets

Never print or commit `.env.local`. Load it with `set -a; source .env.local; set +a` inside scripts.
