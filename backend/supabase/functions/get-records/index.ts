// get-records (owner: Member 2): everything a dashboard shows, in one call.
//
// Who:   a PATIENT (own record), a FAMILY MEMBER with an active family link (patient_id of the
//        parent), or a VERIFIED DOCTOR with the patient's active consent.
// Request  { "patient_id": "<uuid>" }  (doctor / family member; a patient's own id is used automatically)
// Response { "profile", "reports" [newest first, has_file], "test_results" [newest first],
//            "qualitative_results" [Positive/Negative tests, newest first],
//            "conditions", "medications", "allergies", "bp_readings",
//            "latest_summary" (newest summaries row, or null), "viewer": "patient" | "family" | "doctor" }
// Errors:  400, 401, 403 not_verified / no_consent / no_family_access / audit_unavailable
//
// Member 3 (security) provides, in their migrations:
//   public.doctor_has_access(p_doctor uuid, p_patient uuid) returns boolean   -- active, unrevoked grant
//   public.log_access(p_actor uuid, p_patient uuid, p_action text, p_detail jsonb) returns void
// Every doctor view MUST be logged: if log_access fails or does not exist, the doctor is refused.
// A patient's own view is logged when log_access exists (best effort).

import { handle, HttpError, json, readJson } from "../_shared/http.ts";
import { adminClient, requireCaller } from "../_shared/auth.ts";
import { resolvePatient } from "../_shared/patient-access.ts";

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

Deno.serve(handle(async (req) => {
  const caller = await requireCaller(req, ["patient", "doctor"]);
  const body = await readJson(req).catch(() => ({} as Record<string, unknown>));
  const db = adminClient();

  let patientId = caller.userId;
  let viewer: "patient" | "family" | "doctor" = caller.role;
  if (caller.role === "doctor") {
    patientId = typeof body.patient_id === "string" ? body.patient_id : "";
    if (!UUID_RE.test(patientId)) throw new HttpError(400, "invalid_input", "patient_id is missing or invalid.");
    const { data: doctor } = await db.from("doctors").select("verified").eq("id", caller.userId).single();
    if (!doctor?.verified) throw new HttpError(403, "not_verified", "Your doctor account is not verified yet.");
    const { data: allowed, error } = await db.rpc("doctor_has_access", { p_doctor: caller.userId, p_patient: patientId });
    if (error || allowed !== true) {
      throw new HttpError(403, "no_consent", "You need the patient's active consent (QR) to see their record.");
    }
  } else {
    // family mode: the access check also writes the view to the parent's access log
    const access = await resolvePatient(caller, body.patient_id, "view", "family_view_records");
    patientId = access.patientId;
    if (access.via === "family") viewer = "family";
  }

  if (viewer !== "family") {
    const { error: logError } = await db.rpc("log_access", {
      p_actor: caller.userId, p_patient: patientId, p_action: "view_records", p_detail: { via: "get-records" },
    });
    if (logError && caller.role === "doctor") {
      throw new HttpError(403, "audit_unavailable", "This view cannot be recorded in the audit log, so it is not allowed.");
    }
  }

  const q = (table: string, columns: string, order: string) =>
    db.from(table).select(columns).eq("patient_id", patientId).order(order, { ascending: false }).limit(2000);
  const [profile, reports, tests, qualitative, conditions, medications, allergies, bps, summary] = await Promise.all([
    db.from("patients").select("age, sex, pregnant, height_cm, weight_kg, systolic_bp, diastolic_bp, bp_date, blood_group, emergency_profile_on")
      .eq("id", patientId).maybeSingle(),
    q("reports", "report_id, report_date, report_type, description, facility, status, file_path, created_at", "created_at"),
    q("test_results", "report_id, test_name, value, unit, ref_low, ref_high, test_date, lab_name", "test_date"),
    q("qualitative_results", "report_id, test_name, result, detail, test_date, lab_name", "test_date"),
    q("conditions", "report_id, name, onset_date, end_date, status", "onset_date"),
    q("medications", "report_id, name, start_date, stop_date, status", "start_date"),
    q("allergies", "report_id, substance, reaction, recorded_date", "recorded_date"),
    q("bp_readings", "report_id, systolic, diastolic, date", "date"),
    db.from("summaries").select("id, language, analysis, patient_summary, doctor_summary, source_report_ids, grounding_status, summary_status, created_at")
      .eq("patient_id", patientId).order("created_at", { ascending: false }).limit(1).maybeSingle(),
  ]);
  for (const r of [profile, reports, tests, qualitative, conditions, medications, allergies, bps, summary]) {
    if (r.error) throw new Error("records_lookup_failed");
  }
  if (!profile.data) throw new HttpError(404, "patient_not_found", "Patient not found.");

  return json({
    viewer,
    profile: profile.data,
    // the storage path is not needed by the website: use get-report-file to open a file
    reports: (reports.data ?? []).map(({ file_path, ...r }: Record<string, unknown>) => ({ ...r, has_file: !!file_path })),
    test_results: tests.data ?? [],
    qualitative_results: qualitative.data ?? [],
    conditions: conditions.data ?? [],
    medications: medications.data ?? [],
    allergies: allergies.data ?? [],
    bp_readings: bps.data ?? [],
    latest_summary: summary.data ?? null,
  });
}));
