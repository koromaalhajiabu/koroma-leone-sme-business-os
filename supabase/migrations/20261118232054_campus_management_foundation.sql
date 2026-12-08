-- Reconstructed source for the already-applied Campus Management Foundation.
-- Version 20261118232054 is present in the connected Supabase migration history.
-- This file is required by isolated schema replay; it is not a new production migration.
-- Later portal and branding changes remain in their own timestamped migrations.
begin;

create table if not exists public."campus_applications" (
  "id" uuid default gen_random_uuid() not null,
  "business_id" uuid not null,
  "application_number" text not null,
  "first_name" text not null,
  "last_name" text not null,
  "date_of_birth" date,
  "gender" text,
  "email" text,
  "phone" text,
  "program_id" uuid,
  "intended_term_id" uuid,
  "previous_education" text,
  "status" text default 'submitted'::text not null,
  "application_date" date default CURRENT_DATE not null,
  "notes" text,
  "created_at" timestamp with time zone default now() not null
);

create table if not exists public."campus_course_sections" (
  "id" uuid default gen_random_uuid() not null,
  "business_id" uuid not null,
  "course_id" uuid not null,
  "term_id" uuid not null,
  "section_code" text default '001'::text not null,
  "instructor_staff_id" uuid,
  "capacity" integer,
  "schedule" text,
  "room" text,
  "created_at" timestamp with time zone default now() not null
);

create table if not exists public."campus_courses" (
  "id" uuid default gen_random_uuid() not null,
  "business_id" uuid not null,
  "department_id" uuid,
  "course_code" text not null,
  "title" text not null,
  "description" text,
  "credit_hours" numeric(5,2) default 3 not null,
  "level" text default 'undergraduate'::text,
  "is_active" boolean default true not null,
  "created_at" timestamp with time zone default now() not null
);

create table if not exists public."campus_departments" (
  "id" uuid default gen_random_uuid() not null,
  "business_id" uuid not null,
  "name" text not null,
  "code" text,
  "created_at" timestamp with time zone default now() not null
);

create table if not exists public."campus_enrollments" (
  "id" uuid default gen_random_uuid() not null,
  "business_id" uuid not null,
  "student_id" uuid not null,
  "section_id" uuid not null,
  "term_id" uuid not null,
  "status" text default 'enrolled'::text not null,
  "percentage_score" numeric(5,2),
  "letter_grade" text,
  "gpa_points" numeric(3,2),
  "created_at" timestamp with time zone default now() not null,
  "updated_at" timestamp with time zone default now() not null
);

create table if not exists public."campus_fee_structures" (
  "id" uuid default gen_random_uuid() not null,
  "business_id" uuid not null,
  "program_id" uuid,
  "term_id" uuid,
  "fee_name" text not null,
  "amount" numeric(18,2) not null,
  "created_at" timestamp with time zone default now() not null
);

create table if not exists public."campus_grade_scale" (
  "id" uuid default gen_random_uuid() not null,
  "business_id" uuid not null,
  "grade_letter" text not null,
  "min_percentage" numeric(5,2) not null,
  "max_percentage" numeric(5,2) not null,
  "gpa_points" numeric(3,2) not null,
  "sort_order" integer default 0 not null,
  "created_at" timestamp with time zone default now() not null
);

create table if not exists public."campus_invoices" (
  "id" uuid default gen_random_uuid() not null,
  "business_id" uuid not null,
  "student_id" uuid not null,
  "term_id" uuid,
  "invoice_number" text not null,
  "description" text not null,
  "amount" numeric(18,2) not null,
  "due_date" date,
  "status" text default 'unpaid'::text not null,
  "created_at" timestamp with time zone default now() not null
);

create table if not exists public."campus_payments" (
  "id" uuid default gen_random_uuid() not null,
  "business_id" uuid not null,
  "invoice_id" uuid not null,
  "receipt_number" text not null,
  "amount" numeric(18,2) not null,
  "payment_method" text default 'cash'::text not null,
  "paid_at" timestamp with time zone default now() not null,
  "note" text,
  "recorded_by" uuid default auth.uid(),
  "created_at" timestamp with time zone default now() not null
);

create table if not exists public."campus_programs" (
  "id" uuid default gen_random_uuid() not null,
  "business_id" uuid not null,
  "department_id" uuid,
  "name" text not null,
  "code" text,
  "degree_level" text default 'bachelor'::text not null,
  "total_credits_required" numeric(6,1),
  "duration_years" numeric(3,1),
  "is_active" boolean default true not null,
  "created_at" timestamp with time zone default now() not null
);

create table if not exists public."campus_staff" (
  "id" uuid default gen_random_uuid() not null,
  "business_id" uuid not null,
  "staff_number" text not null,
  "first_name" text not null,
  "last_name" text not null,
  "email" text,
  "phone" text,
  "job_title" text,
  "department_id" uuid,
  "staff_role" text default 'lecturer'::text not null,
  "employment_status" text default 'active'::text not null,
  "created_at" timestamp with time zone default now() not null
);

