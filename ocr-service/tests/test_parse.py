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
        "Hb 11.2 g/dL 12.0 - 15.5", "HGB 11.0 g/dL 12.0 - 15.5", "Vitamin B12 450 pg/mL 200 - 900",
    ]]
    out = parse_lines(lines)
    text = str(out).lower()
    for secret in ("synthetic patient", "90000", "1234567890", "demo person", "dr. demo"):
        assert secret not in text
    assert [r["test_name"] for r in out["test_results"]] == ["Hemoglobin"]       # duplicate dropped
    assert any("more than once" in w for w in out["warnings"])
    assert out["unmatched_lines"] == ["Vitamin B12 450 pg/mL 200 - 900"]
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
             Line("Type 2 Diabetes Mellitus (ICD-10: E11.9)"), Line("Vitamin D 18.2 ng/mL 30 - 100"),
             Line("Ferritin 25 30-400")]
    assert parse_lines(lines)["unmatched_lines"] == ["Vitamin D 18.2 ng/mL 30 - 100", "Ferritin 25 30-400"]
