"""
Calls the running MedTrail API with a synthetic patient, the same way Member 2's backend will.

1. In one terminal, start the server:   uvicorn src.api.main:app --reload
2. In a second terminal, run:            python -m src.api.demo_client patient_B_kidney en
   (patients: patient_A_diabetes, patient_B_kidney, patient_C_liver; languages: en, hi;
    add --template-only to skip Gemini)
"""
import json
import sys
from pathlib import Path

import httpx

ROOT = Path(__file__).resolve().parents[2]
API = "http://127.0.0.1:8000"


def main():
    args = [a for a in sys.argv[1:] if not a.startswith("--")]
    name = args[0] if args else "patient_A_diabetes"
    language = args[1] if len(args) > 1 else "en"
    history = json.loads((ROOT / "datasets" / "synthetic_patients" / f"{name}.json").read_text(encoding="utf-8"))

    try:
        health = httpx.get(f"{API}/health", timeout=10).json()
    except httpx.ConnectError:
        print(f"Cannot reach {API}. Start the server first: uvicorn src.api.main:app --reload")
        sys.exit(1)
    print("GET  /health          ->", health)

    r = httpx.post(f"{API}/ml/predict-risk", timeout=60,
                   json={"profile": history["profile"], "test_results": history["test_results"],
                         "conditions": history["conditions"]})
    print(f"POST /ml/predict-risk -> {r.status_code}")
    for disease, risk in r.json()["risks"].items():
        detail = f"{risk['risk_level']} (probability {risk['probability']})" if risk["status"] == "ok" else risk["message"]
        note = "  [already documented: estimate not meaningful]" if risk.get("already_documented") else ""
        print(f"     {disease:<9} {risk['status']:<16} {detail}{note}")

    r = httpx.post(f"{API}/ml/trends", timeout=60, json={"test_results": history["test_results"]})
    body = r.json()
    print(f"POST /ml/trends       -> {r.status_code}: {body['tests_analysed']} tests, {body['alert_count']} alerts")
    for a in body["alerts"][:3]:
        print(f"     {a['severity']:<9} {a['test_name']}: {a['explanation']}")

    r = httpx.post(f"{API}/ai/summary", timeout=180,
                   json={"history": history, "language": language, "use_ai": "--template-only" not in sys.argv})
    body = r.json()
    print(f"POST /ai/summary      -> {r.status_code}: grounding_status = {body['grounding_status']}, "
          f"{len(body['source_report_ids'])} source reports")
    print("\n" + body["patient_summary"])


if __name__ == "__main__":
    main()
