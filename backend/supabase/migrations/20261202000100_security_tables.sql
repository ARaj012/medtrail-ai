-- MedTrail security module (owner: Member 3): consent grants, nominees, audit log,
-- and the two functions the backend already calls: doctor_has_access() and log_access().
--
-- Creates: access_grants, nominees, audit_log
--          doctor_has_access(), log_access(), verify_doctor()
--
-- RLS is ENABLED on every table here with NO policies: the website reaches these tables only
-- through Edge Functions (service role), which check the login and filter by the caller.
-- Every function below is SECURITY DEFINER with an empty search_path and can be called by the
-- service role ONLY (never by anon / authenticated users).

-- ---------------------------------------------------------------------------
-- nominees: a patient's emergency contact(s). Only an email address is stored.
-- verified = the nominee proved they own the email (logged in with an email code and confirmed).
-- Only a verified nominee can approve a break-the-glass request.
-- ---------------------------------------------------------------------------
create table public.nominees (
  id           uuid primary key default gen_random_uuid(),
  patient_id   uuid not null references public.patients (id) on delete cascade,
  email        text not null check (email = lower(email) and email ~ '^[^@\s]+@[^@\s]+\.[^@\s]+$' and length(email) <= 254),
  verified     boolean not null default false,
  verified_at  timestamptz,
  created_at   timestamptz not null default now(),
  constraint nominees_patient_email_unique unique (patient_id, email)
);
alter table public.nominees enable row level security;
create index nominees_email_idx on public.nominees (email);
comment on table public.nominees is 'Emergency contacts (email only). verified=true after the nominee logs in with an email code and confirms.';

-- ---------------------------------------------------------------------------
-- access_grants: one row per permission for a doctor to see a patient's record.
--   source 'qr':          the patient creates it (approved at once) and shows a QR code.
--                         The QR holds a one-time token; only its SHA-256 hash is stored here.
--                         doctor_id is NULL until a verified doctor redeems the token.
--   source 'break_glass': a verified doctor asks for emergency access; it is pending
--                         (approved_at NULL) until a verified nominee approves it.
-- A grant gives access only while: doctor_id matches, approved_at is set, revoked = false,
-- and expires_at > now().
-- ---------------------------------------------------------------------------
create table public.access_grants (
  id                uuid primary key default gen_random_uuid(),
  patient_id        uuid not null references public.patients (id) on delete cascade,
  doctor_id         uuid references public.doctors (id) on delete cascade,
  source            text not null check (source in ('qr', 'break_glass')),
  token_hash        text unique check (token_hash ~ '^[0-9a-f]{64}$'),  -- sha256 hex of the QR token
  token_expires_at  timestamptz,                -- the QR must be scanned before this
  reason            text check (length(reason) <= 500),   -- break-glass: why access is needed
  approved_at       timestamptz,                -- qr: at creation; break_glass: when the nominee approves
  approved_by       uuid,                       -- break_glass: the nominee's user id
  redeemed_at       timestamptz,                -- qr: when the doctor scanned it
  expires_at        timestamptz not null,
  revoked           boolean not null default false,
  revoked_at        timestamptz,
  created_at        timestamptz not null default now(),
  constraint access_grants_qr_shape check (source <> 'qr' or (token_hash is not null and token_expires_at is not null)),
  constraint access_grants_bg_shape check (source <> 'break_glass' or (doctor_id is not null and reason is not null))
);
alter table public.access_grants enable row level security;
create index access_grants_lookup_idx on public.access_grants (doctor_id, patient_id) where not revoked;
create index access_grants_patient_idx on public.access_grants (patient_id, created_at desc);
comment on table public.access_grants is 'Doctor access to a patient: QR consent (24 h) or approved break-the-glass (4 h).';

-- ---------------------------------------------------------------------------
-- audit_log: APPEND-ONLY record of every view, grant, revoke and break-the-glass event.
-- actor_id has no foreign key on purpose: deleting a doctor must not delete their audit trail.
-- patient_id cascades only so a patient's full erasure removes their data (see trigger).
-- ---------------------------------------------------------------------------
create table public.audit_log (
  id          bigint generated always as identity primary key,
  actor_id    uuid,                 -- who did it (patient, doctor, nominee); NULL = admin / system
  patient_id  uuid references public.patients (id) on delete cascade,
  action      text not null check (action ~ '^[a-z_]{1,50}$'),
  detail      jsonb not null default '{}'::jsonb,
  at          timestamptz not null default now()
);
alter table public.audit_log enable row level security;
create index audit_log_patient_idx on public.audit_log (patient_id, at desc);
create index audit_log_actor_idx on public.audit_log (actor_id, at desc);
comment on table public.audit_log is 'Append-only audit trail. Rows cannot be changed; deleted only with the patient (erasure).';

-- Append-only, enforced twice: no privileges, and a trigger that also stops the table owner.
revoke update, delete, truncate on public.audit_log from public, anon, authenticated, service_role;

