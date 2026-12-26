-- Include the learner's own submitted response in their scoped portal payload.
DO $$
DECLARE v_def text; v_old text; v_new text;
BEGIN
  SELECT pg_get_functiondef('public.school_student_learning_data()'::regprocedure) INTO v_def;
  v_old := '''submission_status'',sub.status,''submitted_at'',sub.submitted_at,';
  v_new := '''submission_status'',sub.status,''submitted_at'',sub.submitted_at,''submission_text'',sub.submission_text,';
  IF v_def IS NULL OR position(v_old in v_def)=0 THEN RAISE EXCEPTION 'School learner submission payload anchor missing'; END IF;
  EXECUTE replace(v_def,v_old,v_new);

  SELECT pg_get_functiondef('public.campus_student_learning_data()'::regprocedure) INTO v_def;
  IF v_def IS NULL OR position(v_old in v_def)=0 THEN RAISE EXCEPTION 'Campus learner submission payload anchor missing'; END IF;
  EXECUTE replace(v_def,v_old,v_new);
END $$;

CREATE OR REPLACE FUNCTION public.school_teacher_return_assignment_submission(
  p_submission_id uuid,p_feedback text
)
RETURNS uuid LANGUAGE plpgsql SECURITY DEFINER SET search_path TO ''
AS $function$
DECLARE v_sub public.school_assignment_submissions%rowtype; v_assignment public.school_assignments%rowtype; v_staff public.school_staff%rowtype;
BEGIN
  IF auth.uid() IS NULL THEN RAISE EXCEPTION 'Sign in required'; END IF;
  SELECT * INTO v_sub FROM public.school_assignment_submissions WHERE id=p_submission_id FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'Submission not found'; END IF;
  SELECT * INTO v_assignment FROM public.school_assignments
  WHERE id=v_sub.assignment_id AND business_id=v_sub.business_id;
  IF NOT FOUND THEN RAISE EXCEPTION 'Assignment not found'; END IF;

  IF NOT public.has_business_role(v_sub.business_id,ARRAY['owner','admin','manager']::public.business_role[]) THEN
    SELECT st.* INTO v_staff
    FROM public.school_staff st
    JOIN public.school_memberships sm ON sm.business_id=st.business_id AND sm.user_id=st.user_id
    JOIN public.school_teacher_assignments ta ON ta.business_id=st.business_id AND ta.staff_id=st.id
    WHERE st.business_id=v_sub.business_id AND st.user_id=auth.uid()
      AND st.employment_status='active' AND sm.is_active=true AND sm.school_role='teacher'
      AND ta.class_id=v_assignment.class_id AND ta.subject_id=v_assignment.subject_id
    LIMIT 1;
    IF NOT FOUND THEN RAISE EXCEPTION 'You are not assigned to this class and subject'; END IF;
  END IF;

  UPDATE public.school_assignment_submissions
  SET status='returned',score=NULL,feedback=nullif(trim(coalesce(p_feedback,'')),''),
      graded_by=auth.uid(),updated_at=now()
  WHERE id=p_submission_id AND business_id=v_sub.business_id;
  RETURN p_submission_id;
END;
$function$;

CREATE OR REPLACE FUNCTION public.campus_lecturer_return_assignment_submission(
  p_submission_id uuid,p_feedback text
)
RETURNS uuid LANGUAGE plpgsql SECURITY DEFINER SET search_path TO ''
AS $function$
DECLARE v_sub public.campus_assignment_submissions%rowtype; v_assignment public.campus_assignments%rowtype; v_staff public.campus_staff%rowtype;
BEGIN
  IF auth.uid() IS NULL THEN RAISE EXCEPTION 'Sign in required'; END IF;
  SELECT * INTO v_sub FROM public.campus_assignment_submissions WHERE id=p_submission_id FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'Submission not found'; END IF;
  SELECT * INTO v_assignment FROM public.campus_assignments
  WHERE id=v_sub.assignment_id AND business_id=v_sub.business_id;
  IF NOT FOUND THEN RAISE EXCEPTION 'Assignment not found'; END IF;

  IF NOT public.has_business_role(v_sub.business_id,ARRAY['owner','admin','manager']::public.business_role[]) THEN
    SELECT st.* INTO v_staff FROM public.campus_staff st
    JOIN public.campus_course_sections sec ON sec.business_id=st.business_id AND sec.instructor_staff_id=st.id
    WHERE st.business_id=v_sub.business_id AND st.user_id=auth.uid()
      AND st.staff_role='lecturer' AND st.employment_status='active'
      AND sec.id=v_assignment.section_id LIMIT 1;
    IF NOT FOUND THEN RAISE EXCEPTION 'You are not assigned to this course section'; END IF;
  END IF;

  UPDATE public.campus_assignment_submissions
  SET status='returned',score=NULL,feedback=nullif(trim(coalesce(p_feedback,'')),''),
      graded_by=auth.uid(),graded_at=now(),updated_at=now()
  WHERE id=p_submission_id AND business_id=v_sub.business_id;
  RETURN p_submission_id;
END;
$function$;

REVOKE ALL ON FUNCTION public.school_teacher_return_assignment_submission(uuid,text) FROM PUBLIC,anon;
REVOKE ALL ON FUNCTION public.campus_lecturer_return_assignment_submission(uuid,text) FROM PUBLIC,anon;
GRANT EXECUTE ON FUNCTION public.school_teacher_return_assignment_submission(uuid,text) TO authenticated;
GRANT EXECUTE ON FUNCTION public.campus_lecturer_return_assignment_submission(uuid,text) TO authenticated;
