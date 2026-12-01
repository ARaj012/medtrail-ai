// analyze-record: step 1 of the analysis (owner: Member 2). Calls Member 5's POST /analyze.
//
// Who:   a logged-in PATIENT, for their own record.
// Does:  builds the history from the database, asks the ML service for the analysis WITHOUT
//        the AI summary (fast: risk estimates, trends, anaemia / BP screening), saves it in
//        `summaries` with summary_status = 'pending' and returns it at once.
//        The website then calls summarize-record (the slow Gemini part) and shows a
//        "summary being written" state until summary_status = 'done'.
// Why two steps: Free-plan Edge Functions stop after 150 s; a Gemini summary can take ~2 min.
//
// Request  { "language": "en" | "hi" }        (language of the PATIENT summary; doctor's is English)
// Response { "summary_id": 12, "summary_status": "pending", "analysis": {...}, "source_report_ids": [...] }
// Errors:  400, 401, 403, 409 no_records, 422 ml_invalid_input, 502/504 ml_failed / ml_timeout
//
// Outputs are screening estimates, NOT diagnoses (the analysis carries the ML service's disclaimer).

import { handle, HttpError, json, readJson } from "../_shared/http.ts";
import { adminClient, requireCaller } from "../_shared/auth.ts";
import { buildHistory } from "../_shared/history.ts";
import { callService } from "../_shared/services.ts";

Deno.serve(handle(async (req) => {
  const caller = await requireCaller(req, ["patient"]);
  const body = await readJson(req);
  const language = body.language ?? "en";
  if (language !== "en" && language !== "hi") throw new HttpError(400, "invalid_input", "language must be 'en' or 'hi'.");

  const db = adminClient();
  const history = await buildHistory(db, caller.userId);

  const result = await callService("ml", "/analyze",
    { history, language, use_ai: false, include_summary: false }, 60_000);
  const analysis = result.analysis;
  if (!analysis || typeof analysis !== "object") throw new HttpError(502, "ml_failed", "The ML service gave no analysis.");

  const sourceIds = history.reports.map((r) => String(r.report_id));
  const { data: row, error } = await db
    .from("summaries")
    .insert({ patient_id: caller.userId, language, analysis, source_report_ids: sourceIds, summary_status: "pending" })
    .select("id")
    .single();
  if (error || !row) throw new Error("summary_insert_failed");

  return json({ summary_id: row.id, summary_status: "pending", analysis, source_report_ids: sourceIds });
}));
