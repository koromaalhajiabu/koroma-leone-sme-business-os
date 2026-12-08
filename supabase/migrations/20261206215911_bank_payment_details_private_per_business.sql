-- Private per-business bank payment details.
begin;
create table if not exists public.bank_payment_details (
  id uuid primary key default gen_random_uuid(),
  business_id uuid not null references public.businesses(id) on delete cascade,
  bank_account_id uuid not null,
  account_number text not null check (length(trim(account_number)) between 5 and 34),
  currency text not null check (currency in ('SLE','USD','EUR','GBP')),
  show_on_invoices boolean not null default false,
  created_by uuid default auth.uid() references auth.users(id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (bank_account_id),
  foreign key (bank_account_id,business_id)
    references public.bank_accounts(id,business_id) on delete cascade
);
alter table public.bank_payment_details enable row level security;
drop policy if exists bank_payment_details_read on public.bank_payment_details;
create policy bank_payment_details_read on public.bank_payment_details
for select to authenticated
using (public.has_business_role(business_id,array['owner','admin','accountant']::public.business_role[]));
drop policy if exists bank_payment_details_manage on public.bank_payment_details;
create policy bank_payment_details_manage on public.bank_payment_details
for all to authenticated
using (public.has_business_role(business_id,array['owner','admin','accountant']::public.business_role[]))
with check (public.has_business_role(business_id,array['owner','admin','accountant']::public.business_role[]));
revoke all on public.bank_payment_details from anon, public, authenticated;
grant select,insert,update,delete on public.bank_payment_details to authenticated;
create or replace function public.touch_bank_payment_details_updated_at()
returns trigger language plpgsql set search_path = ''
as $$ begin new.updated_at = now(); return new; end; $$;
drop trigger if exists bank_payment_details_touch on public.bank_payment_details;
create trigger bank_payment_details_touch before update on public.bank_payment_details
for each row execute function public.touch_bank_payment_details_updated_at();
comment on table public.bank_payment_details is
'Confidential per-business payment account numbers. Accessible only to business owners, admins and accountants; never public by default.';
commit;