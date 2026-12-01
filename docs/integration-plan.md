# Integration plan, 7–13 December 2026

Owner: Member 2 (integration lead). Milestone **13 Dec: a report uploaded on the website shows up as values,
summaries and a risk score on the doctor's dashboard.** Check-ins Monday 7 and Thursday 10; demo Saturday 12.

## State on 1 December (before integration)

| Part | State |
|---|---|
| Backend (Member 2): tables, OTP login, storage, 11 Edge Functions, docs, Postman | live, online test 25/25 |
| OCR + duplicates (Member 4) | live on Render (1.1), 98 tests, accuracy report |
| ML + summaries (Member 5) | live on Render (1.1), 137 tests |
| Security (Member 3): `doctor_has_access`, `log_access`, grants, QR, nominee, audit | **not started**: doctors blocked |
| Website (Member 1) | **not started** |

## Day by day

| Day | Who | Work | Done when |
|---|---|---|---|
| Mon 7 | All | Check-in: walk through `docs/system-api.md`, Postman collection, `docs/member3-interface.md`. Agree the 4 extra history tables. | Everyone has run the Postman folder 1 against the online project |
| Mon 7 – Tue 8 | Member 1 | Login screen (email + code), patient upload screen (`create-upload` → `uploadToSignedUrl` → `process-report`), confirm screen (highlight `needs_review`) → `confirm-values` | A patient logs in and confirms a synthetic report on `localhost:5173` |
| Mon 7 – Wed 9 | Member 3 | `access_grants`, `audit_log`, `nominees`; `doctor_has_access`, `log_access`; doctor verification; QR consent page logic | `node backend/tests/records.test.mjs` doctor checks pass **without** the stand-ins (Member 2 runs it) |
| Tue 8 – Wed 9 | Member 1 | Profile form (`update-profile`), visit form (`add-visit-record`), patient dashboard (`get-records`, `analyze-record` → `summarize-record` with a "being written" state) | Risk estimates and summaries visible for a synthetic patient |
| Wed 9 | Member 2 | Vercel deploy with Member 1 (env: `VITE_SUPABASE_URL`, `VITE_SUPABASE_ANON_KEY`); add the Vercel address to Supabase `site_url` / redirect URLs (`config.jsonc` → `config push`) | Website online; login works from the Vercel address |
| Thu 10 | All | Check-in. Doctor dashboard (`get-records` with `patient_id`, `get-report-file`, `check-duplicates`) behind Member 3's consent | A verified synthetic doctor with a QR grant sees the patient; without one gets 403 |
| Fri 11 | Member 2 | Full end-to-end run on the online system with all members; fix list | Online test + Postman + one manual run through the website all green |
| Sat 12 | All | Demo rehearsal (`docs/demo-checklist.md`) | Demo runs without help |
| Sun 13 | All | **Milestone** | Upload on website → values → summaries → risk score on the doctor's dashboard |

## Rules during integration

- Synthetic data only. No real names in free-text fields (they reach the ML service and Gemini).
- No key is ever pasted into chat, code or Git. New variables are added to `docs/environment-variables.md`.
- Any change to a request/response format: tell Member 2 first; update `docs/system-api.md` and the Postman collection.
- Bugs: write what you sent, what came back (status + `error` code) and the time. Never paste tokens.
