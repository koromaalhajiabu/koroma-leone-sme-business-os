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
  v_actor_role public.business_role;
  v_existing_role public.business_role;
  v_email text;
begin
  if auth.uid() is null then
    raise exception 'Authentication required';
  end if;

  if p_business_id is null then
    raise exception 'Business workspace is required';
  end if;

  select bm.role
    into v_actor_role
  from public.business_members bm
  where bm.business_id = p_business_id
    and bm.user_id = auth.uid()
    and bm.is_active = true;

  if v_actor_role is null or v_actor_role not in ('owner','admin') then
    raise exception 'Only an active workspace owner or administrator can manage team access';
  end if;

  v_email := lower(btrim(coalesce(p_email,'')));
  if v_email = '' or length(v_email) > 254 or v_email !~ '^[^[:space:]@]+@[^[:space:]@]+\.[^[:space:]@]+$' then
    raise exception 'Enter a valid registered email address';
  end if;

  if p_role is null or p_role::text not in ('admin','manager','cashier','storekeeper','accountant','viewer') then
    raise exception 'Choose an allowed staff role. The business owner role cannot be assigned here.';
  end if;

  if v_actor_role = 'admin' and p_role = 'admin' then
    raise exception 'Only the workspace owner can grant administrator access';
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

  if found and v_existing_role = 'admin' and v_actor_role <> 'owner' then
    raise exception 'Only the workspace owner can change or deactivate another administrator';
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
        invited_by = auth.uid();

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
