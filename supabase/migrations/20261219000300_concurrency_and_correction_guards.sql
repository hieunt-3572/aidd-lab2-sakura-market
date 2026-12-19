-- Fixes from the independent review: concurrency (codes, 参加上限), correction checks, lot status, cancel after payment.
-- Trade creation and correction approval take one advisory lock per business day, so codes are unique and the
-- daily limit is checked against every committed trade of that day.

create function lock_trade_day(p_business_date date) returns void
language sql as $$
  select pg_advisory_xact_lock(hashtext('trade-day:' || p_business_date::text));
$$;
revoke execute on function lock_trade_day(date) from public, anon, authenticated;

create or replace function create_trade(p_deal_type deal_type, p_business_date date, p_lot_id uuid, p_buyer_id uuid,
                                        p_quantity numeric, p_unit_price numeric) returns uuid
language plpgsql security definer set search_path = public as $$
declare
  v_lot lots;
  v_seller participants;
  v_id uuid;
  v_seq int;
  v_reason text;
begin
  if not has_role('trade') then
    raise exception '取引担当の権限がありません';
  end if;
  if p_quantity is null or p_unit_price is null or p_quantity <= 0 or p_unit_price < 0 then
    raise exception '数量と単価を正しく入力してください';
  end if;
  if p_business_date is null or p_business_date > tokyo_today() then
    raise exception '未来の業務日（%）には取引を登録できません', p_business_date;
  end if;
  perform lock_trade_day(p_business_date);
  insert into business_days (business_date) values (p_business_date) on conflict do nothing;
  select * into v_lot from lots where id = p_lot_id for update;
  if not found then
    raise exception 'ロットが見つかりません';
  end if;
  if v_lot.status = 'received' then
    raise exception '評価前のロットは取引できません。先に評価を登録してください';
  end if;
  if p_business_date < v_lot.business_date then
    raise exception '入荷日（%）より前の日付では取引できません', v_lot.business_date;
  end if;
  select * into v_seller from participants where id = v_lot.wholesaler_id;
  if v_seller.status <> 'active' then
    raise exception '荷受けの卸売業者（%）が有効ではないため取引できません', v_seller.name;
  end if;
  v_reason := buyer_block_reason(p_buyer_id, p_business_date, round(p_quantity * p_unit_price));
  if v_reason is not null then
    raise exception '%', v_reason;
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

create or replace function cancel_trade(p_trade_id uuid, p_reason text) returns void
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
  if exists (select 1 from payments where trade_id = p_trade_id) then
    raise exception '入金記録がある取引は取消できません。訂正申請を使ってください。';
  end if;
  update trades set status = 'cancelled', cancel_reason = p_reason where id = p_trade_id;
  update lots set available_qty = available_qty + v.quantity, status = 'on_sale' where id = v.lot_id;
end $$;

create or replace function request_correction(p_trade_id uuid, p_quantity numeric, p_unit_price numeric, p_reason text) returns uuid
language plpgsql security definer set search_path = public as $$
declare
  v trades;
  v_id uuid;
begin
  if not (has_role('trade') or has_role('delivery')) then
    raise exception '訂正申請の権限がありません';
  end if;
  if p_quantity is null or p_unit_price is null or p_quantity <= 0 or p_unit_price < 0 then
    raise exception '訂正後の数量と単価を正しく入力してください';
  end if;
  if coalesce(trim(p_reason), '') = '' then
    raise exception '訂正理由を入力してください';
  end if;
  select * into v from trades where id = p_trade_id for update;
  if not found or v.status <> 'confirmed' then
    raise exception '確定済みの取引だけが訂正申請の対象です';
  end if;
  if p_quantity = v.quantity and p_unit_price = v.unit_price then
    raise exception '訂正前と同じ値です';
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

create or replace function decide_correction(p_correction_id uuid, p_approve boolean, p_note text default null) returns void
language plpgsql security definer set search_path = public as $$
declare
  c trade_corrections;
  v trades;
  v_new_qty numeric;
  v_new_amount numeric;
  v_delta numeric;
  v_delivered numeric;
  v_available numeric;
  v_reason text;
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
    v_new_qty := (c.after_values ->> 'quantity')::numeric;
    v_new_amount := (c.after_values ->> 'amount')::numeric;
    v_delta := v_new_qty - v.quantity;
    perform lock_trade_day(v.business_date);
    if v_new_amount > v.amount then
      v_reason := buyer_block_reason(v.buyer_id, v.business_date, v_new_amount - v.amount);
      if v_reason is not null then
        raise exception '訂正を承認できません: %', v_reason;
      end if;
    end if;
    select coalesce(sum(quantity), 0) into v_delivered from deliveries where trade_id = v.id and status <> 'exception';
    if v_new_qty < v_delivered then
      raise exception '訂正後の数量が引渡し済み数量（%）を下回ります', v_delivered;
    end if;
    select available_qty into v_available from lots where id = v.lot_id for update;
    if v_available - v_delta < 0 then
      raise exception '訂正後の数量がロットの残数量（%）を超えます', v_available + v.quantity;
    end if;
    update lots set available_qty = available_qty - v_delta,
                    status = case when available_qty - v_delta = 0 then 'sold_out'::lot_status else 'on_sale'::lot_status end
     where id = v.lot_id;
    update trades set quantity = v_new_qty,
                      unit_price = (c.after_values ->> 'unit_price')::numeric,
                      amount = v_new_amount,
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

