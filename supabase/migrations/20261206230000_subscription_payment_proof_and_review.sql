-- Secure subscription payment evidence, duplicate-reference protection, and review reasons.
begin;

alter table public.subscription_payments
  add column if not exists receipt_path text;

create unique index if not exists subscription_payments_provider_reference_ci_uidx
  on public.subscription_payments (provider, lower(btrim(payment_reference)));

create unique index if not exists subscription_payments_receipt_path_uidx
  on public.subscription_payments (receipt_path)
  where receipt_path is not null;

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('subscription-payment-proofs','subscription-payment-proofs',false,8388608,
        array['application/pdf','image/jpeg','image/png','image/webp'])
on conflict (id) do update
set public=false,file_size_limit=8388608,allowed_mime_types=excluded.allowed_mime_types;

drop policy if exists subscription_payment_proofs_customer_upload on storage.objects;
create policy subscription_payment_proofs_customer_upload on storage.objects
for insert to authenticated
with check (
  bucket_id='subscription-payment-proofs'
  and owner=(select auth.uid())
  and array_length(storage.foldername(name),1)=2
  and exists (
    select 1 from public.subscription_invoices si
    where si.id::text=(storage.foldername(name))[2]
      and si.business_id::text=(storage.foldername(name))[1]
      and si.status='pending'
      and public.has_business_role(si.business_id,array['owner','admin']::public.business_role[])
  )
);

drop policy if exists subscription_payment_proofs_private_read on storage.objects;
create policy subscription_payment_proofs_private_read on storage.objects
for select to authenticated
using (
  bucket_id='subscription-payment-proofs'
  and (
    public.is_platform_developer()
    or exists (
      select 1 from public.subscription_invoices si
      where si.id::text=(storage.foldername(name))[2]
        and si.business_id::text=(storage.foldername(name))[1]
        and public.has_business_role(si.business_id,array['owner','admin']::public.business_role[])
    )
  )
);

drop policy if exists subscription_payment_proofs_customer_cleanup on storage.objects;
create policy subscription_payment_proofs_customer_cleanup on storage.objects
for delete to authenticated
using (
  bucket_id='subscription-payment-proofs'
  and owner=(select auth.uid())
  and exists (
    select 1 from public.subscription_invoices si
    where si.id::text=(storage.foldername(name))[2]
      and si.business_id::text=(storage.foldername(name))[1]
      and public.has_business_role(si.business_id,array['owner','admin']::public.business_role[])
  )
  and not exists (select 1 from public.subscription_payments sp where sp.receipt_path=name)
);

revoke all on function public.submit_subscription_payment(uuid,text,text,numeric)
  from public,anon,authenticated;
drop function public.submit_subscription_payment(uuid,text,text,numeric);

create function public.submit_subscription_payment(
  p_invoice_id uuid,p_provider text,p_payment_reference text,p_amount numeric,p_receipt_path text
)
returns jsonb
language plpgsql
security definer
set search_path=''
as $function$
declare
  v_invoice public.subscription_invoices%rowtype;
  v_business_id uuid;
  v_subscription_exempt boolean;
  v_payment_id uuid;
  v_reference text;
  v_provider text;
