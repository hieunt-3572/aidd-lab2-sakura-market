#!/bin/bash
# End-to-end HTTP checks against the app running on a fresh local Supabase (npx supabase start + npm run demo-users).
# Usage: bash scripts/http-smoke-test-local.sh http://localhost:3000   (writes data: run on a local stack only)
set -u
BASE="${1:-http://localhost:3100}"
PW="Sakura-Demo-2026"
DIR=$(mktemp -d)
FAIL=0
sql() { docker exec supabase_db_lab-2-prototype psql -U postgres -tA -c "$1"; }
pass() { echo "PASS  $1"; }
fail() { echo "FAIL  $1"; FAIL=1; }
check() { if eval "$2"; then pass "$1"; else fail "$1"; fi; }
login() { curl -s -o /dev/null -c "$DIR/$1.jar" -w "%{http_code} %{redirect_url}" -X POST "$BASE/api/auth/login" \
  --data-urlencode "email=demo-$1@example.com" --data-urlencode "password=$PW" --data-urlencode "next=/"; }
post() { # role path field=value... → prints redirect location
  local role=$1 path=$2; shift 2
  local args=(); for kv in "$@"; do args+=(--data-urlencode "$kv"); done
  curl -s -o /dev/null -b "$DIR/$role.jar" -c "$DIR/$role.jar" -w "%{redirect_url}" -X POST "$BASE$path" "${args[@]}"
}
get() { curl -s -b "$DIR/$1.jar" -o "$DIR/page.html" -w "%{http_code}" "$BASE$2"; }
decode() { python3 -c 'import sys,urllib.parse; print(urllib.parse.unquote_plus(sys.argv[1]))' "$1"; }

# 1. Anonymous access
check "anon / redirects to login" '[[ $(curl -s -o /dev/null -w "%{redirect_url}" $BASE/) == *"/login"* ]]'
check "anon /trades/approvals redirects with next" '[[ $(curl -s -o /dev/null -w "%{redirect_url}" $BASE/trades/approvals) == *"/login?next=%2Ftrades%2Fapprovals"* ]]'
check "anon API gets 401" '[[ $(curl -s -o /dev/null -w "%{http_code}" "$BASE/api/trades?date=2026-12-18") == 401 ]]'
check "anon POST API gets 401, no write" '[[ $(curl -s -o /dev/null -w "%{http_code}" -X POST $BASE/api/settlement/close -d business_date=2026-12-18) == 401 ]] && [[ $(sql "select status from business_days where business_date='"'"'2026-12-18'"'"'") == open ]]'

# 2. Login
check "wrong password rejected" '[[ $(curl -s -o /dev/null -w "%{redirect_url}" -X POST $BASE/api/auth/login -d email=demo-trader@example.com -d password=wrong) == *"/login?error="* ]]'
check "open redirect blocked on login" '[[ $(curl -s -o /dev/null -w "%{redirect_url}" -X POST $BASE/api/auth/login --data-urlencode email=demo-trader@example.com --data-urlencode password=$PW --data-urlencode next=//evil.example) == "$BASE/" ]]'
check "control-character open redirect blocked" '[[ $(curl -s -o /dev/null -w "%{redirect_url}" -X POST $BASE/api/auth/login --data-urlencode email=demo-trader@example.com --data-urlencode password=$PW --data-urlencode "next=/$(printf "\t")/evil.example") == "$BASE/" ]]'
if [[ -n "${NEXT_PUBLIC_SUPABASE_URL:-}" && -n "${NEXT_PUBLIC_SUPABASE_ANON_KEY:-}" ]]; then
  check "public sign-up is disabled" '[[ $(curl -s -o /dev/null -w "%{http_code}" -X POST "$NEXT_PUBLIC_SUPABASE_URL/auth/v1/signup" -H "apikey: $NEXT_PUBLIC_SUPABASE_ANON_KEY" -H "Content-Type: application/json" -d "{\"email\":\"stranger@example.com\",\"password\":\"Stranger-123456\"}") =~ ^(4[0-9][0-9])$ ]] && [[ $(sql "select count(*) from auth.users where email='"'"'stranger@example.com'"'"'") == 0 ]]'
