"""Test-name and unit normalisation.

match_test_name("Haemoglobin") -> ("Hemoglobin", 1.0)
match_test_name("Hemoglobn")   -> ("Hemoglobin", 0.9x)   (OCR typo, fuzzy match)
match_test_name("Patient Name") -> (None, 0.0)

Rules:
1. Exact alias match first (confidence 1.0).
2. Otherwise RapidFuzz fuzzy match against all aliases; accepted only at score >= 85.
3. GUARD RULES are checked for every match: look-alike tests (Blood Urea vs Blood Urea
   Nitrogen, Albumin vs Urine Albumin, Total vs Direct Bilirubin, ...) are told apart by
   key words. A fuzzy match that breaks a guard is rejected, never guessed.
Units are never silently converted: only notations that mean the same unit are tidied
(mg/dl -> mg/dL, IU/L -> U/L, mEq/L -> mmol/L for sodium/potassium, gm% -> g/dL for
haemoglobin). Any other unit is kept as printed and flagged.
"""

from __future__ import annotations

import re

from rapidfuzz import fuzz, process

from .standard_tests import ALL_UNITS, DIPSTICK_TESTS

# ---------------------------------------------------------------------------
# Aliases. The first four groups (Hb/HGB/Haemoglobin, ALT, AST) come from the project
# document; the rest are common spellings on Indian lab reports added for this project.
# Keys are written in the normalised form produced by _clean().
# ---------------------------------------------------------------------------
_ALIASES: dict[str, list[str]] = {
    "Hemoglobin": ["hemoglobin", "haemoglobin", "hb", "hgb", "hb haemoglobin", "hemoglobin hb", "haemoglobin hb"],
    "SGPT": ["sgpt", "alt", "sgpt alt", "alt sgpt", "alanine aminotransferase", "alanine transaminase"],
    "SGOT": ["sgot", "ast", "sgot ast", "ast sgot", "aspartate aminotransferase", "aspartate transaminase"],
    "Glucose": ["glucose", "blood glucose", "random blood sugar", "rbs", "blood sugar random", "glucose random",
                "random glucose", "plasma glucose random"],
    "Fasting Blood Sugar": ["fasting blood sugar", "fbs", "blood sugar fasting", "fasting glucose",
                            "glucose fasting", "fasting plasma glucose", "fpg", "plasma glucose fasting"],
    "HbA1c": ["hba1c", "hb a1c", "glycated hemoglobin", "glycated haemoglobin", "glycosylated hemoglobin",
              "glycosylated haemoglobin", "a1c", "hba1c glycated hemoglobin"],
    "Serum Creatinine": ["serum creatinine", "creatinine", "s creatinine", "creatinine serum"],
    "Blood Urea": ["blood urea", "urea", "serum urea", "urea serum"],
    "Blood Urea Nitrogen": ["blood urea nitrogen", "bun", "urea nitrogen", "serum urea nitrogen"],
    "eGFR": ["egfr", "estimated gfr", "estimated glomerular filtration rate", "egfr ckd epi"],
    "Urine Albumin/Creatinine Ratio": ["urine albumin/creatinine ratio", "urine albumin creatinine ratio", "uacr",
                                       "acr", "microalbumin/creatinine ratio", "microalbumin creatinine ratio",
                                       "urine acr"],
    "Urine Albumin": ["urine albumin", "albumin urine", "urine protein albumin"],
    "Urine Sugar": ["urine sugar", "urine glucose", "sugar urine", "glucose urine"],
    "Total Bilirubin": ["total bilirubin", "bilirubin total", "t bilirubin", "serum bilirubin total"],
    "Direct Bilirubin": ["direct bilirubin", "bilirubin direct", "d bilirubin", "conjugated bilirubin"],
    "Alkaline Phosphatase": ["alkaline phosphatase", "alp", "alk phos", "alk phosphatase", "serum alkaline phosphatase"],
    "Total Protein": ["total protein", "total proteins", "protein total", "serum total protein"],
    "Albumin": ["albumin", "serum albumin", "albumin serum"],
    "A/G Ratio": ["a/g ratio", "ag ratio", "a:g ratio", "albumin/globulin ratio", "albumin globulin ratio"],
    "Total Cholesterol": ["total cholesterol", "cholesterol total", "serum cholesterol", "cholesterol"],
    "LDL Cholesterol": ["ldl cholesterol", "ldl", "ldl c", "cholesterol ldl", "ldl cholesterol direct"],
    "HDL Cholesterol": ["hdl cholesterol", "hdl", "hdl c", "cholesterol hdl"],
    "Triglycerides": ["triglycerides", "triglyceride", "tg", "serum triglycerides"],
    "Sodium": ["sodium", "na", "serum sodium", "na+"],
    "Potassium": ["potassium", "k", "serum potassium", "k+"],
    # ---- extra tests (not read by the risk models; see standard_tests.EXTRA_UNITS) ----
    "RBC": ["rbc", "rbc count", "red blood cells", "red blood cell count", "total rbc count", "erythrocyte count",
            "erythrocytes"],
    "Hematocrit": ["hct", "hematocrit", "haematocrit", "pcv", "packed cell volume"],
    "MCV": ["mcv", "mean corpuscular volume", "mean cell volume"],
    "MCH": ["mch", "mean corpuscular hemoglobin", "mean corpuscular haemoglobin", "mean cell hemoglobin"],
    "MCHC": ["mchc", "mean corpuscular hemoglobin concentration", "mean corpuscular haemoglobin concentration",
             "mean cell hemoglobin concentration"],
    "RDW-CV": ["rdw cv", "rdw", "red cell distribution width", "rdw cv%"],
    "RDW-SD": ["rdw sd", "red cell distribution width sd"],
    "WBC": ["wbc", "wbc count", "total wbc count", "white blood cells", "white blood cell count", "tlc",
            "total leucocyte count", "total leukocyte count", "leucocytes", "leukocytes"],
    "Neutrophils %": ["neu%", "neutrophils", "neutrophil", "neutrophils %", "neutrophil %", "polymorphs", "neut%"],
    "Lymphocytes %": ["lym%", "lymphocytes", "lymphocyte", "lymphocytes %", "lymph%"],
    "Monocytes %": ["mon%", "mono%", "monocytes", "monocyte", "monocytes %"],
    "Eosinophils %": ["eos%", "eosinophils", "eosinophil", "eosinophils %"],
    "Basophils %": ["bas%", "baso%", "basophils", "basophil", "basophils %"],
    "Neutrophils Absolute": ["neu#", "anc", "absolute neutrophil count", "neutrophils absolute", "neutrophils abs"],
    "Lymphocytes Absolute": ["lym#", "alc", "absolute lymphocyte count", "lymphocytes absolute", "lymphocytes abs"],
    "Monocytes Absolute": ["mon#", "absolute monocyte count", "monocytes absolute", "monocytes abs"],
    "Eosinophils Absolute": ["eos#", "aec", "absolute eosinophil count", "eosinophils absolute", "eosinophils abs"],
    "Basophils Absolute": ["bas#", "absolute basophil count", "basophils absolute", "basophils abs"],
    "Granulocytes Absolute": ["gra#", "gran#", "granulocytes absolute", "absolute granulocyte count"],
    "Platelets": ["plt", "platelets", "platelet count", "platelet", "total platelet count"],
    "ESR": ["esr", "erythrocyte sedimentation rate", "esr westergren"],
    "Postprandial Blood Sugar": ["postprandial blood sugar", "ppbs", "glucose pp", "glucose post prandial",
                                 "post prandial glucose", "postprandial glucose", "blood sugar pp", "pp blood sugar",
                                 "plasma glucose pp", "post prandial blood sugar"],
    "TSH": ["tsh", "thyroid stimulating hormone", "tsh ultrasensitive", "serum tsh"],
    "Free T3": ["free t3", "ft3", "free triiodothyronine"],
    "Free T4": ["free t4", "ft4", "free thyroxine"],
    "Total T3": ["t3", "total t3", "triiodothyronine", "t3 total"],
    "Total T4": ["t4", "total t4", "thyroxine", "t4 total"],
    "Vitamin D": ["vitamin d", "vit d", "vitamin d3", "25 oh vitamin d", "25 hydroxy vitamin d", "vitamin d total"],
    "Vitamin B12": ["vitamin b12", "vit b12", "b12", "cobalamin", "vitamin b 12"],
    "Ferritin": ["ferritin", "serum ferritin"],
    "Iron": ["iron", "serum iron"],
    "Calcium": ["calcium", "serum calcium", "total calcium"],
    "Phosphorus": ["phosphorus", "phosphate", "inorganic phosphorus", "serum phosphorus"],
    "Chloride": ["chloride", "serum chloride", "cl", "cl-"],
    "Uric Acid": ["uric acid", "serum uric acid"],
    "Indirect Bilirubin": ["indirect bilirubin", "bilirubin indirect", "unconjugated bilirubin"],
    "GGT": ["ggt", "ggtp", "gamma gt", "gamma glutamyl transferase", "gamma glutamyl transpeptidase"],
    "Globulin": ["globulin", "serum globulin"],
    "VLDL Cholesterol": ["vldl", "vldl cholesterol", "cholesterol vldl"],
}

