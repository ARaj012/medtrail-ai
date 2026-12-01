// confirm-values: step 3 of the upload pipeline (owner: Member 2).
//
// Who:   a logged-in PATIENT, for one of THEIR OWN reports.
// Does:  saves the values the patient checked (and maybe corrected) on the confirm screen
//        into test_results, then marks the report 'confirmed'. All or nothing.
//
// Request  { "report_id": "R-…", "test_results": [ {test_name, value, unit, ref_low, ref_high,
//            test_date, lab_name}, … ] }       (report_id / patient_id per row are NOT accepted)
// Response { "report_id": "R-…", "saved": 4, "status": "confirmed" }
// Errors:  400 invalid_input (with the row number), 401, 403, 404 report_not_found,
//          409 already_confirmed

import { handle, HttpError, json, readJson } from "../_shared/http.ts";
import { adminClient, requireCaller } from "../_shared/auth.ts";
import { validateResults } from "../_shared/test-results.ts";

Deno.serve(handle(async (req) => {
  const caller = await requireCaller(req, ["patient"]);
  const body = await readJson(req);
  const reportId = typeof body.report_id === "string" ? body.report_id.trim() : "";
  if (!/^R-[0-9a-f]{12}$/.test(reportId)) throw new HttpError(400, "invalid_input", "report_id is missing or invalid.");

  const rows = validateResults(body.test_results);

  const { data: saved, error } = await adminClient().rpc("confirm_test_results", {
    p_report_id: reportId,
    p_patient_id: caller.userId,
    p_rows: rows,
  });
  if (error) {
    if (error.message.includes("report_not_found")) throw new HttpError(404, "report_not_found", "Report not found.");
    if (error.message.includes("already_confirmed")) throw new HttpError(409, "already_confirmed", "This report's values are already confirmed.");
    if (error.code === "23514") throw new HttpError(400, "invalid_input", "A value breaks a rule (for example the reference range).");
    throw new Error("confirm_failed");
  }
  return json({ report_id: reportId, saved, status: "confirmed" });
}));
