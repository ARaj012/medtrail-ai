// Local test: update-profile, add-visit-record, get-records (patient + doctor paths). Synthetic only.
// Run from backend/:   node tests/records.test.mjs
// The doctor path uses the security module's REAL doctor_has_access(), log_access() and QR consent
// (migrations 20261202000100/0200). Nothing is created or dropped by this test.
import { execSync } from "node:child_process";
import { adminSelect, check, finish, fn, makeUser } from "./helpers.mjs";

const psql = (sql) => execSync(`docker exec -i supabase_db_medtrail psql -U postgres -d postgres -v ON_ERROR_STOP=1 -q`,
  { input: sql, encoding: "utf8" });

const patient = await makeUser("patient");
const other = await makeUser("patient");
const doctor = await makeUser("doctor");

// ---------- update-profile
let r = await fn("update-profile", patient.token, {});
check("read empty profile", r.status === 200 && r.body?.profile?.age === null, JSON.stringify(r.body));
r = await fn("update-profile", patient.token, { age: 51, sex: "male", height_cm: 173.1, weight_kg: 101.4,
  systolic_bp: 145, diastolic_bp: 101, bp_date: "2026-10-20", blood_group: "B+" });
check("save profile", r.status === 200 && r.body.profile.age === 51 && r.body.profile.blood_group === "B+", JSON.stringify(r.body));
for (const [bad, why] of [[{ age: 300 }, "age 300"], [{ sex: "x" }, "sex x"], [{ systolic_bp: 80, diastolic_bp: 90 }, "BP order"],
  [{ bp_date: "2099-01-01" }, "future date"], [{ name: "Real Name" }, "unknown field 'name'"], [{ pregnant: true, sex: "male" }, "pregnant male"]]) {
  r = await fn("update-profile", patient.token, bad);
  check(`rejects ${why} (400)`, r.status === 400, `${r.status} ${JSON.stringify(r.body)}`);
}
r = await fn("update-profile", patient.token, { height_cm: null });
check("null clears a field", r.status === 200 && r.body.profile.height_cm === null && r.body.profile.age === 51);
r = await fn("update-profile", doctor.token, {});
check("doctor has no patient profile (403)", r.status === 403, `${r.status}`);

// ---------- add-visit-record
const visit = {
  report_date: "2026-10-20", facility: "City Clinic", description: "Follow-up visit",
  conditions: [{ name: "Type 2 diabetes", onset_date: "2020-05-01", end_date: null, status: "active" }],
  medications: [{ name: "Metformin 500 mg", start_date: "2020-05-01", stop_date: null, status: "ongoing" }],
  allergies: [{ substance: "Penicillin", reaction: "Rash", recorded_date: "2026-10-20" }],
  bp_readings: [{ systolic: 138, diastolic: 88, date: "2026-10-20" }],
};
r = await fn("add-visit-record", patient.token, visit);
const visitId = r.body?.report_id;
check("visit saved with all 4 kinds of items", r.status === 200 && /^R-[0-9a-f]{12}$/.test(visitId ?? "") &&
  Object.values(r.body.saved).every((n) => n === 1), JSON.stringify(r.body));
const [rep] = await adminSelect("reports", `report_id=eq.${visitId}&select=report_type,status,patient_id`);
check("stored as a confirmed 'visit record' of this patient", rep?.report_type === "visit record" && rep?.status === "confirmed" && rep?.patient_id === patient.id);
const meds = await adminSelect("medications", `report_id=eq.${visitId}&select=patient_id`);
check("items carry the visit's report_id and patient", meds.length === 1 && meds[0].patient_id === patient.id);
for (const [bad, why] of [
  [{ ...visit, conditions: [{ name: "X", onset_date: "2020-01-01", status: "maybe" }] }, "bad status"],
  [{ ...visit, medications: [{ name: "X", start_date: "2021-01-01", stop_date: "2020-01-01", status: "stopped" }] }, "stop before start"],
  [{ ...visit, conditions: [{ name: "X", status: "active" }] }, "missing onset date (never guessed)"],
  [{ ...visit, bp_readings: [{ systolic: 80, diastolic: 90, date: "2026-10-20" }] }, "BP order"],
  [{ report_date: "2026-10-20" }, "empty visit"],
]) {
  r = await fn("add-visit-record", patient.token, bad);
  check(`rejects ${why} (400)`, r.status === 400, `${r.status} ${JSON.stringify(r.body)}`);
}
const before = (await adminSelect("reports", `patient_id=eq.${patient.id}&select=report_id`)).length;
check("rejected visits saved nothing", before === 1, `${before} reports`);

