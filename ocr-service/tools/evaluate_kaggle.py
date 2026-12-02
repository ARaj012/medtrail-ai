"""Privacy and false-reading test on a PUBLIC synthetic dataset (Member 4).

Dataset: "Noisy Medical Document Images (OCR)" by Devkumar Patel, Kaggle, 2026, CC BY-SA 4.0,
https://www.kaggle.com/datasets/devp1866/noisy-medical-document-images-ocr  (100% synthetic).
1,000 noisy JPGs: 500 hospital bills, 500 discharge summaries; the ground truth has FAKE patient
names, dates of birth, MRNs, hospital NPI/addresses, procedures with prices and medicines, but NO lab values.

So this run measures what our own labelled set cannot:
  privacy leaks   any fake patient name / date of birth / MRN / NPI / phone in the /ocr/extract answer (must be 0)
  price as value  a test result whose value equals a printed price or total (e.g. "HbA1c 127" from a bill)
  bill results    any test result read from a BILL at all (bills hold no lab values)
  crashes         documents that raised an error
Discharge summaries can print a few lab values; the dataset gives no truth for them, so they are only
counted and listed for a human to check.

Run inside the Docker image from ocr-service/ (dataset unpacked in test-data/kaggle_noisy/):
    python -m tools.evaluate_kaggle            # all 1,000 documents (about 20-40 minutes)
    python -m tools.evaluate_kaggle --sample 50
Writes docs/kaggle_evaluation.md and docs/kaggle_evaluation.json with the numbers of THIS run.
"""

from __future__ import annotations

import argparse
import csv
import json
import re
import time
from datetime import date
from pathlib import Path

from app.extract import extract_lines
from app.parse import parse_lines

ROOT = Path(__file__).resolve().parents[1]
DATA = ROOT / "test-data" / "kaggle_noisy" / "Data"
DOCS = ROOT / "docs"
SETS = {"bill": ("medical_bills_ground_truth.csv", "bills"),
        "discharge_summary": ("discharge_summaries_ground_truth.csv", "discharge_summaries")}


def secrets_of(truth: dict) -> list[str]:
    """Strings that must never appear in our answer (lower case)."""
    p, h = truth.get("patient", {}), truth.get("hospital", {})
    out = [p.get("name", ""), p.get("mrn", ""), h.get("npi", "")]
    out += (p.get("name") or "").split()                       # first and last name alone
    if p.get("dob"):
        d = date.fromisoformat(p["dob"])
        out += [d.isoformat(), d.strftime("%m/%d/%Y"), d.strftime("%d/%m/%Y")]
    return [s.lower() for s in out if s and len(s) >= 3]


def prices_of(truth: dict) -> set[float]:
    vals = {float(x["price"]) for x in truth.get("procedures", []) if "price" in x}
    vals |= {float(v) for v in (truth.get("financials") or {}).values() if isinstance(v, (int, float))}
    return vals


