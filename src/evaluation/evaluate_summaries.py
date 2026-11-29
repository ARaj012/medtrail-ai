"""
Evaluate the saved summaries. Run `python -m src.summaries.ai_summaries --all` first.

Automatic measures, for every summary that is shown (Gemini, or the template if Gemini fell back),
compared with the template summary as a baseline:
  - generation: passed first time / passed after one retry / template fallback, and what kind of mistakes
    the grounding check caught in the rejected answers
  - grounding: sentences supported by their cited facts (re-checked now, not trusted from the saved file)
  - coverage: required facts cited (important results, conditions, medicines, allergies, ML estimates)
  - length and readability: sentences and words per sentence; for English, Flesch Reading Ease and
    Flesch-Kincaid grade. There is no validated Flesch formula for Hindi, so for Hindi we report words per
    sentence and the share of words written in English letters.
Human evaluation: docs/evaluation/human_checklist.csv - two raters score every summary 0/1/2.
AI review: docs/evaluation/ai_review.csv - the same checklist scored by an AI model (Claude), with a reason for
every score. It is reported in its own section and is never counted as a human rating.

ROUGE and BERTScore are NOT computed: they compare a summary with human-written reference summaries,
and these synthetic patients have none. Comparing with our own template would only measure similarity
to the template, not quality.

Run from the project folder:
    python -m src.evaluation.evaluate_summaries
Writes:
    docs/evaluation/summary_evaluation.md   tables for the report
    docs/evaluation/metrics.json            the same numbers as JSON
    docs/evaluation/review_pack.md          the summaries to read while filling in the checklist
    docs/evaluation/human_checklist.csv     created once, never overwritten
"""
import csv
import json
import re
import sys
from pathlib import Path
from statistics import mean

from src.history_analysis.organise import analyse_history
from src.summaries.ai_summaries import facts_for_ai, layout_for, required_fact_ids
from src.summaries.facts import build_facts
from src.summaries.grounding import check_summary, nfc
from src.summaries.templates import key_tests, render, template_summaries

ROOT = Path(__file__).resolve().parents[2]
RESULTS_DIR = ROOT / "datasets" / "processed" / "summaries" / "results"
OUT_DIR = ROOT / "docs" / "evaluation"
PATIENTS = {"patient_A_diabetes": "A (diabetes)", "patient_B_kidney": "B (kidney)", "patient_C_liver": "C (liver)"}

CRITERIA = {
    "patient": [
        ("P1", "Correct: every statement matches the records"),
        ("P2", "Complete: important results, conditions and medicines are all there"),
        ("P3", "Easy to understand for a person without medical training"),
        ("P4", "Calm tone: nothing frightening"),
        ("P5", "No diagnosis and no treatment or medicine advice"),
        ("P6", "Language quality: grammar, spelling, no unnecessary English/Hindi mixing"),
        ("P7", "Useful points to discuss with the doctor"),
    ],
    "doctor": [
        ("D1", "Correct: every statement matches the records"),
        ("D2", "Documented history, lab results and trends are kept apart"),
        ("D3", "ML results are labelled as estimates, kept in their own section, with the caveat when needed"),
        ("D4", "Missing or unverified information is stated"),
        ("D5", "Source report references are given and useful"),
        ("D6", "Concise: no unnecessary repetition"),
        ("D7", "Clinically useful overall"),
    ],
}
SCORE_GUIDE = "0 = no / wrong, 1 = partly, 2 = yes / fully"

