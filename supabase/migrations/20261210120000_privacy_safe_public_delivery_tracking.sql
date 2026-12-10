-- Privacy hardening for public delivery tracking.
-- Keeps tracking progress available while excluding customer addresses,
-- rider identities/contact details, and free-text event notes.
-- Existing delivery records and internal authenticated workflows are unchanged.

create or replace function public.get_public_delivery_tracking(p_tracking_code text)
returns jsonb
language plpgsql
stable
security definer
set search_path = public, pg_temp
as $$
declare
  j public.delivery_jobs%rowtype;
  o public.online_store_orders%rowtype;
  ev jsonb;
begin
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
   where id = j.order_id;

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
   where delivery_job_id = j.id;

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
$$;

-- Public tracking remains intentionally available by tracking code.
grant execute on function public.get_public_delivery_tracking(text) to anon, authenticated;
