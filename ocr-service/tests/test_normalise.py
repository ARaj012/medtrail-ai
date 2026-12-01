import pytest

from app.normalise import dipstick_value, match_test_name, normalise_unit
from app.standard_tests import STANDARD_UNITS


@pytest.mark.parametrize("raw, expected", [
    # aliases from the project document
    ("Hb", "Hemoglobin"), ("HGB", "Hemoglobin"), ("Haemoglobin", "Hemoglobin"),
    ("ALT", "SGPT"), ("AST", "SGOT"), ("SGPT (ALT)", "SGPT"), ("S.G.O.T", None),
    # common report spellings
    ("Glycated Haemoglobin (HbA1c)", None), ("HbA1c", "HbA1c"), ("Glycosylated Hemoglobin", "HbA1c"),
    ("S. Creatinine", "Serum Creatinine"), ("Creatinine", "Serum Creatinine"),
    ("BUN", "Blood Urea Nitrogen"), ("Blood Urea Nitrogen", "Blood Urea Nitrogen"),
    ("Blood Urea", "Blood Urea"), ("Urea", "Blood Urea"),
    ("FBS", "Fasting Blood Sugar"), ("Glucose Fasting", "Fasting Blood Sugar"),
    ("Random Blood Sugar", "Glucose"), ("Glucose", "Glucose"),
    ("T. Bilirubin", "Total Bilirubin"), ("Bilirubin Direct", "Direct Bilirubin"),
    ("A:G Ratio", "A/G Ratio"), ("Albumin/Globulin Ratio", "A/G Ratio"),
    ("Serum Albumin", "Albumin"), ("Urine Albumin", "Urine Albumin"),
    ("UACR", "Urine Albumin/Creatinine Ratio"), ("Urine Sugar", "Urine Sugar"),
    ("LDL Cholesterol", "LDL Cholesterol"), ("HDL-C", "HDL Cholesterol"),
    ("Cholesterol Total", "Total Cholesterol"), ("Triglycerides", "Triglycerides"),
    ("Sodium (Na+)", None), ("Serum Sodium", "Sodium"), ("Serum Potassium", "Potassium"),
    ("eGFR", "eGFR"), ("Alkaline Phosphatase", "Alkaline Phosphatase"), ("ALP", "Alkaline Phosphatase"),
    # OCR typos are fixed by the fuzzy match
    ("Hemoglobn", "Hemoglobin"), ("Triglycerdes", "Triglycerides"), ("Serum Creatinlne", "Serum Creatinine"),
    # not lab tests: must NOT match
    ("Patient Name", None), ("Referred By", None), ("Sample Collected On", None), ("", None),
])
def test_names(raw, expected):
    name, conf = match_test_name(raw)
    if expected is None and raw in ("Glycated Haemoglobin (HbA1c)", "S.G.O.T", "Sodium (Na+)"):
        # composite spellings: either the right test or nothing, NEVER a wrong test
        assert name in (None, {"Glycated Haemoglobin (HbA1c)": "HbA1c", "S.G.O.T": "SGOT",
                               "Sodium (Na+)": "Sodium"}[raw])
        return
    assert name == expected, f"{raw!r} -> {name!r}"
    if expected:
        assert 0.85 <= conf <= 1.0


@pytest.mark.parametrize("raw, must_not_be", [
    ("Blood Urea Nitrogen", "Blood Urea"),
    ("Blood Urea", "Blood Urea Nitrogen"),
    ("Urine Albumin", "Albumin"),
    ("Serum Albumin", "Urine Albumin"),
    ("Direct Bilirubin", "Total Bilirubin"),
    ("Indirect Bilirubin", "Direct Bilirubin"),
    ("Indirect Bilirubin", "Total Bilirubin"),
    ("HbA1c", "Hemoglobin"),
    ("Urine Creatinine", "Serum Creatinine"),
    ("VLDL Cholesterol", "LDL Cholesterol"),
    ("VLDL Cholesterol", "Total Cholesterol"),
    ("Glucose Post Prandial", "Glucose"),
    ("Glucose PP", "Fasting Blood Sugar"),
    ("Mean Corpuscular Hemoglobin", "Hemoglobin"),
])
def test_look_alikes_never_confused(raw, must_not_be):
    assert match_test_name(raw)[0] != must_not_be


def test_every_standard_name_matches_itself():
    for name in STANDARD_UNITS:
        assert match_test_name(name) == (name, 1.0), name


