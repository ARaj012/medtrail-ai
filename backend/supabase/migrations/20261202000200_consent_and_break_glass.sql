-- MedTrail security module (owner: Member 3): QR consent, nominees and break-the-glass.
--
-- Each operation is ONE database function so the change and its audit_log row are written
-- together (both or neither). They are called only by Edge Functions (service role), which
-- check the login first and pass the CALLER's id; the caller never chooses whose data is touched.
-- Expected problems raise a short code as the error message (e.g. 'not_verified'); the Edge
-- Functions turn these codes into clean 4xx answers.
--
-- Time limits:
--   QR consent     : the QR must be scanned within 15 minutes; access lasts 24 hours from creation.
--   Break-the-glass: a nominee must approve within 30 minutes; access then lasts 4 hours.

-- ---------------------------------------------------------------------------
-- Patient creates a QR consent. p_token_hash = sha256 hex of the random token in the QR.
-- ---------------------------------------------------------------------------
create or replace function public.create_qr_grant(p_patient uuid, p_token_hash text)
returns table (grant_id uuid, expires_at timestamptz, token_expires_at timestamptz)
language plpgsql
security definer
set search_path = ''
as $$
declare
  g public.access_grants;
begin
  if not exists (select 1 from public.patients p where p.id = p_patient) then
    raise exception 'patient_not_found';
  end if;
  if p_token_hash is null or p_token_hash !~ '^[0-9a-f]{64}$' then
    raise exception 'invalid_token';
  end if;
  if (select count(*) from public.access_grants a
      where a.patient_id = p_patient and a.source = 'qr' and a.doctor_id is null
        and not a.revoked and a.token_expires_at > now()) >= 5 then
    raise exception 'too_many_pending';
  end if;

  insert into public.access_grants (patient_id, source, token_hash, token_expires_at, approved_at, expires_at)
  values (p_patient, 'qr', p_token_hash, now() + interval '15 minutes', now(), now() + interval '24 hours')
  returning * into g;

  perform public.log_access(p_patient, p_patient, 'grant_created',
    jsonb_build_object('grant_id', g.id, 'source', 'qr', 'expires_at', g.expires_at));
  return query select g.id, g.expires_at, g.token_expires_at;
end;
$$;

-- ---------------------------------------------------------------------------
-- A verified doctor redeems (scans) a QR token. Works once, before token_expires_at.
-- ---------------------------------------------------------------------------
create or replace function public.redeem_qr_grant(p_doctor uuid, p_token_hash text)
returns table (grant_id uuid, patient_id uuid, expires_at timestamptz)
language plpgsql
security definer
set search_path = ''
as $$
declare
  g public.access_grants;
begin
  if not exists (select 1 from public.doctors d where d.id = p_doctor and d.verified) then
    raise exception 'not_verified';
  end if;

  update public.access_grants a
     set doctor_id = p_doctor, redeemed_at = now()
   where a.token_hash = p_token_hash
     and a.source = 'qr'
     and a.doctor_id is null
     and not a.revoked
     and a.token_expires_at > now()
     and a.expires_at > now()
  returning * into g;
  if g.id is null then
    raise exception 'invalid_token';   -- unknown, already used, expired or revoked (not told apart)
  end if;

  perform public.log_access(p_doctor, g.patient_id, 'grant_redeemed',
    jsonb_build_object('grant_id', g.id, 'source', 'qr', 'expires_at', g.expires_at));
  return query select g.id, g.patient_id, g.expires_at;
end;
$$;

-- ---------------------------------------------------------------------------
-- Patient revokes one of their own grants (QR or emergency). Returns false if not found
-- or already revoked.
-- ---------------------------------------------------------------------------
create or replace function public.revoke_grant(p_patient uuid, p_grant uuid)
returns boolean
language plpgsql
security definer
set search_path = ''
as $$
declare
  g public.access_grants;
begin
  update public.access_grants a
     set revoked = true, revoked_at = now()
   where a.id = p_grant and a.patient_id = p_patient and not a.revoked
  returning * into g;
  if g.id is null then
    return false;
  end if;
  perform public.log_access(p_patient, p_patient, 'grant_revoked',
    jsonb_build_object('grant_id', g.id, 'source', g.source, 'doctor_id', g.doctor_id));
  return true;
end;
$$;

-- ---------------------------------------------------------------------------
-- Nominees (emergency contacts). At most 3 per patient; not the patient's own email.
-- ---------------------------------------------------------------------------
create or replace function public.add_nominee(p_patient uuid, p_email text)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_email text := lower(trim(coalesce(p_email, '')));
  v_id    uuid;
