# Demo script: MedTrail ML/AI service (about 7 minutes)

All commands run inside `ai-ml-service` (VS Code terminal: `cd ai-ml-service`).

## Before the demo (10 minutes earlier)

1. Charge the laptop and check the internet (Gemini needs it; everything else works offline).
2. Close WPS/Excel and any running notebook.
3. Warm the cache, so the Gemini summaries come back instantly:
   ```powershell
   python -m src.summaries.ai_summaries --all
   ```
4. Start the server and keep this terminal open:
   ```powershell
   uvicorn src.api.main:app --reload
   ```
5. Open three browser tabs:
   - `https://github.com/ARaj012/medtrail-ai` (the main README and the `ai-ml-service` README)
   - `http://127.0.0.1:8000/docs`
   - `ai-ml-service/docs/evaluation/issues_found.md` on GitHub
6. Open a second terminal: `cd ai-ml-service`.

## The demo

| Time | Show | Say (key points) |
|---|---|---|
| 0:00–1:00 | GitHub: main README (folder layout), then `ai-ml-service` README (the diagram) | "The ML/AI service turns a patient's reports into risk screening, trends and two summaries. Code decides *what* matters; Gemini only decides *how to say it*; every sentence is checked against the records." |
| 1:00–2:00 | `/docs` → **POST /ml/predict-risk** → example *Patient A* → Execute | Diabetes: *Low, 0.255*, with `already_documented`: "Diabetes is already documented, so an estimate of *undiagnosed* risk is not meaningful." Kidney: `needs_more_data`: "We never guess missing values." Point at `explanation.contributions` (SHAP). |
| 2:00–3:00 | **POST /ml/trends** → *Patient B* | Top alerts: eGFR falling (43.5 → 34.5 → 32.8), creatinine rising. "Only the last 3 reports, same unit only, and not every increase is bad: for some tests only one side matters." |
| 3:00–5:00 | **POST /ai/summary** → *Patient B (kidney), Hindi* | Scroll the response: `patient_summary` (Hindi, calm, no advice), `doctor_summary` (fixed sections; ML only in section 6), `source_report_ids`, `grounding_status`. "If Gemini fails the check twice or is unavailable, the template summary is returned, so the user never sees an unchecked sentence." |
| 5:00–5:30 | Same endpoint → *Invalid input (returns 422)* | `history.profile.age: Input should be less than or equal to 120`. "Bad data is rejected with the field name. Names or phone numbers sent by mistake are dropped." |
| 5:30–6:30 | `issues_found.md` on GitHub | "The evaluation found that Gemini wrote *'LDL went up from 128.5 to 126.3'*. Every number was right, so the check missed it. We added a trend-wording check, regenerated the summaries (version 2), and kept version 1 for the record." |
| 6:30–7:00 | Second terminal: `python -m pytest -q` | "130 automated tests, including tests built from every real mistake we found. Gemini is never called by the tests." |

## If something goes wrong

| Problem | What to do |
|---|---|
| No internet / Gemini error 429 | Summaries still come back (`grounding_status: fallback_template`, or from the cache). Say: "This is the safety net working." |
| `Address already in use` when starting the server | Another server is still running. Close the other terminal, or start on another port: `uvicorn src.api.main:app --port 8001`, and open `http://127.0.0.1:8001/docs`. |
| `/docs` shows an old page | Press **Ctrl + F5**. |
| A command says `No module named src` | You are not in `ai-ml-service`. Run `cd ai-ml-service`. |
| Hindi shows as boxes in the terminal | Show it in the browser (`/docs`) instead; the browser displays Hindi correctly. |
