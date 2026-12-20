-- Business-rule tests at the database layer. Run on a throwaway DB after the auth stub, migrations and seed:
--   psql -v ON_ERROR_STOP=1 -f supabase/tests/business-rules-db-test.sql
-- Every block raises (and stops the run) when a rule is not enforced. Prints "ALL DB RULE TESTS PASSED" at the end.

create function pg_temp.as_user(p_id uuid) returns void language sql as $$
  select set_config('request.jwt.claim.sub', p_id::text, false);
$$;

create function pg_temp.expect_error(p_sql text, p_fragment text) returns void language plpgsql as $$
begin
  execute p_sql;
  raise exception 'EXPECTED ERROR containing "%" but statement succeeded: %', p_fragment, p_sql;
exception when others then
  if sqlerrm like 'EXPECTED ERROR%' then raise; end if;
  if position(p_fragment in sqlerrm) = 0 then
    raise exception 'wrong error for %: got "%", expected "%"', p_sql, sqlerrm, p_fragment;
  end if;
end $$;

insert into auth.users (id, email) values
  ('00000000-0000-0000-0000-00000000000a', 'trader@test'),
  ('00000000-0000-0000-0000-00000000000b', 'manager@test'),
  ('00000000-0000-0000-0000-00000000000c', 'viewer@test');
update profiles set roles = '{trade,delivery}' where email = 'trader@test';
update profiles set roles = '{trade_manager,settlement_manager}' where email = 'manager@test';

grant execute on all functions in schema pg_temp to authenticated;
set role authenticated;

-- 1. Anonymous users read nothing.
reset role; set role anon;
do $$ begin
  if (select count(*) from trades) <> 0 or (select count(*) from participants) <> 0 then
    raise exception 'anon can read business data';
  end if;
end $$;
reset role; set role authenticated;

-- 2. A user without the trade role cannot create trades.
select pg_temp.as_user('00000000-0000-0000-0000-00000000000c');
select pg_temp.expect_error($$select create_trade('aitai', date '2026-12-18',
  (select id from lots where lot_code = 'L-20261218-001'), (select id from participants where code = 'M-01'), 1, 100)$$,
  '取引担当の権限がありません');

-- 3. Eligibility (BR-PERM-01): suspended 仲卸, expired 仲卸, under-review 売買参加者, wholesaler as buyer, daily limit.
select pg_temp.as_user('00000000-0000-0000-0000-00000000000a');
select pg_temp.expect_error($$select create_trade('aitai', date '2026-12-18', (select id from lots where lot_code = 'L-20261218-001'),
  (select id from participants where code = 'M-03'), 1, 100)$$, '許可が一時停止中');
select pg_temp.expect_error($$select create_trade('aitai', date '2026-12-18', (select id from lots where lot_code = 'L-20261218-001'),
  (select id from participants where code = 'M-04'), 1, 100)$$, '許可が失効');
select pg_temp.expect_error($$select create_trade('aitai', date '2026-12-18', (select id from lots where lot_code = 'L-20261218-001'),
  (select id from participants where code = 'B-03'), 1, 100)$$, '承認が再審査中');
select pg_temp.expect_error($$select create_trade('aitai', date '2026-12-18', (select id from lots where lot_code = 'L-20261218-001'),
  (select id from participants where code = 'W-02'), 1, 100)$$, '卸売業者は買い手');
select pg_temp.expect_error($$select create_trade('aitai', date '2026-12-18', (select id from lots where lot_code = 'L-20261218-001'),
  (select id from participants where code = 'B-02'), 10, 90000)$$, '参加上限');

-- 4. Quantity cannot exceed the lot's remaining quantity (BR-LOT-02).
select pg_temp.expect_error($$select create_trade('aitai', date '2026-12-18', (select id from lots where lot_code = 'L-20261218-001'),
  (select id from participants where code = 'M-01'), 99999, 100)$$, '残数量');

-- 5. Create → remaining quantity drops; the creator cannot approve (maker ≠ checker); another manager can.
create temp table t_case as
select (select available_qty from lots where lot_code = 'L-20261218-001') as before_qty,
       create_trade('aitai', date '2026-12-18', (select id from lots where lot_code = 'L-20261218-001'),
                    (select id from participants where code = 'M-01'), 5, 1000) as trade_id;
