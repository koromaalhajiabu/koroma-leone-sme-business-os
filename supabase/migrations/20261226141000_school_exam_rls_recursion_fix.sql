-- Remove circular RLS dependencies between school_exams and school_exam_results.
-- Both helpers are private, stable, SECURITY DEFINER checks owned by postgres.
-- Their owner bypasses RLS on these tables (FORCE ROW LEVEL SECURITY is off),
-- preventing a policy on one table from re-entering the other table's policy.

CREATE OR REPLACE FUNCTION private.school_guardian_can_view_exam(
  p_business_id uuid,
  p_exam_id uuid
)
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path TO ''
AS $function$
  SELECT auth.uid() IS NOT NULL
    AND EXISTS (
      SELECT 1
      FROM public.school_exam_results er
      JOIN public.school_guardian_links gl
        ON gl.business_id = er.business_id
       AND gl.student_id = er.student_id
      WHERE er.business_id = p_business_id
        AND er.exam_id = p_exam_id
        AND gl.guardian_user_id = auth.uid()
        AND gl.is_active = true
        AND gl.can_view_results = true
    );
$function$;

CREATE OR REPLACE FUNCTION private.school_guardian_can_view_exam_result(
  p_business_id uuid,
  p_exam_id uuid,
  p_student_id uuid
)
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path TO ''
AS $function$
  SELECT auth.uid() IS NOT NULL
    AND EXISTS (
      SELECT 1
      FROM public.school_exams ex
      JOIN public.school_guardian_links gl
        ON gl.business_id = ex.business_id
       AND gl.student_id = p_student_id
      WHERE ex.business_id = p_business_id
        AND ex.id = p_exam_id
        AND ex.assessment_status = 'published'
        AND gl.guardian_user_id = auth.uid()
        AND gl.is_active = true
        AND gl.can_view_results = true
    );
$function$;

-- Keep the helper functions unavailable to anonymous users and directly
-- callable only by authenticated sessions that evaluate the RLS policies.
REVOKE ALL ON FUNCTION private.school_guardian_can_view_exam(uuid, uuid)
  FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION private.school_guardian_can_view_exam_result(uuid, uuid, uuid)
  FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION private.school_guardian_can_view_exam(uuid, uuid)
  TO authenticated;
GRANT EXECUTE ON FUNCTION private.school_guardian_can_view_exam_result(uuid, uuid, uuid)
  TO authenticated;

-- Guardian access rules are unchanged; only the cross-table evaluation path
-- is moved behind the private, RLS-bypassing helper functions.
DROP POLICY IF EXISTS school_exams_guardian_read ON public.school_exams;
CREATE POLICY school_exams_guardian_read
  ON public.school_exams
  FOR SELECT
  TO authenticated
  USING (
    assessment_status = 'published'
    AND private.school_guardian_can_view_exam(business_id, id)
  );

DROP POLICY IF EXISTS school_exam_results_guardian_read ON public.school_exam_results;
CREATE POLICY school_exam_results_guardian_read
  ON public.school_exam_results
  FOR SELECT
  TO authenticated
  USING (
    private.school_guardian_can_view_exam_result(business_id, exam_id, student_id)
  );
