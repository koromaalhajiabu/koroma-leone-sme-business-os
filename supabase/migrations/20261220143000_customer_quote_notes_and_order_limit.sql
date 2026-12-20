begin;

alter table public.website_sales_orders
  add column if not exists quote_notes text not null default '';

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
 v_recent_orders integer;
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

 perform pg_advisory_xact_lock(hashtextextended(v_user_id::text,12345));
 select count(*)::integer into v_recent_orders
 from public.website_sales_orders
 where customer_user_id=v_user_id and created_at>=now()-interval '24 hours';
 if v_recent_orders>=10 then
   raise exception 'You have reached the daily service-order request limit. Contact Koroma Leone Tech if you need assistance.';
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
  'order_number',v_order.order_number,'product_code',trim(p_product_code),
  'currency_code',v_currency,'starting_price',v_amount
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
 set amount_due=p_amount_due,
     order_status='confirmed',
     quote_notes=v_notes,
     notes=left(concat_ws(E'\n',nullif(notes,''),'Customer quote confirmed by developer at '||now()::text),4000),
     updated_at=now()
 where id=p_order_id;

 insert into public.website_sales_events(order_id,actor_user_id,event_type,details)
 values(v_order.id,auth.uid(),'customer_quote_confirmed',jsonb_build_object(
  'starting_price',v_order.amount_due,'confirmed_amount',p_amount_due,
  'currency_code',v_order.currency_code,'quote_note',v_notes
 ));

 return jsonb_build_object(
  'success',true,'amount_due',p_amount_due,'currency_code',v_order.currency_code,
  'quote_notes',v_notes,'status','confirmed'
 );
end;
$function$;

revoke all on function public.create_customer_website_sales_order(text,text,text,text,text,text) from public,anon;
revoke all on function public.confirm_customer_website_sales_quote(uuid,numeric,text) from public,anon;
grant execute on function public.create_customer_website_sales_order(text,text,text,text,text,text) to authenticated;
grant execute on function public.confirm_customer_website_sales_quote(uuid,numeric,text) to authenticated;

commit;