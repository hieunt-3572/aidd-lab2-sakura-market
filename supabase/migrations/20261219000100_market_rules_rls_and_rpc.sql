-- Business rules enforced in the database: roles, audit trail, closed-day lock, atomic trade operations, RLS.

create function has_role(r app_role) returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from profiles where id = auth.uid() and r = any (roles));
$$;

-- Roles are never taken from user metadata (users can edit it); an admin assigns them afterwards.
create function handle_new_user() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  insert into profiles (id, email, display_name)
  values (new.id, new.email, coalesce(new.raw_user_meta_data ->> 'display_name', new.email));
  return new;
end $$;
create trigger on_auth_user_created after insert on auth.users
  for each row execute function handle_new_user();

create function write_audit_log() returns trigger
language plpgsql security definer set search_path = public as $$
declare
  rec jsonb := case when tg_op = 'DELETE' then to_jsonb(old) else to_jsonb(new) end;
begin
  insert into audit_logs (actor, table_name, record_id, action, before_values, after_values)
  values (auth.uid(), tg_table_name, coalesce(rec ->> 'id', rec ->> 'business_date'), tg_op,
          case when tg_op <> 'INSERT' then to_jsonb(old) end,
          case when tg_op <> 'DELETE' then to_jsonb(new) end);
  return coalesce(new, old);
end $$;

do $$
declare t text;
begin
  foreach t in array array['profiles', 'participants', 'lots', 'lot_evaluations', 'trades', 'trade_corrections',
                           'deliveries', 'payments', 'rule_versions', 'business_days', 'incentive_results'] loop
    execute format('create trigger %I_audit after insert or update or delete on %I for each row execute function write_audit_log()', t, t);
  end loop;
end $$;

-- FR-CORR-03: trades of a closed business day change only through the controlled correction path.
create function block_closed_day_trade_change() returns trigger
language plpgsql set search_path = public as $$
begin
  if coalesce(current_setting('app.controlled_correction', true), '') = 'on' then
    return new;
  end if;
  if exists (select 1 from business_days where business_date = new.business_date and status = 'closed') then
    raise exception '締め済みの業務日（%）の取引は直接変更できません。訂正申請を使ってください。', new.business_date;
  end if;
  return new;
end $$;
create trigger trades_closed_day_lock before insert or update on trades
  for each row execute function block_closed_day_trade_change();

-- BR-PERM-01: 許可/承認 validity at trade and delivery time. Mirrors src/lib/domain/participant-eligibility.ts.
create function buyer_block_reason(p_buyer_id uuid, p_on date, p_new_amount numeric default 0) returns text
language plpgsql stable security definer set search_path = public as $$
declare
  p participants;
  v_basis text;
  v_today numeric;
begin
  select * into p from participants where id = p_buyer_id;
  if not found then
    return '参加者が見つかりません';
  end if;
  v_basis := case p.basis when 'permit' then '許可' when 'approval' then '承認'
                          when 'market_registration' then '市場登録' else '取引地点登録' end;
  if p.kind = 'wholesaler' then
    return '卸売業者は買い手として取引できません';
  elsif p.status = 'suspended' then
    return v_basis || 'が一時停止中のため取引できません';
  elsif p.status = 'under_review' then
    return v_basis || 'が再審査中のため取引できません';
  elsif p.status = 'expired' then
    return v_basis || 'が失効しているため取引できません';
  elsif p_on < p.valid_from or (p.valid_to is not null and p_on > p.valid_to) then
    return v_basis || 'の有効期間外です';
  end if;
  if p.daily_limit is not null and p_new_amount > 0 then
    select coalesce(sum(amount), 0) into v_today from trades
     where buyer_id = p_buyer_id and business_date = p_on and status <> 'cancelled';
    if v_today + p_new_amount > p.daily_limit then
      return '参加上限（1日 ' || to_char(p.daily_limit, 'FM999,999,999') || '円）を超えます';
    end if;
  end if;
  return null;
end $$;

-- security definer: under RLS a FOR UPDATE read of trades returns no row, which would silently skip the checks.
create function check_delivery_quantity() returns trigger
language plpgsql security definer set search_path = public as $$
declare
  v_trade trades;
  v_total numeric;
  v_reason text;