create or replace function create_lot(p_business_date date, p_item text, p_shipper text, p_wholesaler_id uuid, p_quantity numeric, p_unit text)
returns uuid language plpgsql security definer set search_path = public as $$
declare
  v_id uuid;
  v_seq int;
begin
  if not has_role('intake') then
    raise exception '受付担当の権限がありません';
  end if;
  if (select kind from participants where id = p_wholesaler_id) is distinct from 'wholesaler' then
    raise exception '荷受けは卸売業者を指定してください';
  end if;
  if p_quantity is null or p_quantity <= 0 then
    raise exception '数量は正の数で入力してください';
  end if;
  if p_business_date is null or p_business_date > tokyo_today() + 1 then
    raise exception '入荷日は翌日までの日付で入力してください';
  end if;
  perform pg_advisory_xact_lock(hashtext('lot-day:' || p_business_date::text));
  insert into business_days (business_date) values (p_business_date) on conflict do nothing;
  if (select status from business_days where business_date = p_business_date) = 'closed' then
    raise exception '締め済みの業務日（%）にはロットを登録できません', p_business_date;
  end if;
  select count(*) + 1 into v_seq from lots where business_date = p_business_date;
  insert into lots (lot_code, business_date, item, shipper, wholesaler_id, quantity, unit, available_qty, status, created_by)
  values ('L-' || to_char(p_business_date, 'YYYYMMDD') || '-' || lpad(v_seq::text, 3, '0'), p_business_date, p_item, p_shipper,
          p_wholesaler_id, p_quantity, coalesce(nullif(p_unit, ''), 'kg'), p_quantity, 'received', auth.uid())
  returning id into v_id;
  return v_id;
end $$;

-- Version numbers are assigned in the database so two drafts created at the same moment do not collide.
create function assign_rule_version_no() returns trigger
language plpgsql set search_path = public as $$
begin
  if new.version_no is null then
    perform pg_advisory_xact_lock(hashtext('rule-version-no'));
    select coalesce(max(version_no), 0) + 1 into new.version_no from rule_versions;
  end if;
  return new;
end $$;
create trigger rule_versions_assign_no before insert on rule_versions
  for each row execute function assign_rule_version_no();

-- Closing a day waits for in-flight trade creation on that day, so no trade lands after the pending check.
create or replace function close_business_day(p_business_date date) returns void
language plpgsql security definer set search_path = public as $$
begin
  if not has_role('settlement_manager') then
    raise exception '締め処理の権限がありません';
  end if;
  perform lock_trade_day(p_business_date);
  if exists (select 1 from trades where business_date = p_business_date and status = 'pending') then
    raise exception '確認待ちの取引が残っているため締められません';
  end if;
  insert into business_days (business_date) values (p_business_date) on conflict do nothing;
  update business_days set status = 'closed', closed_by = auth.uid(), closed_at = now()
   where business_date = p_business_date and status = 'open';
end $$;

-- Locks the trade so a payment cannot race with cancel_trade's payment check.
create or replace function record_payment(p_trade_id uuid, p_paid_date date)
returns void language plpgsql security definer set search_path = public as $$
declare
  v trades;
begin
  if not has_role('settlement') then
    raise exception '照合事務の権限がありません';
  end if;
  select * into v from trades where id = p_trade_id for update;
  if not found or v.status <> 'confirmed' then
    raise exception '確定済みの取引だけが入金の対象です';
  end if;
  if p_paid_date < v.business_date or p_paid_date > tokyo_today() then
    raise exception '入金日は取引日から今日までの日付を入力してください';
  end if;
  insert into payments (trade_id, paid_date, amount, recorded_by) values (p_trade_id, p_paid_date, v.amount, auth.uid())
  on conflict (trade_id) do update set paid_date = excluded.paid_date, amount = excluded.amount,
                                       recorded_by = excluded.recorded_by, recorded_at = now();
end $$;
