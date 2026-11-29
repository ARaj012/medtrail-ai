"""
Request and response formats of the MedTrail ML/AI API (Pydantic models).

They follow the team's data contract (one test result) and the history format in docs/history_format.md.
Validation happens here, before any analysis:
  - wrong types, impossible values (age 300, BP 400/20) and missing required fields are rejected (HTTP 422);
  - every test result, condition, medicine, allergy and BP reading must point to a report that exists;
  - fields that are not part of the format (for example a patient's name or phone number) are dropped,
    so they can never reach the analysis or Gemini.
"""
from datetime import date
from typing import Literal, Optional

from pydantic import BaseModel, ConfigDict, Field, field_validator, model_validator

DISEASES = ("diabetes", "kidney", "liver", "heart")
Disease = Literal["diabetes", "kidney", "liver", "heart"]


class Strict(BaseModel):
    # Unknown fields are ignored and dropped (privacy: names, phone numbers, addresses never pass through)
    model_config = ConfigDict(extra="ignore", str_strip_whitespace=True)


class Profile(Strict):
    age: Optional[int] = Field(None, ge=0, le=120)
    sex: Optional[Literal["male", "female"]] = None
    pregnant: bool = False
    height_cm: Optional[float] = Field(None, gt=40, lt=250)
    weight_kg: Optional[float] = Field(None, gt=2, lt=400)
    systolic_bp: Optional[int] = Field(None, ge=50, le=300)
    diastolic_bp: Optional[int] = Field(None, ge=20, le=200)
    bp_date: Optional[date] = None

    @field_validator("sex", mode="before")
    @classmethod
    def normalise_sex(cls, value):
        if value is None or value == "":
            return None
        return {"m": "male", "male": "male", "f": "female", "female": "female"}.get(str(value).strip().lower(), value)

    @model_validator(mode="after")
    def check_bp(self):
        if self.systolic_bp is not None and self.diastolic_bp is not None and self.diastolic_bp >= self.systolic_bp:
            raise ValueError("diastolic_bp must be lower than systolic_bp")
        return self


class TestResult(Strict):
    report_id: str = Field(min_length=1, max_length=64)
    patient_id: Optional[str] = Field(None, max_length=64)
    test_name: str = Field(min_length=1, max_length=100)
    value: float = Field(allow_inf_nan=False)
    unit: Optional[str] = Field(None, max_length=30)
    ref_low: Optional[float] = Field(None, allow_inf_nan=False)
    ref_high: Optional[float] = Field(None, allow_inf_nan=False)
    test_date: date
    lab_name: Optional[str] = Field(None, max_length=200)

    @model_validator(mode="after")
    def check_range(self):
        if self.ref_low is not None and self.ref_high is not None and self.ref_low > self.ref_high:
            raise ValueError(f"{self.test_name}: ref_low ({self.ref_low}) is higher than ref_high ({self.ref_high})")
        return self


class Report(Strict):
    report_id: str = Field(min_length=1, max_length=64)
    report_date: date
    report_type: str = Field("lab report", max_length=50)
    description: str = Field("", max_length=200)
    facility: str = Field("", max_length=200)


class Condition(Strict):
    name: str = Field(min_length=1, max_length=200)
    onset_date: date
    end_date: Optional[date] = None
    status: Literal["active", "resolved"]
    report_id: str = Field(min_length=1, max_length=64)


class Medication(Strict):
    name: str = Field(min_length=1, max_length=300)
    start_date: date
    stop_date: Optional[date] = None
    status: Literal["ongoing", "stopped"]
    report_id: str = Field(min_length=1, max_length=64)


class Allergy(Strict):
    substance: str = Field(min_length=1, max_length=200)
    reaction: Optional[str] = Field(None, max_length=200)
    recorded_date: date
    report_id: str = Field(min_length=1, max_length=64)


class BPReading(Strict):
    systolic: int = Field(ge=50, le=300)
    diastolic: int = Field(ge=20, le=200)
    date: date
    source: Optional[str] = Field(None, max_length=64)


