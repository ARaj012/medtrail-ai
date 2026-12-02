import pytest

from app.parse import Line, find_lab_name, find_report_date, parse_lines, parse_test_line


def one(text, conf=1.0, words=None):
    return parse_test_line(Line(text, conf, words), "2026-10-20", "City Diagnostics")


def test_contract_row():
    r, w = one("HbA1c 6.8 % 4.0 - 5.6")
    assert w == []
    assert {k: r[k] for k in ("test_name", "value", "unit", "ref_low", "ref_high", "test_date", "lab_name")} == {
        "test_name": "HbA1c", "value": 6.8, "unit": "%", "ref_low": 4.0, "ref_high": 5.6,
        "test_date": "2026-10-20", "lab_name": "City Diagnostics"}
    assert r["confidence"] == 1.0 and r["needs_review"] is False


def test_flags_and_limits():
    r, _ = one("Haemoglobin 11.2 g/dL L 12.0 - 15.5")
    assert (r["test_name"], r["value"], r["unit"], r["ref_low"], r["ref_high"]) == ("Hemoglobin", 11.2, "g/dL", 12.0, 15.5)
    r, _ = one("LDL Cholesterol 71.5 mg/dL < 100")
    assert (r["unit"], r["ref_low"], r["ref_high"]) == ("mg/dL", None, 100.0)
    r, _ = one("eGFR 104.7 mL/min/1.73m2 > 60")
    assert (r["unit"], r["ref_low"], r["ref_high"]) == ("mL/min/1.73m2", 60.0, None)


def test_value_that_is_a_limit_is_not_guessed():
    r, w = one("Urine Albumin/Creatinine Ratio < 3 mg/g < 30")
    assert r is None and "limit" in w[0]


def test_dipstick_grades():
    r, _ = one("Urine Sugar Nil")
    assert r["value"] == 0.0 and r["unit"] is None
    r, w = one("Urine Albumin Trace")
    assert r is None and "no agreed number" in w[0]


def test_wrong_unit_is_flagged_not_converted():
    r, w = one("Glucose 6.1 mmol/L 3.9 - 5.5")
    assert r["value"] == 6.1 and r["unit"] == "mmol/L"
    assert r["needs_review"] and "NOT converted" in w[0]


def test_lost_decimal_is_flagged_not_corrected():
    r, w = one("Potassium 43 mmol/L 3.5 - 5.1")
    assert r["value"] == 43.0 and r["needs_review"] and "decimal" in w[0]


def test_decimal_comma_is_flagged():
    r, w = one("eGFR 104,7 mL/min/1.73m2 > 60")
    assert r["value"] == 104.7 and r["needs_review"] and "comma" in w[0]


def test_low_ocr_confidence_on_the_number_is_flagged():
    r, _ = one("Sodium 141 mmol/L 135 - 145", conf=0.95, words=[0.97, 0.62, 0.96, 0.95, 0.95, 0.95])
    assert r["needs_review"]


def test_not_a_test_row():
    assert one("Age/Sex: 50 Y / M") == (None, [])
    assert one("Phone: 90000 00000") == (None, [])


def test_report_date_and_lab():
    lines = [Line("City Diagnostics Laboratory"), Line("Patient Name: Synthetic Patient A"),
             Line("DOB: 01/02/1970"), Line("Report Date: 15/04/2020")]
    assert find_report_date(lines) == "2020-04-15"          # DOB is skipped
    assert find_lab_name(lines) == "City Diagnostics Laboratory"
    assert find_report_date([Line("Collected on 3 Mar 2021")]) == "2021-03-03"
    assert find_report_date([Line("Date: 31/02/2021")]) is None   # impossible date


def test_whole_report_no_personal_details():
    lines = [Line(t) for t in [
        "City Diagnostics Laboratory", "Patient Name: Synthetic Patient A   Phone: 90000 00000",
        "Mr. Demo Person  UHID 1234567890", "Report Date: 20/10/2026", "Referred By: Dr. Demo",
        "Hb 11.2 g/dL 12.0 - 15.5", "HGB 11.0 g/dL 12.0 - 15.5", "Serum Amylase 80 U/L 30 - 110",
    ]]
    out = parse_lines(lines)
    text = str(out).lower()
    for secret in ("synthetic patient", "90000", "1234567890", "demo person", "dr. demo"):
        assert secret not in text
    assert [r["test_name"] for r in out["test_results"]] == ["Hemoglobin"]       # duplicate dropped
    assert any("more than once" in w for w in out["warnings"])
    assert out["unmatched_lines"] == ["Serum Amylase 80 U/L 30 - 110"]
    assert out["report_date"] == "2026-10-20"


def test_birth_date_on_the_line_after_its_label_is_never_the_report_date():
    """Found with the Kaggle noisy discharge summaries: labels and values on separate lines."""
    lines = [Line("Apollo Hospital"), Line("Patient: MRN: DOB:"),
             Line("Karan Malhotra MRN-3019284 1992-07-15"), Line("HbA1c 8.1 % 4.0 - 5.6")]
    out = parse_lines(lines)
    assert out["report_date"] is None
    assert "1992" not in str(out) and "karan" not in str(out).lower()
    lines2 = [Line("Date of Birth"), Line("15/07/1992"), Line("Report Date: 20/10/2026")]
    assert find_report_date(lines2) == "2026-10-20"


