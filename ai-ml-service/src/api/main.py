"""
MedTrail ML/AI service (Member 5): risk estimates, trends, screening and AI summaries over HTTP.

Start it from the project folder:
    uvicorn src.api.main:app --reload
Then open http://127.0.0.1:8000/docs to try every endpoint in the browser.

Endpoints
    GET  /health            is the service up, which models are loaded, is a Gemini key configured
    POST /ml/predict-risk   ML screening estimates (not diagnoses) for diabetes, kidney, liver, heart
    POST /ml/trends         trends over the last 3 reports per test, with alerts
    POST /ai/summary        patient summary (English or Hindi) + doctor summary, grounded in the records
    POST /analyze           everything above in one call, from a patient's whole history

Errors
    422 invalid_input       the request does not match the format (the reply says which field and why)
    500 internal_error      unexpected failure; no patient data is logged or returned
    Gemini being unavailable is NOT an error: the template summary is returned (grounding_status says so).
"""
import copy
import hmac
import json
import logging
import os
import re
from pathlib import Path
from typing import Annotated

from fastapi import Body, FastAPI, Request
from fastapi.exceptions import RequestValidationError
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import JSONResponse

from src.api.schemas import (AnalyzeRequest, AnalyzeResponse, ErrorResponse, PredictRiskRequest,
                             PredictRiskResponse, SummaryRequest, SummaryResponse, TrendsRequest, TrendsResponse)
from src.history_analysis.organise import DOCUMENTED_PATTERNS, analyse_history
from src.prediction.predict import DISCLAIMER, MODEL_SPECS, predict_disease
from src.summaries import ai_summaries
from src.trends.trends import analyse_trends

ROOT = Path(__file__).resolve().parents[2]
log = logging.getLogger("medtrail.api")

app = FastAPI(
    title="MedTrail ML/AI service",
    version="1.0.0",
    description="Risk screening estimates, trend analysis and grounded AI summaries for MedTrail. "
                "All outputs are decision aids, not diagnoses. Use synthetic data only.\n\n"
                "**Try it:** open an endpoint, click *Try it out*, pick an example (synthetic patients A, B, C) "
                "and click *Execute*. Integration guide: `docs/api.md`.",
    responses={422: {"model": ErrorResponse, "description": "The request does not match the MedTrail format"},
               500: {"model": ErrorResponse, "description": "Unexpected error (no patient data is returned)"}},
)

# The frontend (Member 4) and backend (Member 2) may run on other ports during development
origins = os.getenv("MEDTRAIL_CORS_ORIGINS", "http://localhost:3000,http://localhost:5173,http://127.0.0.1:5500")
app.add_middleware(CORSMiddleware, allow_origins=[o.strip() for o in origins.split(",") if o.strip()],
                   allow_methods=["GET", "POST"], allow_headers=["*"])

# Service key (agreed with Member 2): when MEDTRAIL_SERVICE_KEY is set (always on the deployed service),
# every analysis endpoint needs the header X-Service-Key with that value. /health and /docs stay open.
# When it is not set (local development, tests) the endpoints stay open; /health shows which mode is on.
PROTECTED_PREFIXES = ("/ml/", "/ai/", "/analyze")


@app.middleware("http")
async def require_service_key(request: Request, call_next):
    expected = os.getenv("MEDTRAIL_SERVICE_KEY", "")
    if expected and request.method != "OPTIONS" and request.url.path.startswith(PROTECTED_PREFIXES):
        given = request.headers.get("x-service-key", "")
        if not hmac.compare_digest(given.encode(), expected.encode()):
            return JSONResponse(status_code=401, content={
                "error": "unauthorised", "message": "Missing or wrong X-Service-Key."})
    return await call_next(request)


# ----------------------------------------------------------------------------- examples for the /docs page
PATIENTS = {"A": ("patient_A_diabetes", "Patient A (diabetes)"), "B": ("patient_B_kidney", "Patient B (kidney)"),
            "C": ("patient_C_liver", "Patient C (liver)")}


def _load_histories():
    histories = {}
    for key, (name, _) in PATIENTS.items():
        path = ROOT / "datasets" / "synthetic_patients" / f"{name}.json"
        if path.exists():
            histories[key] = json.loads(path.read_text(encoding="utf-8"))
    return histories


def _examples(build, invalid=None):
    """Named examples for one endpoint: the three synthetic patients, plus one invalid request."""
    histories = _load_histories()
    examples = {f"patient_{k}": {"summary": label, "value": build(histories[k])}
                for k, (_, label) in PATIENTS.items() if k in histories}
    if invalid and "A" in histories:
        examples["invalid"] = {"summary": "Invalid input (returns 422)", "value": invalid(copy.deepcopy(histories["A"]))}
    return examples


def _bad_age(h):
    h["profile"]["age"] = 300
    return h


EXAMPLES = {
    "predict": _examples(lambda h: {"profile": h["profile"], "test_results": h["test_results"],
                                    "conditions": h["conditions"]},
                         lambda h: {"profile": _bad_age(h)["profile"], "test_results": h["test_results"]}),
    "trends": _examples(lambda h: {"test_results": h["test_results"]},
                        lambda h: {"test_results": [dict(h["test_results"][0], ref_low=10, ref_high=5)]}),
    "summary": _examples(lambda h: {"history": h, "language": "en", "use_ai": True},
                         lambda h: {"history": _bad_age(h)}),
    "analyze": _examples(lambda h: {"history": h, "language": "en", "use_ai": False, "include_summary": True},
                         lambda h: {"history": _bad_age(h)}),
}
if "B" in _load_histories():
    EXAMPLES["summary"]["patient_B_hindi"] = {"summary": "Patient B (kidney), Hindi patient summary",
                                              "value": {"history": _load_histories()["B"], "language": "hi",
                                                        "use_ai": True}}