# alias -> standard name
_ALIAS_TO_STANDARD: dict[str, str] = {}
for _std, _names in _ALIASES.items():
    assert _std in ALL_UNITS, _std
    for _a in _names:
        _ALIAS_TO_STANDARD[_a] = _std

# Short aliases are too risky for fuzzy matching (e.g. "k", "na", "tg"): exact only.
_FUZZY_CHOICES = [a for a in _ALIAS_TO_STANDARD if len(a) >= 5]

FUZZY_THRESHOLD = 85


def _clean(text: str) -> str:
    """Lower case; '.', '-', '(', ')', ',' and ':' between words become spaces; '/' is kept."""
    t = text.lower()
    t = re.sub(r"[‘’'`´!|]", "", t)                       # stray OCR marks
    t = re.sub(r"\bhba[1il!t]c\b", "hba1c", t)              # OCR reads the '1' in HbA1c as i / l / t
    t = re.sub(r"\ba\s*:\s*g\b", "a/g", t)
    t = re.sub(r"[.\-(),:_*\[\]]", " ", t)
    return re.sub(r"\s+", " ", t).strip()


# Guard rules: (standard name, words that MUST appear, words that must NOT appear).
# Checked against the cleaned raw name. Any word from a tuple counts.
_GUARDS: list[tuple[str, tuple[str, ...], tuple[str, ...]]] = [
    ("Blood Urea Nitrogen", ("nitrogen", "bun"), ()),
    ("Blood Urea", (), ("nitrogen", "bun")),
    ("Urine Albumin", ("urine",), ("creatinine", "ratio")),
    ("Urine Albumin/Creatinine Ratio", ("ratio", "uacr", "acr"), ()),
    ("Urine Sugar", ("urine",), ()),
    ("Albumin", (), ("urine", "globulin", "ratio", "micro")),
    ("A/G Ratio", ("ratio", "a/g"), ()),
    ("Total Bilirubin", (), ("direct", "indirect", "conjugated", "unconjugated")),
    ("Direct Bilirubin", ("direct", "conjugated", "d bilirubin"), ("indirect", "unconjugated")),
    ("Serum Creatinine", (), ("urine", "ratio", "clearance")),
    ("Glucose", (), ("fasting", "urine", "post", "pp", "hba1c")),
    ("Fasting Blood Sugar", ("fasting", "fbs", "fpg"), ("urine",)),
    ("Hemoglobin", (), ("a1c", "hba1c", "glycated", "glycosylated", "mean", "mch", "urine")),
    ("HbA1c", ("a1c", "hba1c", "glycated", "glycosylated"), ()),
    ("Total Cholesterol", (), ("ldl", "hdl", "vldl", "ratio")),
    ("LDL Cholesterol", ("ldl",), ("vldl", "ratio")),
    ("HDL Cholesterol", ("hdl",), ("ratio",)),
    ("Total Protein", (), ("urine",)),
    # ---- extra tests: look-alikes kept apart ----
    ("RBC", ("rbc", "red", "erythrocyte", "erythrocytes"), ("wbc", "white", "sedimentation", "distribution")),
    ("WBC", ("wbc", "white", "tlc", "leucocyte", "leukocyte", "leucocytes", "leukocytes"), ("rbc", "red")),
    ("MCH", (), ("mchc", "concentration")),
    ("MCHC", ("mchc", "concentration"), ()),
    ("MCV", (), ("mpv", "platelet")),
    ("RDW-CV", (), ("sd",)),
    ("RDW-SD", ("sd",), ("cv",)),
    ("Hematocrit", (), ("mean",)),
    ("Neutrophils %", (), ("#", "absolute", "abs", "anc")),
    ("Lymphocytes %", (), ("#", "absolute", "abs", "alc")),
    ("Monocytes %", (), ("#", "absolute", "abs")),
    ("Eosinophils %", (), ("#", "absolute", "abs", "aec")),
    ("Basophils %", (), ("#", "absolute", "abs")),
    ("Neutrophils Absolute", ("#", "absolute", "abs", "anc"), ("%",)),
    ("Lymphocytes Absolute", ("#", "absolute", "abs", "alc"), ("%",)),
    ("Monocytes Absolute", ("#", "absolute", "abs"), ("%",)),
    ("Eosinophils Absolute", ("#", "absolute", "abs", "aec"), ("%",)),
    ("Basophils Absolute", ("#", "absolute", "abs"), ("%",)),
    ("Granulocytes Absolute", ("#", "absolute"), ("%",)),
    ("Platelets", (), ("mean", "mpv", "pdw", "pct", "distribution")),
    ("Postprandial Blood Sugar", ("pp", "post", "postprandial", "ppbs"), ("urine", "fasting")),
    ("Free T3", ("free", "ft3"), ()),
    ("Free T4", ("free", "ft4"), ()),
    ("Total T3", (), ("free", "ft3", "reverse")),
    ("Total T4", (), ("free", "ft4")),
    ("Iron", (), ("binding", "tibc", "saturation", "uibc")),
    ("Calcium", (), ("ionized", "ionised", "urine")),
    ("Globulin", (), ("albumin", "ratio", "a/g")),
    ("Indirect Bilirubin", ("indirect", "unconjugated"), ()),
    ("VLDL Cholesterol", ("vldl",), ("ratio",)),
]


