# MedTrail ML/AI service: integration guide

For **Member 2 (backend)** and **Member 4 (OCR / frontend)**. Owner: Member 5 (ML and AI summaries).

The service turns a patient's records into ML screening estimates, trend alerts, rule-based screening and two
grounded summaries (patient and doctor). **All outputs are decision aids, not diagnoses. Use synthetic data only.**

## 1. Run it

```powershell
# from the repository root, with the virtual environment active
cd ai-ml-service
uvicorn src.api.main:app --reload
```

- Base URL: `http://127.0.0.1:8000`
- Interactive docs: **`http://127.0.0.1:8000/docs`**. Every endpoint has ready examples (synthetic patients A, B, C
  and one invalid request): *Try it out* → choose an example → *Execute*.
- Quick check from Python: `python -m src.api.demo_client patient_B_kidney en`
- The Gemini key is read from `.env` (`GEMINI_API_KEY`). Without a key the service still works and returns the
  template summaries.
- **Service key:** when `MEDTRAIL_SERVICE_KEY` is set (always on the deployed service), `/ml/*`, `/ai/*` and
  `/analyze` need the header `X-Service-Key` with that value, else **401**. `/health` and `/docs` stay open;
  `/health` shows `service_key_required`. Only the backend's Edge Functions hold the key.
- Docker: `docker build -t medtrail-ml:dev .` then
  `docker run -d --env-file .env -p 8000:7860 medtrail-ml:dev` (also used on Hugging Face Spaces).

## 2. Endpoints

| Method | Path | Send | Get back |
|---|---|---|---|
| GET | `/health` | nothing | `status`, which models are loaded, whether a Gemini key is set |
| POST | `/ml/predict-risk` | `profile`, `test_results`, optional `diseases`, optional `conditions` | a risk estimate per disease, or the list of missing inputs |
| POST | `/ml/trends` | `test_results` | trend of each test over its last 3 reports, alerts sorted by severity |
| POST | `/ai/summary` | `history`, `language` (`en`/`hi`), `use_ai` | `patient_summary`, `doctor_summary`, `source_report_ids`, `grounding_status` |
| POST | `/analyze` | `history`, `language`, `use_ai`, `include_summary` | the whole analysis plus (optionally) the summaries |

`history` is the format in [`history_format.md`](history_format.md). Every item in `test_results` is the team's
data-contract format (`report_id`, `patient_id`, `test_name`, `value`, `unit`, `ref_low`, `ref_high`,
`test_date`, `lab_name`). Dates are always `YYYY-MM-DD`.

## 3. Requests and responses

### `/ml/predict-risk`

```json
{
  "profile": {"age": 51, "sex": "male", "height_cm": 173.1, "weight_kg": 101.4,
              "systolic_bp": 145, "diastolic_bp": 101},
  "test_results": [{"report_id": "A-R10", "test_name": "Glucose", "value": 101.6, "unit": "mg/dL",
                    "ref_low": 70, "ref_high": 99, "test_date": "2021-03-06"}],
  "diseases": ["diabetes", "kidney"],
  "conditions": [{"name": "Diabetes", "onset_date": "2010-01-02", "status": "active", "report_id": "A-R02"}]
}
```

Each disease in `risks` has a `status`:

| status | meaning | other fields |
|---|---|---|
| `ok` | estimate calculated | `probability` (0–1), `risk_level` (Low < 0.30 ≤ Moderate < 0.60 ≤ High), `model`, `inputs_used` (with `report_id`s), `explanation` (SHAP contributions), `note` |
| `needs_more_data` | an input is missing or in the wrong unit; **nothing is guessed** | `missing`, `message` |
| `model_unavailable` | the model file is missing on the server | `message` |

If `conditions` show the disease is already an active documented diagnosis, the entry also has
`already_documented` and `documented_note`: the estimate of *undiagnosed* risk is then not meaningful.
Show the documented diagnosis, not the estimate.

### `/ml/trends`

```json
{"test_results": [ ...all results of one patient... ]}
```

Returns `tests_analysed`, `alert_count`, `alerts` (most serious first) and `all_tests`. Each test has
`latest`, `previous`, `reference_range`, `range_status` (`high`, `low`, `near_high`, `near_low`, `normal`),
`direction` (`rising`, `falling`, `stable`, `mixed`), `trend_meaning`, `severity` (`high`, `moderate`, `low`
or `null`), `explanation` (one readable sentence) and `source_report_ids`. Only results with the same unit are
compared.

