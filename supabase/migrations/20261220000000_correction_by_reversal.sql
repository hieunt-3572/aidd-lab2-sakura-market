-- FR-CORR-02 / ADR-005: an approved correction never overwrites the trade. It adds a reversal row (minus the values
-- being replaced) and a re-entry row (the corrected values). The trade row keeps what was booked; every screen and
-- rule reads the effective values (booked + adjustments). The closed-day lock loses its session-variable bypass.
-- One file on purpose: the new trade trigger and the new correction RPCs must be applied together.

do $$ begin
  if exists (select 1 from trade_corrections where status = 'approved') then
    raise exception 'approved corrections were applied by overwrite; restore them from before_values before this migration';
  end if;
end $$;

create table trade_adjustments (
  id uuid primary key default gen_random_uuid(),
  seq bigint generated always as identity,
  trade_id uuid not null references trades (id),
  correction_id uuid not null references trade_corrections (id),
  adjustment_type text not null check (adjustment_type in ('reversal', 're_entry')),
  quantity_delta numeric(10, 1) not null,
  unit_price numeric(12, 0) not null check (unit_price >= 0),
  amount_delta numeric(14, 0) not null,
  posted_business_date date not null references business_days (business_date),
  created_by uuid references profiles (id),
  created_at timestamptz not null default now(),
  constraint adjustment_sign check (
    (adjustment_type = 'reversal' and quantity_delta < 0 and amount_delta <= 0)
    or (adjustment_type = 're_entry' and quantity_delta > 0 and amount_delta >= 0))
);
create index trade_adjustments_trade_idx on trade_adjustments (trade_id);
create index trade_adjustments_posted_idx on trade_adjustments (posted_business_date);

create function block_trade_adjustment_change() returns trigger
language plpgsql set search_path = public as $$
begin
  raise exception '訂正の調整行は変更・削除できません。新しい訂正申請を使ってください。';
end $$;
create trigger trade_adjustments_insert_only before update or delete on trade_adjustments
  for each row execute function block_trade_adjustment_change();
create function block_adjustment_on_closed_day() returns trigger
language plpgsql set search_path = public as $$
begin
  if exists (select 1 from business_days where business_date = new.posted_business_date and status = 'closed') then
    raise exception '締め済みの業務日（%）には訂正を計上できません', new.posted_business_date;
  end if;
  return new;
end $$;
create trigger trade_adjustments_open_day_only before insert on trade_adjustments
  for each row execute function block_adjustment_on_closed_day();
create trigger trade_adjustments_audit after insert on trade_adjustments
  for each row execute function write_audit_log();

alter table trade_adjustments enable row level security;
create policy trade_adjustments_read on trade_adjustments for select to authenticated using (true);
revoke insert, update, delete, truncate on trade_adjustments from anon, authenticated;

-- Effective values. Also exposed to the API as computed fields: select=amount:effective_amount.
create function effective_quantity(t trades) returns numeric
language sql stable set search_path = public as $$
  select t.quantity + coalesce((select sum(quantity_delta) from trade_adjustments where trade_id = t.id), 0);
$$;
create function effective_amount(t trades) returns numeric
language sql stable set search_path = public as $$
  select t.amount + coalesce((select sum(amount_delta) from trade_adjustments where trade_id = t.id), 0);
$$;
create function effective_unit_price(t trades) returns numeric
language sql stable set search_path = public as $$
  select coalesce((select unit_price from trade_adjustments where trade_id = t.id and adjustment_type = 're_entry'
                   order by seq desc limit 1), t.unit_price);
$$;
revoke execute on function effective_quantity, effective_amount, effective_unit_price from public, anon;
grant execute on function effective_quantity, effective_amount, effective_unit_price to authenticated;

-- BR-CLOSE-01 without an exception path: a closed day's trades cannot be inserted, deleted or changed, except the
-- correction status flag (confirmed <-> under_correction). Booked values never change once the trade exists.
create or replace function block_closed_day_trade_change() returns trigger
language plpgsql set search_path = public as $$
declare
  v_date date := case when tg_op = 'INSERT' then new.business_date else old.business_date end;
