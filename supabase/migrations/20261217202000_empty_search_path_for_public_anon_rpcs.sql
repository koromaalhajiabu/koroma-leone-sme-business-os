-- Tighten search_path for intentionally public SECURITY DEFINER RPCs.
-- These endpoints remain public; their table references are schema-qualified.
-- An empty search_path reduces name-resolution risk without changing their result payloads.

alter function public.get_public_league_directory()
  set search_path = '';

alter function public.get_public_league_snapshot(uuid)
  set search_path = '';

alter function public.school_get_public_portal_profile(uuid)
  set search_path = '';

alter function public.school_student_portal_enabled(text)
  set search_path = '';
