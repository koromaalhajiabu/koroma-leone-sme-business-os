-- Business master-record recycle bin.
-- DELETE on products, customers and suppliers is intercepted and converted to a
-- 30-day soft delete. Parent rows remain present, so their dependent records do not cascade.
-- School learners, employees, finance records and transactional records are deliberately excluded.

begin;

create schema if not exists app_private;

alter table public.products add column if not exists deleted_at timestamptz;
alter table public.customers add column if not exists deleted_at timestamptz;
alter table public.suppliers add column if not exists deleted_at timestamptz;

create index if not exists products_business_deleted_at_idx
  on public.products(business_id, deleted_at);
create index if not exists customers_business_deleted_at_idx
  on public.customers(business_id, deleted_at);
create index if not exists suppliers_business_deleted_at_idx
  on public.suppliers(business_id, deleted_at);

create table if not exists app_private.business_record_recycle_bin (
  id uuid primary key default gen_random_uuid(),
  business_id uuid not null references public.businesses(id) on delete cascade,
  record_table text not null check (record_table in ('products','customers','suppliers')),
  record_id uuid not null,
  deleted_by uuid null references auth.users(id) on delete set null,
  deleted_at timestamptz not null default now(),
  expires_at timestamptz not null default (now() + interval '30 days'),
  restored_at timestamptz null,
  restored_by uuid null references auth.users(id) on delete set null,
  constraint business_record_recycle_bin_expiry_check check (expires_at > deleted_at)
);

create unique index if not exists business_record_recycle_bin_active_record_idx
  on app_private.business_record_recycle_bin(business_id,record_table,record_id)
  where restored_at is null;
create index if not exists business_record_recycle_bin_business_deleted_idx
  on app_private.business_record_recycle_bin(business_id,deleted_at desc);

alter table app_private.business_record_recycle_bin enable row level security;
revoke all on app_private.business_record_recycle_bin from public, anon;
grant usage on schema app_private to authenticated;
grant select on app_private.business_record_recycle_bin to authenticated;

drop policy if exists business_record_recycle_bin_management_read
  on app_private.business_record_recycle_bin;
create policy business_record_recycle_bin_management_read
  on app_private.business_record_recycle_bin
  for select to authenticated
  using (
    public.has_business_role(
      business_id,
      array['owner','admin','manager']::public.business_role[]
    )
  );

drop policy if exists products_member_read on public.products;
create policy products_member_read on public.products
  for select to authenticated
  using (public.is_business_member(business_id) and deleted_at is null);

drop policy if exists products_admin_write on public.products;
create policy products_admin_write on public.products
  for all to authenticated
  using (
    public.has_business_role(
      business_id,
      array['owner','admin','manager','storekeeper']::public.business_role[]
    )
    and deleted_at is null
  )
  with check (
    public.has_business_role(
      business_id,
      array['owner','admin','manager','storekeeper']::public.business_role[]
    )
    and deleted_at is null
  );

drop policy if exists customers_member_read on public.customers;
create policy customers_member_read on public.customers
  for select to authenticated
  using (public.is_business_member(business_id) and deleted_at is null);

drop policy if exists customers_staff_write on public.customers;
create policy customers_staff_write on public.customers
  for all to authenticated
  using (
    public.has_business_role(
      business_id,
      array['owner','admin','manager','cashier']::public.business_role[]
    )
    and deleted_at is null
  )
  with check (
    public.has_business_role(
      business_id,
      array['owner','admin','manager','cashier']::public.business_role[]
    )
    and deleted_at is null
  );

drop policy if exists suppliers_member_read on public.suppliers;
create policy suppliers_member_read on public.suppliers
  for select to authenticated
  using (public.is_business_member(business_id) and deleted_at is null);

drop policy if exists suppliers_staff_write on public.suppliers;
create policy suppliers_staff_write on public.suppliers
  for all to authenticated
  using (
    public.has_business_role(
      business_id,
      array['owner','admin','manager','storekeeper','accountant']::public.business_role[]
    )
    and deleted_at is null
  )
  with check (
    public.has_business_role(
      business_id,
      array['owner','admin','manager','storekeeper','accountant']::public.business_role[]
    )
    and deleted_at is null
  );

create or replace function app_private.capture_business_master_soft_delete()
returns trigger
language plpgsql
security definer
set search_path = ''
as $function$
declare
  v_deleted_at timestamptz := clock_timestamp();
  v_bin_id uuid;
  v_rows integer;
begin
  if tg_table_schema <> 'public'
    or tg_table_name not in ('products','customers','suppliers') then
    raise exception 'Unsupported recycle-bin source table';
  end if;

  if old.deleted_at is not null then
    return null;
  end if;

  insert into app_private.business_record_recycle_bin(
    business_id,record_table,record_id,deleted_by,deleted_at,expires_at
  )
  values (
    old.business_id,tg_table_name,old.id,auth.uid(),v_deleted_at,v_deleted_at + interval '30 days'
  )
  returning id into v_bin_id;

  execute format(
    'update public.%I set deleted_at = $1, updated_at = $1 where id = $2 and business_id = $3 and deleted_at is null',
    tg_table_name
  )
  using v_deleted_at,old.id,old.business_id;

  get diagnostics v_rows = row_count;
  if v_rows <> 1 then
    raise exception 'The record could not be moved to the recycle bin';
  end if;

  insert into public.audit_logs(
    business_id,actor_user_id,action,entity_table,entity_id,details
  )
  values (
    old.business_id,
    auth.uid(),
    'record_sent_to_recycle_bin',
    tg_table_name,
    old.id::text,
    jsonb_build_object(
      'recycle_bin_id',v_bin_id,
      'expires_at',v_deleted_at + interval '30 days',
      'operation','soft_delete'
    )
  );

  return null;
