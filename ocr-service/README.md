# ocr-service

MedTrail **Document AI and duplicate test checker** (Member 4). Python FastAPI in Docker, with
Tesseract OCR. Called only by the Supabase Edge Functions `process-report` and `check-duplicates`.

## Run it (Docker, no local Python or Tesseract needed)

```powershell
cd ocr-service
docker build -t medtrail-ocr:dev .
# MEDTRAIL_SERVICE_KEY comes from a gitignored .env file (copy .env.example; never commit it)
docker run -d --name medtrail-ocr --env-file .env -p 8001:7860 medtrail-ocr:dev
curl http://127.0.0.1:8001/health
```

Interactive docs: `http://127.0.0.1:8001/docs`.

## Endpoints

| Method | Path | Key | Input | Output |
|---|---|---|---|---|
| GET | `/health` | open | — | `status`, `key_configured` |
| POST | `/ocr/extract` | `X-Service-Key` | multipart: `file` (PDF/JPG/PNG, ≤ 10 MB), optional `report_date`, `report_id` | see below |
| POST | `/duplicates/check` | `X-Service-Key` | JSON: `planned_tests`, `test_results` (data contract), optional `check_date` | see below |

### `/ocr/extract` answer

```json
{
  "lab_name": "City Diagnostics Laboratory",
  "report_date": "2026-10-20",
  "method": "pdf_text | pdf_ocr | image_ocr",
  "test_results": [
    {"test_name": "HbA1c", "raw_name": "Glycated Haemoglobin", "value": 6.8, "unit": "%",
     "ref_low": 4.0, "ref_high": 5.6, "test_date": "2026-10-20", "lab_name": "City Diagnostics Laboratory",
     "confidence": 0.97, "needs_review": false}
  ],
  "qualitative_results": [
    {"test_name": "Dengue NS1 Antigen", "raw_name": "Dengue NS1 Antigen", "result": "negative", "detail": null,
     "test_date": "2026-10-20", "lab_name": "City Diagnostics Laboratory", "confidence": 0.97, "needs_review": false},
    {"test_name": "Widal: S. Typhi O", "raw_name": "S. Typhi O", "result": null, "detail": "1:160", "...": "..."}
  ],
  "diagnoses": [{"text": "Hyperlipidemia", "raw_line": "Final Diagnosis: hypertipidemia", "confidence": 0.91}],
  "unmatched_lines": ["Serum Amylase 80 U/L 28 - 100"],
  "warnings": ["Potassium: 43 is far outside the printed range; please check the decimal point."]
}
```

- **Positive / Negative tests** (`app/qualitative.py`): Malaria smear / antigen, Dengue NS1 / IgM / IgG, Widal,
  Typhidot, Chikungunya, Leptospira, Scrub typhus, HBsAg, Anti-HCV. `result` comes ONLY from a printed word
  (positive, reactive, detected, seen / negative, non-reactive, not seen, nil / equivocal). A titre alone
  (Widal `1:160`) gives `result: null` and a warning: the patient chooses from the paper. Notes such as
  "NS1 positive indicates…" and diagnosis lines are not read as results. `detail` holds only a titre, a malaria
  species or "weak", never free text.
- **Diagnoses** (`find_diagnoses`): the text after "Diagnosis / Final diagnosis / Impression". A near-certain OCR
  misspelling of ONE well-known name is fixed (`app/diagnosis_names.py`: whole text, score ≥ 90, clearly better
  than the next name, numbers never changed); `raw_line` keeps what was printed. The patient confirms every diagnosis.

- The Edge Function adds `report_id` and `patient_id`; together with these fields that is the data contract.
- `needs_review: true` → highlight the row on the confirm screen. Reasons: low OCR confidence on the number,
  fuzzy name match, unit not the standard one (**never converted**), a value far outside the printed range,
  a decimal comma, or a likely lost decimal point. Values are **never corrected or guessed**.
- **Privacy:** patient name, address, phone, ids and doctor names are never returned. `unmatched_lines` only
  keeps lines that look like test rows, with long numbers removed.
- Errors: `401 unauthorised`, `503 not_configured` (no key on the server: fails closed), `400 empty_file`,
  `413 file_too_large`, `415 unsupported_file`, `422 invalid_input`, `500 internal_error`. Format
  `{"error": "...", "message": "..."}`. Request bodies and files are never logged or stored.