fi
for r in trader manager settlement intake admin; do check "login $r" '[[ $(login '$r') == "303 $BASE/" ]]'; done

# 3. Every screen renders for a signed-in user
TRADE_ID=$(sql "select id from trades where trade_code='T-20261218-0001'")
LOT_ID=$(sql "select id from lots where lot_code='L-20261218-001'")
P_ID=$(sql "select id from participants where code='M-03'")
RULE_ID=$(sql "select id from rule_versions where version_no=1")
R02=$(sql "select id from participants where code='R-02'")
for path in / /participants /participants/new /participants/$P_ID /lots /lots/new /lots/$LOT_ID /trades /trades/new \
  /trades/$TRADE_ID /trades/approvals /seri /seri/new /corrections /deliveries /deliveries/$TRADE_ID /deliveries/holds \
  "/settlement?date=2026-12-11" "/payments?period=2026-11" "/incentives?period=2026-11" /incentives/$R02/2026-11 /rules /rules/new \
  /rules/$RULE_ID /audit /admin/users; do
  code=$(get manager "$path")
  check "page $path → 200" '[[ $code == 200 ]] && ! grep -q "Application error" $DIR/page.html'
done
check "unknown trade id → 404" '[[ $(get manager /trades/00000000-0000-0000-0000-000000000000) == 404 ]]'

# 4. Trade lifecycle and maker ≠ checker
M01=$(sql "select id from participants where code='M-01'"); M03=$(sql "select id from participants where code='M-03'")
B02=$(sql "select id from participants where code='B-02'"); R01=$(sql "select id from participants where code='R-01'")
LOT3=$(sql "select id from lots where lot_code='L-20261218-003'")
loc=$(post trader /api/trades _back=/trades/new deal_type=aitai business_date=2026-12-18 lot_id=$LOT3 buyer_id=$M01 quantity=2 unit_price=1000)
NEW_ID=$(echo "$loc" | sed -E 's#.*/trades/([0-9a-f-]{36}).*#\1#')
check "trader creates aitai trade" '[[ $loc == *"/trades/"*"ok="* ]]'
check "new trade is pending in DB" '[[ $(sql "select status from trades where id='"'"'$NEW_ID'"'"'") == pending ]]'
loc=$(post trader /api/trades/$NEW_ID/decision _back=/trades/$NEW_ID decision=approve)
check "trader cannot decide (no role)" '[[ $(decode "$loc") == *"取引承認の権限がありません"* ]]'
loc=$(post manager /api/trades/$NEW_ID/decision _back=/trades/$NEW_ID decision=reject reason=)
check "reject needs a reason" '[[ $(decode "$loc") == *"却下理由"* ]]'
loc=$(post manager /api/trades/$NEW_ID/decision _back=/trades/$NEW_ID decision=approve)
check "manager approves" '[[ $(sql "select status from trades where id='"'"'$NEW_ID'"'"'") == confirmed ]]'
loc=$(post trader /api/trades _back=/trades/new deal_type=aitai business_date=2026-12-18 lot_id=$LOT3 buyer_id=$M03 quantity=1 unit_price=100)
check "suspended 仲卸 refused (許可)" '[[ $(decode "$loc") == *"許可が一時停止中"* ]]'
loc=$(post trader /api/trades _back=/trades/new deal_type=aitai business_date=2026-12-18 lot_id=$LOT3 buyer_id=$B02 quantity=10 unit_price=90000)
check "daily limit (参加上限) refused" '[[ $(decode "$loc") == *"参加上限"* ]]'
loc=$(post trader /api/trades _back=/seri/new deal_type=seri business_date=2026-12-18 lot_id=$LOT3 buyer_id=$R01 quantity=1 unit_price=100)
check "買出人 cannot win せり" '[[ $(decode "$loc") == *"せりに参加できる"* ]]'
loc=$(post trader /api/trades _back=/trades/new deal_type=aitai business_date=2026-12-18 lot_id=$LOT3 buyer_id=$M01 quantity=-1 unit_price=100)
check "negative quantity refused by validation" '[[ $(decode "$loc") == *"数量は正の数"* ]]'