end;
$function$;

revoke all on function app_private.capture_business_master_soft_delete() from public,anon,authenticated;

drop trigger if exists products_recycle_bin_before_delete on public.products;
create trigger products_recycle_bin_before_delete
  before delete on public.products
  for each row execute function app_private.capture_business_master_soft_delete();

drop trigger if exists customers_recycle_bin_before_delete on public.customers;
create trigger customers_recycle_bin_before_delete
  before delete on public.customers
  for each row execute function app_private.capture_business_master_soft_delete();

drop trigger if exists suppliers_recycle_bin_before_delete on public.suppliers;
create trigger suppliers_recycle_bin_before_delete
  before delete on public.suppliers
  for each row execute function app_private.capture_business_master_soft_delete();

create or replace function public.list_recoverable_business_records(p_business_id uuid,p_limit integer default 100)
returns table (
  bin_id uuid,
  business_id uuid,
  record_table text,
  record_id uuid,
  deleted_at timestamptz,
  expires_at timestamptz,
  deleted_by uuid,
  is_expired boolean
)
language plpgsql
stable
security invoker
set search_path = ''
as $function$
begin
  if auth.uid() is null then
    raise exception 'Sign in required';
  end if;
  if p_business_id is null or not public.has_business_role(
    p_business_id,array['owner','admin','manager']::public.business_role[]
  ) then
    raise exception 'Recycle-bin access is restricted to workspace owners, administrators and managers';
  end if;

  return query
  select b.id,b.business_id,b.record_table,b.record_id,b.deleted_at,b.expires_at,
         b.deleted_by,(b.expires_at <= now()) as is_expired
  from app_private.business_record_recycle_bin b
  where b.business_id = p_business_id and b.restored_at is null
  order by b.deleted_at desc
  limit greatest(1,least(coalesce(p_limit,100),200));
end;
$function$;

create or replace function app_private.restore_business_master_record(p_bin_id uuid)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $function$
declare
  v_bin app_private.business_record_recycle_bin%rowtype;
  v_deleted_at timestamptz;
  v_rows integer;
begin
  if auth.uid() is null then
    raise exception 'Sign in required';
  end if;

  select * into v_bin
  from app_private.business_record_recycle_bin
  where id = p_bin_id
  for update;

  if not found then
    raise exception 'Recycle-bin entry not found';
  end if;
  if not public.has_business_role(
    v_bin.business_id,array['owner','admin','manager']::public.business_role[]
  ) then
    raise exception 'Restore access is restricted to workspace owners, administrators and managers';
  end if;
  if v_bin.restored_at is not null then
    raise exception 'This record has already been restored';
  end if;
  if v_bin.expires_at <= now() then
    raise exception 'The 30-day restore window has expired';
  end if;
  if v_bin.record_table not in ('products','customers','suppliers') then
    raise exception 'Unsupported record type';
  end if;

  execute format(
    'select deleted_at from public.%I where id = $1 and business_id = $2',
    v_bin.record_table
  )
  into v_deleted_at
  using v_bin.record_id,v_bin.business_id;

  if not found then
    raise exception 'The original record is no longer present; it cannot be restored by this recycle-bin entry';
  end if;
  if v_deleted_at is null then
    raise exception 'The original record is already active';
  end if;

  execute format(
    'update public.%I set deleted_at = null, updated_at = now() where id = $1 and business_id = $2 and deleted_at is not null',
    v_bin.record_table
  )
  using v_bin.record_id,v_bin.business_id;

  get diagnostics v_rows = row_count;
  if v_rows <> 1 then
    raise exception 'The original record could not be restored';
  end if;

  update app_private.business_record_recycle_bin
    set restored_at = now(),restored_by = auth.uid()
    where id = v_bin.id and restored_at is null;

  insert into public.audit_logs(
    business_id,actor_user_id,action,entity_table,entity_id,details
  )
  values (
    v_bin.business_id,auth.uid(),'record_restored_from_recycle_bin',
    v_bin.record_table,v_bin.record_id::text,
    jsonb_build_object('recycle_bin_id',v_bin.id,'operation','restore')
  );

  return jsonb_build_object(
    'restored',true,
    'record_table',v_bin.record_table,
    'record_id',v_bin.record_id,
    'business_id',v_bin.business_id
  );
end;
$function$;

revoke all on function app_private.restore_business_master_record(uuid) from public,anon;
grant execute on function app_private.restore_business_master_record(uuid) to authenticated;

create or replace function public.restore_business_record(p_bin_id uuid)
returns jsonb
language sql
security invoker
set search_path = ''
as $function$
  select app_private.restore_business_master_record(p_bin_id);
$function$;

revoke all on function public.list_recoverable_business_records(uuid,integer) from public,anon;
revoke all on function public.restore_business_record(uuid) from public,anon;
grant execute on function public.list_recoverable_business_records(uuid,integer) to authenticated;
grant execute on function public.restore_business_record(uuid) to authenticated;

comment on table app_private.business_record_recycle_bin is
  'Private 30-day recovery index for products, customers and suppliers. Master rows are soft-deleted in place so dependent rows do not cascade. Expired entries remain as a restricted audit reference and are not automatically purged.';

commit;
