-- Production privacy and anonymous-RPC hardening.
-- Applied to the connected production database as migration 20261217190416.
-- Forward-only: no customer data or business records are altered.

create or replace function public.get_public_delivery_tracking(p_tracking_code text)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $function$
declare
  j public.delivery_jobs%rowtype;
  o public.online_store_orders%rowtype;
  ev jsonb;
begin
  if length(trim(coalesce(p_tracking_code, ''))) < 8
     or length(trim(coalesce(p_tracking_code, ''))) > 100 then
    return jsonb_build_object('status', 'not_found');
  end if;

  select *
    into j
    from public.delivery_jobs
   where tracking_code = upper(trim(p_tracking_code));

  if not found then
    return jsonb_build_object('status', 'not_found');
  end if;

  select *
    into o
    from public.online_store_orders
   where id = j.order_id
     and business_id = j.business_id;

  if not found then
    return jsonb_build_object('status', 'not_found');
  end if;

  select coalesce(
    jsonb_agg(
      jsonb_build_object(
        'status', event_status,
        'at', created_at
      )
      order by created_at
    ),
    '[]'::jsonb
  )
    into ev
    from public.delivery_events
   where delivery_job_id = j.id
     and business_id = j.business_id;

  return jsonb_build_object(
    'status', 'success',
    'tracking', jsonb_build_object(
      'tracking_code', j.tracking_code,
      'order_number', o.order_number,
      'delivery_status', j.delivery_status,
      'rider_assigned', j.rider_id is not null,
      'delivery_fee', j.delivery_fee,
      'created_at', j.created_at,
      'updated_at', j.updated_at,
      'delivered_at', j.delivered_at,
      'events', ev
    )
  );
end;
$function$;

revoke all on function public.get_public_delivery_tracking(text) from public;
grant execute on function public.get_public_delivery_tracking(text) to anon, authenticated;

-- The storefront frontend calls v3. Keep v1/v2 available only to signed-in
-- operators during transition; anonymous customers must use the validated v3 API.
revoke all on function public.submit_public_store_order(
  text, text, text, text, jsonb, text, text
) from public, anon;
grant execute on function public.submit_public_store_order(
  text, text, text, text, jsonb, text, text
) to authenticated;

revoke all on function public.submit_public_store_order_v2(
  text, text, text, text, jsonb, text, text, text, text, text
) from public, anon;
grant execute on function public.submit_public_store_order_v2(
  text, text, text, text, jsonb, text, text, text, text, text
) to authenticated;

-- This consent helper is referenced by trusted database functions and triggers,
-- not by the browser. Do not expose a public endpoint for probing consent state.
revoke execute on function public.football_player_discovery_has_consent(uuid, boolean)
  from anon;
