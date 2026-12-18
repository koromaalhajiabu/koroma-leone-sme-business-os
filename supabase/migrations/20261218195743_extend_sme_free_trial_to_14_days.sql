-- Extend the Koroma Leone SME Business OS one-time Professional trial to 14 days.
-- The separate SLFA League App is not part of this database or subscription policy.
-- The existing one-free-trial-per-account rule and seven-day paid-renewal grace period remain unchanged.

do $migration$
declare
  v_definition text;
begin
  v_definition := pg_get_functiondef('public.create_business(text,text,text)'::regprocedure);

  if position('interval ''7 days''' in v_definition) = 0
     or position('''trial_days'',7' in v_definition) = 0 then
    raise exception 'create_business did not match the expected seven-day trial definition; no change applied';
  end if;

  v_definition := replace(v_definition, 'interval ''7 days''', 'interval ''14 days''');
  v_definition := replace(v_definition, '''trial_days'',7', '''trial_days'',14');
  execute v_definition;

  v_definition := pg_get_functiondef('public.review_platform_business_application(uuid,text,text)'::regprocedure);

  if position('interval ''7 days''' in v_definition) = 0
     or position('''trial_days'',case when v_trial_granted then 7 else 0 end' in v_definition) = 0 then
    raise exception 'review_platform_business_application did not match the expected seven-day trial definition; no change applied';
  end if;

  v_definition := replace(v_definition, 'interval ''7 days''', 'interval ''14 days''');
  v_definition := replace(
    v_definition,
    '''trial_days'',case when v_trial_granted then 7 else 0 end',
    '''trial_days'',case when v_trial_granted then 14 else 0 end'
  );
  execute v_definition;
end;
$migration$;
