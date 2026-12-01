// check-duplicates (owner: Member 2). Calls the OCR service's POST /duplicates/check (Member 4).
//
// Who:   a PATIENT for their own record, or a VERIFIED DOCTOR with the patient's active consent.
// Does:  loads the patient's confirmed test_results and asks the checker, for each planned
//        test, when it was last done. MedTrail never decides a test is unnecessary.
//
// Request  { "planned_tests": ["HbA1c", "Serum Creatinine"], "patient_id": "<uuid>" (doctor only) }
// Response { "check_date", "results": [ {planned_test, standard_name, latest_result, days_since,
//            validity_days, still_valid, rule_source, message} ], "note": "The doctor decides …" }
// Errors:  400 invalid_input, 401, 403 not_allowed / no_consent, 502/504 ocr_failed / ocr_timeout
//
// CONSENT (Member 3): a doctor is allowed only if public.doctor_has_access(p_doctor uuid,
// p_patient uuid) returns true. Until Member 3 creates that function, doctors are REFUSED
// (fail closed). Member 3 also logs the view in audit_log.

import { handle, HttpError, json, readJson } from "../_shared/http.ts";
import { adminClient, requireCaller } from "../_shared/auth.ts";
import { callService } from "../_shared/services.ts";

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

Deno.serve(handle(async (req) => {
  const caller = await requireCaller(req, ["patient", "doctor"]);
  const body = await readJson(req);
  const db = adminClient();

  const planned = body.planned_tests;
  if (!Array.isArray(planned) || planned.length === 0 || planned.length > 50 ||
      planned.some((t) => typeof t !== "string" || !t.trim() || t.length > 80)) {
    throw new HttpError(400, "invalid_input", "planned_tests must be a list of 1-50 test names.");
  }

  let patientId = caller.userId;
  if (caller.role === "doctor") {
    patientId = typeof body.patient_id === "string" ? body.patient_id : "";
    if (!UUID_RE.test(patientId)) throw new HttpError(400, "invalid_input", "patient_id is missing or invalid.");

    const { data: doctor } = await db.from("doctors").select("verified").eq("id", caller.userId).single();
    if (!doctor?.verified) throw new HttpError(403, "not_verified", "Your doctor account is not verified yet.");

    const { data: allowed, error } = await db.rpc("doctor_has_access", { p_doctor: caller.userId, p_patient: patientId });
    if (error || allowed !== true) {
      throw new HttpError(403, "no_consent", "You need the patient's active consent (QR) to see their tests.");
    }
  }

  // Every view is audit-logged (Member 3's log_access). A doctor is refused if it cannot be logged.
  const { error: logError } = await db.rpc("log_access", {
    p_actor: caller.userId, p_patient: patientId, p_action: "check_duplicates", p_detail: { planned_tests: planned.length },
  });
  if (logError && caller.role === "doctor") {
    throw new HttpError(403, "audit_unavailable", "This view cannot be recorded in the audit log, so it is not allowed.");
  }

  const { data: results, error } = await db
    .from("test_results")
    .select("report_id, test_name, value, unit, ref_low, ref_high, test_date, lab_name")
    .eq("patient_id", patientId)
    .order("test_date", { ascending: false })
    .limit(2000);
  if (error) throw new Error("results_lookup_failed");

  const answer = await callService("ocr", "/duplicates/check", {
    planned_tests: planned.map((t: string) => t.trim()),
    test_results: results ?? [],
    check_date: new Date().toISOString().slice(0, 10),
  }, 20_000);
  return json(answer);
}));
