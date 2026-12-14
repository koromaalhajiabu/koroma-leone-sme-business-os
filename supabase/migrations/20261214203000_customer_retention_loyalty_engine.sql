-- Koroma Leone Tech — Customer Retention & Loyalty Centre
-- Extends the existing customer and loyalty ledger; no duplicate customers or balances.

create table if not exists public.customer_loyalty_settings (
  business_id uuid primary key references public.businesses(id) on delete cascade,
  is_enabled boolean not null default false,
  earn_amount numeric(14,2) not null default 100 check (earn_amount > 0),
  points_per_earn integer not null default 1 check (points_per_earn > 0),
  created_by uuid references auth.users(id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists public.customer_loyalty_rewards (
  id uuid primary key default gen_random_uuid(),
  business_id uuid not null references public.businesses(id) on delete cascade,
  name text not null check (length(trim(name)) between 2 and 100),
  description text not null default '',
  points_required integer not null check (points_required > 0),
  reward_value numeric(14,2) not null default 0 check (reward_value >= 0),
  is_active boolean not null default true,
  created_by uuid references auth.users(id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (business_id,id)
);

create table if not exists public.customer_followups (
  id uuid primary key default gen_random_uuid(),
  business_id uuid not null references public.businesses(id) on delete cascade,
  customer_id uuid not null,
  follow_up_on date not null,
  reason text not null check (length(trim(reason)) between 2 and 160),
  note text not null default '',
  status text not null default 'open' check (status in ('open','completed','cancelled')),
  created_by uuid references auth.users(id) on delete set null,
  completed_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  foreign key (customer_id,business_id)
    references public.customers(id,business_id) on delete cascade
);

create index if not exists customer_followups_business_due_idx
  on public.customer_followups (business_id,status,follow_up_on);
create index if not exists customer_loyalty_rewards_business_active_idx
  on public.customer_loyalty_rewards (business_id,is_active,points_required);

create unique index if not exists customer_loyalty_ledger_sale_award_uidx
  on public.customer_loyalty_ledger (business_id,source_reference)
  where entry_type='earned' and source_reference like 'sale:%';

alter table public.customer_loyalty_settings enable row level security;
alter table public.customer_loyalty_rewards enable row level security;
alter table public.customer_followups enable row level security;

drop policy if exists customer_loyalty_settings_member_read on public.customer_loyalty_settings;
create policy customer_loyalty_settings_member_read
  on public.customer_loyalty_settings for select to authenticated
  using (public.is_business_member(business_id));

drop policy if exists customer_loyalty_settings_manager_write on public.customer_loyalty_settings;
create policy customer_loyalty_settings_manager_write
  on public.customer_loyalty_settings for all to authenticated
  using (public.has_business_role(business_id,array['owner'::public.business_role,'admin'::public.business_role,'manager'::public.business_role]))
  with check (public.has_business_role(business_id,array['owner'::public.business_role,'admin'::public.business_role,'manager'::public.business_role]));

drop policy if exists customer_loyalty_rewards_member_read on public.customer_loyalty_rewards;
create policy customer_loyalty_rewards_member_read
  on public.customer_loyalty_rewards for select to authenticated
  using (public.is_business_member(business_id));

drop policy if exists customer_loyalty_rewards_manager_write on public.customer_loyalty_rewards;
create policy customer_loyalty_rewards_manager_write
  on public.customer_loyalty_rewards for all to authenticated
  using (public.has_business_role(business_id,array['owner'::public.business_role,'admin'::public.business_role,'manager'::public.business_role]))
  with check (public.has_business_role(business_id,array['owner'::public.business_role,'admin'::public.business_role,'manager'::public.business_role]));

drop policy if exists customer_followups_member_read on public.customer_followups;
create policy customer_followups_member_read
  on public.customer_followups for select to authenticated
  using (public.is_business_member(business_id));

drop policy if exists customer_followups_staff_write on public.customer_followups;
create policy customer_followups_staff_write
  on public.customer_followups for all to authenticated
  using (public.has_business_role(business_id,array['owner'::public.business_role,'admin'::public.business_role,'manager'::public.business_role,'cashier'::public.business_role]))
  with check (
    public.has_business_role(business_id,array['owner'::public.business_role,'admin'::public.business_role,'manager'::public.business_role,'cashier'::public.business_role])
    and exists (
      select 1 from public.customers c
      where c.id=customer_followups.customer_id
        and c.business_id=customer_followups.business_id
        and c.deleted_at is null
    )
  );

grant select,insert,update,delete on public.customer_loyalty_settings to authenticated;
grant select,insert,update,delete on public.customer_loyalty_rewards to authenticated;
grant select,insert,update,delete on public.customer_followups to authenticated;
revoke all on public.customer_loyalty_settings,public.customer_loyalty_rewards,public.customer_followups from anon;

create or replace function public.apply_customer_loyalty_ledger_entry()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_balance bigint;
  v_lifetime bigint;
begin
  if auth.uid() is null then
    raise exception 'Authentication required' using errcode='42501';
  end if;
  if not public.has_business_role(
    new.business_id,
    array['owner'::public.business_role,'admin'::public.business_role,'manager'::public.business_role,'cashier'::public.business_role]
  ) then
    raise exception 'Not authorised to change loyalty points for this workspace' using errcode='42501';
  end if;
  insert into public.customer_loyalty_accounts
    (business_id,customer_id,points_balance,lifetime_points,updated_at)
  values
    (new.business_id,new.customer_id,0,0,now())
  on conflict (business_id,customer_id) do nothing;
  update public.customer_loyalty_accounts
  set points_balance=points_balance+new.points_delta,
      lifetime_points=lifetime_points+case when new.entry_type='earned' and new.points_delta>0 then new.points_delta else 0 end,
      updated_at=now()
  where business_id=new.business_id and customer_id=new.customer_id
  returning points_balance,lifetime_points into v_balance,v_lifetime;
  update public.customer_loyalty_accounts
  set tier=case
    when v_balance>=1000 then 'gold'
    when v_balance>=500 then 'silver'
    when v_balance>=100 then 'bronze'
    else 'standard'
  end
  where business_id=new.business_id and customer_id=new.customer_id;
  return new;
end;
$$;

create or replace function public.apply_customer_loyalty_points(
  p_business_id uuid,
  p_customer_id uuid,
  p_points_delta bigint,
  p_entry_type text,
  p_note text default null,
  p_source_reference text default null
)
returns public.customer_loyalty_accounts
language plpgsql
security invoker
set search_path = ''
as $$
declare
  v_account public.customer_loyalty_accounts;
begin
  if auth.uid() is null then raise exception 'Authentication required' using errcode='42501'; end if;
  if p_points_delta=0 then raise exception 'Points change must not be zero'; end if;
  if p_entry_type not in ('earned','redeemed','adjustment','expired') then raise exception 'Invalid loyalty entry type'; end if;
  if p_entry_type='earned' and p_points_delta<0 then raise exception 'Earned points must be positive'; end if;
  if p_entry_type in ('redeemed','expired') and p_points_delta>0 then raise exception 'Redeemed or expired points must be negative'; end if;
  if p_entry_type='adjustment' and not public.has_business_role(
    p_business_id,array['owner'::public.business_role,'admin'::public.business_role,'manager'::public.business_role]
  ) then raise exception 'Only an owner, admin or manager can adjust points' using errcode='42501'; end if;
  if not public.has_business_role(
    p_business_id,array['owner'::public.business_role,'admin'::public.business_role,'manager'::public.business_role,'cashier'::public.business_role]
  ) then raise exception 'Not authorised for this workspace' using errcode='42501'; end if;
  if not exists (
    select 1 from public.customers c
    where c.id=p_customer_id and c.business_id=p_business_id and c.deleted_at is null
  ) then raise exception 'Customer was not found in this workspace'; end if;
  insert into public.customer_loyalty_accounts(business_id,customer_id)
  values(p_business_id,p_customer_id)
  on conflict(business_id,customer_id) do nothing;
  select * into v_account from public.customer_loyalty_accounts
  where business_id=p_business_id and customer_id=p_customer_id for update;
  if v_account.points_balance+p_points_delta<0 then raise exception 'Insufficient loyalty points'; end if;
  insert into public.customer_loyalty_ledger
    (business_id,customer_id,points_delta,entry_type,source_reference,note,created_by)
  values(p_business_id,p_customer_id,p_points_delta,p_entry_type,p_source_reference,p_note,auth.uid());
  select * into v_account from public.customer_loyalty_accounts
  where business_id=p_business_id and customer_id=p_customer_id;
  return v_account;
end;
$$;

revoke all on function public.apply_customer_loyalty_points(uuid,uuid,bigint,text,text,text) from public,anon;
grant execute on function public.apply_customer_loyalty_points(uuid,uuid,bigint,text,text,text) to authenticated;

create or replace function public.award_customer_loyalty_points_from_sale()
returns trigger
language plpgsql
security invoker
set search_path = ''
as $$
declare
  v_earn_amount numeric;
  v_points_per_earn integer;
  v_points integer;
begin
  if auth.uid() is null
    or new.status::text<>'posted'
    or new.customer_id is null
    or not public.has_business_role(
      new.business_id,array['owner'::public.business_role,'admin'::public.business_role,'manager'::public.business_role,'cashier'::public.business_role]
    )
  then return new; end if;
  select earn_amount,points_per_earn into v_earn_amount,v_points_per_earn
  from public.customer_loyalty_settings
  where business_id=new.business_id and is_enabled=true;
  if not found or v_earn_amount is null or v_earn_amount<=0 then return new; end if;
  if not exists (
    select 1 from public.customers c
    where c.id=new.customer_id and c.business_id=new.business_id and c.deleted_at is null
  ) then return new; end if;
  v_points := floor(greatest(coalesce(new.total,0),0)/v_earn_amount)::integer*v_points_per_earn;
  if v_points<=0 then return new; end if;
  insert into public.customer_loyalty_ledger
    (business_id,customer_id,points_delta,entry_type,source_reference,note,created_by)
  values
    (new.business_id,new.customer_id,v_points,'earned','sale:'||new.id::text,
     'Automatic points from sale '||coalesce(new.reference,new.id::text),auth.uid())
  on conflict (business_id,source_reference)
    where entry_type='earned' and source_reference like 'sale:%'
  do nothing;
  return new;
end;
$;

revoke all on function public.award_customer_loyalty_points_from_sale() from public,anon,authenticated;

drop trigger if exists trg_award_customer_loyalty_from_sale on public.sales;
create trigger trg_award_customer_loyalty_from_sale
  after insert or update of status,customer_id,total,business_id on public.sales
  for each row execute function public.award_customer_loyalty_points_from_sale();

create or replace function public.backfill_customer_loyalty_points(p_business_id uuid)
returns integer
language plpgsql
security invoker
set search_path = ''
as $$
declare
  v_earn_amount numeric;
  v_points_per_earn integer;
  v_rows integer:=0;
begin
  if auth.uid() is null or not public.has_business_role(
    p_business_id,array['owner'::public.business_role,'admin'::public.business_role,'manager'::public.business_role]
  ) then raise exception 'Not authorised to backfill loyalty points' using errcode='42501'; end if;
  select earn_amount,points_per_earn into v_earn_amount,v_points_per_earn
  from public.customer_loyalty_settings
  where business_id=p_business_id and is_enabled=true;
  if not found then raise exception 'Enable the loyalty programme before backfilling past sales'; end if;
  insert into public.customer_loyalty_ledger
    (business_id,customer_id,points_delta,entry_type,source_reference,note,created_by)
  select s.business_id,s.customer_id,
    floor(greatest(coalesce(s.total,0),0)/v_earn_amount)::integer*v_points_per_earn,
    'earned','sale:'||s.id::text,
    'Points from previous sale '||coalesce(s.reference,s.id::text),auth.uid()
  from public.sales s
  join public.customers c on c.id=s.customer_id and c.business_id=s.business_id and c.deleted_at is null
  where s.business_id=p_business_id and s.status::text='posted'
    and s.customer_id is not null and s.total>=v_earn_amount
  on conflict (business_id,source_reference)
    where entry_type='earned' and source_reference like 'sale:%'
  do nothing;
  get diagnostics v_rows=row_count;
  return v_rows;
end;
$$;
revoke all on function public.backfill_customer_loyalty_points(uuid) from public,anon;
grant execute on function public.backfill_customer_loyalty_points(uuid) to authenticated;

comment on table public.customer_loyalty_settings is 'Workspace-scoped customer loyalty earning configuration. Disabled until explicitly enabled by an authorised manager.';
comment on table public.customer_loyalty_rewards is 'Workspace-scoped rewards redeemable against the existing customer loyalty points ledger.';
comment on table public.customer_followups is 'Workspace-scoped manual customer reactivation and follow-up tasks. No messages are sent automatically.';
notify pgrst,'reload schema';
