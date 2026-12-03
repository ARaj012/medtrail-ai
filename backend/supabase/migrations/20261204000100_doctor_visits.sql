-- Doctor's visit log and monthly report (Dec 2026).
--
-- MedTrail visits are recorded AUTOMATICALLY when a doctor's access starts (QR scanned, or emergency access
-- approved). A visit keeps ONLY: doctor, patient (for "returning patient" and the per-doctor code), date (India
-- time), how they came, and the patient's age and sex ON THAT DAY. No name, no report, no values.
-- One visit per doctor, patient and day (a second scan the same day is the same visit).
-- Walk-in visits (patients without MedTrail) are COUNTS only: date, optional age group and sex. Never a name.
-- When a patient deletes their account, patient_id becomes NULL: the count stays, the code disappears.
-- Reached only through the doctor-visits Edge Function (service role). RLS on, no policies.

create table if not exists public.doctor_visits (
  id            bigint generated always as identity primary key,
  doctor_id     uuid not null references public.doctors (id) on delete cascade,
  patient_id    uuid references public.patients (id) on delete set null,
  visit_date    date not null,
  source        text not null check (source in ('qr', 'break_glass', 'walk_in')),
  age_at_visit  smallint check (age_at_visit between 0 and 120),
  age_group     text check (age_group in ('0-17', '18-40', '41-60', '61+')),
  sex           text check (sex in ('male', 'female')),
  created_at    timestamptz not null default now(),
  constraint doctor_visits_walk_in_shape check (source <> 'walk_in' or (patient_id is null and age_at_visit is null))
);
alter table public.doctor_visits enable row level security;
revoke all on public.doctor_visits from anon, authenticated;
create index if not exists doctor_visits_doctor_idx on public.doctor_visits (doctor_id, visit_date desc);
-- one MedTrail visit per doctor, patient and day
create unique index if not exists doctor_visits_one_per_day
  on public.doctor_visits (doctor_id, patient_id, visit_date) where patient_id is not null;
comment on table public.doctor_visits is 'Doctor visit log: MedTrail visits (auto, age/sex only) and walk-in counts. No names, no health data.';

create or replace function public.age_group_of(p_age integer)
returns text
language sql
immutable
set search_path = ''
as $$
  select case when p_age is null then null when p_age < 18 then '0-17' when p_age <= 40 then '18-40'
              when p_age <= 60 then '41-60' else '61+' end;
$$;

-- Records a MedTrail visit (used by the trigger and the one-time backfill).
create or replace function public.record_doctor_visit(p_doctor uuid, p_patient uuid, p_source text, p_at timestamptz)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_age integer;
  v_sex text;
begin
  if p_doctor is null or p_patient is null then
    return;
  end if;
  select p.age, p.sex into v_age, v_sex from public.patients p where p.id = p_patient;
  insert into public.doctor_visits (doctor_id, patient_id, visit_date, source, age_at_visit, age_group, sex)
  values (p_doctor, p_patient, (p_at at time zone 'Asia/Kolkata')::date, p_source, v_age, public.age_group_of(v_age), v_sex)
  on conflict (doctor_id, patient_id, visit_date) where patient_id is not null do nothing;
end;
$$;

-- Trigger on access_grants: a QR is scanned (redeemed_at set) or an emergency request is approved (approved_at set).
create or replace function public.access_grants_record_visit()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if new.source = 'qr' and old.redeemed_at is null and new.redeemed_at is not null then
    perform public.record_doctor_visit(new.doctor_id, new.patient_id, 'qr', new.redeemed_at);
  elsif new.source = 'break_glass' and old.approved_at is null and new.approved_at is not null and not new.revoked then
    perform public.record_doctor_visit(new.doctor_id, new.patient_id, 'break_glass', new.approved_at);
  end if;
  return new;
end;
$$;
drop trigger if exists access_grants_record_visit on public.access_grants;
create trigger access_grants_record_visit after update on public.access_grants
  for each row execute function public.access_grants_record_visit();

-- One-time backfill from earlier accesses. ASSUMPTION: the age used is the patient's CURRENT age
-- (the age on those earlier days was not stored).
do $$
declare g record;
begin
  for g in select doctor_id, patient_id, source, coalesce(redeemed_at, approved_at) as at
             from public.access_grants
            where doctor_id is not null
              and ((source = 'qr' and redeemed_at is not null) or (source = 'break_glass' and approved_at is not null))
  loop
    perform public.record_doctor_visit(g.doctor_id, g.patient_id, g.source, g.at);
  end loop;
