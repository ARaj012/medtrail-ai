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

Shown: Gemini, after 1 retry. Grounding re-check: 20/20 sentences supported.

```text
ABOUT YOUR RECORDS
- The patient is a 51-year-old male, and the records contain 10 source reports dated 1990-11-03 to 2021-03-06. [A-R01, A-R10]

HEALTH CONDITIONS IN YOUR RECORDS
- Your records list the following ongoing conditions: chronic sinusitis, diabetes, anemia, hypertension, hyperglycemia, hypertriglyceridemia, metabolic syndrome X, and prediabetes. [A-R01, A-R02, A-R03, A-R05, A-R07]

TEST RESULTS TO LOOK AT
- For LDL cholesterol (often called 'bad' cholesterol), the latest value was 144.5 mg/dL on 2021-03-06 (usual range below 100 mg/dL), which is above the usual range. [A-R10]
- LDL cholesterol changed between Feb 2019 and Mar 2021 as follows: went up from 71.5 to 141.4 and then 144.5 mg/dL. [A-R08, A-R09, A-R10]
- For HbA1c (average blood sugar over the last few months), the latest value was 7 % on 2021-03-06 (usual range 4-5.6 %), which is above the usual range. [A-R10]
- HbA1c changed between Feb 2019 and Mar 2021 as follows: went up from 6.5 to 6.8 and then 7 %. [A-R08, A-R09, A-R10]
- For triglycerides (a type of blood fat), the latest value was 193.8 mg/dL on 2021-03-06 (usual range below 150 mg/dL), which is above the usual range. [A-R10]
- Triglycerides changed between Feb 2019 and Mar 2021 as follows: went up from 108.5 to 197.8 and then 193.8 mg/dL. [A-R08, A-R09, A-R10]
- For total cholesterol, the latest value was 231.5 mg/dL on 2021-03-06 (usual range below 200 mg/dL), which is above the usual range. [A-R10]
- Total cholesterol changed between Feb 2019 and Mar 2021 as follows: went up from 169.4 to 233.2 and then 231.5 mg/dL. [A-R08, A-R09, A-R10]
- For creatinine (a kidney test), the latest value was 1.3 mg/dL on 2021-03-06 (usual range 0.6-1.2 mg/dL), which is above the usual range. [A-R10]
- Creatinine changed between Feb 2019 and Mar 2021 as follows: stayed at 1.2, then stayed at 1.2, and then went up to 1.3 mg/dL. [A-R08, A-R09, A-R10]
- For blood sugar (glucose), the latest value was 101.6 mg/dL on 2021-03-06 (usual range 70-99 mg/dL), which is above the usual range. [A-R10]
- Blood sugar changed between Feb 2019 and Mar 2021 as follows: went up from 84.4 to 105.9 and then down to 101.6 mg/dL. [A-R08, A-R09, A-R10]
- The other test results did not raise an alert. [A-R09, A-R10]

BLOOD PRESSURE AND HAEMOGLOBIN
- Blood pressure was raised on two different days: 145/101 on 2021-03-06 and 194/100 on 2020-02-29. [A-R09, A-R10]
- The haemoglobin result was 15.6 g/dL, which is at or above 13 g/dL. [A-R09]

YOUR MEDICINES AND ALLERGIES
- Your ongoing medicines are amLODIPine 2.5 MG Oral Tablet, 24 HR Metformin hydrochloride 500 MG Extended Release Oral Tablet, and Hydrochlorothiazide 25 MG Oral Tablet. [A-R02, A-R03, A-R04]
- No allergies are recorded in the supplied records.

POINTS TO DISCUSS WITH YOUR DOCTOR
- You might want to talk about your recent blood sugar and cholesterol levels, and your blood pressure readings. [A-R09, A-R10]

This summary only repeats what is in your records. It is not a diagnosis. Please talk to your doctor before changing any medicine.
```

## A-patient-hi: patient A (diabetes), patient summary, Hindi

Shown: Gemini, first try. Grounding re-check: 15/15 sentences supported.

```text
आपके रिकॉर्ड
- आपके रिकॉर्ड्स में 1990-11-03 से 2021-03-06 के बीच की जानकारी शामिल है। [A-R01, A-R10]

रिकॉर्ड में दर्ज बीमारियाँ
- आपके रिकॉर्ड में Chronic sinusitis (02-11-1990 से दर्ज), Diabetes (02-01-2010 से दर्ज), Anemia (02-01-2010 से दर्ज), Hypertension (02-01-2010 से दर्ज), Hyperglycemia (08-01-2011 से दर्ज), Hypertriglyceridemia (08-01-2011 से दर्ज), Metabolic syndrome X (08-01-2011 से दर्ज), और Prediabetes (25-11-2017 से दर्ज) सक्रिय रूप से दर्ज हैं। [A-R01, A-R02, A-R03, A-R05, A-R07]

ध्यान देने वाली जांचें
- LDL कोलेस्ट्रॉल ('खराब' कोलेस्ट्रॉल): 06-03-2021 को यह 144.5 mg/dL था, जो 100 mg/dL से ज़्यादा है; 23-02-2019, 29-02-2020 और 06-03-2021 की रिपोर्टों में यह 71.5 -> 141.4 -> 144.5 mg/dL रहा, जो बढ़ रहा है। [A-R08, A-R09, A-R10]
- HbA1c (पिछले कुछ महीनों की औसत ब्लड शुगर): 06-03-2021 को यह 7 % था, जो 4-5.6 % से ज़्यादा है; 23-02-2019, 29-02-2020 और 06-03-2021 की रिपोर्टों में यह 6.5 -> 6.8 -> 7 % रहा, जो बढ़ रहा है। [A-R08, A-R09, A-R10]
- ट्राइग्लिसराइड (खून में एक तरह की चर्बी): 06-03-2021 को यह 193.8 mg/dL था, जो 150 mg/dL से ज़्यादा है; 23-02-2019, 29-02-2020 और 06-03-2021 की रिपोर्टों में यह 108.5 -> 197.8 -> 193.8 mg/dL रहा, जिसमें मिला-जुला बदलाव देखा गया है। [A-R08, A-R09, A-R10]
- टोटल कोलेस्ट्रॉल: 06-03-2021 को यह 231.5 mg/dL था, जो 200 mg/dL से ज़्यादा है; 23-02-2019, 29-02-2020 और 06-03-2021 की रिपोर्टों में यह 169.4 -> 233.2 -> 231.5 mg/dL रहा, जिसमें मिला-जुला बदलाव देखा गया है। [A-R08, A-R09, A-R10]
- क्रिएटिनिन (किडनी की जांच): 06-03-2021 को यह 1.3 mg/dL था, जो 0.6-1.2 mg/dL से ज़्यादा है; 23-02-2019, 29-02-2020 और 06-03-2021 की रिपोर्टों में यह 1.2 -> 1.2 -> 1.3 mg/dL रहा, जिसमें मिला-जुला बदलाव देखा गया है। [A-R08, A-R09, A-R10]
- ब्लड शुगर (ग्लूकोज़): 06-03-2021 को यह 101.6 mg/dL था, जो 70-99 mg/dL से ज़्यादा है; 23-02-2019, 29-02-2020 और 06-03-2021 की रिपोर्टों में यह 84.4 -> 105.9 -> 101.6 mg/dL रहा, जिसमें मिला-जुला बदलाव देखा गया है। [A-R08, A-R09, A-R10]
- अन्य सभी परिणाम सामान्य सीमा के भीतर रहे और उनसे कोई चिंता नहीं उठी। [A-R09, A-R10]

ब्लड प्रेशर और हीमोग्लोबिन
- अलग-अलग दिनों में ब्लड प्रेशर 145/101 (दिनांक 06-03-2021) और 194/100 (दिनांक 29-02-2020) दर्ज किया गया था। [A-R09, A-R10]
- हीमोग्लोबिन की जांच में यह 15.6 g/dL पाया गया, जो 13.5-17.5 g/dL की सामान्य सीमा के भीतर है। [A-R09]

आपकी दवाइयाँ और एलर्जी
- आपके रिकॉर्ड में amLODIPine 2.5 MG Oral Tablet (02-01-2010 से दर्ज), 24 HR Metformin hydrochloride 500 MG Extended Release Oral Tablet (02-01-2010 से दर्ज), और Hydrochlorothiazide 25 MG Oral Tablet (01-02-2010 से दर्ज) नियमित रूप से चल रही हैं। [A-R02, A-R03, A-R04]
- उपलब्ध रिकॉर्ड में किसी भी प्रकार की एलर्जी दर्ज नहीं है।

डॉक्टर से पूछने वाली बातें
- आप अपने डॉक्टर से अपने LDL कोलेस्ट्रॉल और ट्राइग्लिसराइड के स्तर के बारे में चर्चा कर सकते हैं। [A-R10]
- आप अपने डॉक्टर से अपने HbA1c और ब्लड शुगर के परिणामों के बारे में भी पूछ सकते हैं। [A-R10]

यह सारांश सिर्फ़ आपके रिकॉर्ड में लिखी बातों को दोहराता है। यह कोई निदान (डायग्नोसिस) नहीं है। कोई भी दवा बदलने से पहले अपने डॉक्टर से बात करें।
```

