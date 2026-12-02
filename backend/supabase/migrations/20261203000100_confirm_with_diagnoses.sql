-- confirm_test_results() now also saves the diagnoses the patient confirmed from the same report
-- (owner: Member 2). Diagnoses come only from what the doctor wrote on the report (OCR), and only
-- after the patient ticks them. Same rules as before: one transaction, report must belong to the
-- patient and must not be confirmed yet; report_id and patient_id come from the SERVER.

drop function if exists public.confirm_test_results(text, uuid, jsonb);

create or replace function public.confirm_test_results(
  p_report_id  text,
  p_patient_id uuid,
  p_rows       jsonb,
  p_conditions jsonb default '[]'::jsonb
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

  insert into public.conditions (patient_id, report_id, name, onset_date, end_date, status)
  select p_patient_id, p_report_id, c.name, c.onset_date, c.end_date, c.status
  from jsonb_to_recordset(coalesce(p_conditions, '[]'::jsonb))
       as c(name text, onset_date date, end_date date, status text);

  update public.reports set status = 'confirmed' where report_id = p_report_id;
  return v_inserted;
end;
$$;

revoke execute on function public.confirm_test_results(text, uuid, jsonb, jsonb) from public, anon, authenticated;
grant execute on function public.confirm_test_results(text, uuid, jsonb, jsonb) to service_role;
