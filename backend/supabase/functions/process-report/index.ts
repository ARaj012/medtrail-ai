// process-report: step 2 of the upload pipeline (owner: Member 2).
//
// Who:   a logged-in PATIENT, for one of THEIR OWN reports, or a family member allowed to upload (or a VERIFIED DOCTOR with the patient's active consent, logged as doctor_*)
//        for that patient ("patient_id").
// Does:  reads the uploaded file from the private bucket, sends it to the OCR service
//        (Member 4, POST /ocr/extract) and returns the extracted values for the
//        "check your values" screen. NOTHING is saved to test_results here: values are
//        saved only after the patient confirms them (confirm-values).
//
// Request  { "report_id": "R-…", "patient_id": "<uuid>" (family mode, optional) }
// Response { "report_id", "source": "ocr" | "mock", "method", "report_date", "lab_name",
//            "test_results": [ {test_name, raw_name, value, unit, ref_low, ref_high, test_date,
//                               lab_name, confidence, needs_review}, … ],
//            "qualitative_results": [ {test_name, raw_name, result|null, detail, test_date, lab_name,
//                                      confidence, needs_review}, … ]   Positive/Negative tests
//            "diagnoses": [ {text, raw_line, confidence}, … ],
//            "unmatched_lines": [...], "warnings": [...] }
//   result null = the report printed no Positive/Negative word (e.g. only a Widal titre): the
//   patient must choose it from the paper, MedTrail never decides it.
//   needs_review = true -> highlight the row; the patient must check it against the paper.
// Errors:  400 invalid_input, 401, 403, 404 report_not_found, 409 file_missing / already_confirmed,
//          502/504 ocr_failed / ocr_timeout
//
// OCR contract (ocr-service/README.md): multipart file, report_id, report_date; header
// X-Service-Key. The file bytes are sent directly, so the OCR service needs no storage access.
// USE_MOCK_OCR=true returns fixed SYNTHETIC values instead (no OCR service needed).

import { handle, HttpError, json, readJson } from "../_shared/http.ts";
import { adminClient, requireCaller } from "../_shared/auth.ts";
import { callService } from "../_shared/services.ts";
import { QUALITATIVE_TESTS, RESULTS } from "../_shared/qualitative.ts";
import { resolvePatient } from "../_shared/patient-access.ts";

const OCR_TIMEOUT_MS = 90_000; // well under the 150 s Free-plan limit
const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;

interface ExtractedRow {
  test_name: string;
  raw_name: string | null;
  value: number;
  unit: string | null;
  ref_low: number | null;
  ref_high: number | null;
  test_date: string | null;
  lab_name: string | null;
  confidence: number;
  needs_review: boolean;
}

function mockResults(date: string, lab: string | null): ExtractedRow[] {
  // Synthetic demo values only.
  const row = (test_name: string, value: number, unit: string, ref_low: number, ref_high: number): ExtractedRow =>
    ({ test_name, raw_name: test_name, value, unit, ref_low, ref_high, test_date: date, lab_name: lab,
       confidence: 1, needs_review: false });
  return [
    row("HbA1c", 6.8, "%", 4.0, 5.6),
    row("Glucose", 132, "mg/dL", 70, 99),
    row("Serum Creatinine", 1.1, "mg/dL", 0.6, 1.3),
    row("Hemoglobin", 11.2, "g/dL", 12.0, 15.5),
  ];
}

const num = (v: unknown) => (typeof v === "number" && Number.isFinite(v) ? v : null);
const str = (v: unknown, max: number) => (typeof v === "string" && v.trim() ? v.trim().slice(0, max) : null);

/** Keeps only well-formed rows from the OCR answer; never trusts it blindly. */
function cleanOcrRows(rows: unknown, fallbackDate: string, fallbackLab: string | null): ExtractedRow[] {
  if (!Array.isArray(rows)) return [];
  const out: ExtractedRow[] = [];
  for (const raw of rows.slice(0, 100)) {
    if (!raw || typeof raw !== "object") continue;
    const r = raw as Record<string, unknown>;
    const name = str(r.test_name, 80);
    const value = num(r.value);
    if (!name || value === null) continue;
    const date = typeof r.test_date === "string" && DATE_RE.test(r.test_date) ? r.test_date : fallbackDate;
    const confidence = Math.max(0, Math.min(1, num(r.confidence) ?? 0));
    out.push({
      test_name: name, raw_name: str(r.raw_name, 120), value, unit: str(r.unit, 30),
      ref_low: num(r.ref_low), ref_high: num(r.ref_high), test_date: date,
      lab_name: str(r.lab_name, 120) ?? fallbackLab, confidence,
      needs_review: r.needs_review === true || confidence < 0.8,
    });
  }
  return out;
}