create table if not exists public."campus_students" (
  "id" uuid default gen_random_uuid() not null,
  "business_id" uuid not null,
  "student_number" text not null,
  "first_name" text not null,
  "last_name" text not null,
  "date_of_birth" date,
  "gender" text,
  "email" text,
  "phone" text,
  "program_id" uuid,
  "admit_term_id" uuid,
  "status" text default 'active'::text not null,
  "application_id" uuid,
  "created_at" timestamp with time zone default now() not null,
  "updated_at" timestamp with time zone default now() not null
);

create table if not exists public."campus_terms" (
  "id" uuid default gen_random_uuid() not null,
  "business_id" uuid not null,
  "name" text not null,
  "term_type" text default 'semester'::text not null,
  "starts_on" date not null,
  "ends_on" date not null,
  "is_current" boolean default false not null,
  "created_at" timestamp with time zone default now() not null
);

alter table public."campus_applications" drop constraint if exists "campus_applications_business_id_application_number_key";
alter table public."campus_applications" add constraint "campus_applications_business_id_application_number_key" UNIQUE (business_id, application_number);
alter table public."campus_applications" drop constraint if exists "campus_applications_business_id_fkey";
alter table public."campus_applications" add constraint "campus_applications_business_id_fkey" FOREIGN KEY (business_id) REFERENCES businesses(id) ON DELETE CASCADE;
alter table public."campus_applications" drop constraint if exists "campus_applications_gender_check";
alter table public."campus_applications" add constraint "campus_applications_gender_check" CHECK (((gender IS NULL) OR (gender = ANY (ARRAY['female'::text, 'male'::text, 'other'::text, 'prefer_not_to_say'::text]))));
alter table public."campus_applications" drop constraint if exists "campus_applications_id_business_id_key";
alter table public."campus_applications" add constraint "campus_applications_id_business_id_key" UNIQUE (id, business_id);
alter table public."campus_applications" drop constraint if exists "campus_applications_intended_term_id_business_id_fkey";
alter table public."campus_applications" add constraint "campus_applications_intended_term_id_business_id_fkey" FOREIGN KEY (intended_term_id, business_id) REFERENCES campus_terms(id, business_id) ON DELETE SET NULL;
alter table public."campus_applications" drop constraint if exists "campus_applications_pkey";
alter table public."campus_applications" add constraint "campus_applications_pkey" PRIMARY KEY (id);
alter table public."campus_applications" drop constraint if exists "campus_applications_program_id_business_id_fkey";
alter table public."campus_applications" add constraint "campus_applications_program_id_business_id_fkey" FOREIGN KEY (program_id, business_id) REFERENCES campus_programs(id, business_id) ON DELETE SET NULL;
alter table public."campus_applications" drop constraint if exists "campus_applications_status_check";
alter table public."campus_applications" add constraint "campus_applications_status_check" CHECK ((status = ANY (ARRAY['submitted'::text, 'under_review'::text, 'accepted'::text, 'rejected'::text, 'enrolled'::text])));

alter table public."campus_course_sections" drop constraint if exists "campus_course_sections_business_id_course_id_term_id_sectio_key";
alter table public."campus_course_sections" add constraint "campus_course_sections_business_id_course_id_term_id_sectio_key" UNIQUE (business_id, course_id, term_id, section_code);
alter table public."campus_course_sections" drop constraint if exists "campus_course_sections_business_id_fkey";
alter table public."campus_course_sections" add constraint "campus_course_sections_business_id_fkey" FOREIGN KEY (business_id) REFERENCES businesses(id) ON DELETE CASCADE;
alter table public."campus_course_sections" drop constraint if exists "campus_course_sections_capacity_check";
alter table public."campus_course_sections" add constraint "campus_course_sections_capacity_check" CHECK (((capacity IS NULL) OR (capacity > 0)));
alter table public."campus_course_sections" drop constraint if exists "campus_course_sections_course_id_business_id_fkey";
alter table public."campus_course_sections" add constraint "campus_course_sections_course_id_business_id_fkey" FOREIGN KEY (course_id, business_id) REFERENCES campus_courses(id, business_id) ON DELETE CASCADE;
alter table public."campus_course_sections" drop constraint if exists "campus_course_sections_id_business_id_key";
alter table public."campus_course_sections" add constraint "campus_course_sections_id_business_id_key" UNIQUE (id, business_id);
alter table public."campus_course_sections" drop constraint if exists "campus_course_sections_instructor_staff_id_business_id_fkey";
alter table public."campus_course_sections" add constraint "campus_course_sections_instructor_staff_id_business_id_fkey" FOREIGN KEY (instructor_staff_id, business_id) REFERENCES campus_staff(id, business_id) ON DELETE SET NULL;
alter table public."campus_course_sections" drop constraint if exists "campus_course_sections_pkey";
alter table public."campus_course_sections" add constraint "campus_course_sections_pkey" PRIMARY KEY (id);
alter table public."campus_course_sections" drop constraint if exists "campus_course_sections_term_id_business_id_fkey";
alter table public."campus_course_sections" add constraint "campus_course_sections_term_id_business_id_fkey" FOREIGN KEY (term_id, business_id) REFERENCES campus_terms(id, business_id) ON DELETE CASCADE;

