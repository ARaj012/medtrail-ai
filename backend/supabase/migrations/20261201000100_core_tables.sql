-- MedTrail core tables.
--
-- Creates: patients, doctors, reports, test_results, summaries
-- and a trigger that creates the patient/doctor row when someone signs up.
--
-- Row Level Security (RLS) is ENABLED on every table here and must never be disabled.
-- With RLS on and no policy, the website (anon/authenticated keys) can read nothing.
-- Edge Functions use the service-role key, which bypasses RLS, after checking the caller's login.
-- All policies are written by the security module in separate migration files.
--
-- ASSUMPTIONS (marked so the team can confirm):
--   A1. patient_id is the Supabase auth user id (uuid). In JSON it is sent as a string,
--       so the data contract ("patient_id": "P001") still holds as a text field.
--   A2. report_id is text like "R-3f9a1c2b7d10", so it matches the contract ("R101") style.
--   A3. test_results has EXACTLY the data-contract columns. Its primary key is
--       (report_id, test_name): one value per test per report.
--   A4. sex uses the ML service's values: 'male' / 'female' (ai-ml-service/src/api/schemas.py).

-- ---------------------------------------------------------------------------
-- patients: one row per patient login. Only de-identified health profile fields.
-- Names, phone numbers and addresses are deliberately NOT stored here.
-- ---------------------------------------------------------------------------
create table public.patients (
  id                    uuid primary key references auth.users (id) on delete cascade,
  age                   integer check (age between 0 and 120),
  sex                   text check (sex in ('male', 'female')),
  pregnant              boolean not null default false,
  height_cm             numeric(5, 1) check (height_cm between 30 and 250),
  weight_kg             numeric(5, 1) check (weight_kg between 1 and 400),
  systolic_bp           integer check (systolic_bp between 50 and 300),
  diastolic_bp          integer check (diastolic_bp between 20 and 200),
  bp_date               date,
  blood_group           text check (blood_group in ('A+','A-','B+','B-','AB+','AB-','O+','O-')),
  emergency_profile_on  boolean not null default false,
  created_at            timestamptz not null default now(),
  updated_at            timestamptz not null default now(),
  constraint patients_bp_order check (diastolic_bp is null or systolic_bp is null or diastolic_bp < systolic_bp)
);
alter table public.patients enable row level security;
comment on table public.patients is 'Patient health profile. id = auth.users.id. No names, phones or addresses.';

-- ---------------------------------------------------------------------------
-- doctors: one row per doctor login. verified is set by an admin, never by the doctor.
-- ---------------------------------------------------------------------------
create table public.doctors (
  id                   uuid primary key references auth.users (id) on delete cascade,
  registration_number  text unique,
  hospital             text,
  verified             boolean not null default false,
  created_at           timestamptz not null default now()
);
alter table public.doctors enable row level security;
comment on table public.doctors is 'Doctor profile. id = auth.users.id. verified=false until checked.';

-- ---------------------------------------------------------------------------
-- reports: one row per uploaded document (photo/PDF) or visit record.
-- file_path is the path inside the private "reports" storage bucket: <patient_id>/<report_id>.<ext>
-- status follows the upload pipeline.
-- ---------------------------------------------------------------------------
create table public.reports (
  report_id    text primary key default ('R-' || substr(md5(gen_random_uuid()::text), 1, 12)),
  patient_id   uuid not null references public.patients (id) on delete cascade,
  report_date  date,
  report_type  text not null default 'lab report' check (report_type in ('lab report', 'visit record')),
  description  text,
  facility     text,
  file_path    text unique,
  status       text not null default 'uploaded'
               check (status in ('uploaded', 'processing', 'extracted', 'confirmed', 'failed')),
  created_at   timestamptz not null default now(),
  -- lets child tables check that their patient_id matches the report's patient
  constraint reports_id_patient_unique unique (report_id, patient_id)
);
alter table public.reports enable row level security;
create index reports_patient_idx on public.reports (patient_id, report_date desc);
comment on column public.reports.status is
  'uploaded -> processing (OCR running) -> extracted (waiting for patient) -> confirmed | failed';

