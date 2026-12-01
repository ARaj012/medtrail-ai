// Local END-TO-END test: database -> history -> ML service (/analyze, /ai/summary) -> summaries.
// Loads synthetic Patient B (kidney) from ai-ml-service into a NEW synthetic account. Synthetic data only.
// Run from backend/:   node tests/ml-integration.test.mjs
// Needs: `npx supabase start`, `npx supabase functions serve`, ML container on port 8000.
import { readFileSync } from "node:fs";
import { adminSelect, API, check, finish, fn, makeUser, SERVICE } from "./helpers.mjs";

const B = JSON.parse(readFileSync("../ai-ml-service/datasets/synthetic_patients/patient_B_kidney.json", "utf8"));

async function adminInsert(table, rows, select = "*") {
  const r = await fetch(`${API}/rest/v1/${table}?select=${select}`, {
    method: "POST",
    headers: { apikey: SERVICE, Authorization: `Bearer ${SERVICE}`, "Content-Type": "application/json", Prefer: "return=representation" },
    body: JSON.stringify(rows),
  });
  const body = await r.json();
  if (!r.ok) throw new Error(`${table} insert failed: ${JSON.stringify(body)}`);
  return body;
}
async function adminPatch(table, query, values) {
  const r = await fetch(`${API}/rest/v1/${table}?${query}`, {
    method: "PATCH",
    headers: { apikey: SERVICE, Authorization: `Bearer ${SERVICE}`, "Content-Type": "application/json" },
    body: JSON.stringify(values),
  });
  if (!r.ok) throw new Error(`${table} update failed ${r.status}`);
}

const patient = await makeUser("patient");
const empty = await makeUser("patient");
const doctor = await makeUser("doctor");

// 0. A patient with no records gets a clear message
let r = await fn("analyze-record", empty.token, { language: "en" });
check("no records -> 409 no_records", r.status === 409 && r.body?.error === "no_records", JSON.stringify(r.body));

// 1. Load synthetic Patient B
const p = B.profile;
await adminPatch("patients", `id=eq.${patient.id}`, {
  age: p.age, sex: p.sex, pregnant: p.pregnant, height_cm: p.height_cm, weight_kg: p.weight_kg,
  systolic_bp: p.systolic_bp, diastolic_bp: p.diastolic_bp, bp_date: p.bp_date,
});
const created = await adminInsert("reports", B.reports.map((rep) => ({
  patient_id: patient.id, report_date: rep.report_date, report_type: rep.report_type,
  description: rep.description, facility: rep.facility, status: "confirmed",
})), "report_id");
const idMap = Object.fromEntries(B.reports.map((rep, i) => [rep.report_id, created[i].report_id]));
const own = (x) => ({ ...x, patient_id: patient.id, report_id: idMap[x.report_id] });
await adminInsert("test_results", B.test_results.map(own));
await adminInsert("conditions", B.conditions.map((c) => own({ name: c.name, onset_date: c.onset_date, end_date: c.end_date, status: c.status, report_id: c.report_id })));
await adminInsert("medications", B.medications.map((m) => own({ name: m.name, start_date: m.start_date, stop_date: m.stop_date, status: m.status, report_id: m.report_id })));
await adminInsert("bp_readings", B.bp_readings.map((b) => ({ patient_id: patient.id, report_id: idMap[b.source], systolic: b.systolic, diastolic: b.diastolic, date: b.date })));
// one condition without an onset date: must be LEFT OUT with a note, never given a made-up date
await adminInsert("conditions", [{ patient_id: patient.id, report_id: created[0].report_id, name: "Synthetic test condition", onset_date: null, status: "active" }]);
console.log(`      loaded Patient B: ${B.reports.length} reports, ${B.test_results.length} results, ${B.conditions.length} conditions, ${B.medications.length} medicines`);

// 2. analyze-record (fast, no AI summary)
let t0 = Date.now();
r = await fn("analyze-record", patient.token, { language: "hi" });
const a = r.body?.analysis ?? {};
check("analyze-record returns the analysis (200)", r.status === 200, JSON.stringify(r.body).slice(0, 300));
console.log(`      analyze-record took ${((Date.now() - t0) / 1000).toFixed(1)} s`);
check("summary_status = pending", r.body?.summary_status === "pending");
check("risk estimates for all four diseases", ["diabetes", "kidney", "liver", "heart"].every((d) => d in (a.risks ?? {})), JSON.stringify(Object.keys(a.risks ?? {})));
check("kidney disease is shown as already documented (with its report)",
  Array.isArray(a.risks?.kidney?.already_documented) && a.risks.kidney.already_documented.length > 0 &&
  a.risks.kidney.already_documented.every((d) => created.some((c) => c.report_id === d.report_id)),
  JSON.stringify(a.risks?.kidney).slice(0, 200));
check("the login id is not sent to the ML service", !JSON.stringify(a).includes(patient.id) && /^MT-[0-9a-f]{10}$/.test(a.profile?.patient_id ?? JSON.stringify(a).match(/MT-[0-9a-f]{10}/)?.[0] ?? ""));
check("trend alerts present", (a.trends?.alert_count ?? 0) > 0, JSON.stringify(a.trends).slice(0, 200));
check("screening has anaemia and high BP", "anaemia" in (a.screening ?? {}) && "high_blood_pressure" in (a.screening ?? {}));
check("condition without onset date left out with a note",
  JSON.stringify(a).includes("Synthetic test condition") === false &&
  JSON.stringify(a.data_notes ?? a).toLowerCase().includes("left out"), JSON.stringify(a.data_notes));
check("source_report_ids are this patient's reports", r.body?.source_report_ids?.length === B.reports.length);
const summaryId = r.body?.summary_id;

// 3. Others cannot touch it
r = await fn("summarize-record", empty.token, { summary_id: summaryId });
check("another patient -> 404", r.status === 404, `${r.status}`);
r = await fn("analyze-record", doctor.token, {});
check("doctor cannot run analysis -> 403", r.status === 403, `${r.status}`);
r = await fn("analyze-record", patient.token, { language: "fr" });
check("bad language -> 400", r.status === 400, `${r.status}`);

// 4. summarize-record (Gemini if a key is set, else the checked template)
t0 = Date.now();
r = await fn("summarize-record", patient.token, { summary_id: summaryId });
console.log(`      summarize-record took ${((Date.now() - t0) / 1000).toFixed(1)} s, grounding_status = ${r.body?.grounding_status}`);
check("summarize-record returns both summaries (200)", r.status === 200 &&
  typeof r.body?.patient_summary === "string" && r.body.patient_summary.length > 50 &&
  typeof r.body?.doctor_summary === "string" && r.body.doctor_summary.length > 50, JSON.stringify(r.body).slice(0, 300));
check("grounding_status is a known value",
  ["passed", "passed_after_retry", "fallback_template", "template_only"].includes(r.body?.grounding_status), r.body?.grounding_status);
check("patient summary is in Hindi", /[ऀ-ॿ]/.test(r.body?.patient_summary ?? ""));
const [row] = await adminSelect("summaries", `id=eq.${summaryId}&select=summary_status,patient_summary,doctor_summary,language`);
check("saved in summaries (status done)", row?.summary_status === "done" && row?.language === "hi" && !!row?.doctor_summary, JSON.stringify(row).slice(0, 200));
const all = JSON.stringify(r.body).toLowerCase();
check("no patient id inside the summaries", !all.includes(patient.id));

// 5. Calling again returns the saved answer
r = await fn("summarize-record", patient.token, { summary_id: summaryId });
check("second call returns the saved summary", r.status === 200 && r.body?.summary_status === "done");

finish();