def test_sentences_are_not_returned_as_unmatched_lines():
    lines = [Line("over the past 48 hours prior to admission"), Line("Seen by Rahul Mehta on ward 3 bed 12"),
             Line("Type 2 Diabetes Mellitus (ICD-10: E11.9)"), Line("Serum Amylase 80 U/L 30 - 110"),
             Line("Lipase 25 13-60")]
    assert parse_lines(lines)["unmatched_lines"] == ["Serum Amylase 80 U/L 30 - 110", "Lipase 25 13-60"]


def test_cbc_report_with_unit_after_the_range():
    """Layout of the GNU Health sample report: Test | Result | Normal range | Units."""
    lines = [Line(t) for t in [
        "GNU Solidario Hospital", "Name Ana Betz Patient ID PAC001", "Date 2011-08-25 08:32 Age 25y Sex Female",
        "Hemoglobin 12 11.0 - 16.0 g/dL", "RBC 3.3 3.5-5.50 10^6/uL", "MCH 28 27-31 pg", "MCHC 33 32.0-36.0 g/dL",
        "LYM% 30 20-45 %", "LYM# 2 1.5-4.0 10^3/uL", "PLT 256 150-450 10^3/uL", "ESR 2 Up to 15 mm/hr",
        "BAS% i) 0-2 %"]]
    out = parse_lines(lines)
    got = {r["test_name"]: (r["value"], r["unit"], r["ref_low"], r["ref_high"]) for r in out["test_results"]}
    assert got == {
        "Hemoglobin": (12.0, "g/dL", 11.0, 16.0), "RBC": (3.3, "10^6/uL", 3.5, 5.5), "MCH": (28.0, "pg", 27.0, 31.0),
        "MCHC": (33.0, "g/dL", 32.0, 36.0), "Lymphocytes %": (30.0, "%", 20.0, 45.0),
        "Lymphocytes Absolute": (2.0, "10^3/uL", 1.5, 4.0), "Platelets": (256.0, "10^3/uL", 150.0, 450.0),
        "ESR": (2.0, "mm/hr", None, 15.0)}
    assert any("Basophils %: the result could not be read" in w for w in out["warnings"])
    assert "ana" not in str(out).lower() and out["report_date"] == "2011-08-25"


@pytest.mark.parametrize("lines, expected", [
    (["Diagnosis: Typhoid fever"], ["Typhoid fever"]),
    (["Final Diagnosis: Dengue fever (ICD-10: A90)"], ["Dengue fever"]),
    (["Patient Name: Amit Singh   Primary Diagnosis: Hyperlipidemia   ICD-10 Code: E78.5"], ["Hyperlipidemia"]),
    (["2. ADMISSION DIAGNOSIS", "Type 2 Diabetes Mellitus (ICD-10: E11.9)"], ["Type 2 Diabetes Mellitus"]),
    (["Impression: Malaria (P. vivax); Anaemia"], ["Malaria (P. vivax)", "Anaemia"]),
    (["Provisional diagnosis: viral fever"], ["viral fever"]),
    (["Diagnosis: -"], []), (["Diagnosis: pending"], []), (["Hemoglobin 12 g/dL 11 - 16"], []),
])
def test_diagnoses_written_on_the_report(lines, expected):
    out = parse_lines([Line(t) for t in lines])
    assert [d["text"] for d in out["diagnoses"]] == expected
    assert "amit" not in str(out).lower()


@pytest.mark.parametrize("printed, expected", [
    ("Primary Diagnosis: hypertipidemia", "Hyperlipidemia"),                       # one letter misread
    ("Final Diagnosis: type 2 diabetes meilitus", "Type 2 Diabetes Mellitus"),
    ("Diagnosis: hypertipidemia (1cd-10: �78.5)", "Hyperlipidemia"),          # garbled ICD code removed too
    ("Diagnosis: Typhoid fever", "Typhoid fever"),                                 # already right: unchanged
    ("Diagnosis: Hypotension", "Hypotension"),                                     # never swapped for Hypertension
    ("Diagnosis: Hypothyroidism", "Hypothyroidism"),                               # never swapped for Hyperthyroidism
    ("Diagnosis: Hepatitis 8", "Hepatitis 8"),                                     # A/B/C equally close: left alone
    ("Diagnosis: Lumbar spondylosis", "Lumbar spondylosis"),                       # not in the list: unchanged
    ("Diagnosis: Type 2 diabetes mellitus with nephropathy", "Type 2 diabetes mellitus with nephropathy"),
])
def test_diagnosis_spelling_fix(printed, expected):
    [dx] = parse_lines([Line(printed)])["diagnoses"]
    assert dx["text"] == expected
    assert dx["raw_line"].split(": ", 1)[1].split(" (")[0].lower() in printed.lower()   # printed text still shown
