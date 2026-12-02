"""Turns text lines of a lab report into data-contract test results (Member 4).

A typical line:   "Hemoglobin   11.2   g/dL   L   12.0 - 15.5"
                   name         value  unit  flag  reference range

PRIVACY: only recognised lab-test rows, the report date and the lab name are returned.
Patient name, address, phone, ids and doctor names are never returned, even when printed.
Lines that were not recognised are returned only if they look like a test row, and with
long numbers (phones, ids) and e-mails removed.
"""

from __future__ import annotations

import re
from dataclasses import dataclass
from datetime import date

from .diagnosis_names import correct_diagnosis
from .qualitative import find_qualitative
from .normalise import dipstick_value, match_test_name, normalise_unit
from .standard_tests import DIPSTICK_TESTS

REVIEW_BELOW = 0.80  # confidence under this is highlighted on the patient's confirm screen


@dataclass
class Line:
    text: str
    confidence: float = 1.0  # average OCR confidence 0-1 (1.0 for text copied from a digital PDF)
    word_confidences: list[float] | None = None   # one per word of `text` (OCR only)

    def word_confidence(self, index: int) -> float:
        if self.word_confidences and len(self.word_confidences) == len(self.text.split()):
            return self.word_confidences[index]
        return self.confidence


VALUE_MIN_CONFIDENCE = 0.90   # Tesseract confidence for the number itself; below -> highlight


_NUM = r"\d{1,3}(?:,\d{3})+(?:\.\d+)?|\d+(?:\.\d+)?"
_VALUE_RE = re.compile(rf"^(?:{_NUM})$")
_DECIMAL_COMMA_RE = re.compile(r"^\d+,\d{1,2}$")
_RANGE_RE = re.compile(rf"({_NUM})\s*(?:-|–|—|to)\s*({_NUM})")
_UPPER_RE = re.compile(rf"(?:<|≤|<=|upto|up to|below)\s*({_NUM})", re.I)
_LOWER_RE = re.compile(rf"(?:>|≥|>=|above)\s*({_NUM})", re.I)
_FLAGS = {"h", "l", "high", "low", "*", "**", "hi", "lo", "(h)", "(l)", "abnormal", "normal"}
_DIPSTICK_TOKENS = {"nil", "negative", "neg", "absent", "trace", "+", "++", "+++", "++++", "1+", "2+", "3+", "4+"}


def _num(text: str) -> float:
    return float(text.replace(",", ""))


def _far_outside_range(value: float, low: float | None, high: float | None) -> bool:
    """More than 2.5x the top of the range, or less than 1/2.5 of the bottom."""
    if high is not None and high > 0 and value > 2.5 * high:
        return True
    if low is not None and low > 0 and value < low / 2.5:
        return True
    return False


def _looks_like_lost_decimal(value: float, low: float | None, high: float | None) -> bool:
    """True when the value is >= 5x the top of the printed range but value/10 or value/100 would
    sit inside (or just around) the range: the typical sign of a missing decimal point."""
    top = high if high is not None else low
    if top is None or top <= 0 or value < 5 * top:
        return False
    lo = (low if low is not None else 0) * 0.5
    hi = (high if high is not None else low * 3) * 1.5
    return any(lo <= value / d <= hi for d in (10, 100))