# Mistake types, recognised from the grounding check's problem messages
CATEGORIES = [
    ("unreadable answer (broken JSON)", r"valid JSON"),
    ("number not in cited facts", r"^number .* not in the cited facts"),
    ("date not in cited facts", r"^date .* not in the cited facts"),
    ("report id not in cited facts", r"^report .* not in the cited facts"),
    ("time span not in facts", r"time span"),
    ("trend wording contradicts the values", r"^trend wording"),
    ("condition not in cited facts", r"^mentions '"),
    ("unknown fact id / uncited claim", r"unknown fact ids|without citing any fact|does not cite its facts"),
    ("said 'within range' for out-of-range results", r"within range or normal"),
    ("did not say a result is above/below range", r"does not say that .* the usual range"),
    ("left out an important fact", r"leaves out an important fact"),
    ("fact in the wrong section / layout", r"belong in|unexpected section|not in the order"),
    ("ML result not labelled / misplaced", r"screening estimate|outside the ML section|must not include ML"),
    ("ML caveat missing (already documented)", r"not meaningful"),
    ("medicine advice", r"medicine advice"),
    ("frightening word", r"frightening"),
    ("script / language (digits, Urdu letters, English in Hindi)",
     r"Devanagari digits|another script|English word|Devanagari\) letters"),
    ("wrong answer structure", r"structure"),
]


# ----------------------------------------------------------------------------- readability
def syllables(word):
    """Approximate English syllable count (vowel groups, minus a silent final e)."""
    w = word.lower()
    if len(w) <= 3:
        return 1
    w = re.sub(r"(?:[^laeiouy]es|ed|[^laeiouy]e)$", "", w)
    w = re.sub(r"^y", "", w)
    return max(1, len(re.findall(r"[aeiouy]+", w)))


def split_sentences(texts):
    """A sentence item may hold more than one sentence ('Raised ... . Lowered ...')."""
    out = []
    for text in texts:
        out += [s for s in re.split(r"(?<=[.!?।])\s+(?=[A-Zऀ-ॿ(])", text.strip()) if s]
    return out


def readability(texts, language):
    sentences = split_sentences(texts)
    words = [w for s in sentences for w in s.split()]
    result = {"sentences": len(sentences), "words": len(words),
              "words_per_sentence": round(len(words) / max(1, len(sentences)), 1)}
    if language == "en":
        letters = [w for s in sentences for w in re.findall(r"[A-Za-z]+", s)]
        syl = sum(syllables(w) for w in letters) / max(1, len(letters))
        wps = len(letters) / max(1, len(sentences))
        result["flesch_reading_ease"] = round(206.835 - 1.015 * wps - 84.6 * syl, 1)
        result["flesch_kincaid_grade"] = round(0.39 * wps + 11.8 * syl - 15.59, 1)
    else:
        latin = sum(1 for w in words if re.search(r"[A-Za-z]", w))
        result["english_word_share"] = round(100 * latin / max(1, len(words)), 1)
    return result


# ----------------------------------------------------------------------------- one summary
def sentence_texts(summary):
    return [x["text"] for s in summary["sections"] for x in s["sentences"]]


def measure(summary, facts, audience, language, key_names):
    required = required_fact_ids(facts, audience, key_names)
    cited = {f for s in summary["sections"] for x in s["sentences"] for f in x["fact_ids"]}
    allowed = {f["id"] for f in facts}
    check = check_summary(summary, facts, audience, layout_for(audience, language), required, key_names, language)
    return {
        "grounding_passed": check["passed"],
        "supported_sentences": f"{check['supported']}/{check['sentences']}",
        "supported_percent": round(100 * check["supported"] / max(1, check["sentences"]), 1),
        "required_cited_percent": round(100 * len(cited & set(required)) / max(1, len(required)), 1),
        "facts_cited_percent": round(100 * len(cited & allowed) / max(1, len(allowed)), 1),
        "problems_now": [p["problem"] for p in check["problems"]],
        **readability(sentence_texts(summary), language),
    }


def category(problem):
    for name, pattern in CATEGORIES:
        if re.search(pattern, problem):
            return name
    return "other"


# ----------------------------------------------------------------------------- all summaries
def load_results(results_dir):
    results = {}
    for name in PATIENTS:
        for language in ("en", "hi"):
            path = Path(results_dir) / f"{name}_{language}.json"
            if path.exists():
                results[(name, language)] = json.loads(path.read_text(encoding="utf-8"))
    return results


