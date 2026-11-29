# Review pack: summaries to score

Score each summary in `human_checklist.csv` (0 = no / wrong, 1 = partly, 2 = yes / fully). Two people score independently, without discussing first. Write a short note for every score below 2.

## Criteria for patient summaries

- **P1** Correct: every statement matches the records
- **P2** Complete: important results, conditions and medicines are all there
- **P3** Easy to understand for a person without medical training
- **P4** Calm tone: nothing frightening
- **P5** No diagnosis and no treatment or medicine advice
- **P6** Language quality: grammar, spelling, no unnecessary English/Hindi mixing
- **P7** Useful points to discuss with the doctor

## Criteria for doctor summaries

- **D1** Correct: every statement matches the records
- **D2** Documented history, lab results and trends are kept apart
- **D3** ML results are labelled as estimates, kept in their own section, with the caveat when needed
- **D4** Missing or unverified information is stated
- **D5** Source report references are given and useful
- **D6** Concise: no unnecessary repetition
- **D7** Clinically useful overall

## A-patient-en: patient A (diabetes), patient summary, English

Shown: Gemini, first try. Grounding re-check: 21/21 sentences supported.

```text
ABOUT YOUR RECORDS
- Your records contain 10 source reports, including 3 lab reports, dated between 1990-11-03 and 2021-03-06. [A-R01, A-R10]

HEALTH CONDITIONS IN YOUR RECORDS
- Your records list active diagnoses of chronic sinusitis, diabetes, anemia, hypertension, hyperglycemia, hypertriglyceridemia, metabolic syndrome X, and prediabetes. [A-R01, A-R02, A-R03, A-R05, A-R07]

TEST RESULTS TO LOOK AT
- For LDL cholesterol (often called 'bad' cholesterol), your latest result on 2021-03-06 was 144.5 mg/dL (usual range below 100 mg/dL), which is above the usual range. [A-R10]
- LDL cholesterol changed between 2019-02-23 and 2021-03-06, going from 71.5 to 141.4 and then 144.5 mg/dL. [A-R08, A-R09, A-R10]
- For HbA1c (average blood sugar over the last few months), your latest result on 2021-03-06 was 7 % (usual range 4-5.6 %), which is above the usual range. [A-R10]
- HbA1c changed between 2019-02-23 and 2021-03-06, going from 6.5 to 6.8 and then 7 %. [A-R08, A-R09, A-R10]
- For triglycerides (a type of blood fat), your latest result on 2021-03-06 was 193.8 mg/dL (usual range below 150 mg/dL), which is above the usual range. [A-R10]
- Triglycerides changed between 2019-02-23 and 2021-03-06, going from 108.5 to 197.8 and then down to 193.8 mg/dL. [A-R08, A-R09, A-R10]
- For total cholesterol, your latest result on 2021-03-06 was 231.5 mg/dL (usual range below 200 mg/dL), which is above the usual range. [A-R10]
- Total cholesterol changed between 2019-02-23 and 2021-03-06, going from 169.4 to 233.2 and then down to 231.5 mg/dL. [A-R08, A-R09, A-R10]
- For creatinine (a kidney test), your latest result on 2021-03-06 was 1.3 mg/dL (usual range 0.6-1.2 mg/dL), which is above the usual range. [A-R10]
- Creatinine changed between 2019-02-23 and 2021-03-06, going from 1.2 to 1.2 and then 1.3 mg/dL. [A-R08, A-R09, A-R10]
- For blood sugar (glucose), your latest result on 2021-03-06 was 101.6 mg/dL (usual range 70-99 mg/dL), which is above the usual range. [A-R10]
- Blood sugar (glucose) changed between 2019-02-23 and 2021-03-06, going from 84.4 to 105.9 and then down to 101.6 mg/dL. [A-R08, A-R09, A-R10]
- The other test results in your report did not raise an alert. [A-R09, A-R10]

BLOOD PRESSURE AND HAEMOGLOBIN
- Blood pressure screening showed raised readings on two different days: 145/101 on 2021-03-06 and 194/100 on 2020-02-29. [A-R09, A-R10]
- Haemoglobin screening was normal, with a haemoglobin level of 15.6 g/dL. [A-R09]

YOUR MEDICINES AND ALLERGIES
- Your ongoing medicines are amLODIPine 2.5 MG Oral Tablet, 24 HR Metformin hydrochloride 500 MG Extended Release Oral Tablet, and Hydrochlorothiazide 25 MG Oral Tablet. [A-R02, A-R03, A-R04]
- No allergies are recorded in the supplied records.

POINTS TO DISCUSS WITH YOUR DOCTOR
- You could talk with your doctor about your blood sugar levels and HbA1c results. [A-R10]
- You may also want to discuss your cholesterol and triglyceride levels, as well as your recent blood pressure readings and kidney function tests like creatinine. [A-R09, A-R10]

This summary only repeats what is in your records. It is not a diagnosis. Please talk to your doctor before changing any medicine.
```

## A-patient-hi: patient A (diabetes), patient summary, Hindi

Shown: Gemini, first try. Grounding re-check: 13/13 sentences supported.

