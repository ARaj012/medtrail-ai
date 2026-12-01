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

# Common tests on Indian lab reports that the risk models do NOT read. They are still extracted, so the
# patient sees the whole report, the trends module can follow them over time and the doctor sees them.
# Names follow common lab usage; units are the usual reporting units (any other unit is kept and flagged,
# never converted).
EXTRA_UNITS: dict[str, str | None] = {
    # complete blood count
    "RBC": "10^6/uL",
    "Hematocrit": "%",
    "MCV": "fL",
    "MCH": "pg",
    "MCHC": "g/dL",
    "RDW-CV": "%",
    "RDW-SD": "fL",
    "WBC": "10^3/uL",
    "Neutrophils %": "%",
    "Lymphocytes %": "%",
    "Monocytes %": "%",
    "Eosinophils %": "%",
    "Basophils %": "%",
    "Neutrophils Absolute": "10^3/uL",
    "Lymphocytes Absolute": "10^3/uL",
    "Monocytes Absolute": "10^3/uL",
    "Eosinophils Absolute": "10^3/uL",
    "Basophils Absolute": "10^3/uL",
    "Granulocytes Absolute": "10^3/uL",
    "Platelets": "10^3/uL",
    "ESR": "mm/hr",
    # sugar, thyroid, vitamins, minerals
    "Postprandial Blood Sugar": "mg/dL",
    "TSH": "uIU/mL",
    "Free T3": "pg/mL",
    "Free T4": "ng/dL",
    "Total T3": "ng/dL",
    "Total T4": "ug/dL",
    "Vitamin D": "ng/mL",
    "Vitamin B12": "pg/mL",
    "Ferritin": "ng/mL",
    "Iron": "ug/dL",
    "Calcium": "mg/dL",
    "Phosphorus": "mg/dL",
    "Chloride": "mmol/L",
    "Uric Acid": "mg/dL",
    # liver and lipid extras
    "Indirect Bilirubin": "mg/dL",
    "GGT": "U/L",
    "Globulin": "g/dL",
    "VLDL Cholesterol": "mg/dL",
}

ALL_UNITS: dict[str, str | None] = {**STANDARD_UNITS, **EXTRA_UNITS}

DIPSTICK_TESTS = {"Urine Albumin", "Urine Sugar"}
