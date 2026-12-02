# MedTrail system API (all components)

Maintained by Member 2 (integration lead). Synthetic data only. Outputs are decision aids, not diagnoses.

```
Website (Member 1, Vercel)
   │  supabase-js: auth.signInWithOtp / verifyOtp, functions.invoke(...), storage.uploadToSignedUrl
   ▼
Supabase (Member 2) ── Auth (email OTP) · Postgres (RLS on every table) · private "reports" bucket
   │  Edge Functions (TypeScript). Check the login, filter by patient, never log bodies.
   │  X-Service-Key ──► OCR service (Member 4, Render)  POST /ocr/extract, /duplicates/check
   └─ X-Service-Key ──► ML service  (Member 5, Render)  POST /analyze, /ai/summary
```

## Website → Edge Functions

Every call: `POST https://kmotcjgskbwdovseyzcz.supabase.co/functions/v1/<name>` with the user's session
(`supabase.functions.invoke(name, { body })` does this). Errors: `{"error": "<code>", "message": "<text>"}`
with 400 (bad input, message names the field), 401 (log in again), 403 (not allowed), 404, 409, 502/504
(a Python service failed or was too slow: offer "try again").

| Function | Who | Body | Returns |
|---|---|---|---|
| `update-profile` | patient | profile fields (any subset) or `{}` | `profile` |
| `create-upload` | patient | `content_type`, optional `report_date`, `facility`, `description` | `report_id`, `file_path`, `upload_token` → then `storage.from('reports').uploadToSignedUrl(file_path, upload_token, file)` |
| `process-report` | patient | `report_id` | `test_results` (+ `confidence`, `needs_review`), `report_date`, `lab_name`, `warnings`, `unmatched_lines` |
| `confirm-values` | patient | `report_id`, `test_results` (edited) | `saved`, `status: confirmed` |
| `add-visit-record` | patient | `report_date`, `conditions`, `medications`, `allergies`, `bp_readings` | `report_id`, `saved` |
| `get-report-file` | patient / doctor* | `report_id`, `download?` | `signed_url` (5 minutes) |
| `check-duplicates` | patient / doctor* | `planned_tests`, `patient_id` (doctor) | per test: latest result, days since, `still_valid`, message; note "The doctor decides…" |
| `analyze-record` | patient | `language` | `summary_id`, `analysis` (risks, trends, screening) |
| `summarize-record` | patient | `summary_id` | `patient_summary`, `doctor_summary`, `grounding_status` (can take ~2 min) |
| `load-demo-data` | patient (empty account) | `{}` | synthetic demo history for demos; 409 if the account has reports |
| `get-records` | patient / doctor* | `patient_id` (doctor) | profile, reports, test results, history, `latest_summary` |

\* doctors: verified + patient's consent + audit log (Member 3, see `member3-interface.md`).

Screens (Member 1): highlight `needs_review` rows; show `already_documented` diagnoses instead of estimates;
show `needs_more_data` messages; always show "screening estimates, not diagnoses"; show `source_report_ids`
as links (open with `get-report-file`).

## Edge Functions → Python services (backend only)

| Service | Endpoint | Details |
|---|---|---|
| OCR (`https://medtrail-ocr.onrender.com`) | `POST /ocr/extract` (multipart file), `POST /duplicates/check` | `ocr-service/README.md` |
| ML (`https://medtrail-ml.onrender.com`) | `POST /analyze`, `POST /ai/summary`, `/ml/*` | `ai-ml-service/docs/api.md`, history: `ai-ml-service/docs/history_format.md` |

Both need `X-Service-Key`; `GET /health` is open.

## Data contract (frozen)

`{"report_id","patient_id","test_name","value","unit","ref_low","ref_high","test_date","lab_name"}` =
the columns of `test_results`. Standard test names: `ocr-service/app/standard_tests.py`.

## Try it

Postman collection: `backend/postman/` (22 requests with checks). Backend details: `backend/README.md`.
Deployment and secrets: `deploy/README.md`.
