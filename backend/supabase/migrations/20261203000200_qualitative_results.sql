-- Positive / Negative test results (owner: Member 2).
-- Tests such as Malaria smear, Dengue NS1, Widal or HBsAg give a WORD (Positive / Negative /
-- Reactive ...), not a number, so they cannot go into test_results (value numeric not null,
-- the frozen data contract). They get their own table with the same keys.
--
-- result  is exactly what the report says, mapped to one of three words. MedTrail never decides it.
-- detail  is a short printed extra, e.g. a Widal titre "1:160" or a species "P. vivax".
-- The allowed test names are checked by the Edge Function (confirm-values) from one shared list.
-- Rows are written only after the patient (or a family member allowed to upload) confirms them.

create table public.qualitative_results (
  report_id   text not null,
  patient_id  uuid not null,
  test_name   text not null check (length(test_name) between 2 and 80),
  result      text not null check (result in ('positive', 'negative', 'equivocal')),
  detail      text check (length(detail) <= 60),
  test_date   date not null,
  lab_name    text check (length(lab_name) <= 120),
  primary key (report_id, test_name),
  foreign key (report_id, patient_id) references public.reports (report_id, patient_id) on delete cascade
);
alter table public.qualitative_results enable row level security;
create index qualitative_results_patient_idx on public.qualitative_results (patient_id, test_date desc);
revoke all on public.qualitative_results from anon, authenticated;
comment on table public.qualitative_results is
  'Word results (positive/negative/equivocal) such as Malaria, Dengue NS1, Widal. Saved only after the patient confirms.';

-- confirm_test_results() also saves the confirmed Positive/Negative results of the same report.
-- Same rules as before: one transaction, the report must belong to the patient and must not be
-- confirmed yet; report_id and patient_id always come from the SERVER.
drop function if exists public.confirm_test_results(text, uuid, jsonb, jsonb);

create or replace function public.confirm_test_results(
  p_report_id   text,
  p_patient_id  uuid,
  p_rows        jsonb,
  p_conditions  jsonb default '[]'::jsonb,
  p_qualitative jsonb default '[]'::jsonb
)
returns integer
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_status   text;
  v_inserted integer;
begin
  select status into v_status
  from public.reports
  where report_id = p_report_id and patient_id = p_patient_id
  for update;

  if v_status is null then
    raise exception 'report_not_found' using errcode = 'P0002';
  end if;
  if v_status = 'confirmed' then
    raise exception 'already_confirmed' using errcode = 'P0001';
  end if;

  delete from public.test_results where report_id = p_report_id;
  insert into public.test_results
    (report_id, patient_id, test_name, value, unit, ref_low, ref_high, test_date, lab_name)
  select p_report_id, p_patient_id, r.test_name, r.value, r.unit, r.ref_low, r.ref_high, r.test_date, r.lab_name
  from jsonb_to_recordset(coalesce(p_rows, '[]'::jsonb)) as r(
    test_name text, value numeric, unit text, ref_low numeric, ref_high numeric, test_date date, lab_name text
  );
  get diagnostics v_inserted = row_count;

  delete from public.qualitative_results where report_id = p_report_id;
  insert into public.qualitative_results (report_id, patient_id, test_name, result, detail, test_date, lab_name)
  select p_report_id, p_patient_id, q.test_name, q.result, q.detail, q.test_date, q.lab_name
  from jsonb_to_recordset(coalesce(p_qualitative, '[]'::jsonb))
       as q(test_name text, result text, detail text, test_date date, lab_name text);

  insert into public.conditions (patient_id, report_id, name, onset_date, end_date, status)
  select p_patient_id, p_report_id, c.name, c.onset_date, c.end_date, c.status
  from jsonb_to_recordset(coalesce(p_conditions, '[]'::jsonb))
       as c(name text, onset_date date, end_date date, status text);

  update public.reports set status = 'confirmed' where report_id = p_report_id;
  return v_inserted;
end;
$$;

revoke execute on function public.confirm_test_results(text, uuid, jsonb, jsonb, jsonb) from public, anon, authenticated;
grant execute on function public.confirm_test_results(text, uuid, jsonb, jsonb, jsonb) to service_role;