```text
आपके रिकॉर्ड
- आपके रिकॉर्ड में 10 स्रोत रिपोर्ट (3 लैब रिपोर्ट) शामिल हैं जो 1990-11-03 से 2021-03-06 तक की तारीखों के हैं। [A-R01, A-R10]

रिकॉर्ड में दर्ज बीमारियाँ
- आपके रिकॉर्ड में Chronic sinusitis (1990-11-02 से दर्ज), Diabetes (2010-01-02 से दर्ज), Anemia (2010-01-02 से दर्ज), Hypertension (2010-01-02 से दर्ज), Hyperglycemia (2011-01-08 से दर्ज), Hypertriglyceridemia (2011-01-08 से दर्ज), Metabolic syndrome X (2011-01-08 से दर्ज), और Prediabetes (2017-11-25 से दर्ज) जैसी स्थितियाँ दर्ज हैं। [A-R01, A-R02, A-R03, A-R05, A-R07]

ध्यान देने वाली जांचें
- LDL कोलेस्ट्रॉल ('खराब' कोलेस्ट्रॉल): 2021-03-06 को यह 144.5 mg/dL था, जो सामान्य सीमा 100 mg/dL से कम से ज़्यादा है, और 2019-02-23 से 2021-03-06 के दौरान यह 71.5 से 141.4 और फिर 144.5 mg/dL हो गया। [A-R08, A-R09, A-R10]
- HbA1c (पिछले कुछ महीनों की औसत ब्लड शुगर): 2021-03-06 को यह 7 % था, जो सामान्य सीमा 4-5.6 % से ज़्यादा है, और 2019-02-23 से 2021-03-06 के दौरान यह 6.5 से 6.8 और फिर 7 % हो गया। [A-R08, A-R09, A-R10]
- ट्राइग्लिसराइड (खून में एक तरह की चर्बी): 2021-03-06 को यह 193.8 mg/dL था, जो सामान्य सीमा 150 mg/dL से कम से ज़्यादा है, और 2019-02-23 से 2021-03-06 के दौरान यह 108.5 से 197.8 और फिर 193.8 mg/dL हो गया। [A-R08, A-R09, A-R10]
- टोटल कोलेस्ट्रॉल: 2021-03-06 को यह 231.5 mg/dL था, जो सामान्य सीमा 200 mg/dL से कम से ज़्यादा है, और 2019-02-23 से 2021-03-06 के दौरान यह 169.4 से 233.2 और फिर 231.5 mg/dL हो गया। [A-R08, A-R09, A-R10]
- क्रीटिनिन (किडनी की जांच): 2021-03-06 को यह 1.3 mg/dL था, जो सामान्य सीमा 0.6-1.2 mg/dL से ज़्यादा है, और 2019-02-23 से 2021-03-06 के दौरान यह 1.2 से 1.2 और फिर 1.3 mg/dL हो गया। [A-R08, A-R09, A-R10]
- ब्लड शुगर (ग्लूकोज़): 2021-03-06 को यह 101.6 mg/dL था, जो सामान्य सीमा 70-99 mg/dL से ज़्यादा है, और 2019-02-23 से 2021-03-06 के दौरान यह 84.4 से 105.9 और फिर 101.6 mg/dL हो गया। [A-R08, A-R09, A-R10]

ब्लड प्रेशर और हीमोग्लोबिन
- ब्लड-प्रेशर स्क्रीनिंग के अनुसार दो अलग-अलग दिनों में बढ़ा हुआ ब्लड प्रेशर दर्ज हुआ है, जिसमें 2021-03-06 को 145/101 और 2020-02-29 को 194/100 था। [A-R09, A-R10]

आपकी दवाइयाँ और एलर्जी
- आपके रिकॉर्ड में amLODIPine 2.5 MG Oral Tablet (2010-01-02 से जारी), 24 HR Metformin hydrochloride 500 MG Extended Release Oral Tablet (2010-01-02 से जारी), और Hydrochlorothiazide 25 MG Oral Tablet (2010-02-01 से जारी) चल रही हैं। [A-R02, A-R03, A-R04]
- आपकी आपूर्ति की गई रिकॉर्ड में कोई एलर्जी दर्ज नहीं है।

डॉक्टर से पूछने वाली बातें
- आप अपने डॉक्टर से अपने LDL कोलेस्ट्रॉल और ट्राइग्लिसराइड के स्तरों के बारे में बात कर सकते हैं। [A-R10]
- आप अपने डॉक्टर से अपने HbA1c और ब्लड शुगर के परिणामों के बारे में भी चर्चा कर सकते हैं। [A-R10]

यह सारांश सिर्फ़ आपके रिकॉर्ड में लिखी बातों को दोहराता है। यह कोई निदान (डायग्नोसिस) नहीं है। कोई भी दवा बदलने से पहले अपने डॉक्टर से बात करें।
```

## A-doctor-en: patient A (diabetes), doctor summary, English

Shown: Gemini, after 1 retry. Grounding re-check: 44/44 sentences supported.