begin
  select * into v_trade from trades where id = new.trade_id for update;
  if not found then
    raise exception '取引が見つかりません';
  end if;
  if v_trade.status <> 'confirmed' then
    raise exception '確定済みの取引だけが引渡しの対象です（現在: %）', v_trade.status;
  end if;
  -- An exception (shortage, damage) is a failed hand-over and does not count toward the delivered quantity.
  select coalesce(sum(quantity) filter (where status <> 'exception'), 0), coalesce(max(seq), 0) + 1 into v_total, new.seq
    from deliveries where trade_id = new.trade_id;
  if new.status = 'exception' then
    return new;
  end if;
  if v_total + new.quantity > v_trade.quantity then
    raise exception '引渡し数量の合計（%）が取引数量（%）を超えます', v_total + new.quantity, v_trade.quantity;
  end if;
  v_reason := buyer_block_reason(v_trade.buyer_id, (now() at time zone 'Asia/Tokyo')::date);
  if v_reason is not null then
    new.status := 'hold';
    new.note := concat_ws(' / ', nullif(new.note, ''), '引渡し時の資格確認: ' || v_reason);
  end if;
  return new;
end $$;
create trigger deliveries_quantity_check before insert on deliveries
  for each row execute function check_delivery_quantity();

create function freeze_published_rule_version() returns trigger
language plpgsql set search_path = public as $$
begin
  if old.status <> 'draft' and (new.tiers <> old.tiers or new.effective_from <> old.effective_from
                               or new.tax_factor <> old.tax_factor) then
    raise exception '承認済みの規程版は変更できません。新しい版を起票してください。';
  end if;
  return new;
end $$;
create trigger rule_versions_freeze before update on rule_versions
  for each row execute function freeze_published_rule_version();

create function create_trade(p_deal_type deal_type, p_business_date date, p_lot_id uuid, p_buyer_id uuid,
                             p_quantity numeric, p_unit_price numeric) returns uuid
language plpgsql security definer set search_path = public as $$
declare
  v_lot lots;
  v_id uuid;
  v_seq int;
  v_reason text;
begin
  if not has_role('trade') then
    raise exception '取引担当の権限がありません';
  end if;
  insert into business_days (business_date) values (p_business_date) on conflict do nothing;
  select * into v_lot from lots where id = p_lot_id for update;
  if not found then
    raise exception 'ロットが見つかりません';
  end if;
  v_reason := buyer_block_reason(p_buyer_id, p_business_date, round(p_quantity * p_unit_price));
  if v_reason is not null then
    raise exception '%', v_reason;
  end if;
  if p_quantity <= 0 or p_unit_price < 0 then
    raise exception '数量と単価を正しく入力してください';
  end if;
  if v_lot.available_qty < p_quantity then
    raise exception '数量（%）がロットの残数量（%）を超えています', p_quantity, v_lot.available_qty;
  end if;
  select count(*) + 1 into v_seq from trades where business_date = p_business_date;
  insert into trades (trade_code, business_date, deal_type, lot_id, seller_id, buyer_id, quantity, unit_price, amount, created_by)
  values ('T-' || to_char(p_business_date, 'YYYYMMDD') || '-' || lpad(v_seq::text, 4, '0'), p_business_date, p_deal_type,
          p_lot_id, v_lot.wholesaler_id, p_buyer_id, p_quantity, p_unit_price, round(p_quantity * p_unit_price), auth.uid())
  returning id into v_id;
  update lots set available_qty = available_qty - p_quantity,
                  status = case when available_qty - p_quantity = 0 then 'sold_out'::lot_status else 'on_sale'::lot_status end
   where id = p_lot_id;
  return v_id;
end $$;

create function decide_trade(p_trade_id uuid, p_approve boolean, p_reason text default null) returns void
language plpgsql security definer set search_path = public as $$
declare
  v trades;
  v_reason text;
