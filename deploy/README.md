# Deployment (Member 2)

All hosting is on free plans with no payment method (budget Rs 0).

| Part | Where | Address |
|---|---|---|
| Database, login, storage, Edge Functions | Supabase Free (project `kmotcjgskbwdovseyzcz`, Mumbai) | `https://kmotcjgskbwdovseyzcz.supabase.co` |
| OCR + duplicate checker (Member 4) | Render Free web service, Singapore | `https://medtrail-ocr.onrender.com` |
| ML + AI summaries (Member 5) | Render Free web service, Singapore | `https://medtrail-ml.onrender.com` |
| Website (Member 1) | Vercel (with Member 1) | — |

Why Render and not Hugging Face Spaces: since 2026, Hugging Face requires a PRO subscription for Docker and
Gradio Spaces on free CPU (the API answered 402). Render's free web services need no card.

## Secrets (never in Git, never printed)

| Secret | Lives in |
|---|---|
| `MEDTRAIL_SERVICE_KEY` (shared) | Render env vars of both services + Supabase secret |
| `GEMINI_API_KEY` | `ai-ml-service/.env` (local) + Render env var of `medtrail-ml` |
| `RENDER_API_KEY` | `deploy/.env` (gitignored) |
| Gmail **app password** of `medtrail.demo.2026@gmail.com` (login-code emails) | Supabase dashboard only: Authentication → Emails → SMTP Settings |

## Email OTP login

Free Supabase projects can use custom email templates only with their own SMTP sender, and the built-in sender
only mails the project's team. MedTrail therefore sends login codes through a dedicated free Gmail
(`smtp.gmail.com:587`, app password, 2-step verification on). Templates: `backend/supabase/templates/`,
pushed with `npx supabase config push` (the SMTP settings are not in `config.jsonc`, so a push never changes them).
Codes: 6 digits, valid 10 minutes, one request per address per minute. Gmail limits sending to a few hundred
emails a day. First emails from the new Gmail may land in Spam.
Test by hand: `node backend/tests/try-online-login.mjs` (asks for your email and the code, then deletes the account).
| `OCR_SERVICE_URL`, `ML_SERVICE_URL`, `USE_MOCK_OCR=false` | Supabase secrets |

## Follow-up reminder emails

The database job `medtrail-follow-up-reminders` (pg_cron, 08:00 India time) calls `send-reminders` with a key
generated inside the database (`app_settings.reminder_cron_key`, never shown). It needs, once per project:

1. `app_settings.functions_url` = `https://kmotcjgskbwdovseyzcz.supabase.co` (set with the service role).
2. Function secrets for the Gmail account that already sends the login codes (port 465, TLS):
   `SMTP_HOST=smtp.gmail.com`, `SMTP_PORT=465`, `SMTP_SECURE=true`, `SMTP_USER=<that Gmail address>`,
   `SMTP_FROM=MedTrail <that Gmail address>` and `SMTP_PASS` = its **app password**, typed by the owner only:

```powershell
$p = Read-Host "Gmail app password" -AsSecureString; $t = [Runtime.InteropServices.Marshal]::PtrToStringAuto([Runtime.InteropServices.Marshal]::SecureStringToBSTR($p)); npx supabase secrets set "SMTP_PASS=$t" --project-ref kmotcjgskbwdovseyzcz --yes; Remove-Variable p,t
```

Without the SMTP secrets `send-reminders` answers `skipped: smtp_not_configured` and sends nothing; the
countdown and the calendar file (.ics) still work. Emails contain no health details.

## Release a new version of a service

```powershell
# 1. build and test locally (see ocr-service/README.md, ai-ml-service/docs/api.md)
docker build -t anupamraj012/medtrail-ocr:1.2 ocr-service
docker push anupamraj012/medtrail-ocr:1.2
# 2. switch Render to the new tag and redeploy
.venv\Scripts\python deploy\render_deploy.py release ocr 1.2
```

Versions: OCR **1.3** (reads 39 more common tests, e.g. the full blood count, thyroid, vitamins; units printed after the range; image no longer contains any test data). OCR 1.2 (never returns a date of birth printed on the line after its label; unrecognised lines
only if they look like test rows; found with the Kaggle privacy test). OCR 1.1: OCR work in a worker thread so
Render's 5-second health check keeps passing during a 55-second photo job; 1.0 was restarted mid-job, HTTP 502. ML **1.1** (summaries no longer crash for a new
patient without age/sex; found by the Postman run).

`.venv\Scripts\python deploy\render_deploy.py status` shows the URLs and deploy state.

## Online test

`node backend/tests/online.test.mjs` (run from `backend/`): creates 2 synthetic accounts, runs upload → OCR →
confirm → duplicates → analysis → summaries on the LIVE project, then deletes the accounts and files.
Last run (1 Dec 2026): 32/32 passed (file links, profile, visits, dashboards, and Member 3's QR consent →
doctor access → audit log → revoke). Timings: digital PDF OCR 1.5 s,
**phone photo OCR 37–55 s** (Render free has 0.1 CPU; the function allows 90 s), analysis 0.9 s, summaries 8 s.

## Troubleshooting

- REST answers **503 PGRST002**: check `npx supabase logs --remote --service postgrest --since 30m`. On 1 Dec 2026
  the cause was the **Data API switched off** (Integrations → Data API → Enable Data API). A restart does not fix it.

## Before every demo

- Free Render services **sleep after 15 minutes** without traffic; waking takes about a minute. Open
  `https://medtrail-ocr.onrender.com/health` and `https://medtrail-ml.onrender.com/health` 2–3 minutes before.
- Free Supabase **pauses after 1 week** without activity: log in to the dashboard during the week before a demo.
- Render free: 750 instance hours per month per workspace, shared by both services (enough because they sleep).

## If a key leaks

Rotate it: delete both Render services in the dashboard and run `deploy\render_deploy.py create` again
(new service key everywhere), or change the key by hand in Render and `npx supabase secrets set`.
Gemini key: create a new one in Google AI Studio and replace it in `ai-ml-service/.env` and on Render.