def parse_test_line(line: Line, test_date: str | None, lab_name: str | None) -> tuple[dict | None, list[str]]:
    """Returns (result or None, warnings)."""
    tokens = line.text.split()
    # the value is the first plain number (or dipstick grade) after at least one name word
    decimal_comma = False
    for i, tok in enumerate(tokens):
        if i == 0:
            continue
        clean_tok = tok.strip(":")
        if _DECIMAL_COMMA_RE.match(clean_tok):           # "104,7" (OCR or European style)
            tokens[i] = clean_tok = clean_tok.replace(",", ".")
            decimal_comma = True
        if _VALUE_RE.match(clean_tok) or clean_tok.lower() in _DIPSTICK_TOKENS:
            value_idx = i
            break
        if re.match(rf"^[<>≤≥]=?(?:{_NUM})$", clean_tok) or clean_tok in ("<", ">"):
            # "< 0.5" is a limit, not a value: never guessed
            name, _ = match_test_name(" ".join(tokens[:i]))
            return None, ([f"{name}: value is a limit ('{' '.join(tokens[i:i+2])}'), not a number; enter it by hand."]
                          if name else [])
    else:
        # A known test whose result could not be read (e.g. "BAS% i) 0-2 %": the 0 was misread).
        # Say so, instead of dropping the row silently. Never guessed.
        if re.search(r"\d", line.text) and len(tokens) <= 10:
            for n in range(1, min(4, len(tokens)) + 1):
                name, _ = match_test_name(" ".join(tokens[:n]))
                if name:
                    return None, [f"{name}: the result could not be read; please enter it by hand."]
        return None, []

    raw_name = " ".join(tokens[:value_idx]).strip(" :-")
    standard, name_conf = match_test_name(raw_name)
    if not standard:
        return None, []

    raw_value = tokens[value_idx].strip(":")
    warnings: list[str] = []
    if standard in DIPSTICK_TESTS and not _VALUE_RE.match(raw_value):
        value = dipstick_value(standard, raw_value)
        if value is None:
            return None, [f"{standard}: result '{raw_value}' has no agreed number; enter it by hand."]
    elif _VALUE_RE.match(raw_value):
        value = _num(raw_value)
    else:
        return None, [f"{standard}: result '{raw_value}' is not a number."]

    # unit = tokens after the value, before the reference range, skipping H/L flags
    rest = tokens[value_idx + 1:]
    unit_tokens: list[str] = []
    j = 0
    while j < len(rest):
        t = rest[j]
        if t.lower() in _FLAGS:
            j += 1
            continue
        starts_range = (
            _VALUE_RE.match(t)                                   # "70"
            or re.match(rf"^(?:{_NUM})\s*[-–]", t)               # "70-99"
            or t[0] in "<>≤≥"                                    # "<", "> 60", "<200"
            or (t[0] == "(" and re.search(r"\d", t))             # "(70-99)"
            or t.lower() in ("upto", "up", "below", "above")
        )
        if starts_range:
            break
        unit_tokens.append(t)
        j += 1
    range_text = " ".join(rest[j:])

    ref_low = ref_high = None
    range_end = 0
    if m := _RANGE_RE.search(range_text):
        ref_low, ref_high = _num(m.group(1)), _num(m.group(2))
        range_end = m.end()
        if ref_low > ref_high:
            ref_low = ref_high = None
            warnings.append(f"{standard}: reference range could not be read.")
    elif m := _UPPER_RE.search(range_text):
        ref_high = _num(m.group(1))
        range_end = m.end()
    elif m := _LOWER_RE.search(range_text):
        ref_low = _num(m.group(1))
        range_end = m.end()

    # Many reports print the unit AFTER the range ("Hemoglobin 12 11.0 - 16.0 g/dL").
    if not unit_tokens and range_end:
        after = [t for t in range_text[range_end:].split() if t.lower() not in _FLAGS and t not in "-–)"]
        unit_tokens = after[:3]
    unit, unit_warning = normalise_unit(" ".join(unit_tokens) or None, standard)

    value_conf = line.word_confidence(value_idx)
    confidence = round(min(name_conf, line.confidence, value_conf), 2)
    if value_conf < VALUE_MIN_CONFIDENCE:
        confidence = min(confidence, 0.7)
    if unit_warning:
        warnings.append(unit_warning)
        confidence = min(confidence, 0.6)
    if decimal_comma:
        warnings.append(f"{standard}: the value was printed with a comma ({value:g}); please check it.")
        confidence = min(confidence, 0.5)
    if _looks_like_lost_decimal(value, ref_low, ref_high):
        # OCR often drops a decimal point (4.3 -> 43). Never corrected, only highlighted.
        warnings.append(f"{standard}: {value:g} is far outside the printed range; "
                        f"please check the decimal point.")
        confidence = min(confidence, 0.5)
    elif _far_outside_range(value, ref_low, ref_high):
        # A reading check, not a medical judgement: very unusual numbers are often misread digits.
        warnings.append(f"{standard}: {value:g} is far from the printed range; please check it against the report.")
        confidence = min(confidence, 0.6)

    return {
        "test_name": standard,
        "raw_name": raw_name,
        "value": value,
        "unit": unit,
        "ref_low": ref_low,
        "ref_high": ref_high,
        "test_date": test_date,
        "lab_name": lab_name,
        "confidence": confidence,
        "needs_review": confidence < REVIEW_BELOW,
    }, warnings


# ---------------------------------------------------------------------------
# Report-level fields
# ---------------------------------------------------------------------------
_MONTHS = {m: i for i, m in enumerate(
    ["jan", "feb", "mar", "apr", "may", "jun", "jul", "aug", "sep", "oct", "nov", "dec"], start=1)}
