begin;

-- Attach customer ownership to one-off website orders without altering existing orders.
alter table public.website_sales_orders
  add column if not exists customer_user_id uuid references auth.users(id) on delete set null;
create index if not exists website_sales_orders_customer_created_idx
  on public.website_sales_orders(customer_user_id,created_at desc);

alter table public.website_sales_payments
  add column if not exists receipt_path text;

-- Public catalogue: starting prices only. A quote must be confirmed by the developer
-- before a customer can submit a payment reference.
create table if not exists public.website_sales_catalog (
  product_code text primary key,
  product_name text not null,
  description text not null default '',
  sle_starting_price numeric(12,2) not null check (sle_starting_price > 0),
  usd_starting_price numeric(12,2) not null check (usd_starting_price > 0),
  active boolean not null default true,
  display_order integer not null default 10,
  updated_at timestamptz not null default now()
);
alter table public.website_sales_catalog enable row level security;
revoke all on public.website_sales_catalog from public,anon,authenticated;
grant select on public.website_sales_catalog to anon,authenticated;
drop policy if exists website_sales_catalog_public_read on public.website_sales_catalog;
create policy website_sales_catalog_public_read on public.website_sales_catalog
  for select to anon,authenticated using (active=true);

insert into public.website_sales_catalog
(product_code,product_name,description,sle_starting_price,usd_starting_price,display_order,active)
values
('quick-bug-triage','Quick bug triage',
 'Initial investigation and written findings for one defined software issue. Starting price; exact scope and final quote require review.',
 250,15,10,true),
('reliability-review','Website reliability and performance review',
 'Review of an agreed website or application reliability, loading or offline-use concern. Starting price; exact scope and final quote require review.',
 550,30,20,true),
('higher-impact-remediation','Higher-impact bug remediation',
 'Scoped investigation and remediation for a higher-impact software issue. Starting price; exact scope, authorisation and final quote require review.',
 1200,60,30,true)
on conflict(product_code) do update set
 product_name=excluded.product_name,
 description=excluded.description,
 sle_starting_price=excluded.sle_starting_price,
 usd_starting_price=excluded.usd_starting_price,
 display_order=excluded.display_order,
 active=excluded.active,
 updated_at=now();

-- Customers can read only their own orders and payment records.
drop policy if exists website_sales_orders_customer_read on public.website_sales_orders;
create policy website_sales_orders_customer_read on public.website_sales_orders
  for select to authenticated using (customer_user_id=auth.uid());

drop policy if exists website_sales_payments_customer_read on public.website_sales_payments;
create policy website_sales_payments_customer_read on public.website_sales_payments
  for select to authenticated using (
    exists (
      select 1 from public.website_sales_orders o
      where o.id=website_sales_payments.order_id
        and o.customer_user_id=auth.uid()
    )
  );

-- Private receipt bucket. A customer can upload/read only receipts inside their own
-- confirmed order folder; platform developers can review through signed URLs.
insert into storage.buckets(id,name,public,file_size_limit,allowed_mime_types)
values(
 'website-sales-payment-proofs',
 'website-sales-payment-proofs',
 false,
 8388608,
 array['application/pdf','image/jpeg','image/png','image/webp']
)
on conflict(id) do update set
 public=false,
 file_size_limit=8388608,
 allowed_mime_types=array['application/pdf','image/jpeg','image/png','image/webp'];

drop policy if exists website_sales_payment_proofs_customer_upload on storage.objects;
create policy website_sales_payment_proofs_customer_upload on storage.objects
 for insert to authenticated
 with check (
  bucket_id='website-sales-payment-proofs'
  and owner_id=(select auth.uid()::text)
  and array_length(storage.foldername(name),1)=2
  and (storage.foldername(name))[1]=(select auth.uid()::text)
  and exists(
   select 1 from public.website_sales_orders o
   where o.id::text=(storage.foldername(name))[2]
     and o.customer_user_id=auth.uid()
     and o.order_status in ('confirmed','in_progress')
     and o.payment_status not in ('paid','waived')
  )
 );

drop policy if exists website_sales_payment_proofs_customer_read on storage.objects;
create policy website_sales_payment_proofs_customer_read on storage.objects
 for select to authenticated
 using (
  bucket_id='website-sales-payment-proofs'
  and (
   public.is_platform_developer()
   or exists(
    select 1 from public.website_sales_orders o
    where o.customer_user_id=auth.uid()
      and o.id::text=(storage.foldername(name))[2]
   )
  )
 );

