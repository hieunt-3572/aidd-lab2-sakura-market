-- Fictional mock data for the 桜水産市場 prototype. No real business data.
-- Seeded rows have created_by = null (treated as migrated data).

insert into participants (code, kind, name, basis, basis_no, valid_from, valid_to, status, daily_limit, payment_terms_days, contact_name, phone) values
  ('W-01', 'wholesaler',        '桜浜水産株式会社',     'market_registration', '市登-0012', '2020-04-01', null,         'active',       null,    10, '山田 一郎', '000-0000-0001'),
  ('W-02', 'wholesaler',        '港南魚類株式会社',     'market_registration', '市登-0031', '2019-04-01', null,         'active',       null,    10, '佐藤 二郎', '000-0000-0002'),
  ('M-01', 'middleman',         '丸八商店',             'permit',              '許-1101',   '2024-04-01', '2027-03-31', 'active',       null,    10, '鈴木 三郎', '000-0000-0011'),
  ('M-02', 'middleman',         '浜一水産',             'permit',              '許-1102',   '2025-04-01', '2028-03-31', 'active',       null,    10, '高橋 四郎', '000-0000-0012'),
  ('M-03', 'middleman',         '魚源',                 'permit',              '許-1103',   '2024-04-01', '2027-03-31', 'suspended',    null,    10, '田中 五郎', '000-0000-0013'),
  ('M-04', 'middleman',         '大黒屋',               'permit',              '許-1104',   '2023-12-01', '2026-11-30', 'expired',      null,    10, '伊藤 六郎', '000-0000-0014'),
  ('B-01', 'buyer_participant', '桜浜スーパー株式会社', 'approval',            '承-2201',   '2025-10-01', '2027-09-30', 'active',       3000000, 15, '渡辺 七子', '000-0000-0021'),
  ('B-02', 'buyer_participant', '料亭みなと',           'approval',            '承-2202',   '2026-04-01', '2027-03-31', 'active',       800000,  10, '中村 八子', '000-0000-0022'),
  ('B-03', 'buyer_participant', '港町フーズ',           'approval',            '承-2203',   '2025-12-01', '2026-11-30', 'under_review', 1500000, 10, '小林 九子', '000-0000-0023'),
  ('R-01', 'buyer',             '寿司 浜乃',            'site_registration',   '地-3301',   '2022-06-01', null,         'active',       null,    7,  '加藤 十和', '000-0000-0031'),
  ('R-02', 'buyer',             '鮮魚 たなか',          'site_registration',   '地-3302',   '2023-01-15', null,         'active',       null,    7,  '吉田 一葉', '000-0000-0032'),
  ('R-03', 'buyer',             '居酒屋 潮騒',          'site_registration',   '地-3303',   '2024-09-01', null,         'active',       null,    7,  '山本 二葉', '000-0000-0033');

insert into participant_status_history (participant_id, from_status, to_status, reason, changed_at)
select id, 'active', status, reason, at from (values
  ('M-03', '市場規程違反（計量）により30日間の一時停止', timestamptz '2026-12-14 09:00+09'),
  ('M-04', '許可の有効期限切れ', timestamptz '2026-12-01 02:00+09'),
  ('B-03', '承認の有効期限切れにより再審査中', timestamptz '2026-12-01 02:00+09')
) as h(code, reason, at) join participants p on p.code = h.code;

insert into business_days (business_date)
select d::date from generate_series(date '2026-11-02', date '2026-12-18', interval '1 day') d
where extract(isodow from d) <> 7;

-- Three lots per business day.
insert into lots (lot_code, business_date, item, shipper, wholesaler_id, quantity, unit, available_qty, status)
select 'L-' || to_char(d.business_date, 'YYYYMMDD') || '-' || lpad(n::text, 3, '0'),
       d.business_date, it.name,
       (array['第一桜丸', '港南丸', '北浜漁協', '南湾定置網'])[1 + (d.dn + n) % 4],
       case when (d.dn + n) % 2 = 0 then w1.id else w2.id end,
       200 + ((d.dn * 37 + n * 53) % 9) * 50, 'kg',
       200 + ((d.dn * 37 + n * 53) % 9) * 50, 'on_sale'
from (select business_date, row_number() over (order by business_date)::int as dn from business_days) d
cross join generate_series(1, 3) n
join (values (0, 'まぐろ（生）'), (1, 'ぶり'), (2, 'さば'), (3, 'あじ'), (4, 'するめいか'), (5, 'ほたて'), (6, '真鯛'), (7, '秋鮭'))
  as it(i, name) on it.i = (d.dn * 3 + n) % 8
cross join (select id from participants where code = 'W-01') w1
cross join (select id from participants where code = 'W-02') w2;