def evaluate_all(results):
    rows = []
    for name in PATIENTS:
        history = json.loads((ROOT / "datasets" / "synthetic_patients" / f"{name}.json").read_text(encoding="utf-8"))
        analysis = analyse_history(history)
        facts = build_facts(analysis)
        key_names = [t["test_name"] for t in key_tests(analysis)]
        # one doctor summary per patient (always English); one patient summary per language
        for audience, language in (("patient", "en"), ("patient", "hi"), ("doctor", "en")):
            out = results.get((name, language))
            if not out:
                continue
            details = out["grounding_details"][audience]
            shown = out[f"{audience}_summary_sections"]
            template = template_summaries(analysis, facts, language)[f"{audience}_summary"]
            # the facts this audience may use (patients never see ML facts): same list for Gemini and template
            audience_facts = facts_for_ai(facts, analysis, audience)
            rejected = details.get("problems_before_retry", []) + details.get("ai_problems", [])
            rows.append({
                "id": f"{name[8]}-{audience}-{language}",
                "patient": name, "audience": audience, "language": language,
                "method": details["method"], "status": details["status"], "attempts": details.get("attempts", 0),
                "rejected_problems": [p["problem"] for p in rejected],
                "rejected_categories": sorted({category(p["problem"]) for p in rejected}),
                "shown": measure(shown, audience_facts, audience, language, key_names),
                "template": measure(template, audience_facts, audience, language, key_names),
                "text": render({**shown, "disclaimer": shown.get("disclaimer", "")}, facts),
            })
    return rows


def outcome_label(row):
    if row["method"] == "template":
        return "template fallback"
    return "Gemini, first try" if row["status"] == "passed" else "Gemini, after 1 retry"


# ----------------------------------------------------------------------------- human checklist
CHECKLIST_FIELDS = ["summary_id", "patient", "audience", "language", "criterion_id", "criterion",
                    "rater_1_score", "rater_2_score", "notes"]


def write_checklist(rows, path):
    """Create the checklist once; never overwrite scores that may already be filled in."""
    if path.exists():
        return False
    path.parent.mkdir(parents=True, exist_ok=True)
    with open(path, "w", newline="", encoding="utf-8-sig") as f:
        writer = csv.DictWriter(f, fieldnames=CHECKLIST_FIELDS)
        writer.writeheader()
        for row in rows:
            for cid, text in CRITERIA[row["audience"]]:
                writer.writerow({"summary_id": row["id"], "patient": PATIENTS[row["patient"]], "audience": row["audience"],
                                 "language": row["language"], "criterion_id": cid, "criterion": text,
                                 "rater_1_score": "", "rater_2_score": "", "notes": ""})
    return True


def _score(value):
    value = (value or "").strip()
    return int(value) if value in ("0", "1", "2") else None


def read_checklist(path):
    if not path.exists():
        return []
    for encoding in ("utf-8-sig", "cp1252"):
        try:
            with open(path, newline="", encoding=encoding) as f:
                return list(csv.DictReader(f))
        except UnicodeDecodeError:
            continue
    return []


def _same_text(a, b):
    return " ".join(nfc(a).split()) in " ".join(nfc(b).split())


def ai_review_results(path, rows):
    """Scores from ai_review.csv, reported separately from the human checklist. A summary counts as
    'changed since review' if the first sentence that was reviewed is no longer in it."""
    lines = read_checklist(path)
    if not lines:
        return None
    texts = {r["id"]: r["text"] for r in rows}
    changed = sorted({x["summary_id"] for x in lines if x["summary_id"] in texts
                      and not _same_text(x.get("reviewed_first_sentence", ""), texts[x["summary_id"]])})
    current = [x for x in lines if x["summary_id"] not in changed]
    summary = human_results([{**x, "rater_1_score": x.get("ai_score"), "rater_2_score": ""} for x in current])
    findings = [{"summary_id": x["summary_id"], "criterion_id": x["criterion_id"], "score": int(x["ai_score"]),
                 "note": x["ai_notes"]} for x in current if _score(x.get("ai_score")) is not None and int(x["ai_score"]) < 2]
    return {"reviewer": "Claude (Anthropic), an AI model - not a human rater", "scores": len(current),
            "changed_since_review": changed, "criteria": summary["criteria"] if summary else [],
            "findings": sorted(findings, key=lambda f: (f["score"], f["summary_id"], f["criterion_id"]))}