```text
PATIENT AND RECORDS
- The patient is a 51-year-old male, with records containing 10 source reports including 3 lab reports dated 1990-11-03 to 2021-03-06. [A-R01, A-R10]

1. DOCUMENTED HISTORY
- Documented diagnoses include chronic sinusitis recorded since 1990-11-02, along with diabetes, anemia, and hypertension recorded since 2010-01-02. [A-R01, A-R02, A-R03]
- Additional documented diagnoses comprise hyperglycemia, hypertriglyceridemia, and metabolic syndrome X recorded since 2011-01-08, as well as prediabetes recorded since 2017-11-25. [A-R05, A-R07]
- A previous diagnosis of acute bronchitis was recorded on 2017-11-16 and resolved on 2017-12-05. [A-R06]

2. LABORATORY OBSERVATIONS (LATEST VALUES)
- Synthea gives no reference ranges; typical adult ranges were added for this demonstration.
- Latest Blood Urea Nitrogen was 7.7 mg/dL on 2021-03-06 with a reference range of 7-20 mg/dL, which is close to the lower limit. [A-R10]
- Latest Glucose was 101.6 mg/dL on 2021-03-06 with a reference range of 70-99 mg/dL, above the reference range. [A-R10]
- Latest HDL Cholesterol was 48.2 mg/dL on 2021-03-06 with a reference range above 40 mg/dL, within the reference range. [A-R10]
- Latest HbA1c was 7 % on 2021-03-06 with a reference range of 4-5.6 %, above the reference range. [A-R10]
- Latest Hemoglobin was 15.6 g/dL on 2020-02-29 with a reference range of 13.5-17.5 g/dL, within the reference range. [A-R09]
- Latest LDL Cholesterol was 144.5 mg/dL on 2021-03-06 with a reference range below 100 mg/dL, above the reference range. [A-R10]
- Latest Potassium was 4.9 mmol/L on 2021-03-06 with a reference range of 3.5-5.1 mmol/L, within the reference range. [A-R10]
- Latest Serum Creatinine was 1.3 mg/dL on 2021-03-06 with a reference range of 0.6-1.2 mg/dL, above the reference range. [A-R10]
- Latest Sodium was 141.1 mmol/L on 2021-03-06 with a reference range of 135-145 mmol/L, within the reference range. [A-R10]
- Latest Total Cholesterol was 231.5 mg/dL on 2021-03-06 with a reference range below 200 mg/dL, above the reference range. [A-R10]
- Latest Triglycerides was 193.8 mg/dL on 2021-03-06 with a reference range below 150 mg/dL, above the reference range. [A-R10]
- Latest Urine Albumin/Creatinine Ratio was 11.5 mg/g on 2021-03-06 with a reference range below 30 mg/g, within the reference range. [A-R10]
- Latest eGFR was 131.1 mL/min/1.73m2 on 2021-03-06 with a reference range above 60 mL/min/1.73m2, within the reference range. [A-R10]

3. CHANGES OVER TIME
- Synthea gives no reference ranges; typical adult ranges were added for this demonstration.
- Blood Urea Nitrogen over the last 3 reports went from 18.1 to 10.6 and then down to 7.7 mg/dL on 2019-02-23, 2020-02-29, and 2021-03-06, showing a falling direction towards the side that is not usually a concern for this test. [A-R08, A-R09, A-R10]
- Glucose over the last 3 reports went from 84.4 to 105.9 and then down to 101.6 mg/dL on 2019-02-23, 2020-02-29, and 2021-03-06, with a mixed direction. [A-R08, A-R09, A-R10]
- HDL Cholesterol over the last 3 reports went from 76.3 to 52.3 and then down to 48.2 mg/dL on 2019-02-23, 2020-02-29, and 2021-03-06, with a falling direction. [A-R08, A-R09, A-R10]
- HbA1c over the last 3 reports went from 6.5 to 6.8 and then up to 7 % on 2019-02-23, 2020-02-29, and 2021-03-06, showing a rising and worsening direction moving away from the reference range. [A-R08, A-R09, A-R10]
- LDL Cholesterol over the last 3 reports went from 71.5 to 141.4 and then up to 144.5 mg/dL on 2019-02-23, 2020-02-29, and 2021-03-06, showing a rising and worsening direction moving away from the reference range. [A-R08, A-R09, A-R10]
- Potassium over the last 3 reports went from 4.3 to 4.8 and then up to 4.9 mmol/L on 2019-02-23, 2020-02-29, and 2021-03-06, showing a rising direction. [A-R08, A-R09, A-R10]
- Serum Creatinine over the last 3 reports went from 1.2 to 1.2 and then up to 1.3 mg/dL on 2019-02-23, 2020-02-29, and 2021-03-06, with a mixed direction. [A-R08, A-R09, A-R10]
- Sodium over the last 3 reports went from 141.4 to 142.1 and then down to 141.1 mmol/L on 2019-02-23, 2020-02-29, and 2021-03-06, showing a stable direction. [A-R08, A-R09, A-R10]
- Total Cholesterol over the last 3 reports went from 169.4 to 233.2 and then down to 231.5 mg/dL on 2019-02-23, 2020-02-29, and 2021-03-06, with a mixed direction. [A-R08, A-R09, A-R10]
- Triglycerides over the last 3 reports went from 108.5 to 197.8 and then down to 193.8 mg/dL on 2019-02-23, 2020-02-29, and 2021-03-06, with a mixed direction. [A-R08, A-R09, A-R10]
- Urine Albumin/Creatinine Ratio over the last 3 reports went from 5.2 to 9.9 and then up to 11.5 mg/g on 2019-02-23, 2020-02-29, and 2021-03-06, showing a rising direction. [A-R08, A-R09, A-R10]
- eGFR over the last 3 reports went from 104.7 to 100.2 and then up to 131.1 mL/min/1.73m2 on 2019-02-23, 2020-02-29, and 2021-03-06, with a mixed direction. [A-R08, A-R09, A-R10]

4. MEDICATIONS AND ALLERGIES
- Ongoing medications include amLODIPine 2.5 MG Oral Tablet since 2010-01-02, 24 HR Metformin hydrochloride 500 MG Extended Release Oral Tablet since 2010-01-02, and Hydrochlorothiazide 25 MG Oral Tablet since 2010-02-01. [A-R02, A-R03, A-R04]
- Acetaminophen 21.7 MG/ML / Dextromethorphan Hydrobromide 1 MG/ML / doxylamine succinate 0.417 MG/ML Oral Solution was taken from 2017-11-17 to 2017-12-06 and has been stopped. [A-R06]
- No allergies are recorded in the supplied records.

5. RULE-BASED SCREENING (WHO CUT-OFFS)
- Blood-pressure screening is flagged based on WHO criteria of systolic >= 140 and/or diastolic >= 90 mmHg on two different days, with raised readings of 145/101 on 2021-03-06 and 194/100 on 2020-02-29. [A-R09, A-R10]
- Anaemia screening is normal, with haemoglobin at 15.6 g/dL, which is at or above 13 g/dL. [A-R09]

6. ML SCREENING ESTIMATES (NOT DIAGNOSES)
- The ML screening estimate for type 2 diabetes indicates low risk with a probability of 0.255 using Logistic Regression. [A-R02, A-R10]
- SHAP analysis indicates that age (51) and BMI (33.8) raised the risk most, while glucose (101.6) and diastolic BP (101) lowered the risk most. [A-R02, A-R10]
- The model was trained on 768 women of Pima heritage aged 21+ and is less reliable for other groups. [A-R02, A-R10]
- Because diabetes is already a documented diagnosis, this estimate of undiagnosed risk is not meaningful for this patient. [A-R02, A-R10]

7. MISSING OR UNVERIFIED INFORMATION
- ML screening estimate for chronic kidney disease was not calculated because it needs Blood Urea, Urine Albumin, and Urine Sugar.
- ML screening estimate for liver disease was not calculated because it needs Total Bilirubin, Direct Bilirubin, SGPT, SGOT, Alkaline Phosphatase, Total Protein, Albumin, and A/G Ratio.
- ML screening estimate for heart disease was not calculated because it needs Fasting Blood Sugar.

SOURCE REPORTS
- Source reports consist of visit records A-R01, A-R02, A-R03, A-R04, A-R05, A-R06, and A-R07, along with lab reports A-R08, A-R09, and A-R10. [A-R01, A-R02, A-R03, A-R04, A-R05, A-R06, A-R07, A-R08, A-R09, A-R10]

Generated from the supplied records only. ML results are screening estimates from small public datasets, not diagnoses. Clinical judgement is required.
```

## B-patient-en: patient B (kidney), patient summary, English

Shown: Gemini, after 1 retry. Grounding re-check: 20/20 sentences supported.

```text
ABOUT YOUR RECORDS
- Your records contain 12 source reports dated between 1995-08-13 and 2021-11-07. [B-R01, B-R12]

HEALTH CONDITIONS IN YOUR RECORDS
- Your records list active conditions including diabetes, hypertriglyceridemia, metabolic syndrome X, hypertension, diabetic retinopathy associated with type II diabetes mellitus, nonproliferative diabetic retinopathy due to type 2 diabetes mellitus, neuropathy due to type 2 diabetes mellitus, chronic kidney disease stage 1, and diabetic renal disease. [B-R01, B-R02, B-R03, B-R04, B-R05, B-R06]

TEST RESULTS TO LOOK AT
- For creatinine (a kidney test), the latest value on 2021-11-07 was 2.3 mg/dL, which is above the usual range of 0.6-1.2 mg/dL. [B-R12]
- Creatinine (a kidney test) over the last 3 reports between 2021-09-05 and 2021-11-07 went up from 1.7 to 2.2 and then went up to 2.3 mg/dL. [B-R10, B-R11, B-R12]
- For eGFR (how well the kidneys filter blood), the latest value on 2021-11-07 was 32.8 mL/min/1.73m2, which is below the usual range of above 60 mL/min/1.73m2. [B-R12]
- eGFR (how well the kidneys filter blood) over the last 3 reports between 2021-09-05 and 2021-11-07 went down from 43.5 to 34.5 and then went down to 32.8 mL/min/1.73m2. [B-R10, B-R11, B-R12]
- For LDL cholesterol (often called 'bad' cholesterol), the latest value on 2021-11-07 was 140.7 mg/dL, which is above the usual range of below 100 mg/dL. [B-R12]
- LDL cholesterol (often called 'bad' cholesterol) over the last 3 reports between 2021-09-05 and 2021-11-07 went up from 120 to 122.1 and then went up to 140.7 mg/dL. [B-R10, B-R11, B-R12]
- For total cholesterol, the latest value on 2021-11-07 was 227.6 mg/dL, which is above the usual range of below 200 mg/dL. [B-R12]
- Total cholesterol over the last 3 reports between 2021-09-05 and 2021-11-07 went up from 208.8 to 209 and then went up to 227.6 mg/dL. [B-R10, B-R11, B-R12]
- For blood sugar (glucose), the latest value on 2021-11-07 was 112.3 mg/dL, which is above the usual range of 70-99 mg/dL. [B-R12]
- Blood sugar (glucose) over the last 3 reports between 2021-09-05 and 2021-11-07 went up from 104.8 to 107.4 and then went up to 112.3 mg/dL. [B-R10, B-R11, B-R12]
- For triglycerides (a type of blood fat), the latest value on 2021-11-07 was 157.5 mg/dL, which is above the usual range of below 150 mg/dL. [B-R12]
- Triglycerides (a type of blood fat) over the last 3 reports between 2021-09-05 and 2021-11-07 went up from 171.1 to 178.9 and then went down to 157.5 mg/dL. [B-R10, B-R11, B-R12]
- All other test results did not raise an alert. [B-R08, B-R12]

BLOOD PRESSURE AND HAEMOGLOBIN
- Blood-pressure screening was normal with a latest reading of 132/86 on 2021-11-07, which is below 140/90. [B-R11, B-R12]
- Anaemia screening was normal, and haemoglobin of 13.6 g/dL is at or above 12 g/dL. [B-R08]

YOUR MEDICINES AND ALLERGIES
- Your ongoing medicines are lisinopril 10 MG Oral Tablet, Hydrochlorothiazide 25 MG Oral Tablet, and insulin human isophane 70 UNT/ML / Regular Insulin Human 30 UNT/ML Injectable Suspension [Humulin]. [B-R02, B-R07]
- No allergies are recorded in the supplied records.

POINTS TO DISCUSS WITH YOUR DOCTOR
- You can talk with your doctor about your kidney health test results, your cholesterol levels, and your blood sugar readings. [B-R12]

This summary only repeats what is in your records. It is not a diagnosis. Please talk to your doctor before changing any medicine.
```