## A-doctor-en: patient A (diabetes), doctor summary, English

Shown: Gemini, after 1 retry. Grounding re-check: 40/40 sentences supported.

```text
PATIENT AND RECORDS
- The patient is a 51-year-old male with records containing 10 source reports including 3 lab reports dated 1990-11-03 to 2021-03-06. [A-R01, A-R10]

1. DOCUMENTED HISTORY
- Documented diagnoses include chronic sinusitis recorded since 1990-11-02, diabetes recorded since 2010-01-02, anemia recorded since 2010-01-02, hypertension recorded since 2010-01-02, hyperglycemia recorded since 2011-01-08, hypertriglyceridemia recorded since 2011-01-08, metabolic syndrome X recorded since 2011-01-08, and prediabetes recorded since 2017-11-25. [A-R01, A-R02, A-R03, A-R05, A-R07]

2. LABORATORY OBSERVATIONS (LATEST VALUES)
- Latest laboratory observations show Blood Urea Nitrogen at 7.7 mg/dL on 2021-03-06 with a reference range of 7-20 mg/dL, which is close to the lower limit. [A-R10]
- Latest Glucose is 101.6 mg/dL on 2021-03-06 with a reference range of 70-99 mg/dL, which is above the reference range. [A-R10]
- Latest HDL Cholesterol is 48.2 mg/dL on 2021-03-06 with a reference range above 40 mg/dL, which is within the reference range. [A-R10]
- Latest HbA1c is 7 % on 2021-03-06 with a reference range of 4-5.6 %, which is above the reference range. [A-R10]
- Latest Hemoglobin is 15.6 g/dL on 2020-02-29 with a reference range of 13.5-17.5 g/dL, which is within the reference range. [A-R09]
- Latest LDL Cholesterol is 144.5 mg/dL on 2021-03-06 with a reference range below 100 mg/dL, which is above the reference range. [A-R10]
- Latest Potassium is 4.9 mmol/L on 2021-03-06 with a reference range of 3.5-5.1 mmol/L, which is within the reference range. [A-R10]
- Latest Serum Creatinine is 1.3 mg/dL on 2021-03-06 with a reference range of 0.6-1.2 mg/dL, which is above the reference range. [A-R10]
- Latest Sodium is 141.1 mmol/L on 2021-03-06 with a reference range of 135-145 mmol/L, which is within the reference range. [A-R10]
- Latest Total Cholesterol is 231.5 mg/dL on 2021-03-06 with a reference range below 200 mg/dL, which is above the reference range. [A-R10]
- Latest Triglycerides is 193.8 mg/dL on 2021-03-06 with a reference range below 150 mg/dL, which is above the reference range. [A-R10]
- Latest Urine Albumin/Creatinine Ratio is 11.5 mg/g on 2021-03-06 with a reference range below 30 mg/g, which is within the reference range. [A-R10]
- Latest eGFR is 131.1 mL/min/1.73m2 on 2021-03-06 with a reference range above 60 mL/min/1.73m2, which is within the reference range. [A-R10]
- Synthea gives no reference ranges; typical adult ranges were added for this demonstration.

3. CHANGES OVER TIME
- Blood Urea Nitrogen over the last 3 reports: 18.1 -> 10.6 -> 7.7 mg/dL (2019-02-23, 2020-02-29, 2021-03-06); direction: falling, towards the side that is not usually a concern for this test. [A-R08, A-R09, A-R10]
- Glucose over the last 3 reports: 84.4 -> 105.9 -> 101.6 mg/dL (2019-02-23, 2020-02-29, 2021-03-06); direction: mixed. [A-R08, A-R09, A-R10]
- HDL Cholesterol over the last 3 reports: 76.3 -> 52.3 -> 48.2 mg/dL (2019-02-23, 2020-02-29, 2021-03-06); direction: falling. [A-R08, A-R09, A-R10]
- HbA1c over the last 3 reports: 6.5 -> 6.8 -> 7 % (2019-02-23, 2020-02-29, 2021-03-06); direction: rising, worsening (moving away from the reference range). [A-R08, A-R09, A-R10]
- LDL Cholesterol over the last 3 reports: 71.5 -> 141.4 -> 144.5 mg/dL (2019-02-23, 2020-02-29, 2021-03-06); direction: rising, worsening (moving away from the reference range). [A-R08, A-R09, A-R10]
- Potassium over the last 3 reports: 4.3 -> 4.8 -> 4.9 mmol/L (2019-02-23, 2020-02-29, 2021-03-06); direction: rising. [A-R08, A-R09, A-R10]
- Serum Creatinine over the last 3 reports: 1.2 -> 1.2 -> 1.3 mg/dL (2019-02-23, 2020-02-29, 2021-03-06); direction: mixed. [A-R08, A-R09, A-R10]
- Sodium over the last 3 reports: 141.4 -> 142.1 -> 141.1 mmol/L (2019-02-23, 2020-02-29, 2021-03-06); direction: stable. [A-R08, A-R09, A-R10]
- Total Cholesterol over the last 3 reports: 169.4 -> 233.2 -> 231.5 mg/dL (2019-02-23, 2020-02-29, 2021-03-06); direction: mixed. [A-R08, A-R09, A-R10]
- Triglycerides over the last 3 reports: 108.5 -> 197.8 -> 193.8 mg/dL (2019-02-23, 2020-02-29, 2021-03-06); direction: mixed. [A-R08, A-R09, A-R10]
- Urine Albumin/Creatinine Ratio over the last 3 reports: 5.2 -> 9.9 -> 11.5 mg/g (2019-02-23, 2020-02-29, 2021-03-06); direction: rising. [A-R08, A-R09, A-R10]
- eGFR over the last 3 reports: 104.7 -> 100.2 -> 131.1 mL/min/1.73m2 (2019-02-23, 2020-02-29, 2021-03-06); direction: mixed. [A-R08, A-R09, A-R10]

4. MEDICATIONS AND ALLERGIES
- Ongoing medications include amLODIPine 2.5 MG Oral Tablet since 2010-01-02, 24 HR Metformin hydrochloride 500 MG Extended Release Oral Tablet since 2010-01-02, and Hydrochlorothiazide 25 MG Oral Tablet since 2010-02-01. [A-R02, A-R03, A-R04]
- No allergies are recorded in the supplied records.

5. RULE-BASED SCREENING (WHO CUT-OFFS)
- Blood-pressure screening is flagged with systolic >= 140 and/or diastolic >= 90 mmHg on two different days, raised on 145/101 on 2021-03-06 and 194/100 on 2020-02-29. [A-R09, A-R10]
- Anaemia screening is normal with Haemoglobin 15.6 g/dL at or above 13 g/dL. [A-R09]

6. ML SCREENING ESTIMATES (NOT DIAGNOSES)
- ML screening estimate for type 2 diabetes shows low risk with a probability of 0.255 using Logistic Regression. [A-R02, A-R10]
- SHAP explanation indicates age (51) and BMI (33.8) raised the risk most, while glucose (101.6) and diastolic BP (101) lowered the risk most. [A-R02, A-R10]
- The model was trained on 768 women of Pima heritage aged 21+ and is less reliable for other groups. [A-R02, A-R10]
- Diabetes is already a documented diagnosis, so this estimate of undiagnosed risk is not meaningful for this patient. [A-R02, A-R10]

7. MISSING OR UNVERIFIED INFORMATION
- ML screening estimate for chronic kidney disease is not calculated because it needs Blood Urea, Urine Albumin, and Urine Sugar.
- ML screening estimate for liver disease is not calculated because it needs Total Bilirubin, Direct Bilirubin, SGPT, SGOT, Alkaline Phosphatase, Total Protein, Albumin, and A/G Ratio.
- ML screening estimate for heart disease is not calculated because it needs Fasting Blood Sugar.

SOURCE REPORTS
- Source reports include A-R01, A-R02, A-R03, A-R04, A-R05, A-R06, A-R07, A-R08, A-R09, and A-R10. [A-R01, A-R02, A-R03, A-R04, A-R05, A-R06, A-R07, A-R08, A-R09, A-R10]

Generated from the supplied records only. ML results are screening estimates from small public datasets, not diagnoses. Clinical judgement is required.
```