alter table public."campus_courses" drop constraint if exists "campus_courses_business_id_course_code_key";
alter table public."campus_courses" add constraint "campus_courses_business_id_course_code_key" UNIQUE (business_id, course_code);
alter table public."campus_courses" drop constraint if exists "campus_courses_business_id_fkey";
alter table public."campus_courses" add constraint "campus_courses_business_id_fkey" FOREIGN KEY (business_id) REFERENCES businesses(id) ON DELETE CASCADE;
alter table public."campus_courses" drop constraint if exists "campus_courses_credit_hours_check";
alter table public."campus_courses" add constraint "campus_courses_credit_hours_check" CHECK ((credit_hours > (0)::numeric));
alter table public."campus_courses" drop constraint if exists "campus_courses_department_id_business_id_fkey";
alter table public."campus_courses" add constraint "campus_courses_department_id_business_id_fkey" FOREIGN KEY (department_id, business_id) REFERENCES campus_departments(id, business_id) ON DELETE SET NULL;
alter table public."campus_courses" drop constraint if exists "campus_courses_id_business_id_key";
alter table public."campus_courses" add constraint "campus_courses_id_business_id_key" UNIQUE (id, business_id);
alter table public."campus_courses" drop constraint if exists "campus_courses_level_check";
alter table public."campus_courses" add constraint "campus_courses_level_check" CHECK ((level = ANY (ARRAY['undergraduate'::text, 'graduate'::text])));
alter table public."campus_courses" drop constraint if exists "campus_courses_pkey";
alter table public."campus_courses" add constraint "campus_courses_pkey" PRIMARY KEY (id);

alter table public."campus_departments" drop constraint if exists "campus_departments_business_id_fkey";
alter table public."campus_departments" add constraint "campus_departments_business_id_fkey" FOREIGN KEY (business_id) REFERENCES businesses(id) ON DELETE CASCADE;
alter table public."campus_departments" drop constraint if exists "campus_departments_business_id_name_key";
alter table public."campus_departments" add constraint "campus_departments_business_id_name_key" UNIQUE (business_id, name);
alter table public."campus_departments" drop constraint if exists "campus_departments_id_business_id_key";
alter table public."campus_departments" add constraint "campus_departments_id_business_id_key" UNIQUE (id, business_id);
alter table public."campus_departments" drop constraint if exists "campus_departments_pkey";
alter table public."campus_departments" add constraint "campus_departments_pkey" PRIMARY KEY (id);

alter table public."campus_enrollments" drop constraint if exists "campus_enrollments_business_id_fkey";
alter table public."campus_enrollments" add constraint "campus_enrollments_business_id_fkey" FOREIGN KEY (business_id) REFERENCES businesses(id) ON DELETE CASCADE;
alter table public."campus_enrollments" drop constraint if exists "campus_enrollments_id_business_id_key";
alter table public."campus_enrollments" add constraint "campus_enrollments_id_business_id_key" UNIQUE (id, business_id);
alter table public."campus_enrollments" drop constraint if exists "campus_enrollments_pkey";
alter table public."campus_enrollments" add constraint "campus_enrollments_pkey" PRIMARY KEY (id);
alter table public."campus_enrollments" drop constraint if exists "campus_enrollments_section_id_business_id_fkey";
alter table public."campus_enrollments" add constraint "campus_enrollments_section_id_business_id_fkey" FOREIGN KEY (section_id, business_id) REFERENCES campus_course_sections(id, business_id) ON DELETE CASCADE;
alter table public."campus_enrollments" drop constraint if exists "campus_enrollments_status_check";
alter table public."campus_enrollments" add constraint "campus_enrollments_status_check" CHECK ((status = ANY (ARRAY['enrolled'::text, 'withdrawn'::text, 'completed'::text])));
alter table public."campus_enrollments" drop constraint if exists "campus_enrollments_student_id_business_id_fkey";
alter table public."campus_enrollments" add constraint "campus_enrollments_student_id_business_id_fkey" FOREIGN KEY (student_id, business_id) REFERENCES campus_students(id, business_id) ON DELETE CASCADE;
alter table public."campus_enrollments" drop constraint if exists "campus_enrollments_student_id_section_id_key";
alter table public."campus_enrollments" add constraint "campus_enrollments_student_id_section_id_key" UNIQUE (student_id, section_id);
alter table public."campus_enrollments" drop constraint if exists "campus_enrollments_term_id_business_id_fkey";
alter table public."campus_enrollments" add constraint "campus_enrollments_term_id_business_id_fkey" FOREIGN KEY (term_id, business_id) REFERENCES campus_terms(id, business_id) ON DELETE CASCADE;

