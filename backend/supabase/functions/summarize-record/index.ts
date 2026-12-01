// summarize-record: step 2 of the analysis (owner: Member 2). Calls Member 5's POST /ai/summary.
//
// Who:   a logged-in PATIENT, for one of their own summaries rows (made by analyze-record).
// Does:  rebuilds the history, asks for the two grounded summaries (patient: en/hi; doctor: en)
//        with Gemini, saves them and sets summary_status = 'done'.
//        If it fails or runs out of time, summary_status = 'failed' and the website can simply
//        call it again: the ML service caches checked answers, so a retry is fast.
//        Gemini being unavailable is NOT a failure: the ML service then returns its template
//        summaries (grounding_status = 'fallback_template').
//
// Request  { "summary_id": 12 }
// Response { "summary_id", "summary_status": "done", "patient_summary", "doctor_summary",
//            "source_report_ids", "grounding_status" }
// Errors:  400, 401, 403, 404 summary_not_found, 409 no_records, 502/504 ml_failed / ml_timeout

import { handle, HttpError, json, readJson } from "../_shared/http.ts";
import { adminClient, requireCaller } from "../_shared/auth.ts";
import { buildHistory } from "../_shared/history.ts";
import { callService } from "../_shared/services.ts";

const SUMMARY_TIMEOUT_MS = 140_000; // just under the 150 s Free-plan limit

Deno.serve(handle(async (req) => {
  const caller = await requireCaller(req, ["patient"]);
  const body = await readJson(req);
  const summaryId = Number(body.summary_id);
  if (!Number.isInteger(summaryId) || summaryId <= 0) throw new HttpError(400, "invalid_input", "summary_id is missing or invalid.");

  const db = adminClient();
  const { data: row, error } = await db
    .from("summaries")
    .select("id, language, summary_status, patient_summary, doctor_summary, source_report_ids, grounding_status")
    .eq("id", summaryId)
    .eq("patient_id", caller.userId)
    .maybeSingle();
  if (error) throw new Error("summary_lookup_failed");
  if (!row) throw new HttpError(404, "summary_not_found", "Summary not found.");
  if (row.summary_status === "done") {
    return json({ summary_id: row.id, summary_status: "done", patient_summary: row.patient_summary,
                  doctor_summary: row.doctor_summary, source_report_ids: row.source_report_ids,
                  grounding_status: row.grounding_status });
  }

  try {
    const history = await buildHistory(db, caller.userId);
    const s = await callService("ml", "/ai/summary", { history, language: row.language, use_ai: true }, SUMMARY_TIMEOUT_MS);
    if (typeof s.patient_summary !== "string" || typeof s.doctor_summary !== "string") {
      throw new HttpError(502, "ml_failed", "The ML service gave no summary.");
    }
    const update = {
      patient_summary: s.patient_summary,
      doctor_summary: s.doctor_summary,
      source_report_ids: Array.isArray(s.source_report_ids) ? s.source_report_ids.map(String) : row.source_report_ids,
      grounding_status: s.grounding_status,
      summary_status: "done",
    };
    const { error: upError } = await db.from("summaries").update(update).eq("id", summaryId).eq("patient_id", caller.userId);
    if (upError) throw new Error("summary_update_failed");
    return json({ summary_id: summaryId, ...update });
  } catch (err) {
    await db.from("summaries").update({ summary_status: "failed" }).eq("id", summaryId);
    throw err;
  }
}));
