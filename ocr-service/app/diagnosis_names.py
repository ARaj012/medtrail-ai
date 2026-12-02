"""Spelling fix for diagnoses misread by OCR (Member 4).

OCR on a noisy scan can turn "Hyperlipidemia" into "hypertipidemia". When the WHOLE diagnosis text is
one or two letters away from exactly ONE well-known diagnosis name below, the known spelling is used.
Rules (so that a fix never changes the meaning):
  * numbers are never changed: only names with the same numbers are compared ("Type 2" stays type 2);
  * the whole text must match a known name very closely (score >= MIN_SCORE); no partial matches;
  * the best match must clearly beat every other name (MIN_GAP), so look-alikes such as
    hypertension / hypotension or hyperthyroidism / hypothyroidism are never swapped;
  * anything else is returned unchanged.
The printed text is still shown to the patient ("printed as ..."), and the patient confirms or edits
every diagnosis before it is saved. This list holds NAMES only, no medical advice; it is a general
list of common diagnoses, not tuned to any test set.
"""

from __future__ import annotations

import re

from rapidfuzz import fuzz, process

KNOWN_DIAGNOSES = [
    # long-term conditions
    "Type 1 Diabetes Mellitus", "Type 2 Diabetes Mellitus", "Diabetes Mellitus", "Prediabetes",
    "Gestational Diabetes", "Essential Hypertension", "Hypertension", "Hypotension",
    "Hyperlipidemia", "Dyslipidemia", "Hypercholesterolemia", "Hypertriglyceridemia",
    "Hypothyroidism", "Hyperthyroidism", "Chronic Kidney Disease", "Acute Kidney Injury",
    "Fatty Liver", "Non-Alcoholic Fatty Liver Disease", "Cirrhosis of Liver", "Coronary Artery Disease",
    "Ischemic Heart Disease", "Heart Failure", "Atrial Fibrillation", "Myocardial Infarction",
    "Angina Pectoris", "Stroke", "Asthma", "Bronchial Asthma", "Chronic Obstructive Pulmonary Disease",
    "Osteoarthritis", "Osteoarthritis of Knee", "Rheumatoid Arthritis", "Gout", "Osteoporosis",
    "Obesity", "Polycystic Ovary Syndrome", "Epilepsy", "Migraine", "Depression", "Anxiety Disorder",
    # blood
    "Anaemia", "Anemia", "Iron Deficiency Anaemia", "Iron Deficiency Anemia", "Vitamin B12 Deficiency",
    "Vitamin D Deficiency", "Thalassemia", "Sickle Cell Disease", "Thrombocytopenia",
    # infections (common in India)
    "Typhoid Fever", "Enteric Fever", "Dengue Fever", "Malaria", "Chikungunya", "Tuberculosis",
    "Pulmonary Tuberculosis", "Viral Fever", "Acute Gastroenteritis", "Gastroenteritis",
    "Urinary Tract Infection", "Pneumonia", "Community Acquired Pneumonia", "Acute Bronchitis",
    "Bronchitis", "Upper Respiratory Tract Infection", "Hepatitis A", "Hepatitis B", "Hepatitis C",
    "Jaundice", "Leptospirosis", "Scrub Typhus", "Influenza", "COVID-19", "Cellulitis", "Sinusitis",
    "Tonsillitis", "Pharyngitis", "Otitis Media", "Conjunctivitis",
    # others
    "Gastritis", "Acid Peptic Disease", "Gastroesophageal Reflux Disease", "Peptic Ulcer",
    "Appendicitis", "Cholelithiasis", "Kidney Stone", "Renal Calculus", "Pancreatitis",
    "Dehydration", "Hyponatremia", "Hypokalemia", "Hypoglycemia", "Hyperglycemia",
]

MIN_SCORE = 90.0   # about one wrong letter in a 10-14 letter name
MIN_GAP = 5.0      # the best name must beat the next one by this much

_BY_LOWER = {n.lower(): n for n in KNOWN_DIAGNOSES}


def correct_diagnosis(text: str) -> str:
    """Returns the known spelling when the text is a near-certain misreading of it, else the text unchanged."""
    low = " ".join(text.lower().split())
    if low in _BY_LOWER or len(low) < 6:
        return text
    digits = re.findall(r"\d+", low)
    names = [n for n in _BY_LOWER if re.findall(r"\d+", n) == digits]
    best = process.extract(low, names, scorer=fuzz.ratio, limit=2)
    if not best or best[0][1] < MIN_SCORE:
        return text
    if len(best) > 1 and best[0][1] - best[1][1] < MIN_GAP:
        return text
    return _BY_LOWER[best[0][0]]