begin
  if auth.uid() is null then raise exception 'Authentication required'; end if;
  if p_invoice_id is null then raise exception 'Invoice is required'; end if;

  v_provider:=nullif(btrim(coalesce(p_provider,'')),'');
  v_reference:=nullif(btrim(coalesce(p_payment_reference,'')),'');
  if v_provider is null or v_provider not in ('Orange Money','Afrimoney','Bank transfer','Cash / manual') then
    raise exception 'Choose a valid payment method';
  end if;
  if v_reference is null or length(v_reference)<3 or length(v_reference)>160 then
    raise exception 'Enter a transaction reference between 3 and 160 characters';
  end if;
  if p_amount is null or p_amount<=0 then raise exception 'Enter a valid payment amount'; end if;
  if p_receipt_path is null or length(p_receipt_path)>500 then
    raise exception 'Upload a payment receipt before submitting the payment';
  end if;

  select business_id into v_business_id
  from public.subscription_invoices where id=p_invoice_id;
  if not found then raise exception 'Invoice not found'; end if;

  if not public.has_business_role(v_business_id,array['owner','admin']::public.business_role[]) then
    raise exception 'Only the business owner or administrator can submit payment';
  end if;

  select subscription_exempt into v_subscription_exempt
  from public.business_subscriptions where business_id=v_business_id for update;
  if not found then raise exception 'Business subscription record not found'; end if;
  if v_subscription_exempt is true then
    raise exception 'This workspace is permanently exempt from subscription charges';
  end if;

  select * into v_invoice from public.subscription_invoices where id=p_invoice_id for update;
  if not found or v_invoice.business_id<>v_business_id then raise exception 'Invoice could not be verified'; end if;
  if v_invoice.status<>'pending' then raise exception 'This invoice is not awaiting a new payment submission'; end if;
  if round(p_amount,2)<>v_invoice.amount_due then raise exception 'Payment amount must exactly match the invoice total'; end if;

  if exists (
    select 1 from public.subscription_payments sp
    where sp.provider=v_provider and lower(btrim(sp.payment_reference))=lower(v_reference)
  ) then raise exception 'This payment reference has already been submitted for this payment method'; end if;
  if exists (
    select 1 from public.subscription_payments sp
    where sp.invoice_id=v_invoice.id and sp.status in ('pending','verified')
  ) then raise exception 'A payment has already been submitted for this invoice. Wait for verification.'; end if;

  if split_part(p_receipt_path,'/',1)<>v_business_id::text
     or split_part(p_receipt_path,'/',2)<>v_invoice.id::text
     or (length(p_receipt_path)-length(replace(p_receipt_path,'/','')))<>2 then
    raise exception 'The receipt file does not belong to this invoice';
  end if;
  if not exists (
    select 1 from storage.objects so
    where so.bucket_id='subscription-payment-proofs'
      and so.name=p_receipt_path
      and so.owner=auth.uid()
  ) then raise exception 'The uploaded receipt could not be verified'; end if;

  insert into public.subscription_payments(
    business_id,invoice_id,provider,payment_reference,amount,currency_code,submitted_by,receipt_path
  )
  values(
    v_invoice.business_id,v_invoice.id,v_provider,v_reference,v_invoice.amount_due,
    v_invoice.currency_code,auth.uid(),p_receipt_path
  ) returning id into v_payment_id;

  update public.subscription_invoices set status='awaiting_verification' where id=v_invoice.id;

  insert into public.subscription_events(
    business_id,invoice_id,payment_id,actor_user_id,event_type,details
  )
  values(
    v_invoice.business_id,v_invoice.id,v_payment_id,auth.uid(),'payment_submitted',
    jsonb_build_object('provider',v_provider,'reference',v_reference,'amount',v_invoice.amount_due,
                       'currency',v_invoice.currency_code,'receipt_submitted',true)
  );

  return jsonb_build_object('payment_id',v_payment_id,'status','pending','receipt_received',true);
exception when unique_violation then
  raise exception 'This payment reference or receipt has already been submitted';
end;
$function$;

revoke all on function public.submit_subscription_payment(uuid,text,text,numeric,text) from public,anon;
grant execute on function public.submit_subscription_payment(uuid,text,text,numeric,text) to authenticated;

-- Keep activation atomic and require a recorded reason for every rejected payment.
create or replace function public.review_subscription_payment(
  p_payment_id uuid,p_approve boolean,p_notes text default ''
)
returns jsonb
language plpgsql
security definer
set search_path=''
as $function$
declare
  v_payment public.subscription_payments%rowtype;
  v_invoice public.subscription_invoices%rowtype;
  v_subscription_id uuid;
  v_subscription_exempt boolean;
  v_period_start timestamptz;
  v_period_end timestamptz;
  v_duration interval;
  v_notes text;