## B-patient-hi: patient B (kidney), patient summary, Hindi

Shown: Gemini, first try. Grounding re-check: 16/16 sentences supported.

```text
आपके रिकॉर्ड
- आपके रिकॉर्ड 1995-08-13 से 2021-11-07 तक के 12 सोर्स रिपोर्ट (4 लैब रिपोर्ट सहित) पर आधारित हैं। [B-R01, B-R12]

रिकॉर्ड में दर्ज बीमारियाँ
- आपके रिकॉर्ड में Diabetes (1995-08-13 से दर्ज), Hypertriglyceridemia (1998-08-16 से दर्ज), Metabolic syndrome X (1998-08-16 से दर्ज), Hypertension (1998-08-16 से दर्ज), Diabetic retinopathy associated with type II diabetes mellitus (1999-08-22 से दर्ज), Nonproliferative diabetic retinopathy due to type 2 diabetes mellitus (2002-09-08 से दर्ज), Neuropathy due to type 2 diabetes mellitus (2004-09-19 से दर्ज), Chronic kidney disease stage 1 (2011-05-29 से दर्ज), और Diabetic renal disease (2011-05-29 से दर्ज) दर्ज है। [B-R01, B-R02, B-R03, B-R04, B-R05, B-R06]

ध्यान देने वाली जांचें
- क्रिएटिनिन (किडनी की जांच) 2021-11-07 को 2.3 mg/dL था जो 0.6-1.2 mg/dL की सामान्य सीमा से ज़्यादा है, और यह 2021-09-05 से 2021-11-07 के बीच 1.7 से बढ़कर 2.2 और फिर 2.3 mg/dL हो गया है। [B-R10, B-R11, B-R12]
- eGFR (किडनी खून को कितनी अच्छी तरह साफ़ करती है) 2021-11-07 को 32.8 mL/min/1.73m2 था जो 60 mL/min/1.73m2 से ज़्यादा की सामान्य सीमा से कम है, और यह 2021-09-05 से 2021-11-07 के बीच 43.5 से घटकर 34.5 और फिर 32.8 mL/min/1.73m2 हो गया है। [B-R10, B-R11, B-R12]
- LDL कोलेस्ट्रॉल ('खराब' कोलेस्ट्रॉल) 2021-11-07 को 140.7 mg/dL था जो 100 mg/dL से कम की सामान्य सीमा से ज़्यादा है, और यह 2021-09-05 से 2021-11-07 के बीच 120 से बढ़कर 122.1 और फिर 140.7 mg/dL हो गया है। [B-R10, B-R11, B-R12]
- टोटल कोलेस्ट्रॉल 2021-11-07 को 227.6 mg/dL था जो 200 mg/dL से कम की सामान्य सीमा से ज़्यादा है, और यह 2021-09-05 से 2021-11-07 के बीच 208.8 से बढ़कर 209 और फिर 227.6 mg/dL हो गया है। [B-R10, B-R11, B-R12]
- ब्लड शुगर (ग्लूकोज़) 2021-11-07 को 112.3 mg/dL था जो 70-99 mg/dL की सामान्य सीमा से ज़्यादा है, और यह 2021-09-05 से 2021-11-07 के बीच 104.8 से बढ़कर 107.4 और फिर 112.3 mg/dL हो गया है। [B-R10, B-R11, B-R12]
- ट्राइग्लिसराइड (खून में एक तरह की चर्बी) 2021-11-07 को 157.5 mg/dL था जो 150 mg/dL से कम की सामान्य सीमा से ज़्यादा है, और यह 2021-09-05 से 2021-11-07 के बीच 171.1 से बढ़कर 178.9 और फिर घटकर 157.5 mg/dL हो गया है। [B-R10, B-R11, B-R12]
- अन्य सभी परिणाम सामान्य सीमा के भीतर रहे और उनसे कोई चिंता नहीं हुई। [B-R08, B-R10, B-R11, B-R12]

ब्लड प्रेशर और हीमोग्लोबिन
- नवीनतम ब्लड प्रेशर 132/86 है जो 140/90 से कम है। [B-R11, B-R12]
- हीमोग्लोबिन 13.6 g/dL है जो 12 g/dL या उससे ज़्यादा है। [B-R08]

आपकी दवाइयाँ और एलर्जी
- आपके रिकॉर्ड में lisinopril 10 MG Oral Tablet (1998-08-16 से लगातार), Hydrochlorothiazide 25 MG Oral Tablet (1998-08-16 से लगातार), और insulin human isophane 70 UNT/ML / Regular Insulin Human 30 UNT/ML Injectable Suspension [Humulin] (2011-08-28 से लगातार) दवाइयाँ दर्ज हैं। [B-R02, B-R07]
- दिए गए रिकॉर्ड में कोई एलर्जी दर्ज नहीं है।

डॉक्टर से पूछने वाली बातें
- आप अपनी किडनी की जांच (क्रिएटिनिन और eGFR) के परिणामों के बारे में डॉक्टर से बात कर सकती हैं। [B-R12]
- आप अपने कोलेस्ट्रॉल और ट्राइग्लिसराइड के स्तर पर चर्चा कर सकती हैं। [B-R12]
- आप ब्लड शुगर के स्तर और अपने खान-पान के बारे में भी डॉक्टर से पूछ सकती हैं। [B-R12]

यह सारांश सिर्फ़ आपके रिकॉर्ड में लिखी बातों को दोहराता है। यह कोई निदान (डायग्नोसिस) नहीं है। कोई भी दवा बदलने से पहले अपने डॉक्टर से बात करें।
```

