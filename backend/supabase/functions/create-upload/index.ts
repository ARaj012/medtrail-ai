// create-upload: step 1 of the upload pipeline (owner: Member 2).
//
// Who:   a logged-in PATIENT, a family member allowed to upload for them, or a VERIFIED DOCTOR with the patient's active consent ("patient_id").
// Does:  creates a row in `reports` (status 'uploaded') and returns a one-time signed
//        upload link for the private "reports" bucket at <patient_id>/<report_id>.<ext>.
// Why:   the website never gets write access to storage; it can only put ONE file in
//        ONE place that this function chose.
//
// Request  (POST, Authorization: Bearer <user access token>)
//   { "content_type": "application/pdf" | "image/jpeg" | "image/png",   required
//     "report_date": "2026-10-20", "report_type": "lab report" | "visit record",
//     "facility": "City Diagnostics", "description": "Blood test",
//     "patient_id": "<uuid>"  (family mode: upload for a parent who allowed it) }      optional
// Response 200
//   { "report_id": "R-…", "file_path": "<patient_id>/R-….pdf", "upload_token": "…" }
// Website then calls:
//   supabase.storage.from("reports").uploadToSignedUrl(file_path, upload_token, file)
// Errors: 400 invalid_input, 401 not_logged_in, 403 not_allowed, 500 internal_error

import { handle, HttpError, json, optionalDate, optionalText, readJson } from "../_shared/http.ts";
import { adminClient, requireCaller } from "../_shared/auth.ts";
import { resolvePatient } from "../_shared/patient-access.ts";

const EXTENSIONS: Record<string, string> = {
  "application/pdf": "pdf",
  "image/jpeg": "jpg",
  "image/png": "png",
};
const REPORT_TYPES = ["lab report", "visit record"];

Deno.serve(handle(async (req) => {
  const caller = await requireCaller(req, ["patient", "doctor"]);
  const body = await readJson(req);

  const ext = EXTENSIONS[String(body.content_type)];
  if (!ext) throw new HttpError(400, "invalid_input", "content_type must be application/pdf, image/jpeg or image/png.");

  const reportType = body.report_type ?? "lab report";
  if (!REPORT_TYPES.includes(String(reportType))) {
    throw new HttpError(400, "invalid_input", "report_type must be 'lab report' or 'visit record'.");
  }

  const { patientId, via } = await resolvePatient(caller, body.patient_id, "upload", "family_upload");
  const db = adminClient();

  // 1. Create the report row; the database generates report_id.
  const { data: report, error: insertError } = await db
    .from("reports")
    .insert({
      patient_id: patientId,
      report_date: optionalDate(body.report_date, "report_date"),
      report_type: reportType,
      facility: optionalText(body.facility, "facility"),
      description: optionalText(body.description, "description", 300),
      status: "uploaded",
      added_by: via === "self" ? "patient" : via,
      added_by_doctor: via === "doctor" ? caller.userId : null,
    })
    .select("report_id")
    .single();
  if (insertError || !report) throw new Error("report_insert_failed");

  // 2. Fix the file path and create the one-time upload link.
  const filePath = `${patientId}/${report.report_id}.${ext}`;
  const { data: signed, error: signError } = await db.storage.from("reports").createSignedUploadUrl(filePath);
  if (signError || !signed) {
    await db.from("reports").delete().eq("report_id", report.report_id); // do not leave an orphan row
    throw new Error("signed_upload_failed");
  }
  const { error: pathError } = await db.from("reports").update({ file_path: filePath }).eq("report_id", report.report_id);
  if (pathError) {
    await db.from("reports").delete().eq("report_id", report.report_id);
    throw new Error("file_path_update_failed");
  }

  return json({
    report_id: report.report_id,
    file_path: filePath,
    upload_token: signed.token, // valid for 2 hours, one upload only
  });
}));
