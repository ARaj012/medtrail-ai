// Local test: upload -> process-report (mock OCR) -> confirm-values. Synthetic data only.
// Run from backend/:   node tests/pipeline.test.mjs
// Needs: `npx supabase start` and `npx supabase functions serve` (USE_MOCK_OCR=true).
import { adminSelect, check, finish, fn, makeUser, uploadPdf } from "./helpers.mjs";

const patient = await makeUser("patient");
const other = await makeUser("patient");
const doctor = await makeUser("doctor");

// 1. Create the report
let r = await fn("create-upload", patient.token, { content_type: "application/pdf", report_date: "2026-10-20", facility: "City Diagnostics" });
const { report_id, file_path, upload_token } = r.body ?? {};
check("create-upload works", r.status === 200, JSON.stringify(r.body));

// 2. Reading before the file is uploaded is refused
r = await fn("process-report", patient.token, { report_id });
check("process-report before upload -> 409 file_missing", r.status === 409 && r.body?.error === "file_missing", JSON.stringify(r.body));

// 3. Upload, then read values (mock OCR)
check("file uploaded", (await uploadPdf(file_path, upload_token)).ok);
r = await fn("process-report", patient.token, { report_id });
const values = r.body?.test_results ?? [];
check("process-report returns values (200, source=mock)", r.status === 200 && r.body?.source === "mock", JSON.stringify(r.body));
check("values use the data-contract fields", values.length > 0 && values.every((v) =>
  ["test_name", "value", "unit", "ref_low", "ref_high", "test_date", "lab_name"].every((k) => k in v)), JSON.stringify(values[0]));
check("values carry the report date and lab", values[0]?.test_date === "2026-10-20" && values[0]?.lab_name === "City Diagnostics", JSON.stringify(values[0]));
let [rep] = await adminSelect("reports", `report_id=eq.${report_id}&select=status`);
check("report status = extracted", rep?.status === "extracted", rep?.status);
check("nothing saved before confirmation", (await adminSelect("test_results", `report_id=eq.${report_id}`)).length === 0);

// 4. Other people cannot use this report
r = await fn("process-report", other.token, { report_id });
check("another patient -> 404 (cannot even see it exists)", r.status === 404, `${r.status}`);
r = await fn("process-report", doctor.token, { report_id });
check("doctor -> 403", r.status === 403, `${r.status}`);
r = await fn("confirm-values", other.token, { report_id, test_results: values });
check("another patient cannot confirm -> 404", r.status === 404, `${r.status}`);

// 5. Bad corrections are rejected with the row number
const bad = structuredClone(values); bad[1].value = "abc";
r = await fn("confirm-values", patient.token, { report_id, test_results: bad });
check("non-number value -> 400 naming row 2", r.status === 400 && /Row 2/.test(r.body?.message ?? ""), JSON.stringify(r.body));
const backwards = structuredClone(values); backwards[0].ref_low = 9; backwards[0].ref_high = 1;
r = await fn("confirm-values", patient.token, { report_id, test_results: backwards });
check("reversed reference range -> 400", r.status === 400, `${r.status}`);
const future = structuredClone(values); future[0].test_date = "2099-01-01";
r = await fn("confirm-values", patient.token, { report_id, test_results: future });
check("future date -> 400", r.status === 400, `${r.status}`);
const dup = [...values, values[0]];
r = await fn("confirm-values", patient.token, { report_id, test_results: dup });
check("same test twice -> 400", r.status === 400, `${r.status}`);

// 6. The patient corrects one value and confirms
const fixed = structuredClone(values); fixed[0].value = 6.9;
fixed[0].patient_id = other.id; // an attempt to attach to someone else must be ignored
r = await fn("confirm-values", patient.token, { report_id, test_results: fixed });
check("confirm-values saves all rows (200)", r.status === 200 && r.body?.saved === values.length, JSON.stringify(r.body));
const saved = await adminSelect("test_results", `report_id=eq.${report_id}&select=*&order=test_name`);
check("rows saved with the server's patient_id", saved.length === values.length && saved.every((s) => s.patient_id === patient.id), JSON.stringify(saved[0]));
check("the corrected value was saved", saved.find((s) => s.test_name === values[0].test_name)?.value === 6.9, JSON.stringify(saved));
[rep] = await adminSelect("reports", `report_id=eq.${report_id}&select=status`);
check("report status = confirmed", rep?.status === "confirmed", rep?.status);

// 7. Confirmed reports are final
r = await fn("confirm-values", patient.token, { report_id, test_results: values });
check("confirm again -> 409", r.status === 409, `${r.status}`);
r = await fn("process-report", patient.token, { report_id });
check("process again -> 409", r.status === 409, `${r.status}`);

// 8. Input checks
r = await fn("process-report", patient.token, { report_id: "R101'; drop table reports;--" });
check("malformed report_id -> 400", r.status === 400, `${r.status}`);
r = await fn("confirm-values", patient.token, { report_id, test_results: [] });
check("empty list -> 400", r.status === 400, `${r.status}`);

finish();
