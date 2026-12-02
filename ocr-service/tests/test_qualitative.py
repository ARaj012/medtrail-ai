"""Positive / Negative tests (synthetic lines only)."""

import pytest

from app.parse import Line, parse_lines
from app.qualitative import QUALITATIVE_TESTS


def q(lines):
    out = parse_lines([Line(t) for t in lines], report_date_hint="2026-11-20")
    return {r["test_name"]: (r["result"], r["detail"]) for r in out["qualitative_results"]}, out


@pytest.mark.parametrize("line, name, result, detail", [
    ("Dengue NS1 Antigen        Negative", "Dengue NS1 Antigen", "negative", None),
    ("Dengue NS1 Antigen   0.45 Index   Negative   < 0.9", "Dengue NS1 Antigen", "negative", None),
    ("DENGUE NS1 AG : POSITIVE", "Dengue NS1 Antigen", "positive", None),
    ("Dengue IgM       Non-Reactive", "Dengue IgM", "negative", None),
    ("Dengue IgG       Reactive", "Dengue IgG", "positive", None),
    ("Malaria Parasite (MP)   Not seen", "Malaria Parasite (Smear)", "negative", None),
    ("Smear for MP: Ring forms of P. vivax seen", "Malaria Parasite (Smear)", "positive", "P. vivax"),
    ("Malaria Parasite: No malarial parasite seen", "Malaria Parasite (Smear)", "negative", None),
    ("Plasmodium falciparum    Not Detected", "Malaria Antigen (P. falciparum)", "negative", None),
    ("Plasmodium vivax         Detected", "Malaria Antigen (P. vivax)", "positive", None),
    ("S. Typhi O      1:160", "Widal: S. Typhi O", None, "1:160"),
    ("S. Typhi H      1:80    Positive", "Widal: S. Typhi H", "positive", "1:80"),
    ("Widal test: Weakly positive", "Widal Test", "positive", "weak"),
    ("HBsAg (Card test)   Non Reactive", "HBsAg", "negative", None),
    ("Anti HCV            Negative", "Anti-HCV", "negative", None),
    ("Typhidot IgM        Positive", "Typhidot IgM", "positive", None),
    ("Chikungunya IgM     Equivocal", "Chikungunya IgM", "equivocal", None),
    ("Scrub Typhus IgM    -ve", "Scrub Typhus IgM", "negative", None),
    ("Leptospira IgM      +ve", "Leptospira IgM", "positive", None),
])
def test_word_results(line, name, result, detail):
    rows, out = q([line])
    assert rows == {name: (result, detail)}
    assert out["test_results"] == []          # never also read as a number result


def test_result_on_the_next_line():
    rows, _ = q(["Dengue NS1 Antigen", "Negative"])
    assert rows == {"Dengue NS1 Antigen": ("negative", None)}


def test_titre_only_needs_the_patient():
    rows, out = q(["S. Paratyphi AH   1:40"])
    assert rows == {"Widal: S. Paratyphi AH": (None, "1:40")}
    [row] = out["qualitative_results"]
    assert row["needs_review"] is True
    assert any("choose it from your paper" in w for w in out["warnings"])


@pytest.mark.parametrize("line", [
    "NS1 antigen positive indicates early dengue infection",          # a note, not a result
    "Interpretation: Reactive result should be confirmed",
    "Final Diagnosis: Dengue fever, NS1 positive",                     # a diagnosis line
    "WIDAL TEST",                                                      # a heading alone
    "Method: Immunochromatography (Dengue NS1 kit)",
    "Patient Name: Asha Malaria Positive",                             # no test alias
])
def test_notes_and_headings_are_not_results(line):
    rows, _ = q([line])
    assert rows == {}


def test_numbers_still_read_next_to_word_results():
    rows, out = q(["Hemoglobin  11.2 g/dL  12.0 - 15.5", "Dengue NS1 Antigen  Positive", "Platelet count 95 10^3/uL 150 - 450"])
    assert rows == {"Dengue NS1 Antigen": ("positive", None)}
    assert {r["test_name"] for r in out["test_results"]} == {"Hemoglobin", "Platelets"}


def test_no_free_text_in_detail():
    rows, _ = q(["Malaria Parasite: seen, call Dr Rao 9876543210"])
    [(result, detail)] = rows.values()
    assert result == "positive" and detail is None


def test_same_names_as_the_backend():
    # backend/supabase/functions/_shared/qualitative.ts must list exactly these names
    import pathlib
    import re
    ts = pathlib.Path(__file__).resolve().parents[2] / "backend/supabase/functions/_shared/qualitative.ts"
    if not ts.exists():
        pytest.skip("backend folder not available (e.g. inside the OCR Docker image)")
    block = ts.read_text(encoding="utf-8").split("QUALITATIVE_TESTS = [", 1)[1].split("];", 1)[0]
    assert sorted(re.findall(r'"([^"]+)"', block)) == sorted(QUALITATIVE_TESTS)