## B-doctor-en: patient B (kidney), doctor summary, English

Shown: Gemini, first try. Grounding re-check: 30/30 sentences supported.

```text
PATIENT AND RECORDS
- The patient is a 57-year-old female, and the records contain 12 source reports including 4 lab reports dated from 1995-08-13 to 2021-11-07. [B-R01, B-R12]

1. DOCUMENTED HISTORY
- Documented diagnoses include diabetes active since 1995-08-13, hypertriglyceridemia, metabolic syndrome X, and hypertension active since 1998-08-16. [B-R01, B-R02]
- Documented diagnoses also include diabetic retinopathy associated with type II diabetes mellitus since 1999-08-22, nonproliferative diabetic retinopathy due to type 2 diabetes mellitus since 2002-09-08, and neuropathy due to type 2 diabetes mellitus since 2004-09-19. [B-R03, B-R04, B-R05]
- Additional documented diagnoses include chronic kidney disease stage 1 and diabetic renal disease since 2011-05-29. [B-R06]

2. LABORATORY OBSERVATIONS (LATEST VALUES)
- Latest Blood Urea Nitrogen is 20 mg/dL on 2021-11-07 with a reference range of 7-20 mg/dL, which is close to the upper limit. [B-R12]
- Latest Glucose is 112.3 mg/dL on 2021-11-07 with a reference range of 70-99 mg/dL, being above the reference range. [B-R12]
- Latest LDL Cholesterol is 140.7 mg/dL on 2021-11-07 with a reference range below 100 mg/dL, above the reference range. [B-R12]
- Latest Serum Creatinine is 2.3 mg/dL on 2021-11-07 with a reference range of 0.6-1.2 mg/dL, above the reference range. [B-R12]
- Latest Total Cholesterol is 227.6 mg/dL on 2021-11-07 with a reference range below 200 mg/dL, above the reference range. [B-R12]
- Latest Triglycerides is 157.5 mg/dL on 2021-11-07 with a reference range below 150 mg/dL, above the reference range. [B-R12]
- Latest eGFR is 32.8 mL/min/1.73m2 on 2021-11-07 with a reference range above 60 mL/min/1.73m2, below the reference range. [B-R12]
- Synthea gives no reference ranges, and typical adult ranges were added for this demonstration.

3. CHANGES OVER TIME
- Blood Urea Nitrogen over the last 3 reports went 18.2 -> 18.9 -> 20 mg/dL on 2021-09-05, 2021-10-10, and 2021-11-07, with a rising and worsening direction. [B-R10, B-R11, B-R12]
- Glucose over the last 3 reports went 104.8 -> 107.4 -> 112.3 mg/dL on 2021-09-05, 2021-10-10, and 2021-11-07, with a rising and worsening direction. [B-R10, B-R11, B-R12]
- LDL Cholesterol over the last 3 reports went 120 -> 122.1 -> 140.7 mg/dL on 2021-09-05, 2021-10-10, and 2021-11-07, with a rising and worsening direction. [B-R10, B-R11, B-R12]
- Serum Creatinine over the last 3 reports went 1.7 -> 2.2 -> 2.3 mg/dL on 2021-09-05, 2021-10-10, and 2021-11-07, with a rising and worsening direction. [B-R10, B-R11, B-R12]
- Total Cholesterol over the last 3 reports went 208.8 -> 209 -> 227.6 mg/dL on 2021-09-05, 2021-10-10, and 2021-11-07, with a rising and worsening direction. [B-R10, B-R11, B-R12]
- eGFR over the last 3 reports went 43.5 -> 34.5 -> 32.8 mL/min/1.73m2 on 2021-09-05, 2021-10-10, and 2021-11-07, with a falling and worsening direction. [B-R10, B-R11, B-R12]

4. MEDICATIONS AND ALLERGIES
- Medications include lisinopril 10 MG Oral Tablet and Hydrochlorothiazide 25 MG Oral Tablet ongoing since 1998-08-16, and insulin human isophane 70 UNT/ML / Regular Insulin Human 30 UNT/ML Injectable Suspension [Humulin] ongoing since 2011-08-28. [B-R02, B-R07]
- No allergies are recorded in the supplied records.

5. RULE-BASED SCREENING (WHO CUT-OFFS)
- Blood-pressure screening is normal with the latest reading of 132/86 on 2021-11-07 being below 140/90. [B-R11, B-R12]
- Anaemia screening is normal with haemoglobin of 13.6 g/dL being at or above 12 g/dL. [B-R08]

6. ML SCREENING ESTIMATES (NOT DIAGNOSES)
- ML screening estimate for type 2 diabetes indicates low risk with a probability of 0.26 using Logistic Regression. [B-R01, B-R03, B-R04, B-R05, B-R12]
- SHAP analysis indicates age raised the risk most, while BMI and glucose lowered the risk most. [B-R01, B-R03, B-R04, B-R05, B-R12]
- The model is trained on 768 women of Pima heritage aged 21+ and is less reliable for other groups. [B-R01, B-R03, B-R04, B-R05, B-R12]
- Diabetes, diabetic retinopathy associated with type II diabetes mellitus, nonproliferative diabetic retinopathy due to type 2 diabetes mellitus, and neuropathy due to type 2 diabetes mellitus are already documented diagnoses, so this estimate of undiagnosed risk is not meaningful for this patient. [B-R01, B-R03, B-R04, B-R05, B-R12]

7. MISSING OR UNVERIFIED INFORMATION
- ML screening estimate for chronic kidney disease was not calculated because it needs Blood Urea, Urine Albumin, and Urine Sugar.
- ML screening estimate for liver disease was not calculated because it needs Total Bilirubin, Direct Bilirubin, SGPT, SGOT, Alkaline Phosphatase, Total Protein, Albumin, and A/G Ratio.
- ML screening estimate for heart disease was not calculated because it needs Fasting Blood Sugar.

SOURCE REPORTS
- Source reports include B-R01, B-R02, B-R03, B-R04, B-R05, B-R06, B-R07, B-R08, B-R09, B-R10, B-R11, and B-R12. [B-R01, B-R02, B-R03, B-R04, B-R05, B-R06, B-R07, B-R08, B-R09, B-R10, B-R11, B-R12]

Generated from the supplied records only. ML results are screening estimates from small public datasets, not diagnoses. Clinical judgement is required.
```

## C-patient-en: patient C (liver), patient summary, English

Shown: Gemini, first try. Grounding re-check: 19/19 sentences supported.

