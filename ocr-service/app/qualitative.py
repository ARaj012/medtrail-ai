"""Positive / Negative tests (Member 4): Malaria, Dengue NS1, Widal, Typhidot, HBsAg ...

These tests print a WORD, not a number:   "Dengue NS1 Antigen      Negative"
                                          "Malaria Parasite (MP)   Not seen"
                                          "S. Typhi O              1:160"
Rules:
  * the result is taken ONLY from a printed word (positive, reactive, detected, seen ...).
    MedTrail never turns a number or a titre into Positive/Negative: a Widal titre alone gives
    result None, and the patient chooses from the paper on the confirm screen.
  * "detail" holds only fixed things: a titre such as 1:160, a malaria species, "weak". No free text,
    so no name or number from the page can leak through it.
  * the SAME test names are used by the backend (_shared/qualitative.ts) and the website.
"""

from __future__ import annotations

import re

# canonical name -> printed names (lower case; matched as whole words, longest first)
QUALITATIVE_ALIASES: dict[str, list[str]] = {
    "Malaria Parasite (Smear)": ["malaria parasite", "malarial parasite", "malaria parasites", "smear for mp",
                                 "smear for malaria", "peripheral smear for malaria", "mp smear", "malaria smear",
                                 "mp (smear)", "m.p."],
    "Malaria Antigen (P. falciparum)": ["plasmodium falciparum", "p. falciparum", "p.falciparum", "pf antigen",
                                       "falciparum antigen", "hrp-2", "hrp2", "pfhrp2"],
    "Malaria Antigen (P. vivax)": ["plasmodium vivax", "p. vivax", "p.vivax", "pv antigen", "vivax antigen", "pldh"],
    "Malaria Antigen": ["malaria antigen", "malaria rapid test", "malaria card test", "malaria rdt", "malaria pf/pv",
                        "rapid malaria"],
    "Dengue NS1 Antigen": ["dengue ns1 antigen", "dengue ns1 ag", "dengue ns1", "ns1 antigen", "ns1 ag", "ns-1 antigen"],
    "Dengue IgM": ["dengue igm", "dengue igm antibody", "dengue antibody igm"],
    "Dengue IgG": ["dengue igg", "dengue igg antibody", "dengue antibody igg"],
    "Widal: S. Typhi O": ["s. typhi o", "s.typhi o", "salmonella typhi o", "typhi o", "to antigen"],
    "Widal: S. Typhi H": ["s. typhi h", "s.typhi h", "salmonella typhi h", "typhi h", "th antigen"],
    "Widal: S. Paratyphi AH": ["s. paratyphi ah", "s.paratyphi ah", "paratyphi ah", "paratyphi a h", "salmonella paratyphi a"],
    "Widal: S. Paratyphi BH": ["s. paratyphi bh", "s.paratyphi bh", "paratyphi bh", "paratyphi b h", "salmonella paratyphi b"],
    "Widal Test": ["widal test", "widal", "widal reaction"],
    "Typhidot IgM": ["typhidot igm", "typhi dot igm", "typhoid igm", "salmonella typhi igm"],
    "Typhidot IgG": ["typhidot igg", "typhi dot igg", "typhoid igg", "salmonella typhi igg"],
    "Chikungunya IgM": ["chikungunya igm", "chikungunya antibody igm", "chikungunya"],
    "Leptospira IgM": ["leptospira igm", "leptospira antibody", "leptospirosis igm"],
    "Scrub Typhus IgM": ["scrub typhus igm", "scrub typhus", "orientia tsutsugamushi"],
    "HBsAg": ["hbsag", "hepatitis b surface antigen", "australia antigen"],
    "Anti-HCV": ["anti-hcv", "anti hcv", "hcv antibody", "hepatitis c antibody"],
}
QUALITATIVE_TESTS = list(QUALITATIVE_ALIASES)

_ALIASES = sorted(((a, n) for n, al in QUALITATIVE_ALIASES.items() for a in al), key=lambda x: -len(x[0]))
_ALIAS_RE = [(re.compile(r"(?<![a-z0-9])" + re.escape(a) + r"(?![a-z0-9])"), n) for a, n in _ALIASES]