## B-patient-en: patient B (kidney), patient summary, English

Shown: Gemini, first try. Grounding re-check: 14/14 sentences supported.

```text
ABOUT YOUR RECORDS
- The patient is a 57-year-old female, and your records contain 12 source reports dated between 1995-08-13 and 2021-11-07. [B-R01, B-R12]

HEALTH CONDITIONS IN YOUR RECORDS
- Your records list active conditions including diabetes, hypertriglyceridemia, metabolic syndrome X, hypertension, diabetic retinopathy associated with type II diabetes mellitus, nonproliferative diabetic retinopathy due to type 2 diabetes mellitus, neuropathy due to type 2 diabetes mellitus, chronic kidney disease stage 1, and diabetic renal disease. [B-R01, B-R02, B-R03, B-R04, B-R05, B-R06]

TEST RESULTS TO LOOK AT
- For creatinine (a kidney test), the latest value was 2.3 mg/dL on 2021-11-07, which is above the usual range of 0.6-1.2 mg/dL, and between 2021-09-05 and 2021-11-07 it went up from 1.7 to 2.2 and then 2.3 mg/dL. [B-R10, B-R11, B-R12]
- For eGFR (how well the kidneys filter blood), the latest value was 32.8 mL/min/1.73m2 on 2021-11-07, which is below the usual range of above 60 mL/min/1.73m2, and between 2021-09-05 and 2021-11-07 it went down from 43.5 to 34.5 and then 32.8 mL/min/1.73m2. [B-R10, B-R11, B-R12]
- For LDL cholesterol (often called 'bad' cholesterol), the latest value was 140.7 mg/dL on 2021-11-07, which is above the usual range of below 100 mg/dL, and between 2021-09-05 and 2021-11-07 it went up from 120 to 122.1 and then 140.7 mg/dL. [B-R10, B-R11, B-R12]
- For total cholesterol, the latest value was 227.6 mg/dL on 2021-11-07, which is above the usual range of below 200 mg/dL, and between 2021-09-05 and 2021-11-07 it went up from 208.8 to 209 and then 227.6 mg/dL. [B-R10, B-R11, B-R12]
- For blood sugar (glucose), the latest value was 112.3 mg/dL on 2021-11-07, which is above the usual range of 70-99 mg/dL, and between 2021-09-05 and 2021-11-07 it went up from 104.8 to 107.4 and then 112.3 mg/dL. [B-R10, B-R11, B-R12]
- For triglycerides (a type of blood fat), the latest value was 157.5 mg/dL on 2021-11-07, which is above the usual range of below 150 mg/dL, and between 2021-09-05 and 2021-11-07 it went from 171.1 to 178.9 and then 157.5 mg/dL. [B-R10, B-R11, B-R12]
- The other test results did not raise an alert. [B-R08, B-R12]

BLOOD PRESSURE AND HAEMOGLOBIN
- Blood-pressure screening was normal, with the latest reading being 132/86 on 2021-11-07, which is below 140/90. [B-R11, B-R12]
- Anaemia screening was also normal, showing a haemoglobin level of 13.6 g/dL on 2018-10-21, which is at or above 12 g/dL. [B-R08]

YOUR MEDICINES AND ALLERGIES
- Your ongoing medications include lisinopril 10 MG Oral Tablet, Hydrochlorothiazide 25 MG Oral Tablet, and insulin human isophane 70 UNT/ML / Regular Insulin Human 30 UNT/ML Injectable Suspension [Humulin]. [B-R02, B-R07]
- No allergies are recorded in the supplied records.

POINTS TO DISCUSS WITH YOUR DOCTOR
- You can talk with your doctor about your kidney health test trends, your blood sugar levels, and your cholesterol numbers. [B-R10, B-R11, B-R12]

This summary only repeats what is in your records. It is not a diagnosis. Please talk to your doctor before changing any medicine.
```