begin
  if exists (select 1 from business_days where business_date = v_date and status = 'closed') then
    if tg_op = 'UPDATE' and (to_jsonb(new) - 'status') = (to_jsonb(old) - 'status')
       and old.status in ('confirmed', 'under_correction') and new.status in ('confirmed', 'under_correction') then
      return new;
    end if;
    raise exception '締め済みの業務日（%）の取引は直接変更できません。訂正申請を使ってください。', v_date;
  end if;
  if tg_op = 'UPDATE' and (new.trade_code, new.business_date, new.deal_type, new.lot_id, new.seller_id, new.buyer_id,
                           new.quantity, new.unit_price, new.amount)
     is distinct from (old.trade_code, old.business_date, old.deal_type, old.lot_id, old.seller_id, old.buyer_id,
                       old.quantity, old.unit_price, old.amount) then
    raise exception '取引の数量・単価・金額・相手方は変更できません。訂正申請を使ってください。';
  end if;
  return case when tg_op = 'DELETE' then old else new end;
end $$;
drop trigger trades_closed_day_lock on trades;
create trigger trades_closed_day_lock before insert or update or delete on trades
  for each row execute function block_closed_day_trade_change();

create or replace function buyer_block_reason(p_buyer_id uuid, p_on date, p_new_amount numeric default 0) returns text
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
    select coalesce(sum(effective_amount(t)), 0) into v_today from trades t
     where t.buyer_id = p_buyer_id and t.business_date = p_on and t.status <> 'cancelled';
    if v_today + p_new_amount > p.daily_limit then
      return '参加上限（1日 ' || to_char(p.daily_limit, 'FM999,999,999') || '円）を超えます';
    end if;
  end if;
  return null;
end $$;

-- Deliveries, cancellation, payment and corrections work on the effective trade values (booked + adjustments).
-- Correction RPCs no longer set app.controlled_correction: the closed-day lock has no bypass any more.

create or replace function check_delivery_quantity() returns trigger
language plpgsql security definer set search_path = public as $$
declare
  v_trade trades;
  v_quantity numeric;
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
  v_quantity := effective_quantity(v_trade);
  -- An exception (shortage, damage) is a failed hand-over and does not count toward the delivered quantity.
  select coalesce(sum(quantity) filter (where status <> 'exception'), 0), coalesce(max(seq), 0) + 1 into v_total, new.seq
    from deliveries where trade_id = new.trade_id;
  if new.status = 'exception' then
    return new;
  end if;
  if v_total + new.quantity > v_quantity then
    raise exception '引渡し数量の合計（%）が取引数量（%）を超えます', v_total + new.quantity, v_quantity;
  end if;
  v_reason := buyer_block_reason(v_trade.buyer_id, (now() at time zone 'Asia/Tokyo')::date);
  if v_reason is not null then
    new.status := 'hold';
    new.note := concat_ws(' / ', nullif(new.note, ''), '引渡し時の資格確認: ' || v_reason);
  end if;
  return new;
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
  update lots set available_qty = available_qty + effective_quantity(v), status = 'on_sale' where id = v.lot_id;
end $$;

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
  insert into payments (trade_id, paid_date, amount, recorded_by)
  values (p_trade_id, p_paid_date, effective_amount(v), auth.uid())
  on conflict (trade_id) do update set paid_date = excluded.paid_date, amount = excluded.amount,
                                       recorded_by = excluded.recorded_by, recorded_at = now();
end $$;

create or replace function request_correction(p_trade_id uuid, p_quantity numeric, p_unit_price numeric, p_reason text) returns uuid
language plpgsql security definer set search_path = public as $$
declare
  v trades;
  v_qty numeric;
  v_price numeric;
  v_id uuid;
