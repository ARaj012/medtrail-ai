# Demo checklist

## The day before

- [ ] Log in to the Supabase dashboard (free projects pause after 1 week without activity).
- [ ] `node backend/tests/online.test.mjs` (from `backend/`): must end with `0 failed`. It cleans up after itself.
- [ ] Synthetic demo files ready: `backend/postman/sample-synthetic-report.pdf` and a phone photo from
      `ocr-service/test-data/generated/` (rebuild with `python -m tools.make_synthetic_reports` in Docker).
- [ ] The demo email inbox is open; mark `medtrail.demo.2026@gmail.com` as "not spam".

## 10 minutes before

- [ ] `node deploy/wake-up.mjs`: three `OK` lines.
- [ ] Prefer the **PDF** in a live demo (2 s). A phone photo takes about a minute on the free server: say
      "reading the photo…" while it runs.

## The story (5 minutes)

1. Patient logs in with an email code (no password).
2. Fills the profile (age, sex, height, weight, BP) and types in one visit (diagnosis + medicine).
3. Uploads a lab report → values appear → doubtful ones are highlighted → patient confirms.
4. Risk estimates appear at once ("screening estimates, not diagnoses"); the summaries follow (English/Hindi
   for the patient, English for the doctor), each sentence citing its source report.
5. Duplicate check: "HbA1c done 3 weeks ago … The doctor decides whether to reuse a result."
6. Security: a doctor without the patient's consent gets "403 no consent"; every doctor view is logged.
7. Positive / Negative: upload a synthetic fever-panel PDF (Dengue NS1, Malaria smear, Widal). Words are read as
   printed; a Widal titre alone asks the patient to choose; nothing is decided by MedTrail.
8. Family mode: the parent (patient) invites a son/daughter by email → the child accepts on **Family** → opens
   "Papa's records", sees *My health at a glance* and *Questions for the doctor*, uploads a report for Papa
   (only if allowed). Papa's **Access log** shows every family view and upload.
9. Language: top bar → **ಕನ್ನಡ** / **हिन्दी**: menu, page titles, "at a glance", guides and questions switch.
10. **Questions & reminders**: "HbA1c last done … next around …" with the cited source; questions to take to
    the doctor, picked from the patient's own records.

## If something fails

| Symptom | Fix |
|---|---|
| 503 / "service not reachable" | run `node deploy/wake-up.mjs`, wait a minute, try again |
| REST 503 `PGRST002` | Supabase → Integrations → Data API must be **enabled** (`deploy/README.md`) |
| No login email | check Spam; one code per minute per address |
| Summary takes long | normal up to ~2 minutes; "Try again" is fast (cached) |