# 5. Closed day → correction flow
OLD=$(sql "select id from trades where trade_code='T-20261105-0002'")
loc=$(post trader /api/trades/$OLD/corrections _back=/trades/$OLD quantity=$(sql "select quantity from trades where id='$OLD'") unit_price=777 reason=単価誤り)
CORR=$(sql "select id from trade_corrections where trade_id='$OLD'")
check "trader requests correction on closed day" '[[ -n $CORR ]]'
loc=$(post manager /api/corrections/$CORR/decision _back=/corrections decision=approve note=確認)
check "approved correction → effective price 777" '[[ $(sql "select effective_unit_price(t) from trades t where id='"'"'$OLD'"'"'") == 777 ]]'
check "booked trade row is not overwritten (FR-CORR-02)" '[[ $(sql "select unit_price from trades where id='"'"'$OLD'"'"'") != 777 ]]'
check "reversal + re-entry rows posted on an open day" '[[ $(sql "select count(*) from trade_adjustments a join business_days d on d.business_date=a.posted_business_date where a.trade_id='"'"'$OLD'"'"' and d.status='"'"'open'"'"'") == 2 ]]'
code=$(get trader /trades/$OLD); check "trade detail shows the reversal and 777" 'grep -q "反対仕訳" $DIR/page.html && grep -q "777" $DIR/page.html'
check "paid trade shows the gap to the corrected amount" 'grep -q "訂正後との差額" $DIR/page.html'
POSTED=$(sql "select distinct posted_business_date from trade_adjustments where trade_id='$OLD'")
code=$(get manager /settlement?date=2026-11-05); check "closed day settlement unchanged (no adjustment)" 'grep -q "（0件の取引）" $DIR/page.html'
code=$(get manager "/settlement?date=$POSTED"); check "posting day settlement shows the adjustment" 'grep -q "（1件の取引）" $DIR/page.html'

# 6. Role-gated reads and writes
code=$(get trader /audit); check "trader sees no audit rows (RLS)" '! grep -q "font-mono text-xs\">trades" $DIR/page.html'
code=$(get admin /audit); check "admin sees audit rows" 'grep -q ">trades<" $DIR/page.html'
loc=$(post trader /api/admin/users/$(sql "select id from profiles where email='demo-trader@example.com'")/roles _back=/admin/users roles=sys_admin)
check "trader cannot grant self sys_admin" '[[ $(decode "$loc") == *"できませんでした"* ]] && [[ $(sql "select roles from profiles where email='"'"'demo-trader@example.com'"'"'") != *sys_admin* ]]'

# 7. Delivery hold, release, incentive
HOLD=$(sql "select d.id from deliveries d join trades t on t.id=d.trade_id where t.trade_code='T-20261210-0099'")
loc=$(post admin /api/deliveries/$HOLD/release _back=/deliveries/holds reason=確認)
check "hold not released while buyer suspended" '[[ $(decode "$loc") == *"資格が回復していない"* ]]'
loc=$(post settlement /api/incentives _back=/incentives?period=2026-11 period=2026-11)
check "settlement saves 2026-11 incentives" '[[ $(decode "$loc") == *"保存しました"* ]]'
check "R-02 late → incentive 0" '[[ $(sql "select incentive_amount from incentive_results where participant_id='"'"'$R02'"'"' and period='"'"'2026-11'"'"'") == 0 ]]'
check "someone on time got > 0" '[[ $(sql "select count(*) from incentive_results where period='"'"'2026-11'"'"' and incentive_amount > 0") -ge 1 ]]'
loc=$(post trader /api/incentives _back=/incentives period=2026-11)
check "trader cannot save incentives" '[[ $(decode "$loc") == *"照合事務の権限"* ]]'

# 8. Rule versions are numbered by the database
loc=$(post settlement /api/rules _back=/rules/new effective_from=2027-10-01 min_0=0 rate_0=0.2 min_1=1000000 rate_1=0.3 min_2=3000000 rate_2=0.5 note=改定案)
check "rule draft gets the next version number" '[[ $(decode "$loc") == *"/rules/"* ]] && [[ $(sql "select max(version_no) from rule_versions") == 3 ]]'

rm -rf "$DIR"
[[ $FAIL == 0 ]] && echo "ALL HTTP SMOKE CHECKS PASSED" || { echo "SOME CHECKS FAILED"; exit 1; }