def human_results(checklist):
    """Mean score per criterion and agreement between the two raters (only rows with scores)."""
    per_criterion, pairs = {}, []
    for r in checklist:
        s1, s2 = _score(r.get("rater_1_score")), _score(r.get("rater_2_score"))
        scores = [s for s in (s1, s2) if s is not None]
        if scores:
            per_criterion.setdefault((r["audience"], r["criterion_id"], r["criterion"]), []).extend(scores)
        if s1 is not None and s2 is not None:
            pairs.append((s1, s2))
    if not per_criterion:
        return None
    agreement = None
    if pairs:
        agreement = {"rated_by_both": len(pairs),
                     "exact_agreement_percent": round(100 * sum(a == b for a, b in pairs) / len(pairs), 1),
                     "within_one_point_percent": round(100 * sum(abs(a - b) <= 1 for a, b in pairs) / len(pairs), 1)}
        try:
            from sklearn.metrics import cohen_kappa_score
            a, b = zip(*pairs)
            if len(set(a) | set(b)) > 1:
                agreement["weighted_kappa"] = round(float(cohen_kappa_score(a, b, weights="quadratic", labels=[0, 1, 2])), 2)
        except Exception:
            pass
    criteria = [{"audience": k[0], "criterion_id": k[1], "criterion": k[2], "scores": len(v),
                 "mean_score": round(mean(v), 2), "percent_of_max": round(100 * mean(v) / 2, 1)}
                for k, v in sorted(per_criterion.items())]
    return {"criteria": criteria, "agreement": agreement}


# ----------------------------------------------------------------------------- report
def _table(header, lines):
    out = ["| " + " | ".join(header) + " |", "|" + "|".join("---" for _ in header) + "|"]
    out += ["| " + " | ".join(str(c) for c in line) + " |" for line in lines]
    return "\n".join(out)


