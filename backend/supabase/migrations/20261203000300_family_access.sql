-- Family mode (owner: Member 2, built on Member 3's audit log).
-- In India a son or daughter often keeps the reports of their parents. A PATIENT (the parent) can
-- invite a family member by email. The family member must have their own MedTrail patient
-- account with that email, log in with an email code and ACCEPT. From then on they can:
--   * see the parent's records (always), and
--   * upload and confirm reports for the parent (only if the parent ticked "may upload").
-- The parent can change "may upload" or end the access at any time; the member can leave.
-- Every view and upload by a family member is written to the parent's access log.
--
-- Creates: family_links, family_invite(), family_respond(), family_end(), family_set_upload(),
--          family_has_access(), family_list()
-- RLS ON with no policies: reached only through Edge Functions (manage-family, family-respond).

create table public.family_links (
  id            uuid primary key default gen_random_uuid(),
  patient_id    uuid not null references public.patients (id) on delete cascade,   -- whose records
  member_email  text not null check (member_email = lower(member_email)
                  and member_email ~ '^[^@\s]+@[^@\s]+\.[^@\s]+$' and length(member_email) <= 254),
  member_id     uuid references public.patients (id) on delete cascade,             -- set on accept
  can_upload    boolean not null default false,
  member_label  text check (length(member_label) between 1 and 30),  -- what the member calls the patient ("Papa")
  status        text not null default 'pending' check (status in ('pending', 'active', 'declined', 'ended')),
  created_at    timestamptz not null default now(),
  accepted_at   timestamptz,
  ended_at      timestamptz,
  constraint family_links_unique unique (patient_id, member_email),
  constraint family_links_active_shape check (status <> 'active' or (member_id is not null and accepted_at is not null)),
  constraint family_links_not_self check (member_id is null or member_id <> patient_id)
);
alter table public.family_links enable row level security;
create index family_links_member_idx on public.family_links (member_id) where status = 'active';
create index family_links_email_idx on public.family_links (member_email) where status = 'pending';
revoke all on public.family_links from anon, authenticated;
comment on table public.family_links is
  'Family access: a member (own patient account) may see, and if allowed upload, a patient''s records after accepting.';

-- ---------------------------------------------------------------------------
-- The patient invites a family member (at most 5 at a time). An ended or declined
-- invitation to the same email can be sent again.
-- ---------------------------------------------------------------------------
create or replace function public.family_invite(p_patient uuid, p_email text, p_can_upload boolean)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_email text := lower(trim(coalesce(p_email, '')));
  v_id    uuid;
  v_old   text;
begin
  if not exists (select 1 from public.patients p where p.id = p_patient) then
    raise exception 'patient_not_found';
  end if;
  if v_email !~ '^[^@\s]+@[^@\s]+\.[^@\s]+$' or length(v_email) > 254 then
    raise exception 'invalid_email';
  end if;
  if exists (select 1 from auth.users u where u.id = p_patient and lower(u.email) = v_email) then
    raise exception 'self_family';
  end if;
  select status into v_old from public.family_links where patient_id = p_patient and member_email = v_email for update;
  if v_old in ('pending', 'active') then
    raise exception 'already_invited';
  end if;
  if (select count(*) from public.family_links f
       where f.patient_id = p_patient and f.status in ('pending', 'active')) >= 5 then
    raise exception 'too_many_family';
  end if;

  if v_old is null then
    insert into public.family_links (patient_id, member_email, can_upload)
    values (p_patient, v_email, coalesce(p_can_upload, false)) returning id into v_id;
  else
    update public.family_links
       set status = 'pending', can_upload = coalesce(p_can_upload, false), member_id = null,
           member_label = null, accepted_at = null, ended_at = null, created_at = now()
     where patient_id = p_patient and member_email = v_email
    returning id into v_id;
  end if;
  perform public.log_access(p_patient, p_patient, 'family_invited',
    jsonb_build_object('link_id', v_id, 'can_upload', coalesce(p_can_upload, false)));
  return v_id;
end;
$$;

-- ---------------------------------------------------------------------------
-- The invited person answers. They must be logged in with the invited, confirmed email and
-- have a PATIENT account. p_label: what they call the patient ("Papa"), not a full name.
-- ---------------------------------------------------------------------------
create or replace function public.family_respond(p_user uuid, p_link uuid, p_accept boolean, p_label text)
returns boolean
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_email  text;
  v_label  text := nullif(trim(coalesce(p_label, '')), '');
  v_link   public.family_links%rowtype;
begin
  if p_accept is null then
    raise exception 'invalid_input';
  end if;
  select lower(u.email) into v_email from auth.users u where u.id = p_user and u.email_confirmed_at is not null;
  if v_email is null then
    raise exception 'email_not_confirmed';
  end if;
  select * into v_link from public.family_links f
   where f.id = p_link and f.member_email = v_email and f.status = 'pending' for update;
  if v_link.id is null then
    raise exception 'invite_not_found';
  end if;
  if v_link.patient_id = p_user then
    raise exception 'self_family';
  end if;

  if p_accept then
    if not exists (select 1 from public.patients p where p.id = p_user) then
      raise exception 'not_patient_account';
    end if;
    if v_label is null or length(v_label) > 30 then
      raise exception 'invalid_label';
    end if;
    update public.family_links
       set status = 'active', member_id = p_user, member_label = v_label, accepted_at = now()
     where id = p_link;
    perform public.log_access(p_user, v_link.patient_id, 'family_accepted', jsonb_build_object('link_id', p_link));
  else
    update public.family_links set status = 'declined', ended_at = now() where id = p_link;
    perform public.log_access(p_user, v_link.patient_id, 'family_declined', jsonb_build_object('link_id', p_link));
  end if;
  return true;
end;
$$;

-- ---------------------------------------------------------------------------
-- Ends a link: the patient removes the member (or withdraws the invitation), or the member leaves.
-- ---------------------------------------------------------------------------
create or replace function public.family_end(p_user uuid, p_link uuid)
returns boolean
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_patient uuid;
  v_by      text;
begin
  select f.patient_id, case when f.patient_id = p_user then 'patient' else 'member' end
    into v_patient, v_by
    from public.family_links f
   where f.id = p_link and f.status in ('pending', 'active')
     and (f.patient_id = p_user or (f.member_id = p_user and f.status = 'active'))
   for update;
  if v_patient is null then
    return false;
  end if;
  update public.family_links set status = 'ended', ended_at = now() where id = p_link;
  perform public.log_access(p_user, v_patient, 'family_ended', jsonb_build_object('link_id', p_link, 'by', v_by));
  return true;
end;
$$;

create or replace function public.family_set_upload(p_patient uuid, p_link uuid, p_can_upload boolean)
returns boolean
language plpgsql
security definer
set search_path = ''
as $$
begin
  if p_can_upload is null then
    raise exception 'invalid_input';
  end if;
  update public.family_links set can_upload = p_can_upload
   where id = p_link and patient_id = p_patient and status in ('pending', 'active');
  if not found then
    return false;
  end if;
  perform public.log_access(p_patient, p_patient, 'family_upload_changed',
    jsonb_build_object('link_id', p_link, 'can_upload', p_can_upload));
  return true;
end;
$$;

-- ---------------------------------------------------------------------------
-- TRUE only for an ACTIVE link from this patient to this member (and, if asked, with upload).
-- ---------------------------------------------------------------------------
create or replace function public.family_has_access(p_member uuid, p_patient uuid, p_need_upload boolean default false)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select coalesce((
    select true from public.family_links f
     where f.member_id = p_member and f.patient_id = p_patient and f.status = 'active'
       and (not coalesce(p_need_upload, false) or f.can_upload)
     limit 1
  ), false);
$$;

-- ---------------------------------------------------------------------------
-- Both sides for one user: people I share with, and people who share with me (active, plus
-- invitations waiting for my answer). other_email: the other person's email, so each side can
-- recognise the other. No health data here.
-- ---------------------------------------------------------------------------
create or replace function public.family_list(p_user uuid)
returns table (id uuid, direction text, patient_id uuid, other_email text, status text,
               can_upload boolean, member_label text, created_at timestamptz, accepted_at timestamptz)
language sql
stable
security definer
set search_path = ''
as $$
  select f.id, 'i_share', f.patient_id, f.member_email, f.status, f.can_upload, f.member_label, f.created_at, f.accepted_at
    from public.family_links f
   where f.patient_id = p_user and f.status in ('pending', 'active')
  union all
  select f.id, 'shared_with_me', f.patient_id, lower(pu.email), f.status, f.can_upload, f.member_label, f.created_at, f.accepted_at
    from public.family_links f
    join auth.users pu on pu.id = f.patient_id
   where (f.member_id = p_user and f.status = 'active')
      or (f.status = 'pending' and f.member_email = (
            select lower(u.email) from auth.users u where u.id = p_user and u.email_confirmed_at is not null))
  order by 8;
$$;

revoke execute on function public.family_invite(uuid, text, boolean) from public, anon, authenticated;
revoke execute on function public.family_respond(uuid, uuid, boolean, text) from public, anon, authenticated;
revoke execute on function public.family_end(uuid, uuid) from public, anon, authenticated;
revoke execute on function public.family_set_upload(uuid, uuid, boolean) from public, anon, authenticated;
revoke execute on function public.family_has_access(uuid, uuid, boolean) from public, anon, authenticated;
revoke execute on function public.family_list(uuid) from public, anon, authenticated;
grant execute on function public.family_invite(uuid, text, boolean) to service_role;
grant execute on function public.family_respond(uuid, uuid, boolean, text) to service_role;
grant execute on function public.family_end(uuid, uuid) to service_role;
grant execute on function public.family_set_upload(uuid, uuid, boolean) to service_role;
grant execute on function public.family_has_access(uuid, uuid, boolean) to service_role;
grant execute on function public.family_list(uuid) to service_role;
