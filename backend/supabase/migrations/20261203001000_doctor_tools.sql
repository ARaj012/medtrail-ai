-- Doctor tools (Dec 2026, Member 2 with Member 3's security rules):
--   1. doctor profile fields (name as registered, council) + self-service profile with a safe verification reset
--   2. admins + admin verification of doctors (actor recorded in the audit log)
--   3. doctor visit notes: written by a doctor WITH the patient's active consent, read by the patient and by
--      doctors with consent; append-only (a medical note is never edited or deleted by the doctor)
-- Everything is reached only through Edge Functions (service role). RLS is on with no policies.

-- ---------------------------------------------------------------------------
-- 1. Doctor profile
-- ---------------------------------------------------------------------------
alter table public.doctors
  add column if not exists display_name       text,
  add column if not exists council            text,
  add column if not exists profile_updated_at timestamptz;

-- Only the new columns get table checks: registration number and hospital are also written by the sign-up
-- trigger, and a table check there would make a sign-up fail with an unreadable error. Their shape is checked
-- in doctor_update_profile (and an admin checks them before verifying).
alter table public.doctors
  add constraint doctors_display_name_len check (display_name is null or char_length(display_name) between 2 and 80),
  add constraint doctors_council_len      check (council is null or char_length(council) between 2 and 80);

comment on column public.doctors.display_name is 'Doctor''s name as in the medical register (needed to check the registration).';
comment on column public.doctors.council is 'Council that issued the registration, e.g. Karnataka Medical Council or National Medical Commission.';

-- doctor_update_profile: the doctor edits their own profile. Changing the NAME, REGISTRATION NUMBER or COUNCIL
-- of a verified doctor removes the verification (an admin must check the new details); the hospital may change freely.
create or replace function public.doctor_update_profile(
  p_doctor uuid, p_display_name text, p_registration_number text, p_council text, p_hospital text)
returns table (display_name text, registration_number text, council text, hospital text,
               verified boolean, verification_reset boolean)
language plpgsql
security definer
set search_path = ''
as $$
declare
  d        public.doctors%rowtype;
  v_name   text := nullif(btrim(regexp_replace(coalesce(p_display_name, ''), '\s+', ' ', 'g')), '');
  v_reg    text := upper(nullif(btrim(coalesce(p_registration_number, '')), ''));
  v_council text := nullif(btrim(regexp_replace(coalesce(p_council, ''), '\s+', ' ', 'g')), '');
  v_hosp   text := nullif(btrim(regexp_replace(coalesce(p_hospital, ''), '\s+', ' ', 'g')), '');
  v_reset  boolean := false;
begin
  select * into d from public.doctors where id = p_doctor for update;
  if not found then
    raise exception 'not_a_doctor';
  end if;
  if v_name is null or char_length(v_name) not between 2 and 80 then
    raise exception 'invalid_name';
  end if;
  if v_reg is null or v_reg !~ '^[A-Z0-9][A-Z0-9/ .-]{1,29}$' then
    raise exception 'invalid_registration';
  end if;
  if v_council is null or char_length(v_council) not between 2 and 80 then
    raise exception 'invalid_council';
  end if;
  if v_hosp is not null and char_length(v_hosp) > 120 then
    raise exception 'invalid_hospital';
  end if;
  if exists (select 1 from public.doctors o where o.id <> p_doctor and upper(o.registration_number) = v_reg) then
    raise exception 'registration_taken';
  end if;

  v_reset := d.verified and (
    v_name is distinct from d.display_name
    or v_reg is distinct from upper(coalesce(d.registration_number, ''))
    or v_council is distinct from d.council);

  update public.doctors o
     set display_name = v_name, registration_number = v_reg, council = v_council, hospital = v_hosp,
         verified = case when v_reset then false else o.verified end,
         profile_updated_at = now()
   where o.id = p_doctor;

  if v_reset then
    insert into public.audit_log (actor_id, patient_id, action, detail)
    values (p_doctor, null, 'doctor_verification_reset', jsonb_build_object('doctor_id', p_doctor));
  end if;

  return query select v_name, v_reg, v_council, v_hosp, (d.verified and not v_reset), v_reset;
end;
$$;

-- ---------------------------------------------------------------------------
-- 2. Admins
-- ---------------------------------------------------------------------------
create table if not exists public.admins (
  user_id   uuid primary key references auth.users (id) on delete cascade,
  added_at  timestamptz not null default now()
);
alter table public.admins enable row level security;
revoke all on public.admins from anon, authenticated;
comment on table public.admins is 'MedTrail admins (verify doctors). Added only with SQL by the project owner.';

create or replace function public.is_admin(p_user uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (select 1 from public.admins a where a.user_id = p_user);
$$;

-- admin_list_doctors: every doctor with the details an admin needs to check the registration.
create or replace function public.admin_list_doctors(p_admin uuid)
returns table (id uuid, email text, display_name text, registration_number text, council text, hospital text,
               verified boolean, created_at timestamptz, profile_updated_at timestamptz)
language plpgsql
stable
security definer
set search_path = ''
as $$
begin
  if not public.is_admin(p_admin) then
    raise exception 'not_admin';
  end if;
  return query
    select d.id, u.email::text, d.display_name, d.registration_number, d.council, d.hospital,
           d.verified, d.created_at, d.profile_updated_at
      from public.doctors d
      join auth.users u on u.id = d.id
     order by d.verified, coalesce(d.profile_updated_at, d.created_at) desc
     limit 500;
end;
$$;

-- admin_set_doctor_verified: verify or withdraw. Not for yourself; verifying needs a complete profile.
create or replace function public.admin_set_doctor_verified(p_admin uuid, p_doctor uuid, p_verified boolean)
returns boolean
language plpgsql
security definer
set search_path = ''
as $$
declare
  d public.doctors%rowtype;
begin
  if not public.is_admin(p_admin) then
    raise exception 'not_admin';
  end if;
  if p_verified is null then
    raise exception 'invalid_input';
  end if;
  if p_admin = p_doctor then
    raise exception 'self_verify';
  end if;
  select * into d from public.doctors where id = p_doctor for update;
  if not found then
    raise exception 'doctor_not_found';
  end if;
  if p_verified and (d.display_name is null or d.registration_number is null or d.council is null) then
    raise exception 'profile_incomplete';
  end if;
  update public.doctors set verified = p_verified where id = p_doctor;
  insert into public.audit_log (actor_id, patient_id, action, detail)
  values (p_admin, null, case when p_verified then 'doctor_verified' else 'doctor_unverified' end,
          jsonb_build_object('doctor_id', p_doctor));
  return p_verified;
end;
$$;

-- ---------------------------------------------------------------------------
-- 3. Doctor notes
-- ---------------------------------------------------------------------------
create table if not exists public.doctor_notes (
  id          bigint generated always as identity primary key,
  patient_id  uuid not null references public.patients (id) on delete cascade,
  doctor_id   uuid references public.doctors (id) on delete set null,   -- kept if the doctor account is deleted
  note        text not null check (char_length(note) between 1 and 1000),
  created_at  timestamptz not null default now()
);
alter table public.doctor_notes enable row level security;
revoke all on public.doctor_notes from anon, authenticated;
create index if not exists doctor_notes_patient_idx on public.doctor_notes (patient_id, created_at desc);
comment on table public.doctor_notes is 'Visit notes written by a doctor with the patient''s consent. Append-only.';

-- Append-only: notes are a medical record; no edits, no deletes (except with the patient: erasure cascade).
revoke update, truncate on public.doctor_notes from public, anon, authenticated, service_role;

create or replace function public.doctor_notes_no_update()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  -- the only allowed change is the doctor_id becoming NULL when a doctor account is deleted
  if tg_op = 'UPDATE' and new.doctor_id is null and old.doctor_id is not null
     and new.note = old.note and new.patient_id = old.patient_id and new.created_at = old.created_at then
    return new;
  end if;
  raise exception 'doctor_notes is append-only';
end;
$$;
drop trigger if exists doctor_notes_append_only on public.doctor_notes;
create trigger doctor_notes_append_only before update on public.doctor_notes
  for each row execute function public.doctor_notes_no_update();

-- add_doctor_note: verified doctor + active consent; the note and its audit row are written together.
create or replace function public.add_doctor_note(p_doctor uuid, p_patient uuid, p_note text)
returns table (id bigint, created_at timestamptz)
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_note text := btrim(coalesce(p_note, ''));
  v_id   bigint;
  v_at   timestamptz;
begin
  if not exists (select 1 from public.doctors d where d.id = p_doctor and d.verified) then
    raise exception 'not_verified';
  end if;
  if not public.doctor_has_access(p_doctor, p_patient) then
    raise exception 'no_consent';
  end if;
  if char_length(v_note) not between 1 and 1000 then
    raise exception 'invalid_note';
  end if;
  if (select count(*) from public.doctor_notes n
       where n.doctor_id = p_doctor and n.patient_id = p_patient and n.created_at > now() - interval '1 day') >= 20 then
    raise exception 'too_many_notes';
  end if;
  insert into public.doctor_notes (patient_id, doctor_id, note) values (p_patient, p_doctor, v_note)
    returning doctor_notes.id, doctor_notes.created_at into v_id, v_at;
  perform public.log_access(p_doctor, p_patient, 'note_added', jsonb_build_object('note_id', v_id));
  return query select v_id, v_at;
end;
$$;

-- ---------------------------------------------------------------------------
-- Rights: service role only (Edge Functions).
-- ---------------------------------------------------------------------------
revoke execute on function public.doctor_update_profile(uuid, text, text, text, text) from public, anon, authenticated;
revoke execute on function public.is_admin(uuid) from public, anon, authenticated;
revoke execute on function public.admin_list_doctors(uuid) from public, anon, authenticated;
revoke execute on function public.admin_set_doctor_verified(uuid, uuid, boolean) from public, anon, authenticated;
revoke execute on function public.add_doctor_note(uuid, uuid, text) from public, anon, authenticated;
revoke execute on function public.doctor_notes_no_update() from public, anon, authenticated;
grant execute on function public.doctor_update_profile(uuid, text, text, text, text) to service_role;
grant execute on function public.is_admin(uuid) to service_role;
grant execute on function public.admin_list_doctors(uuid) to service_role;
grant execute on function public.admin_set_doctor_verified(uuid, uuid, boolean) to service_role;
grant execute on function public.add_doctor_note(uuid, uuid, text) to service_role;
-- no delete for the service role: a note goes away only with the patient (FK cascade on erasure)
revoke delete on public.doctor_notes from service_role;
grant select, insert on public.doctor_notes to service_role;
grant select, insert, delete on public.admins to service_role;