alter table public."campus_fee_structures" drop constraint if exists "campus_fee_structures_amount_check";
alter table public."campus_fee_structures" add constraint "campus_fee_structures_amount_check" CHECK ((amount >= (0)::numeric));
alter table public."campus_fee_structures" drop constraint if exists "campus_fee_structures_business_id_fkey";
alter table public."campus_fee_structures" add constraint "campus_fee_structures_business_id_fkey" FOREIGN KEY (business_id) REFERENCES businesses(id) ON DELETE CASCADE;
alter table public."campus_fee_structures" drop constraint if exists "campus_fee_structures_id_business_id_key";
alter table public."campus_fee_structures" add constraint "campus_fee_structures_id_business_id_key" UNIQUE (id, business_id);
alter table public."campus_fee_structures" drop constraint if exists "campus_fee_structures_pkey";
alter table public."campus_fee_structures" add constraint "campus_fee_structures_pkey" PRIMARY KEY (id);
alter table public."campus_fee_structures" drop constraint if exists "campus_fee_structures_program_id_business_id_fkey";
alter table public."campus_fee_structures" add constraint "campus_fee_structures_program_id_business_id_fkey" FOREIGN KEY (program_id, business_id) REFERENCES campus_programs(id, business_id) ON DELETE CASCADE;
alter table public."campus_fee_structures" drop constraint if exists "campus_fee_structures_term_id_business_id_fkey";
alter table public."campus_fee_structures" add constraint "campus_fee_structures_term_id_business_id_fkey" FOREIGN KEY (term_id, business_id) REFERENCES campus_terms(id, business_id) ON DELETE CASCADE;

alter table public."campus_grade_scale" drop constraint if exists "campus_grade_scale_business_id_fkey";
alter table public."campus_grade_scale" add constraint "campus_grade_scale_business_id_fkey" FOREIGN KEY (business_id) REFERENCES businesses(id) ON DELETE CASCADE;
alter table public."campus_grade_scale" drop constraint if exists "campus_grade_scale_business_id_grade_letter_key";
alter table public."campus_grade_scale" add constraint "campus_grade_scale_business_id_grade_letter_key" UNIQUE (business_id, grade_letter);
alter table public."campus_grade_scale" drop constraint if exists "campus_grade_scale_id_business_id_key";
alter table public."campus_grade_scale" add constraint "campus_grade_scale_id_business_id_key" UNIQUE (id, business_id);
alter table public."campus_grade_scale" drop constraint if exists "campus_grade_scale_pkey";
alter table public."campus_grade_scale" add constraint "campus_grade_scale_pkey" PRIMARY KEY (id);

alter table public."campus_invoices" drop constraint if exists "campus_invoices_amount_check";
alter table public."campus_invoices" add constraint "campus_invoices_amount_check" CHECK ((amount > (0)::numeric));
alter table public."campus_invoices" drop constraint if exists "campus_invoices_business_id_fkey";
alter table public."campus_invoices" add constraint "campus_invoices_business_id_fkey" FOREIGN KEY (business_id) REFERENCES businesses(id) ON DELETE CASCADE;
alter table public."campus_invoices" drop constraint if exists "campus_invoices_business_id_invoice_number_key";
alter table public."campus_invoices" add constraint "campus_invoices_business_id_invoice_number_key" UNIQUE (business_id, invoice_number);
alter table public."campus_invoices" drop constraint if exists "campus_invoices_id_business_id_key";
alter table public."campus_invoices" add constraint "campus_invoices_id_business_id_key" UNIQUE (id, business_id);
alter table public."campus_invoices" drop constraint if exists "campus_invoices_pkey";
alter table public."campus_invoices" add constraint "campus_invoices_pkey" PRIMARY KEY (id);
alter table public."campus_invoices" drop constraint if exists "campus_invoices_status_check";
alter table public."campus_invoices" add constraint "campus_invoices_status_check" CHECK ((status = ANY (ARRAY['unpaid'::text, 'part_paid'::text, 'paid'::text, 'waived'::text, 'cancelled'::text])));
alter table public."campus_invoices" drop constraint if exists "campus_invoices_student_id_business_id_fkey";
alter table public."campus_invoices" add constraint "campus_invoices_student_id_business_id_fkey" FOREIGN KEY (student_id, business_id) REFERENCES campus_students(id, business_id) ON DELETE CASCADE;
alter table public."campus_invoices" drop constraint if exists "campus_invoices_term_id_business_id_fkey";
alter table public."campus_invoices" add constraint "campus_invoices_term_id_business_id_fkey" FOREIGN KEY (term_id, business_id) REFERENCES campus_terms(id, business_id) ON DELETE SET NULL;

