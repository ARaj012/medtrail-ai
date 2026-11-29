# Viva notes: MedTrail ML/AI service (Member 5)

Short, honest answers to the questions examiners usually ask. Numbers come from `docs/results.md` (generated
from the saved result files); check them there before the viva.

## 1. The project and my role

**What is your part?** The ML/AI service of MedTrail: four disease risk models with SHAP explanations, rule-based
anaemia and blood-pressure screening, trend analysis over the last 3 reports, patient and doctor summaries
(English/Hindi) that are checked against the records, an evaluation of those summaries, and a FastAPI service
that the backend calls.

**Why patient *and* doctor summaries?** The same records serve two readers. The patient needs plain, calm language
and no advice; the doctor needs documented history, lab results, trends, ML estimates and missing information kept
apart, each with its source report.

**Which methodology?** CRISP-DM for the ML models (data understanding → preparation → modelling → evaluation →
deployment). For the summaries and the API, iterative development: build, run on real output, find mistakes, add a
check and a regression test, repeat. A Spiral model was not required by the brief; the iterations here played the
same role of reducing risk step by step.

## 2. Data

**Which datasets and why?** Public, free, widely used research datasets: Pima Indians Diabetes (OpenML 37, 768
people), UCI Chronic Kidney Disease (id 336, 400 patients), Indian Liver Patient Dataset (UCI 225, 583 patients),
Cleveland Heart Disease (UCI 45). For whole patient histories: the Synthea synthetic sample, because real records
must not be used.

**Data problems you fixed?**
- Pima stores missing glucose, blood pressure and BMI as 0; zeros were treated as missing and imputed (median).
- The kidney label had a typo (`'ckd\t'`); it was cleaned.
- The liver data had 13 duplicate rows; they were removed before splitting.
- Synthea stored Total Protein in g/L under a g/dL label; 5 values were divided by 10 and the fix is logged.

**Why synthetic patients?** Privacy and ethics: no real records, nothing identifiable, and the free Gemini tier may
use requests to improve Google's products.

## 3. Machine learning

**How did you avoid data leakage?** scikit-learn Pipelines (median imputation → scaling → model), so imputation and
scaling are learned only from the training folds. 80/20 stratified split with a fixed seed (42); model choice by
5-fold stratified cross-validation on the training set; the test set is used once, at the end.

**Why ROC-AUC as the main metric?** It does not depend on one threshold and is fair when the classes are imbalanced.
Accuracy, precision, recall and F1 are also reported.

**Why Logistic Regression for diabetes, not XGBoost?** It had the best cross-validated ROC-AUC (0.834 vs 0.820
Random Forest, 0.814 XGBoost), it is simpler, and its explanations are easy to check. Test ROC-AUC: 0.787.

**Kidney ROC-AUC 0.998: isn't that too good?** The dataset is small (400 patients, one hospital in Karaikudi) and
contains very strong markers (creatinine, haemoglobin, urine albumin). The score is probably optimistic and will
not transfer to other populations without new validation.

**The liver model?** Weak and unstable: 0.571 on the single test split, but 0.774 on average over repeated splits
(0.671–0.831). The data is 71% patients with liver disease because of how the hospital sampled it, so class
weights were balanced. Its confusion matrix shows the problem clearly: it misses 50 of the 81 test patients who
have liver disease (recall 0.383). I report it honestly and would not rely on it.

**The heart model?** It uses only 5 inputs that routine reports contain (age, sex, systolic BP, total cholesterol,
fasting blood sugar), so it is weaker than models using ECG or exercise tests. On the 61 test patients: ROC-AUC
0.761, accuracy 0.689, precision 0.667, recall 0.643, F1 0.655.

**What does a confusion matrix show?** On the test set, how many patients the model labelled correctly and how it
went wrong: false alarms (predicted disease, none in the data) and missed cases (disease in the data, predicted none).
For screening, missed cases are the more serious error. Figures: `docs/figures/confusion_<disease>.png`.

**Risk levels?** Low < 0.30, Moderate 0.30–0.60, High ≥ 0.60. These are display bands for screening, not
clinically calibrated thresholds.

**What if an input is missing?** Nothing is guessed: the reply is `needs_more_data` with the list of missing inputs.
A value in a different unit or scale (for example a urine albumin/creatinine *ratio* instead of a dipstick *score*)
is reported, not converted.

**What if the disease is already diagnosed?** The estimate is marked "not meaningful": a model of *undiagnosed* risk
must not contradict a documented diagnosis.

## 4. SHAP explanations

**What is SHAP?** It splits one prediction into contributions from each input, relative to a baseline (the average
training patient). The contributions add up exactly to the difference between this prediction and the baseline
(we verified this). TreeExplainer for Random Forest/XGBoost, LinearExplainer for Logistic Regression.