begin
  if not (has_role('trade') or has_role('delivery')) then
    raise exception '訂正申請の権限がありません';
  end if;
  if p_quantity is null or p_unit_price is null or p_quantity <= 0 or p_unit_price < 0 then
    raise exception '訂正後の数量と単価を正しく入力してください';
  end if;
  if p_quantity <> round(p_quantity, 1) then
    raise exception '数量は小数第1位までで入力してください';
  end if;
  if p_unit_price <> round(p_unit_price) then
    raise exception '単価は円単位で入力してください';
  end if;
  if coalesce(trim(p_reason), '') = '' then
    raise exception '訂正理由を入力してください';
  end if;
  select * into v from trades where id = p_trade_id for update;
  if not found or v.status <> 'confirmed' then
    raise exception '確定済みの取引だけが訂正申請の対象です';
  end if;
  v_qty := effective_quantity(v);
  v_price := effective_unit_price(v);
  if p_quantity = v_qty and p_unit_price = v_price then
    raise exception '訂正前と同じ値です';
  end if;
  insert into trade_corrections (trade_id, reason, before_values, after_values, requested_by)
  values (p_trade_id, p_reason,
          jsonb_build_object('quantity', v_qty, 'unit_price', v_price, 'amount', effective_amount(v)),
          jsonb_build_object('quantity', p_quantity, 'unit_price', p_unit_price, 'amount', round(p_quantity * p_unit_price)),
          auth.uid())
  returning id into v_id;
  update trades set status = 'under_correction' where id = p_trade_id;
  return v_id;
end $$;

-- Approval posts a reversal of the current effective values and a re-entry of the corrected ones, dated on the
-- business day that is open at approval time, so a closed day's reconciliation never changes.
create or replace function decide_correction(p_correction_id uuid, p_approve boolean, p_note text default null) returns void
language plpgsql security definer set search_path = public as $$
declare
  c trade_corrections;
  v trades;
  v_cur_qty numeric;
  v_cur_amount numeric;
  v_new_qty numeric;
  v_new_amount numeric;
  v_delivered numeric;
  v_available numeric;
  v_posted date;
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
  if p_approve then
    perform lock_trade_day(v.business_date);
    v_cur_qty := effective_quantity(v);
    v_cur_amount := effective_amount(v);
    v_new_qty := (c.after_values ->> 'quantity')::numeric;
    v_new_amount := (c.after_values ->> 'amount')::numeric;
    if v_new_amount > v_cur_amount then
      v_reason := buyer_block_reason(v.buyer_id, v.business_date, v_new_amount - v_cur_amount);
      if v_reason is not null then
        raise exception '訂正を承認できません: %', v_reason;
      end if;
    end if;
    select coalesce(sum(quantity), 0) into v_delivered from deliveries where trade_id = v.id and status <> 'exception';
    if v_new_qty < v_delivered then
      raise exception '訂正後の数量が引渡し済み数量（%）を下回ります', v_delivered;
    end if;
    select available_qty into v_available from lots where id = v.lot_id for update;
    if v_available - (v_new_qty - v_cur_qty) < 0 then
      raise exception '訂正後の数量がロットの残数量（%）を超えます', v_available + v_cur_qty;
    end if;
    v_posted := (select max(business_date) from business_days where status = 'open');
    if v_posted is null then
      raise exception '開いている業務日がないため訂正を承認できません。業務日を開いてから承認してください。';
    end if;
    -- Same lock as close_business_day, so the posting day cannot be closed while this approval posts onto it.
    perform lock_trade_day(v_posted);
    if (select status from business_days where business_date = v_posted) <> 'open' then
      raise exception '計上先の業務日（%）が締められたため、もう一度承認してください', v_posted;
    end if;
    insert into trade_adjustments (trade_id, correction_id, adjustment_type, quantity_delta, unit_price, amount_delta,
                                   posted_business_date, created_by)
    values (v.id, c.id, 'reversal', -v_cur_qty, effective_unit_price(v), -v_cur_amount, v_posted, auth.uid()),
           (v.id, c.id, 're_entry', v_new_qty, (c.after_values ->> 'unit_price')::numeric, v_new_amount, v_posted, auth.uid());
    update lots set available_qty = available_qty - (v_new_qty - v_cur_qty),
                    status = case when available_qty - (v_new_qty - v_cur_qty) = 0 then 'sold_out'::lot_status
                                  else 'on_sale'::lot_status end
     where id = v.lot_id;
  end if;
  update trades set status = 'confirmed' where id = v.id;
  update trade_corrections
     set status = case when p_approve then 'approved'::correction_status else 'rejected'::correction_status end,
         decided_by = auth.uid(), decided_at = now(), decision_note = p_note
   where id = p_correction_id;
end $$;
