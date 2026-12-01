-- confirm_test_results(): saves the values a patient confirmed, in ONE transaction
-- (owner: Member 2). Called only by the confirm-values Edge Function (service role).
--
-- 1. Checks the report belongs to the patient and is not already confirmed.
-- 2. Replaces any earlier rows for that report (a patient may correct and re-confirm
--    before confirmation is final).
-- 3. Inserts the rows with report_id and patient_id taken from the SERVER, not the website.
-- 4. Sets reports.status = 'confirmed'.
-- If any row breaks a table rule, nothing at all is saved.

create or replace function public.confirm_test_results(
  p_report_id  text,
  p_patient_id uuid,
  p_rows       jsonb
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
  for update;                                   -- lock the report row during the save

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
  from jsonb_to_recordset(p_rows) as r(
    test_name text, value numeric, unit text, ref_low numeric, ref_high numeric, test_date date, lab_name text
  );
  get diagnostics v_inserted = row_count;

  update public.reports set status = 'confirmed' where report_id = p_report_id;
  return v_inserted;
end;
$$;

revoke execute on function public.confirm_test_results(text, uuid, jsonb) from public, anon, authenticated;
grant execute on function public.confirm_test_results(text, uuid, jsonb) to service_role;