alter table public."campus_payments" drop constraint if exists "campus_payments_amount_check";
alter table public."campus_payments" add constraint "campus_payments_amount_check" CHECK ((amount > (0)::numeric));
alter table public."campus_payments" drop constraint if exists "campus_payments_business_id_fkey";
alter table public."campus_payments" add constraint "campus_payments_business_id_fkey" FOREIGN KEY (business_id) REFERENCES businesses(id) ON DELETE CASCADE;
alter table public."campus_payments" drop constraint if exists "campus_payments_business_id_receipt_number_key";
alter table public."campus_payments" add constraint "campus_payments_business_id_receipt_number_key" UNIQUE (business_id, receipt_number);
alter table public."campus_payments" drop constraint if exists "campus_payments_id_business_id_key";
alter table public."campus_payments" add constraint "campus_payments_id_business_id_key" UNIQUE (id, business_id);
alter table public."campus_payments" drop constraint if exists "campus_payments_invoice_id_business_id_fkey";
alter table public."campus_payments" add constraint "campus_payments_invoice_id_business_id_fkey" FOREIGN KEY (invoice_id, business_id) REFERENCES campus_invoices(id, business_id) ON DELETE CASCADE;
alter table public."campus_payments" drop constraint if exists "campus_payments_payment_method_check";
alter table public."campus_payments" add constraint "campus_payments_payment_method_check" CHECK ((payment_method = ANY (ARRAY['cash'::text, 'bank_transfer'::text, 'mobile_money'::text, 'card'::text, 'cheque'::text, 'other'::text])));
alter table public."campus_payments" drop constraint if exists "campus_payments_pkey";
alter table public."campus_payments" add constraint "campus_payments_pkey" PRIMARY KEY (id);
alter table public."campus_payments" drop constraint if exists "campus_payments_recorded_by_fkey";
alter table public."campus_payments" add constraint "campus_payments_recorded_by_fkey" FOREIGN KEY (recorded_by) REFERENCES auth.users(id);

alter table public."campus_programs" drop constraint if exists "campus_programs_business_id_fkey";
alter table public."campus_programs" add constraint "campus_programs_business_id_fkey" FOREIGN KEY (business_id) REFERENCES businesses(id) ON DELETE CASCADE;
alter table public."campus_programs" drop constraint if exists "campus_programs_business_id_name_key";
alter table public."campus_programs" add constraint "campus_programs_business_id_name_key" UNIQUE (business_id, name);
alter table public."campus_programs" drop constraint if exists "campus_programs_degree_level_check";
alter table public."campus_programs" add constraint "campus_programs_degree_level_check" CHECK ((degree_level = ANY (ARRAY['certificate'::text, 'diploma'::text, 'associate'::text, 'bachelor'::text, 'master'::text, 'doctorate'::text])));
alter table public."campus_programs" drop constraint if exists "campus_programs_department_id_business_id_fkey";
alter table public."campus_programs" add constraint "campus_programs_department_id_business_id_fkey" FOREIGN KEY (department_id, business_id) REFERENCES campus_departments(id, business_id) ON DELETE SET NULL;
alter table public."campus_programs" drop constraint if exists "campus_programs_id_business_id_key";
alter table public."campus_programs" add constraint "campus_programs_id_business_id_key" UNIQUE (id, business_id);
alter table public."campus_programs" drop constraint if exists "campus_programs_pkey";
alter table public."campus_programs" add constraint "campus_programs_pkey" PRIMARY KEY (id);

alter table public."campus_staff" drop constraint if exists "campus_staff_business_id_fkey";
alter table public."campus_staff" add constraint "campus_staff_business_id_fkey" FOREIGN KEY (business_id) REFERENCES businesses(id) ON DELETE CASCADE;
alter table public."campus_staff" drop constraint if exists "campus_staff_business_id_staff_number_key";
alter table public."campus_staff" add constraint "campus_staff_business_id_staff_number_key" UNIQUE (business_id, staff_number);
alter table public."campus_staff" drop constraint if exists "campus_staff_department_id_business_id_fkey";
alter table public."campus_staff" add constraint "campus_staff_department_id_business_id_fkey" FOREIGN KEY (department_id, business_id) REFERENCES campus_departments(id, business_id) ON DELETE SET NULL;
alter table public."campus_staff" drop constraint if exists "campus_staff_employment_status_check";
alter table public."campus_staff" add constraint "campus_staff_employment_status_check" CHECK ((employment_status = ANY (ARRAY['active'::text, 'on_leave'::text, 'terminated'::text])));
alter table public."campus_staff" drop constraint if exists "campus_staff_id_business_id_key";
alter table public."campus_staff" add constraint "campus_staff_id_business_id_key" UNIQUE (id, business_id);
alter table public."campus_staff" drop constraint if exists "campus_staff_pkey";
alter table public."campus_staff" add constraint "campus_staff_pkey" PRIMARY KEY (id);
alter table public."campus_staff" drop constraint if exists "campus_staff_staff_role_check";
alter table public."campus_staff" add constraint "campus_staff_staff_role_check" CHECK ((staff_role = ANY (ARRAY['lecturer'::text, 'registrar'::text, 'finance'::text, 'admissions'::text, 'dean'::text, 'admin'::text])));

