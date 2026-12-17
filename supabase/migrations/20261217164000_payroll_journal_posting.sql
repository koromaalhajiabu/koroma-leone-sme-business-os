begin;

-- Dedicated payroll accounts. Existing account codes are untouched.
insert into public.chart_of_accounts(
  business_id,account_code,account_name,account_type,normal_balance,is_system
)
select b.id,'6200','Salaries and wages','expense','debit',true
from public.businesses b
on conflict (business_id,account_code) do nothing;

insert into public.chart_of_accounts(
  business_id,account_code,account_name,account_type,normal_balance,is_system
)
select b.id,'2110','Payroll tax deductions payable','liability','credit',true
from public.businesses b
on conflict (business_id,account_code) do nothing;

insert into public.chart_of_accounts(
  business_id,account_code,account_name,account_type,normal_balance,is_system
)
select b.id,'2120','Other payroll deductions payable','liability','credit',true
from public.businesses b
on conflict (business_id,account_code) do nothing;

insert into public.chart_of_accounts(
  business_id,account_code,account_name,account_type,normal_balance,is_system
)
select b.id,'2130','Net wages payable','liability','credit',true
from public.businesses b
on conflict (business_id,account_code) do nothing;

create or replace function public.post_payroll_run_journals(
  p_business_id uuid,
  p_payroll_run_id uuid
) returns jsonb
language plpgsql
security definer
set search_path = ''
as $function$
declare
  v_run public.payroll_runs%rowtype;
  v_item_count integer;
  v_gross numeric(18,2);
  v_tax numeric(18,2);
  v_other numeric(18,2);
  v_net numeric(18,2);
  v_accrual_id uuid;
  v_payment_id uuid;
  v_lines jsonb;
  v_bad_accounts integer;
