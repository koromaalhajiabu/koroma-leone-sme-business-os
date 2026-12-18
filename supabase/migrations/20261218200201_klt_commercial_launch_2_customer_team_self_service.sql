-- KLT Commercial Launch 2.0: customer self-service team access.
-- Only active workspace owners and administrators can use these routines.
-- Existing workspace owner membership is immutable through this customer workflow.

create or replace function public.get_business_customer_team(p_business_id uuid)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $function$
declare
  v_team jsonb;
begin
  if auth.uid() is null then
    raise exception 'Authentication required';
  end if;

  if p_business_id is null
     or not public.has_business_role(
       p_business_id,
       array['owner','admin']::public.business_role[]
     ) then
    raise exception 'Only an active workspace owner or administrator can view team access';
  end if;

  select coalesce(
    jsonb_agg(
      jsonb_build_object(
        'user_id', bm.user_id,
        'email', u.email,
        'full_name', pr.full_name,
        'role', bm.role::text,
        'is_active', bm.is_active,
        'created_at', bm.created_at
      )
      order by case when bm.role = 'owner' then 0 else 1 end, lower(coalesce(u.email,''))
    ),
    '[]'::jsonb
  )
  into v_team
  from public.business_members bm
  left join auth.users u on u.id = bm.user_id
  left join public.profiles pr on pr.id = bm.user_id
  where bm.business_id = p_business_id;

  return v_team;
end;
$function$;

create or replace function public.manage_business_customer_team_member(
  p_business_id uuid,
  p_email text,
  p_role public.business_role,
  p_is_active boolean
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $function$
declare
  v_user_id uuid;
  v_existing_role public.business_role;
  v_email text;
begin
  if auth.uid() is null then
    raise exception 'Authentication required';
  end if;

  if p_business_id is null
     or not public.has_business_role(
       p_business_id,
       array['owner','admin']::public.business_role[]
     ) then
    raise exception 'Only an active workspace owner or administrator can manage team access';
  end if;

  v_email := lower(btrim(coalesce(p_email,'')));
  if v_email = '' or length(v_email) > 254 or v_email !~ '^[^[:space:]@]+@[^[:space:]@]+\.[^[:space:]@]+$' then
    raise exception 'Enter a valid registered email address';
  end if;

  if p_role is null or p_role::text not in ('admin','manager','cashier','storekeeper','accountant','viewer') then
    raise exception 'Choose an allowed staff role. The business owner role cannot be assigned here.';
  end if;

  if p_is_active is null then
    raise exception 'Choose whether this team member should be active';
  end if;

  select u.id
    into v_user_id
  from auth.users u
  where lower(u.email) = v_email
    and u.email_confirmed_at is not null;

  if v_user_id is null then
    raise exception 'No email-confirmed Koroma Leone account was found for this email. The person must register and confirm their email first.';
  end if;

  if v_user_id = auth.uid() then
    raise exception 'Use your own account settings; you cannot change your own team membership here.';
  end if;

  select bm.role
    into v_existing_role
  from public.business_members bm
  where bm.business_id = p_business_id
    and bm.user_id = v_user_id
  for update;

  if found and v_existing_role = 'owner' then
    raise exception 'The workspace owner cannot be changed or deactivated through team access management.';
  end if;

  insert into public.business_members(
    business_id, user_id, role, is_active, invited_by
  )
  values(
    p_business_id, v_user_id, p_role, p_is_active, auth.uid()
  )
  on conflict (business_id, user_id) do update
    set role = excluded.role,
        is_active = excluded.is_active,
        invited_by = case
          when public.business_members.is_active is distinct from excluded.is_active
            or public.business_members.role is distinct from excluded.role
          then auth.uid()
          else public.business_members.invited_by
        end;

  insert into public.audit_logs(
    business_id, actor_user_id, action, entity_table, entity_id, details
  )
  values(
    p_business_id,
    auth.uid(),
    case when p_is_active then 'customer_team_member_enabled' else 'customer_team_member_disabled' end,
    'business_members',
    v_user_id::text,
    jsonb_build_object(
      'email', v_email,
      'role', p_role::text,
      'active', p_is_active
    )
  );

  return jsonb_build_object(
    'success', true,
    'email', v_email,
    'role', p_role::text,
    'is_active', p_is_active
  );
end;
$function$;

revoke all on function public.get_business_customer_team(uuid) from public, anon;
revoke all on function public.manage_business_customer_team_member(uuid,text,public.business_role,boolean) from public, anon;
grant execute on function public.get_business_customer_team(uuid) to authenticated;
grant execute on function public.manage_business_customer_team_member(uuid,text,public.business_role,boolean) to authenticated;