do $$ begin
  if (select available_qty from lots where lot_code = 'L-20261218-001') <> (select before_qty - 5 from t_case) then
    raise exception 'lot remaining quantity not reduced';
  end if;
end $$;
reset role;
update profiles set roles = roles || '{trade_manager}'::app_role[] where email = 'trader@test';
set role authenticated;
select pg_temp.expect_error($$select decide_trade((select trade_id from t_case), true)$$, '起票者本人');
select pg_temp.as_user('00000000-0000-0000-0000-00000000000b');
select decide_trade((select trade_id from t_case), true);
do $$ begin
  if (select status from trades where id = (select trade_id from t_case)) <> 'confirmed' then
    raise exception 'trade not confirmed by a different manager';
  end if;
end $$;

-- 6. Rejecting requires a reason and gives the quantity back (却下 → 取消).
select pg_temp.as_user('00000000-0000-0000-0000-00000000000a');
create temp table t_reject as select create_trade('aitai', date '2026-12-18', (select id from lots where lot_code = 'L-20261218-002'),
  (select id from participants where code = 'M-02'), 3, 500) as trade_id,
  (select available_qty from lots where lot_code = 'L-20261218-002') as before_qty;
select pg_temp.as_user('00000000-0000-0000-0000-00000000000b');
select pg_temp.expect_error($$select decide_trade((select trade_id from t_reject), false, '')$$, '却下理由');
select decide_trade((select trade_id from t_reject), false, '単価誤り');
do $$ begin
  if (select status from trades where id = (select trade_id from t_reject)) <> 'cancelled'
     or (select available_qty from lots where lot_code = 'L-20261218-002') <> (select before_qty from t_reject) then
    raise exception 'reject did not cancel and restore quantity';
  end if;
end $$;

-- 7. Closed business day: direct changes are blocked; corrections need a different approver and cannot go below delivered.
select pg_temp.as_user('00000000-0000-0000-0000-00000000000a');
update trades set unit_price = 1 where trade_code = 'T-20261105-0001';
do $$ begin
  if (select unit_price from trades where trade_code = 'T-20261105-0001') = 1 then
    raise exception 'users can update trades directly';
  end if;
end $$;
reset role;
select pg_temp.expect_error($$update trades set unit_price = 1 where trade_code = 'T-20261105-0001'$$, '締め済み');
set role authenticated;
select pg_temp.expect_error($$select cancel_trade((select id from trades where trade_code = 'T-20261105-0001'), 'x')$$, '引渡し記録');
create temp table t_corr as select request_correction((select id from trades where trade_code = 'T-20261105-0001'),
  (select quantity from trades where trade_code = 'T-20261105-0001'), 1, '単価の入力誤り') as correction_id;
reset role;
update profiles set roles = roles || '{settlement_manager}'::app_role[] where email = 'trader@test';
set role authenticated;
select pg_temp.expect_error($$select decide_correction((select correction_id from t_corr), true)$$, '申請者本人');
select pg_temp.as_user('00000000-0000-0000-0000-00000000000b');
select decide_correction((select correction_id from t_corr), true, '確認済');
do $$
declare v trades;
begin
  select * into v from trades where trade_code = 'T-20261105-0001';
  if v.unit_price = 1 then
    raise exception 'approved correction overwrote the closed-day trade (FR-CORR-02)';
  end if;
  if effective_unit_price(v) <> 1 or effective_amount(v) <> round(v.quantity * 1) then
    raise exception 'approved correction not reflected in the effective values';
  end if;
  if not exists (select 1 from audit_logs where table_name = 'trade_adjustments' and action = 'INSERT'
                 and after_values ->> 'trade_id' = v.id::text) then
    raise exception 'correction adjustment not in audit log';
  end if;
end $$;

-- 8. Deliveries: no over-delivery; a suspended buyer's delivery is put on hold (FIG-014).
select pg_temp.as_user('00000000-0000-0000-0000-00000000000a');
select pg_temp.expect_error($$insert into deliveries (trade_id, seq, quantity, status, recorded_by)
  select id, 0, quantity + 1, 'done', auth.uid() from trades where trade_code = 'T-20261216-0001'$$, '超えます');
reset role;
update participants set status = 'suspended' where code = (select p.code from trades t join participants p on p.id = t.buyer_id
                                                            where t.trade_code = 'T-20261216-0001');
