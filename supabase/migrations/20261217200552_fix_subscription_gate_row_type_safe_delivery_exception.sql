-- Use JSON row access in the shared write gate so the delivery-only exception
-- is safe when the same trigger function runs on tables without an order_status column.

create or replace function app_private.enforce_business_subscription_write_gate()
returns trigger
language plpgsql
security definer
set search_path = ''
as $function$
declare
  v_old_business_id uuid;
  v_new_business_id uuid;
  v_new_row jsonb;
  v_old_row jsonb;
begin
  if tg_op <> 'INSERT' then
    v_old_row := to_jsonb(old);
    v_old_business_id := nullif(v_old_row->>'business_id','')::uuid;
  end if;

  if tg_op <> 'DELETE' then
    v_new_row := to_jsonb(new);
    v_new_business_id := nullif(v_new_row->>'business_id','')::uuid;
  end if;

  if tg_table_schema = 'public'
     and tg_table_name = 'online_store_orders'
     and tg_op = 'UPDATE'
     and current_setting('klt.allow_delivery_order_status_update', true) = 'on'
     and (v_new_row - 'order_status' - 'updated_at')
         = (v_old_row - 'order_status' - 'updated_at')
     and v_new_row->>'order_status' in ('shipped','delivered') then
    return new;
  end if;

  if v_old_business_id is not null
     and not app_private.business_subscription_allows_writes(v_old_business_id) then
    raise exception using
      errcode='55000',
      message='This workspace is in billing read-only mode because its subscription is not active.',
      detail='Existing records remain available for viewing and export. Subscription payment submission, payment verification and completion of already accepted deliveries remain available.',
      hint='Open Plans & Billing to review the invoice, submit payment details, or contact the platform administrator.';
  end if;

  if v_new_business_id is not null
     and v_new_business_id is distinct from v_old_business_id
     and not app_private.business_subscription_allows_writes(v_new_business_id) then
    raise exception using
      errcode='55000',
      message='This workspace is in billing read-only mode because its subscription is not active.',
      detail='Existing records remain available for viewing and export. Subscription payment submission, payment verification and completion of already accepted deliveries remain available.',
      hint='Open Plans & Billing to review the invoice, submit payment details, or contact the platform administrator.';
  end if;

  if tg_op='DELETE' then return old; end if;
  return new;
end;
$function$;