def _has(word: str, cleaned: str, tokens: set[str]) -> bool:
    """A single word must be a whole token; a phrase (space or '/') may appear anywhere."""
    if any(c in word for c in " /%#"):
        return word in cleaned
    return word in tokens


def _passes_guards(standard: str, cleaned: str) -> bool:
    tokens = set(re.split(r"[ /]+", cleaned))
    for std, must, must_not in _GUARDS:
        if std != standard:
            continue
        if must and not any(_has(m, cleaned, tokens) for m in must):
            return False
        if any(_has(m, cleaned, tokens) for m in must_not):
            return False
    return True


def match_test_name(raw: str) -> tuple[str | None, float]:
    """Returns (standard name, confidence 0-1) or (None, 0.0) when nothing safe matches."""
    cleaned = _clean(raw)
    if not cleaned:
        return None, 0.0
    exact = _ALIAS_TO_STANDARD.get(cleaned)
    if exact and _passes_guards(exact, cleaned):
        return exact, 1.0
    best = process.extractOne(cleaned, _FUZZY_CHOICES, scorer=fuzz.ratio, score_cutoff=FUZZY_THRESHOLD)
    if best:
        standard = _ALIAS_TO_STANDARD[best[0]]
        if _passes_guards(standard, cleaned):
            return standard, round(best[1] / 100, 2)
    return None, 0.0


