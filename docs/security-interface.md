# Security module: security, consent, emergency access, audit

Status: **built, tested on the LOCAL stack, and live online** (migrations pushed, functions deployed). The backend's doctor path now
works: a verified doctor with the patient's QR consent (or an approved emergency session) sees the record,
and every view is written to the audit log.

Files:
- `backend/supabase/migrations/20261202000100_security_tables.sql` – tables, `doctor_has_access`, `log_access`, `verify_doctor`
- `backend/supabase/migrations/20261202000200_consent_and_break_glass.sql` – QR consent, nominee and break-the-glass functions
- `backend/supabase/functions/_security/security.ts` – shared helpers (token hash, error codes, nominee login check)
- 8 Edge Functions (below), each with `"verify_jwt": false` in `backend/supabase/config.jsonc`
- `backend/tests/security.test.mjs` (73 checks); `backend/tests/records.test.mjs` now uses the real functions

## 1. The two functions the backend calls (fixed signatures)

| Function | What it does |
|---|---|
| `public.doctor_has_access(p_doctor uuid, p_patient uuid) returns boolean` | `true` only if the doctor is **verified** AND has a grant for this patient that is approved, not revoked and not expired (QR consent or approved emergency session). |
| `public.log_access(p_actor uuid, p_patient uuid, p_action text, p_detail jsonb) returns void` | Writes one `audit_log` row. **Raises an error** if the action is invalid (`^[a-z_]{1,50}$`), the detail is not a JSON object, or the row is not written. If a doctor's only access is an emergency session, `"break_glass": true` is added to the detail. |

Both: `security definer`, `set search_path = ''`, execute granted **only to `service_role`**.
Where the backend calls them: `get-records` (`view_records`), `get-report-file` (`view_file`),
`check-duplicates` (`check_duplicates`). Doctors are refused if `log_access` fails.

## 2. Tables (RLS enabled, no policies, no rights for `anon` / `authenticated`)

| Table | Columns (main) |
|---|---|
| `access_grants` | `id`, `patient_id` → patients (cascade), `doctor_id` → doctors (cascade; NULL until a QR is scanned), `source` `'qr'`/`'break_glass'`, `token_hash` (SHA-256 hex of the QR token; the token itself is never stored), `token_expires_at`, `reason`, `approved_at`, `approved_by`, `redeemed_at`, `expires_at`, `revoked`, `revoked_at`, `created_at` |
| `nominees` | `id`, `patient_id` → patients (cascade), `email` (lower-case), `verified`, `verified_at`, `created_at`; max 3 per patient |
| `audit_log` | `id`, `actor_id` (no FK on purpose: deleting a doctor keeps their trail; NULL = admin), `patient_id` → patients (cascade = erasure), `action`, `detail` jsonb, `at` |

`audit_log` is **append-only**: `update/delete/truncate` are revoked from every API role (also `service_role`),
and a trigger refuses updates/deletes even for the database owner. The only delete allowed is the cascade
when the patient account itself is deleted.

## 3. Doctor verification (admin only)

`doctors.verified` starts `false`. Only an admin sets it, in the Supabase SQL editor (or with the service role):

```sql
select public.verify_doctor('<doctor uuid>');          -- verify   (returns false if no such doctor)
select public.verify_doctor('<doctor uuid>', false);   -- withdraw (the doctor loses all access at once)
```

Both are logged in `audit_log` (`doctor_verified` / `doctor_unverified`, actor NULL = admin).

## 4. How QR consent works

1. Patient calls `create-consent-qr` → gets a random one-time `token` (43 characters). Only its SHA-256 hash is
   saved. The website shows the token as a QR code.
2. The QR must be scanned within **15 minutes**; the access lasts **24 hours** from creation.
3. A **verified** doctor calls `redeem-consent-qr` with the token → the grant is bound to that doctor.
   A token works **once**; unknown, used, expired and revoked tokens all get the same `404 invalid_token`.
4. The doctor calls `get-records` / `get-report-file` / `check-duplicates` with the `patient_id`.
5. The patient sees all grants with `list-grants` and can end any of them at once with `revoke-grant`.