@pytest.mark.parametrize("raw_unit, test, unit, warns", [
    ("mg/dl", "Glucose", "mg/dL", False),
    ("MG/DL", "Glucose", "mg/dL", False),
    ("gm/dl", "Hemoglobin", "g/dL", False),
    ("gm%", "Hemoglobin", "g/dL", False),
    ("IU/L", "SGPT", "U/L", False),
    ("mEq/L", "Sodium", "mmol/L", False),
    ("%", "HbA1c", "%", False),
    ("mL/min/1.73 m2", "eGFR", "mL/min/1.73m2", False),
    ("mmol/L", "Glucose", "mmol/L", True),        # different unit: kept, flagged, NOT converted
    ("umol/L", "Serum Creatinine", "umol/L", True),
    ("g/L", "Total Protein", "g/L", True),
    (None, "Glucose", None, True),                 # missing unit is flagged
    (None, "A/G Ratio", None, False),              # no unit expected
])
def test_units(raw_unit, test, unit, warns):
    got_unit, warning = normalise_unit(raw_unit, test)
    assert got_unit == unit
    assert (warning is not None) == warns


def test_dipstick():
    assert dipstick_value("Urine Sugar", "Nil") == 0.0
    assert dipstick_value("Urine Albumin", "++") == 2.0
    assert dipstick_value("Urine Albumin", "Trace") is None   # no agreed number: not guessed
    assert dipstick_value("Glucose", "++") is None


@pytest.mark.parametrize("raw, expected", [
    ("RBC", "RBC"), ("Total RBC Count", "RBC"), ("HCT", "Hematocrit"), ("PCV", "Hematocrit"),
    ("MCV", "MCV"), ("MCH", "MCH"), ("MCHC", "MCHC"), ("RDW-CV", "RDW-CV"), ("RDW-SD", "RDW-SD"),
    ("WBC", "WBC"), ("Total Leucocyte Count", "WBC"), ("NEU%", "Neutrophils %"), ("Neutrophils", "Neutrophils %"),
    ("LYM%", "Lymphocytes %"), ("LYM#", "Lymphocytes Absolute"), ("GRA#", "Granulocytes Absolute"),
    ("Absolute Neutrophil Count", "Neutrophils Absolute"), ("PLT", "Platelets"), ("Platelet Count", "Platelets"),
    ("ESR", "ESR"), ("PPBS", "Postprandial Blood Sugar"), ("Glucose PP", "Postprandial Blood Sugar"),
    ("TSH", "TSH"), ("Free T4", "Free T4"), ("T4", "Total T4"), ("Vitamin D3", "Vitamin D"),
    ("Vitamin B12", "Vitamin B12"), ("Serum Uric Acid", "Uric Acid"), ("Indirect Bilirubin", "Indirect Bilirubin"),
    ("GGT", "GGT"), ("Serum Globulin", "Globulin"), ("VLDL Cholesterol", "VLDL Cholesterol"),
])
def test_extra_tests(raw, expected):
    assert match_test_name(raw)[0] == expected


@pytest.mark.parametrize("raw, must_not_be", [
    ("MCHC", "MCH"), ("MCH", "MCHC"), ("RBC", "WBC"), ("WBC", "RBC"), ("LYM#", "Lymphocytes %"),
    ("LYM%", "Lymphocytes Absolute"), ("RDW-SD", "RDW-CV"), ("Free T3", "Total T3"), ("TIBC", "Iron"),
    ("Mean Platelet Volume", "Platelets"), ("Globulin", "Albumin"), ("Indirect Bilirubin", "Direct Bilirubin"),
    ("Unconjugated Bilirubin", "Direct Bilirubin"), ("Glucose PP", "Glucose"), ("MCH", "Hemoglobin"),
])
def test_extra_look_alikes(raw, must_not_be):
    assert match_test_name(raw)[0] != must_not_be


@pytest.mark.parametrize("raw_unit, test, unit, warns", [
    ("10^3/uL", "WBC", "10^3/uL", False), ("10% 3/uL", "WBC", "10^3/uL", False),
    ("10* 3/uL", "Platelets", "10^3/uL", False), ("10% 6fuL", "RBC", "10^6/uL", False),
    ("thou/uL", "Platelets", "10^3/uL", False), ("lakh/cumm", "Platelets", "lakh/cumm", True),
    ("fl", "MCV", "fL", False), ("mm/1st hr", "ESR", "mm/hr", False), ("mIU/L", "TSH", "uIU/mL", False),
])
def test_extra_units(raw_unit, test, unit, warns):
    got, warning = normalise_unit(raw_unit, test)
    assert got == unit and (warning is not None) == warns