## B-patient-hi: patient B (kidney), patient summary, Hindi

Shown: Gemini, after 1 retry. Grounding re-check: 15/15 sentences supported.

```text
आपके रिकॉर्ड
- आपके रिकॉर्ड में 12 स्रोत रिपोर्ट (4 लैब रिपोर्ट) दिनांक 1995-08-13 से 2021-11-07 तक दर्ज हैं। [B-R01, B-R12]

रिकॉर्ड में दर्ज बीमारियाँ
- आपके रिकॉर्ड में Diabetes (1995-08-13 से दर्ज), Hypertriglyceridemia (1998-08-16 से दर्ज), Metabolic syndrome X (1998-08-16 से दर्ज), Hypertension (1998-08-16 से दर्ज), Diabetic retinopathy associated with type II diabetes mellitus (1999-08-22 से दर्ज), Nonproliferative diabetic retinopathy due to type 2 diabetes mellitus (2002-09-08 से दर्ज), Neuropathy due to type 2 diabetes mellitus (2004-09-19 से दर्ज), Chronic kidney disease stage 1 (2011-05-29 से दर्ज), और Diabetic renal disease (2011-05-29 से दर्ज) सक्रिय रूप से दर्ज हैं। [B-R01, B-R02, B-R03, B-R04, B-R05, B-R06]

ध्यान देने वाली जांचें
- क्रिएटिनिन (किडनी की जांच) का नवीनतम मान 2.3 mg/dL है जो 2021-11-07 को लिया गया और यह 0.6-1.2 mg/dL की सामान्य सीमा से ज़्यादा है, तथा 2021-09-05 से 2021-11-07 के दौरान यह 1.7 से 2.2 और फिर 2.3 mg/dL रहा जो कि बढ़ रहा है। [B-R10, B-R11, B-R12]
- eGFR (किडनी खून को कितनी अच्छी तरह साफ़ करती है) का नवीनतम मान 32.8 mL/min/1.73m2 है जो 2021-11-07 को लिया गया और यह 60 mL/min/1.73m2 से ज़्यादा की सामान्य सीमा से कम है, तथा 2021-09-05 से 2021-11-07 के दौरान यह 43.5 से 34.5 और फिर 32.8 mL/min/1.73m2 रहा जो कि गिर रहा है। [B-R10, B-R11, B-R12]
- LDL कोलेस्ट्रॉल ('खराब' कोलेस्ट्रॉल) का नवीनतम मान 140.7 mg/dL है जो 2021-11-07 को लिया गया और यह 100 mg/dL से कम की सामान्य सीमा से ज़्यादा है, तथा 2021-09-05 से 2021-11-07 के दौरान यह 120 से 122.1 और फिर 140.7 mg/dL रहा जो कि बढ़ रहा है। [B-R10, B-R11, B-R12]
- टोटल कोलेस्ट्रॉल का नवीनतम मान 227.6 mg/dL है जो 2021-11-07 को लिया गया और यह 200 mg/dL से कम की सामान्य सीमा से ज़्यादा है, तथा 2021-09-05 से 2021-11-07 के दौरान यह 208.8 से 209 और फिर 227.6 mg/dL रहा जो कि बढ़ रहा है। [B-R10, B-R11, B-R12]
- ब्लड शुगर (ग्लूकोज़) का नवीनतम मान 112.3 mg/dL है जो 2021-11-07 को लिया गया और यह 70-99 mg/dL की सामान्य सीमा से ज़्यादा है, तथा 2021-09-05 से 2021-11-07 के दौरान यह 104.8 से 107.4 और फिर 112.3 mg/dL रहा जो कि बढ़ रहा है। [B-R10, B-R11, B-R12]
- ट्राइग्लिसराइड (खून में एक तरह की चर्बी) का नवीनतम मान 157.5 mg/dL है जो 2021-11-07 को लिया गया और यह 150 mg/dL से कम की सामान्य सीमा से ज़्यादा है, तथा 2021-09-05 से 2021-11-07 के दौरान यह 171.1 से 178.9 और फिर 157.5 mg/dL रहा। [B-R10, B-R11, B-R12]
- अन्य सभी परिणाम सामान्य सीमा के भीतर रहे और उनसे किसी प्रकार की चिंता नहीं हुई। [B-R08, B-R10, B-R11, B-R12]

ब्लड प्रेशर और हीमोग्लोबिन
- ब्लड-प्रेसर स्क्रीनिंग सामान्य है और नवीनतम रीडिंग 2021-11-07 को 132/86 है जो 140/90 से कम है। [B-R11, B-R12]
- एनीमिया स्क्रीनिंग सामान्य है और हीमोग्लोबिन 13.6 g/dL है जो 12 g/dL या उससे ज़्यादा है। [B-R08]

आपकी दवाइयाँ और एलर्जी
- आपके रिकॉर्ड में lisinopril 10 MG Oral Tablet (1998-08-16 से ongoing), Hydrochlorothiazide 25 MG Oral Tablet (1998-08-16 से ongoing), और insulin human isophane 70 UNT/ML / Regular Insulin Human 30 UNT/ML Injectable Suspension [Humulin] (2011-08-28 से ongoing) दवाइयाँ दर्ज हैं। [B-R02, B-R07]
- दी गई रिपोर्टों में कोई भी एलर्जी दर्ज नहीं है।

डॉक्टर से पूछने वाली बातें
- आप अपनी किडनी की जांच के परिणामों और उनमें आए बदलावों के बारे में डॉक्टर से चर्चा कर सकते हैं। [B-R10, B-R11, B-R12]
- आप अपने कोलेस्ट्रॉल और ब्लड शुगर के स्तर के बारे में डॉक्टर से सवाल पूछ सकते हैं। [B-R10, B-R11, B-R12]

यह सारांश सिर्फ़ आपके रिकॉर्ड में लिखी बातों को दोहराता है। यह कोई निदान (डायग्नोसिस) नहीं है। कोई भी दवा बदलने से पहले अपने डॉक्टर से बात करें।
```

## B-doctor-en: patient B (kidney), doctor summary, English

