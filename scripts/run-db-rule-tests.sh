#!/bin/bash
# Runs the database business-rule tests on a throwaway Postgres in Docker (no Supabase project needed).
set -euo pipefail
ROOT="$(cd "$(dirname "$0")/.." && pwd)"
NAME=sakura-market-db-test
docker rm -f "$NAME" >/dev/null 2>&1 || true
docker run -d --name "$NAME" -e POSTGRES_PASSWORD=test postgres:17-alpine >/dev/null
trap 'docker rm -f "$NAME" >/dev/null 2>&1' EXIT
for _ in $(seq 1 30); do docker exec "$NAME" pg_isready -U postgres >/dev/null 2>&1 && break; sleep 2; done
sleep 1
for f in "$ROOT/supabase/tests/plain-postgres-auth-stub.sql" "$ROOT"/supabase/migrations/*.sql "$ROOT/supabase/seed.sql" \
         "$ROOT/supabase/tests/business-rules-db-test.sql"; do
  docker exec -i "$NAME" psql -U postgres -v ON_ERROR_STOP=1 -q < "$f" | grep -E "PASSED" || true
done