**Patient A's glucose (101.6) "lowered" the diabetes risk. Isn't that wrong?** No. The model compares with the
average Pima patient, whose glucose is about 121.7; 101.6 is *below* that average, so it lowers the estimate
relative to the baseline, even though higher glucose raises risk overall (its coefficient is positive). It shows what
the model does, not medical truth, which is one reason the estimate is not a diagnosis.

**Global vs individual?** Global importance = mean absolute SHAP value per input over the data (charts in
`docs/figures/`); individual = the contributions for one patient, returned by `/ml/predict-risk`.

## 5. Screening and trends

**Anaemia rule?** WHO haemoglobin cut-offs: below 13 g/dL for men, below 12 g/dL for non-pregnant women. Not applied
in pregnancy or to children, because their cut-offs differ.

**Blood pressure rule?** ≥ 140/90 on two different days; one high reading is reported as "raised once", not flagged.

**Trend rules?** Last 3 reports of the same test, same unit only. Rising/falling only if every step moves the same
way and the total change is at least 5%; otherwise stable or mixed. Some tests matter on one side only (high HbA1c,
creatinine, LDL; low eGFR, HDL), so a fall in blood urea nitrogen is not called "worsening". Severity: high = out of
range and worsening, or far outside; moderate = out of range, or near a limit and worsening.

## 6. The summaries

**How do you stop Gemini from inventing things?** Gemini receives only numbered facts (F01, F02, ...) and must cite
fact ids for every sentence. Code then checks every sentence: numbers, dates, report ids and condition names must be
in the cited facts; no medicine advice; ML results only in the doctor summary's ML section and labelled as
estimates; important facts must not be left out; trend wording must match the numbers; Hindi text must use the
right script. A failed answer gets one retry with the list of problems; if it fails again, the template summary
written by code is used.

**Why does code choose the important results?** Reliability. The rules (alerts by severity, top 6) are fixed and
testable; Gemini only words them.

**What does the check *not* catch?** A wrong statement that uses only correct numbers and no checkable wording, and
small changes of meaning. That is why there is human review, and why the summaries are presented as aids.

**Privacy with Gemini?** No names, no patient id, no facility names are sent; patient summaries get no ML facts; if
an e-mail, phone or Aadhaar-like number appears, Gemini is not called. Only synthetic data is used.

**Why Hindi, and what was hard?** Many patients read Hindi more easily. Problems found: the same letter stored in two
Unicode forms (fixed by NFC normalisation), Urdu letters appearing in Hindi text, English words inside Hindi
sentences, and Hindi letters inside an English word. Each now has a check and a test.

## 7. Evaluation

**Why no ROUGE or BERTScore?** They compare a summary with human-written reference summaries. Our synthetic patients
have none, and comparing with our own template would only measure similarity to the template.

**What did you measure?** Grounding (sentences supported by cited facts), coverage of required facts, how often
Gemini needed a retry or a fallback, readability (Flesch Reading Ease and grade for English; sentence length and
English-word share for Hindi), a human checklist (7 criteria per summary, 0–2), an independent AI review labelled as
such, and an error analysis (`docs/evaluation/issues_found.md`).

**What did the evaluation find?** In version 1, patient C's summaries described trends wrongly ("went up from 128.5
to 126.3", "between X and Y" with a value outside). Every number was correct, so the automatic check had missed it.
We added a trend-wording check and generated version 2; version 1 is kept in `docs/evaluation/v1/`. In version 2,
all 9 summaries came from Gemini (7 at the first try, 2 after one retry) and every sentence passed the check.

**Is the human evaluation strong?** It is a limitation: one rater, guided by the AI review's findings, on 3 synthetic
patients. It shows the method works; a proper study would need clinicians and real (consented, de-identified) data.

## 8. The API and engineering

**Why FastAPI?** Automatic input validation with Pydantic, automatic interactive documentation (`/docs`), and it is
free and widely used.

**Error handling?** Invalid input → 422 with the field and reason; unexpected failure → 500 with no patient data;
Gemini unavailable → not an error, the template summary is returned. Request bodies are never logged; fields outside
the format are dropped.

**Testing?** 135 automated tests with pytest: models' inputs, screening rules, trends, grounding (including every
real mistake found), the evaluation, the API (with a fake Gemini) and the README generator.

**Cost?** ₹0: open-source libraries, public datasets, Synthea, and the free Gemini tier with a template fallback.

## 9. Limitations and future work

- Small datasets from specific populations; probabilities are not calibrated for Indian patients.
- Typical adult reference ranges were added for the synthetic patients; real labs should provide their own.
- Human evaluation by one rater; future: clinicians, more patients, inter-rater agreement.
- Future: probability calibration, more languages, date-shifting for stronger de-identification, deployment on a
  free hosting tier, and validation on consented, de-identified Indian data.