Shown: Gemini, first try. Grounding re-check: 33/33 sentences supported.

```text
PATIENT AND RECORDS
- The patient is a 57-year-old female, and the records contain 12 source reports including 4 lab reports dated 1995-08-13 to 2021-11-07. [B-R01, B-R12]

1. DOCUMENTED HISTORY
- Documented diagnosis includes Diabetes active and recorded since 1995-08-13. [B-R01]
- Documented diagnoses also include Hypertriglyceridemia, Metabolic syndrome X, and Hypertension, all active and recorded since 1998-08-16. [B-R02]
- Documented diagnoses include Diabetic retinopathy associated with type II diabetes mellitus recorded since 1999-08-22, and Nonproliferative diabetic retinopathy due to type 2 diabetes mellitus recorded since 2002-09-08. [B-R03, B-R04]
- Documented diagnoses include Neuropathy due to type 2 diabetes mellitus recorded since 2004-09-19, as well as Chronic kidney disease stage 1 and Diabetic renal disease recorded since 2011-05-29. [B-R05, B-R06]

2. LABORATORY OBSERVATIONS (LATEST VALUES)
- Synthea gives no reference ranges; typical adult ranges were added for this demonstration.
- Latest Blood Urea Nitrogen is 20 mg/dL on 2021-11-07 with a reference of 7-20 mg/dL, which is close to the upper limit. [B-R12]
- Latest Glucose is 112.3 mg/dL on 2021-11-07 with a reference of 70-99 mg/dL, which is above the reference range. [B-R12]
- Latest LDL Cholesterol is 140.7 mg/dL on 2021-11-07 with a reference below 100 mg/dL, which is above the reference range. [B-R12]
- Latest Serum Creatinine is 2.3 mg/dL on 2021-11-07 with a reference of 0.6-1.2 mg/dL, which is above the reference range. [B-R12]
- Latest Total Cholesterol is 227.6 mg/dL on 2021-11-07 with a reference below 200 mg/dL, which is above the reference range. [B-R12]
- Latest Triglycerides is 157.5 mg/dL on 2021-11-07 with a reference below 150 mg/dL, which is above the reference range. [B-R12]
- Latest eGFR is 32.8 mL/min/1.73m2 on 2021-11-07 with a reference above 60 mL/min/1.73m2, which is below the reference range. [B-R12]

3. CHANGES OVER TIME
- Blood Urea Nitrogen over the last 3 reports is 18.2 -> 18.9 -> 20 mg/dL on 2021-09-05, 2021-10-10, and 2021-11-07, with a rising and worsening direction. [B-R10, B-R11, B-R12]
- Glucose over the last 3 reports is 104.8 -> 107.4 -> 112.3 mg/dL on 2021-09-05, 2021-10-10, and 2021-11-07, with a rising and worsening direction. [B-R10, B-R11, B-R12]
- LDL Cholesterol over the last 3 reports is 120 -> 122.1 -> 140.7 mg/dL on 2021-09-05, 2021-10-10, and 2021-11-07, with a rising and worsening direction. [B-R10, B-R11, B-R12]
- Serum Creatinine over the last 3 reports is 1.7 -> 2.2 -> 2.3 mg/dL on 2021-09-05, 2021-10-10, and 2021-11-07, with a rising and worsening direction. [B-R10, B-R11, B-R12]
- Total Cholesterol over the last 3 reports is 208.8 -> 209 -> 227.6 mg/dL on 2021-09-05, 2021-10-10, and 2021-11-07, with a rising and worsening direction. [B-R10, B-R11, B-R12]
- eGFR over the last 3 reports is 43.5 -> 34.5 -> 32.8 mL/min/1.73m2 on 2021-09-05, 2021-10-10, and 2021-11-07, with a falling and worsening direction. [B-R10, B-R11, B-R12]

4. MEDICATIONS AND ALLERGIES
- Medication includes lisinopril 10 MG Oral Tablet ongoing since 1998-08-16. [B-R02]
- Medication includes Hydrochlorothiazide 25 MG Oral Tablet ongoing since 1998-08-16. [B-R02]
- Medication includes insulin human isophane 70 UNT/ML / Regular Insulin Human 30 UNT/ML Injectable Suspension [Humulin] ongoing since 2011-08-28. [B-R07]
- No allergies are recorded in the supplied records.

5. RULE-BASED SCREENING (WHO CUT-OFFS)
- Blood-pressure screening is normal with the latest reading 132/86 on 2021-11-07 below 140/90. [B-R11, B-R12]
- Anaemia screening is normal with haemoglobin 13.6 g/dL at or above 12 g/dL. [B-R08]

6. ML SCREENING ESTIMATES (NOT DIAGNOSES)
- ML screening estimate for type 2 diabetes shows low risk with a probability of 0.26 using Logistic Regression. [B-R01, B-R03, B-R04, B-R05, B-R12]
- SHAP analysis indicates Age 57 raised the risk most, while BMI 28.1 and Glucose 112.3 lowered the risk most. [B-R01, B-R03, B-R04, B-R05, B-R12]
- The model was trained on 768 women of Pima heritage aged 21+, making it less reliable for other groups. [B-R01, B-R03, B-R04, B-R05, B-R12]
- Because Diabetes, Diabetic retinopathy associated with type II diabetes mellitus, Nonproliferative diabetic retinopathy due to type 2 diabetes mellitus, and Neuropathy due to type 2 diabetes mellitus are already documented diagnoses, this estimate of undiagnosed risk is not meaningful for this patient. [B-R01, B-R03, B-R04, B-R05, B-R12]

7. MISSING OR UNVERIFIED INFORMATION
- ML screening estimate for chronic kidney disease is not calculated because it needs Blood Urea, Urine Albumin, and Urine Sugar.
- ML screening estimate for liver disease is not calculated because it needs Total Bilirubin, Direct Bilirubin, SGPT, SGOT, Alkaline Phosphatase, Total Protein, Albumin, and A/G Ratio.
- ML screening estimate for heart disease is not calculated because it needs Fasting Blood Sugar.

SOURCE REPORTS
- Source reports include B-R01, B-R02, B-R03, B-R04, B-R05, B-R06, B-R07, B-R08, B-R09, B-R10, B-R11, and B-R12. [B-R01, B-R02, B-R03, B-R04, B-R05, B-R06, B-R07, B-R08, B-R09, B-R10, B-R11, B-R12]

Generated from the supplied records only. ML results are screening estimates from small public datasets, not diagnoses. Clinical judgement is required.
```

## C-patient-en: patient C (liver), patient summary, English

Shown: Gemini, first try. Grounding re-check: 19/19 sentences supported.

