"""The test report must rebuild exactly the test set used in training. Run: python -m pytest -v"""
import pytest

from src.prediction import test_report
from src.prediction.predict import ROOT


@pytest.mark.parametrize("disease", test_report.DISEASES)
def test_stored_metrics_are_reproduced(disease):
    if not (ROOT / "models" / f"{disease}_pipeline.joblib").exists():
        pytest.skip("model not trained")
    stored, metrics, matrix, n = test_report.evaluate(disease)
    assert test_report.mismatches(stored["test_metrics"], metrics) == {}
    assert matrix["tn"] + matrix["fp"] + matrix["fn"] + matrix["tp"] == n
    assert set(metrics) == set(test_report.METRICS)


def test_a_different_stored_value_is_reported():
    assert test_report.mismatches({"roc_auc": 0.80, "accuracy": 0.70}, {"roc_auc": 0.761, "accuracy": 0.70}) == \
        {"roc_auc": (0.80, 0.761)}
