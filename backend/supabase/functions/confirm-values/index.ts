// confirm-values: step 3 of the upload pipeline (owner: Member 2).
//
// Who:   a logged-in PATIENT, for one of THEIR OWN reports, or a family member allowed to upload (or a VERIFIED DOCTOR with the patient's active consent, logged as doctor_*)
//        for that patient ("patient_id", see _shared/patient-access.ts).
// Does:  saves the values the patient checked (and maybe corrected) on the confirm screen
//        into test_results, plus any diagnoses written on the report that the patient ticked,
//        then marks the report 'confirmed'. All or nothing.
//
// Request  { "report_id": "R-…",
//            "test_results": [ {test_name, value, unit, ref_low, ref_high, test_date, lab_name}, … ],
//            "conditions":   [ {name, onset_date, end_date|null, status: "active"|"resolved"}, … ]  (optional),
//            "qualitative_results": [ {test_name, result: "positive"|"negative"|"equivocal", detail, test_date, lab_name}, … ] (optional),
//            "patient_id": "<uuid>" (optional, family mode) }
//          (report_id / patient_id per row are NOT accepted; the server sets them)
//          test_results may be empty when at least one condition or Positive/Negative result is sent.
// Response { "report_id": "R-…", "saved": 4, "qualitative_saved": 2, "conditions_saved": 1, "status": "confirmed" }
// Errors:  400 invalid_input (with the row number), 401, 403, 404 report_not_found,
//          409 already_confirmed

import { handle, HttpError, json, readJson } from "../_shared/http.ts";
import { adminClient, requireCaller } from "../_shared/auth.ts";
import { validateResults } from "../_shared/test-results.ts";
import { validateQualitative } from "../_shared/qualitative.ts";
import { resolvePatient } from "../_shared/patient-access.ts";

const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;

function validateConditions(v: unknown) {
  if (v === undefined || v === null) return [];
  if (!Array.isArray(v) || v.length > 10) throw new HttpError(400, "invalid_input", "conditions must be a list of at most 10.");
  const today = new Date().toISOString().slice(0, 10);
  const date = (x: unknown, where: string, optional: boolean) => {
    if (optional && (x === null || x === undefined || x === "")) return null;
    if (typeof x !== "string" || !DATE_RE.test(x) || isNaN(Date.parse(x)) || x > today) {
      throw new HttpError(400, "invalid_input", `${where} must be a past date like 2026-10-20.`);
    }
    return x;
  };
  return v.map((c, i) => {
    const w = `conditions[${i + 1}]`;
    if (!c || typeof c !== "object") throw new HttpError(400, "invalid_input", `${w} is not an object.`);
    const r = c as Record<string, unknown>;
    const name = typeof r.name === "string" ? r.name.trim() : "";
    if (!name || name.length > 200) throw new HttpError(400, "invalid_input", `${w}.name is required (at most 200 characters).`);
    if (r.status !== "active" && r.status !== "resolved") {
      throw new HttpError(400, "invalid_input", `${w}.status must be 'active' or 'resolved'.`);
    }
    const onset = date(r.onset_date, `${w}.onset_date`, false)!;
    const end = date(r.end_date, `${w}.end_date`, true);
    if (end && end < onset) throw new HttpError(400, "invalid_input", `${w}: end date is before the start date.`);
    return { name, onset_date: onset, end_date: end, status: r.status };
  });
}

Deno.serve(handle(async (req) => {
  const caller = await requireCaller(req, ["patient", "doctor"]);
  const body = await readJson(req);
  const reportId = typeof body.report_id === "string" ? body.report_id.trim() : "";
  if (!/^R-[0-9a-f]{12}$/.test(reportId)) throw new HttpError(400, "invalid_input", "report_id is missing or invalid.");

  const conditions = validateConditions(body.conditions);
  const qualitative = validateQualitative(body.qualitative_results);
  const noResults = Array.isArray(body.test_results) && body.test_results.length === 0;
  const rows = noResults && (conditions.length || qualitative.length) ? [] : validateResults(body.test_results);
  const { patientId } = await resolvePatient(caller, body.patient_id, "upload", "family_confirm_values", { report_id: reportId });

  const { data: saved, error } = await adminClient().rpc("confirm_test_results", {
    p_report_id: reportId,
    p_patient_id: patientId,
    p_rows: rows,
    p_conditions: conditions,
    p_qualitative: qualitative,
  });
  if (error) {
    if (error.message.includes("report_not_found")) throw new HttpError(404, "report_not_found", "Report not found.");
    if (error.message.includes("already_confirmed")) throw new HttpError(409, "already_confirmed", "This report's values are already confirmed.");
    if (error.code === "23514") throw new HttpError(400, "invalid_input", "A value breaks a rule (for example the reference range).");
    throw new Error("confirm_failed");
  }
  return json({ report_id: reportId, saved, qualitative_saved: qualitative.length, conditions_saved: conditions.length, status: "confirmed" });
}));