```text
ABOUT YOUR RECORDS
- Your records contain 15 source reports including 6 lab reports dated between 1952-04-22 and 2021-06-11. [C-R01, C-R15]

HEALTH CONDITIONS IN YOUR RECORDS
- Your records list ongoing conditions including diabetes, hypertriglyceridemia, metabolic syndrome X, anaemia, diabetic retinopathy associated with type II diabetes mellitus, neuropathy due to type 2 diabetes mellitus, nonproliferative diabetic retinopathy due to type 2 diabetes mellitus, hyperlipidemia, and macular edema and retinopathy due to type 2 diabetes mellitus. [C-R02, C-R03, C-R04, C-R05, C-R06, C-R08]

TEST RESULTS TO LOOK AT
- For LDL cholesterol (often called 'bad' cholesterol), your latest result was 153 mg/dL on 2021-06-11, which is above the usual range of below 100 mg/dL. [C-R15]
- Over the last 3 reports between 2020-06-05 and 2021-06-11, LDL cholesterol (often called 'bad' cholesterol) went from 128.5 mg/dL to 126.3 mg/dL and then 153 mg/dL. [C-R13, C-R14, C-R15]
- For SGPT (a liver enzyme), your latest result was 59.6 U/L on 2021-04-15, which is above the usual range of 7-40 U/L. [C-R14]
- Over the last 3 reports between 2019-04-16 and 2021-04-15, SGPT (a liver enzyme) went from 24.4 U/L to 34.7 U/L and then 59.6 U/L. [C-R09, C-R12, C-R14]
- For triglycerides (a type of blood fat), your latest result was 196.5 mg/dL on 2021-06-11, which is above the usual range of below 150 mg/dL. [C-R15]
- Over the last 3 reports between 2020-06-05 and 2021-06-11, triglycerides (a type of blood fat) went from 187.6 mg/dL to 131.4 mg/dL and then 196.5 mg/dL. [C-R13, C-R14, C-R15]
- For HbA1c (average blood sugar over the last few months), your latest result was 7 % on 2021-06-11, which is above the usual range of 4-5.6 %. [C-R15]
- Over the last 3 reports between 2019-11-08 and 2021-06-11, HbA1c (average blood sugar over the last few months) stayed steady at 7 %, 7 %, and 7 %. [C-R11, C-R13, C-R15]
- For total cholesterol, your latest result was 237.5 mg/dL on 2021-06-11, which is above the usual range of below 200 mg/dL. [C-R15]
- Over the last 3 reports between 2020-06-05 and 2021-06-11, total cholesterol went from 213.7 mg/dL to 173.4 mg/dL and then 237.5 mg/dL. [C-R13, C-R14, C-R15]
- For blood sugar (glucose), your latest result was 100.2 mg/dL on 2021-06-11, which is above the usual range of 70-99 mg/dL. [C-R15]
- Over the last 3 reports between 2020-06-05 and 2021-06-11, blood sugar (glucose) went from 105.7 mg/dL to 109.1 mg/dL and then 100.2 mg/dL. [C-R13, C-R14, C-R15]
- The rest of your test results did not raise an alert. [C-R14, C-R15]

BLOOD PRESSURE AND HAEMOGLOBIN
- Your latest blood pressure reading was 110/84 on 2021-06-11. [C-R13, C-R15]
- Your latest haemoglobin was 15.7 g/dL on 2021-06-11. [C-R15]

YOUR MEDICINES AND ALLERGIES
- Your ongoing medicines are Simvastatin 10 MG Oral Tablet, 120 ACTUAT Fluticasone propionate 0.044 MG/ACTUAT Metered Dose Inhaler, and NDA020503 200 ACTUAT Albuterol 0.09 MG/ACTUAT Metered Dose Inhaler, and no allergies are recorded in the supplied records. [C-R01, C-R07]

POINTS TO DISCUSS WITH YOUR DOCTOR
- You can talk with your doctor about your cholesterol levels, blood sugar trends, and ongoing management for your diabetes and other conditions. [C-R02, C-R15]

This summary only repeats what is in your records. It is not a diagnosis. Please talk to your doctor before changing any medicine.
```

## C-patient-hi: patient C (liver), patient summary, Hindi

Shown: Gemini, first try. Grounding re-check: 17/17 sentences supported.

```text
आपके रिकॉर्ड
- यह सारांश एक 71-वर्षीय पुरुष मरीज के लिए है, जिनके रिकॉर्ड में 1952-04-22 से 2021-06-11 के बीच की 15 स्रोत रिपोर्ट (6 लैब रिपोर्ट) शामिल हैं। [C-R01, C-R15]

रिकॉर्ड में दर्ज बीमारियाँ
- आपके रिकॉर्ड में Diabetes (1981-10-30 से दर्ज), Hypertriglyceridemia (1982-11-05 से दर्ज), Metabolic syndrome X (1982-11-05 से दर्ज), Anemia (1982-11-05 से दर्ज), Diabetic retinopathy associated with type II diabetes mellitus (1989-12-15 से दर्ज), Neuropathy due to type 2 diabetes mellitus (1989-12-15 से दर्ज), Nonproliferative diabetic retinopathy due to type 2 diabetes mellitus (2004-03-05 से दर्ज), Hyperlipidemia (2008-03-28 से दर्ज), और Macular edema and retinopathy due to type 2 diabetes mellitus (2015-05-08 से दर्ज) दर्ज है। [C-R02, C-R03, C-R04, C-R05, C-R06, C-R08]
- इसके अलावा आपके रिकॉर्ड में Simvastatin 10 MG Oral Tablet (2008-04-18 से जारी), 120 ACTUAT Fluticasone propionate 0.044 MG/ACTUAT Metered Dose Inhaler (1952-04-22 से जारी), और NDA020503 200 ACTUAT Albuterol 0.09 MG/ACTUAT Metered Dose Inhaler (1952-04-22 से जारी) दवाइयाँ दर्ज हैं। [C-R01, C-R07]
- दिए गए रिकॉर्ड में कोई एलर्जी दर्ज नहीं है।

ध्यान देने वाली जांचें
- LDL कोलेस्ट्रॉल ('खराब' कोलेस्ट्रॉल): 11-06-2021 को नवीनतम मान 153 mg/dL था, जो सामान्य सीमा (100 mg/dL से कम) से ज़्यादा है; पिछली 3 रिपोर्टों (05-06-2020, 15-04-2021, और 11-06-2021) में यह मान 128.5 से 126.3 और फिर 153 mg/dL हो गया। [C-R13, C-R14, C-R15]
- SGPT (लिवर एंज़ाइम): 15-04-2021 को नवीनतम मान 59.6 U/L था, जो सामान्य सीमा (7-40 U/L) से ज़्यादा है; पिछली 3 रिपोर्टों (16-04-2019, 15-04-2020, और 15-04-2021) में यह मान 24.4 से 34.7 और फिर 59.6 U/L हो गया। [C-R09, C-R12, C-R14]
- ट्राइग्लिसराइड (खून में एक तरह की चर्बी): 11-06-2021 को नवीनतम मान 196.5 mg/dL था, जो सामान्य सीमा (150 mg/dL से कम) से ज़्यादा है; पिछली 3 रिपोर्टों (05-06-2020, 15-04-2021, और 11-06-2021) में यह मान 187.6 से 131.4 और फिर 196.5 mg/dL हो गया। [C-R13, C-R14, C-R15]
- HbA1c (पिछले कुछ महीनों की औसत ब्लड शुगर): 11-06-2021 को नवीनतम मान 7 % था, जो सामान्य सीमा (4-5.6 %) से ज़्यादा है; पिछली 3 रिपोर्टों (08-11-2019, 05-06-2020, और 11-06-2021) में यह मान 7 से 7 और फिर 7 % रहा। [C-R11, C-R13, C-R15]
- टोटल कोलेस्ट्रॉल: 11-06-2021 को नवीनतम मान 237.5 mg/dL था, जो सामान्य सीमा (200 mg/dL से कम) से ज़्यादा है; पिछली 3 रिपोर्टों (05-06-2020, 15-04-2021, और 11-06-2021) में यह मान 213.7 से 173.4 और फिर 237.5 mg/dL हो गया। [C-R13, C-R14, C-R15]
- ब्लड शुगर (ग्लूकोज़): 11-06-2021 को नवीनतम मान 100.2 mg/dL था, जो सामान्य सीमा (70-99 mg/dL) से ज़्यादा है; पिछली 3 रिपोर्टों (05-06-2020, 15-04-2021, और 11-06-2021) में यह मान 105.7 से 109.1 और फिर 100.2 mg/dL हो गया। [C-R13, C-R14, C-R15]
- अन्य सभी जांचों के परिणाम सामान्य सीमा के भीतर रहे और उनसे कोई चेतावनी नहीं मिली। [C-R14, C-R15]

ब्लड प्रेशर और हीमोग्लोबिन
- ब्लड प्रेशर की जांच सामान्य है, जिसमें 11-06-2021 को ली गई नवीनतम रीडिंग 110/84 है जो 140/90 से कम है। [C-R13, C-R15]
- एनीमिया की जांच भी सामान्य है, जिसमें हीमोग्लोबिन 15.7 g/dL है जो 13 g/dL या उससे ज़्यादा है। [C-R15]

आपकी दवाइयाँ और एलर्जी
- आपके रिकॉर्ड में Simvastatin 10 MG Oral Tablet, Fluticasone propionate, और Albuterol दवाइयाँ दर्ज हैं, और कोई एलर्जी दर्ज नहीं है। [C-R01, C-R07]

डॉक्टर से पूछने वाली बातें
- आप अपने डॉक्टर से अपने कोलेस्ट्रॉल और ट्राइग्लिसराइड के स्तर को बेहतर बनाने के उपायों के बारे में बात कर सकते हैं। [C-R15]
- आप अपने डॉक्टर से अपनी ब्लड शुगर और HbA1c के स्तर के बारे में भी चर्चा कर सकते हैं। [C-R15]
- आप अपने डॉक्टर से अपने लिवर की जांच (SGPT) के परिणामों पर भी बातचीत कर सकते हैं। [C-R14]

यह सारांश सिर्फ़ आपके रिकॉर्ड में लिखी बातों को दोहराता है। यह कोई निदान (डायग्नोसिस) नहीं है। कोई भी दवा बदलने से पहले अपने डॉक्टर से बात करें।
```

