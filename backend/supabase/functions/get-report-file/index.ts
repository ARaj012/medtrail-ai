// get-report-file (owner: Member 2): a SHORT-LIVED link to open an uploaded report (PDF/photo).
//
// Who:   a PATIENT for their own report, a FAMILY MEMBER with an active family link to that
//        patient, or a VERIFIED DOCTOR with the patient's active consent.
// Does:  checks the caller may see the report, then creates a signed link to the private
//        "reports" bucket that stops working after 5 minutes. The bucket itself is never public.
//
// Request  { "report_id": "R-…", "download": false }      download=true -> browser saves the file
// Response { "report_id", "signed_url", "expires_in": 300, "file_name" }
// Errors:  400 invalid_input, 401, 403 not_verified / no_consent, 404 report_not_found, 409 file_missing
//
// CONSENT (Member 3): a doctor needs public.doctor_has_access(p_doctor, p_patient) = true; until it
// exists, doctors are refused (fail closed). Member 3 also writes the view into audit_log.

import { handle, HttpError, json, readJson } from "../_shared/http.ts";
import { adminClient, requireCaller } from "../_shared/auth.ts";
import { resolvePatient } from "../_shared/patient-access.ts";

const EXPIRES_IN = 300; // seconds

Deno.serve(handle(async (req) => {
  const caller = await requireCaller(req, ["patient", "doctor"]);
  const body = await readJson(req);
  const reportId = typeof body.report_id === "string" ? body.report_id.trim() : "";
  if (!/^R-[0-9a-f]{12}$/.test(reportId)) throw new HttpError(400, "invalid_input", "report_id is missing or invalid.");

  const db = adminClient();
  const { data: report, error } = await db
    .from("reports")
    .select("report_id, patient_id, file_path")
    .eq("report_id", reportId)
    .maybeSingle();
  if (error) throw new Error("report_lookup_failed");

  let viaFamily = false;
  if (caller.role === "patient") {
    // another patient's report looks exactly like a missing one (no hint that it exists)
    if (!report) throw new HttpError(404, "report_not_found", "Report not found.");
    if (report.patient_id !== caller.userId) {
      const { data: family } = await db.rpc("family_has_access",
        { p_member: caller.userId, p_patient: report.patient_id, p_need_upload: false });
      if (family !== true) throw new HttpError(404, "report_not_found", "Report not found.");
      // checked again and logged (refused if it cannot be logged)
      await resolvePatient(caller, report.patient_id, "view", "family_view_file", { report_id: reportId });
      viaFamily = true;
    }
  } else {
    const { data: doctor } = await db.from("doctors").select("verified").eq("id", caller.userId).single();
    if (!doctor?.verified) throw new HttpError(403, "not_verified", "Your doctor account is not verified yet.");
    if (!report) throw new HttpError(404, "report_not_found", "Report not found.");
    const { data: allowed, error: grantError } = await db.rpc("doctor_has_access",
      { p_doctor: caller.userId, p_patient: report.patient_id });
    if (grantError || allowed !== true) {
      throw new HttpError(403, "no_consent", "You need the patient's active consent (QR) to open their reports.");
    }
  }
  if (!report.file_path) throw new HttpError(409, "file_missing", "This report has no uploaded file.");

  // Every view is audit-logged (Member 3's log_access). A doctor is refused if it cannot be logged.
  // (a family member's view was already logged by resolvePatient)
  const { error: logError } = viaFamily ? { error: null } : await db.rpc("log_access", {
    p_actor: caller.userId, p_patient: report.patient_id, p_action: "view_file", p_detail: { report_id: reportId },
  });
  if (logError && caller.role === "doctor") {
    throw new HttpError(403, "audit_unavailable", "This view cannot be recorded in the audit log, so it is not allowed.");
  }

  const fileName = report.file_path.split("/").pop()!;
  const { data: signed, error: signError } = await db.storage.from("reports")
    .createSignedUrl(report.file_path, EXPIRES_IN, body.download === true ? { download: fileName } : undefined);
  if (signError || !signed?.signedUrl) throw new HttpError(409, "file_missing", "The file is not in storage.");

  // Local development only: Edge Functions see Supabase as http://kong:8000 inside Docker.
  // MEDTRAIL_PUBLIC_API_URL (local .env) turns that into the address the browser can open.
  const publicUrl = Deno.env.get("MEDTRAIL_PUBLIC_API_URL");
  const signedUrl = publicUrl
    ? signed.signedUrl.replace(new URL(signed.signedUrl).origin, publicUrl.replace(/\/+$/, ""))
    : signed.signedUrl;

  return json({ report_id: reportId, signed_url: signedUrl, expires_in: EXPIRES_IN, file_name: fileName });
}));
