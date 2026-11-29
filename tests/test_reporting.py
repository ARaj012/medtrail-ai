"""Tests for the README results generator. Run from the project folder: python -m pytest -v"""
import json
import shutil
from pathlib import Path

from src.reporting import results_tables as rt

REAL_ROOT = Path(__file__).resolve().parents[1]


def test_tables_are_built_from_the_result_files(tmp_path, monkeypatch):
    (tmp_path / "models").mkdir()
    for d in rt.DISEASES:
        src = REAL_ROOT / "models" / f"{d}_metrics.json"
        if src.exists():
            shutil.copy(src, tmp_path / "models")
    row = {"id": "A-patient-en", "audience": "patient", "language": "en", "method": "gemini", "status": "passed",
           "shown": {"supported_percent": 100.0, "required_cited_percent": 100.0, "flesch_reading_ease": 61.3,
                     "words_per_sentence": 17.0}}
    doctor = dict(row, id="A-doctor-en", audience="doctor", status="passed_after_retry",
                  shown=dict(row["shown"], flesch_reading_ease=55.8))
    (tmp_path / "docs" / "evaluation" / "v1").mkdir(parents=True)
    (tmp_path / "docs" / "evaluation" / "metrics.json").write_text(json.dumps({"summaries": [row, doctor]}))
    criteria = [{"audience": "patient", "criterion_id": "P1", "criterion": "Correct", "mean_score": 1.17,
                 "percent_of_max": 58.3}]
    (tmp_path / "docs" / "evaluation" / "v1" / "metrics.json").write_text(
        json.dumps({"human": {"criteria": criteria}, "ai_review": {"criteria": criteria}}))
    (tmp_path / "readme.md").write_text(f"# Title\n\n{rt.START}\nOLD-PLACEHOLDER\n{rt.END}\n\n## After\n", encoding="utf-8")
    monkeypatch.setattr(rt, "ROOT", tmp_path)

    assert rt.build() is True
    readme = (tmp_path / "readme.md").read_text(encoding="utf-8")
    assert "OLD-PLACEHOLDER" not in readme and readme.startswith("# Title") and readme.rstrip().endswith("## After")
    assert "1 Gemini, after 1 retry, 1 Gemini, first try" in readme
    assert "patient summaries 61.3, doctor summaries 55.8" in readme
    assert "human checklist" in readme and "independent AI review" in readme and "58.3%" in readme
    if (tmp_path / "models" / "diabetes_metrics.json").exists():
        assert "| diabetes | Logistic Regression |" in readme
    assert (tmp_path / "docs" / "results.md").exists()


def test_missing_files_do_not_crash(tmp_path, monkeypatch):
    monkeypatch.setattr(rt, "ROOT", tmp_path)
    (tmp_path / "docs").mkdir()
    assert rt.build() is False                         # no readme.md
    text = (tmp_path / "docs" / "results.md").read_text(encoding="utf-8")
    assert "not trained" in text and "No summary evaluation found" in text