# ----------------------------------------------------------------------------- helpers
def as_plain(model):
    """Pydantic model -> plain dicts with dates as 'YYYY-MM-DD' text (what the analysis code expects)."""
    return model.model_dump(mode="json")


def public(value):
    """Remove internal keys (starting with '_') before returning results."""
    if isinstance(value, dict):
        return {k: public(v) for k, v in value.items() if not str(k).startswith("_")}
    if isinstance(value, list):
        return [public(v) for v in value]
    return value


def summary_cache_dir():
    """Where checked Gemini summaries are cached (MEDTRAIL_CACHE_DIR can change it, e.g. for tests)."""
    return os.getenv("MEDTRAIL_CACHE_DIR") or ai_summaries.CACHE_DIR


def documented(disease, conditions):
    active = [c for c in conditions if c["status"] == "active"]
    return [{"name": c["name"], "report_id": c["report_id"]} for c in active
            if re.search(DOCUMENTED_PATTERNS[disease], c["name"], re.IGNORECASE)]


def make_summary(analysis, language, use_ai):
    result = ai_summaries.summaries(analysis, language, use_ai=use_ai, cache_dir=summary_cache_dir())
    for details in result["grounding_details"].values():
        details.pop("rejected_ai_answers", None)          # can be long; kept only in the evaluation files
    return result


# ----------------------------------------------------------------------------- error handling
@app.exception_handler(RequestValidationError)
async def invalid_input(request: Request, error: RequestValidationError):
    details = []
    for e in error.errors():
        field = ".".join(str(p) for p in e.get("loc", ()) if p != "body")
        problem = str(e.get("msg", "invalid value")).removeprefix("Value error, ")
        details.append({"field": field or "(request)", "problem": problem})
    return JSONResponse(status_code=422, content={
        "error": "invalid_input",
        "message": "The request does not match the MedTrail format. See 'details' and docs/api.md.",
        "details": details[:20]})


@app.exception_handler(Exception)
async def internal_error(request: Request, error: Exception):
    # Log only the error type and the endpoint: never the request body (it contains health data)
    log.error("Unexpected %s on %s", type(error).__name__, request.url.path)
    return JSONResponse(status_code=500, content={
        "error": "internal_error",
        "message": "Something went wrong while analysing the record. Nothing was stored. Please try again."})


# ----------------------------------------------------------------------------- endpoints
@app.get("/health", tags=["System"])
def health():
    models = {d: (ROOT / "models" / f"{d}_pipeline.joblib").exists() for d in MODEL_SPECS}
    return {"status": "ok", "models_available": models,
            "gemini_key_configured": bool(os.getenv("GEMINI_API_KEY")),
            "service_key_required": bool(os.getenv("MEDTRAIL_SERVICE_KEY")),
            "gemini_model": ai_summaries.model_name()}


@app.post("/ml/predict-risk", tags=["ML (risk estimates and trends)"], response_model=PredictRiskResponse)
def predict_risk(body: Annotated[PredictRiskRequest, Body(openapi_examples=EXAMPLES["predict"])]):
    """ML screening estimates. A disease without the needed inputs returns status 'needs_more_data'
    with the list of missing inputs; nothing is guessed."""
    profile, tests, conditions = as_plain(body.profile), [as_plain(t) for t in body.test_results], \
        [as_plain(c) for c in body.conditions]
    risks = {}
    for disease in dict.fromkeys(body.diseases):
        risk = predict_disease(disease, profile, tests)
        found = documented(disease, conditions)
        if found:
            risk["already_documented"] = found
            risk["documented_note"] = ("This condition is already a documented diagnosis, so this estimate "
                                       "of undiagnosed risk is not meaningful for this patient.")
        risks[disease] = risk
    return public({"risks": risks, "disclaimer": DISCLAIMER})


@app.post("/ml/trends", tags=["ML (risk estimates and trends)"], response_model=TrendsResponse)
def trends(body: Annotated[TrendsRequest, Body(openapi_examples=EXAMPLES["trends"])]):
    """Trend over the last 3 reports of each test (same unit only), with alerts sorted by severity."""
    return public(analyse_trends([as_plain(t) for t in body.test_results]))


@app.post("/ai/summary", tags=["AI summaries"], response_model=SummaryResponse)
def ai_summary(body: Annotated[SummaryRequest, Body(openapi_examples=EXAMPLES["summary"])]):
    """Patient summary (English or Hindi) and doctor summary. Every sentence is checked against the records;
    if Gemini fails the check twice or is unavailable, the template summary is returned instead."""
    analysis = analyse_history(as_plain(body.history))
    return public(make_summary(analysis, body.language, body.use_ai))


@app.post("/analyze", tags=["All-in-one"], response_model=AnalyzeResponse)
def analyze(body: Annotated[AnalyzeRequest, Body(openapi_examples=EXAMPLES["analyze"])]):
    """The whole analysis of a history: conditions, medicines, trends, screening, ML estimates and (optionally)
    both summaries."""
    analysis = analyse_history(as_plain(body.history))
    result = {"analysis": analysis}
    if body.include_summary:
        result["summary"] = make_summary(analysis, body.language, body.use_ai)
    return public(result)
