-- Secure guardian onboarding: invitation redemption requires a confirmed email
-- address that exactly matches the address recorded by school administration.
create or replace function public.school_redeem_parent_invitation(p_invite_code uuid)
returns table(business_id uuid, student_id uuid, guardian_link_id uuid)
language plpgsql
security definer
set search_path = public, pg_temp
as $function$
declare
  v_invitation public.school_parent_invitations%rowtype;
  v_user_id uuid := auth.uid();
  v_email text;
  v_email_confirmed_at timestamptz;
  v_link_id uuid;
begin
  if v_user_id is null then
    raise exception 'Please sign in before accepting this invitation.';
  end if;

  select lower(trim(u.email)), u.email_confirmed_at
    into v_email, v_email_confirmed_at
  from auth.users u
  where u.id = v_user_id;

  if v_email_confirmed_at is null then
    raise exception 'Confirm your email address before accepting a parent invitation.';
  end if;

  select *
    into v_invitation
  from public.school_parent_invitations
  where invite_code = p_invite_code
    and accepted_at is null
    and expires_at > now()
  for update;

  if not found then
    raise exception 'This invitation is invalid, expired or already used.';
  end if;

  if v_invitation.guardian_email is null
     or btrim(v_invitation.guardian_email) = '' then
    raise exception 'This invitation requires a verified guardian email. Contact the school to update the guardian contact details.';
  end if;

  if lower(trim(v_invitation.guardian_email)) <> coalesce(v_email, '') then
    raise exception 'Sign in using the verified email address associated with this invitation.';
  end if;

  insert into public.school_guardian_links (
    business_id, student_id, guardian_user_id, relationship, is_primary,
    can_view_attendance, can_view_results, can_view_fees, is_active
  )
  values (
    v_invitation.business_id, v_invitation.student_id, v_user_id,
    v_invitation.relationship, false, true, true, true, true
  )
  on conflict (business_id, student_id, guardian_user_id)
  do update set
    relationship = excluded.relationship,
    is_active = true
  returning id into v_link_id;

  update public.school_parent_invitations
  set accepted_at = now(), accepted_by = v_user_id
  where id = v_invitation.id;

  return query
  select v_invitation.business_id, v_invitation.student_id, v_link_id;
end;
$function$;

revoke all on function public.school_redeem_parent_invitation(uuid) from public, anon;
grant execute on function public.school_redeem_parent_invitation(uuid) to authenticated;