begin
  if auth.uid() is null or not public.is_platform_developer() then
    raise exception 'Platform Developer access required';
  end if;
  if p_approve is null then raise exception 'A payment approval decision is required'; end if;

  v_notes:=left(btrim(coalesce(p_notes,'')),1000);
  if not p_approve and nullif(v_notes,'') is null then
    raise exception 'Enter a reason before rejecting a payment';
  end if;

  select * into v_payment from public.subscription_payments where id=p_payment_id for update;
  if not found then raise exception 'Payment submission not found'; end if;
  if v_payment.status<>'pending' then raise exception 'This payment has already been reviewed'; end if;

  select id,subscription_exempt into v_subscription_id,v_subscription_exempt
  from public.business_subscriptions where business_id=v_payment.business_id for update;

  select * into v_invoice from public.subscription_invoices where id=v_payment.invoice_id for update;
  if not found then raise exception 'Associated invoice not found'; end if;
  if v_invoice.business_id<>v_payment.business_id then raise exception 'Payment and invoice business records do not match'; end if;
  if v_invoice.status<>'awaiting_verification' then raise exception 'Invoice is not awaiting verification'; end if;

  if p_approve then
    if v_subscription_id is null then raise exception 'Business subscription record is missing. Payment cannot be approved'; end if;
    if v_subscription_exempt is true then raise exception 'This workspace is permanently exempt from subscription charges'; end if;
    if v_payment.amount<>v_invoice.amount_due or v_payment.currency_code<>v_invoice.currency_code then
      raise exception 'Payment amount or currency does not match the invoice';
    end if;
    if v_payment.receipt_path is null then raise exception 'Payment receipt is missing. Payment cannot be approved'; end if;

    v_duration:=case
      when v_invoice.billing_cycle='annual' then interval '1 year'
      when v_invoice.billing_cycle='monthly' then interval '1 month'
      else null
    end;
    if v_duration is null then raise exception 'Invalid invoice billing cycle'; end if;

    select greatest(coalesce(current_period_end,now()),now()) into v_period_start
    from public.business_subscriptions where id=v_subscription_id;
    if v_period_start is null then raise exception 'Unable to calculate subscription period'; end if;
    v_period_end:=v_period_start+v_duration;

    update public.subscription_payments
      set status='verified',reviewed_by=auth.uid(),reviewed_at=now(),review_notes=nullif(v_notes,'')
      where id=p_payment_id and status='pending';
    if not found then raise exception 'Payment could not be verified'; end if;

    update public.subscription_invoices set status='paid',paid_at=now()
      where id=v_invoice.id and status='awaiting_verification';
    if not found then raise exception 'Invoice could not be settled'; end if;

    update public.business_subscriptions
      set plan_code=v_invoice.plan_code,status='active',currency_code=v_invoice.currency_code,
          billing_cycle=v_invoice.billing_cycle,current_period_start=v_period_start,
          current_period_end=v_period_end,grace_until=null,cancel_at_period_end=false,updated_at=now()
      where id=v_subscription_id and subscription_exempt is not true;
    if not found then raise exception 'Subscription activation failed'; end if;

    insert into public.subscription_events(business_id,invoice_id,payment_id,actor_user_id,event_type,details)
    values(
      v_invoice.business_id,v_invoice.id,p_payment_id,auth.uid(),'payment_verified',
      jsonb_build_object('amount',v_payment.amount,'currency',v_payment.currency_code,
                         'period_start',v_period_start,'period_end',v_period_end,'notes',v_notes,
                         'receipt_verified_by_developer',true)
    );

    return jsonb_build_object('success',true,'status','active','period_start',v_period_start,'period_end',v_period_end);
  else
    update public.subscription_payments
      set status='rejected',reviewed_by=auth.uid(),reviewed_at=now(),review_notes=v_notes
      where id=p_payment_id and status='pending';
    if not found then raise exception 'Payment rejection could not be completed'; end if;

    update public.subscription_invoices set status='pending',paid_at=null where id=v_invoice.id;

    insert into public.subscription_events(business_id,invoice_id,payment_id,actor_user_id,event_type,details)
    values(v_invoice.business_id,v_invoice.id,p_payment_id,auth.uid(),'payment_rejected',jsonb_build_object('notes',v_notes));

    return jsonb_build_object('success',true,'status','rejected');
  end if;
