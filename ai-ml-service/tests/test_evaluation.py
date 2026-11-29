"""Tests for the summary evaluation (no Gemini needed). Run from the project folder: python -m pytest -v"""
import copy
import csv
import json

from src.evaluation.evaluate_summaries import (ai_review_results, category, evaluate, human_results, read_checklist,
                                               readability, syllables, write_checklist)
from src.history_analysis.organise import analyse_history
from src.summaries.ai_summaries import summaries
from src.summaries.facts import build_facts
from src.summaries.templates import template_summaries
from pathlib import Path

# Helpers defined here (not imported from another test file), so the tests run on every computer
DATA = Path(__file__).resolve().parents[1] / "datasets" / "synthetic_patients"
PATIENTS = ["patient_A_diabetes", "patient_B_kidney", "patient_C_liver"]


class FakeGemini:
    """Stands in for Gemini: returns the prepared answers one after another."""
    def __init__(self, *answers):
        self.answers = list(answers)

    def __call__(self, prompt, system_instruction=None):
        return copy.deepcopy(self.answers.pop(0))


def test_syllables_and_flesch_rank_simple_text_as_easier():
    assert syllables("blood") == 1 and syllables("table") == 2 and syllables("cholesterol") == 4
    easy = readability(["Your sugar is high.", "Talk to your doctor."], "en")
    hard = readability(["Hypertriglyceridemia necessitates comprehensive pharmacological reconsideration."], "en")
    assert easy["flesch_reading_ease"] > 80 > hard["flesch_reading_ease"]
    assert hard["flesch_kincaid_grade"] > easy["flesch_kincaid_grade"]


def test_hindi_readability_counts_english_words():
    r = readability(["आपका HbA1c 7 % है।", "यह सामान्य सीमा से ज़्यादा है।"], "hi")
    assert r["sentences"] == 2 and "flesch_reading_ease" not in r and 0 < r["english_word_share"] < 50


def test_real_problem_messages_get_the_right_category():
    assert category("number 9.4 is not in the cited facts") == "number not in cited facts"
    assert category("date (1995, 8, 19) is not in the cited facts") == "date not in cited facts"
    assert category("does not say that LDL Cholesterol is above the usual range: ...") == \
        "did not say a result is above/below range"
    assert category("contains letters from another script (ARABIC): یم").startswith("script")
    assert category("the answer was not complete, valid JSON (...)") == "unreadable answer (broken JSON)"
    assert category("trend wording: says 'went up from 128.5 to 126.3', but ...") == "trend wording contradicts the values"
    assert category("cites a data_note fact in section 'X'; data_note facts belong in: 7.") == \
        "fact in the wrong section / layout"


def test_checklist_is_created_once_and_never_overwritten(tmp_path):
    rows = [{"id": "A-patient-en", "patient": "patient_A_diabetes", "audience": "patient", "language": "en"},
            {"id": "A-doctor-en", "patient": "patient_A_diabetes", "audience": "doctor", "language": "en"}]
    path = tmp_path / "human_checklist.csv"
    assert write_checklist(rows, path) is True
    lines = read_checklist(path)
    assert len(lines) == 14 and lines[0]["criterion_id"] == "P1" and lines[-1]["criterion_id"] == "D7"
    path.write_text(path.read_text(encoding="utf-8-sig").replace("P1,Correct", "P1,Correct (scored)"), encoding="utf-8-sig")
    assert write_checklist(rows, path) is False
    assert "scored" in path.read_text(encoding="utf-8-sig")


def test_human_scores_and_rater_agreement():
    rows = [{"audience": "patient", "criterion_id": "P1", "criterion": "Correct", "rater_1_score": "2", "rater_2_score": "2"},
            {"audience": "patient", "criterion_id": "P1", "criterion": "Correct", "rater_1_score": "2", "rater_2_score": "1"},
            {"audience": "patient", "criterion_id": "P3", "criterion": "Easy", "rater_1_score": "1", "rater_2_score": ""},
            {"audience": "patient", "criterion_id": "P4", "criterion": "Calm", "rater_1_score": "", "rater_2_score": ""}]
    h = human_results(rows)
    p1 = next(c for c in h["criteria"] if c["criterion_id"] == "P1")
    assert p1["scores"] == 4 and p1["mean_score"] == 1.75
    assert h["agreement"]["rated_by_both"] == 2 and h["agreement"]["exact_agreement_percent"] == 50.0
    assert not any(c["criterion_id"] == "P4" for c in h["criteria"])          # empty rows are ignored
    assert human_results([{"audience": "patient", "criterion_id": "P1", "criterion": "x",
                           "rater_1_score": "", "rater_2_score": ""}]) is None


def test_full_evaluation_on_simulated_results(tmp_path):
    results = tmp_path / "results"
    results.mkdir()
    for name in PATIENTS:
        analysis = analyse_history(json.loads((DATA / f"{name}.json").read_text(encoding="utf-8")))
        facts = build_facts(analysis)
        for language in ("en", "hi"):
            t = template_summaries(analysis, facts, language)
            out = summaries(analysis, language, generate=FakeGemini(t["patient_summary"], t["doctor_summary"]),
                            cache_dir=tmp_path / "cache")
            (results / f"{name}_{language}.json").write_text(json.dumps(out, ensure_ascii=False), encoding="utf-8")
    rows, human, created, ai = evaluate(results, tmp_path / "out")
    assert len(rows) == 9 and created and human is None and ai is None
    assert all(r["shown"]["supported_percent"] == 100.0 and r["shown"]["required_cited_percent"] == 100.0 for r in rows)
    assert all(r["shown"]["facts_cited_percent"] == r["template"]["facts_cited_percent"] for r in rows)
    report = (tmp_path / "out" / "summary_evaluation.md").read_text(encoding="utf-8")
    assert "ROUGE / BERTScore:** not computed" in report and "Not filled in yet" in report
    assert (tmp_path / "out" / "review_pack.md").read_text(encoding="utf-8").count("```text") == 9


def test_ai_review_is_reported_separately_and_detects_changed_summaries(tmp_path):
    import csv as _csv
    rows = [{"id": "A-patient-en", "text": "- The first sentence. [A-R01]\n- Second."},
            {"id": "B-patient-en", "text": "- A new first sentence. [B-R01]"}]
    path = tmp_path / "ai_review.csv"
    with open(path, "w", newline="", encoding="utf-8-sig") as f:
        w = _csv.DictWriter(f, fieldnames=["summary_id", "audience", "criterion_id", "criterion", "ai_score",
                                           "ai_notes", "reviewed_first_sentence"])
        w.writeheader()
        w.writerow({"summary_id": "A-patient-en", "audience": "patient", "criterion_id": "P1", "criterion": "Correct",
                    "ai_score": "0", "ai_notes": "wrong direction", "reviewed_first_sentence": "The first sentence."})
        w.writerow({"summary_id": "A-patient-en", "audience": "patient", "criterion_id": "P4", "criterion": "Calm",
                    "ai_score": "2", "ai_notes": "", "reviewed_first_sentence": "The first sentence."})
        w.writerow({"summary_id": "B-patient-en", "audience": "patient", "criterion_id": "P1", "criterion": "Correct",
                    "ai_score": "2", "ai_notes": "", "reviewed_first_sentence": "The OLD first sentence."})
    ai = ai_review_results(path, rows)
    assert "not a human" in ai["reviewer"]
    assert ai["changed_since_review"] == ["B-patient-en"] and ai["scores"] == 2
    assert ai["findings"] == [{"summary_id": "A-patient-en", "criterion_id": "P1", "score": 0, "note": "wrong direction"}]
