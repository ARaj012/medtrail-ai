-- Symptom diary, symptom photos, follow-up visits and who added a report (Dec 2026, Member 2).
--
-- symptom_entries: what the patient felt (symptom, where, how bad, since when, temperature) and the result of
--   the red-flag questions. The advice shown comes from frontend/src/content/symptoms.json (NHS / WHO sources);
--   nothing here is a diagnosis. Optional photo (thermometer or injury) in the private symptom-photos bucket.
-- follow_ups: "come back after N days" set by a doctor (with consent) or noted by the patient; reminder emails
--   are sent by the send-reminders function the day before and on the day.
-- reports.added_by: who uploaded a report (patient / family / doctor).
-- All tables: RLS on, no policies; reached only through Edge Functions (service role).

-- ---------------------------------------------------------------------------
-- Symptom diary
-- ---------------------------------------------------------------------------
create table if not exists public.symptom_entries (
  id             uuid primary key default gen_random_uuid(),
  patient_id     uuid not null references public.patients (id) on delete cascade,
  symptom        text not null check (symptom ~ '^[a-z_]{2,30}$'),
  body_part      text check (char_length(body_part) between 1 and 40),
  severity       smallint check (severity between 1 and 10),
  started_on     date,
  temperature_c  numeric(4, 1) check (temperature_c between 30 and 45),
  notes          text check (char_length(notes) <= 500),
  triage         text not null check (triage in ('emergency', 'urgent', 'self_care')),
  flags          jsonb not null default '[]'::jsonb check (jsonb_typeof(flags) = 'array'),
  photo_path     text,
  photo_kind     text check (photo_kind in ('thermometer', 'injury', 'other')),
  resolved_on    date,
  created_at     timestamptz not null default now(),
  constraint symptom_photo_shape check ((photo_path is null) = (photo_kind is null))
);
alter table public.symptom_entries enable row level security;
revoke all on public.symptom_entries from anon, authenticated;
create index if not exists symptom_entries_patient_idx on public.symptom_entries (patient_id, created_at desc);
comment on table public.symptom_entries is 'Patient symptom diary with red-flag result. Advice text lives in the website (NHS/WHO sources). Not a diagnosis.';

-- Private bucket for symptom photos (thermometer display, injury). Signed links only, 5 MB, images only.
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('symptom-photos', 'symptom-photos', false, 5242880, array['image/jpeg', 'image/png', 'image/webp'])
on conflict (id) do update
  set public = excluded.public, file_size_limit = excluded.file_size_limit, allowed_mime_types = excluded.allowed_mime_types;

-- ---------------------------------------------------------------------------
-- Follow-up visits
-- ---------------------------------------------------------------------------
create table if not exists public.follow_ups (
  id                  uuid primary key default gen_random_uuid(),
  patient_id          uuid not null references public.patients (id) on delete cascade,
  doctor_id           uuid references public.doctors (id) on delete set null,
  set_by              text not null check (set_by in ('doctor', 'patient')),
  due_date            date not null,
  reason              text check (char_length(reason) <= 200),
  status              text not null default 'pending' check (status in ('pending', 'done', 'cancelled')),
  email_reminder      boolean not null default true,
  reminded_before_at  timestamptz,   -- "tomorrow" email sent
  reminded_on_at      timestamptz,   -- "today" email sent
  created_at          timestamptz not null default now(),
  updated_at          timestamptz not null default now()
);
alter table public.follow_ups enable row level security;
revoke all on public.follow_ups from anon, authenticated;
create index if not exists follow_ups_patient_idx on public.follow_ups (patient_id, due_date);
create index if not exists follow_ups_due_idx on public.follow_ups (due_date) where status = 'pending';
comment on table public.follow_ups is 'Return visits: set by a doctor with consent or noted by the patient. Reminder emails the day before and on the day.';

-- ---------------------------------------------------------------------------
-- Who added a report
-- ---------------------------------------------------------------------------
alter table public.reports add column if not exists added_by text not null default 'patient'
  check (added_by in ('patient', 'family', 'doctor'));
alter table public.reports add column if not exists added_by_doctor uuid references public.doctors (id) on delete set null;

grant select, insert, update, delete on public.symptom_entries to service_role;
grant select, insert, update on public.follow_ups to service_role;