```text
ABOUT YOUR RECORDS
- The records contain 15 source reports dated 1952-04-22 to 2021-06-11 for a 71-year-old male patient. [C-R01, C-R15]

HEALTH CONDITIONS IN YOUR RECORDS
- Your records list active conditions including diabetes, hypertriglyceridemia, metabolic syndrome X, anemia, diabetic retinopathy associated with type II diabetes mellitus, neuropathy due to type 2 diabetes mellitus, nonproliferative diabetic retinopathy due to type 2 diabetes mellitus, hyperlipidemia, and macular edema and retinopathy due to type 2 diabetes mellitus. [C-R02, C-R03, C-R04, C-R05, C-R06, C-R08]

TEST RESULTS TO LOOK AT
- For blood sugar (glucose), the latest value is 100.2 mg/dL on 2021-06-11, which is above the usual range of 70-99 mg/dL. [C-R15]
- Over the last 3 reports between 2020-06-05 and 2021-06-11, blood sugar (glucose) went up from 105.7 mg/dL to 109.1 mg/dL and then 100.2 mg/dL. [C-R13, C-R14, C-R15]
- For HbA1c (average blood sugar over the last few months), the latest value is 7 % on 2021-06-11, which is above the usual range of 4-5.6 %. [C-R15]
- Over the last 3 reports between 2019-11-08 and 2021-06-11, HbA1c (average blood sugar over the last few months) stayed at 7 %, then 7 %, and then 7 %. [C-R11, C-R13, C-R15]
- For LDL cholesterol (often called 'bad' cholesterol), the latest value is 153 mg/dL on 2021-06-11, which is above the usual range of below 100 mg/dL. [C-R15]
- Over the last 3 reports between 2020-06-05 and 2021-06-11, LDL cholesterol (often called 'bad' cholesterol) went up from 128.5 mg/dL to 126.3 mg/dL and then 153 mg/dL. [C-R13, C-R14, C-R15]
- For SGPT (a liver enzyme), the latest value is 59.6 U/L on 2021-04-15, which is above the usual range of 7-40 U/L. [C-R14]
- Over the last 3 reports between 2019-04-16 and 2021-04-15, SGPT (a liver enzyme) went up from 24.4 U/L to 34.7 U/L and then 59.6 U/L. [C-R09, C-R12, C-R14]
- For total cholesterol, the latest value is 237.5 mg/dL on 2021-06-11, which is above the usual range of below 200 mg/dL. [C-R15]
- Over the last 3 reports between 2020-06-05 and 2021-06-11, total cholesterol went down from 213.7 mg/dL to 173.4 mg/dL and then up to 237.5 mg/dL. [C-R13, C-R14, C-R15]
- For triglycerides (a type of blood fat), the latest value is 196.5 mg/dL on 2021-06-11, which is above the usual range of below 150 mg/dL. [C-R15]
- Over the last 3 reports between 2020-06-05 and 2021-06-11, triglycerides (a type of blood fat) went up from 187.6 mg/dL to 131.4 mg/dL and then 196.5 mg/dL. [C-R13, C-R14, C-R15]
- All other test results in your records did not raise an alert. [C-R14, C-R15]

BLOOD PRESSURE AND HAEMOGLOBIN
- Blood-pressure screening is normal, with a latest reading of 110/84 on 2021-06-11. [C-R13, C-R15]
- Anaemia screening is normal, with a haemoglobin level of 15.7 g/dL. [C-R15]

YOUR MEDICINES AND ALLERGIES
- Your ongoing medicines are Simvastatin 10 MG Oral Tablet, 120 ACTUAT Fluticasone propionate 0.044 MG/ACTUAT Metered Dose Inhaler, and NDA020503 200 ACTUAT Albuterol 0.09 MG/ACTUAT Metered Dose Inhaler, and no allergies are recorded in the supplied records. [C-R01, C-R07]

POINTS TO DISCUSS WITH YOUR DOCTOR
- You may want to discuss your blood sugar, cholesterol levels, and liver enzyme results with your doctor. [C-R14, C-R15]

This summary only repeats what is in your records. It is not a diagnosis. Please talk to your doctor before changing any medicine.
```

## C-patient-hi: patient C (liver), patient summary, Hindi

Shown: Gemini, after 1 retry. Grounding re-check: 15/15 sentences supported.

```text
आपके रिकॉर्ड
- आपके रिकॉर्ड्स में 15 स्रोत रिपोर्ट्स (6 लैब रिपोर्ट्स) शामिल हैं जो 22-04-1952 से 11-06-2021 तक की तारीखों की हैं। [C-R01, C-R15]

रिकॉर्ड में दर्ज बीमारियाँ
- आपके रिकॉर्ड में Diabetes (30-10-1981 से दर्ज), Hypertriglyceridemia (05-11-1982 से दर्ज), Metabolic syndrome X (05-11-1982 से दर्ज), Anemia (05-11-1982 से दर्ज), Diabetic retinopathy associated with type II diabetes mellitus (15-12-1989 से दर्ज), Neuropathy due to type 2 diabetes mellitus (15-12-1989 से दर्ज), Nonproliferative diabetic retinopathy due to type 2 diabetes mellitus (05-03-2004 से दर्ज), Hyperlipidemia (28-03-2008 से दर्ज), और Macular edema and retinopathy due to type 2 diabetes mellitus (08-05-2015 से दर्ज) सक्रिय रूप से दर्ज हैं। [C-R02, C-R03, C-R04, C-R05, C-R06, C-R08]

ध्यान देने वाली जांचें
- आपके ब्लड शुगर (ग्लूकोज़) की नवीनतम जांच 11-06-2021 को 100.2 mg/dL थी, जो सामान्य सीमा 70-99 mg/dL से ज़्यादा है, और यह पिछले 3 रिपोर्ट्स में 105.7 से 100.2 mg/dL के बीच रही है। [C-R13, C-R14, C-R15]
- HbA1c (पिछले कुछ महीनों की औसत ब्लड शुगर) की नवीनतम जांच 11-06-2021 को 7 % थी, जो सामान्य सीमा 4-5.6 % से ज़्यादा है, और यह पिछले 3 रिपोर्ट्स में स्थिर रही है। [C-R11, C-R13, C-R15]
- LDL कोलेस्ट्रॉल ('खराब' कोलेस्ट्रॉल) की नवीनतम जांच 11-06-2021 को 153 mg/dL थी, जो सामान्य सीमा 100 mg/dL से कम से ज़्यादा है, और यह पिछले 3 रिपोर्ट्स में 128.5 से 153 mg/dL के बीच रही है। [C-R13, C-R14, C-R15]
- SGPT (लिवर एंज़ाइम) की नवीनतम जांच 15-04-2021 को 59.6 U/L थी, जो सामान्य सीमा 7-40 U/L से ज़्यादा है, और यह पिछले 3 रिपोर्ट्स में 24.4 से 59.6 U/L के बीच रही है। [C-R09, C-R12, C-R14]
- टोटल कोलेस्ट्रॉल की नवीनतम जांच 11-06-2021 को 237.5 mg/dL थी, जो सामान्य सीमा 200 mg/dL से कम से ज़्यादा है, और यह पिछले 3 रिपोर्ट्स में 213.7 से 237.5 mg/dL के बीच रही है। [C-R13, C-R14, C-R15]
- ट्राइग्लिसराइड (खून में एक तरह की चर्बी) की नवीनतम जांच 11-06-2021 को 196.5 mg/dL थी, जो सामान्य सीमा 150 mg/dL से कम से ज़्यादा है, और यह पिछले 3 रिपोर्ट्स में 187.6 से 196.5 mg/dL के बीच रही है। [C-R13, C-R14, C-R15]

ब्लड प्रेशर और हीमोग्लोबिन
- ब्लड प्रेशर की स्क्रीनिंग सामान्य पाई गई है, जिसमें 11-06-2021 की नवीनतम रीडिंग 110/84 है जो 140/90 से कम है। [C-R13, C-R15]
- एनीमिया की स्क्रीनिंग सामान्य है, और हीमोग्लोबिन 15.7 g/dL है जो 13 g/dL या उससे ज़्यादा है। [C-R15]

आपकी दवाइयाँ और एलर्जी
- आपके रिकॉर्ड में Simvastatin 10 MG Oral Tablet (18-04-2008 से दर्ज), 120 ACTUAT Fluticasone propionate 0.044 MG/ACTUAT Metered Dose Inhaler (22-04-1952 से दर्ज), और NDA020503 200 ACTUAT Albuterol 0.09 MG/ACTUAT Metered Dose Inhaler (22-04-1952 से दर्ज) लगातार चल रही हैं। [C-R01, C-R07]
- प्रदान किए गए रिकॉर्ड में कोई एलर्जी दर्ज नहीं है।

डॉक्टर से पूछने वाली बातें
- आप अपने डॉक्टर से अपनी ब्लड शुगर और HbA1c के स्तर के बारे में बात कर सकते हैं। [C-R15]
- आप अपने कोलेस्ट्रॉल और ट्राइग्लिसराइड के परिणामों पर चर्चा करने के लिए सवाल पूछ सकते हैं। [C-R15]
- आप अपने लिवर की जाँच SGPT के बारे में भी डॉक्टर से सवाल पूछ सकते हैं। [C-R14]

यह सारांश सिर्फ़ आपके रिकॉर्ड में लिखी बातों को दोहराता है। यह कोई निदान (डायग्नोसिस) नहीं है। कोई भी दवा बदलने से पहले अपने डॉक्टर से बात करें।
```