alter table public."campus_students" drop constraint if exists "campus_students_admit_term_id_business_id_fkey";
alter table public."campus_students" add constraint "campus_students_admit_term_id_business_id_fkey" FOREIGN KEY (admit_term_id, business_id) REFERENCES campus_terms(id, business_id) ON DELETE SET NULL;
alter table public."campus_students" drop constraint if exists "campus_students_application_id_business_id_fkey";
alter table public."campus_students" add constraint "campus_students_application_id_business_id_fkey" FOREIGN KEY (application_id, business_id) REFERENCES campus_applications(id, business_id) ON DELETE SET NULL;
alter table public."campus_students" drop constraint if exists "campus_students_business_id_fkey";
alter table public."campus_students" add constraint "campus_students_business_id_fkey" FOREIGN KEY (business_id) REFERENCES businesses(id) ON DELETE CASCADE;
alter table public."campus_students" drop constraint if exists "campus_students_business_id_student_number_key";
alter table public."campus_students" add constraint "campus_students_business_id_student_number_key" UNIQUE (business_id, student_number);
alter table public."campus_students" drop constraint if exists "campus_students_gender_check";
alter table public."campus_students" add constraint "campus_students_gender_check" CHECK (((gender IS NULL) OR (gender = ANY (ARRAY['female'::text, 'male'::text, 'other'::text, 'prefer_not_to_say'::text]))));
alter table public."campus_students" drop constraint if exists "campus_students_id_business_id_key";
alter table public."campus_students" add constraint "campus_students_id_business_id_key" UNIQUE (id, business_id);
alter table public."campus_students" drop constraint if exists "campus_students_pkey";
alter table public."campus_students" add constraint "campus_students_pkey" PRIMARY KEY (id);
alter table public."campus_students" drop constraint if exists "campus_students_program_id_business_id_fkey";
alter table public."campus_students" add constraint "campus_students_program_id_business_id_fkey" FOREIGN KEY (program_id, business_id) REFERENCES campus_programs(id, business_id) ON DELETE SET NULL;
alter table public."campus_students" drop constraint if exists "campus_students_status_check";
alter table public."campus_students" add constraint "campus_students_status_check" CHECK ((status = ANY (ARRAY['active'::text, 'on_leave'::text, 'graduated'::text, 'withdrawn'::text, 'suspended'::text])));

alter table public."campus_terms" drop constraint if exists "campus_terms_business_id_fkey";
alter table public."campus_terms" add constraint "campus_terms_business_id_fkey" FOREIGN KEY (business_id) REFERENCES businesses(id) ON DELETE CASCADE;
alter table public."campus_terms" drop constraint if exists "campus_terms_business_id_name_key";
alter table public."campus_terms" add constraint "campus_terms_business_id_name_key" UNIQUE (business_id, name);
alter table public."campus_terms" drop constraint if exists "campus_terms_check";
alter table public."campus_terms" add constraint "campus_terms_check" CHECK ((ends_on > starts_on));
alter table public."campus_terms" drop constraint if exists "campus_terms_id_business_id_key";
alter table public."campus_terms" add constraint "campus_terms_id_business_id_key" UNIQUE (id, business_id);
alter table public."campus_terms" drop constraint if exists "campus_terms_pkey";
alter table public."campus_terms" add constraint "campus_terms_pkey" PRIMARY KEY (id);
alter table public."campus_terms" drop constraint if exists "campus_terms_term_type_check";
alter table public."campus_terms" add constraint "campus_terms_term_type_check" CHECK ((term_type = ANY (ARRAY['semester'::text, 'trimester'::text, 'quarter'::text, 'summer'::text])));

CREATE INDEX IF NOT EXISTS campus_applications_business_status_idx ON public.campus_applications USING btree (business_id, status);
CREATE INDEX IF NOT EXISTS campus_enrollments_business_student_idx ON public.campus_enrollments USING btree (business_id, student_id, term_id);
CREATE INDEX IF NOT EXISTS campus_invoices_business_student_idx ON public.campus_invoices USING btree (business_id, student_id, created_at DESC);
CREATE INDEX IF NOT EXISTS campus_students_business_program_idx ON public.campus_students USING btree (business_id, program_id, status);

alter table public."campus_applications" enable row level security;
alter table public."campus_course_sections" enable row level security;
alter table public."campus_courses" enable row level security;
alter table public."campus_departments" enable row level security;
alter table public."campus_enrollments" enable row level security;
alter table public."campus_fee_structures" enable row level security;
alter table public."campus_grade_scale" enable row level security;
alter table public."campus_invoices" enable row level security;
alter table public."campus_payments" enable row level security;
alter table public."campus_programs" enable row level security;
alter table public."campus_staff" enable row level security;
alter table public."campus_students" enable row level security;
alter table public."campus_terms" enable row level security;