set role authenticated;
insert into deliveries (trade_id, seq, quantity, status, recorded_by)
select id, 0, 1, 'done', auth.uid() from trades where trade_code = 'T-20261216-0001';
do $$ begin
  if (select d.status from deliveries d join trades t on t.id = d.trade_id
      where t.trade_code = 'T-20261216-0001' order by seq desc limit 1) <> 'hold' then
    raise exception 'delivery to suspended buyer was not held';
  end if;
end $$;

-- 9. A day with pending trades cannot be closed.
select pg_temp.as_user('00000000-0000-0000-0000-00000000000b');
select pg_temp.expect_error($$select close_business_day(date '2026-12-17')$$, '確認待ち');

-- 10. Audit log is hidden from ordinary users.
select pg_temp.as_user('00000000-0000-0000-0000-00000000000c');
do $$ begin
  if (select count(*) from audit_logs) <> 0 then raise exception 'audit log readable without role'; end if;
end $$;

-- 11. せり is for 仲卸 / 売買参加者 only.
select pg_temp.as_user('00000000-0000-0000-0000-00000000000a');
select pg_temp.expect_error($$select create_trade('seri', date '2026-12-18', (select id from lots where lot_code = 'L-20261218-003'),
  (select id from participants where code = 'R-01'), 1, 100)$$, 'せりに参加できる');

-- 12. A held delivery cannot be released while the buyer is still ineligible; it can once reinstated, with history kept.
reset role;
update profiles set roles = '{participant_admin,settlement,rule_approver}' where email = 'viewer@test';
set role authenticated;
select pg_temp.as_user('00000000-0000-0000-0000-00000000000c');
select pg_temp.expect_error($$select release_delivery_hold((select d.id from deliveries d join trades t on t.id = d.trade_id
  where t.trade_code = 'T-20261210-0099'), '確認済')$$, '資格が回復していない');
select pg_temp.expect_error($$select change_participant_status((select id from participants where code = 'M-03'), 'active', '')$$, '変更理由');
select change_participant_status((select id from participants where code = 'M-03'), 'active', '停止期間満了');
select release_delivery_hold((select d.id from deliveries d join trades t on t.id = d.trade_id
  where t.trade_code = 'T-20261210-0099'), '停止解除を確認');
do $$ begin
  if (select count(*) from participant_status_history h join participants p on p.id = h.participant_id
      where p.code = 'M-03' and h.to_status = 'active') <> 1 then
    raise exception 'status change history not recorded';
  end if;
end $$;
-- direct status change without history is not allowed
select pg_temp.expect_error($$update participants set status = 'suspended' where code = 'M-01'$$, 'permission denied');

-- 13. Payments: only confirmed trades, date within trade date..today, amount is the trade amount.
select pg_temp.expect_error($$select record_payment((select id from trades where trade_code = 'T-20261216-0002'), date '2026-12-01')$$, '入金日');
select record_payment((select id from trades where trade_code = 'T-20261216-0002'), date '2026-12-17');
do $$ begin
  if (select p.amount from payments p join trades t on t.id = p.trade_id where t.trade_code = 'T-20261216-0002')
     <> (select amount from trades where trade_code = 'T-20261216-0002') then
    raise exception 'payment amount differs from trade amount';
  end if;
end $$;

-- 14. Rule versions: cannot apply from today or the past; approved version with results cannot roll back.
reset role;
insert into rule_versions (version_no, effective_from, tiers, status) values (9, tokyo_today(), '[]', 'draft');
set role authenticated;
select pg_temp.expect_error($$select decide_rule_version((select id from rule_versions where version_no = 9), 'approve')$$, '明日以降');
reset role;
insert into incentive_results (participant_id, period, eligible_amount, rate, incentive_amount, trade_count, late_count, rule_version_id)
select (select id from participants where code = 'M-01'), '2026-11', 1, 0.002, 0, 1, 0, id from rule_versions where version_no = 1;
set role authenticated;
select pg_temp.expect_error($$select decide_rule_version((select id from rule_versions where version_no = 1), 'rollback')$$, '確定した奨励金');
reset role;
select pg_temp.expect_error($$update rule_versions set tiers = '[]' where version_no = 1$$, '承認済みの規程版');
set role authenticated;

