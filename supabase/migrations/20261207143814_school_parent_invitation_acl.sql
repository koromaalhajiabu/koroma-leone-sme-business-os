-- Parent invitations contain student identifiers, guardian contacts and bearer tokens.
-- Keep table access authenticated and school-manager-only through the existing RLS policy.
revoke all on table public.school_parent_invitations from anon, public;
grant select, insert, update on table public.school_parent_invitations to authenticated;
