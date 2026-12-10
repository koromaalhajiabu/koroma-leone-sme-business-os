-- Keep customer accounts pending after email verification.
-- The developer approves the business application; the approval routine then provisions the workspace.
create or replace function public.register_platform_customer()
returns trigger
language plpgsql
security definer
set search_path to ''
as $function$
begin
  insert into public.platform_customer_approvals
    (user_id, status, reviewed_at, review_note)
  values
    (new.id, 'pending', null, '')
  on conflict (user_id) do nothing;
  return new;
end;
$function$;

create or replace function public.capture_platform_registration()
returns trigger
language plpgsql
security definer
set search_path to ''
as $function$
begin
  insert into public.platform_registration_notifications
    (user_id, email, full_name, registered_at, email_confirmed_at)
  values
    (new.id, lower(coalesce(new.email, '')),
     coalesce(new.raw_user_meta_data ->> 'full_name', ''),
     coalesce(new.created_at, now()), new.email_confirmed_at)
  on conflict (user_id) do update
    set email = excluded.email,
        full_name = excluded.full_name,
        email_confirmed_at = excluded.email_confirmed_at;
  -- Email confirmation is not customer/workspace approval.
  return new;
end;
$function$;

create or replace function public.create_business(
  p_name text,
  p_industry text default 'Multi-industry',
  p_currency_code text default 'SLE'
)
returns uuid
language plpgsql
security definer
set search_path to ''
as $function$
declare
  v_business_id uuid;
  v_user_id uuid;
  v_business_count integer;
  v_business_limit integer;
  v_trial_start timestamptz := now();
  v_trial_end timestamptz := now() + interval '7 days';
  v_trial_claimed_user uuid;
  v_trial_granted boolean := false;
  v_subscription_currency text;
begin
  v_user_id := auth.uid();
  if v_user_id is null then raise exception 'Authentication required'; end if;

  if not public.is_platform_developer() and not exists (
    select 1
    from public.platform_customer_approvals a
    join auth.users u on u.id = a.user_id
    where a.user_id = v_user_id
      and a.status = 'approved'
      and u.email_confirmed_at is not null
  ) then
    raise exception 'Your email is verified. Submit a business application and wait for platform approval before creating a workspace.';
  end if;

  if length(trim(coalesce(p_name, ''))) < 2 then raise exception 'Business name is required'; end if;
  perform pg_advisory_xact_lock(hashtextextended(v_user_id::text, 0));

  if not public.is_platform_developer() then
    select count(*)::integer into v_business_count
    from public.businesses where owner_user_id = v_user_id;
    select coalesce(
      (select l.max_businesses from public.platform_business_registration_limits l where l.user_id = v_user_id),
      1
    ) into v_business_limit;
    if v_business_count >= v_business_limit then
      raise exception 'Business registration limit reached. Your current limit is % business(es). Contact the platform developer to request authorization for additional businesses.', v_business_limit;
    end if;
  end if;

  if not exists (select 1 from public.subscription_plans where code = 'professional' and is_active = true) then
    raise exception 'The Professional plan is unavailable; business registration cannot continue';
  end if;

  insert into public.businesses(name, industry, currency_code, owner_user_id)
  values (trim(p_name), coalesce(nullif(trim(p_industry), ''), 'Multi-industry'),
          upper(coalesce(nullif(trim(p_currency_code), ''), 'SLE')), v_user_id)
  returning id into v_business_id;

  insert into public.business_members(business_id, user_id, role)
  values (v_business_id, v_user_id, 'owner');
  insert into public.branches(business_id, name) values (v_business_id, 'Main Branch');

  insert into public.platform_trial_claims(user_id, first_business_id, claimed_at, trial_ends_at)
  values (v_user_id, v_business_id, v_trial_start, v_trial_end)
  on conflict (user_id) do nothing
  returning user_id into v_trial_claimed_user;

  v_trial_granted := v_trial_claimed_user is not null;
  v_subscription_currency := case
    when upper(coalesce(nullif(trim(p_currency_code), ''), 'SLE')) = 'USD' then 'USD'
    else 'SLE'
  end;

  if v_trial_granted then
    insert into public.business_subscriptions(
      business_id, plan_code, status, currency_code, billing_cycle,
      current_period_start, current_period_end, trial_ends_at, grace_until,
      created_at, updated_at
    ) values (
      v_business_id, 'professional', 'trial', v_subscription_currency, 'monthly',
      v_trial_start, v_trial_end, v_trial_end, null, v_trial_start, v_trial_start
    );
    insert into public.subscription_events(business_id, actor_user_id, event_type, details)
    values (v_business_id, v_user_id, 'free_trial_started',
      jsonb_build_object('plan_code','professional','trial_days',7,
        'trial_started_at',v_trial_start,'trial_ends_at',v_trial_end,
        'payment_required_at_signup',false,'trial_policy','one_per_account'));
  else
    insert into public.business_subscriptions(
      business_id, plan_code, status, currency_code, billing_cycle,
      current_period_start, current_period_end, trial_ends_at, grace_until,
      created_at, updated_at
    ) values (
      v_business_id, 'professional', 'pending_payment', v_subscription_currency, 'monthly',
      null, null, null, null, v_trial_start, v_trial_start
    );
    insert into public.subscription_events(business_id, actor_user_id, event_type, details)
    values (v_business_id, v_user_id, 'free_trial_not_available',
      jsonb_build_object('plan_code','professional',
        'reason','This account has already used its one-time free trial.',
        'payment_required_at_signup',true,'trial_policy','one_per_account'));
  end if;

  insert into public.audit_logs(business_id, action, entity_table, entity_id)
  values (v_business_id, 'business_created', 'businesses', v_business_id::text);
  return v_business_id;
end;
$function$;

revoke all on function public.register_platform_customer() from public, anon, authenticated;
revoke all on function public.capture_platform_registration() from public, anon, authenticated;