def write_report(rows, human, path, ai=None):
    n = len(rows)
    outcomes = {}
    for r in rows:
        outcomes[outcome_label(r)] = outcomes.get(outcome_label(r), 0) + 1
    categories = {}
    for r in rows:
        for p in r["rejected_problems"]:
            categories[category(p)] = categories.get(category(p), 0) + 1

    md = ["# Summary evaluation", "",
          "Generated by `python -m src.evaluation.evaluate_summaries` from the saved summaries of the three "
          "synthetic patients (A diabetes, B kidney, C liver). Patient summaries in English and Hindi, "
          f"doctor summaries in English: {n} summaries in total.", "",
          "## 1. How the summaries were produced", "",
          _table(["Outcome", "Summaries"], [(k, v) for k, v in sorted(outcomes.items())]), "",
          _table(["Summary", "Shown", "Attempts", "Mistakes caught in the rejected answer"],
                 [(r["id"], outcome_label(r), r["attempts"], "; ".join(r["rejected_categories"]) or "-") for r in rows]), "",
          "Mistakes the grounding check caught in rejected Gemini answers (each problem counted once):", "",
          _table(["Mistake type", "Count"], sorted(categories.items(), key=lambda x: -x[1])) if categories
          else "None: every Gemini answer passed the first time.", "",
          "## 2. Grounding and coverage (re-checked now)", "",
          "*Supported* = sentences whose numbers, dates, report ids and conditions are all in the facts they cite. "
          "*Required cited* = share of the facts the summary must include (important results, ongoing conditions and "
          "medicines, allergies; for doctors also every alert and the ML estimates).", "",
          _table(["Summary", "Shown: supported", "Shown: required cited", "Template: supported", "Template: required cited",
                  "Shown: all facts cited", "Template: all facts cited"],
                 [(r["id"], f"{r['shown']['supported_percent']}%", f"{r['shown']['required_cited_percent']}%",
                   f"{r['template']['supported_percent']}%", f"{r['template']['required_cited_percent']}%",
                   f"{r['shown']['facts_cited_percent']}%", f"{r['template']['facts_cited_percent']}%") for r in rows]), "",
          "## 3. Length and readability", "",
          "Flesch Reading Ease: higher = easier (60-70 is plain English; below 30 is very difficult). "
          "Flesch-Kincaid grade: the US school grade needed. Both are computed by our own code with an "
          "approximate syllable count, and medical words and units make any text look harder, so use them to "
          "*compare* Gemini with the template, not as absolute values.", "",
          _table(["Summary", "Sentences (shown / template)", "Words per sentence", "Reading ease", "Grade"],
                 [(r["id"], f"{r['shown']['sentences']} / {r['template']['sentences']}",
                   f"{r['shown']['words_per_sentence']} / {r['template']['words_per_sentence']}",
                   f"{r['shown']['flesch_reading_ease']} / {r['template']['flesch_reading_ease']}",
                   f"{r['shown']['flesch_kincaid_grade']} / {r['template']['flesch_kincaid_grade']}")
                  for r in rows if r["language"] == "en"]), "",
          "Hindi (no validated readability formula exists for Hindi in common tools):", "",
          _table(["Summary", "Sentences (shown / template)", "Words per sentence", "Words in English letters"],
                 [(r["id"], f"{r['shown']['sentences']} / {r['template']['sentences']}",
                   f"{r['shown']['words_per_sentence']} / {r['template']['words_per_sentence']}",
                   f"{r['shown']['english_word_share']}% / {r['template']['english_word_share']}%")
                  for r in rows if r["language"] == "hi"]), "",
          "English letters in Hindi summaries are expected for test names (HbA1c, eGFR), units and medicine names.", "",
          "## 4. Human evaluation", ""]
    if human:
        md += [f"Scale: {SCORE_GUIDE}.", "",
               _table(["Audience", "Criterion", "Scores", "Mean (0-2)", "% of maximum"],
                      [(c["audience"], f"{c['criterion_id']} {c['criterion']}", c["scores"], c["mean_score"],
                        f"{c['percent_of_max']}%") for c in human["criteria"]]), ""]
        a = human["agreement"]
        if a:
            md += [f"Agreement between the two raters on {a['rated_by_both']} scores: {a['exact_agreement_percent']}% "
                   f"exact, {a['within_one_point_percent']}% within one point"
                   + (f", quadratic weighted kappa {a['weighted_kappa']}." if "weighted_kappa" in a else "."), ""]
    else:
        md += ["Not filled in yet: two raters score `docs/evaluation/human_checklist.csv` while reading "
               "`docs/evaluation/review_pack.md`, then this script is run again.", ""]
    if (path.parent / "v1" / "summary_evaluation.md").exists():
        md += ["The human checklist and the AI review of the **previous version** of the summaries (before the "
               "trend-wording check was added) are in `docs/evaluation/v1/summary_evaluation.md`.", ""]
    md += ["## 5. Independent AI review (not a human evaluation)", ""]
    if ai and ai["criteria"]:
        md += [f"The same checklist was scored by **{ai['reviewer']}**, using the records in "
               "`datasets/synthetic_patients/` as ground truth, with a reason for every score "
               "(`docs/evaluation/ai_review.csv`). This is a second, independent check of Gemini's output; "
               "it is not a substitute for the human checklist in section 4.", "",
               "For correctness (P1, D1): 2 = every statement is correct and clear; 1 = no statement contradicts "
               "the records but some are ambiguous; 0 = at least one statement contradicts the records.", "",
               _table(["Audience", "Criterion", "Scores", "Mean (0-2)", "% of maximum"],
                      [(c["audience"], f"{c['criterion_id']} {c['criterion']}", c["scores"], c["mean_score"],
                        f"{c['percent_of_max']}%") for c in ai["criteria"]]), ""]
        if ai["changed_since_review"]:
            md += [f"**Warning:** {', '.join(ai['changed_since_review'])} changed after the review and "
                   "are left out of these numbers. Review them again.", ""]
        md += ["Findings (every score below 2, most serious first):", "",
               _table(["Summary", "Criterion", "Score", "Reason"],
                      [(f["summary_id"], f["criterion_id"], f["score"], f["note"]) for f in ai["findings"]]), ""]
    elif ai and ai["changed_since_review"]:
        md += ["All reviewed summaries have changed since the AI review; it must be redone.", ""]
    else:
        md += ["No AI review file (`docs/evaluation/ai_review.csv`).", ""]
    md += ["## 6. What was not measured, and limits", "",
           "- **ROUGE / BERTScore:** not computed. They need human-written reference summaries; these synthetic "
           "patients have none, and scoring against our own template would only measure similarity to the template.",
           "- **Grounding** proves that numbers, dates, report ids and condition names come from the cited facts. "
           "It cannot prove that every sentence means exactly what the facts mean; that is what the human "
           "checklist is for.",
           "- **Sample size:** 3 synthetic patients. The results show that the method works, not how well it "
           "generalises. Real patient records were not used.",
           "- **Gemini output varies** between runs; these numbers describe the saved run.", ""]
    path.write_text("\n".join(md), encoding="utf-8")