# order matters: the negative forms contain the positive words ("non-reactive", "not detected")
_NEGATIVE = re.compile(r"\b(non[\s-]?reactive|not\s+detected|not\s+seen|not\s+found"
                       r"|no\s+(?:malari(?:a|al)\s+)?parasites?\s+(?:seen|found|detected)"
                       r"|negative|neg|absent|nil)\b|(?<![a-z])-\s?ve\b", re.I)
_EQUIVOCAL = re.compile(r"\b(equivocal|borderline|indeterminate|inconclusive)\b", re.I)
_POSITIVE = re.compile(r"\b(positive|pos|reactive|detected|present|seen|found)\b|\+\s?ve\b", re.I)
# notes, methods and diagnoses are not results ("NS1 positive indicates early infection", "Diagnosis: Dengue, NS1 positive")
_NOTE = re.compile(r"\b(indicat\w*|suggest\w*|interpret\w*|note|notes|comment\w*|method|kit|principle|may|should|if|"
                   r"diagnosis|diagnoses|impression|history|advice|advised|clinical|correlat\w*|recommended|repeat)\b", re.I)
_WEAK = re.compile(r"\bweak(?:ly)?\b", re.I)
_TITRE = re.compile(r"\b1\s*:\s*(20|40|80|160|320|640|1280)\b")
_SPECIES = re.compile(r"\b(?:p(?:lasmodium)?\.?\s*)(falciparum|vivax|malariae|ovale)\b", re.I)


def _result_of(text: str) -> str | None:
    if _NEGATIVE.search(text):
        return "negative"
    if _EQUIVOCAL.search(text):
        return "equivocal"
    if _POSITIVE.search(text):
        return "positive"
    return None


def _detail_of(text: str, name: str) -> str | None:
    parts = []
    if (t := _TITRE.search(text)):
        parts.append(f"1:{t.group(1)}")
    if name in ("Malaria Parasite (Smear)", "Malaria Antigen") and (sp := _SPECIES.search(text)):
        parts.append(f"P. {sp.group(1).lower()}")
    if _WEAK.search(text):
        parts.append("weak")
    return ", ".join(parts) or None


def _match(text: str) -> tuple[str, str, int] | None:
    """The test name printed FIRST on the line (longest name when two start at the same place)."""
    low = text.lower()
    best = None
    for rx, name in _ALIAS_RE:
        if (m := rx.search(low)) and (best is None or m.start() < best[0] or
                                      (m.start() == best[0] and m.end() > best[1])):
            best = (m.start(), m.end(), name)
    if best is None:
        return None
    return best[2], text[best[0]:best[1]], best[1]


def find_qualitative(lines, test_date: str | None, lab_name: str | None) -> tuple[list[dict], set[int]]:
    """Returns (rows, indexes of the lines used). Each row: test_name, raw_name, result (or None),
    detail, test_date, lab_name, confidence, needs_review."""
    rows: list[dict] = []
    used: set[int] = set()
    seen: set[str] = set()
    for i, ln in enumerate(lines):
        hit = _match(ln.text)
        if not hit or _NOTE.search(ln.text) or len(ln.text.split()) > 14:
            continue
        name, raw, end = hit
        if name in seen:
            continue
        rest = ln.text[end:]
        conf = ln.confidence
        result = _result_of(rest)
        detail = _detail_of(rest, name)
        # "Dengue NS1 Antigen" on one line and "Negative" alone on the next
        if result is None and detail is None and not rest.strip(" :-–") and i + 1 < len(lines) and not _match(lines[i + 1].text):
            nxt = lines[i + 1].text
            if len(nxt.split()) <= 4:
                result, detail = _result_of(nxt), _detail_of(nxt, name)
                conf = min(conf, lines[i + 1].confidence)
                if result or detail:
                    used.add(i + 1)
        # a bare heading such as "WIDAL TEST" with nothing printed after it is not a result
        if result is None and detail is None:
            continue
        seen.add(name)
        used.add(i)
        rows.append({
            "test_name": name,
            "raw_name": raw,
            "result": result,
            "detail": detail,
            "test_date": test_date,
            "lab_name": lab_name,
            "confidence": round(conf, 2),
            "needs_review": result is None or conf < 0.8,
        })
    return rows, used
