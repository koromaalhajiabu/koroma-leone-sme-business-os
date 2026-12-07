-- Restore baseline for online storefront orders.
-- This table exists in the live Supabase schema but was missing from the
-- repository migration archive. Keep it before 202611130001_delivery_logistics.sql
-- so clean recovery databases can replay the delivery and notification migrations.

create table if not exists public.online_store_orders (
  id uuid not null default gen_random_uuid(),
  business_id uuid not null,
  customer_name text not null,
  customer_email text,
  customer_phone text,
  delivery_address text,
  order_number text not null,
  order_status text not null default 'pending'::text,
  payment_status text not null default 'unpaid'::text,
  payment_method text,
  subtotal numeric(14,2) not null default 0,
  delivery_fee numeric(14,2) not null default 0,
  discount numeric(14,2) not null default 0,
  total_amount numeric(14,2) not null default 0,
  customer_notes text,
  internal_notes text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  branch_id uuid,
  fulfilled_sale_id uuid,
  fulfilled_at timestamptz,
  constraint online_store_orders_pkey primary key (id),
  constraint online_store_orders_business_id_fkey
    foreign key (business_id) references public.businesses(id) on delete cascade,
  constraint online_store_orders_branch_business_fk
    foreign key (branch_id, business_id)
    references public.branches(id, business_id)
    on delete set null (branch_id),
  constraint online_store_orders_fulfilled_sale_fk
    foreign key (fulfilled_sale_id) references public.offline_sales(id) on delete restrict,
  constraint online_store_orders_delivery_fee_check check (delivery_fee >= 0),
  constraint online_store_orders_discount_check check (discount >= 0),
  constraint online_store_orders_order_status_check
    check (order_status = any (array['pending','confirmed','processing','ready','shipped','delivered','cancelled','refunded']::text[])),
  constraint online_store_orders_payment_status_check
    check (payment_status = any (array['unpaid','pending','paid','failed','refunded','partially_refunded']::text[])),
  constraint online_store_orders_subtotal_check check (subtotal >= 0),
  constraint online_store_orders_total_amount_check check (total_amount >= 0),
  constraint online_store_orders_business_id_order_number_key unique (business_id, order_number),
  constraint online_store_orders_id_business_id_key unique (id, business_id)
);

create index if not exists idx_online_store_orders_business
  on public.online_store_orders using btree (business_id);
create index if not exists idx_online_store_orders_created
  on public.online_store_orders using btree (created_at desc);
create index if not exists idx_online_store_orders_status
  on public.online_store_orders using btree (business_id, order_status);
create index if not exists online_store_orders_business_status_idx
  on public.online_store_orders using btree (business_id, order_status, created_at desc);
create unique index if not exists online_store_orders_fulfilled_sale_uidx
  on public.online_store_orders using btree (fulfilled_sale_id)
  where fulfilled_sale_id is not null;

alter table public.online_store_orders enable row level security;

drop policy if exists online_store_orders_staff_read on public.online_store_orders;
create policy online_store_orders_staff_read
  on public.online_store_orders
  for select
  to authenticated
  using (
    public.has_business_role(
      business_id,
      array['owner','admin','manager','cashier']::public.business_role[]
    )
  );