## C-doctor-en: patient C (liver), doctor summary, English

Shown: Gemini, first try. Grounding re-check: 58/58 sentences supported.

```text
PATIENT AND RECORDS
- The patient is a 71-year-old male, with records containing 15 source reports (6 lab reports) dated 1952-04-22 to 2021-06-11. [C-R01, C-R15]

1. DOCUMENTED HISTORY
- Documented diagnoses include Diabetes (active, recorded since 1981-10-30), Hypertriglyceridemia (active, recorded since 1982-11-05), Metabolic syndrome X (active, recorded since 1982-11-05), and Anemia (active, recorded since 1982-11-05). [C-R02, C-R03]
- Documented diagnoses also include Diabetic retinopathy associated with type II diabetes mellitus (active, recorded since 1989-12-15) and Neuropathy due to type 2 diabetes mellitus (active, recorded since 1989-12-15). [C-R04]
- Nonproliferative diabetic retinopathy due to type 2 diabetes mellitus has been documented as active since 2004-03-05. [C-R05]
- Hyperlipidemia is documented as an active diagnosis recorded since 2008-03-28. [C-R06]
- Macular edema and retinopathy due to type 2 diabetes mellitus is a documented diagnosis active since 2015-05-08. [C-R08]
- The patient has a previous documented diagnosis of Viral sinusitis recorded on 2019-10-24 and resolved on 2019-11-16. [C-R10]

2. LABORATORY OBSERVATIONS (LATEST VALUES)
- Latest Albumin is 4.8 g/dL on 2021-04-15 (reference 3.5-5 g/dL), within the reference range. [C-R14]
- Latest Alkaline Phosphatase is 104.3 U/L on 2021-04-15 (reference 44-147 U/L), within the reference range. [C-R14]
- Latest Blood Urea Nitrogen is 17.1 mg/dL on 2021-06-11 (reference 7-20 mg/dL), within the reference range. [C-R15]
- Latest Glucose is 100.2 mg/dL on 2021-06-11 (reference 70-99 mg/dL), above the reference range. [C-R15]
- Latest HDL Cholesterol is 45.2 mg/dL on 2021-06-11 (reference above 40 mg/dL), within the reference range. [C-R15]
- Latest HbA1c is 7 % on 2021-06-11 (reference 4-5.6 %), above the reference range. [C-R15]
- Latest Hemoglobin is 15.7 g/dL on 2021-06-11 (reference 13.5-17.5 g/dL), within the reference range. [C-R15]
- Latest LDL Cholesterol is 153 mg/dL on 2021-06-11 (reference below 100 mg/dL), above the reference range. [C-R15]
- Latest Potassium is 4.3 mmol/L on 2021-06-11 (reference 3.5-5.1 mmol/L), within the reference range. [C-R15]
- Latest SGOT is 36.3 U/L on 2021-04-15 (reference 8-40 U/L), within the reference range. [C-R14]
- Latest SGPT is 59.6 U/L on 2021-04-15 (reference 7-40 U/L), above the reference range. [C-R14]
- Latest Serum Creatinine is 0.9 mg/dL on 2021-06-11 (reference 0.6-1.2 mg/dL), within the reference range. [C-R15]
- Latest Sodium is 139.2 mmol/L on 2021-06-11 (reference 135-145 mmol/L), within the reference range. [C-R15]
- Latest Total Bilirubin is 0.3 mg/dL on 2021-04-15 (reference 0.2-1.2 mg/dL), close to the lower limit. [C-R14]
- Latest Total Cholesterol is 237.5 mg/dL on 2021-06-11 (reference below 200 mg/dL), above the reference range. [C-R15]
- Latest Total Protein is 7.09 g/dL on 2021-04-15 (reference 6-8.3 g/dL), within the reference range. [C-R14]
- Latest Triglycerides is 196.5 mg/dL on 2021-06-11 (reference below 150 mg/dL), above the reference range. [C-R15]
- Latest Urine Albumin/Creatinine Ratio is 0.6 mg/g on 2021-06-11 (reference below 30 mg/g), within the reference range. [C-R15]
- Latest eGFR is 126.2 mL/min/1.73m2 on 2021-06-11 (reference above 60 mL/min/1.73m2), within the reference range. [C-R15]
- Synthea gives no reference ranges; typical adult ranges were added for this demonstration.
- 5 Total Protein value(s) were in g/L although labelled g/dL in Synthea; they were divided by 10.

3. CHANGES OVER TIME
- Albumin over the last 3 reports: 4.9 -> 3.6 -> 4.8 g/dL (2019-04-16, 2020-04-15, 2021-04-15); direction: mixed. [C-R09, C-R12, C-R14]
- Alkaline Phosphatase over the last 3 reports: 95.6 -> 88.7 -> 104.3 U/L (2019-04-16, 2020-04-15, 2021-04-15); direction: mixed. [C-R09, C-R12, C-R14]
- Blood Urea Nitrogen over the last 3 reports: 17.5 -> 9.4 -> 17.1 mg/dL (2020-06-05, 2021-04-15, 2021-06-11); direction: mixed. [C-R13, C-R14, C-R15]
- Glucose over the last 3 reports: 105.7 -> 109.1 -> 100.2 mg/dL (2020-06-05, 2021-04-15, 2021-06-11); direction: mixed. [C-R13, C-R14, C-R15]
- HDL Cholesterol over the last 3 reports: 47.7 -> 34.5 -> 45.2 mg/dL (2020-06-05, 2021-04-15, 2021-06-11); direction: mixed. [C-R13, C-R14, C-R15]
- HbA1c over the last 3 reports: 7 -> 7 -> 7 % (2019-11-08, 2020-06-05, 2021-06-11); direction: stable. [C-R11, C-R13, C-R15]
- LDL Cholesterol over the last 3 reports: 128.5 -> 126.3 -> 153 mg/dL (2020-06-05, 2021-04-15, 2021-06-11); direction: mixed. [C-R13, C-R14, C-R15]
- Potassium over the last 3 reports: 4 -> 5 -> 4.3 mmol/L (2020-06-05, 2021-04-15, 2021-06-11); direction: mixed. [C-R13, C-R14, C-R15]
- SGOT over the last 3 reports: 26.4 -> 12.1 -> 36.3 U/L (2019-04-16, 2020-04-15, 2021-04-15); direction: mixed. [C-R09, C-R12, C-R14]
- SGPT over the last 3 reports: 24.4 -> 34.7 -> 59.6 U/L (2019-04-16, 2020-04-15, 2021-04-15); direction: rising, worsening (moving away from the reference range). [C-R09, C-R12, C-R14]
- Serum Creatinine over the last 3 reports: 0.9 -> 2.6 -> 0.9 mg/dL (2020-06-05, 2021-04-15, 2021-06-11); direction: mixed. [C-R13, C-R14, C-R15]
- Sodium over the last 3 reports: 136.5 -> 142.2 -> 139.2 mmol/L (2020-06-05, 2021-04-15, 2021-06-11); direction: stable. [C-R13, C-R14, C-R15]
- Total Bilirubin over the last 3 reports: 0.6 -> 0.3 -> 0.3 mg/dL (2019-04-16, 2020-04-15, 2021-04-15); direction: mixed. [C-R09, C-R12, C-R14]
- Total Cholesterol over the last 3 reports: 213.7 -> 173.4 -> 237.5 mg/dL (2020-06-05, 2021-04-15, 2021-06-11); direction: mixed. [C-R13, C-R14, C-R15]
- Total Protein over the last 3 reports: 6.16 -> 6.19 -> 7.09 g/dL (2019-04-16, 2020-04-15, 2021-04-15); direction: rising. [C-R09, C-R12, C-R14]
- Triglycerides over the last 3 reports: 187.6 -> 131.4 -> 196.5 mg/dL (2020-06-05, 2021-04-15, 2021-06-11); direction: mixed. [C-R13, C-R14, C-R15]
- Urine Albumin/Creatinine Ratio over the last 3 reports: 1.4 -> 4.8 -> 0.6 mg/g (2019-11-08, 2020-06-05, 2021-06-11); direction: mixed. [C-R11, C-R13, C-R15]
- eGFR over the last 3 reports: 105.7 -> 70.9 -> 126.2 mL/min/1.73m2 (2020-06-05, 2021-04-15, 2021-06-11); direction: mixed. [C-R13, C-R14, C-R15]

4. MEDICATIONS AND ALLERGIES
- Medications include Simvastatin 10 MG Oral Tablet ongoing since 2008-04-18, 120 ACTUAT Fluticasone propionate 0.044 MG/ACTUAT Metered Dose Inhaler ongoing since 1952-04-22, and NDA020503 200 ACTUAT Albuterol 0.09 MG/ACTUAT Metered Dose Inhaler ongoing since 1952-04-22. [C-R01, C-R07]

5. RULE-BASED SCREENING (WHO CUT-OFFS)
- Blood-pressure screening (WHO: systolic >= 140 and/or diastolic >= 90 mmHg on two different days) is normal, with latest reading 110/84 on 2021-06-11 below 140/90. [C-R13, C-R15]
- Anaemia screening is normal, with haemoglobin 15.7 g/dL at or above 13 g/dL. [C-R15]

6. ML SCREENING ESTIMATES (NOT DIAGNOSES)
- ML screening estimate for type 2 diabetes shows Low risk (probability 0.242, Logistic Regression). [C-R02, C-R04, C-R05, C-R08, C-R15]
- SHAP: Raised the risk most: Age (71); Lowered the risk most: Glucose (100.2), BMI (27.8). [C-R02, C-R04, C-R05, C-R08, C-R15]
- Model note: Trained on 768 women of Pima heritage aged 21+; less reliable for other groups. [C-R02, C-R04, C-R05, C-R08, C-R15]
- Diabetes, Diabetic retinopathy associated with type II diabetes mellitus, Neuropathy due to type 2 diabetes mellitus, Nonproliferative diabetic retinopathy due to type 2 diabetes mellitus, Macular edema and retinopathy due to type 2 diabetes mellitus are already documented diagnoses, so this estimate of undiagnosed risk is not meaningful for this patient. [C-R02, C-R04, C-R05, C-R08, C-R15]

7. MISSING OR UNVERIFIED INFORMATION
- No allergies are recorded in the supplied records.
- ML screening estimate for chronic kidney disease not calculated: Needs Blood Urea, Urine Albumin, Urine Sugar.
- ML screening estimate for liver disease not calculated: Needs Direct Bilirubin, A/G Ratio.
- ML screening estimate for heart disease not calculated: Needs Fasting Blood Sugar.

SOURCE REPORTS
- Source reports comprise visit records and lab reports from C-R01 to C-R15 dated 1952-04-22 to 2021-06-11. [C-R01, C-R02, C-R03, C-R04, C-R05, C-R06, C-R07, C-R08, C-R09, C-R10, C-R11, C-R12, C-R13, C-R14, C-R15]

Generated from the supplied records only. ML results are screening estimates from small public datasets, not diagnoses. Clinical judgement is required.
```