## 5. How break-the-glass (emergency access) works

1. The patient turns it on (`update-profile` `{ "emergency_profile_on": true }`) and adds a nominee
   (`manage-nominees` `{ "action": "add", "email": ... }`).
2. The nominee **verifies**: logs in to MedTrail with the normal email code (any account; a first login
   creates an empty patient account) and calls `nominee-respond` `{ "action": "confirm" }`.
3. In an emergency a **verified** doctor calls `request-break-glass` with `patient_id` and a `reason`.
   Each verified nominee is emailed a MedTrail login code (the address is never shown to the doctor).
4. The nominee logs in with that code, sees the request (`nominee-respond` `{ "action": "list" }`) and
   approves or denies it (`{ "action": "approve" | "deny", "request_id" }`) within **30 minutes**.
   The requesting doctor can never approve their own request.
5. Approved → the doctor has access for **4 hours**. Every view is logged with `"break_glass": true`.
   The patient sees everything in `get-audit-log` and can end the session with `revoke-grant`.

## 6. Edge Functions for the website (all POST, `Authorization: Bearer <user token>`)

| Function | Who | Request → Response |
|---|---|---|
| `create-consent-qr` | patient | `{}` → `{ token, grant_id, expires_at, token_expires_at }` |
| `redeem-consent-qr` | verified doctor | `{ token }` → `{ patient_id, grant_id, expires_at }` |
| `list-grants` | patient / doctor | `{}` → `{ grants: [...] }` patient: all own grants with `status` (`waiting_for_scan`, `waiting_for_nominee`, `active`, `expired`, `revoked`) and doctor registration number/hospital; doctor: own active grants only |
| `revoke-grant` | patient | `{ grant_id }` → `{ revoked: true }` |
| `manage-nominees` | patient | `{ action: "list" }`, `{ action: "add", email }`, `{ action: "remove", nominee_id }` → `{ nominees: [...] }` |
| `request-break-glass` | verified doctor | `{ patient_id, reason }` → `{ request_id, expires_at, nominees_notified }` |
| `nominee-respond` | any logged-in user (the nominee) | `{ action: "confirm" }` → `{ confirmed }`; `{ action: "list" }` → `{ requests }`; `{ action: "approve" \| "deny", request_id }` → `{ request_id, approved, expires_at }` |
| `get-audit-log` | patient | `{}` or `{ limit (1-200), before }` → `{ entries: [{ id, at, action, actor_role, actor_id, doctor_registration_number, doctor_hospital, detail }] }` newest first |

Errors are `{ "error": code, "message": text }`. Bad input is `400` and the message names the field.
Codes the website should handle: `not_verified`, `invalid_token`, `too_many_pending`, `emergency_off`,
`no_nominee`, `already_pending`, `already_has_access`, `not_nominee`, `request_not_pending`,
`too_many_nominees`, `already_added`, `self_nominee`, `grant_not_found`, `nominee_not_found`.

Audit actions: `view_records`, `view_file`, `check_duplicates` (written by the backend functions),
`grant_created`, `grant_redeemed`, `grant_revoked`, `nominee_added`, `nominee_removed`, `nominee_verified`,
`break_glass_requested`, `break_glass` (approved), `break_glass_denied`, `doctor_verified`, `doctor_unverified`.

## 7. RLS policies: deliberately none

The website uses only Edge Functions, so RLS stays ON with **no policies** on every table: direct table
access returns nothing. Adding read policies would only open a second way in, so none were added.

## 8. Encryption: not done

No columns were encrypted, so `backend/supabase/functions/_shared/history.ts` needs no change. Candidate
columns (`reports.description`, `conditions.name`, `medications.name`, `allergies.substance`,
`allergies.reaction`) remain a possible later step; it needs a decrypting function and a history.ts update.

## 9. Online (done 2026-12-01)

Both migrations are pushed to the online project and the 8 functions are deployed. Each one answers
`401 not_logged_in` without a login. The full flow was tested on the local stack only, with no online test users.
Online, nominee emails use the same custom SMTP as login codes (one email per address per minute).