drop policy if exists website_sales_payment_proofs_customer_cleanup on storage.objects;
create policy website_sales_payment_proofs_customer_cleanup on storage.objects
 for delete to authenticated
 using (
  bucket_id='website-sales-payment-proofs'
  and owner_id=(select auth.uid()::text)
  and exists(
   select 1 from public.website_sales_orders o
   where o.customer_user_id=auth.uid()
     and o.id::text=(storage.foldername(name))[2]
  )
  and not exists(
   select 1 from public.website_sales_payments p
   where p.receipt_path=storage.objects.name
  )
 );

create or replace function public.create_customer_website_sales_order(
 p_product_code text,
 p_customer_name text,
 p_customer_phone text,
 p_organisation text default null,
 p_currency_code text default 'SLE',
 p_request_details text default ''
)
returns jsonb
language plpgsql
security definer
set search_path=''
as $function$
declare
 v_user_id uuid:=auth.uid();
 v_email text;
 v_email_confirmed timestamptz;
 v_product public.website_sales_catalog%rowtype;
 v_currency text:=upper(trim(coalesce(p_currency_code,'SLE')));
 v_amount numeric(12,2);
 v_order public.website_sales_orders%rowtype;
 v_name text:=trim(coalesce(p_customer_name,''));
 v_phone text:=trim(coalesce(p_customer_phone,''));
 v_details text:=left(trim(coalesce(p_request_details,'')),3000);
begin
 if v_user_id is null then raise exception 'Sign in or create a Koroma Leone account before placing an order'; end if;
 if char_length(v_name) not between 2 and 160 then raise exception 'Enter your name'; end if;
 if char_length(v_phone) not between 7 and 40 then raise exception 'Enter a valid contact phone number'; end if;
 if v_currency not in ('SLE','USD') then raise exception 'Choose SLE or USD'; end if;

 select u.email,u.email_confirmed_at
 into v_email,v_email_confirmed
 from auth.users u where u.id=v_user_id;
 if v_email is null or v_email_confirmed is null then
   raise exception 'Confirm your account email before placing an order';
 end if;

 select * into v_product
 from public.website_sales_catalog
 where product_code=trim(coalesce(p_product_code,'')) and active=true;
 if not found then raise exception 'This service is not currently available for online ordering'; end if;

 v_amount:=case when v_currency='USD' then v_product.usd_starting_price else v_product.sle_starting_price end;

 insert into public.website_sales_orders(
  customer_user_id,customer_name,organisation,customer_email,customer_phone,
  product_code,product_name,description,amount_due,currency_code,
  payment_status,order_status,notes,created_by
 ) values(
  v_user_id,v_name,nullif(trim(coalesce(p_organisation,'')),''),
  lower(v_email),v_phone,'security_service',v_product.product_name,
  left(v_product.description||case when v_details<>'' then E'\n\nCustomer requirements: '||v_details else '' end,4000),
  v_amount,v_currency,'unpaid','new','',v_user_id
 ) returning * into v_order;

 insert into public.website_sales_events(order_id,actor_user_id,event_type,details)
 values(v_order.id,v_user_id,'customer_order_requested',jsonb_build_object(
  'order_number',v_order.order_number,
  'product_code',trim(p_product_code),
  'currency_code',v_currency,
  'starting_price',v_amount
 ));

 return jsonb_build_object(
  'success',true,'order_id',v_order.id,'order_number',v_order.order_number,
  'product_name',v_order.product_name,'starting_price',v_order.amount_due,
  'currency_code',v_order.currency_code,'order_status',v_order.order_status,
  'payment_status',v_order.payment_status
 );
end;
$function$;

create or replace function public.confirm_customer_website_sales_quote(
 p_order_id uuid,
 p_amount_due numeric,
 p_notes text default ''
)
returns jsonb
language plpgsql
security definer
set search_path=''
as $function$
declare
 v_order public.website_sales_orders%rowtype;
 v_notes text:=left(trim(coalesce(p_notes,'')),1000);
begin
 if auth.uid() is null or not public.is_platform_developer() then
  raise exception 'Koroma Leone Tech Developer access required';
 end if;
 if p_amount_due is null or p_amount_due<=0 then raise exception 'Enter a valid quoted amount'; end if;
 select * into v_order from public.website_sales_orders where id=p_order_id for update;
 if not found then raise exception 'Customer order not found'; end if;
 if v_order.customer_user_id is null then raise exception 'This is not a self-service customer order'; end if;
 if v_order.order_status<>'new' or v_order.amount_paid>0 then
  raise exception 'Only an unquoted order with no verified payments can be confirmed';
 end if;
 if exists(select 1 from public.website_sales_payments p where p.order_id=v_order.id and p.status<>'rejected') then
  raise exception 'A payment reference has already been submitted for this order';
 end if;

 update public.website_sales_orders
 set amount_due=p_amount_due,order_status='confirmed',
     notes=left(concat_ws(E'\n',nullif(notes,''),nullif(v_notes,'')),4000),
     updated_at=now()
 where id=p_order_id;

 insert into public.website_sales_events(order_id,actor_user_id,event_type,details)
 values(v_order.id,auth.uid(),'customer_quote_confirmed',jsonb_build_object(
  'starting_price',v_order.amount_due,'confirmed_amount',p_amount_due,
  'currency_code',v_order.currency_code,'quote_note',v_notes
 ));

 return jsonb_build_object('success',true,'amount_due',p_amount_due,'currency_code',v_order.currency_code,'status','confirmed');
