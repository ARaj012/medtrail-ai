# MedTrail: how the whole system works (seen from the website)

Plain-language overview for Member 1. Synthetic data only. Every result is a decision aid, not a diagnosis.

## 1. The five parts

```
 Patient / doctor (browser)
        │  React website (Member 1)  ─ only talks to Supabase, with the user's login
        ▼
 Supabase (Member 2 backend)
   ├─ Auth: email + 6-digit code (no passwords)
   ├─ Postgres database (Row Level Security on every table)
   ├─ private "reports" bucket (files only through 5-minute signed links)
   └─ Edge Functions (TypeScript): check the login, check consent (Member 3), log every view
        │  secret X-Service-Key (never in the browser)
        ├──► OCR service (Member 4, Python + Tesseract): reads reports, duplicate-test check
        └──► ML service (Member 5, Python + scikit-learn + Gemini): risks, trends, summaries
 Security layer (Member 3): consent grants (QR), emergency access, nominees, audit log
```

**Why the website never calls the Python services itself:** they need a secret service key. Anything in the
browser can be read by anyone, so the key stays in the Edge Functions. The website holds only the public
"anon" key, which by itself can read nothing (RLS blocks it; the functions check the login).

## 2. What happens when a patient uploads a report

| Step | Website does | Backend does | Where |
|---|---|---|---|
| 1 | `create-upload` with the file type | makes a `reports` row (`R-` + 12 hex) and a one-time upload link | Member 2 |
| 2 | `storage.uploadToSignedUrl(...)` sends the file | stores it in the private bucket | Supabase Storage |
| 3 | `process-report` | sends the file bytes to the OCR service; **saves nothing yet** | Member 2 → 4 |
| 4 | shows the **Check your values** table | — | Member 1 |
| 5 | patient corrects, presses save → `confirm-values` | saves rows into `test_results` (the team data contract) | Member 2 |

**How the OCR reads (Member 4):** it checks the real file type from its first bytes. A digital PDF's text is
copied exactly (`pdf_text`). A scan or phone photo is cleaned with OpenCV (straighten, even out the light,
black-and-white), then read by Tesseract (`pdf_ocr` / `image_ocr`). Each line is split into name → value →
unit → range. Names are matched to standard names (aliases, then fuzzy matching with guard rules so look-alikes
such as Blood Urea and Blood Urea Nitrogen stay apart). Values are **never corrected or guessed**; anything
doubtful gets `needs_review: true` (low confidence, fuzzy name, unusual unit, value far outside the printed range,
decimal comma, likely lost decimal point) and often a warning. Accuracy on Member 4's synthetic test set: 100%
of values correct for digital PDFs, 94% for photos, 85% for blurry photos (`ocr-service/docs/ocr_accuracy.md`).

**What the website adds:** flagged rows are highlighted yellow with "Please check"; the patient either edits the
value or presses "✓ It's correct"; saving with unchecked rows asks "Save anyway?". This is the human check the
OCR design relies on.

## 3. What happens when a patient presses "Analyse my records"

1. `analyze-record` (fast, a few seconds): the backend builds the patient's **history** (profile, reports,
   test results, conditions, medicines, allergies, BP; every item carries its `report_id`), replaces the login
   id by a pseudonym, and calls the ML service's `/analyze` without the AI summary. The answer is saved in
   `summaries` with `summary_status = pending` and shown **at once**.
2. `summarize-record` (slow, up to ~2 minutes): the ML service writes two summaries with Gemini; the website
   shows "Your summary is being written…". If it fails, the status becomes `failed` and the website shows
   **Try again** (fast, because the ML service caches checked answers). If the page was closed meanwhile, the
   dashboard finds the `pending` row and offers **Try again** too.

Why two steps: free Supabase Edge Functions stop after 150 seconds.

**What the ML service returns (Member 5):**

| Part | How it works | What the website shows |
|---|---|---|
| Risk estimates | diabetes (logistic regression, Pima data), kidney (random forest, UCI CKD), liver (random forest, ILPD), heart (logistic regression, Cleveland). Chosen by 5-fold cross-validation. | Low / Moderate / High (<30%, 30–60%, ≥60%), a meter, the probability, the model and its limits |
| Explanations | SHAP: how much each input pushed the estimate up or down | "Why" sentence + bars per input ("What pushed this estimate up or down") |
| needs_more_data | an input is missing; **nothing is guessed** | the message and the missing inputs |
| already_documented | the disease is already an active diagnosis, so "undiagnosed risk" is meaningless | "Already diagnosed" instead of the estimate |
| Trends | each test over its last reports: range status, direction, alerts by severity | alert list + "All tests over time" table with small charts |
| Screening | WHO rules: anaemia (haemoglobin cut-offs) and high BP (≥140/90 on two different days) | status, reason, rule |
| Summaries | code picks the facts; Gemini only words them; a **grounding check** verifies every sentence's numbers, dates, report ids; one retry, else a template | patient summary (English or Hindi), doctor summary (English), with `[R-…]` source links and "checked against your records" |

## 4. Doctors and consent (Member 3)

- A doctor signs up with a registration number; the account is **unverified** until an admin runs
  `verify_doctor`. Unverified doctors get `403 not_verified`.
- **QR consent:** the patient makes a one-time QR (scan within 15 minutes, access for 24 hours). The doctor
  scans it with the camera, scans a photo of it, or types the code → `redeem-consent-qr` → the record opens.
  Without consent every doctor request gets `403 no_consent`. The patient can end any access at once.
- **Emergency ("break the glass"):** the patient turns emergency access on and adds up to 3 emergency contacts,
  who confirm once. A verified doctor asks with a reason; a contact approves within 30 minutes; the doctor gets
  4 hours. Everything is visible to the patient.
- **Audit log:** every doctor view (record, file, planned-test check) is logged; if logging fails the doctor is
  refused. The patient sees it all in **Access log**.

## 5. Duplicate test check (Member 4)

The patient or doctor lists planned tests. The OCR service finds the latest confirmed result for each and how
many days ago it was done. "Still valid" is only decided when the validity-rules file has a period **and** a
cited source; today it holds placeholders (a doctor must fill them), so the website shows "no reviewed rule".
The answer always ends with "The doctor decides whether to reuse a result."

## 6. Errors

Every backend error is `{error, message}`. The website shows a plain sentence for known codes
(`src/security/friendly.js`), then the backend's message and the code. 401 → "Log in again"; 502/504
(a Python service failed or was slow) → "Try again".

## 7. Privacy rules the website follows

- Only the anon key is in the browser; `.env` is gitignored.
- No names, phone numbers or addresses are asked for anywhere (free-text fields say so: they reach Gemini).
- Report files open only through 5-minute signed links.
- The QR code text is shown once and never stored by the website.