begin
  if auth.uid() is null then
    raise exception 'Authentication required';
  end if;
  if not public.has_business_role(
    p_business_id,array['owner','admin','accountant']::public.business_role[]
  ) then
    raise exception 'Only an owner, administrator or accountant can post payroll journals';
  end if;

  select * into v_run
  from public.payroll_runs
  where id=p_payroll_run_id and business_id=p_business_id
  for update;
  if not found then
    raise exception 'Payroll run not found in this business';
  end if;
  if v_run.status not in ('approved','paid') then
    raise exception 'Only an approved or paid payroll run can be posted to accounting';
  end if;

  select
    count(*)::integer,
    round(coalesce(sum(gross_pay),0),2),
    round(coalesce(sum(tax_deduction),0),2),
    round(coalesce(sum(other_deductions),0),2),
    round(coalesce(sum(net_pay),0),2),
    count(*) filter(where net_pay is null)::integer
  into v_item_count,v_gross,v_tax,v_other,v_net,v_bad_accounts
  from public.payroll_items
  where business_id=p_business_id and payroll_run_id=p_payroll_run_id;

  if v_item_count=0 then
    raise exception 'Payroll run has no itemised employee records';
  end if;
  if v_bad_accounts>0 then
    raise exception 'One or more payroll items have no calculated net pay';
  end if;
  if abs(v_gross-coalesce(v_run.gross_total,0))>0.01
     or abs((v_tax+v_other)-coalesce(v_run.deduction_total,0))>0.01
     or abs(v_net-coalesce(v_run.net_total,0))>0.01
     or abs(v_net-(v_gross-v_tax-v_other))>0.01 then
    raise exception 'Payroll item totals do not reconcile to the approved payroll run';
  end if;
  if v_gross<=0 then
    raise exception 'Payroll run gross total must be greater than zero';
  end if;

  if v_run.status='paid' then
    if v_run.paid_at is null then
      raise exception 'Paid payroll run is missing its payment timestamp';
    end if;
    if exists(
      select 1 from public.payroll_items
      where business_id=p_business_id
        and payroll_run_id=p_payroll_run_id
        and (payment_status<>'paid' or nullif(trim(coalesce(payment_reference,'')),'') is null)
    ) then
      raise exception 'Every payroll item must be marked paid and have a payment reference before settlement posting';
    end if;
  end if;

  perform public.seed_default_chart_of_accounts(p_business_id);

  insert into public.chart_of_accounts(
    business_id,account_code,account_name,account_type,normal_balance,is_system
  ) values
    (p_business_id,'6200','Salaries and wages','expense','debit',true),
    (p_business_id,'2110','Payroll tax deductions payable','liability','credit',true),
    (p_business_id,'2120','Other payroll deductions payable','liability','credit',true),
    (p_business_id,'2130','Net wages payable','liability','credit',true)
  on conflict (business_id,account_code) do nothing;

  select count(*) into v_bad_accounts
  from (
    values
      ('6200','expense','debit'),
      ('2110','liability','credit'),
      ('2120','liability','credit'),
      ('2130','liability','credit')
  ) as expected(code,account_type,normal_balance)
  left join public.chart_of_accounts a
    on a.business_id=p_business_id
   and a.account_code=expected.code
   and a.account_type=expected.account_type
   and a.normal_balance=expected.normal_balance
   and a.is_active
  where a.id is null;
  if v_bad_accounts>0 then
    raise exception 'One or more payroll ledger accounts are missing or configured with an incompatible account type';
  end if;

  select id into v_accrual_id
  from public.journal_entries
  where business_id=p_business_id
    and source_type='payroll_accrual'
    and source_id=p_payroll_run_id::text;

  if v_accrual_id is null then
    v_lines:=jsonb_build_array(
      jsonb_build_object('code','6200','debit',v_gross,'credit',0,'description','Gross salaries and wages · payroll run '||p_payroll_run_id::text)
    );
    if v_tax>0 then
      v_lines:=v_lines||jsonb_build_array(
        jsonb_build_object('code','2110','debit',0,'credit',v_tax,'description','Statutory payroll deductions payable')
      );
    end if;
    if v_other>0 then
      v_lines:=v_lines||jsonb_build_array(
        jsonb_build_object('code','2120','debit',0,'credit',v_other,'description','Other payroll deductions payable')
      );
    end if;
    if v_net>0 then
      v_lines:=v_lines||jsonb_build_array(
        jsonb_build_object('code','2130','debit',0,'credit',v_net,'description','Net wages payable')
      );
    end if;
    if jsonb_array_length(v_lines)<2 then
      raise exception 'Payroll accrual does not contain balanced debit and credit lines';
    end if;

    v_accrual_id:=public.post_system_journal(
      p_business_id,
      v_run.period_end,
      'Payroll accrual · '||v_run.period_start::text||' to '||v_run.period_end::text,
      'payroll_accrual',
      p_payroll_run_id::text,
      v_lines
    );
  end if;

  if v_run.status='paid' and v_net>0 then
    select id into v_payment_id
    from public.journal_entries
    where business_id=p_business_id
      and source_type='payroll_payment'
      and source_id=p_payroll_run_id::text;

    if v_payment_id is null then
      v_payment_id:=public.post_system_journal(
        p_business_id,
        v_run.paid_at::date,
        'Payroll settlement · '||v_run.pay_date::text,
        'payroll_payment',
        p_payroll_run_id::text,
        jsonb_build_array(
          jsonb_build_object('code','2130','debit',v_net,'credit',0,'description','Settle net wages payable'),
          jsonb_build_object('code','1000','debit',0,'credit',v_net,'description','Payroll paid from cash / bank')
        )
      );
    end if;
  end if;

  return jsonb_build_object(
    'status','posted',
    'payroll_run_id',p_payroll_run_id,
    'accrual_journal_id',v_accrual_id,
    'payment_journal_id',v_payment_id,
    'gross_total',v_gross,
    'tax_deductions',v_tax,
    'other_deductions',v_other,
    'net_total',v_net,
    'settlement_posted',v_payment_id is not null
  );
end;
$function$;

revoke all on function public.post_payroll_run_journals(uuid,uuid) from public,anon,authenticated;
grant execute on function public.post_payroll_run_journals(uuid,uuid) to authenticated;

commit;