# ---------------------------------------------------------------------------
# Units
# ---------------------------------------------------------------------------
_UNIT_NOTATION = {  # cleaned spelling -> standard spelling (same unit, different way of writing)
    "mg/dl": "mg/dL", "mg/100ml": "mg/dL", "mgs/dl": "mg/dL",
    "g/dl": "g/dL", "gm/dl": "g/dL", "gms/dl": "g/dL", "g/100ml": "g/dL",
    "u/l": "U/L", "iu/l": "U/L", "u/lt": "U/L", "iu/lt": "U/L",
    "mmol/l": "mmol/L",
    "%": "%",
    "mg/g": "mg/g", "mg/gm": "mg/g", "mg/g creatinine": "mg/g", "mg/gcr": "mg/g",
    "ml/min/1.73m2": "mL/min/1.73m2", "ml/min/1.73 m2": "mL/min/1.73m2", "ml/min/1.73m^2": "mL/min/1.73m2",
    "ml/min/1.73 sq m": "mL/min/1.73m2", "ml/min/1.73m²": "mL/min/1.73m2",
    "g/l": "g/L", "umol/l": "umol/L", "µmol/l": "umol/L", "mmol/mol": "mmol/mol",
    # extra tests (same unit, other spellings)
    "fl": "fL", "fl.": "fL", "femtoliters": "fL", "pg": "pg", "picograms": "pg",
    "mm/hr": "mm/hr", "mm/h": "mm/hr", "mm/1st hr": "mm/hr", "mm/1hr": "mm/hr", "mm in 1st hr": "mm/hr",
    "uiu/ml": "uIU/mL", "µiu/ml": "uIU/mL", "miu/l": "uIU/mL", "micro iu/ml": "uIU/mL",
    "ng/ml": "ng/mL", "pg/ml": "pg/mL", "ng/dl": "ng/dL", "ug/dl": "ug/dL", "µg/dl": "ug/dL", "mcg/dl": "ug/dL",
    "meq/l": "mEq/L",
    "thou/ul": "10^3/uL", "thou/µl": "10^3/uL", "10^3/µl": "10^3/uL", "10^6/µl": "10^6/uL",
    "mill/ul": "10^6/uL", "million/ul": "10^6/uL", "mil/ul": "10^6/uL",
}

