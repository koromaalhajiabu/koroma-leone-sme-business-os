create table if not exists public.business_payment_details (
  id uuid primary key default gen_random_uuid(),
  business_id uuid not null references public.businesses(id) on delete cascade,
  bank_account_id uuid not null unique,
  account_number text not null,
  display_on_documents boolean not null default false,
  created_by uuid default auth.uid(),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint business_payment_details_account_number_format
    check (account_number ~ '^[0-9]{8,20}$'),
  constraint business_payment_details_bank_account_business_fk
    foreign key (bank_account_id,business_id)
    references public.bank_accounts(id,business_id) on delete cascade
);
alter table public.business_payment_details enable row level security;
revoke all on public.business_payment_details from anon, public, authenticated;
grant select,insert,update,delete on public.business_payment_details to authenticated;
drop policy if exists business_payment_details_finance_access on public.business_payment_details;
create policy business_payment_details_finance_access
on public.business_payment_details
for all to authenticated
using (public.has_business_role(business_id, array['owner'::public.business_role,'admin'::public.business_role,'accountant'::public.business_role]))
with check (public.has_business_role(business_id, array['owner'::public.business_role,'admin'::public.business_role,'accountant'::public.business_role]));
create index if not exists business_payment_details_business_idx
on public.business_payment_details(business_id);
