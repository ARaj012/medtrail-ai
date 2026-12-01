from datetime import date

from fastapi.testclient import TestClient

from app.duplicates import DOCTOR_DECIDES, DuplicateRequest, check, load_rules
from app.main import app

HISTORY = [
    {"report_id": "R1", "patient_id": "P1", "test_name": "HbA1c", "value": 6.5, "unit": "%",
     "ref_low": 4.0, "ref_high": 5.6, "test_date": "2026-06-01", "lab_name": "City Diagnostics"},
    {"report_id": "R2", "patient_id": "P1", "test_name": "HbA1c", "value": 6.8, "unit": "%",
     "ref_low": 4.0, "ref_high": 5.6, "test_date": "2026-11-09", "lab_name": "City Diagnostics"},
    {"report_id": "R3", "patient_id": "P1", "test_name": "HbA1c", "value": 7.0, "unit": "%",
     "ref_low": 4.0, "ref_high": 5.6, "test_date": "2027-01-01", "lab_name": "Future Lab"},   # after check date
]
# a TEST-ONLY rule set; the real file holds placeholders until a doctor reviews it
TEST_RULES = {"HbA1c": {"validity_days": 90, "source": "test fixture (not medical advice)", "reviewed_by": "pytest"}}


def run(planned, rules=None, results=HISTORY):
    req = DuplicateRequest(planned_tests=planned, test_results=results, check_date=date(2026, 11, 30))
    return check(req, rules if rules is not None else {})


def test_latest_result_and_days_since():
    out = run(["Glycated Haemoglobin"])
    a = out["results"][0]
    assert a["standard_name"] == "HbA1c"
    assert a["latest_result"]["report_id"] == "R2"            # newest, but not the future-dated one
    assert "patient_id" not in a["latest_result"]
    assert a["days_since"] == 21
    assert "3 weeks ago" in a["message"]
    assert out["note"] == DOCTOR_DECIDES


def test_no_rule_means_still_valid_is_null():
    a = run(["HbA1c"])["results"][0]
    assert a["still_valid"] is None and a["validity_days"] is None
    assert "No reviewed validity rule" in a["message"]


def test_rule_with_source_gives_true_or_false():
    assert run(["HbA1c"], TEST_RULES)["results"][0]["still_valid"] is True
    old = [dict(HISTORY[0])]
    a = run(["HbA1c"], TEST_RULES, old)["results"][0]
    assert a["still_valid"] is False and a["days_since"] == 182


def test_unknown_and_never_done():
    out = run(["Serum Amylase", "Serum Creatinine"])
    assert out["results"][0]["standard_name"] is None and "not a recognised" in out["results"][0]["message"]
    assert out["results"][1]["latest_result"] is None and "No earlier" in out["results"][1]["message"]


def test_shipped_rules_file_invents_nothing():
    rules = load_rules()
    from app.standard_tests import ALL_UNITS
    assert set(rules) == set(ALL_UNITS)
    for name, rule in rules.items():
        # until a doctor fills a row WITH a source, no validity period may exist
        if rule["validity_days"] is not None:
            assert "placeholder" not in rule["source"].lower(), name


def test_endpoint(monkeypatch):
    monkeypatch.setenv("MEDTRAIL_SERVICE_KEY", "k" * 40)
    client = TestClient(app)
    body = {"planned_tests": ["HbA1c", "BUN"], "test_results": HISTORY, "check_date": "2026-11-30"}
    assert client.post("/duplicates/check", json=body).status_code == 401
    r = client.post("/duplicates/check", json=body, headers={"X-Service-Key": "k" * 40})
    assert r.status_code == 200 and r.json()["note"] == DOCTOR_DECIDES
    bad = client.post("/duplicates/check", json={"planned_tests": []}, headers={"X-Service-Key": "k" * 40})
    assert bad.status_code == 422 and bad.json()["error"] == "invalid_input"