# Cell counts: 10^3/uL, x10^3/µL, 10³/µL, and the same misread by OCR as "10% 3/uL", "10* 6fuL".
# Only the exponent 3 or 6 is accepted, so the scale is never guessed.
_CELL_COUNT = re.compile(r"^(?:x\s*)?10\s*(?:\^|\*|%|x|×)?\s*([36³⁶])\s*[/f]?\s*[uµ]l$", re.I)


def normalise_unit(raw_unit: str | None, standard: str) -> tuple[str | None, str | None]:
    """Returns (unit, warning). The unit is tidied but never converted to another unit."""
    expected = ALL_UNITS[standard]
    if not raw_unit or not raw_unit.strip():
        if expected is None:
            return None, None
        return None, f"{standard}: no unit printed; expected {expected}."
    u = re.sub(r"\s+", " ", raw_unit.strip().lower())
    unit = _UNIT_NOTATION.get(u, _UNIT_NOTATION.get(u.replace(" ", ""), raw_unit.strip()))
    if m := _CELL_COUNT.match(u.replace(" ", "")):
        unit = "10^3/uL" if m.group(1) in "3³" else "10^6/uL"
    # equivalent notations that depend on the test
    if unit.lower() in ("meq/l",) and standard in ("Sodium", "Potassium"):
        unit = "mmol/L"     # 1 mEq/L = 1 mmol/L for single-charge ions
    if u in ("gm%", "g%", "gms%") and standard == "Hemoglobin":
        unit = "g/dL"       # g% means g per 100 mL = g/dL
    if expected is not None and unit != expected:
        return unit, f"{standard}: unit '{raw_unit.strip()}' is not {expected}; value NOT converted, please check."
    return unit, None


# Urine dipstick grades -> numbers (the convention of the CKD dataset the ML service's model uses).
# ASSUMPTION (matches the CKD dataset convention): Nil/Negative = 0, + = 1, ++ = 2, +++ = 3, ++++ = 4.
# "Trace" has no agreed number, so it is NOT converted (left for the patient to check).
_DIPSTICK = {"nil": 0, "negative": 0, "neg": 0, "absent": 0, "+": 1, "1+": 1, "++": 2, "2+": 2,
             "+++": 3, "3+": 3, "++++": 4, "4+": 4}


def dipstick_value(standard: str, raw_value: str) -> float | None:
    if standard not in DIPSTICK_TESTS:
        return None
    v = _DIPSTICK.get(raw_value.strip().lower())
    return float(v) if v is not None else None
