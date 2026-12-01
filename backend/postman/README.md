# MedTrail Postman collection

Shared API collection for the whole team (Member 2 keeps it up to date). Synthetic data only.

| File | What |
|---|---|
| `medtrail.postman_collection.json` | 21 requests in 5 folders, each with automatic checks |
| `medtrail-local.postman_environment.json` | local Supabase (Docker), Mailpit inbox, local OCR/ML containers |
| `medtrail-online.postman_environment.json` | the live project and the Render services |
| `sample-synthetic-report.pdf` | a synthetic lab report (fake name/phone) to upload |
| `build_collection.py` | regenerates the three JSON files (`python build_collection.py`) |

## Import

Postman → **Import** → drop the collection and both environment files. Top-right, pick an environment.
Fill **`anon_key`** (Supabase dashboard → Project Settings → API Keys → publishable / anon key; it is the
browser key, safe for the website). Never put keys in the JSON files themselves.

## Run it

Folders run **in order**; each request saves what the next one needs (`access_token`, `report_id`, …).

1. **Login (email OTP)**
   - Local: run the folder as is. It makes a synthetic address and reads the code from Mailpit.
   - Online: set `email` to **your own** address, run *Request login code*, read the code in your inbox
     (check Spam), put it in `otp_code`, then run *Verify code*. Skip the Mailpit request.
2. **Upload pipeline**: create-upload → upload the PDF → process-report (OCR) → confirm-values → 5-minute file link.
3. **Analysis and summaries**: profile → typed-in visit → duplicate check → analysis (fast) → summaries
   (Gemini, up to ~2 minutes) → dashboard data (get-records).
4. **Locked doors**: requests that MUST fail (no login, RLS, ML without key).
5. **Python services**: direct calls with `service_key`. Only the backend has the online key; for local runs it is
   `MEDTRAIL_SERVICE_KEY` in `backend/supabase/functions/.env`.

Online: wake the free Render services first (open both `/health` URLs); a phone photo takes about a minute.

## Automatic run (Newman, local)

```powershell
cd backend\postman
npx newman@6 run medtrail.postman_collection.json -e medtrail-local.postman_environment.json `
  --env-var "anon_key=<local anon key>" --env-var "service_key=<local service key>" --working-dir .
```

Last local run (1 Dec 2026): 19 requests, **25/25 checks passed**. This run found a real bug: the ML service crashed
(HTTP 500) writing the summary for a new patient with no age/sex yet. Fixed in ML 1.1 (`src/summaries/facts.py`),
with a regression test.

## For the website (Member 1)

Each request's description shows the matching supabase-js call. All function errors look like
`{"error": "<code>", "message": "<text to show>"}`.