drop policy if exists "campus_manager_write" on public."campus_applications";
create policy "campus_manager_write" on public."campus_applications" for ALL to authenticated using (has_business_role(business_id, ARRAY['owner'::business_role, 'admin'::business_role, 'manager'::business_role])) with check (has_business_role(business_id, ARRAY['owner'::business_role, 'admin'::business_role, 'manager'::business_role]));
drop policy if exists "campus_member_read" on public."campus_applications";
create policy "campus_member_read" on public."campus_applications" for SELECT to authenticated using (is_business_member(business_id));
drop policy if exists "campus_manager_write" on public."campus_course_sections";
create policy "campus_manager_write" on public."campus_course_sections" for ALL to authenticated using (has_business_role(business_id, ARRAY['owner'::business_role, 'admin'::business_role, 'manager'::business_role])) with check (has_business_role(business_id, ARRAY['owner'::business_role, 'admin'::business_role, 'manager'::business_role]));
drop policy if exists "campus_member_read" on public."campus_course_sections";
create policy "campus_member_read" on public."campus_course_sections" for SELECT to authenticated using (is_business_member(business_id));
drop policy if exists "campus_manager_write" on public."campus_courses";
create policy "campus_manager_write" on public."campus_courses" for ALL to authenticated using (has_business_role(business_id, ARRAY['owner'::business_role, 'admin'::business_role, 'manager'::business_role])) with check (has_business_role(business_id, ARRAY['owner'::business_role, 'admin'::business_role, 'manager'::business_role]));
drop policy if exists "campus_member_read" on public."campus_courses";
create policy "campus_member_read" on public."campus_courses" for SELECT to authenticated using (is_business_member(business_id));
drop policy if exists "campus_manager_write" on public."campus_departments";
create policy "campus_manager_write" on public."campus_departments" for ALL to authenticated using (has_business_role(business_id, ARRAY['owner'::business_role, 'admin'::business_role, 'manager'::business_role])) with check (has_business_role(business_id, ARRAY['owner'::business_role, 'admin'::business_role, 'manager'::business_role]));
drop policy if exists "campus_member_read" on public."campus_departments";
create policy "campus_member_read" on public."campus_departments" for SELECT to authenticated using (is_business_member(business_id));
drop policy if exists "campus_manager_write" on public."campus_enrollments";
create policy "campus_manager_write" on public."campus_enrollments" for ALL to authenticated using (has_business_role(business_id, ARRAY['owner'::business_role, 'admin'::business_role, 'manager'::business_role])) with check (has_business_role(business_id, ARRAY['owner'::business_role, 'admin'::business_role, 'manager'::business_role]));
drop policy if exists "campus_member_read" on public."campus_enrollments";
create policy "campus_member_read" on public."campus_enrollments" for SELECT to authenticated using (is_business_member(business_id));
drop policy if exists "campus_manager_write" on public."campus_fee_structures";
create policy "campus_manager_write" on public."campus_fee_structures" for ALL to authenticated using (has_business_role(business_id, ARRAY['owner'::business_role, 'admin'::business_role, 'manager'::business_role])) with check (has_business_role(business_id, ARRAY['owner'::business_role, 'admin'::business_role, 'manager'::business_role]));
drop policy if exists "campus_member_read" on public."campus_fee_structures";
create policy "campus_member_read" on public."campus_fee_structures" for SELECT to authenticated using (is_business_member(business_id));
drop policy if exists "campus_manager_write" on public."campus_grade_scale";
create policy "campus_manager_write" on public."campus_grade_scale" for ALL to authenticated using (has_business_role(business_id, ARRAY['owner'::business_role, 'admin'::business_role, 'manager'::business_role])) with check (has_business_role(business_id, ARRAY['owner'::business_role, 'admin'::business_role, 'manager'::business_role]));
drop policy if exists "campus_member_read" on public."campus_grade_scale";
create policy "campus_member_read" on public."campus_grade_scale" for SELECT to authenticated using (is_business_member(business_id));
drop policy if exists "campus_manager_write" on public."campus_invoices";
create policy "campus_manager_write" on public."campus_invoices" for ALL to authenticated using (has_business_role(business_id, ARRAY['owner'::business_role, 'admin'::business_role, 'manager'::business_role])) with check (has_business_role(business_id, ARRAY['owner'::business_role, 'admin'::business_role, 'manager'::business_role]));
drop policy if exists "campus_member_read" on public."campus_invoices";
create policy "campus_member_read" on public."campus_invoices" for SELECT to authenticated using (is_business_member(business_id));
drop policy if exists "campus_manager_write" on public."campus_payments";
create policy "campus_manager_write" on public."campus_payments" for ALL to authenticated using (has_business_role(business_id, ARRAY['owner'::business_role, 'admin'::business_role, 'manager'::business_role])) with check (has_business_role(business_id, ARRAY['owner'::business_role, 'admin'::business_role, 'manager'::business_role]));
drop policy if exists "campus_member_read" on public."campus_payments";
create policy "campus_member_read" on public."campus_payments" for SELECT to authenticated using (is_business_member(business_id));
drop policy if exists "campus_manager_write" on public."campus_programs";
create policy "campus_manager_write" on public."campus_programs" for ALL to authenticated using (has_business_role(business_id, ARRAY['owner'::business_role, 'admin'::business_role, 'manager'::business_role])) with check (has_business_role(business_id, ARRAY['owner'::business_role, 'admin'::business_role, 'manager'::business_role]));
drop policy if exists "campus_member_read" on public."campus_programs";
create policy "campus_member_read" on public."campus_programs" for SELECT to authenticated using (is_business_member(business_id));
drop policy if exists "campus_manager_write" on public."campus_staff";
create policy "campus_manager_write" on public."campus_staff" for ALL to authenticated using (has_business_role(business_id, ARRAY['owner'::business_role, 'admin'::business_role, 'manager'::business_role])) with check (has_business_role(business_id, ARRAY['owner'::business_role, 'admin'::business_role, 'manager'::business_role]));
drop policy if exists "campus_member_read" on public."campus_staff";
create policy "campus_member_read" on public."campus_staff" for SELECT to authenticated using (is_business_member(business_id));
drop policy if exists "campus_manager_write" on public."campus_students";
create policy "campus_manager_write" on public."campus_students" for ALL to authenticated using (has_business_role(business_id, ARRAY['owner'::business_role, 'admin'::business_role, 'manager'::business_role])) with check (has_business_role(business_id, ARRAY['owner'::business_role, 'admin'::business_role, 'manager'::business_role]));
drop policy if exists "campus_member_read" on public."campus_students";
create policy "campus_member_read" on public."campus_students" for SELECT to authenticated using (is_business_member(business_id));
drop policy if exists "campus_manager_write" on public."campus_terms";
create policy "campus_manager_write" on public."campus_terms" for ALL to authenticated using (has_business_role(business_id, ARRAY['owner'::business_role, 'admin'::business_role, 'manager'::business_role])) with check (has_business_role(business_id, ARRAY['owner'::business_role, 'admin'::business_role, 'manager'::business_role]));
drop policy if exists "campus_member_read" on public."campus_terms";
create policy "campus_member_read" on public."campus_terms" for SELECT to authenticated using (is_business_member(business_id));

