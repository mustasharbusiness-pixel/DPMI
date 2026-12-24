-- ============================================================================
-- DMEX — Deposit Requests
-- Run this in the Supabase SQL Editor.
-- ============================================================================

create table if not exists public.deposit_requests (
  id uuid primary key default gen_random_uuid(),
  investor_id uuid not null references public.profiles(id) on delete cascade,
  asset_code text not null references public.assets(code),
  amount numeric not null check (amount > 0),
  reference text not null,
  status text not null default 'pending'
    check (status in ('pending','approved','rejected','completed','cancelled')),
  admin_note text,
  created_at timestamptz not null default now(),
  processed_at timestamptz
);

create index if not exists idx_deposit_requests_investor_id
  on public.deposit_requests(investor_id, created_at desc);
create index if not exists idx_deposit_requests_status
  on public.deposit_requests(status);

alter table public.deposit_requests enable row level security;

-- Drop existing policies so migration can be re-run cleanly
drop policy if exists "deposits_manage_admin" on public.deposit_requests;
drop policy if exists "deposits_select_own" on public.deposit_requests;
drop policy if exists "deposits_insert_own" on public.deposit_requests;

-- Admins manage all; investors read and insert their own
create policy "deposits_manage_admin" on public.deposit_requests
  for all using (
    exists (select 1 from public.profiles p where p.id = auth.uid() and p.role = 'admin')
  );
create policy "deposits_select_own" on public.deposit_requests
  for select using (investor_id = auth.uid());
create policy "deposits_insert_own" on public.deposit_requests
  for insert with check (investor_id = auth.uid());

drop function if exists public.approve_deposit_request(uuid);
drop function if exists public.reject_deposit_request(uuid, text);

-- Approve a deposit: credit investor ledger as capital increase
create or replace function public.approve_deposit_request(
  p_deposit_id uuid
)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  v_investor_id uuid;
  v_asset_code text;
  v_amount numeric;
begin
  select investor_id, asset_code, amount
  into v_investor_id, v_asset_code, v_amount
  from public.deposit_requests
  where id = p_deposit_id
  for update;

  if v_investor_id is null then
    raise exception 'Deposit request not found';
  end if;

  update public.deposit_requests
  set status = 'approved', processed_at = now()
  where id = p_deposit_id;

  insert into public.investor_asset_ledger (
    investor_id, asset_code, amount, entry_type, direction, balance_category,
    description, created_at
  )
  values (
    v_investor_id, v_asset_code, v_amount, 'deposit', 'increase', 'capital',
    format('Deposit approved (reference: %s)', (
      select reference from public.deposit_requests where id = p_deposit_id
    )),
    now()
  );
end;
$$;

-- Reject a deposit
create or replace function public.reject_deposit_request(
  p_deposit_id uuid,
  p_admin_note text
)
returns void
language plpgsql
security definer
set search_path = public
as $$
begin
  update public.deposit_requests
  set status = 'rejected', admin_note = p_admin_note, processed_at = now()
  where id = p_deposit_id;
end;
$$;