### `/ai/summary`

```json
{"history": { ...the patient's history... }, "language": "hi", "use_ai": true}
```

| field | meaning |
|---|---|
| `patient_summary` | text for the patient (English or Hindi); source report ids in `[brackets]` after each sentence |
| `doctor_summary` | text for the doctor (always English), in fixed sections: documented history, lab results, changes over time, medicines and allergies, screening, ML estimates, missing information, sources |
| `patient_summary_sections`, `doctor_summary_sections` | the same summaries as structured JSON (sections → sentences → `fact_ids`), for custom display |
| `source_report_ids` | every report the summaries are based on |
| `grounding_status` | see below |
| `grounding_details` | per summary: `method` (`gemini` / `template`), attempts, and the reason for any fallback |

`grounding_status`:

| value | meaning |
|---|---|
| `passed` | written by Gemini; every sentence passed the fact check first time |
| `passed_after_retry` | Gemini's first answer failed the check; the second passed |
| `fallback_template` | at least one summary is the template version (Gemini failed the check twice, or was unavailable, e.g. free-tier limit 429) |
| `template_only` | `use_ai` was `false` |

Every value means the summaries are safe to show. A call with `use_ai: true` usually takes a few seconds and can
take up to about 2 minutes if Gemini needs a retry. Checked answers are cached, so the same history returns
quickly the next time.

### `/analyze`

The same input as `/ai/summary`, plus `include_summary` (default `true`). Returns
`{"analysis": {...}, "summary": {...}}`. `analysis` contains `profile`, `reports`, `conditions`
(`active`/`resolved`), `medications` (`ongoing`/`stopped`), `allergies`, `bp_readings`, `trends`, `screening`
(`anaemia`, `high_blood_pressure`), `risks` and `data_notes`. `summary` is `null` when `include_summary` is
`false`.

## 4. Errors

Invalid input returns **422** with the field and the reason:

```json
{
  "error": "invalid_input",
  "message": "The request does not match the MedTrail format. See 'details' and docs/api.md.",
  "details": [{"field": "history.profile.age", "problem": "Input should be less than or equal to 120"}]
}
```

Checked rules include: required fields and types, dates as `YYYY-MM-DD`, realistic age and blood pressure
(diastolic below systolic), `ref_low` not above `ref_high`, unique `report_id`s, and every test result,
condition, medicine, allergy and BP reading pointing to a report in `reports`.

An unexpected failure returns **500** with `"error": "internal_error"` and no patient data. Gemini being
unavailable is **not** an error (see `grounding_status`).

## 5. Privacy rules

- Fields that are not part of the format (for example a name, phone number or address) are **dropped** on arrival.
- Gemini receives only numbered facts: no patient id, no facility names. Patient summaries never receive ML facts.
  If an e-mail, phone or Aadhaar-like number is found in the facts, Gemini is not called.
- Request bodies are never logged.
- Do not put names or other identifiers in free-text fields such as `description`.
- Real patient records must not be used: the free Gemini tier may use requests to improve Google's products.

## 6. Calling the API

JavaScript (frontend):

```js
const res = await fetch("http://127.0.0.1:8000/ai/summary", {
  method: "POST",
  headers: {"Content-Type": "application/json"},
  body: JSON.stringify({history, language: "en", use_ai: true}),
});
const data = await res.json();
if (!res.ok) console.error(data.error, data.details);   // 422 or 500
else showSummary(data.patient_summary, data.source_report_ids, data.grounding_status);
```

Python (backend):

```python
import httpx
r = httpx.post("http://127.0.0.1:8000/analyze", json={"history": history, "language": "hi"}, timeout=180)
r.raise_for_status()
result = r.json()
```

Browser origins allowed by default: `http://localhost:3000`, `http://localhost:5173`, `http://127.0.0.1:5500`.
Change them with the environment variable `MEDTRAIL_CORS_ORIGINS` (comma-separated).

## 7. What to show in the user interface

- Always show the disclaimer: ML results are **screening estimates, not diagnoses**.
- Show `source_report_ids` as links to the original reports.
- For a `needs_more_data` risk, show the `message` (what to upload), not an empty result.
- For `already_documented`, show the documented diagnosis instead of the estimate.
- Showing `grounding_status` in small text (for example "checked against your records") builds trust.
