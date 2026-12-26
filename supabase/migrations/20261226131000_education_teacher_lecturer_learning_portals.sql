-- Scoped teaching workspace data endpoints for existing teacher and lecturer portals.
CREATE OR REPLACE FUNCTION public.school_teacher_learning_data()
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO ''
AS $function$
DECLARE v_staff public.school_staff%rowtype; v_result jsonb;
BEGIN
  IF auth.uid() IS NULL THEN RAISE EXCEPTION 'Sign in required'; END IF;

  SELECT st.* INTO v_staff
  FROM public.school_staff st
  JOIN public.school_memberships sm ON sm.business_id=st.business_id AND sm.user_id=st.user_id
  WHERE st.user_id=auth.uid() AND st.employment_status='active'
    AND sm.is_active=true AND sm.school_role='teacher'
  ORDER BY st.created_at DESC LIMIT 1;

  IF NOT FOUND THEN RAISE EXCEPTION 'No active teacher profile is linked to this account'; END IF;

  SELECT jsonb_build_object(
    'teacher',jsonb_build_object('id',v_staff.id,'first_name',v_staff.first_name,'last_name',v_staff.last_name),
    'teaching',coalesce((
      SELECT jsonb_agg(jsonb_build_object(
        'class_id',c.id,'class_name',c.name,'subject_id',su.id,'subject_name',su.name
      ) ORDER BY c.name,su.name)
      FROM public.school_teacher_assignments ta
      JOIN public.school_classes c ON c.id=ta.class_id AND c.business_id=ta.business_id
      JOIN public.school_subjects su ON su.id=ta.subject_id AND su.business_id=ta.business_id
      WHERE ta.business_id=v_staff.business_id AND ta.staff_id=v_staff.id AND c.is_active=true
    ),'[]'::jsonb),
    'lessons',coalesce((
      SELECT jsonb_agg(jsonb_build_object(
        'id',lp.id,'class_id',lp.class_id,'subject_id',lp.subject_id,
        'class_name',c.name,'subject_name',su.name,'lesson_title',lp.lesson_title,
        'learning_objectives',lp.learning_objectives,'planned_date',lp.planned_date,
        'duration_minutes',lp.duration_minutes,'status',lp.status
      ) ORDER BY lp.planned_date DESC NULLS LAST,lp.created_at DESC)
      FROM public.school_lesson_plans lp
      JOIN public.school_classes c ON c.id=lp.class_id AND c.business_id=lp.business_id
      JOIN public.school_subjects su ON su.id=lp.subject_id AND su.business_id=lp.business_id
      WHERE lp.business_id=v_staff.business_id AND EXISTS (
        SELECT 1 FROM public.school_teacher_assignments ta
        WHERE ta.business_id=lp.business_id AND ta.staff_id=v_staff.id
          AND ta.class_id=lp.class_id AND ta.subject_id=lp.subject_id
      )
    ),'[]'::jsonb),
    'resources',coalesce((
      SELECT jsonb_agg(jsonb_build_object(
        'id',r.id,'title',r.title,'description',r.description,'resource_type',r.resource_type,
        'class_id',r.class_id,'subject_id',r.subject_id,'external_url',r.external_url,
        'published',r.published
      ) ORDER BY r.created_at DESC)
      FROM public.school_learning_resources r
      WHERE r.business_id=v_staff.business_id AND EXISTS (
        SELECT 1 FROM public.school_teacher_assignments ta
        WHERE ta.business_id=r.business_id AND ta.staff_id=v_staff.id
          AND (r.class_id IS NULL OR ta.class_id=r.class_id)
          AND (r.subject_id IS NULL OR ta.subject_id=r.subject_id)
      )
    ),'[]'::jsonb),
    'assignments',coalesce((
      SELECT jsonb_agg(jsonb_build_object(
        'id',a.id,'title',a.title,'instructions',a.instructions,'learning_outcomes',a.learning_outcomes,
        'class_id',a.class_id,'subject_id',a.subject_id,'class_name',c.name,'subject_name',su.name,
        'lesson_plan_id',a.lesson_plan_id,'due_at',a.due_at,'max_score',a.max_score,'published',a.published
      ) ORDER BY a.due_at NULLS LAST,a.created_at DESC)
      FROM public.school_assignments a
      JOIN public.school_classes c ON c.id=a.class_id AND c.business_id=a.business_id
      JOIN public.school_subjects su ON su.id=a.subject_id AND su.business_id=a.business_id
      WHERE a.business_id=v_staff.business_id AND EXISTS (
        SELECT 1 FROM public.school_teacher_assignments ta
        WHERE ta.business_id=a.business_id AND ta.staff_id=v_staff.id
          AND ta.class_id=a.class_id AND ta.subject_id=a.subject_id
      )
    ),'[]'::jsonb),
    'submissions',coalesce((
      SELECT jsonb_agg(jsonb_build_object(
        'id',sub.id,'assignment_id',a.id,'assignment_title',a.title,
        'student_id',st.id,'student_name',st.first_name||' '||st.last_name,
        'admission_number',st.admission_number,'submission_text',sub.submission_text,
        'submitted_at',sub.submitted_at,'is_late',sub.is_late,'status',sub.status,
        'score',sub.score,'feedback',sub.feedback,'graded_by',sub.graded_by
      ) ORDER BY sub.submitted_at DESC)
      FROM public.school_assignment_submissions sub
      JOIN public.school_assignments a ON a.id=sub.assignment_id AND a.business_id=sub.business_id
      JOIN public.school_students st ON st.id=sub.student_id AND st.business_id=sub.business_id
      WHERE sub.business_id=v_staff.business_id AND EXISTS (
        SELECT 1 FROM public.school_teacher_assignments ta
        WHERE ta.business_id=a.business_id AND ta.staff_id=v_staff.id
          AND ta.class_id=a.class_id AND ta.subject_id=a.subject_id
      )
    ),'[]'::jsonb)
  ) INTO v_result;
  RETURN v_result;
