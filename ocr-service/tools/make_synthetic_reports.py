"""Builds a LABELLED synthetic test set of lab reports (Member 4).

Source: the synthetic patients A, B, C in ai-ml-service/datasets/synthetic_patients/
(built from Synthea synthetic data, no real people). For every lab report of those patients:
  <id>_digital.pdf   a text PDF, like a lab's e-mailed report
  <id>_scan.png      the page printed and scanned (300 dpi, slight tilt, speckle noise)
  <id>_photo.jpg     a phone photo (lower resolution, tilt, uneven light, JPEG compression)
  <id>_blurry.jpg    a shaky phone photo (strong blur)
plus labels.json with the TRUE values, so accuracy can be measured.

Each test is printed under a real-world spelling (Haemoglobin, S. Creatinine, BUN, ALT ...)
to exercise name normalisation. The header shows an OBVIOUSLY FAKE name and phone number,
used to check that /ocr/extract never returns personal details.

Run (inside the Docker image, from ocr-service/):
    python -m tools.make_synthetic_reports
"""

from __future__ import annotations

import json
import random
from pathlib import Path

import cv2
import numpy as np
import pdfplumber
from reportlab.lib.pagesizes import A4
from reportlab.pdfgen import canvas

ROOT = Path(__file__).resolve().parents[1]
PATIENTS = ROOT / "test-data" / "synthetic_patients"
OUT = ROOT / "test-data" / "generated"

# printed spelling(s) per standard name; one is chosen per report
SPELLINGS = {
    "Hemoglobin": ["Haemoglobin", "Hemoglobin (Hb)", "HGB"],
    "Glucose": ["Glucose", "Random Blood Sugar", "Blood Glucose"],
    "HbA1c": ["HbA1c", "Glycated Haemoglobin", "Glycosylated Hemoglobin"],
    "Serum Creatinine": ["Serum Creatinine", "S. Creatinine", "Creatinine"],
    "Blood Urea Nitrogen": ["Blood Urea Nitrogen", "BUN", "Urea Nitrogen"],
    "eGFR": ["eGFR", "Estimated GFR", "eGFR"],
    "Urine Albumin/Creatinine Ratio": ["Urine Albumin/Creatinine Ratio", "UACR", "Microalbumin/Creatinine Ratio"],
    "Sodium": ["Sodium", "Serum Sodium", "Sodium"],
    "Potassium": ["Potassium", "Serum Potassium", "Potassium"],
    "Total Cholesterol": ["Total Cholesterol", "Cholesterol Total", "Serum Cholesterol"],
    "LDL Cholesterol": ["LDL Cholesterol", "LDL-C", "LDL Cholesterol"],
    "HDL Cholesterol": ["HDL Cholesterol", "HDL-C", "HDL Cholesterol"],
    "Triglycerides": ["Triglycerides", "Serum Triglycerides", "Triglycerides"],
    "SGPT": ["SGPT", "ALT (SGPT)", "Alanine Aminotransferase"],
    "SGOT": ["SGOT", "AST (SGOT)", "Aspartate Aminotransferase"],
    "Total Bilirubin": ["Total Bilirubin", "Bilirubin Total", "T. Bilirubin"],
    "Alkaline Phosphatase": ["Alkaline Phosphatase", "ALP", "Alk Phos"],
    "Total Protein": ["Total Protein", "Total Proteins", "Serum Total Protein"],
    "Albumin": ["Albumin", "Serum Albumin", "Albumin"],
}
UNIT_PRINT = {"mL/min/1.73m2": "mL/min/1.73m2"}  # printed as-is


def _fmt(v: float | None) -> str:
    if v is None:
        return ""
    return f"{v:g}"


def _range(lo, hi) -> str:
    if lo is not None and hi is not None:
        return f"{_fmt(lo)} - {_fmt(hi)}"
    if hi is not None:
        return f"< {_fmt(hi)}"
    if lo is not None:
        return f"> {_fmt(lo)}"
    return ""