-- Two trades per lot: 40% and 30% of the lot. Every 5th lot sells its first part at せり (~10% of trades);
-- せり winners are 仲卸 or 売買参加者 only (buyers ordered B-01, B-02, M-01, M-02, R-01..R-03).
with base_price(item, price) as (
  values ('まぐろ（生）', 2800), ('ぶり', 1200), ('さば', 600), ('あじ', 700),
         ('するめいか', 900), ('ほたて', 1500), ('真鯛', 1800), ('秋鮭', 1000)
),
buyers as (
  select id, row_number() over (order by code)::int - 1 as bi
  from participants where code in ('M-01', 'M-02', 'B-01', 'B-02', 'R-01', 'R-02', 'R-03')
),
lot_rows as (
  select l.*, row_number() over (order by l.lot_code)::int as lr from lots l
),
draft as (
  select l.business_date, l.id as lot_id, l.wholesaler_id, l.lr, k,
         case when l.lr % 5 = 0 and k = 1 then 'seri' else 'aitai' end::deal_type as deal_type,
         round(l.quantity * case k when 1 then 0.4 else 0.3 end, 1) as quantity,
         round(bp.price * (90 + (l.lr * 7 + k * 11) % 25) / 100.0, -1) as unit_price,
         (select id from buyers where bi = (l.lr * 2 + k) % (case when l.lr % 5 = 0 and k = 1 then 4 else 7 end)) as buyer_id
  from lot_rows l
  cross join generate_series(1, 2) k
  join base_price bp on bp.item = l.item
)
insert into trades (trade_code, business_date, deal_type, lot_id, seller_id, buyer_id, quantity, unit_price, amount, status)
select 'T-' || to_char(business_date, 'YYYYMMDD') || '-' ||
         lpad(row_number() over (partition by business_date order by lr, k)::text, 4, '0'),
       business_date, deal_type, lot_id, wholesaler_id, buyer_id, quantity, unit_price, round(quantity * unit_price),
       case when business_date >= date '2026-12-17' and k = 2 then 'pending' else 'confirmed' end::trade_status
from draft;

-- A trade bought by 魚源 before its suspension: its delivery is put on hold (FIG-014).
insert into trades (trade_code, business_date, deal_type, lot_id, seller_id, buyer_id, quantity, unit_price, amount, status)
select 'T-20261210-0099', date '2026-12-10', 'aitai', l.id, l.wholesaler_id, p.id, 30, 1100, 33000, 'confirmed'
from lots l, participants p
where l.lot_code = 'L-20261210-001' and p.code = 'M-03';

update lots l set available_qty = l.quantity - t.sold,
                  status = case when l.quantity = t.sold then 'sold_out'::lot_status else 'on_sale'::lot_status end
from (select lot_id, sum(quantity) as sold from trades where status <> 'cancelled' group by lot_id) t
where t.lot_id = l.id;

insert into lot_evaluations (lot_id, freshness, grade, note, evaluated_at)
select id, (array['A', 'A', 'B', 'C'])[1 + (abs(hashtext(lot_code)) % 4)], '特選', '下見担当の目視評価（移行データ）',
       business_date + time '03:30'
from lots;

-- Deliveries: confirmed trades up to 12/15 are delivered; every 6th one in two parts (分割引渡し).
insert into deliveries (trade_id, seq, quantity, status, recorded_at)
select id, 1, case when right(trade_code, 1) in ('0', '6') then round(quantity * 0.6, 1) else quantity end, 'done',
       business_date + time '07:00'
from trades
where status = 'confirmed' and business_date <= date '2026-12-15' and trade_code <> 'T-20261210-0099'
order by trade_code;

insert into deliveries (trade_id, seq, quantity, status, recorded_at)
select t.id, 2, t.quantity - d.quantity, 'done', t.business_date + time '08:30'
from trades t join deliveries d on d.trade_id = t.id and d.seq = 1
where right(t.trade_code, 1) in ('0', '6') and t.quantity > d.quantity;

insert into deliveries (trade_id, seq, quantity, status, note, recorded_at)
select id, 1, quantity, 'hold', '引渡し時の資格確認で停止中のため保留（FIG-014）', timestamptz '2026-12-15 07:10+09'
from trades where trade_code = 'T-20261210-0099';

-- Payments: on time by default; one late payment by 鮮魚 たなか in November, so its November incentive is 0.
insert into payments (trade_id, paid_date, amount)
select t.id, t.business_date + p.payment_terms_days - (abs(hashtext(t.trade_code)) % 3), t.amount
from trades t join participants p on p.id = t.buyer_id
where t.status = 'confirmed' and t.business_date <= date '2026-12-05';

update payments set paid_date = paid_date + 6
where trade_id = (select t.id from trades t join participants p on p.id = t.buyer_id
                  where p.code = 'R-02' and t.business_date between date '2026-11-01' and date '2026-11-30'
                  order by t.trade_code limit 1);

insert into rule_versions (version_no, effective_from, tiers, tax_factor, note, status, approved_at) values
  (1, date '2026-04-01', '[{"min_amount": 0, "rate": 0.002}, {"min_amount": 1000000, "rate": 0.003}, {"min_amount": 5000000, "rate": 0.005}]',
   1.10, '2026年度 完納奨励金 料率表（移行データ）', 'approved', timestamptz '2026-03-20 10:00+09'),
  (2, date '2027-04-01', '[{"min_amount": 0, "rate": 0.0025}, {"min_amount": 1000000, "rate": 0.0035}, {"min_amount": 5000000, "rate": 0.0055}]',
   1.10, '2027年度 料率改定案', 'draft', null);

-- Close business days up to 12/11 after the data is in place.
update business_days set status = 'closed', closed_at = business_date + time '11:00'
where business_date <= date '2026-12-11';