end;
$function$;

create or replace function public.submit_customer_website_sales_payment(
 p_order_id uuid,
 p_provider text,
 p_transaction_reference text,
 p_amount numeric,
 p_currency_code text,
 p_receipt_path text,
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
 v_user_id uuid:=auth.uid();
 v_order public.website_sales_orders%rowtype;
 v_payment public.website_sales_payments%rowtype;
 v_provider text:=trim(coalesce(p_provider,''));
 v_reference text:=trim(coalesce(p_transaction_reference,''));
 v_currency text:=upper(trim(coalesce(p_currency_code,'')));
 v_path text:=trim(coalesce(p_receipt_path,''));
 v_committed numeric(12,2);
begin
 if v_user_id is null then raise exception 'Sign in before submitting a payment reference'; end if;
 if v_provider not in ('Orange Money','Bank transfer') then
  raise exception 'Choose one of the currently configured payment methods';
 end if;
 if char_length(v_reference) not between 3 and 160 then raise exception 'Enter the transaction reference shown on your receipt'; end if;
 if p_amount is null or p_amount<=0 then raise exception 'Enter a payment amount greater than zero'; end if;
 if v_path='' or array_length(string_to_array(v_path,'/'),1)<>3
    or split_part(v_path,'/',1)<>v_user_id::text
    or split_part(v_path,'/',2)<>p_order_id::text then
  raise exception 'Upload a valid receipt for this order before submitting';
 end if;

 select * into v_order from public.website_sales_orders
 where id=p_order_id for update;
 if not found or v_order.customer_user_id<>v_user_id then
  raise exception 'Customer order not found';
 end if;
 if v_order.order_status not in ('confirmed','in_progress') or v_order.payment_status in ('paid','waived') then
  raise exception 'Payment submission is available after Koroma Leone Tech confirms your quote';
 end if;
 if v_currency<>v_order.currency_code then raise exception 'Payment currency does not match the confirmed quote'; end if;

 if not exists(
  select 1 from storage.objects so
  where so.bucket_id='website-sales-payment-proofs'
    and so.name=v_path
    and so.owner_id=v_user_id::text
 ) then raise exception 'The uploaded receipt could not be found in your private order folder'; end if;

 select coalesce(sum(amount),0) into v_committed
 from public.website_sales_payments
 where order_id=p_order_id and status in ('pending','verified');
 if v_committed+p_amount>v_order.amount_due then
  raise exception 'This payment exceeds the outstanding order balance';
 end if;

 insert into public.website_sales_payments(
  order_id,provider,payer_name,payer_phone,transaction_reference,amount,
  currency_code,receipt_note,receipt_path,submitted_by
 ) values(
  p_order_id,v_provider,left(trim(coalesce(p_payer_name,'')),160),
  left(trim(coalesce(p_payer_phone,'')),40),v_reference,p_amount,v_currency,
  left(coalesce(p_receipt_note,''),1000),v_path,v_user_id
 ) returning * into v_payment;

 insert into public.website_sales_events(order_id,payment_id,actor_user_id,event_type,details)
 values(p_order_id,v_payment.id,v_user_id,'customer_payment_submitted',jsonb_build_object(
  'provider',v_provider,'reference',v_reference,'amount',p_amount,
  'currency_code',v_currency,'receipt_uploaded',true
 ));

 return jsonb_build_object('success',true,'payment_id',v_payment.id,'status','pending');
end;
$function$;

revoke all on function public.create_customer_website_sales_order(text,text,text,text,text,text) from public,anon;
revoke all on function public.confirm_customer_website_sales_quote(uuid,numeric,text) from public,anon;
revoke all on function public.submit_customer_website_sales_payment(uuid,text,text,numeric,text,text,text,text,text) from public,anon;
grant execute on function public.create_customer_website_sales_order(text,text,text,text,text,text) to authenticated;
grant execute on function public.confirm_customer_website_sales_quote(uuid,numeric,text) to authenticated;
grant execute on function public.submit_customer_website_sales_payment(uuid,text,text,numeric,text,text,text,text,text) to authenticated;

commit;