CREATE OR REPLACE FUNCTION public.campus_apply_grade_scale()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare g record;
begin
 if new.percentage_score is not null then
  select grade_letter,gpa_points into g from public.campus_grade_scale
   where business_id=new.business_id and new.percentage_score >= min_percentage and new.percentage_score <= max_percentage
   order by sort_order limit 1;
  if g is not null then
   new.letter_grade := g.grade_letter;
   new.gpa_points := g.gpa_points;
  end if;
 end if;
 new.updated_at := now();
 return new;
end $function$
;

CREATE OR REPLACE FUNCTION public.campus_payment_guard()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare inv record; paid numeric;
begin
 select * into inv from public.campus_invoices where id=new.invoice_id and business_id=new.business_id;
 if inv is null then raise exception 'Invoice not found for this business.'; end if;
 select coalesce(sum(amount),0) into paid from public.campus_payments where invoice_id=new.invoice_id and business_id=new.business_id and id<>new.id;
 if paid + new.amount > inv.amount then raise exception 'Payment amount exceeds the invoice balance.'; end if;
 update public.campus_invoices set status = case when paid+new.amount >= inv.amount then 'paid' else 'part_paid' end where id=inv.id and business_id=inv.business_id;
 return new;
end $function$
;

drop trigger if exists "campus_apply_grade_scale_trg" on public."campus_enrollments";
create trigger "campus_apply_grade_scale_trg" BEFORE INSERT OR UPDATE on public."campus_enrollments" for each row execute function public.campus_apply_grade_scale();

drop trigger if exists "campus_payment_guard_trg" on public."campus_payments";
create trigger "campus_payment_guard_trg" BEFORE INSERT on public."campus_payments" for each row execute function public.campus_payment_guard();

revoke all on function public.campus_apply_grade_scale() from public, anon, authenticated;
revoke all on function public.campus_payment_guard() from public, anon, authenticated;
grant select, insert, update, delete on public."campus_applications", public."campus_course_sections", public."campus_courses", public."campus_departments", public."campus_enrollments", public."campus_fee_structures", public."campus_grade_scale", public."campus_invoices", public."campus_payments", public."campus_programs", public."campus_staff", public."campus_students", public."campus_terms" to authenticated;

commit;