end;
$$;

-- doctor_visit_rows: a doctor's visits between two dates, with the per-doctor patient code, the visit number
-- (1 = first visit of this patient with this doctor) and whether the doctor wrote a note that day or the next.
-- The code is 'MT-' + 6 hex of sha256(doctor:patient): stable for one doctor, different for every doctor,
-- not reversible, and gone when the patient deletes their account.
create or replace function public.doctor_visit_rows(p_doctor uuid, p_from date, p_to date)
returns table (id bigint, visit_date date, source text, patient_code text, age_at_visit smallint, age_group text,
               sex text, visit_number integer, note_written boolean, created_at timestamptz)
language sql
stable
security definer
set search_path = ''
as $$
  with numbered as (
    select v.*,
           case when v.patient_id is null then null
                else (row_number() over (partition by v.patient_id order by v.visit_date, v.id))::integer end as visit_n
      from public.doctor_visits v
     where v.doctor_id = p_doctor and v.visit_date <= p_to
  )
  select n.id, n.visit_date, n.source,
         case when n.patient_id is null then null
              else 'MT-' || substr(encode(sha256(convert_to(p_doctor::text || ':' || n.patient_id::text, 'UTF8')), 'hex'), 1, 6) end,
         n.age_at_visit, n.age_group, n.sex,
         case when n.source = 'walk_in' then null else n.visit_n end,
         case when n.patient_id is null then null
              else exists (select 1 from public.doctor_notes dn
                            where dn.doctor_id = p_doctor and dn.patient_id = n.patient_id
                              and (dn.created_at at time zone 'Asia/Kolkata')::date between n.visit_date and n.visit_date + 1) end,
         n.created_at
    from numbered n
   where n.visit_date >= p_from
   order by n.visit_date desc, n.id desc;
$$;

-- Walk-in (patient without MedTrail): a COUNT with an optional age group and sex. Verified doctors only.
create or replace function public.add_walk_in(p_doctor uuid, p_date date, p_age_group text, p_sex text)
returns bigint
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_today date := (now() at time zone 'Asia/Kolkata')::date;
  v_id bigint;
begin
  if not exists (select 1 from public.doctors d where d.id = p_doctor and d.verified) then
    raise exception 'not_verified';
  end if;
  if p_date is null or p_date > v_today or p_date < v_today - 365 then
    raise exception 'invalid_date';
  end if;
  if p_age_group is not null and p_age_group not in ('0-17', '18-40', '41-60', '61+') then
    raise exception 'invalid_age_group';
  end if;
  if p_sex is not null and p_sex not in ('male', 'female') then
    raise exception 'invalid_sex';
  end if;
  if (select count(*) from public.doctor_visits v where v.doctor_id = p_doctor and v.source = 'walk_in'
        and v.created_at > now() - interval '1 day') >= 300 then
    raise exception 'too_many_walk_ins';
  end if;
  insert into public.doctor_visits (doctor_id, visit_date, source, age_group, sex)
  values (p_doctor, p_date, 'walk_in', p_age_group, p_sex)
  returning doctor_visits.id into v_id;
  return v_id;
end;
$$;

-- Undo a walk-in added by mistake: own walk-ins only, within 24 hours. MedTrail visits cannot be removed.
create or replace function public.remove_walk_in(p_doctor uuid, p_id bigint)
returns boolean
language plpgsql
security definer
set search_path = ''
as $$
begin
  delete from public.doctor_visits v
   where v.id = p_id and v.doctor_id = p_doctor and v.source = 'walk_in' and v.created_at > now() - interval '1 day';
  if not found then
    raise exception 'walk_in_not_found';
  end if;
  return true;
end;
$$;

revoke execute on function public.age_group_of(integer) from public, anon, authenticated;
revoke execute on function public.record_doctor_visit(uuid, uuid, text, timestamptz) from public, anon, authenticated;
revoke execute on function public.access_grants_record_visit() from public, anon, authenticated;
revoke execute on function public.doctor_visit_rows(uuid, date, date) from public, anon, authenticated;
revoke execute on function public.add_walk_in(uuid, date, text, text) from public, anon, authenticated;
revoke execute on function public.remove_walk_in(uuid, bigint) from public, anon, authenticated;
grant execute on function public.doctor_visit_rows(uuid, date, date) to service_role;
grant execute on function public.add_walk_in(uuid, date, text, text) to service_role;
grant execute on function public.remove_walk_in(uuid, bigint) to service_role;
grant select on public.doctor_visits to service_role;