// ---------- analysis now has a full profile + history
r = await fn("analyze-record", patient.token, { language: "en" });
check("analysis uses the visit: diabetes shown as documented", r.status === 200 &&
  Array.isArray(r.body?.analysis?.risks?.diabetes?.already_documented), JSON.stringify(r.body?.analysis?.risks?.diabetes).slice(0, 200));

// ---------- get-records: patient
r = await fn("get-records", patient.token, {});
check("patient sees own records", r.status === 200 && r.body.viewer === "patient" && r.body.profile.age === 51 &&
  r.body.reports.length === 1 && r.body.conditions.length === 1 && r.body.medications.length === 1 &&
  r.body.allergies.length === 1 && r.body.bp_readings.length === 1 && r.body.latest_summary?.summary_status === "pending",
  JSON.stringify(r.body).slice(0, 300));
check("no storage paths leak to the website", !JSON.stringify(r.body).includes("file_path"));
r = await fn("get-records", other.token, { patient_id: patient.id });
// (family mode: a patient_id means "someone else's record", allowed only with an accepted family link)
check("another patient asking for someone's id is refused (403, no family access)",
  r.status === 403 && r.body?.error === "no_family_access" && !JSON.stringify(r.body).includes("reports"), JSON.stringify(r.body));
r = await fn("get-records", other.token, {});
check("...and still gets only their own (empty) record without patient_id",
  r.status === 200 && r.body.reports.length === 0 && r.body.conditions.length === 0);

// ---------- get-records: doctor (uses the security module's REAL doctor_has_access, log_access, QR consent)
r = await fn("get-records", doctor.token, { patient_id: patient.id });
check("unverified doctor refused (403 not_verified)", r.status === 403 && r.body?.error === "not_verified", JSON.stringify(r.body));
psql(`select public.verify_doctor('${doctor.id}');`); // admin-only verification (service role / SQL)
r = await fn("get-records", doctor.token, { patient_id: patient.id });
check("verified doctor WITHOUT the patient's consent refused (403 no_consent)", r.status === 403 && r.body?.error === "no_consent", JSON.stringify(r.body));
r = await fn("get-records", doctor.token, { patient_id: patient.id });
check("doctor without a grant still refused", r.status === 403 && r.body?.error === "no_consent", JSON.stringify(r.body));

// the patient shows a QR code, the doctor scans it
r = await fn("create-consent-qr", patient.token, {});
check("patient creates a 24-hour QR consent", r.status === 200 && typeof r.body?.token === "string", JSON.stringify(r.body));
r = await fn("redeem-consent-qr", doctor.token, { token: r.body?.token });
check("doctor redeems the QR", r.status === 200 && r.body?.patient_id === patient.id, JSON.stringify(r.body));

r = await fn("get-records", doctor.token, { patient_id: patient.id });
check("doctor WITH consent sees the record", r.status === 200 && r.body.viewer === "doctor" && r.body.medications.length === 1, JSON.stringify(r.body).slice(0, 200));
let views = await adminSelect("audit_log", `actor_id=eq.${doctor.id}&patient_id=eq.${patient.id}&action=eq.view_records&select=id`);
check("the doctor's view was written to the audit log", views.length === 1, JSON.stringify(views));
r = await fn("get-records", doctor.token, { patient_id: other.id });
check("doctor cannot see a patient without consent", r.status === 403, `${r.status}`);
r = await fn("get-report-file", doctor.token, { report_id: visitId });
check("doctor with consent: visit has no file -> 409 (not 403)", r.status === 409, `${r.status}`);
r = await fn("check-duplicates", doctor.token, { planned_tests: ["HbA1c"], patient_id: patient.id });
check("doctor with consent can run the duplicate check", r.status === 200, `${r.status} ${JSON.stringify(r.body)}`);
const actions = (await adminSelect("audit_log", `actor_id=eq.${doctor.id}&select=action&order=at`)).map((a) => a.action).join(",");
check("both doctor views are in the audit log", /view_records/.test(actions) && /check_duplicates/.test(actions), actions);

finish();