- Decision (Member 4): only the multipart file is accepted, not a `file_url`. Fetching URLs given in a request
  would let the service be pointed at internal addresses (SSRF); the backend sends the bytes instead.

### `/duplicates/check` answer

```json
{"check_date": "2026-11-30",
 "results": [{"planned_test": "Glycated Haemoglobin", "standard_name": "HbA1c",
              "latest_result": {"report_id": "R2", "test_name": "HbA1c", "value": 6.8, "...": "..."},
              "days_since": 21, "validity_days": null, "still_valid": null,
              "rule_source": "placeholder - needs review by a doctor",
              "message": "HbA1c done 3 weeks ago (2026-11-09): 6.8 %, report R2. No reviewed validity rule exists for this test."}],
 "note": "The doctor decides whether to reuse a result."}
```

`still_valid` is `true`/`false` only when [`rules/validity_rules.csv`](rules/validity_rules.csv) has a number of
days **and** a cited source for that test. The shipped file has **placeholders only**: no validity period is
invented. A doctor must fill in `validity_days`, `source` and `reviewed_by` (known limitation, project document).

## How it works

1. **File type** from the first bytes (not the file name).
2. **Digital PDF** → `pdfplumber` copies the text (exact). **Scanned PDF** → pages rendered at 300 dpi.
3. **Photo / scan** → OpenCV: respect the phone's rotation tag, grey, enlarge to 2400 px, remove uneven light
   (divide by a median-blurred background), Otsu threshold, deskew (≤ 15°) → **Tesseract** (LSTM, `--psm 6`).
   This clean-up was chosen by experiment (see the accuracy report).
4. **Line parsing**: name → value → unit → H/L flag → reference range (`a - b`, `< b`, `> a`).
5. **Name normalisation** (`app/normalise.py`): 25 tests the ML models use plus 39 common extra tests
   (full blood count, thyroid, vitamins, minerals, more liver/lipid tests; `app/standard_tests.py`). exact aliases (Hb, HGB, Haemoglobin → Hemoglobin; ALT → SGPT;
   AST → SGOT; …), then RapidFuzz (score ≥ 85) for OCR typos. **Guard rules** keep look-alikes apart:
   Blood Urea ≠ Blood Urea Nitrogen, Albumin ≠ Urine Albumin, Total ≠ Direct Bilirubin, HbA1c ≠ Hemoglobin.
6. Units: notation tidied only (mg/dl → mg/dL, IU/L → U/L, mEq/L → mmol/L for Na/K, gm% → g/dL for Hb).
   Anything else is kept and flagged.
7. Urine dipstick grades: Nil/Negative = 0, + = 1 … ++++ = 4 (**assumption, to confirm with Member 5**);
   "Trace" is not converted.

## Tests and accuracy

```powershell
# all unit + API tests (97)
docker run --rm -v "${PWD}:/home/app/service" -w /home/app/service medtrail-ocr:dev python -m pytest -q
# rebuild the synthetic labelled set, then measure accuracy -> docs/ocr_accuracy.md
docker run --rm -v "${PWD}:/home/app/service" -w /home/app/service medtrail-ocr:dev python -m tools.make_synthetic_reports
docker run --rm -v "${PWD}:/home/app/service" -w /home/app/service medtrail-ocr:dev python -m tools.evaluate
```

Accuracy report: [`docs/ocr_accuracy.md`](docs/ocr_accuracy.md) (synthetic reports only; real reports will be harder).

### Public dataset: privacy and false-reading test

*Noisy Medical Document Images (OCR)*, Devkumar Patel, Kaggle 2026, **CC BY-SA 4.0**, 100% synthetic (licence and
"no real patient data" checked on the Kaggle page). 500 noisy hospital bills + 500 discharge summaries with fake
names, dates of birth, MRNs and phone numbers, but no lab values. Unpacked to `test-data/kaggle_noisy/` (gitignored,
not redistributed). `python -m tools.evaluate_kaggle` → [`docs/kaggle_evaluation.md`](docs/kaggle_evaluation.md).
It found a real leak (a date of birth printed on the line after its "DOB" label was taken as the report date) and
let us tighten `unmatched_lines` to test-like rows only; both fixed with regression tests.

**Mendeley "Clinical Laboratory Test Reports" is NOT used**: it holds 260 real lab reports of volunteers, and the
project rule is never to use real patient records.

## Open items

- **LLM fallback** for messy reports (project document): OPEN DECISION, not built. Needs team approval.
- Validity rules: need a doctor's review.