begin
  if not has_role('trade_manager') then
    raise exception '取引承認の権限がありません';
  end if;
  select * into v from trades where id = p_trade_id for update;
  if not found or v.status <> 'pending' then
    raise exception '確認待ちの取引ではありません';
  end if;
  if v.created_by = auth.uid() then
    raise exception '起票者本人は承認・却下できません';
  end if;
  if p_approve then
    v_reason := buyer_block_reason(v.buyer_id, v.business_date);
    if v_reason is not null then
      raise exception '確定できません: %', v_reason;
    end if;
    update trades set status = 'confirmed', decided_by = auth.uid(), decided_at = now() where id = p_trade_id;
  else
    if coalesce(trim(p_reason), '') = '' then
      raise exception '却下理由を入力してください';
    end if;
    update trades set status = 'cancelled', decided_by = auth.uid(), decided_at = now(), cancel_reason = '却下: ' || p_reason
     where id = p_trade_id;
    update lots set available_qty = available_qty + v.quantity, status = 'on_sale' where id = v.lot_id;
  end if;
end $$;

-- FR-AITAI-03: cancel an unlocked trade with a reason and give the quantity back to the lot.
create function cancel_trade(p_trade_id uuid, p_reason text) returns void
language plpgsql security definer set search_path = public as $$
declare
  v trades;
begin
  if not has_role('trade') then
    raise exception '取引担当の権限がありません';
  end if;
  if coalesce(trim(p_reason), '') = '' then
    raise exception '取消理由を入力してください';
  end if;
  select * into v from trades where id = p_trade_id for update;
  if not found or v.status not in ('pending', 'confirmed') then
    raise exception '取消できる状態の取引ではありません';
  end if;
  if exists (select 1 from deliveries where trade_id = p_trade_id) then
    raise exception '引渡し記録がある取引は取消できません。訂正申請を使ってください。';
  end if;
  update trades set status = 'cancelled', cancel_reason = p_reason where id = p_trade_id;
  update lots set available_qty = available_qty + v.quantity, status = 'on_sale' where id = v.lot_id;
end $$;

create function request_correction(p_trade_id uuid, p_quantity numeric, p_unit_price numeric, p_reason text) returns uuid
language plpgsql security definer set search_path = public as $$
declare
  v trades;
  v_id uuid;
begin
  if not (has_role('trade') or has_role('delivery')) then
    raise exception '訂正申請の権限がありません';
  end if;
  if coalesce(trim(p_reason), '') = '' then
    raise exception '訂正理由を入力してください';
  end if;
  select * into v from trades where id = p_trade_id for update;
  if not found or v.status <> 'confirmed' then
    raise exception '確定済みの取引だけが訂正申請の対象です';
  end if;
  insert into trade_corrections (trade_id, reason, before_values, after_values, requested_by)
  values (p_trade_id, p_reason,
          jsonb_build_object('quantity', v.quantity, 'unit_price', v.unit_price, 'amount', v.amount),
          jsonb_build_object('quantity', p_quantity, 'unit_price', p_unit_price, 'amount', round(p_quantity * p_unit_price)),
          auth.uid())
  returning id into v_id;
  perform set_config('app.controlled_correction', 'on', true);
  update trades set status = 'under_correction' where id = p_trade_id;
  return v_id;
end $$;

create function decide_correction(p_correction_id uuid, p_approve boolean, p_note text default null) returns void
language plpgsql security definer set search_path = public as $$
declare
  c trade_corrections;
  v trades;
  v_delta numeric;
  v_delivered numeric;
begin
  if not has_role('settlement_manager') then
    raise exception '訂正承認の権限がありません';
  end if;
  select * into c from trade_corrections where id = p_correction_id for update;
  if not found or c.status <> 'pending' then
    raise exception '承認待ちの訂正申請ではありません';
  end if;
  if c.requested_by = auth.uid() then
    raise exception '申請者本人は承認・却下できません';
  end if;
  select * into v from trades where id = c.trade_id for update;
  perform set_config('app.controlled_correction', 'on', true);
  if p_approve then
    v_delta := (c.after_values ->> 'quantity')::numeric - v.quantity;
    select coalesce(sum(quantity), 0) into v_delivered from deliveries where trade_id = v.id and status <> 'exception';
    if (c.after_values ->> 'quantity')::numeric < v_delivered then
      raise exception '訂正後の数量が引渡し済み数量（%）を下回ります', v_delivered;
    end if;
    update lots set available_qty = available_qty - v_delta where id = v.lot_id;
    update trades set quantity = (c.after_values ->> 'quantity')::numeric,
                      unit_price = (c.after_values ->> 'unit_price')::numeric,
                      amount = (c.after_values ->> 'amount')::numeric,
                      status = 'confirmed'
     where id = v.id;
  else
    update trades set status = 'confirmed' where id = v.id;
  end if;
  update trade_corrections
     set status = case when p_approve then 'approved'::correction_status else 'rejected'::correction_status end,
         decided_by = auth.uid(), decided_at = now(), decision_note = p_note
   where id = p_correction_id;
