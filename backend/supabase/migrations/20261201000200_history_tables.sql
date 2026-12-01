-- MedTrail history tables (owner: Member 2). STATUS: PROPOSAL, to be agreed by the team.
--
-- Why: the ML service's history format (ai-ml-service/docs/history_format.md) needs the
-- patient's conditions, medicines, allergies and BP readings, and EVERY item must carry the
-- report_id of the document it came from. Separate small tables keep that link enforced by
-- the database (a foreign key), which jsonb columns on patients could not do.
--
-- These four tables are NOT in the fixed list of eight. If the team prefers jsonb on
-- patients, this file is replaced and only the history builder in analyze-record changes.
--
-- RLS is enabled on every table; policies come from Member 3.

create table public.conditions (
  id          bigint generated always as identity primary key,
  patient_id  uuid not null,
  report_id   text not null,
  name        text not null,
  onset_date  date,
  end_date    date,
  status      text not null check (status in ('active', 'resolved')),
  foreign key (report_id, patient_id) references public.reports (report_id, patient_id) on delete cascade
);
alter table public.conditions enable row level security;
create index conditions_patient_idx on public.conditions (patient_id);

create table public.medications (
  id          bigint generated always as identity primary key,
  patient_id  uuid not null,
  report_id   text not null,
  name        text not null,
  start_date  date,
  stop_date   date,
  status      text not null check (status in ('ongoing', 'stopped')),
  foreign key (report_id, patient_id) references public.reports (report_id, patient_id) on delete cascade
);
alter table public.medications enable row level security;
create index medications_patient_idx on public.medications (patient_id);

create table public.allergies (
  id             bigint generated always as identity primary key,
  patient_id     uuid not null,
  report_id      text not null,
  substance      text not null,
  reaction       text,
  recorded_date  date,
  foreign key (report_id, patient_id) references public.reports (report_id, patient_id) on delete cascade
);
alter table public.allergies enable row level security;
create index allergies_patient_idx on public.allergies (patient_id);

create table public.bp_readings (
  id          bigint generated always as identity primary key,
  patient_id  uuid not null,
  report_id   text not null,          -- sent to the ML service as "source"
  systolic    integer not null check (systolic between 50 and 300),
  diastolic   integer not null check (diastolic between 20 and 200),
  date        date not null,
  check (diastolic < systolic),
  foreign key (report_id, patient_id) references public.reports (report_id, patient_id) on delete cascade
);
alter table public.bp_readings enable row level security;
create index bp_readings_patient_idx on public.bp_readings (patient_id, date desc);
