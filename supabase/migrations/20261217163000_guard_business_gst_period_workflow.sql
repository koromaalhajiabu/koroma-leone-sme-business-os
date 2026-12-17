create or replace function public.guard_business_gst_period()
returns trigger
language plpgsql
security invoker
set search_path = ''
as $function$
declare
  v_profile public.business_tax_profiles%rowtype;
begin
  if auth.uid() is null then
    raise exception 'An authenticated finance user is required';
  end if;
  if not public.has_business_role(
    new.business_id,array['owner','admin','accountant']::public.business_role[]
  ) then
    raise exception 'Only an owner, administrator or accountant can manage GST worksheets';
  end if;

  if tg_op = 'INSERT' then
    if new.return_status <> 'draft' then
      raise exception 'New GST worksheets must begin as draft';
    end if;
    select * into v_profile
    from public.business_tax_profiles
    where business_id = new.business_id;
    if not found or v_profile.gst_registration_status <> 'registered' then
      raise exception 'A verified GST-registered business tax profile is required before creating a worksheet';
    end if;
    if new.gst_rate_percent is distinct from v_profile.gst_rate_percent then
      raise exception 'The worksheet rate must match the active business GST profile';
    end if;
    if v_profile.gst_effective_date is not null and new.period_start < v_profile.gst_effective_date then
      raise exception 'The worksheet period starts before the recorded GST effective date';
    end if;
    return new;
  end if;

  if old.business_id <> new.business_id or old.tax_type <> new.tax_type then
    raise exception 'A tax worksheet cannot be moved to another business or tax type';
  end if;
  if old.return_status = 'paid' then
    raise exception 'A paid tax worksheet is immutable';
  end if;

  if old.return_status in ('reviewed','filed') and
    row(new.period_start,new.period_end,new.gst_rate_percent,new.standard_rated_sales,
        new.zero_rated_sales,new.exempt_sales,new.outside_scope_sales,
        new.eligible_input_gst,new.adjustments)
      is distinct from
    row(old.period_start,old.period_end,old.gst_rate_percent,old.standard_rated_sales,
        old.zero_rated_sales,old.exempt_sales,old.outside_scope_sales,
        old.eligible_input_gst,old.adjustments) then
    raise exception 'Financial figures and period dates are locked after review; prepare a new correction worksheet';
  end if;

  if old.return_status = 'draft' then
    if new.return_status not in ('draft','reviewed') then
      raise exception 'A draft must be reviewed before it can be filed';
    end if;
    if new.return_status = 'reviewed' and (new.reviewed_by is null or new.reviewed_at is null) then
      raise exception 'A reviewer and review timestamp are required';
    end if;
  elsif old.return_status = 'reviewed' then
    if new.return_status not in ('reviewed','filed') then
      raise exception 'A reviewed worksheet can only be filed';
    end if;
    if new.return_status = 'filed' and
      (nullif(trim(new.filing_reference),'') is null or new.filed_at is null) then
      raise exception 'A filing reference and filed timestamp are required';
    end if;
  elsif old.return_status = 'filed' then
    if new.return_status <> 'paid' then
      raise exception 'A filed worksheet can only progress to paid';
    end if;
    if nullif(trim(new.payment_reference),'') is null or new.paid_at is null then
      raise exception 'A payment reference and paid timestamp are required';
    end if;
  end if;

  return new;
end;
$function$;

revoke all on function public.guard_business_gst_period() from public, anon, authenticated;

drop trigger if exists trg_guard_business_gst_period on public.business_tax_periods;
create trigger trg_guard_business_gst_period
  before insert or update on public.business_tax_periods
  for each row execute function public.guard_business_gst_period();
