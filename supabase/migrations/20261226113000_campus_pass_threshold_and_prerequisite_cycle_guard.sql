-- Campus Registrar 2.1: configurable passing threshold and cycle-safe prerequisites.
ALTER TABLE public.campus_academic_standing_rules
  ADD COLUMN IF NOT EXISTS minimum_pass_gpa numeric NOT NULL DEFAULT 1.00;

ALTER TABLE public.campus_academic_standing_rules
  DROP CONSTRAINT IF EXISTS campus_standing_minimum_pass_gpa_check;

ALTER TABLE public.campus_academic_standing_rules
  ADD CONSTRAINT campus_standing_minimum_pass_gpa_check
  CHECK (minimum_pass_gpa >= 0 AND minimum_pass_gpa <= 4);

CREATE OR REPLACE FUNCTION public.campus_guard_prerequisite_cycle()
RETURNS trigger
LANGUAGE plpgsql
SET search_path TO ''
AS $function$
BEGIN
  IF NEW.course_id = NEW.prerequisite_course_id THEN
    RAISE EXCEPTION 'A course cannot be its own prerequisite';
  END IF;

  PERFORM pg_catalog.pg_advisory_xact_lock(
    pg_catalog.hashtextextended(NEW.business_id::text, 0::bigint)
  );

  IF EXISTS (
    WITH RECURSIVE prerequisite_path(course_id) AS (
      SELECT NEW.prerequisite_course_id
      UNION
      SELECT p.prerequisite_course_id
      FROM public.campus_course_prerequisites p
      JOIN prerequisite_path path ON p.course_id = path.course_id
      WHERE p.business_id = NEW.business_id
        AND p.id IS DISTINCT FROM NEW.id
    )
    SELECT 1 FROM prerequisite_path WHERE course_id = NEW.course_id
  ) THEN
    RAISE EXCEPTION 'This prerequisite would create a circular course dependency';
  END IF;

  RETURN NEW;
END;
$function$;

CREATE TRIGGER campus_registrar_prerequisite_cycle_guard
BEFORE INSERT OR UPDATE OF business_id, course_id, prerequisite_course_id
ON public.campus_course_prerequisites
FOR EACH ROW
EXECUTE FUNCTION public.campus_guard_prerequisite_cycle();

REVOKE ALL PRIVILEGES ON FUNCTION public.campus_guard_prerequisite_cycle()
  FROM PUBLIC, anon, authenticated;
