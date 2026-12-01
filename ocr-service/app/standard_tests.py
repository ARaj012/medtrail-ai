"""Standard test names and units, copied from Member 5's ML service.

Source: ai-ml-service/src/prediction/predict.py (model inputs) and
ai-ml-service/src/history_analysis/build_history.py (trend/summary tests).
Spelling and case must match EXACTLY, or the ML service will not find the value.
"""

# standard name -> expected unit (None = no unit, e.g. a dipstick grade or a ratio)
STANDARD_UNITS: dict[str, str | None] = {
    # read by the risk models
    "Glucose": "mg/dL",
    "Serum Creatinine": "mg/dL",
    "Blood Urea": "mg/dL",
    "Hemoglobin": "g/dL",
    "Urine Albumin": None,          # dipstick grade as a number
    "Urine Sugar": None,            # dipstick grade as a number
    "Total Bilirubin": "mg/dL",
    "Direct Bilirubin": "mg/dL",
    "SGPT": "U/L",
    "SGOT": "U/L",
    "Alkaline Phosphatase": "U/L",
    "Total Protein": "g/dL",
    "Albumin": "g/dL",
    "A/G Ratio": None,
    "Total Cholesterol": "mg/dL",
    "Fasting Blood Sugar": "mg/dL",
    # also used for trends and summaries
    "HbA1c": "%",
    "Blood Urea Nitrogen": "mg/dL",
    "eGFR": "mL/min/1.73m2",
    "Urine Albumin/Creatinine Ratio": "mg/g",
    "Sodium": "mmol/L",
    "Potassium": "mmol/L",
    "LDL Cholesterol": "mg/dL",
    "HDL Cholesterol": "mg/dL",
    "Triglycerides": "mg/dL",
}

DIPSTICK_TESTS = {"Urine Albumin", "Urine Sugar"}
