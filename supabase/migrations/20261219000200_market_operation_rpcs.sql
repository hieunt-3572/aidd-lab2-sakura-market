-- Remaining rule-carrying operations as functions, and the direct-write policies they replace removed,
-- so the REST API cannot bypass a rule by writing tables directly.

create function tokyo_today() returns date language sql stable as $$
  select (now() at time zone 'Asia/Tokyo')::date;
$$;

-- せり is attended only by 仲卸 and 売買参加者; 買出人 buy at 相対 or from 仲卸.
create function enforce_seri_buyer_kind() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if new.deal_type = 'seri' and (select kind from participants where id = new.buyer_id) not in ('middleman', 'buyer_participant') then
    raise exception 'せりに参加できるのは仲卸・売買参加者のみです';
  end if;
  return new;
end $$;
create trigger trades_seri_buyer_kind before insert on trades
  for each row execute function enforce_seri_buyer_kind();

create function change_participant_status(p_id uuid, p_status participant_status, p_reason text, p_valid_to date default null)
returns void language plpgsql security definer set search_path = public as $$
declare
  v participants;
begin
  if not has_role('participant_admin') then
    raise exception '参加者管理の権限がありません';
  end if;
  if coalesce(trim(p_reason), '') = '' then
    raise exception '変更理由を入力してください';
  end if;
  select * into v from participants where id = p_id for update;
  if not found then
    raise exception '参加者が見つかりません';
  end if;
  if v.status = p_status and p_valid_to is null then
    raise exception '状態が変わっていません';
  end if;
  update participants set status = p_status, valid_to = coalesce(p_valid_to, valid_to), updated_at = now() where id = p_id;
  insert into participant_status_history (participant_id, from_status, to_status, reason, changed_by)
  values (p_id, v.status, p_status, p_reason, auth.uid());
end $$;

create function create_lot(p_business_date date, p_item text, p_shipper text, p_wholesaler_id uuid, p_quantity numeric, p_unit text)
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

create function record_lot_evaluation(p_lot_id uuid, p_freshness text, p_grade text, p_note text)
returns void language plpgsql security definer set search_path = public as $$
begin
  if not has_role('judge') then
    raise exception '評価担当の権限がありません';
  end if;
  insert into lot_evaluations (lot_id, freshness, grade, note, evaluated_by)
  values (p_lot_id, p_freshness, p_grade, nullif(p_note, ''), auth.uid());
  update lots set status = 'evaluated' where id = p_lot_id and status = 'received';
end $$;

-- FIG-014: a held delivery is released only once the buyer is eligible again.
create function release_delivery_hold(p_delivery_id uuid, p_reason text)
returns void language plpgsql security definer set search_path = public as $$
declare
  d deliveries;
  v_reason text;
begin
  if not has_role('participant_admin') then
    raise exception '保留解除の権限がありません';
  end if;
  if coalesce(trim(p_reason), '') = '' then
    raise exception '解除理由を入力してください';
  end if;
  select * into d from deliveries where id = p_delivery_id for update;
  if not found or d.status <> 'hold' then
    raise exception '保留中の引渡しではありません';
  end if;
  v_reason := buyer_block_reason((select buyer_id from trades where id = d.trade_id), tokyo_today());
  if v_reason is not null then
    raise exception '買い手の資格が回復していないため解除できません（%）', v_reason;
  end if;
  update deliveries set status = 'done', released_by = auth.uid(), released_at = now(), release_reason = p_reason
   where id = p_delivery_id;
end $$;

-- Partial payments are out of scope: a payment settles the whole trade amount.
create function record_payment(p_trade_id uuid, p_paid_date date)
returns void language plpgsql security definer set search_path = public as $$
declare
  v trades;
begin
  if not has_role('settlement') then
    raise exception '照合事務の権限がありません';
  end if;
  select * into v from trades where id = p_trade_id;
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

-- RFP 11-04: a rule version applies only from a future date, so periods already settled never change.
create function decide_rule_version(p_id uuid, p_action text)
returns void language plpgsql security definer set search_path = public as $$
declare
  r rule_versions;
begin
  if not has_role('rule_approver') then
    raise exception '規程承認の権限がありません';
  end if;
  select * into r from rule_versions where id = p_id for update;
  if not found then
    raise exception '規程版が見つかりません';
  end if;
  if p_action = 'approve' then
    if r.status <> 'draft' then
      raise exception '起票中の版だけが承認できます';
    end if;
    if r.created_by = auth.uid() then
      raise exception '起票者本人は承認できません';
    end if;
    if r.effective_from <= tokyo_today() then
      raise exception '適用開始日は明日以降にしてください（確定済みデータを遡って変えないため）';
    end if;
    update rule_versions set status = 'approved', approved_by = auth.uid(), approved_at = now() where id = p_id;
  elsif p_action = 'rollback' then
    if r.status <> 'approved' then
      raise exception '承認済みの版だけがロールバックできます';
    end if;
    if exists (select 1 from incentive_results where rule_version_id = p_id) then
      raise exception 'この版で確定した奨励金があるためロールバックできません';
    end if;
    update rule_versions set status = 'rolled_back', rolled_back_by = auth.uid(), rolled_back_at = now() where id = p_id;
  else
    raise exception '不正な操作です';
  end if;
end $$;

revoke execute on function change_participant_status, create_lot, record_lot_evaluation, release_delivery_hold,
  record_payment, decide_rule_version from anon, public;
grant execute on function change_participant_status, create_lot, record_lot_evaluation, release_delivery_hold,
  record_payment, decide_rule_version to authenticated;

drop policy participant_history_admin_insert on participant_status_history;
drop policy business_days_settlement_insert on business_days;
drop policy lots_intake_insert on lots;
drop policy lots_judge_update on lots;
drop policy lot_evaluations_judge_insert on lot_evaluations;
drop policy deliveries_release on deliveries;
drop policy payments_insert on payments;
drop policy payments_update on payments;
drop policy rule_versions_decide on rule_versions;

-- Status and validity of a participant change only through change_participant_status (keeps the history).
revoke update on participants from authenticated;
grant update (name, basis_no, valid_from, daily_limit, payment_terms_days, contact_name, phone, updated_at) on participants to authenticated;
revoke update on profiles from authenticated;
grant update (display_name, roles) on profiles to authenticated;

-- Incentive results are money: written only by the server after it recomputes them (service role), never by clients.
drop policy incentive_results_write on incentive_results;