-- ---------------------------------------------------------------------------
-- test_results: EXACTLY the frozen team data contract.
-- {"report_id","patient_id","test_name","value","unit","ref_low","ref_high","test_date","lab_name"}
-- Rows are written only after the patient confirms the OCR values.
-- ---------------------------------------------------------------------------
create table public.test_results (
  report_id   text    not null,
  patient_id  uuid    not null,
  test_name   text    not null,
  value       numeric not null,
  unit        text    not null,
  ref_low     numeric,
  ref_high    numeric,
  test_date   date    not null,
  lab_name    text,
  primary key (report_id, test_name),
  foreign key (report_id, patient_id) references public.reports (report_id, patient_id) on delete cascade,
  constraint test_results_ref_order check (ref_low is null or ref_high is null or ref_low <= ref_high)
);
alter table public.test_results enable row level security;
create index test_results_patient_idx on public.test_results (patient_id, test_name, test_date desc);

-- ---------------------------------------------------------------------------
-- summaries: one row per analysis run.
-- Two-step design (Edge Functions are limited to 150 s on the Free plan; /analyze with
-- Gemini can take ~2 min):
--   step 1  analyze-record   -> ML /analyze (include_summary=false)  -> analysis saved,
--                               summary_status = 'pending'
--   step 2  summarize-record -> ML /ai/summary (use_ai=true)          -> summaries saved,
--                               summary_status = 'done' | 'failed'
-- The website shows the analysis at once and polls summary_status.
-- ---------------------------------------------------------------------------
create table public.summaries (
  id                 bigint generated always as identity primary key,
  patient_id         uuid not null references public.patients (id) on delete cascade,
  language           text not null default 'en' check (language in ('en', 'hi')),
  analysis           jsonb,
  patient_summary    text,
  doctor_summary     text,
  source_report_ids  text[] not null default '{}',
  grounding_status   text check (grounding_status in
                       ('passed', 'passed_after_retry', 'fallback_template', 'template_only')),
  summary_status     text not null default 'pending' check (summary_status in ('pending', 'done', 'failed')),
  created_at         timestamptz not null default now(),
  updated_at         timestamptz not null default now()
);
alter table public.summaries enable row level security;
create index summaries_patient_idx on public.summaries (patient_id, created_at desc);

-- ---------------------------------------------------------------------------
-- updated_at helper
-- ---------------------------------------------------------------------------
create or replace function public.set_updated_at()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  new.updated_at := now();
  return new;
end;
$$;

create trigger patients_set_updated_at  before update on public.patients
  for each row execute function public.set_updated_at();
create trigger summaries_set_updated_at before update on public.summaries
  for each row execute function public.set_updated_at();

-- ---------------------------------------------------------------------------
-- Sign-up trigger: creates the patients or doctors row for every new auth user.
-- The website sends the role at sign-up: supabase.auth.signInWithOtp({ email,
--   options: { data: { role: 'doctor', registration_number: '...', hospital: '...' } } })
-- Anything other than 'doctor' becomes a patient. A doctor always starts with verified=false,
-- so choosing "doctor" at sign-up gives no access by itself.
-- ---------------------------------------------------------------------------
create or replace function public.handle_new_user()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if coalesce(new.raw_user_meta_data ->> 'role', 'patient') = 'doctor' then
    insert into public.doctors (id, registration_number, hospital)
    values (new.id,
            nullif(new.raw_user_meta_data ->> 'registration_number', ''),
            nullif(new.raw_user_meta_data ->> 'hospital', ''));
  else
    insert into public.patients (id) values (new.id);
  end if;
  return new;
end;
$$;

create trigger on_auth_user_created
  after insert on auth.users
  for each row execute function public.handle_new_user();

-- ---------------------------------------------------------------------------
-- Role helper for Edge Functions and for the security module's policies.
-- Returns 'patient', 'doctor' or null for the given user id.
-- ---------------------------------------------------------------------------
create or replace function public.user_role(uid uuid)
returns text
language sql
stable
security definer
set search_path = ''
as $$
  select case
    when exists (select 1 from public.doctors  d where d.id = uid) then 'doctor'
    when exists (select 1 from public.patients p where p.id = uid) then 'patient'
  end;
$$;
-- Only the service role (Edge Functions) may call it for now; the security module decides whether
-- policies need it for 'authenticated'.
revoke execute on function public.user_role(uuid) from public, anon, authenticated;
grant execute on function public.user_role(uuid) to service_role;
revoke execute on function public.handle_new_user() from public, anon, authenticated;
