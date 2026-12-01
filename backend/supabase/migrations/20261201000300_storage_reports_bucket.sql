-- Private storage bucket for uploaded reports (owner: Member 2).
--
-- public = false: there is no public URL. Files are opened only through short-lived
-- signed links created by Edge Functions (service role).
-- Path convention: <patient_id>/<report_id>.<ext>
-- Uploads also go through a signed UPLOAD link created by an Edge Function, so the
-- website never needs a storage policy to write. Any storage.objects policy is Member 3's.

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values (
  'reports',
  'reports',
  false,
  10485760,                                             -- 10 MB per file
  array['application/pdf', 'image/jpeg', 'image/png']
)
on conflict (id) do update
  set public = excluded.public,
      file_size_limit = excluded.file_size_limit,
      allowed_mime_types = excluded.allowed_mime_types;
