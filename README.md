# MedTrail

**An AI-Powered Cloud Platform for Secure Personal Health Records and Duplicate Test Reduction.**

MedTrail stores a patient's health records securely, helps avoid repeating tests that were done recently, and
turns the records into understandable summaries for the patient and the doctor.

> All patient data in this project is synthetic or from public research datasets. ML results are screening
> estimates, not diagnoses.

## Repository layout

Each part of the system has its own folder, with its own README, requirements and tests.

| Folder | What it contains | Owner | Status |
|---|---|---|---|
| [`ai-ml-service/`](ai-ml-service/) | ML risk screening with SHAP explanations, rule-based screening, trend analysis, grounded patient and doctor summaries (English and Hindi), evaluation, FastAPI service | Member 5 | ready |
| [`backend/`](backend/) | main backend: users, records, storage, duplicate-test check; calls the ML/AI service | Member 2 | to be added |
| [`frontend/`](frontend/) | user interface for patients and doctors | team | to be added |

More folders (for example `ocr/` for report reading) can be added the same way.

## How the parts connect

```mermaid
flowchart LR
    U[Patient / doctor] --> FE[frontend]
    FE --> BE[backend]
    OCR[OCR: lab reports to test results] --> BE
    BE -- "patient history JSON" --> AI[ai-ml-service<br/>/ml/predict-risk, /ml/trends,<br/>/ai/summary, /analyze]
    AI -- "estimates, trends, summaries<br/>with source report ids" --> BE
```

- The data format between the parts: [`ai-ml-service/docs/history_format.md`](ai-ml-service/docs/history_format.md)
- How to call the ML/AI service: [`ai-ml-service/docs/api.md`](ai-ml-service/docs/api.md)

## Rules for the team

1. Work only inside your own folder; do not move or edit another member's folder without asking.
2. Each folder has its own `README`, its own dependencies (`requirements.txt` or `package.json`) and its own
   `.env.example`. Never commit a real `.env`, API key or password.
3. Use synthetic data only. Never commit real patient records.
4. Before pushing: `git pull`, run your own tests, then `git push`.