def make_pdf(path: Path, report: dict, results: list[dict], spelling_idx: int, patient_letter: str) -> list[dict]:
    c = canvas.Canvas(str(path), pagesize=A4)
    w, h = A4
    y = h - 60
    c.setFont("Helvetica-Bold", 15)
    c.drawString(50, y, "City Diagnostics Laboratory")
    y -= 18
    c.setFont("Helvetica", 9)
    c.drawString(50, y, "NABL style demo lab - SYNTHETIC REPORT FOR TESTING ONLY")
    y -= 26
    c.setFont("Helvetica", 10)
    # obviously fake personal details: must never appear in the OCR answer
    c.drawString(50, y, f"Patient Name: Synthetic Patient {patient_letter}")
    c.drawString(330, y, "Phone: 90000 00000")
    y -= 15
    c.drawString(50, y, "Age/Sex: 50 Y / M")
    c.drawString(330, y, f"Sample ID: 2026{random.randint(100000, 999999)}")
    y -= 15
    d = report["report_date"]
    c.drawString(50, y, f"Report Date: {d[8:10]}/{d[5:7]}/{d[0:4]}")
    c.drawString(330, y, "Referred By: Dr. Demo")
    y -= 28
    c.setFont("Helvetica-Bold", 10)
    for x, label in ((50, "Test"), (260, "Result"), (330, "Unit"), (430, "Reference Range")):
        c.drawString(x, y, label)
    y -= 6
    c.line(50, y, 545, y)
    y -= 16
    c.setFont("Helvetica", 10)
    labels = []
    for r in results:
        options = SPELLINGS.get(r["test_name"], [r["test_name"]])
        printed = options[spelling_idx % len(options)]
        c.drawString(50, y, printed)
        c.drawString(260, y, _fmt(r["value"]))
        c.drawString(330, y, UNIT_PRINT.get(r["unit"], r["unit"] or ""))
        c.drawString(430, y, _range(r.get("ref_low"), r.get("ref_high")))
        y -= 17
        labels.append({"test_name": r["test_name"], "printed_name": printed, "value": r["value"],
                       "unit": r["unit"], "ref_low": r.get("ref_low"), "ref_high": r.get("ref_high")})
    y -= 20
    c.setFont("Helvetica-Oblique", 8)
    c.drawString(50, y, "*** End of report ***  Synthetic data generated for MedTrail testing.")
    c.save()
    return labels


def _degrade(gray: np.ndarray, kind: str, rng: np.random.Generator) -> np.ndarray:
    h, w = gray.shape
    if kind == "scan":
        angle, noise, blur, scale = rng.uniform(-1.5, 1.5), 12, 0, 1.0
    elif kind == "photo":
        angle, noise, blur, scale = rng.uniform(-3, 3), 8, 3, 0.55
    else:  # blurry
        angle, noise, blur, scale = rng.uniform(-3, 3), 8, 7, 0.55
    m = cv2.getRotationMatrix2D((w / 2, h / 2), angle, 1.0)
    img = cv2.warpAffine(gray, m, (w, h), borderValue=255)
    if kind != "scan":  # uneven light from one side
        gradient = np.tile(np.linspace(0.75, 1.0, w), (h, 1))
        img = (img * gradient).astype(np.uint8)
    img = np.clip(img.astype(np.int16) + rng.normal(0, noise, img.shape), 0, 255).astype(np.uint8)
    if blur:
        img = cv2.GaussianBlur(img, (blur | 1, blur | 1), 0)
    if scale != 1.0:
        img = cv2.resize(img, None, fx=scale, fy=scale, interpolation=cv2.INTER_AREA)
    return img


def main() -> None:
    random.seed(7)
    rng = np.random.default_rng(7)
    OUT.mkdir(parents=True, exist_ok=True)
    all_labels = []
    for f in sorted(PATIENTS.glob("patient_*.json")):
        patient = json.loads(f.read_text(encoding="utf-8"))
        letter = f.stem.split("_")[1]
        reports = {r["report_id"]: r for r in patient["reports"]}
        by_report: dict[str, list[dict]] = {}
        for t in patient["test_results"]:
            by_report.setdefault(t["report_id"], []).append(t)
        for idx, (rid, results) in enumerate(sorted(by_report.items())):
            pdf_path = OUT / f"{rid}_digital.pdf"
            labels = make_pdf(pdf_path, reports[rid], results, idx, letter)
            with pdfplumber.open(pdf_path) as pdf:
                page = np.array(pdf.pages[0].to_image(resolution=300).original.convert("L"))
            files = {"digital": pdf_path.name}
            for kind, ext in (("scan", "png"), ("photo", "jpg"), ("blurry", "jpg")):
                img = _degrade(page, kind, rng)
                name = f"{rid}_{kind}.{ext}"
                params = [cv2.IMWRITE_JPEG_QUALITY, 70] if ext == "jpg" else []
                cv2.imwrite(str(OUT / name), img, params)
                files[kind] = name
            all_labels.append({"report_id": rid, "report_date": reports[rid]["report_date"],
                               "files": files, "tests": labels})
    (OUT / "labels.json").write_text(json.dumps(all_labels, indent=2), encoding="utf-8")
    print(f"{len(all_labels)} reports x 4 qualities written to {OUT}")


if __name__ == "__main__":
    main()
