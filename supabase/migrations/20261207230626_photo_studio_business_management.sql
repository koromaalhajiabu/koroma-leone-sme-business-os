begin;

-- Add the module catalogue entry without enabling it for unrelated businesses.
insert into public.business_industry_modules (business_id, module_key, is_enabled)
select b.id, 'photo_studio', false
from public.businesses b
on conflict (business_id, module_key) do nothing;

create or replace function public.seed_photo_studio_module()
returns trigger
language plpgsql
security definer
set search_path = public
as $function$
begin
  insert into public.business_industry_modules (business_id, module_key, is_enabled)
  values (new.id, 'photo_studio', false)
  on conflict (business_id, module_key) do nothing;
  return new;
end;
$function$;

drop trigger if exists business_photo_studio_module_seed on public.businesses;
create trigger business_photo_studio_module_seed
after insert on public.businesses
for each row execute function public.seed_photo_studio_module();

create table if not exists public.photo_studio_packages (
  id uuid primary key default gen_random_uuid(),
  business_id uuid not null references public.businesses(id) on delete cascade,
  name text not null check (length(btrim(name)) between 2 and 100),
  session_type text not null default 'Portrait',
  description text,
  duration_minutes integer not null default 60 check (duration_minutes between 15 and 1440),
  price numeric(14,2) not null default 0 check (price >= 0),
  deliverables text[] not null default '{}',
  is_active boolean not null default true,
  sort_order integer not null default 0,
  created_by uuid references auth.users(id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (id, business_id),
  unique (business_id, name)
);

create table if not exists public.photo_studio_bookings (
  id uuid primary key default gen_random_uuid(),
  business_id uuid not null references public.businesses(id) on delete cascade,
  booking_reference text not null,
  client_name text not null check (length(btrim(client_name)) between 2 and 160),
  client_phone text,
  client_email text,
  session_type text not null default 'Portrait',
  package_id uuid,
  package_name_snapshot text,
  booking_status text not null default 'confirmed'
    check (booking_status in ('inquiry','confirmed','completed','cancelled','no_show')),
  shoot_status text not null default 'scheduled'
    check (shoot_status in ('unscheduled','scheduled','photographed','editing','client_review','approved','delivered')),
  shoot_date date,
  shoot_time time,
  shoot_location text,
  photographer_name text,
  quoted_total numeric(14,2) not null default 0 check (quoted_total >= 0),
  discount_amount numeric(14,2) not null default 0 check (discount_amount >= 0 and discount_amount <= quoted_total),
  deposit_required numeric(14,2) not null default 0 check (deposit_required >= 0 and deposit_required <= quoted_total),
  notes text,
  internal_notes text,
  created_by uuid references auth.users(id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (id, business_id),
  unique (business_id, booking_reference),
  constraint photo_studio_booking_package_business_fk
    foreign key (package_id, business_id)
    references public.photo_studio_packages(id, business_id)
);

create table if not exists public.photo_studio_payments (
  id uuid primary key default gen_random_uuid(),
  business_id uuid not null references public.businesses(id) on delete cascade,
  booking_id uuid not null,
  receipt_number text not null,
  idempotency_key text,
  amount numeric(14,2) not null check (amount > 0),
  payment_method text not null
    check (payment_method in ('cash','mobile_money','bank_transfer','card','other')),
  transaction_reference text,
  notes text,
  paid_at timestamptz not null default now(),
  received_by uuid references auth.users(id) on delete set null,
  created_at timestamptz not null default now(),
  unique (business_id, receipt_number),
  unique (business_id, idempotency_key),
  constraint photo_studio_payment_booking_business_fk
    foreign key (booking_id, business_id)
    references public.photo_studio_bookings(id, business_id)
    on delete cascade
);

create table if not exists public.photo_studio_equipment (
  id uuid primary key default gen_random_uuid(),
  business_id uuid not null references public.businesses(id) on delete cascade,
  asset_tag text,
  equipment_name text not null check (length(btrim(equipment_name)) between 2 and 120),
  equipment_type text not null default 'Camera',
  brand text,
  model text,
  serial_number text,
  condition_status text not null default 'good'
    check (condition_status in ('new','good','fair','needs_repair')),
  availability_status text not null default 'available'
    check (availability_status in ('available','in_use','maintenance','retired')),
  notes text,
  created_by uuid references auth.users(id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (id, business_id),
  unique (business_id, asset_tag)
);

create table if not exists public.photo_studio_gallery_items (
  id uuid primary key default gen_random_uuid(),
  business_id uuid not null references public.businesses(id) on delete cascade,
  booking_id uuid not null,
  storage_path text not null,
  file_name text not null,
  mime_type text not null check (mime_type in ('image/jpeg','image/png','image/webp','image/avif')),
  file_size_bytes bigint not null check (file_size_bytes between 1 and 20971520),
  caption text,
  image_stage text not null default 'proof'
    check (image_stage in ('proof','approved','final')),
  is_favourite boolean not null default false,
  created_by uuid references auth.users(id) on delete set null,
  created_at timestamptz not null default now(),
  unique (business_id, storage_path),
  constraint photo_studio_gallery_booking_business_fk
    foreign key (booking_id, business_id)
    references public.photo_studio_bookings(id, business_id)
    on delete cascade
);

create index if not exists photo_studio_bookings_calendar_idx
  on public.photo_studio_bookings (business_id, shoot_date, shoot_time);
create index if not exists photo_studio_bookings_status_idx
  on public.photo_studio_bookings (business_id, booking_status, shoot_status);
create index if not exists photo_studio_payments_booking_idx
  on public.photo_studio_payments (business_id, booking_id, paid_at desc);
create index if not exists photo_studio_gallery_booking_idx
  on public.photo_studio_gallery_items (business_id, booking_id, created_at desc);
create index if not exists photo_studio_equipment_status_idx
  on public.photo_studio_equipment (business_id, availability_status);

create or replace function public.photo_studio_set_updated_at()
returns trigger
language plpgsql
set search_path = public, pg_temp
as $function$
begin
  new.updated_at := now();
  return new;
end;
$function$;

drop trigger if exists photo_studio_packages_updated_at on public.photo_studio_packages;
create trigger photo_studio_packages_updated_at before update on public.photo_studio_packages
for each row execute function public.photo_studio_set_updated_at();

drop trigger if exists photo_studio_bookings_updated_at on public.photo_studio_bookings;
create trigger photo_studio_bookings_updated_at before update on public.photo_studio_bookings
for each row execute function public.photo_studio_set_updated_at();

drop trigger if exists photo_studio_equipment_updated_at on public.photo_studio_equipment;
create trigger photo_studio_equipment_updated_at before update on public.photo_studio_equipment
for each row execute function public.photo_studio_set_updated_at();

alter table public.photo_studio_packages enable row level security;
alter table public.photo_studio_bookings enable row level security;
alter table public.photo_studio_payments enable row level security;
alter table public.photo_studio_equipment enable row level security;
alter table public.photo_studio_gallery_items enable row level security;

drop policy if exists photo_studio_packages_member_read on public.photo_studio_packages;
create policy photo_studio_packages_member_read on public.photo_studio_packages
for select to authenticated
using (
  public.is_business_member(business_id)
  and exists (select 1 from public.business_industry_modules m
    where m.business_id = photo_studio_packages.business_id
      and m.module_key = 'photo_studio' and m.is_enabled)
);

drop policy if exists photo_studio_packages_manager_write on public.photo_studio_packages;
create policy photo_studio_packages_manager_write on public.photo_studio_packages
for all to authenticated
using (
  public.has_business_role(business_id, array['owner','admin','manager']::public.business_role[])
  and exists (select 1 from public.business_industry_modules m
    where m.business_id = photo_studio_packages.business_id
      and m.module_key = 'photo_studio' and m.is_enabled)
)
with check (
  public.has_business_role(business_id, array['owner','admin','manager']::public.business_role[])
  and exists (select 1 from public.business_industry_modules m
    where m.business_id = photo_studio_packages.business_id
      and m.module_key = 'photo_studio' and m.is_enabled)
);

drop policy if exists photo_studio_bookings_member_read on public.photo_studio_bookings;
create policy photo_studio_bookings_member_read on public.photo_studio_bookings
for select to authenticated
using (
  public.is_business_member(business_id)
  and exists (select 1 from public.business_industry_modules m
    where m.business_id = photo_studio_bookings.business_id
      and m.module_key = 'photo_studio' and m.is_enabled)
);

drop policy if exists photo_studio_bookings_manager_write on public.photo_studio_bookings;
create policy photo_studio_bookings_manager_write on public.photo_studio_bookings
for all to authenticated
using (
  public.has_business_role(business_id, array['owner','admin','manager']::public.business_role[])
  and exists (select 1 from public.business_industry_modules m
    where m.business_id = photo_studio_bookings.business_id
      and m.module_key = 'photo_studio' and m.is_enabled)
)
with check (
  public.has_business_role(business_id, array['owner','admin','manager']::public.business_role[])
  and exists (select 1 from public.business_industry_modules m
    where m.business_id = photo_studio_bookings.business_id
      and m.module_key = 'photo_studio' and m.is_enabled)
);

drop policy if exists photo_studio_payments_member_read on public.photo_studio_payments;
create policy photo_studio_payments_member_read on public.photo_studio_payments
for select to authenticated
using (
  public.is_business_member(business_id)
  and exists (select 1 from public.business_industry_modules m
    where m.business_id = photo_studio_payments.business_id
      and m.module_key = 'photo_studio' and m.is_enabled)
);

drop policy if exists photo_studio_equipment_member_read on public.photo_studio_equipment;
create policy photo_studio_equipment_member_read on public.photo_studio_equipment
for select to authenticated
using (
  public.is_business_member(business_id)
  and exists (select 1 from public.business_industry_modules m
    where m.business_id = photo_studio_equipment.business_id
      and m.module_key = 'photo_studio' and m.is_enabled)
);

drop policy if exists photo_studio_equipment_manager_write on public.photo_studio_equipment;
create policy photo_studio_equipment_manager_write on public.photo_studio_equipment
for all to authenticated
using (
  public.has_business_role(business_id, array['owner','admin','manager']::public.business_role[])
  and exists (select 1 from public.business_industry_modules m
    where m.business_id = photo_studio_equipment.business_id
      and m.module_key = 'photo_studio' and m.is_enabled)
)
with check (
  public.has_business_role(business_id, array['owner','admin','manager']::public.business_role[])
  and exists (select 1 from public.business_industry_modules m
    where m.business_id = photo_studio_equipment.business_id
      and m.module_key = 'photo_studio' and m.is_enabled)
);

drop policy if exists photo_studio_gallery_member_read on public.photo_studio_gallery_items;
create policy photo_studio_gallery_member_read on public.photo_studio_gallery_items
for select to authenticated
using (
  public.is_business_member(business_id)
  and exists (select 1 from public.business_industry_modules m
    where m.business_id = photo_studio_gallery_items.business_id
      and m.module_key = 'photo_studio' and m.is_enabled)
);

drop policy if exists photo_studio_gallery_member_upload on public.photo_studio_gallery_items;
create policy photo_studio_gallery_member_upload on public.photo_studio_gallery_items
for insert to authenticated
with check (
  public.is_business_member(business_id)
  and exists (select 1 from public.business_industry_modules m
    where m.business_id = photo_studio_gallery_items.business_id
      and m.module_key = 'photo_studio' and m.is_enabled)
);

drop policy if exists photo_studio_gallery_manager_update on public.photo_studio_gallery_items;
create policy photo_studio_gallery_manager_update on public.photo_studio_gallery_items
for update to authenticated
using (
  public.has_business_role(business_id, array['owner','admin','manager']::public.business_role[])
)
with check (
  public.has_business_role(business_id, array['owner','admin','manager']::public.business_role[])
);

drop policy if exists photo_studio_gallery_manager_delete on public.photo_studio_gallery_items;
create policy photo_studio_gallery_manager_delete on public.photo_studio_gallery_items
for delete to authenticated
using (
  public.has_business_role(business_id, array['owner','admin','manager']::public.business_role[])
);

grant select, insert, update, delete on public.photo_studio_packages to authenticated;
grant select, insert, update, delete on public.photo_studio_bookings to authenticated;
grant select on public.photo_studio_payments to authenticated;
grant select, insert, update, delete on public.photo_studio_equipment to authenticated;
grant select, insert, update, delete on public.photo_studio_gallery_items to authenticated;
revoke all on public.photo_studio_packages, public.photo_studio_bookings,
  public.photo_studio_payments, public.photo_studio_equipment,
  public.photo_studio_gallery_items from anon;
revoke insert, update, delete on public.photo_studio_payments from authenticated;

create or replace function public.photo_studio_record_payment(
  p_business_id uuid,
  p_booking_id uuid,
  p_amount numeric,
  p_payment_method text,
  p_transaction_reference text default null,
  p_notes text default null,
  p_idempotency_key text default null
)
returns jsonb
language plpgsql
security definer
set search_path = public, pg_temp
as $function$
declare
  v_booking public.photo_studio_bookings%rowtype;
  v_existing public.photo_studio_payments%rowtype;
  v_payment public.photo_studio_payments%rowtype;
  v_paid numeric(14,2);
begin
  if auth.uid() is null then
    raise exception 'Sign in is required to record a studio payment';
  end if;
  if p_business_id is null or p_booking_id is null then
    raise exception 'Select a valid studio booking';
  end if;
  if not public.has_business_role(
    p_business_id, array['owner','admin','manager']::public.business_role[]
  ) then
    raise exception 'Only the studio owner or an authorised manager can record payments';
  end if;
  if not exists (
    select 1 from public.business_industry_modules m
    where m.business_id = p_business_id
      and m.module_key = 'photo_studio' and m.is_enabled
  ) then
    raise exception 'The Photo Studio module is not enabled for this workspace';
  end if;
  if p_amount is null or p_amount <= 0 then
    raise exception 'Enter a payment amount greater than zero';
  end if;
  if p_payment_method not in ('cash','mobile_money','bank_transfer','card','other') then
    raise exception 'Select a valid payment method';
  end if;
  if p_idempotency_key is not null then
    select * into v_existing from public.photo_studio_payments
    where business_id = p_business_id and idempotency_key = p_idempotency_key;
    if found then
      if v_existing.booking_id <> p_booking_id then
        raise exception 'This payment request key has already been used';
      end if;
      return jsonb_build_object(
        'id',v_existing.id,'receipt_number',v_existing.receipt_number,
        'amount',v_existing.amount,'paid_at',v_existing.paid_at,'reused',true
      );
    end if;
  end if;
  select * into v_booking from public.photo_studio_bookings
    where business_id = p_business_id and id = p_booking_id
    for update;
  if not found then
    raise exception 'The selected studio booking could not be found';
  end if;
  if v_booking.booking_status = 'cancelled' then
    raise exception 'Payments cannot be added to a cancelled booking';
  end if;
  select coalesce(sum(amount),0)::numeric(14,2) into v_paid
  from public.photo_studio_payments
  where business_id = p_business_id and booking_id = p_booking_id;
  if v_paid + p_amount > v_booking.quoted_total then
    raise exception 'Payment exceeds the remaining booking balance';
  end if;
  insert into public.photo_studio_payments (
    business_id, booking_id, receipt_number, idempotency_key,
    amount, payment_method, transaction_reference, notes, received_by
  ) values (
    p_business_id, p_booking_id,
    'KLT-PS-' || to_char(now() at time zone 'Africa/Freetown','YYYYMMDD') || '-' ||
      upper(substr(replace(gen_random_uuid()::text,'-',''),1,8)),
    p_idempotency_key, round(p_amount,2), p_payment_method,
    nullif(btrim(p_transaction_reference),''), nullif(btrim(p_notes),''), auth.uid()
  )
  returning * into v_payment;
  return jsonb_build_object(
    'id',v_payment.id,'receipt_number',v_payment.receipt_number,
    'amount',v_payment.amount,'paid_at',v_payment.paid_at,'reused',false
  );
end;
$function$;

revoke all on function public.photo_studio_record_payment(uuid,uuid,numeric,text,text,text,text) from public;
revoke all on function public.photo_studio_record_payment(uuid,uuid,numeric,text,text,text,text) from anon;
grant execute on function public.photo_studio_record_payment(uuid,uuid,numeric,text,text,text,text) to authenticated;

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values (
  'klt-photo-studio',
  'klt-photo-studio',
  false,
  20971520,
  array['image/jpeg','image/png','image/webp','image/avif']::text[]
)
on conflict (id) do update
set name = excluded.name,
    public = false,
    file_size_limit = excluded.file_size_limit,
    allowed_mime_types = excluded.allowed_mime_types;

drop policy if exists photo_studio_storage_member_read on storage.objects;
create policy photo_studio_storage_member_read on storage.objects
for select to authenticated
using (
  bucket_id = 'klt-photo-studio'
  and exists (
    select 1 from public.businesses b
    where b.id::text = (storage.foldername(name))[1]
      and public.is_business_member(b.id)
      and exists (select 1 from public.business_industry_modules m
        where m.business_id = b.id and m.module_key = 'photo_studio' and m.is_enabled)
  )
);

drop policy if exists photo_studio_storage_member_upload on storage.objects;
create policy photo_studio_storage_member_upload on storage.objects
for insert to authenticated
with check (
  bucket_id = 'klt-photo-studio'
  and exists (
    select 1 from public.businesses b
    where b.id::text = (storage.foldername(name))[1]
      and public.is_business_member(b.id)
      and exists (select 1 from public.business_industry_modules m
        where m.business_id = b.id and m.module_key = 'photo_studio' and m.is_enabled)
  )
);

drop policy if exists photo_studio_storage_manager_delete on storage.objects;
create policy photo_studio_storage_manager_delete on storage.objects
for delete to authenticated
using (
  bucket_id = 'klt-photo-studio'
  and exists (
    select 1 from public.businesses b
    where b.id::text = (storage.foldername(name))[1]
      and public.has_business_role(b.id, array['owner','admin','manager']::public.business_role[])
  )
);

commit;