-- Remove instructor visibility into student contact and payment details.
drop policy if exists academy_enrollments_instructor_read on public.academy_course_enrollments;
