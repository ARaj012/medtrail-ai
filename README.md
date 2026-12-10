# MedTrail

**An AI-Powered Cloud Platform for Secure Personal Health Records and Duplicate Test Reduction.**

MedTrail keeps a patient's lab reports in one secure place, reads them automatically, shows how values change
over time, helps avoid repeating tests that were done recently, and turns the record into explanations a patient
and a doctor can understand. A doctor sees the record only with the patient's consent, and every view is logged.

**Live website:** https://medtrail-taupe.vercel.app

> All patient data in this project is synthetic or from public research datasets. ML results are screening
> estimates, not diagnoses: the doctor decides.

## What it does

- **Upload and read reports:** a PDF or phone photo of a lab report is read by OCR into test name, value, unit and
  normal range. The patient checks every value before it is saved; doubtful values are highlighted, never guessed.
- **Health record over time:** charts per test with the printed range, "health at a glance", trend alerts.
- **Explainable risk screening:** diabetes, chronic kidney disease, liver disease and heart disease
  (Low / Moderate / High) with SHAP reasons; rule-based checks for anaemia (WHO) and high blood pressure.
- **Checked AI summaries:** plain-language summaries in English and Hindi. Code chooses the facts, Gemini only
  words them, and a grounding check verifies every sentence against the record.
- **Infections:** typhoid, dengue, malaria and similar are recognised from what the report or visit says (not
  predicted), with health guides from public sources.
- **Consent and safety:** one-time QR sharing with verified doctors (24 hours), emergency access approved by a
  trusted contact, an append-only access log, family access, and "download / delete my data" (DPDP Act 2023).
- **Everyday tools:** repeat-test check, symptom diary, follow-up reminders, emergency card, printable doctor
  summary; English, Hindi and Kannada; dark mode; works on phones.

## How the parts connect

```mermaid
flowchart LR
    U[Patient / doctor / family] --> FE[frontend<br/>React on Vercel]
    FE --> BE[backend<br/>Supabase: Auth, Postgres + RLS,<br/>private storage, Edge Functions]
    BE -- "file bytes + service key" --> OCR[ocr-service<br/>FastAPI + Tesseract on Render]
    BE -- "pseudonymised history + service key" --> AI[ai-ml-service<br/>FastAPI + scikit-learn + SHAP on Render]
    AI -- "numbered facts only" --> G[Google Gemini]
```

The browser talks only to Supabase. The two Python services accept only the backend's secret service key, and
Gemini never receives names or IDs.

## Repository layout

Each part has its own folder with its own README, dependencies, `.env.example` and tests.

| Folder | What it contains |
|---|---|
| [`frontend/`](frontend/) | The website for patients, doctors, family members and admins (React 19 + Vite) |
| [`backend/`](backend/) | Supabase: database migrations, Row Level Security, storage, 29 Edge Functions, tests, Postman collection |
| [`ocr-service/`](ocr-service/) | Report reading (pdfplumber, OpenCV, Tesseract) and the duplicate-test checker |
| [`ai-ml-service/`](ai-ml-service/) | Risk models with SHAP, rule screening, trends, grounded summaries, evaluation |
| [`deploy/`](deploy/) | Deployment scripts and notes for the free hosting, and a wake-up script before demos |
| [`docs/`](docs/) | System API, security interface, environment variable names, demo checklist |

## Technology

| Layer | Technology | Hosting (free plans) |
|---|---|---|
| Website | React 19, Vite 8, supabase-js, qrcode, jsQR | Vercel |
| Backend | PostgreSQL, Row Level Security, Edge Functions (TypeScript/Deno), pg_cron | Supabase |
| OCR | Python, FastAPI, pdfplumber, OpenCV, Tesseract, RapidFuzz | Render (Docker) |
| ML / AI | Python, FastAPI, scikit-learn, XGBoost (compared), SHAP, Google Gemini | Render (Docker) |
| Email | Gmail SMTP (login codes and reminders) | — |

Total cost: Rs 0.

## Results (synthetic and public data)

| Area | Result |
|---|---|
| Risk models (test ROC-AUC) | Diabetes 0.787 (Logistic Regression), kidney 0.998 (Random Forest), liver 0.784 (Random Forest), heart 0.701 (Logistic Regression); chosen by 5-fold cross-validation |
| AI summaries | 9 of 9 passed the grounding check; 100% of sentences supported by the cited facts |
| OCR values correct | Digital PDF 100%, scan 98.8%, photo 94.2%, blurry photo 85.4% |
| OCR privacy | 0 personal details returned on 1,000 public synthetic documents |

Details and limitations are in each folder's README (for example [`ai-ml-service/docs/results.md`](ai-ml-service/docs/results.md)).

## Running it locally

- Website only, using the online backend: `cd frontend`, `npm install`, `npm run dev`, then open http://localhost:5173.
- Full local stack (Docker, Supabase CLI, OCR and ML containers): see [`backend/README.md`](backend/README.md)
  and [`docs/demo-checklist.md`](docs/demo-checklist.md).

## Rules for working in this repository

1. Keep changes inside the folder of the part you are working on, and keep the agreed data formats in
   [`docs/system-api.md`](docs/system-api.md) and [`ai-ml-service/docs/history_format.md`](ai-ml-service/docs/history_format.md).
2. Never commit a real `.env`, API key or password; each folder has a `.env.example` with placeholders.
3. Use synthetic data only. Never commit real patient records.
4. Before pushing: pull, run the tests of the part you changed, then push.
