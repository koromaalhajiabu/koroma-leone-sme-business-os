-- Student requests/payment references are self-scoped; staff alone verifies and activates.
create policy academy_enrollments_student_insert on public.academy_course_enrollments
for insert to authenticated with check(
 student_user_id=(select auth.uid()) and amount_paid=0 and verified_at is null and verified_by is null
 and ((amount_due=0 and payment_status='paid' and enrollment_status='active')
      or (amount_due>0 and payment_status='unpaid' and enrollment_status='pending'))
 and exists(select 1 from public.academy_courses c where c.id=academy_course_enrollments.course_id
  and c.business_id=academy_course_enrollments.business_id and c.status='published'
  and c.price=academy_course_enrollments.amount_due and c.currency='SLE')
);
create policy academy_enrollments_student_submit_payment on public.academy_course_enrollments
for update to authenticated
using(student_user_id=(select auth.uid()) and payment_status in('unpaid','submitted')
 and enrollment_status='pending' and amount_paid=0 and verified_at is null and verified_by is null)
with check(student_user_id=(select auth.uid()) and payment_status='submitted'
 and enrollment_status='pending' and amount_paid=0 and verified_at is null and verified_by is null
 and exists(select 1 from public.academy_courses c where c.id=academy_course_enrollments.course_id
  and c.business_id=academy_course_enrollments.business_id and c.status='published'
  and c.price=academy_course_enrollments.amount_due and c.currency='SLE')
);
create or replace function public.academy_request_enrollment(p_course_id uuid,p_student_name text,p_student_phone text default null)
returns uuid language plpgsql security invoker set search_path=public,auth as $$
declare v_user uuid:=auth.uid(); v_course public.academy_courses%rowtype; v_enrollment uuid; v_email text:=coalesce(auth.jwt()->>'email','');
begin
 if v_user is null then raise exception 'Please sign in before enrolling.'; end if;
 if length(trim(coalesce(p_student_name,'')))<2 then raise exception 'Enter your full name.'; end if;
 select * into v_course from public.academy_courses where id=p_course_id and status='published';
 if not found then raise exception 'This course is not currently available.'; end if;
 insert into public.academy_course_enrollments(business_id,course_id,student_user_id,student_name,student_email,student_phone,amount_due,amount_paid,payment_status,enrollment_status)
 values(v_course.business_id,v_course.id,v_user,trim(p_student_name),v_email,nullif(trim(coalesce(p_student_phone,'')),''),v_course.price,0,
 case when v_course.price=0 then 'paid' else 'unpaid' end,case when v_course.price=0 then 'active' else 'pending' end)
 on conflict(course_id,student_user_id) do nothing returning id into v_enrollment;
 if v_enrollment is null then select id into v_enrollment from public.academy_course_enrollments where course_id=p_course_id and student_user_id=v_user; end if;
 return v_enrollment;
end $$;
create or replace function public.academy_submit_payment_reference(p_enrollment_id uuid,p_payment_method text,p_payment_reference text,p_payment_note text default null)
returns void language plpgsql security invoker set search_path=public,auth as $$
declare v_user uuid:=auth.uid();
begin
 if v_user is null then raise exception 'Please sign in.'; end if;
 if p_payment_method not in('mobile_money','bank_transfer','cash_at_office') then raise exception 'Select a supported payment method.'; end if;
 if p_payment_method<>'cash_at_office' and length(trim(coalesce(p_payment_reference,'')))<3 then raise exception 'Enter the payment transaction reference.'; end if;
 update public.academy_course_enrollments set payment_method=p_payment_method,
 payment_reference=nullif(trim(coalesce(p_payment_reference,'')),''),
 payment_note=nullif(trim(coalesce(p_payment_note,'')),''),
 payment_status='submitted',updated_at=now()
 where id=p_enrollment_id and student_user_id=v_user and payment_status in('unpaid','submitted')
 and enrollment_status='pending' and amount_paid=0 and verified_at is null and verified_by is null;
 if not found then raise exception 'The enrolment was not found or can no longer accept payment details.'; end if;
end $$;
revoke all on function public.academy_request_enrollment(uuid,text,text) from public,anon;
revoke all on function public.academy_submit_payment_reference(uuid,text,text,text) from public,anon;
grant execute on function public.academy_request_enrollment(uuid,text,text) to authenticated;
grant execute on function public.academy_submit_payment_reference(uuid,text,text,text) to authenticated;