end;
$function$;

revoke all on function public.review_subscription_payment(uuid,boolean,text) from public,anon;
grant execute on function public.review_subscription_payment(uuid,boolean,text) to authenticated;

create or replace function public.get_platform_billing_overview()
returns jsonb
language plpgsql
stable
security definer
set search_path=''
as $function$
declare v_result jsonb;
begin
  if auth.uid() is null or not public.is_platform_developer() then
    raise exception 'Platform Developer access required';
  end if;

  select jsonb_build_object(
    'active_subscriptions',(
      select count(*) from public.business_subscriptions
      where status='active' and subscription_exempt is not true
    ),
    'pending_payments',(
      select count(*) from public.subscription_payments sp
      where sp.status='pending'
        and not exists(select 1 from public.business_subscriptions bs
                       where bs.business_id=sp.business_id and bs.subscription_exempt is true)
    ),
    'pending_invoices',(
      select count(*) from public.subscription_invoices si
      where si.status in ('pending','awaiting_verification')
        and not exists(select 1 from public.business_subscriptions bs
                       where bs.business_id=si.business_id and bs.subscription_exempt is true)
    ),
    'paid_sle',(
      select coalesce(sum(sp.amount),0) from public.subscription_payments sp
      where sp.status='verified' and sp.currency_code='SLE'
        and not exists(select 1 from public.business_subscriptions bs
                       where bs.business_id=sp.business_id and bs.subscription_exempt is true)
    ),
    'paid_usd',(
      select coalesce(sum(sp.amount),0) from public.subscription_payments sp
      where sp.status='verified' and sp.currency_code='USD'
        and not exists(select 1 from public.business_subscriptions bs
                       where bs.business_id=sp.business_id and bs.subscription_exempt is true)
    ),
    'plans',(
      select coalesce(jsonb_agg(jsonb_build_object(
        'code',p.code,'name',p.name,'active_count',coalesce(x.cnt,0)
      ) order by p.display_order),'[]'::jsonb)
      from public.subscription_plans p
      left join(
        select plan_code,count(*) as cnt from public.business_subscriptions
        where status='active' and subscription_exempt is not true group by plan_code
      ) x on x.plan_code=p.code
    ),
    'pending',(
      select coalesce(jsonb_agg(jsonb_build_object(
        'payment_id',sp.id,'business_id',sp.business_id,'business_name',b.name,
        'invoice_number',si.invoice_number,'plan_code',si.plan_code,'provider',sp.provider,
        'reference',sp.payment_reference,'amount',sp.amount,'currency_code',sp.currency_code,
        'receipt_path',sp.receipt_path,'submitted_at',sp.submitted_at
      ) order by sp.submitted_at),'[]'::jsonb)
      from public.subscription_payments sp
      join public.subscription_invoices si on si.id=sp.invoice_id
      join public.businesses b on b.id=sp.business_id
      where sp.status='pending'
        and not exists(select 1 from public.business_subscriptions bs
                       where bs.business_id=sp.business_id and bs.subscription_exempt is true)
    )
  ) into v_result;
  return v_result;
end;
$function$;

revoke all on function public.get_platform_billing_overview() from public,anon;
grant execute on function public.get_platform_billing_overview() to authenticated;

commit;
