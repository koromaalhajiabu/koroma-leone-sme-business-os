begin;

create table if not exists public.website_sales_orders (
  id uuid primary key default gen_random_uuid(),
  order_number text not null unique default (
    'KLT-' || to_char(now(),'YYYYMMDD') || '-' ||
    upper(substr(replace(gen_random_uuid()::text,'-',''),1,8))
  ),
  enquiry_id uuid references public.website_enquiries(id) on delete set null,
  business_id uuid references public.businesses(id) on delete set null,
  customer_name text not null check (char_length(trim(customer_name)) between 2 and 160),
  organisation text,
  customer_email text,
  customer_phone text,
  product_code text not null check (product_code in (
    'sme_os_setup','digital_academy','security_service',
    'custom_software','digital_download','other'
  )),
  product_name text not null check (char_length(trim(product_name)) between 2 and 180),
  description text not null default '',
  amount_due numeric(12,2) not null check (amount_due > 0),
  amount_paid numeric(12,2) not null default 0
    check (amount_paid >= 0 and amount_paid <= amount_due),
  currency_code text not null default 'SLE'
    check (currency_code in ('SLE','USD')),
  payment_status text not null default 'unpaid'
    check (payment_status in ('unpaid','partially_paid','paid','waived')),
  order_status text not null default 'new'
    check (order_status in ('new','confirmed','in_progress','fulfilled','cancelled')),
  due_at timestamptz,
  fulfilled_at timestamptz,
  notes text not null default '',
  created_by uuid references auth.users(id) on delete set null default auth.uid(),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists website_sales_orders_status_created_idx
  on public.website_sales_orders(order_status,payment_status,created_at desc);
create index if not exists website_sales_orders_customer_idx
  on public.website_sales_orders(lower(customer_email),created_at desc);

create table if not exists public.website_sales_payments (
  id uuid primary key default gen_random_uuid(),
  order_id uuid not null references public.website_sales_orders(id) on delete restrict,
  provider text not null check (provider in ('Orange Money','Afrimoney','Bank transfer','Cash','Other')),
  payer_name text not null default '',
  payer_phone text not null default '',
  transaction_reference text not null
    check (char_length(trim(transaction_reference)) between 3 and 160),
  amount numeric(12,2) not null check (amount > 0),
  currency_code text not null check (currency_code in ('SLE','USD')),
  status text not null default 'pending'
    check (status in ('pending','verified','rejected')),
  receipt_note text not null default '',
  review_notes text not null default '',
  submitted_by uuid references auth.users(id) on delete set null default auth.uid(),
  reviewed_by uuid references auth.users(id) on delete set null,
  submitted_at timestamptz not null default now(),
  reviewed_at timestamptz
);

create unique index if not exists website_sales_payment_reference_uidx
  on public.website_sales_payments(provider,lower(trim(transaction_reference)));
create index if not exists website_sales_payments_order_idx
  on public.website_sales_payments(order_id,submitted_at desc);
create index if not exists website_sales_payments_review_idx
  on public.website_sales_payments(status,submitted_at desc);

create table if not exists public.website_sales_events (
  id bigint generated always as identity primary key,
  order_id uuid not null references public.website_sales_orders(id) on delete restrict,
  payment_id uuid references public.website_sales_payments(id) on delete set null,
  actor_user_id uuid references auth.users(id) on delete set null,
  event_type text not null,
  details jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now()
);
create index if not exists website_sales_events_order_idx
  on public.website_sales_events(order_id,created_at desc);

alter table public.website_sales_orders enable row level security;
alter table public.website_sales_payments enable row level security;
alter table public.website_sales_events enable row level security;

revoke all on public.website_sales_orders,public.website_sales_payments,public.website_sales_events
  from anon,public;
grant select on public.website_sales_orders,public.website_sales_payments,public.website_sales_events
  to authenticated;

drop policy if exists website_sales_orders_developer_read on public.website_sales_orders;
create policy website_sales_orders_developer_read on public.website_sales_orders
  for select to authenticated using (public.is_platform_developer());

drop policy if exists website_sales_payments_developer_read on public.website_sales_payments;
create policy website_sales_payments_developer_read on public.website_sales_payments
  for select to authenticated using (public.is_platform_developer());

drop policy if exists website_sales_events_developer_read on public.website_sales_events;
create policy website_sales_events_developer_read on public.website_sales_events
  for select to authenticated using (public.is_platform_developer());

create or replace function public.create_website_sales_order(
  p_customer_name text,
  p_product_code text,
  p_product_name text,
  p_amount_due numeric,
  p_currency_code text default 'SLE',
  p_customer_email text default null,
  p_customer_phone text default null,
  p_organisation text default null,
  p_description text default '',
  p_enquiry_id uuid default null,
  p_business_id uuid default null,
  p_due_at timestamptz default null,
  p_notes text default ''
)
returns jsonb
language plpgsql
security definer
set search_path=''
as $function$
declare
  v_order public.website_sales_orders%rowtype;
  v_product_code text:=lower(trim(coalesce(p_product_code,'')));
  v_currency text:=upper(trim(coalesce(p_currency_code,'SLE')));
begin
  if auth.uid() is null or not public.is_platform_developer() then
    raise exception 'Koroma Leone Tech Developer access required';
  end if;
  if char_length(trim(coalesce(p_customer_name,''))) not between 2 and 160 then
    raise exception 'Enter a customer name between 2 and 160 characters';
  end if;
  if char_length(trim(coalesce(p_product_name,''))) not between 2 and 180 then
    raise exception 'Enter a product or service name';
  end if;
  if v_product_code not in ('sme_os_setup','digital_academy','security_service','custom_software','digital_download','other') then
    raise exception 'Select a valid product or service category';
  end if;
  if p_amount_due is null or p_amount_due<=0 then
    raise exception 'The order amount must be greater than zero';
  end if;
  if v_currency not in ('SLE','USD') then
    raise exception 'Currency must be SLE or USD';
  end if;
  if p_enquiry_id is not null and not exists(
    select 1 from public.website_enquiries e where e.id=p_enquiry_id
  ) then raise exception 'The selected website enquiry does not exist'; end if;
  if p_business_id is not null and not exists(
    select 1 from public.businesses b where b.id=p_business_id
  ) then raise exception 'The selected customer workspace does not exist'; end if;

  insert into public.website_sales_orders(
    enquiry_id,business_id,customer_name,organisation,customer_email,customer_phone,
    product_code,product_name,description,amount_due,currency_code,due_at,notes,created_by
  ) values(
    p_enquiry_id,p_business_id,trim(p_customer_name),nullif(trim(coalesce(p_organisation,'')),''),
    nullif(lower(trim(coalesce(p_customer_email,''))),''),nullif(trim(coalesce(p_customer_phone,'')),''),
    v_product_code,trim(p_product_name),left(coalesce(p_description,''),4000),
    p_amount_due,v_currency,p_due_at,left(coalesce(p_notes,''),4000),auth.uid()
  ) returning * into v_order;

  insert into public.website_sales_events(order_id,actor_user_id,event_type,details)
  values(v_order.id,auth.uid(),'order_created',jsonb_build_object(
    'order_number',v_order.order_number,'product_code',v_order.product_code,
    'amount_due',v_order.amount_due,'currency_code',v_order.currency_code
  ));

  return to_jsonb(v_order);
end;
$function$;

create or replace function public.record_website_sales_payment(
  p_order_id uuid,
  p_provider text,
  p_transaction_reference text,
  p_amount numeric,
  p_currency_code text,
  p_payer_name text default '',
  p_payer_phone text default '',
  p_receipt_note text default ''
)
returns jsonb
language plpgsql
security definer
set search_path=''
as $function$
declare
  v_order public.website_sales_orders%rowtype;
  v_payment public.website_sales_payments%rowtype;
  v_provider text:=trim(coalesce(p_provider,''));
  v_reference text:=trim(coalesce(p_transaction_reference,''));
  v_currency text:=upper(trim(coalesce(p_currency_code,'')));
  v_committed numeric(12,2);
begin
  if auth.uid() is null or not public.is_platform_developer() then
    raise exception 'Koroma Leone Tech Developer access required';
  end if;
  select * into v_order from public.website_sales_orders
   where id=p_order_id for update;
  if not found then raise exception 'Sales order not found'; end if;
  if v_order.order_status='cancelled' then raise exception 'Cancelled orders cannot accept payments'; end if;
  if v_order.payment_status in ('paid','waived') then raise exception 'This order is already fully paid'; end if;
  if v_provider not in ('Orange Money','Afrimoney','Bank transfer','Cash','Other') then
    raise exception 'Select a valid payment provider';
  end if;
  if char_length(v_reference) not between 3 and 160 then
    raise exception 'Enter the transaction reference shown on the payment receipt';
  end if;
  if p_amount is null or p_amount<=0 then raise exception 'Payment amount must be greater than zero'; end if;
  if v_currency<>v_order.currency_code then raise exception 'Payment currency does not match the order currency'; end if;

  select coalesce(sum(amount),0) into v_committed
  from public.website_sales_payments
  where order_id=p_order_id and status in ('pending','verified');
  if v_committed+p_amount>v_order.amount_due then
    raise exception 'This payment would exceed the outstanding order balance';
  end if;

  insert into public.website_sales_payments(
    order_id,provider,payer_name,payer_phone,transaction_reference,amount,
    currency_code,receipt_note,submitted_by
  ) values(
    p_order_id,v_provider,left(trim(coalesce(p_payer_name,'')),160),
    left(trim(coalesce(p_payer_phone,'')),40),v_reference,p_amount,
    v_currency,left(coalesce(p_receipt_note,''),1000),auth.uid()
  ) returning * into v_payment;

  insert into public.website_sales_events(order_id,payment_id,actor_user_id,event_type,details)
  values(p_order_id,v_payment.id,auth.uid(),'payment_recorded',jsonb_build_object(
    'provider',v_provider,'reference',v_reference,'amount',p_amount,'currency_code',v_currency
  ));

  return jsonb_build_object('success',true,'payment_id',v_payment.id,'status',v_payment.status);
end;
$function$;

create or replace function public.review_website_sales_payment(
  p_payment_id uuid,
  p_approve boolean,
  p_notes text default ''
)
returns jsonb
language plpgsql
security definer
set search_path=''
as $function$
declare
  v_payment public.website_sales_payments%rowtype;
  v_order public.website_sales_orders%rowtype;
  v_verified numeric(12,2);
  v_notes text:=left(trim(coalesce(p_notes,'')),1000);
  v_new_status text;
begin
  if auth.uid() is null or not public.is_platform_developer() then
    raise exception 'Koroma Leone Tech Developer access required';
  end if;
  if p_approve is null then raise exception 'A payment decision is required'; end if;
  if not p_approve and v_notes='' then raise exception 'Enter a reason before rejecting a payment'; end if;

  select * into v_payment from public.website_sales_payments
   where id=p_payment_id for update;
  if not found then raise exception 'Payment record not found'; end if;
  if v_payment.status<>'pending' then raise exception 'This payment has already been reviewed'; end if;

  select * into v_order from public.website_sales_orders
   where id=v_payment.order_id for update;
  if not found then raise exception 'Associated sales order not found'; end if;
  if v_order.order_status='cancelled' then raise exception 'Cancelled orders cannot be paid'; end if;

  if p_approve then
    if v_payment.currency_code<>v_order.currency_code then
      raise exception 'Payment currency does not match the order';
    end if;
    select coalesce(sum(amount),0) into v_verified
    from public.website_sales_payments
    where order_id=v_order.id and status='verified' and id<>v_payment.id;
    if v_verified+v_payment.amount>v_order.amount_due then
      raise exception 'The verified payment would exceed the order balance';
    end if;
    v_verified:=v_verified+v_payment.amount;

    update public.website_sales_payments
      set status='verified',reviewed_by=auth.uid(),reviewed_at=now(),
          review_notes=nullif(v_notes,'')
      where id=v_payment.id and status='pending';
    if not found then raise exception 'Payment status changed; refresh and review again'; end if;

    v_new_status:=case when v_verified>=v_order.amount_due then 'paid' else 'partially_paid' end;
    update public.website_sales_orders
      set amount_paid=v_verified,payment_status=v_new_status,
          order_status=case when v_new_status='paid' and order_status='new' then 'confirmed' else order_status end,
          updated_at=now()
      where id=v_order.id;

    insert into public.website_sales_events(order_id,payment_id,actor_user_id,event_type,details)
    values(v_order.id,v_payment.id,auth.uid(),'payment_verified',jsonb_build_object(
      'amount',v_payment.amount,'currency_code',v_payment.currency_code,
      'total_paid',v_verified,'payment_status',v_new_status,'notes',v_notes
    ));

    return jsonb_build_object('success',true,'status','verified','order_payment_status',v_new_status,'amount_paid',v_verified);
  else
    update public.website_sales_payments
      set status='rejected',reviewed_by=auth.uid(),reviewed_at=now(),review_notes=v_notes
      where id=v_payment.id and status='pending';
    if not found then raise exception 'Payment status changed; refresh and review again'; end if;

    insert into public.website_sales_events(order_id,payment_id,actor_user_id,event_type,details)
    values(v_order.id,v_payment.id,auth.uid(),'payment_rejected',jsonb_build_object(
      'provider',v_payment.provider,'reference',v_payment.transaction_reference,'notes',v_notes
    ));

    return jsonb_build_object('success',true,'status','rejected');
  end if;
end;
$function$;

create or replace function public.set_website_sales_order_status(
  p_order_id uuid,
  p_status text,
  p_notes text default ''
)
returns jsonb
language plpgsql
security definer
set search_path=''
as $function$
declare
  v_order public.website_sales_orders%rowtype;
  v_status text:=lower(trim(coalesce(p_status,'')));
begin
  if auth.uid() is null or not public.is_platform_developer() then
    raise exception 'Koroma Leone Tech Developer access required';
  end if;
  if v_status not in ('new','confirmed','in_progress','fulfilled','cancelled') then
    raise exception 'Invalid order status';
  end if;
  select * into v_order from public.website_sales_orders where id=p_order_id for update;
  if not found then raise exception 'Sales order not found'; end if;
  if v_status='in_progress' and v_order.amount_paid<=0 then
    raise exception 'Record and verify a deposit before marking this order in progress';
  end if;
  if v_status='fulfilled' and v_order.payment_status not in ('paid','waived') then
    raise exception 'An order must be fully paid before it can be marked fulfilled';
  end if;
  if v_status='cancelled' and v_order.amount_paid>0 then
    raise exception 'This order has verified payments. Resolve or refund the payment before cancelling it';
  end if;

  update public.website_sales_orders
    set order_status=v_status,
        fulfilled_at=case when v_status='fulfilled' then coalesce(fulfilled_at,now()) else null end,
        notes=case when nullif(trim(coalesce(p_notes,'')),'') is null then notes
          else left(concat_ws(E'\n',nullif(notes,''),left(trim(p_notes),1000)),4000) end,
        updated_at=now()
    where id=p_order_id;

  insert into public.website_sales_events(order_id,actor_user_id,event_type,details)
  values(p_order_id,auth.uid(),'order_status_changed',jsonb_build_object(
    'from',v_order.order_status,'to',v_status,'note',left(trim(coalesce(p_notes,'')),1000)
  ));
  return jsonb_build_object('success',true,'status',v_status);
end;
$function$;

create or replace function public.review_academy_course_enrollment(
  p_enrollment_id uuid,
  p_approve boolean,
  p_notes text default ''
)
returns jsonb
language plpgsql
security definer
set search_path=''
as $function$
declare
  v_enrollment public.academy_course_enrollments%rowtype;
  v_notes text:=left(trim(coalesce(p_notes,'')),1000);
begin
  if auth.uid() is null or not public.is_platform_developer() then
    raise exception 'Koroma Leone Tech Developer access required';
  end if;
  if p_approve is null then raise exception 'An approval decision is required'; end if;

  select * into v_enrollment from public.academy_course_enrollments
  where id=p_enrollment_id for update;
  if not found then raise exception 'Academy enrolment not found'; end if;
  if v_enrollment.business_id<>'50b69fb6-688c-4f28-8755-12cb5c34dc77'::uuid then
    raise exception 'This enrolment is outside the Koroma Leone Tech Digital Academy';
  end if;
  if v_enrollment.enrollment_status<>'pending' then
    raise exception 'Only pending Academy enrolments can be reviewed';
  end if;
  if v_enrollment.payment_status<>'submitted' then
    raise exception 'The student has not submitted a payment reference';
  end if;
  if v_enrollment.amount_due<=0 or v_enrollment.amount_paid<>0 then
    raise exception 'This enrolment is not awaiting a full manual payment';
  end if;
  if nullif(trim(coalesce(v_enrollment.payment_reference,'')),'') is null then
    raise exception 'The payment reference is missing';
  end if;

  if p_approve then
    update public.academy_course_enrollments
      set amount_paid=amount_due,payment_status='paid',enrollment_status='active',
          verified_at=now(),verified_by=auth.uid(),
          payment_note=left(concat_ws(E'\n',nullif(payment_note,''),nullif(v_notes,'')),2000),
          updated_at=now()
      where id=p_enrollment_id;
    insert into public.platform_audit_logs(
      business_id,actor_user_id,action,entity_table,entity_id,details,
      occurred_at,actor_email_snapshot
    ) values(
      v_enrollment.business_id,auth.uid(),'academy_payment_verified',
      'academy_course_enrollments',p_enrollment_id::text,
      jsonb_build_object('course_id',v_enrollment.course_id,'student_email',v_enrollment.student_email,
        'amount',v_enrollment.amount_due,'currency','SLE','notes',v_notes),
      now(),lower(coalesce(auth.jwt()->>'email',''))
    );
    return jsonb_build_object('success',true,'payment_status','paid','enrollment_status','active');
  else
    if v_notes='' then raise exception 'Enter a reason before rejecting this payment'; end if;
    update public.academy_course_enrollments
      set payment_status='unpaid',payment_reference=null,payment_method=null,
          payment_note=left(concat_ws(E'\n',nullif(payment_note,''),'Payment reference returned for correction: '||v_notes),2000),
          updated_at=now()
      where id=p_enrollment_id;
    insert into public.platform_audit_logs(
      business_id,actor_user_id,action,entity_table,entity_id,details,
      occurred_at,actor_email_snapshot
    ) values(
      v_enrollment.business_id,auth.uid(),'academy_payment_rejected',
      'academy_course_enrollments',p_enrollment_id::text,
      jsonb_build_object('course_id',v_enrollment.course_id,'student_email',v_enrollment.student_email,'notes',v_notes),
      now(),lower(coalesce(auth.jwt()->>'email',''))
    );
    return jsonb_build_object('success',true,'payment_status','unpaid','enrollment_status','pending');
  end if;
end;
$function$;

create or replace function public.get_platform_commercial_register()
returns jsonb
language plpgsql
stable
security definer
set search_path=''
as $function$
declare
  v_result jsonb;
begin
  if auth.uid() is null or not public.is_platform_developer() then
    raise exception 'Koroma Leone Tech Developer access required';
  end if;

  select jsonb_build_object(
    'subscriptions',coalesce((
      select jsonb_agg(jsonb_build_object(
        'business_id',x.business_id,'business_name',x.business_name,'owner_email',x.owner_email,
        'plan_code',x.plan_code,'status',x.status,'currency_code',x.currency_code,
        'billing_cycle',x.billing_cycle,'current_period_start',x.current_period_start,
        'current_period_end',x.current_period_end,'trial_ends_at',x.trial_ends_at,
        'grace_until',x.grace_until,'subscription_exempt',x.subscription_exempt
      ) order by x.current_period_end nulls last)
      from (
        select bs.business_id,b.name as business_name,u.email as owner_email,
          bs.plan_code,bs.status,bs.currency_code,bs.billing_cycle,
          bs.current_period_start,bs.current_period_end,bs.trial_ends_at,
          bs.grace_until,bs.subscription_exempt
        from public.business_subscriptions bs
        join public.businesses b on b.id=bs.business_id
        left join auth.users u on u.id=b.owner_user_id
        where bs.subscription_exempt is not true
        order by bs.current_period_end nulls last
        limit 300
      ) x
    ),'[]'::jsonb),
    'academy_enrollments',coalesce((
      select jsonb_agg(jsonb_build_object(
        'id',x.id,'student_name',x.student_name,'student_email',x.student_email,
        'student_phone',x.student_phone,'course_title',x.course_title,
        'amount_due',x.amount_due,'amount_paid',x.amount_paid,
        'payment_status',x.payment_status,'enrollment_status',x.enrollment_status,
        'payment_method',x.payment_method,'payment_reference',x.payment_reference,
        'payment_note',x.payment_note,'requested_at',x.requested_at,
        'verified_at',x.verified_at
      ) order by x.requested_at desc)
      from (
        select e.id,e.student_name,e.student_email,e.student_phone,c.title as course_title,
          e.amount_due,e.amount_paid,e.payment_status,e.enrollment_status,
          e.payment_method,e.payment_reference,e.payment_note,e.requested_at,e.verified_at
        from public.academy_course_enrollments e
        left join public.academy_courses c on c.id=e.course_id and c.business_id=e.business_id
        where e.business_id='50b69fb6-688c-4f28-8755-12cb5c34dc77'::uuid
        order by e.requested_at desc
        limit 150
      ) x
    ),'[]'::jsonb),
    'slfa_licenses',public.slfa_match_ops_get_license_overview(),
    'generated_at',now()
  ) into v_result;

  return v_result;
end;
$function$;

create or replace function public.review_academy_course_enrollment(
  p_enrollment_id uuid,p_approve boolean,p_notes text default ''
)
returns jsonb
language plpgsql
security definer
set search_path=''
as $function$
declare
  v_enrollment public.academy_course_enrollments%rowtype;
  v_notes text:=left(trim(coalesce(p_notes,'')),1000);
begin
  if auth.uid() is null or not public.is_platform_developer() then
    raise exception 'Koroma Leone Tech Developer access required';
  end if;
  if p_approve is null then raise exception 'An approval decision is required'; end if;

  select * into v_enrollment from public.academy_course_enrollments
   where id=p_enrollment_id for update;
  if not found then raise exception 'Academy enrolment not found'; end if;
  if v_enrollment.business_id<>'50b69fb6-688c-4f28-8755-12cb5c34dc77'::uuid then
    raise exception 'This enrolment is outside the Koroma Leone Tech Digital Academy';
  end if;
  if v_enrollment.enrollment_status<>'pending' then
    raise exception 'Only pending Academy enrolments can be reviewed';
  end if;
  if v_enrollment.payment_status<>'submitted' then
    raise exception 'The student has not submitted a payment reference';
  end if;
  if v_enrollment.amount_due<=0 or v_enrollment.amount_paid<>0 then
    raise exception 'This enrolment is not awaiting a full manual payment';
  end if;
  if nullif(trim(coalesce(v_enrollment.payment_reference,'')),'') is null then
    raise exception 'The payment reference is missing';
  end if;

  if p_approve then
    update public.academy_course_enrollments
      set amount_paid=amount_due,payment_status='paid',enrollment_status='active',
          verified_at=now(),verified_by=auth.uid(),
          payment_note=left(concat_ws(E'\n',nullif(payment_note,''),nullif(v_notes,'')),2000),
          updated_at=now()
      where id=p_enrollment_id;
    insert into public.platform_audit_logs(
      business_id,actor_user_id,action,entity_table,entity_id,details,
      occurred_at,actor_email_snapshot
    ) values(
      v_enrollment.business_id,auth.uid(),'academy_payment_verified',
      'academy_course_enrollments',p_enrollment_id::text,
      jsonb_build_object('course_id',v_enrollment.course_id,'student_email',v_enrollment.student_email,
        'amount',v_enrollment.amount_due,'currency','SLE','notes',v_notes),
      now(),lower(coalesce(auth.jwt()->>'email',''))
    );
    return jsonb_build_object('success',true,'payment_status','paid','enrollment_status','active');
  else
    if v_notes='' then raise exception 'Enter a reason before rejecting this payment'; end if;
    update public.academy_course_enrollments
      set payment_status='unpaid',payment_reference=null,payment_method=null,
          payment_note=left(concat_ws(E'\n',nullif(payment_note,''),'Payment reference returned for correction: '||v_notes),2000),
          updated_at=now()
      where id=p_enrollment_id;
    insert into public.platform_audit_logs(
      business_id,actor_user_id,action,entity_table,entity_id,details,
      occurred_at,actor_email_snapshot
    ) values(
      v_enrollment.business_id,auth.uid(),'academy_payment_rejected',
      'academy_course_enrollments',p_enrollment_id::text,
      jsonb_build_object('course_id',v_enrollment.course_id,'student_email',v_enrollment.student_email,'notes',v_notes),
      now(),lower(coalesce(auth.jwt()->>'email',''))
    );
    return jsonb_build_object('success',true,'payment_status','unpaid','enrollment_status','pending');
  end if;
end;
$function$;

revoke all on function public.create_website_sales_order(text,text,text,numeric,text,text,text,text,text,uuid,uuid,timestamptz,text) from public,anon;
revoke all on function public.record_website_sales_payment(uuid,text,text,numeric,text,text,text,text) from public,anon;
revoke all on function public.review_website_sales_payment(uuid,boolean,text) from public,anon;
revoke all on function public.set_website_sales_order_status(uuid,text,text) from public,anon;
revoke all on function public.review_academy_course_enrollment(uuid,boolean,text) from public,anon;
revoke all on function public.get_platform_commercial_register() from public,anon;

grant execute on function public.create_website_sales_order(text,text,text,numeric,text,text,text,text,text,uuid,uuid,timestamptz,text) to authenticated;
grant execute on function public.record_website_sales_payment(uuid,text,text,numeric,text,text,text,text) to authenticated;
grant execute on function public.review_website_sales_payment(uuid,boolean,text) to authenticated;
grant execute on function public.set_website_sales_order_status(uuid,text,text) to authenticated;
grant execute on function public.review_academy_course_enrollment(uuid,boolean,text) to authenticated;
grant execute on function public.get_platform_commercial_register() to authenticated;

commit;