/** Positive/Negative rows from the OCR answer: known test names and result words only. */
function cleanQualitative(rows: unknown, fallbackDate: string, fallbackLab: string | null) {
  if (!Array.isArray(rows)) return [];
  const names = new Map(QUALITATIVE_TESTS.map((n) => [n.toLowerCase(), n]));
  const seen = new Set<string>();
  const out = [];
  for (const raw of rows.slice(0, 30)) {
    if (!raw || typeof raw !== "object") continue;
    const r = raw as Record<string, unknown>;
    const name = names.get(String(r.test_name ?? "").toLowerCase());
    if (!name || seen.has(name)) continue;
    seen.add(name);
    const result = RESULTS.includes(r.result as typeof RESULTS[number]) ? r.result as string : null;
    const confidence = Math.max(0, Math.min(1, num(r.confidence) ?? 0));
    out.push({
      test_name: name, raw_name: str(r.raw_name, 120), result,
      detail: typeof r.detail === "string" && /^[A-Za-z0-9 .:/()+\-]{1,60}$/.test(r.detail.trim()) ? r.detail.trim() : null,
      test_date: typeof r.test_date === "string" && DATE_RE.test(r.test_date) ? r.test_date : fallbackDate,
      lab_name: str(r.lab_name, 120) ?? fallbackLab, confidence,
      needs_review: r.needs_review === true || result === null || confidence < 0.8,
    });
  }
  return out;
}

const textList = (v: unknown, max: number) =>
  Array.isArray(v) ? v.filter((x) => typeof x === "string").slice(0, max).map((x) => (x as string).slice(0, 200)) : [];

Deno.serve(handle(async (req) => {
  const caller = await requireCaller(req, ["patient", "doctor"]);
  const body = await readJson(req);
  const reportId = typeof body.report_id === "string" ? body.report_id.trim() : "";
  if (!/^R-[0-9a-f]{12}$/.test(reportId)) throw new HttpError(400, "invalid_input", "report_id is missing or invalid.");

  const { patientId } = await resolvePatient(caller, body.patient_id, "upload", "family_read_report", { report_id: reportId });
  const db = adminClient();

  // Only the owner's report (filter by patient_id: the admin client bypasses RLS).
  const { data: report, error } = await db
    .from("reports")
    .select("report_id, report_date, facility, file_path, status")
    .eq("report_id", reportId)
    .eq("patient_id", patientId)
    .maybeSingle();
  if (error) throw new Error("report_lookup_failed");
  if (!report) throw new HttpError(404, "report_not_found", "Report not found.");
  if (report.status === "confirmed") throw new HttpError(409, "already_confirmed", "This report's values are already confirmed.");
  if (!report.file_path) throw new HttpError(409, "file_missing", "Upload the file first.");

  // The file must really be in storage.
  const { data: file, error: dlError } = await db.storage.from("reports").download(report.file_path);
  if (dlError || !file) throw new HttpError(409, "file_missing", "The file has not been uploaded yet.");

  // Mark as processing in one step, and only if not confirmed in the meantime.
  // ('processing' may be retried: a run cut off by the time limit must not block the report forever.)
  const { data: claimed } = await db
    .from("reports")
    .update({ status: "processing" })
    .eq("report_id", reportId)
    .eq("patient_id", patientId)
    .neq("status", "confirmed")
    .select("report_id");
  if (!claimed?.length) throw new HttpError(409, "already_confirmed", "This report's values are already confirmed.");

  try {
    const today = new Date().toISOString().slice(0, 10);
    let answer: Record<string, unknown>;

    if (Deno.env.get("USE_MOCK_OCR") === "true") {
      const date = report.report_date ?? today;
      answer = { source: "mock", method: "mock", report_date: date, lab_name: report.facility,
                 test_results: mockResults(date, report.facility), qualitative_results: [], diagnoses: [], unmatched_lines: [], warnings: [] };
    } else {
      const form = new FormData();
      form.append("file", file, report.file_path.split("/").pop()!);
      form.append("report_id", reportId);
      if (report.report_date) form.append("report_date", report.report_date);
      const ocr = await callService("ocr", "/ocr/extract", form, OCR_TIMEOUT_MS);
      const ocrDate = typeof ocr.report_date === "string" && DATE_RE.test(ocr.report_date) ? ocr.report_date : null;
      const date = report.report_date ?? ocrDate ?? today;
      const lab = report.facility ?? str(ocr.lab_name, 120);
      answer = {
        source: "ocr", method: str(ocr.method, 20), report_date: date, lab_name: lab,
        test_results: cleanOcrRows(ocr.test_results, date, lab),
        qualitative_results: cleanQualitative(ocr.qualitative_results, date, lab),
        // diagnoses WRITTEN on the report by the doctor; the patient confirms them (never decided by MedTrail)
        diagnoses: (Array.isArray(ocr.diagnoses) ? ocr.diagnoses : []).slice(0, 10)
          .filter((d: Record<string, unknown>) => d && typeof d.text === "string" && d.text.trim())
          .map((d: Record<string, unknown>) => ({
            text: String(d.text).trim().slice(0, 200),
            raw_line: str(d.raw_line, 240),
            confidence: Math.max(0, Math.min(1, num(d.confidence) ?? 0)),
          })),
        unmatched_lines: textList(ocr.unmatched_lines, 30),
        warnings: textList(ocr.warnings, 30),
      };
      // fill in report details the patient did not type, if the OCR found them
      const fill: Record<string, string> = {};
      if (!report.report_date && ocrDate) fill.report_date = ocrDate;
      if (!report.facility && lab) fill.facility = lab;
      if (Object.keys(fill).length) await db.from("reports").update(fill).eq("report_id", reportId);
    }

    await db.from("reports").update({ status: "extracted" }).eq("report_id", reportId);
    return json({ report_id: reportId, ...answer });
  } catch (err) {
    await db.from("reports").update({ status: "failed" }).eq("report_id", reportId);
    throw err;
  }
}));
