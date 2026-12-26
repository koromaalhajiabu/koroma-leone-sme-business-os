-- Narrow default authenticated privileges on student progress and submission tables.
REVOKE ALL PRIVILEGES ON TABLE public.school_lesson_progress,public.campus_lesson_progress,
  public.campus_assignment_submissions FROM authenticated;
GRANT SELECT ON TABLE public.school_lesson_progress,public.campus_lesson_progress TO authenticated;
GRANT SELECT ON TABLE public.campus_assignment_submissions TO authenticated;
GRANT UPDATE(score,feedback,status,graded_at,graded_by,updated_at)
  ON TABLE public.campus_assignment_submissions TO authenticated;

REVOKE INSERT,DELETE,TRUNCATE,REFERENCES,TRIGGER,MAINTAIN
  ON TABLE public.school_lesson_progress,public.campus_lesson_progress,
  public.campus_assignment_submissions FROM authenticated;
