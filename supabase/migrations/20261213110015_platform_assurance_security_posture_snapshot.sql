-- Developer-only, read-only inventory of project-wide security posture.
-- Public-facing SECURITY DEFINER RPCs are listed for review, not revoked automatically.
create or replace function public.get_platform_security_posture()
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $function$
declare
  v_result jsonb;
begin
  if not public.is_platform_developer() then
    raise exception 'Developer access required';
  end if;

  select jsonb_build_object(
    'checked_at', now(),
    'public_table_count', (
      select count(*)::integer
      from pg_catalog.pg_class c
      join pg_catalog.pg_namespace n on n.oid = c.relnamespace
      where n.nspname = 'public' and c.relkind in ('r','p')
    ),
    'public_tables_without_rls', coalesce((
      select jsonb_agg(c.relname order by c.relname)
      from pg_catalog.pg_class c
      join pg_catalog.pg_namespace n on n.oid = c.relnamespace
      where n.nspname = 'public'
        and c.relkind in ('r','p')
        and not c.relrowsecurity
    ), '[]'::jsonb),
    'public_rls_policy_count', (
      select count(*)::integer
      from pg_catalog.pg_policy pol
      join pg_catalog.pg_class c on c.oid = pol.polrelid
      join pg_catalog.pg_namespace n on n.oid = c.relnamespace
      where n.nspname = 'public'
    ),
    'public_security_definer_anon_functions', coalesce((
      select jsonb_agg(
        jsonb_build_object(
          'name', p.proname,
          'signature', p.proname || '(' || pg_catalog.pg_get_function_identity_arguments(p.oid) || ')'
        ) order by p.proname
      )
      from pg_catalog.pg_proc p
      join pg_catalog.pg_namespace n on n.oid = p.pronamespace
      where n.nspname = 'public'
        and p.prosecdef
        and pg_catalog.has_function_privilege('anon', p.oid, 'EXECUTE')
    ), '[]'::jsonb),
    'extensions_in_public', coalesce((
      select jsonb_agg(e.extname order by e.extname)
      from pg_catalog.pg_extension e
      join pg_catalog.pg_namespace n on n.oid = e.extnamespace
      where n.nspname = 'public'
    ), '[]'::jsonb)
  ) into v_result;

  return v_result;
end;
$function$;

revoke all on function public.get_platform_security_posture() from public, anon;
grant execute on function public.get_platform_security_posture() to authenticated;
