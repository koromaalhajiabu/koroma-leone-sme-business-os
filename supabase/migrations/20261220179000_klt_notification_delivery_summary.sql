create or replace function public.get_klt_notification_delivery_summary()
returns jsonb
language plpgsql
stable
security definer
set search_path=''
as $function$
declare
  v_summary jsonb;
begin
  if auth.uid() is null or not public.is_platform_developer() then
    raise exception 'Koroma Leone Tech Developer access required';
  end if;

  select jsonb_build_object(
    'period_days',30,
    'total',count(*),
    'queued',count(*) filter(where status='queued'),
    'sending',count(*) filter(where status='sending'),
    'sent',count(*) filter(where status='sent'),
    'blocked',count(*) filter(where status='blocked'),
    'failed',count(*) filter(where status='failed'),
    'accepted',count(*) filter(where delivery_status='accepted'),
    'delivered',count(*) filter(where delivery_status='delivered'),
    'undelivered',count(*) filter(where delivery_status in ('undelivered','bounced','complained')),
    'channels',coalesce(jsonb_agg(jsonb_build_object(
      'channel',channel,
      'queued',channel_queued,
      'sending',channel_sending,
      'sent',channel_sent,
      'blocked',channel_blocked,
      'failed',channel_failed,
      'delivered',channel_delivered
    )) filter(where channel is not null),'[]'::jsonb),
    'generated_at',now()
  ) into v_summary
  from (
    select q.*,
      count(*) filter(where status='queued') over(partition by channel) as channel_queued,
      count(*) filter(where status='sending') over(partition by channel) as channel_sending,
      count(*) filter(where status='sent') over(partition by channel) as channel_sent,
      count(*) filter(where status='blocked') over(partition by channel) as channel_blocked,
      count(*) filter(where status='failed') over(partition by channel) as channel_failed,
      count(*) filter(where delivery_status='delivered') over(partition by channel) as channel_delivered
    from public.notification_delivery_queue q
    where created_at>=now()-interval '30 days'
  ) x;

  return coalesce(v_summary,'{}'::jsonb);
end;
$function$;

revoke all on function public.get_klt_notification_delivery_summary() from public,anon;
grant execute on function public.get_klt_notification_delivery_summary() to authenticated;
