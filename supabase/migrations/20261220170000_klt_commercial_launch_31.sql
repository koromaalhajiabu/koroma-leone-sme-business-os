begin;

alter table public.website_sales_orders
  add column if not exists delivery_due_at timestamptz,
  add column if not exists service_started_at timestamptz,
  add column if not exists service_completed_at timestamptz,
  add column if not exists customer_confirmed_at timestamptz,
  add column if not exists customer_rating smallint,
  add column if not exists customer_feedback text not null default '';

alter table public.website_sales_orders
  drop constraint if exists website_sales_orders_customer_rating_check;
alter table public.website_sales_orders
  add constraint website_sales_orders_customer_rating_check
  check (customer_rating is null or customer_rating between 1 and 5);

create table if not exists public.website_sales_delivery_milestones (
  id uuid primary key default gen_random_uuid(),
  order_id uuid not null references public.website_sales_orders(id) on delete cascade,
  title text not null check (char_length(trim(title)) between 3 and 160),
  description text not null default '',
  status text not null default 'pending'
    check (status in ('pending','in_progress','blocked','completed')),
  due_at timestamptz,
  completed_at timestamptz,
  customer_visible boolean not null default true,
  sort_order integer not null default 10,
  created_by uuid references auth.users(id) on delete set null default auth.uid(),
  updated_by uuid references auth.users(id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index if not exists website_sales_delivery_milestones_order_idx
  on public.website_sales_delivery_milestones(order_id,sort_order,created_at);

alter table public.website_sales_delivery_milestones enable row level security;
revoke all on public.website_sales_delivery_milestones from public,anon,authenticated;
grant select on public.website_sales_delivery_milestones to authenticated;

drop policy if exists website_sales_delivery_milestones_developer_read on public.website_sales_delivery_milestones;
create policy website_sales_delivery_milestones_developer_read
  on public.website_sales_delivery_milestones
  for select to authenticated using (public.is_platform_developer());

drop policy if exists website_sales_delivery_milestones_customer_read on public.website_sales_delivery_milestones;
create policy website_sales_delivery_milestones_customer_read
  on public.website_sales_delivery_milestones
  for select to authenticated using (
    customer_visible is true and exists (
      select 1 from public.website_sales_orders o
      where o.id=website_sales_delivery_milestones.order_id
        and o.customer_user_id=(select auth.uid())
    )
  );

create or replace function public.set_website_sales_delivery_milestone(
  p_order_id uuid,
  p_title text,
  p_description text default '',
  p_status text default 'pending',
  p_due_at timestamptz default null,
  p_customer_visible boolean default true,
  p_sort_order integer default 10,
  p_milestone_id uuid default null
)
returns jsonb
language plpgsql
security definer
set search_path=''
as $function$
declare
  v_order public.website_sales_orders%rowtype;
  v_milestone public.website_sales_delivery_milestones%rowtype;
  v_status text:=lower(trim(coalesce(p_status,'pending')));
  v_title text:=trim(coalesce(p_title,''));
begin
  if auth.uid() is null or not public.is_platform_developer() then
    raise exception 'Koroma Leone Tech Developer access required';
  end if;
  if char_length(v_title) not between 3 and 160 then raise exception 'Enter a milestone title'; end if;
  if v_status not in ('pending','in_progress','blocked','completed') then raise exception 'Invalid milestone status'; end if;
  if p_order_id is null then raise exception 'Select an order'; end if;

  select * into v_order from public.website_sales_orders where id=p_order_id for update;
  if not found then raise exception 'Sales order not found'; end if;
  if v_order.order_status in ('new','cancelled') then
    raise exception 'Confirm the order before creating delivery milestones';
  end if;

  if p_milestone_id is null then
    insert into public.website_sales_delivery_milestones(
      order_id,title,description,status,due_at,completed_at,customer_visible,
      sort_order,created_by,updated_by
    ) values(
      p_order_id,v_title,left(coalesce(p_description,''),2000),v_status,p_due_at,
      case when v_status='completed' then now() else null end,
      coalesce(p_customer_visible,true),coalesce(p_sort_order,10),auth.uid(),auth.uid()
    ) returning * into v_milestone;
  else
    select * into v_milestone
    from public.website_sales_delivery_milestones
    where id=p_milestone_id and order_id=p_order_id
    for update;
    if not found then raise exception 'Delivery milestone not found'; end if;
    update public.website_sales_delivery_milestones
      set title=v_title,description=left(coalesce(p_description,''),2000),
          status=v_status,due_at=p_due_at,
          completed_at=case when v_status='completed' then coalesce(completed_at,now()) else null end,
          customer_visible=coalesce(p_customer_visible,true),
          sort_order=coalesce(p_sort_order,10),updated_by=auth.uid(),updated_at=now()
      where id=p_milestone_id
      returning * into v_milestone;
  end if;

  insert into public.website_sales_events(order_id,actor_user_id,event_type,details)
  values(p_order_id,auth.uid(),'delivery_milestone_updated',jsonb_build_object(
    'milestone_id',v_milestone.id,'title',v_milestone.title,
    'status',v_milestone.status,'customer_visible',v_milestone.customer_visible
  ));

  return jsonb_build_object('success',true,'milestone_id',v_milestone.id,'status',v_milestone.status);
end;
$function$;

create or replace function public.confirm_customer_website_sales_delivery(
  p_order_id uuid,
  p_rating smallint default null,
  p_feedback text default ''
)
returns jsonb
language plpgsql
security definer
set search_path=''
as $function$
declare
  v_order public.website_sales_orders%rowtype;
  v_rating smallint:=p_rating;
  v_feedback text:=left(trim(coalesce(p_feedback,'')),2000);
begin
  if auth.uid() is null then raise exception 'Sign in to confirm delivery'; end if;
  if v_rating is not null and v_rating not between 1 and 5 then raise exception 'Rating must be between 1 and 5'; end if;

  select * into v_order from public.website_sales_orders
  where id=p_order_id and customer_user_id=auth.uid()
  for update;
  if not found then raise exception 'Customer order not found'; end if;
  if v_order.order_status<>'fulfilled' then raise exception 'The order must be marked fulfilled before you can confirm delivery'; end if;
  if v_order.payment_status not in ('paid','waived') then raise exception 'The order balance must be fully settled before delivery confirmation'; end if;
  if v_order.customer_confirmed_at is not null then raise exception 'Delivery has already been confirmed'; end if;

  update public.website_sales_orders
    set customer_confirmed_at=now(),customer_rating=v_rating,
        customer_feedback=v_feedback,updated_at=now()
    where id=p_order_id;

  insert into public.website_sales_events(order_id,actor_user_id,event_type,details)
  values(p_order_id,auth.uid(),'customer_delivery_confirmed',jsonb_build_object(
    'rating',v_rating,'feedback_submitted',v_feedback<>''
  ));
  return jsonb_build_object('success',true,'confirmed_at',now());
end;
$function$;

create or replace function public.notify_website_sales_event()
returns trigger
language plpgsql
security definer
set search_path=''
as $function$
declare
  v_order public.website_sales_orders%rowtype;
  v_title text;
  v_body text;
  v_category text:='service';
  v_page text:='customer-checkout';
begin
  select * into v_order from public.website_sales_orders where id=new.order_id;
  if not found then return new; end if;

  case new.event_type
    when 'customer_order_requested' then
      v_title:='New customer service order';
      v_body:='A customer submitted order '||v_order.order_number||' for '||v_order.product_name||'. Review the request and confirm a quotation.';
    when 'customer_payment_submitted' then
      v_title:='Customer payment submitted';
      v_body:='Payment evidence for order '||v_order.order_number||' has been submitted and is awaiting manual review.';
      v_category:='payment';
      v_page:='billing';
    when 'customer_quote_confirmed' then
      v_title:='Your quotation is ready';
      v_body:='Your quotation for order '||v_order.order_number||' is confirmed at '||v_order.currency_code||' '||to_char(v_order.amount_due,'FM999G999G990D00')||'. '||coalesce(nullif(v_order.quote_notes,''),'Sign in to view your order and payment instructions.');
      v_category:='payment';
    when 'payment_verified' then
      v_title:='Payment verified';
      v_body:='Your payment for order '||v_order.order_number||' has been verified. Your balance is '||v_order.currency_code||' '||to_char(greatest(v_order.amount_due-v_order.amount_paid,0),'FM999G999G990D00')||'.';
      v_category:='payment';
    when 'payment_rejected' then
      v_title:='Payment needs attention';
      v_body:='Your payment reference for order '||v_order.order_number||' was not accepted. Sign in to review the reason and contact Koroma Leone Tech if you need help.';
      v_category:='payment';
    when 'order_status_changed' then
      v_title:='Service order status updated';
      v_body:='Order '||v_order.order_number||' is now '||replace(v_order.order_status,'_',' ')||'. Sign in to view the latest service progress.';
    when 'delivery_milestone_updated' then
      v_title:='Service delivery progress updated';
      v_body:='A delivery milestone for order '||v_order.order_number||' has been updated. Sign in to review your project progress.';
    when 'customer_delivery_confirmed' then
      v_title:='Customer confirmed service delivery';
      v_body:='The customer confirmed delivery for order '||v_order.order_number||'. Rating: '||coalesce(new.details->>'rating','not provided')||'.';
    else
      return new;
  end case;

  if new.event_type in ('customer_order_requested','customer_payment_submitted','customer_delivery_confirmed') then
    insert into public.business_notifications(
      recipient_user_id,business_id,category,title,body,action_page,dedupe_key
    )
    select u.id,null,v_category,v_title,v_body,v_page,'klt-sales-event:'||new.id::text||':'||u.id::text
    from public.platform_developer_emails d
    join auth.users u on lower(u.email)=lower(d.email)
    on conflict(dedupe_key) do nothing;
  else
    if v_order.customer_user_id is not null then
      insert into public.business_notifications(
        recipient_user_id,business_id,category,title,body,action_page,dedupe_key
      ) values(
        v_order.customer_user_id,null,v_category,v_title,v_body,v_page,
        'klt-sales-event:'||new.id::text||':'||v_order.customer_user_id::text
      ) on conflict(dedupe_key) do nothing;
    end if;
  end if;
  return new;
end;
$function$;

drop trigger if exists website_sales_event_customer_notifications on public.website_sales_events;
create trigger website_sales_event_customer_notifications
after insert on public.website_sales_events
for each row execute function public.notify_website_sales_event();

-- The existing dispatcher already supports email/SMS/WhatsApp and respects per-user
-- consent preferences. Attach its existing queueing trigger to business notifications.
drop trigger if exists business_notification_external_delivery on public.business_notifications;
create trigger business_notification_external_delivery
after insert on public.business_notifications
for each row execute function public.queue_external_business_notification();

create or replace function public.capture_website_sales_delivery_timestamps()
returns trigger
language plpgsql
set search_path=''
as $function$
begin
  if new.order_status='in_progress' and old.order_status is distinct from 'in_progress' then
    new.service_started_at:=coalesce(new.service_started_at,now());
  end if;
  if new.order_status='fulfilled' and old.order_status is distinct from 'fulfilled' then
    new.service_completed_at:=coalesce(new.service_completed_at,now());
  end if;
  return new;
end;
$function$;

drop trigger if exists website_sales_delivery_timestamps on public.website_sales_orders;
create trigger website_sales_delivery_timestamps
before update of order_status on public.website_sales_orders
for each row execute function public.capture_website_sales_delivery_timestamps();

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
    'active_subscriptions',(select count(*) from public.business_subscriptions where subscription_exempt is not true and status in ('active','trial','grace_period')),
    'estimated_mrr',jsonb_build_object(
      'SLE',coalesce((
        select sum(case when s.billing_cycle='annual' then
          case when s.currency_code='SLE' then p.sle_annual else p.usd_annual end/12
          else case when s.currency_code='SLE' then p.sle_monthly else p.usd_monthly end end)
        from public.business_subscriptions s join public.subscription_plans p on p.code=s.plan_code
        where s.subscription_exempt is not true and s.status in ('active','trial','grace_period') and s.currency_code='SLE'
      ),0),
      'USD',coalesce((
        select sum(case when s.billing_cycle='annual' then
          case when s.currency_code='USD' then p.usd_annual else p.sle_annual end/12
          else case when s.currency_code='USD' then p.usd_monthly else p.sle_monthly end end)
        from public.business_subscriptions s join public.subscription_plans p on p.code=s.plan_code
        where s.subscription_exempt is not true and s.status in ('active','trial','grace_period') and s.currency_code='USD'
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

create or replace function public.generate_klt_commercial_reminders()
returns jsonb
language plpgsql
security definer
set search_path=''
as $function$
declare
  v_due integer:=0;
  v_overdue integer:=0;
  v_followups integer:=0;
begin
  with targets as (
    select o.id,o.customer_user_id,o.order_number,o.currency_code,o.amount_due,
      greatest(o.amount_due-o.amount_paid,0) as balance,o.due_at,
      (o.due_at::date-current_date) as days_left
    from public.website_sales_orders o
    where o.customer_user_id is not null
      and o.order_status in ('confirmed','in_progress')
      and o.payment_status not in ('paid','waived')
      and o.due_at is not null
      and (o.due_at::date-current_date) in (3,1)
  ), inserted as (
    insert into public.business_notifications(
      recipient_user_id,business_id,category,title,body,action_page,dedupe_key
    )
    select customer_user_id,null,'payment','Service order payment due soon',
      'Order '||order_number||' has a balance of '||currency_code||' '||
      to_char(balance,'FM999G999G990D00')||' due in '||days_left||' day(s). Sign in to review your confirmed quotation.',
      'customer-checkout','klt-payment-due:'||id::text||':'||due_at::date::text||':'||days_left::text
    from targets on conflict(dedupe_key) do nothing returning 1
  ) select count(*) into v_due from inserted;

  with targets as (
    select o.id,o.customer_user_id,o.order_number,o.currency_code,
      greatest(o.amount_due-o.amount_paid,0) as balance,o.due_at
    from public.website_sales_orders o
    where o.customer_user_id is not null
      and o.order_status in ('confirmed','in_progress')
      and o.payment_status not in ('paid','waived')
      and o.due_at is not null and o.due_at::date<current_date
  ), inserted as (
    insert into public.business_notifications(
      recipient_user_id,business_id,category,title,body,action_page,dedupe_key
    )
    select customer_user_id,null,'payment','Service order payment overdue',
      'Order '||order_number||' has an outstanding balance of '||currency_code||' '||
      to_char(balance,'FM999G999G990D00')||'. Sign in to review the order or contact Koroma Leone Tech.',
      'customer-checkout','klt-payment-overdue:'||id::text||':'||due_at::date::text
    from targets on conflict(dedupe_key) do nothing returning 1
  ) select count(*) into v_overdue from inserted;

  with targets as (
    select o.id,o.customer_user_id,o.order_number
    from public.website_sales_orders o
    where o.customer_user_id is not null
      and o.order_status='fulfilled'
      and o.fulfilled_at<=now()-interval '30 days'
      and o.customer_confirmed_at is null
      and nullif(o.customer_feedback,'') is null
  ), inserted as (
    insert into public.business_notifications(
      recipient_user_id,business_id,category,title,body,action_page,dedupe_key
    )
    select customer_user_id,null,'service','How was your Koroma Leone Tech service?',
      'Your order '||order_number||' was completed. Please confirm delivery and share feedback in your customer portal.',
      'customer-checkout','klt-delivery-followup:'||id::text
    from targets on conflict(dedupe_key) do nothing returning 1
  ) select count(*) into v_followups from inserted;

  return jsonb_build_object(
    'payment_due_reminders_created',v_due,
    'overdue_reminders_created',v_overdue,
    'delivery_followups_created',v_followups,
    'processed_at',now()
  );
end;
$function$;

revoke all on function public.set_website_sales_delivery_milestone(uuid,text,text,text,timestamptz,boolean,integer,uuid) from public,anon;
revoke all on function public.confirm_customer_website_sales_delivery(uuid,smallint,text) from public,anon;
revoke all on function public.get_klt_financial_intelligence(integer) from public,anon;
revoke all on function public.generate_klt_commercial_reminders() from public,anon,authenticated;

grant execute on function public.set_website_sales_delivery_milestone(uuid,text,text,text,timestamptz,boolean,integer,uuid) to authenticated;
grant execute on function public.confirm_customer_website_sales_delivery(uuid,smallint,text) to authenticated;
grant execute on function public.get_klt_financial_intelligence(integer) to authenticated;

select cron.unschedule(jobid) from cron.job where jobname='klt-commercial-reminders';
select cron.schedule('klt-commercial-reminders','15 8 * * *','select public.generate_klt_commercial_reminders();');

commit;