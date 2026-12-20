begin;

drop function if exists public.confirm_customer_website_sales_quote(uuid,numeric,text);

create function public.confirm_customer_website_sales_quote(
 p_order_id uuid,
 p_amount_due numeric,
 p_notes text default '',
 p_due_at timestamptz default null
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
 if p_due_at is not null and p_due_at<=now() then raise exception 'The payment due date must be in the future'; end if;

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
     due_at=p_due_at,
     quote_notes=v_notes,
     notes=left(concat_ws(E'\n',nullif(notes,''),'Customer quote confirmed by developer at '||now()::text),4000),
     updated_at=now()
 where id=p_order_id;

 insert into public.website_sales_events(order_id,actor_user_id,event_type,details)
 values(v_order.id,auth.uid(),'customer_quote_confirmed',jsonb_build_object(
  'starting_price',v_order.amount_due,'confirmed_amount',p_amount_due,
  'currency_code',v_order.currency_code,'quote_note',v_notes,'payment_due_at',p_due_at
 ));

 return jsonb_build_object(
  'success',true,'amount_due',p_amount_due,'currency_code',v_order.currency_code,
  'quote_notes',v_notes,'due_at',p_due_at,'status','confirmed'
 );
end;
$function$;

revoke all on function public.confirm_customer_website_sales_quote(uuid,numeric,text,timestamptz) from public,anon;
grant execute on function public.confirm_customer_website_sales_quote(uuid,numeric,text,timestamptz) to authenticated;

commit;