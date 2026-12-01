// add-visit-record (owner: Member 2): the PATIENT types in a doctor's visit (prescription,
// discharge summary): diagnoses, medicines, allergies and BP readings. Saved as one
// "visit record" report so every item carries its report_id (history format rule).
//
// Request
// { "report_date": "2026-10-20", "facility": "City Clinic", "description": "Follow-up visit",
//   "conditions":  [ { "name": "Type 2 diabetes", "onset_date": "2020-05-01", "end_date": null, "status": "active" } ],
//   "medications": [ { "name": "Metformin 500 mg", "start_date": "2020-05-01", "stop_date": null, "status": "ongoing" } ],
//   "allergies":   [ { "substance": "Penicillin", "reaction": "Rash", "recorded_date": "2026-10-20" } ],
//   "bp_readings": [ { "systolic": 138, "diastolic": 88, "date": "2026-10-20" } ] }
// Response { "report_id": "R-…", "saved": { "conditions": 1, "medications": 1, "allergies": 1, "bp_readings": 1 } }
// Errors:  400 invalid_input (item named), 401, 403
// Dates must be real past dates. Nothing is filled in or guessed. Do not type names or phone numbers
// into free-text fields: they would reach the ML service and Gemini.

import { handle, HttpError, json, readJson } from "../_shared/http.ts";
import { adminClient, requireCaller } from "../_shared/auth.ts";

const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;
const today = () => new Date().toISOString().slice(0, 10);

function date(v: unknown, where: string, optional = false): string | null {
  if (optional && (v === null || v === undefined || v === "")) return null;
  if (typeof v !== "string" || !DATE_RE.test(v) || isNaN(Date.parse(v)) || v > today()) {
    throw new HttpError(400, "invalid_input", `${where} must be a past date like 2026-10-20.`);
  }
  return v;
}
function text(v: unknown, where: string, max: number, optional = false): string | null {
  if (optional && (v === null || v === undefined || v === "")) return null;
  if (typeof v !== "string" || !v.trim() || v.trim().length > max) {
    throw new HttpError(400, "invalid_input", `${where} is required (at most ${max} characters).`);
  }
  return v.trim();
}
function oneOf(v: unknown, allowed: string[], where: string): string {
  if (typeof v !== "string" || !allowed.includes(v)) {
    throw new HttpError(400, "invalid_input", `${where} must be ${allowed.map((a) => `'${a}'`).join(" or ")}.`);
  }
  return v;
}
function int(v: unknown, min: number, max: number, where: string): number {
  if (typeof v !== "number" || !Number.isInteger(v) || v < min || v > max) {
    throw new HttpError(400, "invalid_input", `${where} must be a whole number ${min}-${max}.`);
  }
  return v;
}
function list(v: unknown, name: string): Record<string, unknown>[] {
  if (v === undefined || v === null) return [];
  if (!Array.isArray(v) || v.length > 50 || v.some((x) => !x || typeof x !== "object")) {
    throw new HttpError(400, "invalid_input", `${name} must be a list of at most 50 items.`);
  }
  return v as Record<string, unknown>[];
}
function notBefore(later: string | null, earlier: string, where: string) {
  if (later && later < earlier) throw new HttpError(400, "invalid_input", `${where}: end date is before start date.`);
}

Deno.serve(handle(async (req) => {
  const caller = await requireCaller(req, ["patient"]);
  const b = await readJson(req);

  const report = {
    report_date: date(b.report_date, "report_date"),
    facility: text(b.facility, "facility", 200, true),
    description: text(b.description, "description", 200, true),
  };
  const conditions = list(b.conditions, "conditions").map((c, i) => {
    const w = `conditions[${i + 1}]`;
    const onset = date(c.onset_date, `${w}.onset_date`)!;
    const end = date(c.end_date, `${w}.end_date`, true);
    notBefore(end, onset, w);
    return { name: text(c.name, `${w}.name`, 200), onset_date: onset, end_date: end,
             status: oneOf(c.status, ["active", "resolved"], `${w}.status`) };
  });
  const medications = list(b.medications, "medications").map((m, i) => {
    const w = `medications[${i + 1}]`;
    const start = date(m.start_date, `${w}.start_date`)!;
    const stop = date(m.stop_date, `${w}.stop_date`, true);
    notBefore(stop, start, w);
    return { name: text(m.name, `${w}.name`, 300), start_date: start, stop_date: stop,
             status: oneOf(m.status, ["ongoing", "stopped"], `${w}.status`) };
  });
  const allergies = list(b.allergies, "allergies").map((a, i) => {
    const w = `allergies[${i + 1}]`;
    return { substance: text(a.substance, `${w}.substance`, 200), reaction: text(a.reaction, `${w}.reaction`, 200, true),
             recorded_date: date(a.recorded_date, `${w}.recorded_date`) };
  });
  const bp_readings = list(b.bp_readings, "bp_readings").map((x, i) => {
    const w = `bp_readings[${i + 1}]`;
    const systolic = int(x.systolic, 50, 300, `${w}.systolic`);
    const diastolic = int(x.diastolic, 20, 200, `${w}.diastolic`);
    if (diastolic >= systolic) throw new HttpError(400, "invalid_input", `${w}: diastolic must be lower than systolic.`);
    return { systolic, diastolic, date: date(x.date, `${w}.date`) };
  });
  if (!conditions.length && !medications.length && !allergies.length && !bp_readings.length) {
    throw new HttpError(400, "invalid_input", "Add at least one condition, medicine, allergy or BP reading.");
  }

  const { data: reportId, error } = await adminClient().rpc("add_visit_record", {
    p_patient_id: caller.userId, p_report: report,
    p_items: { conditions, medications, allergies, bp_readings },
  });
  if (error || !reportId) throw new Error("visit_record_failed");
  return json({ report_id: reportId, saved: { conditions: conditions.length, medications: medications.length,
                                              allergies: allergies.length, bp_readings: bp_readings.length } });
}));
