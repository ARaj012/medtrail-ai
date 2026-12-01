-- add_visit_record(): saves a doctor's visit (prescription / discharge summary) that the PATIENT
-- types in, in ONE transaction (owner: Member 2). Called only by the add-visit-record Edge Function.
--
-- Creates a reports row (report_type 'visit record', status 'confirmed') and its conditions,
-- medications, allergies and BP readings, all carrying that report_id (history format rule).
-- If any item breaks a table rule, nothing at all is saved.

create or replace function public.add_visit_record(
  p_patient_id uuid,
  p_report     jsonb,
  p_items      jsonb
)
returns text
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_report_id text;
begin
  insert into public.reports (patient_id, report_date, report_type, description, facility, status)
  values (p_patient_id,
          (p_report ->> 'report_date')::date,
          'visit record',
          nullif(p_report ->> 'description', ''),
          nullif(p_report ->> 'facility', ''),
          'confirmed')
  returning report_id into v_report_id;

  insert into public.conditions (patient_id, report_id, name, onset_date, end_date, status)
  select p_patient_id, v_report_id, c.name, c.onset_date, c.end_date, c.status
  from jsonb_to_recordset(coalesce(p_items -> 'conditions', '[]'))
       as c(name text, onset_date date, end_date date, status text);

  insert into public.medications (patient_id, report_id, name, start_date, stop_date, status)
  select p_patient_id, v_report_id, m.name, m.start_date, m.stop_date, m.status
  from jsonb_to_recordset(coalesce(p_items -> 'medications', '[]'))
       as m(name text, start_date date, stop_date date, status text);

  insert into public.allergies (patient_id, report_id, substance, reaction, recorded_date)
  select p_patient_id, v_report_id, a.substance, a.reaction, a.recorded_date
  from jsonb_to_recordset(coalesce(p_items -> 'allergies', '[]'))
       as a(substance text, reaction text, recorded_date date);

  insert into public.bp_readings (patient_id, report_id, systolic, diastolic, date)
  select p_patient_id, v_report_id, b.systolic, b.diastolic, b.date
  from jsonb_to_recordset(coalesce(p_items -> 'bp_readings', '[]'))
       as b(systolic integer, diastolic integer, date date);

  return v_report_id;
end;
$$;

revoke execute on function public.add_visit_record(uuid, jsonb, jsonb) from public, anon, authenticated;
grant execute on function public.add_visit_record(uuid, jsonb, jsonb) to service_role;
