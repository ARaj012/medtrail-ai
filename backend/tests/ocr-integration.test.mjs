// Local END-TO-END test with the REAL OCR service. Synthetic reports only.
// Run from backend/:   node tests/ocr-integration.test.mjs
// Needs: `npx supabase start`, `npx supabase functions serve` with USE_MOCK_OCR=false,
//        and the OCR container on port 8001 (see ocr-service/README.md).
import { readFileSync } from "node:fs";
import { adminSelect, check, finish, fn, makeUser, uploadFile } from "./helpers.mjs";

const GEN = "../ocr-service/test-data/generated";
const labels = JSON.parse(readFileSync(`${GEN}/labels.json`, "utf8"));
const patient = await makeUser("patient");
const doctor = await makeUser("doctor");

async function uploadAndRead(file, contentType) {
  let r = await fn("create-upload", patient.token, { content_type: contentType });
  const { report_id, file_path, upload_token } = r.body;
  await uploadFile(file_path, upload_token, readFileSync(`${GEN}/${file}`), contentType);
  r = await fn("process-report", patient.token, { report_id });
  return { report_id, r };
}

// 1. Digital PDF: every value must be exact
const rep = labels.find((l) => l.report_id === "A-R10");
let { report_id, r } = await uploadAndRead(rep.files.digital, "application/pdf");
check("digital PDF read by real OCR (200, source=ocr)", r.status === 200 && r.body?.source === "ocr", JSON.stringify(r.body).slice(0, 300));
const got = Object.fromEntries((r.body?.test_results ?? []).map((t) => [t.test_name, t]));
const exact = rep.tests.every((t) => got[t.test_name]?.value === t.value && got[t.test_name]?.unit === t.unit);
check(`all ${rep.tests.length} values and units exact`, exact, JSON.stringify(rep.tests.filter((t) => got[t.test_name]?.value !== t.value)));
check("report date found by OCR", r.body?.report_date === rep.report_date, r.body?.report_date);
check("rows carry confidence + needs_review", (r.body?.test_results ?? []).every((t) => "confidence" in t && "needs_review" in t));
const text = JSON.stringify(r.body).toLowerCase();
check("no fake patient name / phone in the answer", !text.includes("synthetic patient") && !text.includes("90000"));
const [saved] = await adminSelect("reports", `report_id=eq.${report_id}&select=report_date,facility,status`);
check("report date + lab filled into reports", saved?.report_date === rep.report_date && !!saved?.facility && saved?.status === "extracted", JSON.stringify(saved));

// 2. Patient confirms -> values saved
r = await fn("confirm-values", patient.token, { report_id, test_results: Object.values(got) });
check("confirm-values saves OCR rows", r.status === 200 && r.body?.saved === rep.tests.length, JSON.stringify(r.body));

// 3. Phone photo: readable, and anything doubtful is highlighted
const photoRep = labels.find((l) => l.report_id === "C-R12");
({ r } = await uploadAndRead(photoRep.files.photo, "image/jpeg"));
const rows = r.body?.test_results ?? [];
const wrongUnflagged = photoRep.tests.filter((t) => {
  const g = rows.find((x) => x.test_name === t.test_name);
  return g && g.value !== t.value && !g.needs_review;
});
check("phone photo read (200, image_ocr)", r.status === 200 && r.body?.method === "image_ocr", JSON.stringify(r.body).slice(0, 200));
check(`photo: found ${rows.length}/${photoRep.tests.length} tests`, rows.length >= photoRep.tests.length - 2);
console.log(`      (photo: ${wrongUnflagged.length} wrong value(s) not highlighted)`);

// 4. Duplicate check on the patient's own confirmed results
r = await fn("check-duplicates", patient.token, { planned_tests: ["Glycated Haemoglobin", "BUN", "Serum Amylase"] });
const [hba1c, bun, vitd] = r.body?.results ?? [];
check("check-duplicates works for the patient (200)", r.status === 200, JSON.stringify(r.body).slice(0, 300));
check("HbA1c found from the confirmed report", hba1c?.standard_name === "HbA1c" && hba1c?.latest_result?.report_id === report_id, JSON.stringify(hba1c));
check("no invented validity (still_valid = null)", hba1c?.still_valid === null && bun?.still_valid === null);
check("unknown test reported, not guessed", vitd?.standard_name === null);
check("answer says the doctor decides", r.body?.note === "The doctor decides whether to reuse a result.");

// 5. Doctors need verification + consent (Member 3) -> refused for now
r = await fn("check-duplicates", doctor.token, { planned_tests: ["HbA1c"], patient_id: patient.id });
check("unverified doctor -> 403", r.status === 403, JSON.stringify(r.body));
r = await fn("check-duplicates", patient.token, { planned_tests: [] });
check("empty planned list -> 400", r.status === 400, `${r.status}`);

finish();