end $$;

create function close_business_day(p_business_date date) returns void
language plpgsql security definer set search_path = public as $$
begin
  if not has_role('settlement_manager') then
    raise exception '締め処理の権限がありません';
  end if;
  if exists (select 1 from trades where business_date = p_business_date and status = 'pending') then
    raise exception '確認待ちの取引が残っているため締められません';
  end if;
  insert into business_days (business_date) values (p_business_date) on conflict do nothing;
  update business_days set status = 'closed', closed_by = auth.uid(), closed_at = now()
   where business_date = p_business_date and status = 'open';
end $$;

revoke execute on function create_trade, decide_trade, cancel_trade, request_correction, decide_correction, close_business_day, buyer_block_reason from anon, public;
grant execute on function create_trade, decide_trade, cancel_trade, request_correction, decide_correction, close_business_day, buyer_block_reason to authenticated;

-- RLS: only signed-in users read; writes by role. Multi-step operations go through the functions above.
do $$
declare t text;
begin
  foreach t in array array['profiles', 'participants', 'participant_status_history', 'business_days', 'lots',
                           'lot_evaluations', 'trades', 'trade_corrections', 'deliveries', 'payments',
                           'rule_versions', 'incentive_results', 'audit_logs'] loop
    execute format('alter table %I enable row level security', t);
    if t <> 'audit_logs' then
      execute format('create policy %I on %I for select to authenticated using (true)', t || '_read', t);
    end if;
  end loop;
end $$;

create policy audit_logs_read on audit_logs for select to authenticated
  using (has_role('sys_admin') or has_role('settlement_manager'));
create policy profiles_admin_update on profiles for update to authenticated
  using (has_role('sys_admin')) with check (has_role('sys_admin'));
create policy participants_admin_insert on participants for insert to authenticated
  with check (has_role('participant_admin'));
create policy participants_admin_update on participants for update to authenticated
  using (has_role('participant_admin')) with check (has_role('participant_admin'));
create policy participant_history_admin_insert on participant_status_history for insert to authenticated
  with check (has_role('participant_admin') and changed_by = auth.uid());
create policy business_days_settlement_insert on business_days for insert to authenticated
  with check (has_role('settlement') or has_role('intake') or has_role('settlement_manager'));
create policy lots_intake_insert on lots for insert to authenticated
  with check (has_role('intake') and created_by = auth.uid() and available_qty = quantity);
create policy lots_judge_update on lots for update to authenticated
  using (has_role('judge') or has_role('intake')) with check (has_role('judge') or has_role('intake'));
create policy lot_evaluations_judge_insert on lot_evaluations for insert to authenticated
  with check (has_role('judge') and evaluated_by = auth.uid());
create policy deliveries_insert on deliveries for insert to authenticated
  with check (has_role('delivery') and recorded_by = auth.uid());
create policy deliveries_release on deliveries for update to authenticated
  using (has_role('participant_admin') and status = 'hold') with check (has_role('participant_admin'));
create policy payments_insert on payments for insert to authenticated
  with check (has_role('settlement') and recorded_by = auth.uid());
create policy payments_update on payments for update to authenticated
  using (has_role('settlement')) with check (has_role('settlement'));
create policy rule_versions_insert on rule_versions for insert to authenticated
  with check (has_role('rule_admin') and created_by = auth.uid() and status = 'draft');
create policy rule_versions_decide on rule_versions for update to authenticated
  using (has_role('rule_approver')) with check (has_role('rule_approver'));
create policy incentive_results_write on incentive_results for all to authenticated
  using (has_role('settlement')) with check (has_role('settlement') and computed_by = auth.uid());

-- Remaining lot quantity changes only through the trade functions.
revoke update on lots from authenticated;
grant update (item, shipper, unit, status) on lots to authenticated;