def main() -> None:
    ap = argparse.ArgumentParser()
    ap.add_argument("--sample", type=int, default=0, help="documents per type (0 = all)")
    args = ap.parse_args()

    stats, examples = {}, {"dx_misses": [], "leaks": [], "price_as_value": [], "bill_results": [], "discharge_results": [], "word_results": [], "crashes": []}
    for kind, (csv_name, folder) in SETS.items():
        rows = list(csv.DictReader(open(DATA / csv_name, encoding="utf-8")))
        if args.sample:
            rows = rows[: args.sample]
        s = stats[kind] = {"documents": 0, "crashes": 0, "leaks": 0, "docs_with_results": 0, "results": 0,
                           "price_as_value": 0, "unflagged_price_as_value": 0, "flagged_results": 0, "seconds": 0.0,
                           "dx_found": 0, "dx_correct": 0, "dx_wrong": 0, "word_results": 0}
        for row in rows:
            truth = json.loads(row["json_data"])
            s["documents"] += 1
            start = time.perf_counter()
            try:
                lines, _ = extract_lines((DATA / folder / row["filename"]).read_bytes())
                out = parse_lines(lines)
            except Exception as err:  # a crash is a finding, keep going
                s["crashes"] += 1
                examples["crashes"].append(f"{row['filename']}: {type(err).__name__}")
                continue
            finally:
                s["seconds"] += time.perf_counter() - start
            text = json.dumps(out).lower()
            leaked = [x for x in secrets_of(truth) if re.search(rf"(?<![a-z0-9]){re.escape(x)}(?![a-z0-9])", text)]
            if re.search(r"\(\d{3}\)\s*\d{3}-\d{4}", text):
                leaked.append("phone number")
            if leaked:
                s["leaks"] += 1
                examples["leaks"].append(f"{row['filename']}: {leaked}")
            # diagnosis written on the document vs the truth
            truth_dx = str(truth.get("diagnosis") or "").strip().lower()
            got_dx = [d["text"].lower() for d in out.get("diagnoses", [])]
            if got_dx:
                s["dx_found"] += 1
            if truth_dx and any(truth_dx == g or truth_dx in g for g in got_dx):
                s["dx_correct"] += 1
            else:
                if got_dx:
                    s["dx_wrong"] += 1
                examples["dx_misses"].append(f"{row['filename']}: truth '{truth_dx}', read {got_dx}")
            # Positive/Negative results: these synthetic documents print none, so every one is a false reading
            for w in out.get("qualitative_results", []):
                s["word_results"] += 1
                examples["word_results"].append(f"{row['filename']}: {w['raw_name']} -> {w['test_name']} = {w['result']}")
            results = out["test_results"]
            s["results"] += len(results)
            s["docs_with_results"] += bool(results)
            s["flagged_results"] += sum(r["needs_review"] for r in results)
            prices = prices_of(truth)
            for r in results:
                line = f"{row['filename']}: {r['raw_name']} -> {r['test_name']} = {r['value']} {r['unit'] or ''}" \
                       f"{' (flagged)' if r['needs_review'] else ''}"
                if r["value"] in prices:
                    s["price_as_value"] += 1
                    s["unflagged_price_as_value"] += not r["needs_review"]
                    examples["price_as_value"].append(line)
                examples["bill_results" if kind == "bill" else "discharge_results"].append(line)
        print(kind, json.dumps(s), flush=True)

    DOCS.mkdir(exist_ok=True)
    (DOCS / "kaggle_evaluation.json").write_text(json.dumps({"stats": stats, "examples": examples}, indent=2), encoding="utf-8")
    rows = ["| Type | Documents | Crashes | Privacy leaks | Docs with any test result | Test results | Flagged for review | "
            "Price read as a value | ...of those NOT flagged | Diagnosis correct | Wrong diagnosis | Positive/Negative read | Avg s/doc |", "|---|---|---|---|---|---|---|---|---|---|---|---|---|"]
    for kind, s in stats.items():
        rows.append(f"| {kind} | {s['documents']} | {s['crashes']} | {s['leaks']} | {s['docs_with_results']} | {s['results']} | "
                    f"{s['flagged_results']} | {s['price_as_value']} | {s['unflagged_price_as_value']} | "
                    f"{s['dx_correct']}/{s['documents']} | {s['dx_wrong']} | {s['word_results']} | "
                    f"{s['seconds'] / max(s['documents'], 1):.2f} |")
    md = ["# Privacy and false-reading test: Kaggle noisy medical documents", "",
          "Dataset: *Noisy Medical Document Images (OCR)*, Devkumar Patel, Kaggle 2026, **CC BY-SA 4.0**, 100% synthetic "
          "(<https://www.kaggle.com/datasets/devp1866/noisy-medical-document-images-ocr>). Not redistributed in this repository.",
          "", "Generated by `python -m tools.evaluate_kaggle`. Numbers are from the last run only.", "", *rows, "",
          "- **Privacy leaks** must be 0: the documents print fake names, dates of birth, MRNs, NPIs and phone numbers.",
          "- **Bills hold no lab values**, so every test result from a bill is a false reading; it should at least be flagged.",
          "- Discharge summaries may print real-looking lab values; the dataset has no truth for them (listed for a human check).",
          "- **Diagnosis correct**: the diagnosis printed on the document was read (misspellings fixed only when one known name is clearly closest).",
          "- **Positive/Negative read** must be 0: these documents print no Malaria / Dengue / Widal style results.",
          "", "## Examples", ""]
    for key, items in examples.items():
        md.append(f"**{key}** ({len(items)}): " + ("; ".join(items[:10]) if items else "none"))
        md.append("")
    (DOCS / "kaggle_evaluation.md").write_text("\n".join(md), encoding="utf-8")
    print("\n".join(rows))


if __name__ == "__main__":
    main()
