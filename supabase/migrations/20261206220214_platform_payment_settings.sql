-- Platform payment settings: where a customer sends their subscription payment
-- (Koroma Leone Tech's own bank/mobile-money account), as opposed to
-- public.device_service_payment_settings or public.bank_accounts, which hold a
-- *customer business's own* accounts. There is exactly one row (singleton),
-- matching the existing public.platform_referral_settings pattern.
--
-- Confidential by design: the actual account number/name is never hardcoded
-- in any .js/.html file or committed to git. It lives only here, writable
-- only by the verified platform developer, and readable only by a signed-in
-- user (every subscription customer must be authenticated to reach billing.js
-- in the first place, so this is not exposed publicly/anonymously).
begin;

create table if not exists public.platform_payment_settings (
  singleton boolean primary key default true,
  bank_name text,
  bank_account_name text,
  bank_account_number text,
  bank_branch text,
  mobile_money_network text,
  mobile_money_account_name text,
  mobile_money_number text,
  payment_instructions text,
  updated_at timestamptz not null default now(),
  constraint platform_payment_settings_singleton check (singleton),
  constraint platform_payment_settings_lengths check (
    length(coalesce(bank_name,'')) <= 100 and
    length(coalesce(bank_account_name,'')) <= 120 and
    length(coalesce(bank_account_number,'')) <= 80 and
    length(coalesce(bank_branch,'')) <= 120 and
    length(coalesce(mobile_money_network,'')) <= 80 and
    length(coalesce(mobile_money_account_name,'')) <= 120 and
    length(coalesce(mobile_money_number,'')) <= 80 and
    length(coalesce(payment_instructions,'')) <= 1000
  )
);
insert into public.platform_payment_settings (singleton) values (true) on conflict (singleton) do nothing;

create or replace function public.set_platform_payment_settings_updated_at()
returns trigger
language plpgsql
as $$
begin
  new.updated_at = now();
  return new;
end;
$$;
drop trigger if exists platform_payment_settings_touch on public.platform_payment_settings;
create trigger platform_payment_settings_touch
  before update on public.platform_payment_settings
  for each row execute function public.set_platform_payment_settings_updated_at();

alter table public.platform_payment_settings enable row level security;

-- Any signed-in user may read it (every subscription customer must sign in
-- to reach the billing page, so this is not publicly/anonymously exposed).
drop policy if exists platform_payment_settings_authenticated_read on public.platform_payment_settings;
create policy platform_payment_settings_authenticated_read on public.platform_payment_settings
  for select to authenticated using (true);

-- Only the verified platform developer may change it.
drop policy if exists platform_payment_settings_developer_write on public.platform_payment_settings;
create policy platform_payment_settings_developer_write on public.platform_payment_settings
  for update to authenticated using (public.is_platform_developer()) with check (public.is_platform_developer());

revoke all on public.platform_payment_settings from anon, public;
grant select on public.platform_payment_settings to authenticated;
grant update on public.platform_payment_settings to authenticated;

commit;
