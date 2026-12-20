create or replace function public.get_klt_financial_intelligence(p_months integer default 12)
returns jsonb
language plpgsql
stable
security definer
set search_path=''
as $function$
declare
  v_months integer:=greatest(1,least(coalesce(p_months,12),24));
  v_result jsonb;
begin
  if auth.uid() is null or not public.is_platform_developer() then
    raise exception 'Koroma Leone Tech Developer access required';
  end if;

  with months as (
    select generate_series(
      date_trunc('month',now())-(v_months-1)*interval '1 month',
      date_trunc('month',now()),
      interval '1 month'
    ) as month_start
  ),
  revenue as (
    select date_trunc('month',p.reviewed_at) as month_start,
      sum(p.amount) filter(where p.currency_code='SLE') as sle,
      sum(p.amount) filter(where p.currency_code='USD') as usd
    from public.website_sales_payments p
    where p.status='verified'
      and p.reviewed_at>=date_trunc('month',now())-(v_months-1)*interval '1 month'
    group by 1
  )
  select jsonb_build_object(
    'period_months',v_months,
    'verified_one_off_revenue',jsonb_build_object(
      'SLE',coalesce((select sum(amount) from public.website_sales_payments where status='verified' and currency_code='SLE' and reviewed_at>=now()-make_interval(months=>v_months)),0),
      'USD',coalesce((select sum(amount) from public.website_sales_payments where status='verified' and currency_code='USD' and reviewed_at>=now()-make_interval(months=>v_months)),0)
    ),
    'pending_payment_reviews',(select count(*) from public.website_sales_payments where status='pending'),
    'outstanding_balances',jsonb_build_object(
      'SLE',coalesce((select sum(greatest(amount_due-amount_paid,0)) from public.website_sales_orders where currency_code='SLE' and order_status not in ('cancelled','fulfilled') and payment_status not in ('paid','waived')),0),
      'USD',coalesce((select sum(greatest(amount_due-amount_paid,0)) from public.website_sales_orders where currency_code='USD' and order_status not in ('cancelled','fulfilled') and payment_status not in ('paid','waived')),0)
    ),
    'active_subscriptions',(select count(*) from public.business_subscriptions where subscription_exempt is not true and status='active' and (current_period_end is null or current_period_end>=now())),
    'trial_subscriptions',(select count(*) from public.business_subscriptions where subscription_exempt is not true and status='trial' and (trial_ends_at is null or trial_ends_at>=now())),
    'grace_period_subscriptions',(select count(*) from public.business_subscriptions where subscription_exempt is not true and status='grace_period' and (grace_until is null or grace_until>=now())),
    'estimated_mrr',jsonb_build_object(
      'SLE',coalesce((
        select sum(case when s.billing_cycle='annual' then p.sle_annual/12 else p.sle_monthly end)
        from public.business_subscriptions s join public.subscription_plans p on p.code=s.plan_code
        where s.subscription_exempt is not true and s.status='active'
          and s.currency_code='SLE' and (s.current_period_end is null or s.current_period_end>=now())
      ),0),
      'USD',coalesce((
        select sum(case when s.billing_cycle='annual' then p.usd_annual/12 else p.usd_monthly end)
        from public.business_subscriptions s join public.subscription_plans p on p.code=s.plan_code
        where s.subscription_exempt is not true and s.status='active'
          and s.currency_code='USD' and (s.current_period_end is null or s.current_period_end>=now())
      ),0)
    ),
    'customer_count',(select count(distinct lower(customer_email)) from public.website_sales_orders where nullif(customer_email,'') is not null),
    'repeat_customers',(select count(*) from (select lower(customer_email) from public.website_sales_orders where nullif(customer_email,'') is not null group by lower(customer_email) having count(*)>1) x),
    'monthly_verified_revenue',coalesce((
      select jsonb_agg(jsonb_build_object(
        'month',to_char(m.month_start,'YYYY-MM'),
        'SLE',coalesce(r.sle,0),'USD',coalesce(r.usd,0)
      ) order by m.month_start)
      from months m left join revenue r on r.month_start=m.month_start
    ),'[]'::jsonb),
    'generated_at',now()
  ) into v_result;
  return v_result;
end;
$function$;

revoke all on function public.get_klt_financial_intelligence(integer) from public,anon;
grant execute on function public.get_klt_financial_intelligence(integer) to authenticated;
