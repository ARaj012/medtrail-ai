# Viva notes: the MedTrail website (Member 1)

Short answers to likely questions. Details: [`system-overview.md`](system-overview.md), tests:
[`test-report.md`](test-report.md).

**What did you build?**
The patient and doctor website: React 19 + Vite, one CSS file, no paid UI kit. 9 patient screens (dashboard,
profile, upload + confirm, visit, repeat-test check, share by QR, emergency access, access log, emergency
contact) and a doctor screen (scan QR, patients I can open, record, planned tests, emergency request).

**How does it talk to the backend?**
Only through Supabase: `supabase.auth` for the email code, `supabase.functions.invoke(...)` for the 18 Edge
Functions (10 by Member 2, 8 by Member 3), and `storage.uploadToSignedUrl` for the file. Never directly to the OCR or ML services, because they
need a secret key that must not be in a browser.

**Is the key in the website a security risk?**
No. It is the public anon key. Every table has Row Level Security, and every function checks the user's login
token. The service-role key is only on the server; I searched the built files to confirm it is not there.

**Why do patients confirm the OCR values?**
OCR makes mistakes (94% of values correct on synthetic photos). The OCR never guesses; it flags doubtful rows.
The website highlights them, the patient checks each one against the paper, and nothing is saved before
"Confirm and save". In our test a photo gave Potassium 48 instead of 4.8; it was flagged and corrected.

**Why are risks shown before the summary?**
The risk estimates take seconds; the AI summary can take up to 2 minutes, and free Edge Functions stop at
150 s. So the backend splits it: `analyze-record` then `summarize-record`. The website shows "being written"
and offers "Try again" if it fails or if the page was closed.

**How do you stop the ML results being taken as a diagnosis?**
The sentence "Screening estimates, not diagnoses. The doctor decides." is always shown with results. A missing
input shows "needs more data" instead of a guess. An existing diagnosis replaces the estimate. Each risk shows
the model, its training population and its limits, and SHAP bars explain what pushed it up or down.

**How does the doctor get access?**
The patient creates a one-time QR (15 minutes to scan, 24 hours of access). The doctor scans it (camera via the
jsQR library, works in every modern browser; or a photo; or types the code). Without consent the backend answers
403 `no_consent`, and the website says so clearly. The patient can end access at any time and sees every view
in the access log. In an emergency a doctor can ask, and a patient-chosen contact approves 4 hours of access.

**Accessibility and phones?**
Labels on every field, keyboard focus outlines, a skip link, ARIA roles for messages, text alternatives for
charts and the QR code, no colour-only meaning (badges have words). Tested at 375 px wide with no sideways
scrolling.

**Performance?**
The patient part, doctor part and QR libraries load only when needed: the first page is about 130 kB gzipped.

**What is not finished?**
Hosting on Vercel (needs an account; `vercel.json` is ready). A real phone-camera test after deployment.
Doctor verification is done by an admin with `verify_doctor`.

**Cost?** ₹0: free tiers (Supabase, Vercel, Render) and open-source libraries (React, supabase-js, qrcode, jsQR).