begin
  if not exists (select 1 from public.patients p where p.id = p_patient) then
    raise exception 'patient_not_found';
  end if;
  if v_email !~ '^[^@\s]+@[^@\s]+\.[^@\s]+$' or length(v_email) > 254 then
    raise exception 'invalid_email';
  end if;
  if exists (select 1 from auth.users u where u.id = p_patient and lower(u.email) = v_email) then
    raise exception 'self_nominee';
  end if;
  if exists (select 1 from public.nominees n where n.patient_id = p_patient and n.email = v_email) then
    raise exception 'already_added';
  end if;
  if (select count(*) from public.nominees n where n.patient_id = p_patient) >= 3 then
    raise exception 'too_many_nominees';
  end if;

  insert into public.nominees (patient_id, email) values (p_patient, v_email) returning id into v_id;
  perform public.log_access(p_patient, p_patient, 'nominee_added', jsonb_build_object('nominee_id', v_id));
  return v_id;
end;
$$;

create or replace function public.remove_nominee(p_patient uuid, p_nominee uuid)
returns boolean
language plpgsql
security definer
set search_path = ''
as $$
begin
  delete from public.nominees n where n.id = p_nominee and n.patient_id = p_patient;
  if not found then
    return false;
  end if;
  perform public.log_access(p_patient, p_patient, 'nominee_removed', jsonb_build_object('nominee_id', p_nominee));
  return true;
end;
$$;

-- The nominee proves they own the email (they are logged in with an email code) and confirms.
-- Marks every nominee row with the caller's confirmed email as verified. Returns how many.
create or replace function public.confirm_nominee(p_user uuid)
returns integer
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_email text;
  r       record;
  v_count integer := 0;
begin
  select lower(u.email) into v_email from auth.users u
   where u.id = p_user and u.email_confirmed_at is not null;
  if v_email is null then
    raise exception 'email_not_confirmed';
  end if;
  for r in
    update public.nominees n set verified = true, verified_at = now()
     where n.email = v_email and not n.verified
    returning n.id, n.patient_id
  loop
    perform public.log_access(p_user, r.patient_id, 'nominee_verified', jsonb_build_object('nominee_id', r.id));
    v_count := v_count + 1;
  end loop;
  return v_count;
end;
$$;

-- ---------------------------------------------------------------------------
-- Break-the-glass. A VERIFIED doctor asks for emergency access to a patient who turned
-- emergency_profile_on = true and has at least one verified nominee. Returns the nominee
-- emails so the Edge Function can email them a login code (never returned to the doctor).
-- ---------------------------------------------------------------------------
create or replace function public.request_break_glass(p_doctor uuid, p_patient uuid, p_reason text)
returns table (request_id uuid, expires_at timestamptz, nominee_emails text[])
language plpgsql
security definer
set search_path = ''
as $$
declare
  g        public.access_grants;
  v_emails text[];
begin
  if not exists (select 1 from public.doctors d where d.id = p_doctor and d.verified) then
    raise exception 'not_verified';
  end if;
  if p_reason is null or length(trim(p_reason)) < 5 or length(p_reason) > 500 then
    raise exception 'invalid_reason';
  end if;
  if not exists (select 1 from public.patients p where p.id = p_patient) then
    raise exception 'patient_not_found';
  end if;
  if not (select p.emergency_profile_on from public.patients p where p.id = p_patient) then
    raise exception 'emergency_off';
  end if;
  select array_agg(n.email order by n.created_at) into v_emails
    from public.nominees n where n.patient_id = p_patient and n.verified;
  if v_emails is null then
    raise exception 'no_nominee';
  end if;
  if public.doctor_has_access(p_doctor, p_patient) then
    raise exception 'already_has_access';
  end if;
  if exists (select 1 from public.access_grants a
             where a.doctor_id = p_doctor and a.patient_id = p_patient and a.source = 'break_glass'
               and a.approved_at is null and not a.revoked and a.expires_at > now()) then
    raise exception 'already_pending';
  end if;

  insert into public.access_grants (patient_id, doctor_id, source, reason, expires_at)
  values (p_patient, p_doctor, 'break_glass', trim(p_reason), now() + interval '30 minutes')
  returning * into g;

  perform public.log_access(p_doctor, p_patient, 'break_glass_requested',
    jsonb_build_object('request_id', g.id, 'reason', g.reason));
  return query select g.id, g.expires_at, v_emails;