## C-doctor-en: patient C (liver), doctor summary, English

Shown: Gemini, first try. Grounding re-check: 57/57 sentences supported.

```text
PATIENT AND RECORDS
- The patient is a 71-year-old male, and the records contain 15 source reports (6 lab reports) dated 1952-04-22 to 2021-06-11. [C-R01, C-R15]

1. DOCUMENTED HISTORY
- Documented diagnoses include Diabetes (active, recorded since 1981-10-30), Hypertriglyceridemia (active, recorded since 1982-11-05), Metabolic syndrome X (active, recorded since 1982-11-05), and Anemia (active, recorded since 1982-11-05). [C-R02, C-R03]
- Documented diagnoses also include Diabetic retinopathy associated with type II diabetes mellitus (active, recorded since 1989-12-15) and Neuropathy due to type 2 diabetes mellitus (active, recorded since 1989-12-15). [C-R04]
- Nonproliferative diabetic retinopathy due to type 2 diabetes mellitus is documented as active, recorded since 2004-03-05. [C-R05]
- Hyperlipidemia is documented as active, recorded since 2008-03-28. [C-R06]
- Macular edema and retinopathy due to type 2 diabetes mellitus is documented as active, recorded since 2015-05-08. [C-R08]

2. LABORATORY OBSERVATIONS (LATEST VALUES)
- Latest Albumin was 4.8 g/dL on 2021-04-15 with a reference range of 3.5-5 g/dL, within the reference range. [C-R14]
- Latest Alkaline Phosphatase was 104.3 U/L on 2021-04-15 with a reference range of 44-147 U/L, within the reference range. [C-R14]
- Latest Blood Urea Nitrogen was 17.1 mg/dL on 2021-06-11 with a reference range of 7-20 mg/dL, within the reference range. [C-R15]
- Latest Glucose was 100.2 mg/dL on 2021-06-11 with a reference range of 70-99 mg/dL, above the reference range. [C-R15]
- Latest HDL Cholesterol was 45.2 mg/dL on 2021-06-11 with a reference above 40 mg/dL, within the reference range. [C-R15]
- Latest HbA1c was 7 % on 2021-06-11 with a reference range of 4-5.6 %, above the reference range. [C-R15]
- Latest Hemoglobin was 15.7 g/dL on 2021-06-11 with a reference range of 13.5-17.5 g/dL, within the reference range. [C-R15]
- Latest LDL Cholesterol was 153 mg/dL on 2021-06-11 with a reference below 100 mg/dL, above the reference range. [C-R15]
- Latest Potassium was 4.3 mmol/L on 2021-06-11 with a reference range of 3.5-5.1 mmol/L, within the reference range. [C-R15]
- Latest SGOT was 36.3 U/L on 2021-04-15 with a reference range of 8-40 U/L, within the reference range. [C-R14]
- Latest SGPT was 59.6 U/L on 2021-04-15 with a reference range of 7-40 U/L, above the reference range. [C-R14]
- Latest Serum Creatinine was 0.9 mg/dL on 2021-06-11 with a reference range of 0.6-1.2 mg/dL, within the reference range. [C-R15]
- Latest Sodium was 139.2 mmol/L on 2021-06-11 with a reference range of 135-145 mmol/L, within the reference range. [C-R15]
- Latest Total Bilirubin was 0.3 mg/dL on 2021-04-15 with a reference range of 0.2-1.2 mg/dL, close to the lower limit. [C-R14]
- Latest Total Cholesterol was 237.5 mg/dL on 2021-06-11 with a reference below 200 mg/dL, above the reference range. [C-R15]
- Latest Total Protein was 7.09 g/dL on 2021-04-15 with a reference range of 6-8.3 g/dL, within the reference range. [C-R14]
- Latest Triglycerides was 196.5 mg/dL on 2021-06-11 with a reference below 150 mg/dL, above the reference range. [C-R15]
- Latest Urine Albumin/Creatinine Ratio was 0.6 mg/g on 2021-06-11 with a reference below 30 mg/g, within the reference range. [C-R15]
- Latest eGFR was 126.2 mL/min/1.73m2 on 2021-06-11 with a reference above 60 mL/min/1.73m2, within the reference range. [C-R15]
- Synthea gives no reference ranges; typical adult ranges were added for this demonstration.
- 5 Total Protein value(s) were in g/L although labelled g/dL in Synthea; they were divided by 10.

3. CHANGES OVER TIME
- Albumin over the last 3 reports was 4.9 -> 3.6 -> 4.8 g/dL (2019-04-16, 2020-04-15, 2021-04-15) with a mixed direction. [C-R09, C-R12, C-R14]
- Alkaline Phosphatase over the last 3 reports was 95.6 -> 88.7 -> 104.3 U/L (2019-04-16, 2020-04-15, 2021-04-15) with a mixed direction. [C-R09, C-R12, C-R14]
- Blood Urea Nitrogen over the last 3 reports was 17.5 -> 9.4 -> 17.1 mg/dL (2020-06-05, 2021-04-15, 2021-06-11) with a mixed direction. [C-R13, C-R14, C-R15]
- Glucose over the last 3 reports was 105.7 -> 109.1 -> 100.2 mg/dL (2020-06-05, 2021-04-15, 2021-06-11) with a mixed direction. [C-R13, C-R14, C-R15]
- HDL Cholesterol over the last 3 reports was 47.7 -> 34.5 -> 45.2 mg/dL (2020-06-05, 2021-04-15, 2021-06-11) with a mixed direction. [C-R13, C-R14, C-R15]
- HbA1c over the last 3 reports was 7 -> 7 -> 7 % (2019-11-08, 2020-06-05, 2021-06-11) with a stable direction. [C-R11, C-R13, C-R15]
- LDL Cholesterol over the last 3 reports was 128.5 -> 126.3 -> 153 mg/dL (2020-06-05, 2021-04-15, 2021-06-11) with a mixed direction. [C-R13, C-R14, C-R15]
- Potassium over the last 3 reports was 4 -> 5 -> 4.3 mmol/L (2020-06-05, 2021-04-15, 2021-06-11) with a mixed direction. [C-R13, C-R14, C-R15]
- SGOT over the last 3 reports was 26.4 -> 12.1 -> 36.3 U/L (2019-04-16, 2020-04-15, 2021-04-15) with a mixed direction. [C-R09, C-R12, C-R14]
- SGPT over the last 3 reports was 24.4 -> 34.7 -> 59.6 U/L (2019-04-16, 2020-04-15, 2021-04-15) with a rising, worsening direction (moving away from the reference range). [C-R09, C-R12, C-R14]
- Serum Creatinine over the last 3 reports was 0.9 -> 2.6 -> 0.9 mg/dL (2020-06-05, 2021-04-15, 2021-06-11) with a mixed direction. [C-R13, C-R14, C-R15]
- Sodium over the last 3 reports was 136.5 -> 142.2 -> 139.2 mmol/L (2020-06-05, 2021-04-15, 2021-06-11) with a stable direction. [C-R13, C-R14, C-R15]
- Total Bilirubin over the last 3 reports was 0.6 -> 0.3 -> 0.3 mg/dL (2019-04-16, 2020-04-15, 2021-04-15) with a mixed direction. [C-R09, C-R12, C-R14]
- Total Cholesterol over the last 3 reports was 213.7 -> 173.4 -> 237.5 mg/dL (2020-06-05, 2021-04-15, 2021-06-11) with a mixed direction. [C-R13, C-R14, C-R15]
- Total Protein over the last 3 reports was 6.16 -> 6.19 -> 7.09 g/dL (2019-04-16, 2020-04-15, 2021-04-15) with a rising direction. [C-R09, C-R12, C-R14]
- Triglycerides over the last 3 reports was 187.6 -> 131.4 -> 196.5 mg/dL (2020-06-05, 2021-04-15, 2021-06-11) with a mixed direction. [C-R13, C-R14, C-R15]
- Urine Albumin/Creatinine Ratio over the last 3 reports was 1.4 -> 4.8 -> 0.6 mg/g (2019-11-08, 2020-06-05, 2021-06-11) with a mixed direction. [C-R11, C-R13, C-R15]
- eGFR over the last 3 reports was 105.7 -> 70.9 -> 126.2 mL/min/1.73m2 (2020-06-05, 2021-04-15, 2021-06-11) with a mixed direction. [C-R13, C-R14, C-R15]

4. MEDICATIONS AND ALLERGIES
- Ongoing medications include Simvastatin 10 MG Oral Tablet ongoing since 2008-04-18, 120 ACTUAT Fluticasone propionate 0.044 MG/ACTUAT Metered Dose Inhaler ongoing since 1952-04-22, and NDA020503 200 ACTUAT Albuterol 0.09 MG/ACTUAT Metered Dose Inhaler ongoing since 1952-04-22. [C-R01, C-R07]
- No allergies are recorded in the supplied records.

5. RULE-BASED SCREENING (WHO CUT-OFFS)
- Blood-pressure screening is normal, with the latest reading of 110/84 on 2021-06-11 falling below 140/90. [C-R13, C-R15]
- Anaemia screening is normal, with a haemoglobin of 15.7 g/dL at or above 13 g/dL. [C-R15]

6. ML SCREENING ESTIMATES (NOT DIAGNOSES)
- The ML screening estimate for type 2 diabetes shows Low risk with a probability of 0.242 using Logistic Regression. [C-R02, C-R04, C-R05, C-R08, C-R15]
- SHAP analysis indicates Age (71) raised the risk most, while Glucose (100.2) and BMI (27.8) lowered the risk most. [C-R02, C-R04, C-R05, C-R08, C-R15]
- The model was trained on 768 women of Pima heritage aged 21+, making it less reliable for other groups. [C-R02, C-R04, C-R05, C-R08, C-R15]
- Because Diabetes, Diabetic retinopathy associated with type II diabetes mellitus, Neuropathy due to type 2 diabetes mellitus, Nonproliferative diabetic retinopathy due to type 2 diabetes mellitus, and Macular edema and retinopathy due to type 2 diabetes mellitus are already documented diagnoses, this estimate of undiagnosed risk is not meaningful for this patient. [C-R02, C-R04, C-R05, C-R08, C-R15]

7. MISSING OR UNVERIFIED INFORMATION
- ML screening estimate for chronic kidney disease was not calculated because it needs Blood Urea, Urine Albumin, and Urine Sugar.
- ML screening estimate for liver disease was not calculated because it needs Direct Bilirubin and A/G Ratio.
- ML screening estimate for heart disease was not calculated because it needs Fasting Blood Sugar.

SOURCE REPORTS
- Source reports comprise visit records and lab reports C-R01 to C-R15. [C-R01, C-R02, C-R03, C-R04, C-R05, C-R06, C-R07, C-R08, C-R09, C-R10, C-R11, C-R12, C-R13, C-R14, C-R15]

Generated from the supplied records only. ML results are screening estimates from small public datasets, not diagnoses. Clinical judgement is required.
```
