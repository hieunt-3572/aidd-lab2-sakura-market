-- 桜水産市場 prototype: core schema (participants, lots, trades, deliveries, settlement, incentive rules, audit).

create type app_role as enum (
  'sys_admin', 'participant_admin', 'intake', 'judge', 'trade', 'trade_manager',
  'delivery', 'settlement', 'settlement_manager', 'rule_admin', 'rule_approver'
);
create type participant_kind as enum ('wholesaler', 'middleman', 'buyer_participant', 'buyer');
create type participation_basis as enum ('market_registration', 'permit', 'approval', 'site_registration');
create type participant_status as enum ('active', 'suspended', 'expired', 'under_review');
create type lot_status as enum ('received', 'evaluated', 'on_sale', 'sold_out');
create type deal_type as enum ('aitai', 'seri');
create type trade_status as enum ('pending', 'confirmed', 'cancelled', 'under_correction');
create type correction_status as enum ('pending', 'approved', 'rejected');
create type delivery_status as enum ('done', 'exception', 'hold');
create type rule_status as enum ('draft', 'approved', 'rolled_back');

create table profiles (
  id uuid primary key references auth.users (id) on delete cascade,
  email text not null,
  display_name text not null,
  roles app_role[] not null default '{}',
  created_at timestamptz not null default now()
);

-- 許可 (permit) and 承認 (approval) are different bases and are never merged (RFP 12-06).
create table participants (
  id uuid primary key default gen_random_uuid(),
  code text not null unique,
  kind participant_kind not null,
  name text not null,
  basis participation_basis not null,
  basis_no text,
  valid_from date not null,
  valid_to date,
  status participant_status not null default 'active',
  daily_limit numeric(14, 0),
  payment_terms_days int not null default 10 check (payment_terms_days between 0 and 60),
  contact_name text,
  phone text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint participant_basis_matches_kind check (
    (kind = 'wholesaler' and basis = 'market_registration')
    or (kind = 'middleman' and basis = 'permit')
    or (kind = 'buyer_participant' and basis = 'approval')
    or (kind = 'buyer' and basis = 'site_registration')
  ),
  constraint daily_limit_only_for_buyer_participant check (daily_limit is null or kind = 'buyer_participant')
);

create table participant_status_history (
  id uuid primary key default gen_random_uuid(),
  participant_id uuid not null references participants (id),
  from_status participant_status not null,
  to_status participant_status not null,
  reason text not null,
  changed_by uuid references profiles (id),
  changed_at timestamptz not null default now()
);

create table business_days (
  business_date date primary key,
  status text not null default 'open' check (status in ('open', 'closed')),
  closed_by uuid references profiles (id),
  closed_at timestamptz
);

create table lots (
  id uuid primary key default gen_random_uuid(),
  lot_code text not null unique,
  business_date date not null references business_days (business_date),
  item text not null,
  shipper text not null,
  wholesaler_id uuid not null references participants (id),
  quantity numeric(10, 1) not null check (quantity > 0),
  unit text not null default 'kg',
  available_qty numeric(10, 1) not null check (available_qty >= 0),
  status lot_status not null default 'received',
  created_by uuid references profiles (id),
  created_at timestamptz not null default now(),
  constraint available_not_above_quantity check (available_qty <= quantity)
);

-- Freshness/quality is judged by a person; the system only records it (CAP-HUMAN-01).
create table lot_evaluations (
  id uuid primary key default gen_random_uuid(),
  lot_id uuid not null references lots (id),
  freshness text not null check (freshness in ('A', 'B', 'C')),
  grade text not null,
  note text,
  evaluated_by uuid references profiles (id),
  evaluated_at timestamptz not null default now()
);

create table trades (
  id uuid primary key default gen_random_uuid(),
  trade_code text not null unique,
  business_date date not null references business_days (business_date),
  deal_type deal_type not null,
  lot_id uuid not null references lots (id),
  seller_id uuid not null references participants (id),
  buyer_id uuid not null references participants (id),
  quantity numeric(10, 1) not null check (quantity > 0),
  unit_price numeric(12, 0) not null check (unit_price >= 0),
  amount numeric(14, 0) not null check (amount >= 0),
  status trade_status not null default 'pending',
  created_by uuid references profiles (id),
  created_at timestamptz not null default now(),
  decided_by uuid references profiles (id),
  decided_at timestamptz,
  cancel_reason text,
  constraint trade_decider_differs check (decided_by is null or created_by is null or decided_by <> created_by)
);
create index trades_business_date_idx on trades (business_date);
create index trades_buyer_idx on trades (buyer_id, business_date);

-- A correction never overwrites history: before/after are kept and the original stays in the audit log.
create table trade_corrections (
  id uuid primary key default gen_random_uuid(),
  trade_id uuid not null references trades (id),
  reason text not null,
  before_values jsonb not null,
  after_values jsonb not null,
  status correction_status not null default 'pending',
  requested_by uuid not null references profiles (id),
  requested_at timestamptz not null default now(),
  decided_by uuid references profiles (id),
  decided_at timestamptz,
  decision_note text,
  constraint correction_decider_differs check (decided_by is null or decided_by <> requested_by)
);

create table deliveries (
  id uuid primary key default gen_random_uuid(),
  trade_id uuid not null references trades (id),
  seq int not null,
  quantity numeric(10, 1) not null check (quantity > 0),
  status delivery_status not null,
  note text,
  recorded_by uuid references profiles (id),
  recorded_at timestamptz not null default now(),
  released_by uuid references profiles (id),
  released_at timestamptz,
  release_reason text,
  unique (trade_id, seq)
);

create table payments (
  id uuid primary key default gen_random_uuid(),
  trade_id uuid not null unique references trades (id),
  paid_date date not null,
  amount numeric(14, 0) not null check (amount >= 0),
  recorded_by uuid references profiles (id),
  recorded_at timestamptz not null default now()
);

create table rule_versions (
  id uuid primary key default gen_random_uuid(),
  version_no int not null unique,
  effective_from date not null,
  tiers jsonb not null,
  tax_factor numeric(4, 2) not null default 1.10,
  note text,
  status rule_status not null default 'draft',
  created_by uuid references profiles (id),
  created_at timestamptz not null default now(),
  approved_by uuid references profiles (id),
  approved_at timestamptz,
  rolled_back_by uuid references profiles (id),
  rolled_back_at timestamptz,
  constraint rule_approver_differs check (approved_by is null or created_by is null or approved_by <> created_by)
);

create table incentive_results (
  id uuid primary key default gen_random_uuid(),
  participant_id uuid not null references participants (id),
  period text not null check (period ~ '^\d{4}-\d{2}$'),
  eligible_amount numeric(14, 0) not null,
  rate numeric(6, 4) not null,
  incentive_amount numeric(14, 0) not null,
  trade_count int not null,
  late_count int not null,
  rule_version_id uuid not null references rule_versions (id),
  computed_by uuid references profiles (id),
  computed_at timestamptz not null default now(),
  unique (participant_id, period)
);

create table audit_logs (
  id bigint generated always as identity primary key,
  at timestamptz not null default now(),
  actor uuid,
  table_name text not null,
  record_id text not null,
  action text not null,
  before_values jsonb,
  after_values jsonb
);
create index audit_logs_record_idx on audit_logs (table_name, record_id);
