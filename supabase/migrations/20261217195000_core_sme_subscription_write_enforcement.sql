-- Enforce a database-level read-only mode for expired or unpaid SME subscriptions.
-- Read access, exports, payment submission/verification and existing delivery tracking
-- remain available so customers can recover and renew without losing access to records.

create or replace function app_private.business_subscription_allows_writes(
  p_business_id uuid
)
returns boolean
language plpgsql
stable
security definer
set search_path = ''
as $function$
declare
  v_exempt boolean;
  v_status text;
  v_period_end timestamptz;
  v_trial_end timestamptz;
  v_grace_until timestamptz;
begin
  if p_business_id is null then
    return true;
  end if;

  -- Platform developer operations remain available for support and recovery.
  if public.is_platform_developer() then
    return true;
  end if;

  select
    s.subscription_exempt,
    s.status,
    s.current_period_end,
    s.trial_ends_at,
    s.grace_until
  into
    v_exempt,
    v_status,
    v_period_end,
    v_trial_end,
    v_grace_until
  from public.business_subscriptions s
  where s.business_id = p_business_id;

  if not found then
    -- Keep legacy workspaces owned by the platform developer operational.
    -- A customer-owned workspace without a subscription record must not bypass
    -- subscription enforcement; it must be provisioned or reviewed first.
    return exists (
      select 1
      from public.businesses b
      join auth.users u on u.id = b.owner_user_id
      join public.platform_developer_emails d
        on lower(d.email) = lower(u.email)
      where b.id = p_business_id
    );
  end if;

  if v_exempt is true then
    return true;
  end if;

  return case
    when v_status = 'active' then
      v_period_end is null or v_period_end > now()
    when v_status in ('trial','trialing') then
      v_trial_end is null or v_trial_end > now()
    when v_status in ('grace_period','past_due') then
      v_grace_until is not null and v_grace_until > now()
    else
      false
  end;
end;
$function$;

create or replace function app_private.enforce_business_subscription_write_gate()
returns trigger
language plpgsql
security definer
set search_path = ''
as $function$
declare
  v_old_business_id uuid;
  v_new_business_id uuid;
begin
  if tg_op <> 'INSERT' then
    v_old_business_id := nullif(to_jsonb(old)->>'business_id','')::uuid;
  end if;

  if tg_op <> 'DELETE' then
    v_new_business_id := nullif(to_jsonb(new)->>'business_id','')::uuid;
  end if;

  if v_old_business_id is not null
     and not app_private.business_subscription_allows_writes(v_old_business_id) then
    raise exception using
      errcode = '55000',
      message = 'This workspace is in billing read-only mode because its subscription is not active.',
      detail = 'Existing business records remain available for viewing and export. Subscription payment submission and verification remain available.',
      hint = 'Open Plans & Billing to review the invoice, submit payment details, or contact the platform administrator.';
  end if;

  if v_new_business_id is not null
     and v_new_business_id is distinct from v_old_business_id
     and not app_private.business_subscription_allows_writes(v_new_business_id) then
    raise exception using
      errcode = '55000',
      message = 'This workspace is in billing read-only mode because its subscription is not active.',
      detail = 'Existing business records remain available for viewing and export. Subscription payment submission and verification remain available.',
      hint = 'Open Plans & Billing to review the invoice, submit payment details, or contact the platform administrator.';
  end if;

  if tg_op = 'DELETE' then
    return old;
  end if;
  return new;
end;
$function$;

revoke all on function app_private.business_subscription_allows_writes(uuid) from public, anon, authenticated;
revoke all on function app_private.enforce_business_subscription_write_gate() from public, anon, authenticated;

-- The trigger name begins with "a0_" so it runs before existing BEFORE triggers
-- such as recycle-bin and accounting guards. Subscription records and billing
-- functions are intentionally not included in this guarded table list.
create trigger a0_business_subscription_write_gate
before insert or update or delete on public.products
for each row execute function app_private.enforce_business_subscription_write_gate();

create trigger a0_business_subscription_write_gate
before insert or update or delete on public.customers
for each row execute function app_private.enforce_business_subscription_write_gate();

create trigger a0_business_subscription_write_gate
before insert or update or delete on public.suppliers
for each row execute function app_private.enforce_business_subscription_write_gate();

create trigger a0_business_subscription_write_gate
before insert or update or delete on public.expenses
for each row execute function app_private.enforce_business_subscription_write_gate();

create trigger a0_business_subscription_write_gate
before insert or update or delete on public.cashbook_entries
for each row execute function app_private.enforce_business_subscription_write_gate();

create trigger a0_business_subscription_write_gate
before insert or update or delete on public.offline_sales
for each row execute function app_private.enforce_business_subscription_write_gate();

create trigger a0_business_subscription_write_gate
before insert or update or delete on public.offline_sale_items
for each row execute function app_private.enforce_business_subscription_write_gate();

create trigger a0_business_subscription_write_gate
before insert or update or delete on public.offline_purchases
for each row execute function app_private.enforce_business_subscription_write_gate();

create trigger a0_business_subscription_write_gate
before insert or update or delete on public.offline_purchase_items
for each row execute function app_private.enforce_business_subscription_write_gate();

create trigger a0_business_subscription_write_gate
before insert or update or delete on public.purchases
for each row execute function app_private.enforce_business_subscription_write_gate();

create trigger a0_business_subscription_write_gate
before insert or update or delete on public.purchase_items
for each row execute function app_private.enforce_business_subscription_write_gate();

create trigger a0_business_subscription_write_gate
before insert or update or delete on public.sales
for each row execute function app_private.enforce_business_subscription_write_gate();

create trigger a0_business_subscription_write_gate
before insert or update or delete on public.sale_items
for each row execute function app_private.enforce_business_subscription_write_gate();

create trigger a0_business_subscription_write_gate
before insert or update or delete on public.branch_inventory
for each row execute function app_private.enforce_business_subscription_write_gate();

create trigger a0_business_subscription_write_gate
before insert or update or delete on public.journal_entries
for each row execute function app_private.enforce_business_subscription_write_gate();

create trigger a0_business_subscription_write_gate
before insert or update or delete on public.journal_lines
for each row execute function app_private.enforce_business_subscription_write_gate();

create trigger a0_business_subscription_write_gate
before insert or update or delete on public.online_store_orders
for each row execute function app_private.enforce_business_subscription_write_gate();

create trigger a0_business_subscription_write_gate
before insert or update or delete on public.stock_adjustments
for each row execute function app_private.enforce_business_subscription_write_gate();