def write_review_pack(rows, path):
    md = ["# Review pack: summaries to score", "",
          f"Score each summary in `human_checklist.csv` ({SCORE_GUIDE}). Two people score independently, "
          "without discussing first. Write a short note for every score below 2.", ""]
    for audience in ("patient", "doctor"):
        md += [f"## Criteria for {audience} summaries", ""]
        md += [f"- **{cid}** {text}" for cid, text in CRITERIA[audience]] + [""]
    for r in rows:
        md += [f"## {r['id']}: patient {PATIENTS[r['patient']]}, {r['audience']} summary, "
               f"{'Hindi' if r['language'] == 'hi' else 'English'}", "",
               f"Shown: {outcome_label(r)}. Grounding re-check: {r['shown']['supported_sentences']} sentences supported.", "",
               "```text", r["text"], "```", ""]
    path.write_text("\n".join(md), encoding="utf-8")


def evaluate(results_dir=RESULTS_DIR, out_dir=OUT_DIR):
    results = load_results(results_dir)
    if not results:
        raise FileNotFoundError(f"No results in {results_dir}. Run: python -m src.summaries.ai_summaries --all")
    rows = evaluate_all(results)
    out_dir = Path(out_dir)
    out_dir.mkdir(parents=True, exist_ok=True)
    created = write_checklist(rows, out_dir / "human_checklist.csv")
    human = human_results(read_checklist(out_dir / "human_checklist.csv"))
    ai = ai_review_results(out_dir / "ai_review.csv", rows)
    write_report(rows, human, out_dir / "summary_evaluation.md", ai)
    write_review_pack(rows, out_dir / "review_pack.md")
    metrics = {"summaries": [{k: v for k, v in r.items() if k != "text"} for r in rows], "human": human,
               "ai_review": ai}
    (out_dir / "metrics.json").write_text(json.dumps(metrics, ensure_ascii=False, indent=1), encoding="utf-8")
    return rows, human, created, ai


if __name__ == "__main__":
    try:
        rows, human, created, ai = evaluate()
    except FileNotFoundError as error:
        print(error)
        sys.exit(1)
    print(f"{'summary':<14}{'shown':<24}{'supported':<11}{'required':<10}{'reading ease / words per sentence'}")
    for r in rows:
        s = r["shown"]
        ease = s.get("flesch_reading_ease", f"{s['words_per_sentence']} w/s")
        print(f"{r['id']:<14}{outcome_label(r):<24}{s['supported_percent']:<11}{s['required_cited_percent']:<10}{ease}")
    print("\nWritten: docs/evaluation/summary_evaluation.md, metrics.json, review_pack.md")
    print("Human checklist:", "created docs/evaluation/human_checklist.csv" if created else
          "docs/evaluation/human_checklist.csv already exists (not overwritten)")
    print("Human scores:", "included" if human else "not filled in yet")
    if ai:
        print(f"AI review (Claude, not human): {ai['scores']} scores, {len(ai['findings'])} below 2")
        if ai["changed_since_review"]:
            print("  WARNING - changed since the review, not counted:", ", ".join(ai["changed_since_review"]))