-- 15. Trade input checks: unjudged lot, inactive seller, future date, invalid correction values.
reset role;
insert into lots (lot_code, business_date, item, shipper, wholesaler_id, quantity, unit, available_qty, status) values
  ('L-TEST-RECV', date '2026-12-18', 'ぶり', 'テスト丸', (select id from participants where code = 'W-01'), 10, 'kg', 10, 'received'),
  ('L-TEST-A', date '2026-12-18', 'さば', 'テスト丸', (select id from participants where code = 'W-01'), 10, 'kg', 10, 'on_sale'),
  ('L-TEST-B', date '2026-12-18', 'あじ', 'テスト丸', (select id from participants where code = 'W-01'), 10, 'kg', 10, 'on_sale'),
  ('L-TEST-C', date '2026-12-18', 'いか', 'テスト丸', (select id from participants where code = 'W-01'), 10, 'kg', 10, 'on_sale');
set role authenticated;
select pg_temp.as_user('00000000-0000-0000-0000-00000000000a');
select pg_temp.expect_error($$select create_trade('aitai', date '2026-12-18', (select id from lots where lot_code = 'L-TEST-RECV'),
  (select id from participants where code = 'M-01'), 1, 100)$$, '評価前のロット');
select pg_temp.expect_error($$select create_trade('aitai', tokyo_today() + 1, (select id from lots where lot_code = 'L-TEST-A'),
  (select id from participants where code = 'M-01'), 1, 100)$$, '未来の業務日');
reset role; update participants set status = 'suspended' where code = 'W-01'; set role authenticated;
select pg_temp.expect_error($$select create_trade('aitai', date '2026-12-18', (select id from lots where lot_code = 'L-TEST-A'),
  (select id from participants where code = 'M-01'), 1, 100)$$, '卸売業者');
reset role; update participants set status = 'active' where code = 'W-01'; set role authenticated;
select pg_temp.expect_error($$select request_correction((select id from trades where trade_code = 'T-20261105-0002'), 0, 100, '誤り')$$, '数量と単価');
select pg_temp.expect_error($$select request_correction((select id from trades where trade_code = 'T-20261105-0002'), null, 100, '誤り')$$, '数量と単価');

-- 16. Correction approval keeps lot status and the daily limit (参加上限) right.
select pg_temp.as_user('00000000-0000-0000-0000-00000000000a');
select create_trade('aitai', date '2026-12-18', (select id from lots where lot_code = 'L-TEST-C'), (select id from participants where code = 'M-01'), 10, 100);
select pg_temp.as_user('00000000-0000-0000-0000-00000000000b');
select decide_trade((select t.id from trades t join lots l on l.id = t.lot_id where l.lot_code = 'L-TEST-C'), true);
select pg_temp.as_user('00000000-0000-0000-0000-00000000000a');
select request_correction((select t.id from trades t join lots l on l.id = t.lot_id where l.lot_code = 'L-TEST-C'), 4, 100, '数量誤り');
select pg_temp.as_user('00000000-0000-0000-0000-00000000000b');
select decide_correction((select c.id from trade_corrections c join trades t on t.id = c.trade_id join lots l on l.id = t.lot_id
  where l.lot_code = 'L-TEST-C'), true, '確認');
do $$ begin
  if (select status from lots where lot_code = 'L-TEST-C') <> 'on_sale' or (select available_qty from lots where lot_code = 'L-TEST-C') <> 6 then
    raise exception 'lot status/quantity not refreshed after correction';
  end if;
end $$;
reset role;
update participants set daily_limit = (select coalesce(sum(amount), 0) from trades
  where buyer_id = (select id from participants where code = 'B-02') and business_date = date '2026-12-18' and status <> 'cancelled') + 150000
 where code = 'B-02';
set role authenticated;
select pg_temp.as_user('00000000-0000-0000-0000-00000000000a');
select create_trade('aitai', date '2026-12-18', (select id from lots where lot_code = 'L-TEST-B'), (select id from participants where code = 'B-02'), 1, 100000);
select pg_temp.as_user('00000000-0000-0000-0000-00000000000b');
select decide_trade((select t.id from trades t join lots l on l.id = t.lot_id where l.lot_code = 'L-TEST-B'), true);
select pg_temp.as_user('00000000-0000-0000-0000-00000000000a');
select request_correction((select t.id from trades t join lots l on l.id = t.lot_id where l.lot_code = 'L-TEST-B'), 1, 300000, '単価誤り');
select pg_temp.as_user('00000000-0000-0000-0000-00000000000b');
select pg_temp.expect_error($$select decide_correction((select c.id from trade_corrections c join trades t on t.id = c.trade_id
  join lots l on l.id = t.lot_id where l.lot_code = 'L-TEST-B'), true, '確認')$$, '参加上限');