class History(Strict):
    """A patient's whole history in the format of docs/history_format.md."""
    format_version: str = "medtrail-history-0.1"
    patient_id: str = Field(min_length=1, max_length=64)
    synthetic: bool = False
    notice: Optional[str] = Field(None, max_length=500)
    reference_ranges_note: Optional[str] = Field(None, max_length=500)
    data_cleaning_notes: list[str] = Field(default_factory=list, max_length=50)
    profile: Profile
    reports: list[Report] = Field(min_length=1, max_length=500)
    test_results: list[TestResult] = Field(default_factory=list, max_length=5000)
    conditions: list[Condition] = Field(default_factory=list, max_length=500)
    medications: list[Medication] = Field(default_factory=list, max_length=500)
    allergies: list[Allergy] = Field(default_factory=list, max_length=200)
    bp_readings: list[BPReading] = Field(default_factory=list, max_length=1000)

    @model_validator(mode="after")
    def check_report_ids(self):
        ids = [r.report_id for r in self.reports]
        duplicates = sorted({i for i in ids if ids.count(i) > 1})
        if duplicates:
            raise ValueError(f"report_id must be unique; repeated: {', '.join(duplicates)}")
        known = set(ids)
        used = ([("test_results", t.report_id) for t in self.test_results]
                + [("conditions", c.report_id) for c in self.conditions]
                + [("medications", m.report_id) for m in self.medications]
                + [("allergies", a.report_id) for a in self.allergies]
                + [("bp_readings", b.source) for b in self.bp_readings if b.source])
        unknown = sorted({f"{where}: {rid}" for where, rid in used if rid not in known})
        if unknown:
            raise ValueError("these items point to a report that is not in 'reports': " + "; ".join(unknown[:10]))
        return self


# ----------------------------------------------------------------------------- request bodies
class PredictRiskRequest(Strict):
    profile: Profile
    test_results: list[TestResult] = Field(max_length=5000)
    diseases: list[Disease] = Field(default_factory=lambda: list(DISEASES), min_length=1)
    conditions: list[Condition] = Field(default_factory=list, max_length=500,
                                        description="Optional: documented diagnoses. If a disease is already "
                                                    "documented, the estimate is marked as not meaningful.")


class TrendsRequest(Strict):
    test_results: list[TestResult] = Field(min_length=1, max_length=5000)


class SummaryRequest(Strict):
    history: History
    language: Literal["en", "hi"] = "en"
    use_ai: bool = Field(True, description="False = template summaries only (no Gemini call)")


class AnalyzeRequest(SummaryRequest):
    include_summary: bool = True


# ----------------------------------------------------------------------------- responses
class ErrorDetail(BaseModel):
    field: str
    problem: str


class ErrorResponse(BaseModel):
    error: Literal["invalid_input", "internal_error"]
    message: str
    details: list[ErrorDetail] = []


class PredictRiskResponse(BaseModel):
    risks: dict[str, dict] = Field(description="One entry per disease: status 'ok' (probability, risk_level, "
                                               "explanation), 'needs_more_data' (missing) or 'model_unavailable'")
    disclaimer: str


class TrendsResponse(BaseModel):
    tests_analysed: int
    alert_count: int
    alerts: list[dict] = Field(description="Tests with an alert, most serious first")
    all_tests: list[dict]
    disclaimer: str


# ----------------------------------------------------------------------------- the /ai/summary contract
class SummaryResponse(BaseModel):
    patient_summary: str
    doctor_summary: str
    source_report_ids: list[str]
    grounding_status: Literal["passed", "passed_after_retry", "fallback_template", "template_only"]
    patient_id: Optional[str] = None
    language: Literal["en", "hi"] = "en"
    patient_summary_sections: Optional[dict] = None
    doctor_summary_sections: Optional[dict] = None
    grounding_details: Optional[dict] = None


class AnalyzeResponse(BaseModel):
    analysis: dict = Field(description="patient_id, profile, reports, conditions, medications, allergies, "
                                       "bp_readings, trends, screening, risks, data_notes")
    summary: Optional[SummaryResponse] = None
