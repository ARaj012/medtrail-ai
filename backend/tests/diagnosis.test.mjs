// Local test: a diagnosis WRITTEN on a report is read by OCR, confirmed by the patient, saved as a
// condition of that report. Synthetic report only (fixtures/synthetic-typhoid-discharge.pdf, fake name).
// Run from backend/:   node tests/diagnosis.test.mjs   (real OCR container on 8001, USE_MOCK_OCR=false)
import { readFileSync } from "node:fs";
import { adminSelect, check, finish, fn, makeUser, uploadFile } from "./helpers.mjs";

const patient = await makeUser("patient");
let r = await fn("create-upload", patient.token, { content_type: "application/pdf" });
const { report_id, file_path, upload_token } = r.body;
await uploadFile(file_path, upload_token, readFileSync("tests/fixtures/synthetic-typhoid-discharge.pdf"), "application/pdf");

r = await fn("process-report", patient.token, { report_id });
const dx = r.body?.diagnoses ?? [];
check("OCR finds the written diagnosis", r.status === 200 && dx.length === 1 && dx[0].text === "Typhoid fever", JSON.stringify(r.body?.diagnoses));
check("no name or phone returned", !/synthetic patient|90000/i.test(JSON.stringify(r.body)));
check("blood-count values read too (WBC, Platelets)", ["WBC", "Platelets", "Hemoglobin"].every((n) => r.body.test_results.some((t) => t.test_name === n)));

// bad diagnosis input is rejected
let bad = await fn("confirm-values", patient.token, { report_id, test_results: r.body.test_results,
  conditions: [{ name: "Typhoid fever", onset_date: "2026-11-20", status: "maybe" }] });
check("bad status rejected (400)", bad.status === 400, `${bad.status}`);
bad = await fn("confirm-values", patient.token, { report_id, test_results: r.body.test_results,
  conditions: [{ name: "Typhoid fever", onset_date: "2026-11-20", end_date: "2026-11-01", status: "resolved" }] });
check("end before start rejected (400)", bad.status === 400, `${bad.status}`);

r = await fn("confirm-values", patient.token, { report_id, test_results: r.body.test_results,
  conditions: [{ name: "Typhoid fever", onset_date: "2026-11-20", end_date: "2026-11-30", status: "resolved" }] });
check("confirm saves values + diagnosis", r.status === 200 && r.body?.conditions_saved === 1, JSON.stringify(r.body));
const [cond] = await adminSelect("conditions", `patient_id=eq.${patient.id}&select=name,status,report_id,end_date`);
check("condition stored with this report's id, as resolved", cond?.name === "Typhoid fever" && cond?.report_id === report_id &&
  cond?.status === "resolved" && cond?.end_date === "2026-11-30", JSON.stringify(cond));

// a report with only a diagnosis (no lab values) can be confirmed too
r = await fn("create-upload", patient.token, { content_type: "application/pdf" });
const second = r.body;
await uploadFile(second.file_path, second.upload_token, readFileSync("tests/fixtures/synthetic-typhoid-discharge.pdf"), "application/pdf");
await fn("process-report", patient.token, { report_id: second.report_id });
r = await fn("confirm-values", patient.token, { report_id: second.report_id, test_results: [],
  conditions: [{ name: "Viral fever", onset_date: "2026-11-20", end_date: null, status: "active" }] });
check("diagnosis-only confirmation works (no lab rows)", r.status === 200 && r.body?.saved === 0 && r.body?.conditions_saved === 1, JSON.stringify(r.body));
r = await fn("confirm-values", patient.token, { report_id: second.report_id, test_results: [] });
check("empty confirmation still refused", r.status >= 400, `${r.status}`);

r = await fn("get-records", patient.token, {});
check("dashboard data lists both conditions", r.status === 200 && r.body.conditions.length === 2);

finish();
