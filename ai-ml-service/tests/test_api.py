"""Tests for the MedTrail ML/AI API. Gemini is never called: it is replaced by a fake.
Run from the project folder: python -m pytest -v"""
import copy
import json
from pathlib import Path

import pytest
from fastapi.testclient import TestClient

from src.api import main
from src.summaries import ai_summaries
from src.summaries.gemini_client import GeminiUnavailable

DATA = Path(__file__).resolve().parents[1] / "datasets" / "synthetic_patients"


def history(name="patient_A_diabetes"):
    return json.loads((DATA / f"{name}.json").read_text(encoding="utf-8"))


@pytest.fixture
def client(tmp_path, monkeypatch):
    """A test client with its own empty summary cache and with Gemini switched off."""
    monkeypatch.setenv("MEDTRAIL_CACHE_DIR", str(tmp_path))

    def no_gemini(prompt, system_instruction=None):
        raise GeminiUnavailable("Gemini is not used in tests")
    monkeypatch.setattr(ai_summaries, "generate_json", no_gemini)
    return TestClient(main.app, raise_server_exceptions=False)


# ----------------------------------------------------------------------------- normal use
def test_health_lists_models(client):
    body = client.get("/health").json()
    assert body["status"] == "ok" and set(body["models_available"]) == {"diabetes", "kidney", "liver", "heart"}


def test_predict_risk_gives_estimates_and_never_guesses_missing_inputs(client):
    h = history()
    r = client.post("/ml/predict-risk", json={"profile": h["profile"], "test_results": h["test_results"]})
    assert r.status_code == 200
    risks = r.json()["risks"]
    assert risks["diabetes"]["status"] == "ok" and 0 <= risks["diabetes"]["probability"] <= 1
    assert risks["diabetes"]["explanation"]["contributions"]
    assert risks["kidney"]["status"] == "needs_more_data" and risks["kidney"]["missing"]
    assert "Not a diagnosis" in r.json()["disclaimer"]


def test_predict_risk_marks_documented_diagnosis(client):
    h = history()
    r = client.post("/ml/predict-risk", json={"profile": h["profile"], "test_results": h["test_results"],
                                              "conditions": h["conditions"], "diseases": ["diabetes"]})
    risk = r.json()["risks"]["diabetes"]
    assert list(r.json()["risks"]) == ["diabetes"]
    assert risk["already_documented"][0]["name"] == "Diabetes" and "not meaningful" in risk["documented_note"]


def test_trends_returns_alerts_most_serious_first(client):
    r = client.post("/ml/trends", json={"test_results": history("patient_B_kidney")["test_results"]})
    body = r.json()
    assert r.status_code == 200 and body["alert_count"] == len(body["alerts"]) > 0
    order = {"high": 0, "moderate": 1, "low": 2}
    assert [order[a["severity"]] for a in body["alerts"]] == sorted(order[a["severity"]] for a in body["alerts"])


@pytest.mark.parametrize("language", ["en", "hi"])
def test_summary_has_the_agreed_fields(client, language):
    r = client.post("/ai/summary", json={"history": history(), "language": language, "use_ai": False})
    body = r.json()
    assert r.status_code == 200
    assert {"patient_summary", "doctor_summary", "source_report_ids", "grounding_status"} <= set(body)
    assert body["grounding_status"] == "template_only" and "A-R10" in body["source_report_ids"]


def test_summary_falls_back_to_template_when_gemini_is_unavailable(client):
    r = client.post("/ai/summary", json={"history": history(), "use_ai": True})
    body = r.json()
    assert r.status_code == 200 and body["grounding_status"] == "fallback_template"
    assert "Gemini is not used in tests" in body["grounding_details"]["patient"]["reason"]


def test_summary_uses_gemini_answer_when_it_passes_the_check(client, monkeypatch):
    from src.history_analysis.organise import analyse_history
    from src.summaries.templates import template_summaries
    template = template_summaries(analyse_history(history()))
    answers = [template["patient_summary"], template["doctor_summary"]]
    monkeypatch.setattr(ai_summaries, "generate_json", lambda prompt, system=None: copy.deepcopy(answers.pop(0)))
    body = client.post("/ai/summary", json={"history": history(), "use_ai": True}).json()
    assert body["grounding_status"] == "passed"
    assert body["grounding_details"]["patient"]["method"] == "gemini"


def test_analyze_returns_everything_without_internal_fields(client):
    r = client.post("/analyze", json={"history": history("patient_C_liver"), "use_ai": False})
    body = r.json()
    assert r.status_code == 200
    assert {"trends", "screening", "risks", "conditions", "medications"} <= set(body["analysis"])
    assert body["summary"]["grounding_status"] == "template_only"
    assert "_fact_ids" not in r.text
    no_summary = client.post("/analyze", json={"history": history(), "include_summary": False}).json()
    assert no_summary["summary"] is None                     # explicit null when include_summary is false


# ----------------------------------------------------------------------------- bad input
def bad_history(**changes):
    h = history()
    for path, value in changes.items():
        target = h
        *parents, last = path.split("__")
        for key in parents:
            target = target[int(key)] if key.isdigit() else target[key]
        target[int(last) if last.isdigit() else last] = value
    return h


@pytest.mark.parametrize("changes, field", [
    ({"profile__age": 300}, "history.profile.age"),
    ({"profile__sex": "unknown"}, "history.profile.sex"),
    ({"test_results__0__value": "high"}, "history.test_results.0.value"),
    ({"test_results__0__test_date": "06/03/2021"}, "history.test_results.0.test_date"),
    ({"conditions__0__status": "maybe"}, "history.conditions.0.status"),
    ({"reports": []}, "history.reports"),
])
def test_invalid_values_are_rejected_with_the_field_name(client, changes, field):
    r = client.post("/ai/summary", json={"history": bad_history(**changes), "use_ai": False})
    body = r.json()
    assert r.status_code == 422 and body["error"] == "invalid_input"
    assert any(d["field"] == field for d in body["details"]), body["details"]