-- 17. A trade with a recorded payment cannot be cancelled.
select pg_temp.as_user('00000000-0000-0000-0000-00000000000c');
select record_payment((select id from trades where trade_code = 'T-20261217-0001'), date '2026-12-18');
select pg_temp.as_user('00000000-0000-0000-0000-00000000000a');
select pg_temp.expect_error($$select cancel_trade((select id from trades where trade_code = 'T-20261217-0001'), '取消')$$, '入金');

-- 18. Concurrent trades on the same day are serialized: the daily limit holds and trade codes do not collide.
reset role;
create extension if not exists dblink;
create function pg_temp.open_trader_session(p_name text) returns void language plpgsql as $$
begin
  perform dblink_connect(p_name, 'dbname=postgres user=postgres');
  perform dblink_exec(p_name, 'set role authenticated');
  perform * from dblink(p_name, $q$select set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-00000000000a', false)$q$) as t(r text);
end $$;
-- Starts p_sql on session b while session a holds an open transaction that ran p_first, waits until b is blocked
-- or finished, commits a, and returns b's outcome ('OK' or its error message).
create function pg_temp.race(p_first text, p_sql text) returns text language plpgsql as $$
declare
  v_pid int;
  v_state text;
begin
  select pid into v_pid from dblink('b', 'select pg_backend_pid()') as t(pid int);
  perform dblink_exec('a', 'begin');
  perform * from dblink('a', p_first) as t(r text);
  perform dblink_send_query('b', p_sql);
  for i in 1..200 loop
    perform pg_stat_clear_snapshot();
    select case when wait_event_type = 'Lock' then 'blocked' when state = 'idle' then 'done' end into v_state
      from pg_stat_activity where pid = v_pid;
    exit when v_state is not null;
    perform pg_sleep(0.01);
  end loop;
  perform dblink_exec('a', 'commit');
  perform * from dblink_get_result('b', false) as t(r text);
  perform * from dblink_get_result('b', false) as t(r text);
  return dblink_error_message('b');
end $$;
select pg_temp.open_trader_session('a');
select pg_temp.open_trader_session('b');
reset role;
update lots set available_qty = 10, status = 'on_sale' where lot_code in ('L-TEST-A', 'L-TEST-B');
update participants set daily_limit = (select coalesce(sum(amount), 0) from trades
  where buyer_id = (select id from participants where code = 'B-02') and business_date = date '2026-12-18' and status <> 'cancelled') + 150000
 where code = 'B-02';
do $$
declare v_result text;
begin
  v_result := pg_temp.race(
    $q$select create_trade('aitai', date '2026-12-18', (select id from lots where lot_code = 'L-TEST-A'), (select id from participants where code = 'B-02'), 1, 100000)::text$q$,
    $q$select create_trade('aitai', date '2026-12-18', (select id from lots where lot_code = 'L-TEST-B'), (select id from participants where code = 'B-02'), 1, 100000)::text$q$);
  if position('参加上限' in v_result) = 0 then
    raise exception 'daily limit not enforced under concurrency: second trade got "%"', v_result;
  end if;
  v_result := pg_temp.race(
    $q$select create_trade('aitai', date '2026-12-18', (select id from lots where lot_code = 'L-TEST-A'), (select id from participants where code = 'M-01'), 1, 100)::text$q$,
    $q$select create_trade('aitai', date '2026-12-18', (select id from lots where lot_code = 'L-TEST-B'), (select id from participants where code = 'R-01'), 1, 100)::text$q$);
  if v_result <> 'OK' then
    raise exception 'concurrent trades collided: second trade got "%"', v_result;
  end if;
end $$;
select dblink_disconnect('a');
select dblink_disconnect('b');
set role authenticated;

-- 19. No new trade on a closed business day.
select pg_temp.as_user('00000000-0000-0000-0000-00000000000a');
select pg_temp.expect_error($$select create_trade('aitai', date '2026-12-05', (select id from lots where lot_code = 'L-20261205-001'),
  (select id from participants where code = 'M-01'), 1, 100)$$, '締め済み');

-- 20. Corrections never overwrite the trade (FR-CORR-02): reversal + re-entry rows, effective values everywhere,
--     and no bypass of the closed-day lock (BR-CLOSE-01).
reset role;
select set_config('app.controlled_correction', 'on', false);
select pg_temp.expect_error($$update trades set amount = 1 where trade_code = 'T-20261105-0001'$$, '締め済み');
select set_config('app.controlled_correction', '', false);
select pg_temp.expect_error($$update trades set amount = 1 where lot_id = (select id from lots where lot_code = 'L-TEST-C')$$, '変更できません');
select pg_temp.expect_error($$update trade_adjustments set amount_delta = 0$$, '変更・削除できません');
select pg_temp.expect_error($$delete from trade_adjustments$$, '変更・削除できません');
set role authenticated;
select pg_temp.as_user('00000000-0000-0000-0000-00000000000a');
select pg_temp.expect_error($$select request_correction((select id from trades where lot_id = (select id from lots where lot_code = 'L-TEST-C')), 4, 100, '誤り')$$, '同じ値');
select request_correction((select id from trades where lot_id = (select id from lots where lot_code = 'L-TEST-C')), 6, 120, '数量・単価誤り');
select pg_temp.as_user('00000000-0000-0000-0000-00000000000b');
select decide_correction((select c.id from trade_corrections c join trades t on t.id = c.trade_id join lots l on l.id = t.lot_id
  where l.lot_code = 'L-TEST-C' and c.status = 'pending'), true, '確認');
do $$
declare v trades;
begin
  select * into v from trades where lot_id = (select id from lots where lot_code = 'L-TEST-C');
  if v.quantity <> 10 or v.unit_price <> 100 or v.amount <> 1000 then
    raise exception 'original trade row was overwritten: % x % = %', v.quantity, v.unit_price, v.amount;
  end if;
  if effective_quantity(v) <> 6 or effective_unit_price(v) <> 120 or effective_amount(v) <> 720 then
    raise exception 'effective values wrong: % x % = %', effective_quantity(v), effective_unit_price(v), effective_amount(v);
  end if;
  if (select count(*) from trade_adjustments where trade_id = v.id) <> 4
     or (select sum(amount_delta) from trade_adjustments where trade_id = v.id) <> -280
     or (select count(*) from trade_adjustments where trade_id = v.id and adjustment_type = 'reversal' and amount_delta >= 0) > 0
     or exists (select 1 from trade_adjustments a join business_days d on d.business_date = a.posted_business_date
                where a.trade_id = v.id and d.status = 'closed') then
    raise exception 'adjustment rows wrong';
  end if;
  if (select available_qty from lots where lot_code = 'L-TEST-C') <> 4 then
    raise exception 'lot quantity does not follow the effective trade quantity';
  end if;
end $$;
select pg_temp.as_user('00000000-0000-0000-0000-00000000000a');
select pg_temp.expect_error($$insert into deliveries (trade_id, seq, quantity, status, recorded_by)
  select id, 0, 7, 'done', auth.uid() from trades where lot_id = (select id from lots where lot_code = 'L-TEST-C')$$, '超えます');
insert into deliveries (trade_id, seq, quantity, status, recorded_by)
select id, 0, 6, 'done', auth.uid() from trades where lot_id = (select id from lots where lot_code = 'L-TEST-C');
select pg_temp.as_user('00000000-0000-0000-0000-00000000000c');
select record_payment((select id from trades where lot_id = (select id from lots where lot_code = 'L-TEST-C')), date '2026-12-18');
do $$ begin
  if (select p.amount from payments p join trades t on t.id = p.trade_id join lots l on l.id = t.lot_id where l.lot_code = 'L-TEST-C') <> 720 then
    raise exception 'payment does not use the effective amount';
  end if;
end $$;
-- The daily limit (参加上限) counts effective amounts: after B-01's 200 trade is corrected to 100, a 120 trade fits
-- under a limit of (effective total + 150); counted at the booked 200 it would not.
select pg_temp.as_user('00000000-0000-0000-0000-00000000000a');
create temp table t_limit as select create_trade('aitai', date '2026-12-18', (select id from lots where lot_code = 'L-TEST-B'),
  (select id from participants where code = 'B-01'), 2, 100) as trade_id;
select pg_temp.as_user('00000000-0000-0000-0000-00000000000b');
select decide_trade((select trade_id from t_limit), true);
select pg_temp.as_user('00000000-0000-0000-0000-00000000000a');
select request_correction((select trade_id from t_limit), 1, 100, '数量誤り');
select pg_temp.as_user('00000000-0000-0000-0000-00000000000b');
select decide_correction((select id from trade_corrections where trade_id = (select trade_id from t_limit)), true, '確認');
reset role;
update participants set daily_limit = (select sum(effective_amount(t)) from trades t
  where t.buyer_id = (select id from participants where code = 'B-01') and t.business_date = date '2026-12-18' and t.status <> 'cancelled') + 150
 where code = 'B-01';
set role authenticated;
select pg_temp.as_user('00000000-0000-0000-0000-00000000000a');
select create_trade('aitai', date '2026-12-18', (select id from lots where lot_code = 'L-TEST-B'), (select id from participants where code = 'B-01'), 1, 120);
reset role; update participants set daily_limit = 3000000 where code = 'B-01'; set role authenticated;
-- Cancelling a corrected trade gives back its effective quantity, not the original one.
create temp table t_cancel as select (select available_qty from lots where lot_code = 'L-TEST-A') as before_qty,
  create_trade('aitai', date '2026-12-18', (select id from lots where lot_code = 'L-TEST-A'), (select id from participants where code = 'R-01'), 2, 100) as trade_id;
select pg_temp.as_user('00000000-0000-0000-0000-00000000000b');
select decide_trade((select trade_id from t_cancel), true);
select pg_temp.as_user('00000000-0000-0000-0000-00000000000a');
select request_correction((select trade_id from t_cancel), 1, 100, '数量誤り');
select pg_temp.as_user('00000000-0000-0000-0000-00000000000b');
select decide_correction((select id from trade_corrections where trade_id = (select trade_id from t_cancel)), true, '確認');
select pg_temp.as_user('00000000-0000-0000-0000-00000000000a');
select cancel_trade((select trade_id from t_cancel), '取引中止');
do $$ begin
  if (select available_qty from lots where lot_code = 'L-TEST-A') <> (select before_qty from t_cancel) then
    raise exception 'cancel of a corrected trade did not restore the effective quantity';
  end if;
end $$;

-- Correction values keep the stored precision: quantity to 0.1, unit price in whole yen.
select pg_temp.as_user('00000000-0000-0000-0000-00000000000a');
select pg_temp.expect_error($$select request_correction((select trade_id from t_limit), 1.25, 100, '誤り')$$, '小数第1位');
select pg_temp.expect_error($$select request_correction((select trade_id from t_limit), 1, 100.5, '誤り')$$, '円単位');

-- 21. Adjustments are never posted on a closed or missing business day; nobody writes them directly.
reset role; set role authenticated;
select pg_temp.expect_error($$insert into trade_adjustments (trade_id, correction_id, adjustment_type, quantity_delta, unit_price, amount_delta, posted_business_date)
  select trade_id, id, 're_entry', 1, 1, 1, date '2026-12-18' from trade_corrections limit 1$$, 'permission denied');
reset role;
select pg_temp.expect_error($$insert into trade_adjustments (trade_id, correction_id, adjustment_type, quantity_delta, unit_price, amount_delta, posted_business_date)
  select trade_id, id, 're_entry', 1, 1, 1, date '2026-11-05' from trade_corrections limit 1$$, '締め済み');
select pg_temp.expect_error($$insert into trade_adjustments (trade_id, correction_id, adjustment_type, quantity_delta, unit_price, amount_delta, posted_business_date)
  select trade_id, id, 're_entry', 1, 1, 1, date '2030-01-01' from trade_corrections limit 1$$, 'foreign key');
set role authenticated;
select pg_temp.as_user('00000000-0000-0000-0000-00000000000a');
select request_correction((select trade_id from t_limit), 1, 90, '単価誤り');
reset role; update business_days set status = 'closed' where status = 'open'; set role authenticated;
select pg_temp.as_user('00000000-0000-0000-0000-00000000000b');
select pg_temp.expect_error($$select decide_correction((select id from trade_corrections where trade_id = (select trade_id from t_limit) and status = 'pending'), true, '確認')$$, '開いている業務日');

\echo ALL DB RULE TESTS PASSED
