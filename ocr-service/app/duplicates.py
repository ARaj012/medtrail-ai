"""Duplicate test checker (Member 4).

When a doctor types the tests they plan to order, this lists the patient's most recent
result of each test and how many days ago it was done. MedTrail NEVER decides that a test
is unnecessary: every answer carries the note "The doctor decides whether to reuse a result."

still_valid is only true/false when rules/validity_rules.csv has a validity period WITH a
cited source for that test. Otherwise it is null ("no reviewed rule"). Validity periods are
never invented in code.
"""

from __future__ import annotations

import csv
from datetime import date
from pathlib import Path

from pydantic import BaseModel, Field, field_validator

from .normalise import match_test_name

DOCTOR_DECIDES = "The doctor decides whether to reuse a result."
RULES_FILE = Path(__file__).resolve().parents[1] / "rules" / "validity_rules.csv"
PLACEHOLDER = "placeholder"


class ContractResult(BaseModel):
    report_id: str = Field(max_length=40)
    patient_id: str | None = Field(default=None, max_length=64)
    test_name: str = Field(max_length=80)
    value: float
    unit: str | None = Field(default=None, max_length=30)
    ref_low: float | None = None
    ref_high: float | None = None
    test_date: date
    lab_name: str | None = Field(default=None, max_length=120)


class DuplicateRequest(BaseModel):
    planned_tests: list[str] = Field(min_length=1, max_length=50)
    test_results: list[ContractResult] = Field(default_factory=list, max_length=2000)
    check_date: date | None = None

    @field_validator("planned_tests")
    @classmethod
    def _names(cls, v: list[str]) -> list[str]:
        if any(not s.strip() or len(s) > 80 for s in v):
            raise ValueError("each planned test must be 1-80 characters")
        return v


def load_rules(path: Path = RULES_FILE) -> dict[str, dict]:
    """Reads the rules file. A row counts only with a number of days AND a real source."""
    rules: dict[str, dict] = {}
    with open(path, encoding="utf-8", newline="") as f:
        for row in csv.DictReader(f):
            name = row["test_name"].strip()
            days = row.get("validity_days", "").strip()
            source = row.get("source", "").strip()
            usable = days.isdigit() and source and PLACEHOLDER not in source.lower()
            rules[name] = {
                "validity_days": int(days) if usable else None,
                "source": source or f"{PLACEHOLDER} - needs review by a doctor",
                "reviewed_by": row.get("reviewed_by", "").strip() or None,
            }
    return rules


def check(request: DuplicateRequest, rules: dict[str, dict] | None = None) -> dict:
    rules = load_rules() if rules is None else rules
    today = request.check_date or date.today()

    # latest result per standard name, ignoring results dated after the check date
    latest: dict[str, ContractResult] = {}
    for r in request.test_results:
        if r.test_date > today:
            continue
        if r.test_name not in latest or r.test_date > latest[r.test_name].test_date:
            latest[r.test_name] = r

    answers = []
    for planned in request.planned_tests:
        standard, _ = match_test_name(planned)
        item = {"planned_test": planned, "standard_name": standard, "latest_result": None, "days_since": None,
                "validity_days": None, "still_valid": None, "rule_source": None, "message": ""}
        if not standard:
            item["message"] = f"'{planned}' is not a recognised test name, so no earlier result was looked up."
            answers.append(item)
            continue
        rule = rules.get(standard, {"validity_days": None, "source": f"{PLACEHOLDER} - needs review by a doctor",
                                    "reviewed_by": None})
        item["validity_days"] = rule["validity_days"]
        item["rule_source"] = rule["source"] + (f" (reviewed by {rule['reviewed_by']})" if rule["reviewed_by"] else "")
        prev = latest.get(standard)
        if not prev:
            item["message"] = f"No earlier {standard} result on record."
            answers.append(item)
            continue
        days = (today - prev.test_date).days
        item["latest_result"] = prev.model_dump(mode="json", exclude={"patient_id"})
        item["days_since"] = days
        unit = f" {prev.unit}" if prev.unit else ""
        done = f"{standard} done {_ago(days)} ({prev.test_date.isoformat()}): {prev.value:g}{unit}, report {prev.report_id}."
        if rule["validity_days"] is None:
            item["message"] = f"{done} No reviewed validity rule exists for this test."
        else:
            item["still_valid"] = days <= rule["validity_days"]
            state = "within" if item["still_valid"] else "older than"
            item["message"] = f"{done} This is {state} the {rule['validity_days']}-day period in the rules file."
        answers.append(item)

    return {"check_date": today.isoformat(), "results": answers, "note": DOCTOR_DECIDES}


def _ago(days: int) -> str:
    if days == 0:
        return "today"
    if days < 14:
        return f"{days} day{'s' if days != 1 else ''} ago"
    if days < 70:
        return f"{days // 7} weeks ago"
    if days < 730:
        return f"{days // 30} months ago"
    return f"{days // 365} years ago"