END;
$function$;

CREATE OR REPLACE FUNCTION public.campus_lecturer_learning_data()
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO ''
AS $function$
DECLARE v_staff public.campus_staff%rowtype; v_result jsonb;
BEGIN
  IF auth.uid() IS NULL THEN RAISE EXCEPTION 'Sign in required'; END IF;
  SELECT * INTO v_staff FROM public.campus_staff
  WHERE user_id=auth.uid() AND staff_role='lecturer' AND employment_status='active'
  ORDER BY created_at DESC LIMIT 1;
  IF NOT FOUND THEN RAISE EXCEPTION 'No active lecturer profile is linked to this account'; END IF;

  SELECT jsonb_build_object(
    'lecturer',jsonb_build_object('id',v_staff.id,'first_name',v_staff.first_name,'last_name',v_staff.last_name),
    'sections',coalesce((
      SELECT jsonb_agg(jsonb_build_object(
        'id',sec.id,'section_code',sec.section_code,'course_code',c.course_code,'course_title',c.title,
        'schedule',sec.schedule,'room',sec.room
      ) ORDER BY c.course_code,sec.section_code)
      FROM public.campus_course_sections sec
      JOIN public.campus_courses c ON c.id=sec.course_id AND c.business_id=sec.business_id
      WHERE sec.business_id=v_staff.business_id AND sec.instructor_staff_id=v_staff.id
    ),'[]'::jsonb),
    'lessons',coalesce((
      SELECT jsonb_agg(jsonb_build_object(
        'id',lp.id,'section_id',lp.section_id,'section_code',sec.section_code,
        'course_code',c.course_code,'course_title',c.title,'lesson_title',lp.lesson_title,
        'learning_objectives',lp.learning_objectives,'planned_date',lp.planned_date,
        'duration_minutes',lp.duration_minutes,'status',lp.status
      ) ORDER BY lp.planned_date DESC NULLS LAST,lp.created_at DESC)
      FROM public.campus_lesson_plans lp
      JOIN public.campus_course_sections sec ON sec.id=lp.section_id AND sec.business_id=lp.business_id
      JOIN public.campus_courses c ON c.id=sec.course_id AND c.business_id=sec.business_id
      WHERE lp.business_id=v_staff.business_id AND sec.instructor_staff_id=v_staff.id
    ),'[]'::jsonb),
    'resources',coalesce((
      SELECT jsonb_agg(jsonb_build_object(
        'id',r.id,'section_id',r.section_id,'title',r.title,'description',r.description,
        'resource_type',r.resource_type,'external_url',r.external_url,'published',r.published,
        'course_code',c.course_code,'course_title',c.title
      ) ORDER BY r.created_at DESC)
      FROM public.campus_learning_resources r
      JOIN public.campus_course_sections sec ON sec.id=r.section_id AND sec.business_id=r.business_id
      JOIN public.campus_courses c ON c.id=sec.course_id AND c.business_id=sec.business_id
      WHERE r.business_id=v_staff.business_id AND sec.instructor_staff_id=v_staff.id
    ),'[]'::jsonb),
    'assignments',coalesce((
      SELECT jsonb_agg(jsonb_build_object(
        'id',a.id,'section_id',a.section_id,'title',a.title,'instructions',a.instructions,
        'learning_outcomes',a.learning_outcomes,'assignment_type',a.assignment_type,
        'lesson_plan_id',a.lesson_plan_id,'due_at',a.due_at,'max_score',a.max_score,
        'published',a.published,'course_code',c.course_code,'course_title',c.title
      ) ORDER BY a.due_at NULLS LAST,a.created_at DESC)
      FROM public.campus_assignments a
      JOIN public.campus_course_sections sec ON sec.id=a.section_id AND sec.business_id=a.business_id
      JOIN public.campus_courses c ON c.id=sec.course_id AND c.business_id=sec.business_id
      WHERE a.business_id=v_staff.business_id AND sec.instructor_staff_id=v_staff.id
    ),'[]'::jsonb),
    'submissions',coalesce((
      SELECT jsonb_agg(jsonb_build_object(
        'id',sub.id,'assignment_id',a.id,'assignment_title',a.title,
        'student_id',st.id,'student_name',st.first_name||' '||st.last_name,
        'student_number',st.student_number,'submission_text',sub.submission_text,
        'submitted_at',sub.submitted_at,'is_late',sub.is_late,'status',sub.status,
        'score',sub.score,'feedback',sub.feedback,'graded_at',sub.graded_at
      ) ORDER BY sub.submitted_at DESC)
      FROM public.campus_assignment_submissions sub
      JOIN public.campus_assignments a ON a.id=sub.assignment_id AND a.business_id=sub.business_id
      JOIN public.campus_students st ON st.id=sub.student_id AND st.business_id=sub.business_id
      JOIN public.campus_course_sections sec ON sec.id=a.section_id AND sec.business_id=a.business_id
      WHERE sub.business_id=v_staff.business_id AND sec.instructor_staff_id=v_staff.id
    ),'[]'::jsonb)
  ) INTO v_result;
  RETURN v_result;
END;
$function$;

REVOKE ALL ON FUNCTION public.school_teacher_learning_data() FROM PUBLIC,anon;
REVOKE ALL ON FUNCTION public.campus_lecturer_learning_data() FROM PUBLIC,anon;
GRANT EXECUTE ON FUNCTION public.school_teacher_learning_data() TO authenticated;
GRANT EXECUTE ON FUNCTION public.campus_lecturer_learning_data() TO authenticated;
