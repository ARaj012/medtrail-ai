// Local test: Positive / Negative tests (Malaria, Dengue NS1, Widal ...) are read by OCR, confirmed by
// the patient and saved in qualitative_results. Synthetic report only (built in the test, fake lab).
// Run from backend/:   node tests/words.test.mjs   (real OCR container on 8001, USE_MOCK_OCR=false)
import { adminSelect, check, finish, fn, makeUser, textPdf, uploadFile } from "./helpers.mjs";

const patient = await makeUser("patient");
const other = await makeUser("patient");

async function newReport(lines) {
  const r = await fn("create-upload", patient.token, { content_type: "application/pdf" });
  await uploadFile(r.body.file_path, r.body.upload_token, textPdf(lines), "application/pdf");
  return r.body.report_id;
}

const reportId = await newReport([
  "SYNTHETIC TEST LAB - FEVER PANEL", "Report Date: 20/11/2026",
  "Hemoglobin 12.1 g/dL 12.0 - 15.5", "Platelet count 98 10^3/uL 150 - 450",
  "Dengue NS1 Antigen   Positive", "Dengue IgM   Non-Reactive",
  "Malaria Parasite (MP)   Not seen", "S. Typhi O   1:80",
  "Note: NS1 positive indicates early infection",
]);
let r = await fn("process-report", patient.token, { report_id: reportId });
const words = r.body?.qualitative_results ?? [];
const by = Object.fromEntries(words.map((w) => [w.test_name, w]));
check("OCR answer has qualitative_results", r.status === 200 && Array.isArray(r.body?.qualitative_results), `${r.status} ${JSON.stringify(r.body)}`);
check("Dengue NS1 positive", by["Dengue NS1 Antigen"]?.result === "positive", JSON.stringify(words));
check("Dengue IgM non-reactive = negative", by["Dengue IgM"]?.result === "negative");
check("Malaria not seen = negative", by["Malaria Parasite (Smear)"]?.result === "negative");
check("Widal titre only: no result, patient must choose", by["Widal: S. Typhi O"]?.result === null &&
  by["Widal: S. Typhi O"]?.detail === "1:80" && by["Widal: S. Typhi O"]?.needs_review === true);
check("the 'Note:' line is not a result (only 4 rows)", words.length === 4, JSON.stringify(words.map((w) => w.test_name)));
check("numbers still read (Hemoglobin, Platelets)", ["Hemoglobin", "Platelets"].every((n) => r.body.test_results.some((t) => t.test_name === n)));
check("a warning asks to choose the Widal result", (r.body.warnings ?? []).some((w) => /S\. Typhi O.*choose it/i.test(w)));

// bad rows are refused
const base = { report_id: reportId, test_results: r.body.test_results };
for (const [bad, why] of [
  [[{ test_name: "Dengue NS1 Antigen", result: "maybe", test_date: "2026-11-20" }], "unknown result word"],
  [[{ test_name: "My own test", result: "positive", test_date: "2026-11-20" }], "test not in the list"],
  [[{ test_name: "Dengue NS1 Antigen", result: "positive", test_date: "2099-01-01" }], "future date"],
  [[{ test_name: "Dengue NS1 Antigen", result: "positive", detail: "call 9876543210", test_date: "2026-11-20" }], "phone number in detail"],
  [[{ test_name: "Dengue IgM", result: "negative", test_date: "2026-11-20" }, { test_name: "dengue igm", result: "negative", test_date: "2026-11-20" }], "same test twice"],
]) {
  const b = await fn("confirm-values", patient.token, { ...base, qualitative_results: bad });
  check(`refuses ${why} (400)`, b.status === 400, `${b.status} ${JSON.stringify(b.body)}`);
}

// the patient chooses the Widal result from the paper, then saves
const chosen = words.map((w) => ({ test_name: w.test_name, result: w.result ?? "negative", detail: w.detail, test_date: w.test_date, lab_name: w.lab_name }));
r = await fn("confirm-values", patient.token, { ...base, qualitative_results: chosen });
check("confirm saves numbers + 4 Positive/Negative rows", r.status === 200 && r.body.qualitative_saved === 4 && r.body.saved >= 2, JSON.stringify(r.body));
const saved = await adminSelect("qualitative_results", `report_id=eq.${reportId}&select=test_name,result,detail,patient_id`);
check("rows stored for this patient with the chosen words", saved.length === 4 && saved.every((s) => s.patient_id === patient.id) &&
  saved.find((s) => s.test_name === "Widal: S. Typhi O")?.detail === "1:80", JSON.stringify(saved));

r = await fn("get-records", patient.token, {});
check("get-records lists them", r.status === 200 && r.body.qualitative_results.length === 4);
r = await fn("get-records", other.token, {});
check("another patient does not see them", r.status === 200 && r.body.qualitative_results.length === 0);

// a report with ONLY a Positive/Negative result (e.g. a rapid card test) can be confirmed
const onlyWords = await newReport(["SYNTHETIC RAPID TEST", "Report Date: 21/11/2026", "Malaria Antigen   Negative"]);
r = await fn("process-report", patient.token, { report_id: onlyWords });
check("card test read", r.body?.qualitative_results?.[0]?.test_name === "Malaria Antigen" && r.body.test_results.length === 0, JSON.stringify(r.body));
r = await fn("confirm-values", patient.token, { report_id: onlyWords, test_results: [], qualitative_results: [
  { test_name: "Malaria Antigen", result: "negative", test_date: "2026-11-21" }] });
check("words-only confirmation works", r.status === 200 && r.body.saved === 0 && r.body.qualitative_saved === 1, JSON.stringify(r.body));

finish();
