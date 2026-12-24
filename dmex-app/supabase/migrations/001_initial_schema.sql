-- ============================================================================
-- DMEX Investment Portfolio — Initial Supabase Schema
-- Run this in the Supabase SQL Editor.
-- ============================================================================

-- Enable extensions
create extension if not exists "pgcrypto";

-- ---------------------------------------------------------------------------
-- 1. Core tables
-- ---------------------------------------------------------------------------

create table if not exists public.profiles (
  id uuid primary key references auth.users(id) on delete cascade,
  email text,
  full_name text,
  role text check (role in ('admin', 'investor')) not null default 'investor',
  is_active boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists public.assets (
  code text primary key,
  name text not null,
  unit text not null,
  is_active boolean not null default true,
  created_at timestamptz not null default now()
);

create table if not exists public.operations (
  id uuid primary key default gen_random_uuid(),
  operation_number integer generated always as identity,
  operation_type text not null,
  title text not null,
  description text,
  status text not null default 'draft' check (status in ('draft','planned','active','closing','closed')),
  started_at timestamptz,
  closed_at timestamptz,
  gross_profit_usd numeric,
  created_by uuid references public.profiles(id),
  created_at timestamptz not null default now()
);

create table if not exists public.operation_assets (
  id uuid primary key default gen_random_uuid(),
  operation_id uuid not null references public.operations(id) on delete cascade,
  asset_code text not null references public.assets(code),
  quantity_used numeric not null,
  unit_price_usd numeric,
  valuation_basis text,
  unique (operation_id, asset_code)
);

create table if not exists public.operation_expenses (
  id uuid primary key default gen_random_uuid(),
  operation_id uuid not null references public.operations(id) on delete cascade,
  description text not null,
  amount numeric not null,
  asset_code text not null references public.assets(code),
  amount_usd numeric not null,
  created_at timestamptz not null default now()
);

create table if not exists public.operation_balance_snapshots (
  id uuid primary key default gen_random_uuid(),
  operation_id uuid not null references public.operations(id) on delete cascade,
  investor_id uuid not null references public.profiles(id) on delete cascade,
  asset_code text not null references public.assets(code),
  balance_category text not null check (balance_category in ('capital','profit')),
  balance_amount numeric not null,
  snapshot_type text not null default 'start',
  created_at timestamptz not null default now()
);

create table if not exists public.profit_allocations (
  id uuid primary key default gen_random_uuid(),
  operation_id uuid not null references public.operations(id) on delete cascade,
  investor_id uuid not null references public.profiles(id) on delete cascade,
  eligible_asset_code text not null references public.assets(code),
  eligible_balance numeric not null,
  profit_usd numeric not null,
  approved boolean not null default false,
  created_at timestamptz not null default now()
);

create table if not exists public.investor_asset_ledger (
  id uuid primary key default gen_random_uuid(),
  investor_id uuid not null references public.profiles(id) on delete cascade,
  asset_code text not null references public.assets(code),
  amount numeric not null,
  entry_type text not null,
  direction text not null check (direction in ('increase','decrease')),
  balance_category text not null check (balance_category in ('capital','profit')),
  description text,
  created_at timestamptz not null default now()
);

create table if not exists public.withdrawal_requests (
  id uuid primary key default gen_random_uuid(),
  investor_id uuid not null references public.profiles(id) on delete cascade,
  asset_code text not null references public.assets(code),
  amount numeric not null,
  request_type text not null check (request_type in ('profit','capital')),
  status text not null default 'pending' check (status in ('pending','approved','rejected','paid','completed','cancelled')),
  investor_note text,
  admin_note text,
  created_at timestamptz not null default now(),
  processed_at timestamptz
);

-- ---------------------------------------------------------------------------
-- 2. Indexes
-- ---------------------------------------------------------------------------

create index if not exists idx_profiles_role on public.profiles(role);
create index if not exists idx_profiles_active on public.profiles(is_active);
create index if not exists idx_operations_status on public.operations(status);
create index if not exists idx_operations_created_at on public.operations(created_at desc);
create index if not exists idx_operation_assets_operation_id on public.operation_assets(operation_id);
create index if not exists idx_operation_expenses_operation_id on public.operation_expenses(operation_id);
create index if not exists idx_snapshots_operation_id on public.operation_balance_snapshots(operation_id);
create index if not exists idx_snapshots_investor_id on public.operation_balance_snapshots(investor_id);
create index if not exists idx_allocations_operation_id on public.profit_allocations(operation_id);
create index if not exists idx_allocations_investor_id on public.profit_allocations(investor_id);
create index if not exists idx_ledger_investor_id on public.investor_asset_ledger(investor_id, created_at desc);
create index if not exists idx_withdrawals_investor_id on public.withdrawal_requests(investor_id, created_at desc);
create index if not exists idx_withdrawals_status on public.withdrawal_requests(status);

-- ---------------------------------------------------------------------------
-- 3. Row Level Security
-- ---------------------------------------------------------------------------

alter table public.profiles enable row level security;
alter table public.assets enable row level security;
alter table public.operations enable row level security;
alter table public.operation_assets enable row level security;
alter table public.operation_expenses enable row level security;
alter table public.operation_balance_snapshots enable row level security;
alter table public.profit_allocations enable row level security;
alter table public.investor_asset_ledger enable row level security;
alter table public.withdrawal_requests enable row level security;

-- Drop existing policies so migration can be re-run cleanly
drop policy if exists "profiles_select_all_admin" on public.profiles;
drop policy if exists "profiles_select_self" on public.profiles;
drop policy if exists "profiles_insert_self" on public.profiles;
drop policy if exists "profiles_update_self" on public.profiles;

drop policy if exists "assets_select_active" on public.assets;
drop policy if exists "assets_manage_admin" on public.assets;

drop policy if exists "operations_manage_admin" on public.operations;
drop policy if exists "operations_select_investor_visible" on public.operations;

drop policy if exists "operation_assets_manage_admin" on public.operation_assets;
drop policy if exists "operation_assets_select_investor" on public.operation_assets;

drop policy if exists "operation_expenses_manage_admin" on public.operation_expenses;
drop policy if exists "operation_expenses_select_investor" on public.operation_expenses;

drop policy if exists "snapshots_manage_admin" on public.operation_balance_snapshots;
drop policy if exists "snapshots_select_own" on public.operation_balance_snapshots;

drop policy if exists "allocations_manage_admin" on public.profit_allocations;
drop policy if exists "allocations_select_own" on public.profit_allocations;

drop policy if exists "ledger_manage_admin" on public.investor_asset_ledger;
drop policy if exists "ledger_select_own" on public.investor_asset_ledger;

drop policy if exists "withdrawals_manage_admin" on public.withdrawal_requests;
drop policy if exists "withdrawals_select_own" on public.withdrawal_requests;
drop policy if exists "withdrawals_insert_own" on public.withdrawal_requests;

-- Profiles: admins see all; investors see only themselves
create policy "profiles_select_all_admin" on public.profiles
  for select using (
    exists (select 1 from public.profiles p where p.id = auth.uid() and p.role = 'admin')
  );
create policy "profiles_select_self" on public.profiles
  for select using (auth.uid() = id);
create policy "profiles_insert_self" on public.profiles
  for insert with check (auth.uid() = id);
create policy "profiles_update_self" on public.profiles
  for update using (auth.uid() = id)
  with check (auth.uid() = id);

-- Assets: everyone reads active; admins manage all
create policy "assets_select_active" on public.assets
  for select using (is_active = true);
create policy "assets_manage_admin" on public.assets
  for all using (
    exists (select 1 from public.profiles p where p.id = auth.uid() and p.role = 'admin')
  );

-- Operations: admins manage; investors read operations tied to their snapshots/allocations
create policy "operations_manage_admin" on public.operations
  for all using (
    exists (select 1 from public.profiles p where p.id = auth.uid() and p.role = 'admin')
  );
create policy "operations_select_investor_visible" on public.operations
  for select using (
    exists (
      select 1 from public.operation_balance_snapshots s
      where s.operation_id = operations.id and s.investor_id = auth.uid()
    )
    or exists (
      select 1 from public.profit_allocations a
      where a.operation_id = operations.id and a.investor_id = auth.uid()
    )
  );

-- Operation assets/expenses: admins manage; investors read via operation visibility
create policy "operation_assets_manage_admin" on public.operation_assets
  for all using (
    exists (select 1 from public.profiles p where p.id = auth.uid() and p.role = 'admin')
  );
create policy "operation_assets_select_investor" on public.operation_assets
  for select using (
    exists (
      select 1 from public.operation_balance_snapshots s
      where s.operation_id = operation_assets.operation_id and s.investor_id = auth.uid()
    )
  );

create policy "operation_expenses_manage_admin" on public.operation_expenses
  for all using (
    exists (select 1 from public.profiles p where p.id = auth.uid() and p.role = 'admin')
  );
create policy "operation_expenses_select_investor" on public.operation_expenses
  for select using (
    exists (
      select 1 from public.operation_balance_snapshots s
      where s.operation_id = operation_expenses.operation_id and s.investor_id = auth.uid()
    )
  );

-- Snapshots & allocations: admins manage; investors read own
create policy "snapshots_manage_admin" on public.operation_balance_snapshots
  for all using (
    exists (select 1 from public.profiles p where p.id = auth.uid() and p.role = 'admin')
  );
create policy "snapshots_select_own" on public.operation_balance_snapshots
  for select using (investor_id = auth.uid());

create policy "allocations_manage_admin" on public.profit_allocations
  for all using (
    exists (select 1 from public.profiles p where p.id = auth.uid() and p.role = 'admin')
  );
create policy "allocations_select_own" on public.profit_allocations
  for select using (investor_id = auth.uid());

-- Ledger: admins manage; investors read own
create policy "ledger_manage_admin" on public.investor_asset_ledger
  for all using (
    exists (select 1 from public.profiles p where p.id = auth.uid() and p.role = 'admin')
  );
create policy "ledger_select_own" on public.investor_asset_ledger
  for select using (investor_id = auth.uid());

-- Withdrawals: admins manage; investors read own + insert own
create policy "withdrawals_manage_admin" on public.withdrawal_requests
  for all using (
    exists (select 1 from public.profiles p where p.id = auth.uid() and p.role = 'admin')
  );
create policy "withdrawals_select_own" on public.withdrawal_requests
  for select using (investor_id = auth.uid());
create policy "withdrawals_insert_own" on public.withdrawal_requests
  for insert with check (investor_id = auth.uid());

-- ---------------------------------------------------------------------------
-- 4. RPC functions
--    Drop first so the migration can be re-run cleanly if signatures change.
-- ---------------------------------------------------------------------------

drop function if exists public.submit_withdrawal_request(text, numeric, text, text);
drop function if exists public.start_operation(uuid);
drop function if exists public.close_operation(uuid, numeric);
drop function if exists public.approve_operation_profits(uuid);

-- Submit a withdrawal request and reserve the amount
create or replace function public.submit_withdrawal_request(
  p_asset_code text,
  p_amount numeric,
  p_request_type text,
  p_investor_note text
)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  v_investor_id uuid := auth.uid();
begin
  insert into public.withdrawal_requests (
    investor_id, asset_code, amount, request_type, status, investor_note, created_at
  )
  values (
    v_investor_id, p_asset_code, p_amount, p_request_type, 'pending',
    p_investor_note, now()
  );
end;
$$;

-- Start an operation: snapshot current investor balances for the eligible asset
create or replace function public.start_operation(
  p_operation_id uuid
)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  v_asset_code text;
begin
  select asset_code into v_asset_code
  from public.operation_assets
  where operation_id = p_operation_id;

  update public.operations
  set status = 'active', started_at = now()
  where id = p_operation_id;

  insert into public.operation_balance_snapshots (
    operation_id, investor_id, asset_code, balance_category, balance_amount, snapshot_type
  )
  select
    p_operation_id,
    l.investor_id,
    l.asset_code,
    l.balance_category,
    sum(
      case when l.direction = 'increase' then l.amount else -l.amount end
    ) as balance_amount,
    'start'
  from public.investor_asset_ledger l
  where l.asset_code = v_asset_code
  group by l.investor_id, l.asset_code, l.balance_category;
end;
$$;

-- Close an operation: record gross profit/loss USD
create or replace function public.close_operation(
  p_operation_id uuid,
  p_gross_profit_usd numeric
)
returns void
language plpgsql
security definer
set search_path = public
as $$
begin
  update public.operations
  set status = 'closed', closed_at = now(), gross_profit_usd = p_gross_profit_usd
  where id = p_operation_id;
end;
$$;

-- Approve profit/loss allocations: post to investor ledger as profit entries
create or replace function public.approve_operation_profits(
  p_operation_id uuid
)
returns void
language plpgsql
security definer
set search_path = public
as $$
begin
  update public.profit_allocations
  set approved = true
  where operation_id = p_operation_id and approved = false;

  insert into public.investor_asset_ledger (
    investor_id, asset_code, amount, entry_type, direction, balance_category, description, created_at
  )
  select
    a.investor_id,
    a.eligible_asset_code,
    abs(a.profit_usd)::numeric,
    'profit_allocation',
    case when a.profit_usd >= 0 then 'increase' else 'decrease' end,
    'profit',
    format('Operation #%s profit allocation', (
      select operation_number from public.operations where id = p_operation_id
    )),
    now()
  from public.profit_allocations a
  where a.operation_id = p_operation_id and a.approved;
end;
$$;

-- ---------------------------------------------------------------------------
-- 5. Note: assets table already exists with its own data and constraints.
-- Do not force seed data here. Check existing assets in your Supabase project.
-- ---------------------------------------------------------------------------