_DATE_LABEL = re.compile(r"(report(?:ed)?|collect(?:ed|ion)?|sample|test|received|date)", re.I)
_DATE_PATTERNS = [
    (re.compile(r"\b(\d{4})-(\d{1,2})-(\d{1,2})\b"), "ymd"),
    (re.compile(r"\b(\d{1,2})[/.\-](\d{1,2})[/.\-](\d{4})\b"), "dmy"),   # ASSUMPTION: Indian day/month/year
    (re.compile(r"\b(\d{1,2})[\s\-/]([A-Za-z]{3})[A-Za-z]*[\s\-/,]+(\d{4})\b"), "dMy"),
]


def _find_date(text: str) -> str | None:
    for pattern, kind in _DATE_PATTERNS:
        for m in pattern.finditer(text):
            try:
                if kind == "ymd":
                    d = date(int(m.group(1)), int(m.group(2)), int(m.group(3)))
                elif kind == "dmy":
                    d = date(int(m.group(3)), int(m.group(2)), int(m.group(1)))
                else:
                    month = _MONTHS.get(m.group(2)[:3].lower())
                    if not month:
                        continue
                    d = date(int(m.group(3)), month, int(m.group(1)))
            except ValueError:
                continue
            if date(1990, 1, 1) <= d <= date.today():
                return d.isoformat()
    return None


_BIRTH = re.compile(r"\b(birth|dob|d\.o\.b|born)\b", re.I)
_REPORT_LABEL = re.compile(r"\b(report(?:ed)?|collect(?:ed|ion)?|sample|received|admission|discharge)\b", re.I)
_PERSON_ID = re.compile(r"\b(mrn|uhid|patient\s*id|guarantor)\b", re.I)


def find_report_date(lines: list[Line]) -> str | None:
    """Prefers a date on a line that says report/collected/sample date. Never uses a date of birth:
    skips lines that say birth/DOB, lines with a patient identifier (MRN, UHID), and the line just
    AFTER a birth label (forms often print labels on one line and the values on the next; found
    with the Kaggle noisy discharge summaries)."""
    skip = set()
    for i, ln in enumerate(lines):
        if _BIRTH.search(ln.text):
            skip.add(i)
            # a label without its date: the date of birth is printed on the next line
            nxt = lines[i + 1].text if i + 1 < len(lines) else ""
            if not _find_date(ln.text) and not _REPORT_LABEL.search(nxt):
                skip.add(i + 1)
        if _PERSON_ID.search(ln.text):
            skip.add(i)
    candidates = [ln.text for i, ln in enumerate(lines) if i not in skip]
    for text in candidates:
        if _DATE_LABEL.search(text) and (d := _find_date(text)):
            return d
    for text in candidates:
        if d := _find_date(text):
            return d
    return None


_LAB_WORDS = re.compile(r"\b(lab|labs|laboratory|laboratories|diagnostic|diagnostics|pathology|path\s*lab|"
                        r"hospital|clinic|healthcare|medical\s+cent(?:re|er))\b", re.I)
_PII = re.compile(r"\b(name|patient|mr\.?|mrs\.?|ms\.?|age|sex|gender|dob|birth|address|phone|mobile|"
                  r"tel|email|ref(?:erred)?\s*by|dr\.?|uhid|mrn|id\s*no|aadhaar|abha)\b", re.I)


def find_lab_name(lines: list[Line]) -> str | None:
    """The first header line (top 8) that names a lab/hospital and has no personal details."""
    for ln in lines[:8]:
        text = ln.text.strip()
        if _LAB_WORDS.search(text) and not _PII.search(text) and not re.search(r"\d{5,}|@", text):
            return re.sub(r"\s+", " ", text)[:120]
    return None


_UNIT_HINT = re.compile(r"(%|/|\bmg\b|\bg\b|\bu\b|\biu\b|mmol|mEq|ng|pg|fl\b|cells|x\s?10)", re.I)
_RANGE_HINT = re.compile(rf"(?:{_NUM})\s*(?:-|–|to)\s*(?:{_NUM})|[<>≤≥]\s*(?:{_NUM})")


def safe_unmatched(text: str) -> str | None:
    """Keeps an unrecognised line only if it really looks like a test row (words, then a number, then
    a unit or a reference range) and has no personal details. Ordinary sentences are dropped, so a
    name inside running text can never come back to the website."""
    if _PII.search(text) or _PERSON_ID.search(text) or "@" in text or _find_date(text):
        return None
    m = re.match(rf"^\s*[A-Za-z][A-Za-z0-9 .,()/'-]*?\s+({_NUM})\b(.*)$", text)
    if not m or len(text.split()) > 12:
        return None
    rest = m.group(2)
    if not (_UNIT_HINT.search(rest) or _RANGE_HINT.search(rest)):
        return None
    text = re.sub(r"\d{6,}", "[number removed]", text)
    return re.sub(r"\s+", " ", text).strip()[:120]