def test_items_must_point_to_an_existing_report(client):
    h = history()
    h["test_results"].append(dict(h["test_results"][0], report_id="X-R99"))
    r = client.post("/ai/summary", json={"history": h, "use_ai": False})
    assert r.status_code == 422 and "X-R99" in r.json()["details"][0]["problem"]
    assert not r.json()["details"][0]["problem"].startswith("Value error")


def test_other_rules(client):
    h = history()
    t = dict(h["test_results"][0], ref_low=10, ref_high=5)
    assert client.post("/ml/trends", json={"test_results": [t]}).status_code == 422
    assert client.post("/ml/trends", json={"test_results": []}).status_code == 422
    p = dict(h["profile"], systolic_bp=80, diastolic_bp=90)
    assert client.post("/ml/predict-risk", json={"profile": p, "test_results": []}).status_code == 422
    assert client.post("/ml/predict-risk", json={"profile": h["profile"], "test_results": [],
                                                 "diseases": ["cancer"]}).status_code == 422
    h["reports"].append(dict(h["reports"][0]))
    assert "unique" in client.post("/ai/summary", json={"history": h}).json()["details"][0]["problem"]


def test_sex_is_normalised(client):
    h = history()
    h["profile"]["sex"] = "M"
    r = client.post("/ml/predict-risk", json={"profile": h["profile"], "test_results": h["test_results"]})
    assert r.status_code == 200


# ----------------------------------------------------------------------------- privacy and failures
def test_fields_outside_the_format_are_dropped(client):
    h = history()
    h["patient_name"] = "Ravi Kumar"
    h["profile"]["phone"] = "9876543210"
    h["profile"]["address"] = "12 MG Road"
    r = client.post("/analyze", json={"history": h, "use_ai": False})
    assert r.status_code == 200
    assert "Ravi Kumar" not in r.text and "9876543210" not in r.text and "MG Road" not in r.text


def test_unexpected_error_returns_500_without_patient_data(client, monkeypatch):
    def broken(history):
        raise RuntimeError("failed while reading SYN-A Diabetes")
    monkeypatch.setattr(main, "analyse_history", broken)
    r = client.post("/analyze", json={"history": history(), "use_ai": False})
    assert r.status_code == 500 and r.json()["error"] == "internal_error"
    assert "SYN-A" not in r.text and "Diabetes" not in r.text


# ----------------------------------------------------------------------------- the /docs page
def test_docs_page_has_patient_examples_and_the_real_error_format(client):
    assert client.get("/docs").status_code == 200
    spec = client.get("/openapi.json").json()
    summary = spec["paths"]["/ai/summary"]["post"]
    examples = summary["requestBody"]["content"]["application/json"]["examples"]
    assert {"patient_A", "patient_B", "patient_C", "patient_B_hindi", "invalid"} <= set(examples)
    assert examples["patient_A"]["value"]["history"]["patient_id"] == "SYN-A"
    error_schema = summary["responses"]["422"]["content"]["application/json"]["schema"]["$ref"]
    assert error_schema.endswith("/ErrorResponse")
    assert spec["paths"]["/ml/trends"]["post"]["tags"] == ["ML (risk estimates and trends)"]


@pytest.mark.parametrize("path, key", [("/ml/predict-risk", "predict"), ("/ml/trends", "trends"),
                                       ("/ai/summary", "summary"), ("/analyze", "analyze")])
def test_every_docs_example_works(client, path, key):
    for name, example in main.EXAMPLES[key].items():
        body = dict(example["value"], **({"use_ai": False} if "history" in example["value"] else {}))
        r = client.post(path, json=body)
        assert r.status_code == (422 if name == "invalid" else 200), (path, name, r.text[:200])


def test_service_key_required_when_configured(client, monkeypatch):
    body = {"test_results": history("patient_B_kidney")["test_results"]}
    monkeypatch.setenv("MEDTRAIL_SERVICE_KEY", "k" * 40)
    assert client.post("/ml/trends", json=body).status_code == 401
    assert client.post("/ml/trends", json=body, headers={"X-Service-Key": "wrong"}).status_code == 401
    assert client.post("/ml/trends", json=body, headers={"X-Service-Key": "k" * 40}).status_code == 200
    health = client.get("/health")
    assert health.status_code == 200 and health.json()["service_key_required"] is True


def test_summary_works_for_a_new_patient_with_an_empty_profile(client):
    """A patient who has not filled in age/sex yet must still get summaries (found by the Postman run)."""
    h = history()
    rid = h["reports"][-1]["report_id"]
    h["profile"] = {"age": None, "sex": None, "pregnant": False}
    h["reports"] = [dict(r, description="", facility="") for r in h["reports"] if r["report_id"] == rid]
    h["test_results"] = [t for t in h["test_results"] if t["report_id"] == rid]
    for key in ("conditions", "medications", "allergies", "bp_readings"):
        h[key] = []
    for language in ("en", "hi"):
        r = client.post("/ai/summary", json={"history": h, "language": language, "use_ai": False})
        assert r.status_code == 200, r.text
        body = r.json()
        assert "None" not in body["doctor_summary"] and "None" not in body["patient_summary"]
        assert "()" not in body["doctor_summary"] and "(, )" not in body["doctor_summary"]