end;
$$;

-- Pending emergency requests that the caller (a logged-in nominee) can answer.
create or replace function public.list_break_glass_requests(p_user uuid)
returns table (request_id uuid, patient_id uuid, doctor_id uuid, doctor_registration_number text,
               doctor_hospital text, reason text, created_at timestamptz, expires_at timestamptz)
language sql
stable
security definer
set search_path = ''
as $$
  select a.id, a.patient_id, a.doctor_id, d.registration_number, d.hospital, a.reason, a.created_at, a.expires_at
    from auth.users u
    join public.nominees n on n.email = lower(u.email) and n.verified
    join public.access_grants a on a.patient_id = n.patient_id
    join public.doctors d on d.id = a.doctor_id
   where u.id = p_user and u.email_confirmed_at is not null
     and a.source = 'break_glass' and a.approved_at is null and not a.revoked and a.expires_at > now()
     and a.doctor_id <> p_user
   order by a.created_at desc;
$$;

-- A verified nominee approves (4 hours of access) or denies a pending request.
create or replace function public.respond_break_glass(p_user uuid, p_request uuid, p_approve boolean)
returns table (request_id uuid, patient_id uuid, doctor_id uuid, approved boolean, expires_at timestamptz)
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_email text;
  g       public.access_grants;
begin
  if p_approve is null then
    raise exception 'invalid_input';
  end if;
  select lower(u.email) into v_email from auth.users u
   where u.id = p_user and u.email_confirmed_at is not null;

  select * into g from public.access_grants a
   where a.id = p_request and a.source = 'break_glass' for update;
  -- Not a nominee of this patient (or unknown request): the same answer, so nothing leaks.
  if g.id is null or v_email is null or g.doctor_id = p_user
     or not exists (select 1 from public.nominees n
                    where n.patient_id = g.patient_id and n.email = v_email and n.verified) then
    raise exception 'not_nominee';
  end if;
  if g.approved_at is not null or g.revoked or g.expires_at <= now() then
    raise exception 'request_not_pending';
  end if;

  if p_approve then
    update public.access_grants a
       set approved_at = now(), approved_by = p_user, expires_at = now() + interval '4 hours'
     where a.id = g.id returning * into g;
    perform public.log_access(p_user, g.patient_id, 'break_glass',
      jsonb_build_object('event', 'approved', 'request_id', g.id, 'doctor_id', g.doctor_id,
                         'reason', g.reason, 'expires_at', g.expires_at));
  else
    update public.access_grants a
       set revoked = true, revoked_at = now()
     where a.id = g.id returning * into g;
    perform public.log_access(p_user, g.patient_id, 'break_glass_denied',
      jsonb_build_object('request_id', g.id, 'doctor_id', g.doctor_id));
  end if;
  return query select g.id, g.patient_id, g.doctor_id, p_approve, g.expires_at;
end;
$$;

-- Only the service role (Edge Functions) may call these.
revoke execute on function public.create_qr_grant(uuid, text) from public, anon, authenticated;
revoke execute on function public.redeem_qr_grant(uuid, text) from public, anon, authenticated;
revoke execute on function public.revoke_grant(uuid, uuid) from public, anon, authenticated;
revoke execute on function public.add_nominee(uuid, text) from public, anon, authenticated;
revoke execute on function public.remove_nominee(uuid, uuid) from public, anon, authenticated;
revoke execute on function public.confirm_nominee(uuid) from public, anon, authenticated;
revoke execute on function public.request_break_glass(uuid, uuid, text) from public, anon, authenticated;
revoke execute on function public.list_break_glass_requests(uuid) from public, anon, authenticated;
revoke execute on function public.respond_break_glass(uuid, uuid, boolean) from public, anon, authenticated;
grant execute on function public.create_qr_grant(uuid, text) to service_role;
grant execute on function public.redeem_qr_grant(uuid, text) to service_role;
grant execute on function public.revoke_grant(uuid, uuid) to service_role;
grant execute on function public.add_nominee(uuid, text) to service_role;
grant execute on function public.remove_nominee(uuid, uuid) to service_role;
grant execute on function public.confirm_nominee(uuid) to service_role;
grant execute on function public.request_break_glass(uuid, uuid, text) to service_role;
grant execute on function public.list_break_glass_requests(uuid) to service_role;
grant execute on function public.respond_break_glass(uuid, uuid, boolean) to service_role;