create or replace function public.audit_log_append_only()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  -- The only allowed delete is the cascade when the patient row itself is gone (erasure).
  if tg_op = 'DELETE' and old.patient_id is not null
     and not exists (select 1 from public.patients p where p.id = old.patient_id) then
    return old;
  end if;
  raise exception 'audit_log is append-only' using errcode = '42501';
end;
$$;
create trigger audit_log_no_update before update on public.audit_log
  for each row execute function public.audit_log_append_only();
create trigger audit_log_no_delete before delete on public.audit_log
  for each row execute function public.audit_log_append_only();
create trigger audit_log_no_truncate before truncate on public.audit_log
  for each statement execute function public.audit_log_append_only();
revoke execute on function public.audit_log_append_only() from public, anon, authenticated;

-- ---------------------------------------------------------------------------
-- doctor_has_access: TRUE only for a VERIFIED doctor with an approved, unrevoked,
-- unexpired grant (QR consent or approved break-the-glass) for this patient.
-- Signature fixed by the backend (get-records, get-report-file, check-duplicates).
-- ---------------------------------------------------------------------------
create or replace function public.doctor_has_access(p_doctor uuid, p_patient uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select coalesce((
    select true
    from public.doctors d
    join public.access_grants g on g.doctor_id = d.id
    where d.id = p_doctor
      and d.verified
      and g.patient_id = p_patient
      and g.approved_at is not null
      and not g.revoked
      and g.expires_at > now()
    limit 1
  ), false);
$$;

-- ---------------------------------------------------------------------------
-- log_access: writes ONE audit_log row. Raises an error if it cannot (never fails silently).
-- If a doctor's access comes only from an emergency session, the row is marked break_glass.
-- Signature fixed by the backend.
-- ---------------------------------------------------------------------------
create or replace function public.log_access(p_actor uuid, p_patient uuid, p_action text, p_detail jsonb)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_detail jsonb := coalesce(p_detail, '{}'::jsonb);
  v_rows   integer;
begin
  if p_action is null or p_action !~ '^[a-z_]{1,50}$' then
    raise exception 'log_access: invalid action' using errcode = '22023';
  end if;
  if jsonb_typeof(v_detail) <> 'object' then
    raise exception 'log_access: detail must be a JSON object' using errcode = '22023';
  end if;
  if p_actor is not null and p_patient is not null
     and exists (select 1 from public.doctors d where d.id = p_actor)
     and exists (select 1 from public.access_grants g
                 where g.doctor_id = p_actor and g.patient_id = p_patient and g.source = 'break_glass'
                   and g.approved_at is not null and not g.revoked and g.expires_at > now())
     and not exists (select 1 from public.access_grants g
                 where g.doctor_id = p_actor and g.patient_id = p_patient and g.source = 'qr'
                   and g.approved_at is not null and not g.revoked and g.expires_at > now()) then
    v_detail := v_detail || '{"break_glass": true}'::jsonb;
  end if;

  insert into public.audit_log (actor_id, patient_id, action, detail)
  values (p_actor, p_patient, p_action, v_detail);
  get diagnostics v_rows = row_count;
  if v_rows <> 1 then
    raise exception 'log_access: audit row not written' using errcode = 'P0002';
  end if;
end;
$$;

-- ---------------------------------------------------------------------------
-- verify_doctor: the ONLY way to set doctors.verified. Admin use only (service role / SQL editor):
--   select public.verify_doctor('<doctor uuid>');          -- verify
--   select public.verify_doctor('<doctor uuid>', false);   -- withdraw verification
-- Returns false if no such doctor. Logged in audit_log (actor NULL = admin).
-- ---------------------------------------------------------------------------
create or replace function public.verify_doctor(p_doctor uuid, p_verified boolean default true)
returns boolean
language plpgsql
security definer
set search_path = ''
as $$
begin
  if p_verified is null then
    raise exception 'verify_doctor: p_verified must be true or false' using errcode = '22023';
  end if;
  update public.doctors set verified = p_verified where id = p_doctor;
  if not found then
    return false;
  end if;
  insert into public.audit_log (actor_id, patient_id, action, detail)
  values (null, null, case when p_verified then 'doctor_verified' else 'doctor_unverified' end,
          jsonb_build_object('doctor_id', p_doctor));
  return true;
end;
$$;

revoke execute on function public.doctor_has_access(uuid, uuid) from public, anon, authenticated;
revoke execute on function public.log_access(uuid, uuid, text, jsonb) from public, anon, authenticated;
revoke execute on function public.verify_doctor(uuid, boolean) from public, anon, authenticated;
grant  execute on function public.doctor_has_access(uuid, uuid) to service_role;
grant  execute on function public.log_access(uuid, uuid, text, jsonb) to service_role;
grant  execute on function public.verify_doctor(uuid, boolean) to service_role;

-- The new tables are reached only through Edge Functions: no direct table rights for the website roles.
revoke all on public.access_grants, public.nominees, public.audit_log from anon, authenticated;