# ---------------------------------------------------------------------------
# Diagnoses written by the doctor ("Diagnosis: Typhoid fever"). MedTrail only READS them; the patient
# confirms before anything is saved. Only the diagnosis text is returned, never the rest of the line
# (which may hold a name on forms printed in columns).
# ---------------------------------------------------------------------------
_DX_LABEL = re.compile(
    r"(?:\b(?:final|provisional|primary|secondary|admission|admitting|discharge|clinical|working)\s+)?"
    r"\b(?:diagnosis|diagnoses|impression)\b\s*(?:[:\-–]\s*|$)", re.I)
_NEXT_LABEL = re.compile(r"\s+[A-Z][A-Za-z0-9 /.\-]{1,30}:\s")     # start of the next "Label:" in the same line
_CODE = re.compile(r"\(?\s*\b[IL1]CD[- ]?(?:9|10|11)?\b[^)]*\)?|\b[A-Z]\d{2}(?:\.\d{1,2})?\b", re.I)
_EMPTY = {"", "-", "nil", "none", "na", "n/a", "not applicable", "pending", "awaited", "to be confirmed",
          "under evaluation", "under investigation", "?"}


def _clean_dx(text: str) -> str | None:
    text = _NEXT_LABEL.split(text, maxsplit=1)[0]
    text = _CODE.sub(" ", text)
    text = re.sub(r"\(\s*\)", " ", text)                             # brackets emptied by code removal
    text = re.sub(r"\s+", " ", text).strip(" .,;:-–")
    if text.count("(") > text.count(")"):
        text += ")"
    if text.lower() in _EMPTY or len(text) < 3 or len(text) > 120:
        return None
    if _PII.search(text) or re.search(r"\d{5,}|@", text) or not re.search(r"[A-Za-z]{3,}", text):
        return None
    return text


def find_diagnoses(lines: list[Line]) -> list[dict]:
    found: list[dict] = []
    seen: set[str] = set()
    for i, ln in enumerate(lines):
        m = _DX_LABEL.search(ln.text)
        if not m:
            continue
        label = m.group(0).strip(" :-–")
        after = ln.text[m.end():]
        conf = ln.confidence
        # label alone on its line ("2. ADMISSION DIAGNOSIS"): the diagnosis is on the next line
        if not after.strip() and i + 1 < len(lines) and not _DX_LABEL.search(lines[i + 1].text):
            after, conf = lines[i + 1].text, min(conf, lines[i + 1].confidence)
        for part in re.split(r";|\s+\+\s+", after):
            text = _clean_dx(part)
            if not text:
                continue
            # known spelling for a near-certain OCR misreading; the printed text stays in raw_line
            fixed = correct_diagnosis(text)
            if fixed.lower() not in seen:
                seen.add(fixed.lower())
                found.append({"text": fixed, "raw_line": f"{label}: {text}", "confidence": round(conf, 2)})
    return found[:10]


def parse_lines(lines: list[Line], report_date_hint: str | None = None) -> dict:
    """Parses all lines of a report into the /ocr/extract answer."""
    report_date = find_report_date(lines) or report_date_hint
    lab_name = find_lab_name(lines)
    results: list[dict] = []
    seen: set[str] = set()
    unmatched: list[str] = []
    warnings: list[str] = []

    if not report_date:
        warnings.append("No report date found; please enter it.")

    # Positive/Negative tests first; their lines are not read again as number results
    qualitative, used = find_qualitative(lines, report_date, lab_name)
    for idx, ln in enumerate(lines):
        if idx in used:
            continue
        result, line_warnings = parse_test_line(ln, report_date, lab_name)
        warnings.extend(line_warnings)
        if result is None:
            if not line_warnings and (u := safe_unmatched(ln.text)):
                unmatched.append(u)
            continue
        if result["test_name"] in seen:
            warnings.append(f"{result['test_name']} appears more than once; only the first value was kept.")
            continue
        seen.add(result["test_name"])
        results.append(result)

    diagnoses = find_diagnoses(lines)
    for q in qualitative:
        if q["result"] is None:
            warnings.append(f"{q['test_name']}: no Positive/Negative word is printed"
                            f"{' (only ' + q['detail'] + ')' if q['detail'] else ''}; choose it from your paper.")
    if not results and not diagnoses and not qualitative:
        warnings.append("No lab values were recognised. The patient can enter them by hand.")
    return {
        "lab_name": lab_name,
        "report_date": report_date,
        "test_results": results,
        "qualitative_results": qualitative,
        "diagnoses": diagnoses,
        "unmatched_lines": unmatched[:30],
        "warnings": warnings,
    }
