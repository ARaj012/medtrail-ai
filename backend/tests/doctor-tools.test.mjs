// Local test: doctor tools (doctor-profile, admin-doctors, doctor-dashboard, add-doctor-note,
// get-records doctor_notes + last_visit, list-grants doctor_name). Synthetic users only.
// Run from backend/:   node tests/doctor-tools.test.mjs   (needs MEDTRAIL_DEMO_DATA=true in supabase/functions/.env)
import { execSync } from "node:child_process";
import { API, SERVICE, adminSelect, check, finish, fn, makeUser } from "./helpers.mjs";

const psql = (sql) => execSync(`docker exec -i supabase_db_medtrail psql -U postgres -d postgres -v ON_ERROR_STOP=1 -q -t -A`,
  { input: sql, encoding: "utf8", stdio: ["pipe", "pipe", "pipe"] });
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

const patient = await makeUser("patient");
const other = await makeUser("patient");      // never shares anything
const child = await makeUser("patient");      // family member of `patient`
const admin = await makeUser("patient");      // will be put in public.admins
const doctor = await makeUser("doctor");
const doctor2 = await makeUser("doctor");     // stays unverified / incomplete
const adminDoctor = await makeUser("doctor"); // a doctor who is also an admin (self-verify test)
psql(`insert into public.admins (user_id) values ('${admin.id}'), ('${adminDoctor.id}');`);

let r = await fn("load-demo-data", patient.token, {});
check("synthetic demo history loaded for the patient", r.status === 200 && r.body?.reports === 12, JSON.stringify(r.body));

// ---------- doctor-profile
r = await fn("doctor-profile", doctor.token, {});
check("doctor reads own profile (unverified, sign-up registration number)", r.status === 200 && r.body.profile.verified === false &&
  /^SYN-/.test(r.body.profile.registration_number ?? ""), JSON.stringify(r.body));
r = await fn("doctor-profile", patient.token, {});
check("a patient cannot use doctor-profile (403)", r.status === 403);
const good = { display_name: "Asha  Rao", registration_number: `kmc ${Date.now() % 1e6}`, council: "Karnataka Medical Council", hospital: "Demo Hospital" };
r = await fn("doctor-profile", doctor.token, { ...good, display_name: "A" });
check("too short name refused (400 invalid_name)", r.status === 400 && r.body?.error === "invalid_name", JSON.stringify(r.body));
r = await fn("doctor-profile", doctor.token, { ...good, registration_number: "@@@" });
check("bad registration number refused (400 invalid_registration)", r.status === 400 && r.body?.error === "invalid_registration");
r = await fn("doctor-profile", doctor.token, { ...good, council: "" });
check("missing council refused (400 invalid_council)", r.status === 400 && r.body?.error === "invalid_council");
r = await fn("doctor-profile", doctor.token, { display_name: "Asha Rao" });
check("partial body refused (400)", r.status === 400);
r = await fn("doctor-profile", doctor.token, good);
check("valid details saved (spaces tidied, number upper-case)", r.status === 200 && r.body.profile.display_name === "Asha Rao" &&
  r.body.profile.registration_number === good.registration_number.toUpperCase() && r.body.verification_reset === false, JSON.stringify(r.body));
r = await fn("doctor-profile", doctor2.token, { ...good, display_name: "Other Doc" });
check("same registration number on another account refused (409 registration_taken)", r.status === 409 && r.body?.error === "registration_taken", JSON.stringify(r.body));

// ---------- admin-doctors
r = await fn("admin-doctors", patient.token, { action: "status" });
check("normal patient: is_admin false", r.status === 200 && r.body.is_admin === false);
r = await fn("admin-doctors", admin.token, { action: "status" });
check("admin: is_admin true", r.status === 200 && r.body.is_admin === true);
r = await fn("admin-doctors", patient.token, { action: "list" });
check("non-admin cannot list doctors (403 not_admin)", r.status === 403 && r.body?.error === "not_admin");
r = await fn("admin-doctors", doctor.token, { action: "verify", doctor_id: doctor.id });
check("a doctor who is not admin cannot verify (403 not_admin)", r.status === 403 && r.body?.error === "not_admin");
r = await fn("admin-doctors", admin.token, { action: "list" });
const listed = r.body?.doctors?.find((d) => d.id === doctor.id);
check("admin list shows the doctor's details and email", r.status === 200 && listed?.display_name === "Asha Rao" &&
  listed.email === doctor.email && listed.council === good.council && listed.verified === false, JSON.stringify(listed));
r = await fn("admin-doctors", admin.token, { action: "verify", doctor_id: doctor2.id });
check("incomplete profile cannot be verified (409 profile_incomplete)", r.status === 409 && r.body?.error === "profile_incomplete", JSON.stringify(r.body));
r = await fn("admin-doctors", adminDoctor.token, { action: "verify", doctor_id: adminDoctor.id });
check("an admin cannot verify themself (403 self_verify)", r.status === 403 && r.body?.error === "self_verify", JSON.stringify(r.body));
r = await fn("admin-doctors", admin.token, { action: "verify", doctor_id: "nope" });
check("bad doctor_id refused (400)", r.status === 400);
r = await fn("admin-doctors", admin.token, { action: "verify", doctor_id: "00000000-0000-4000-8000-000000000000" });
check("unknown doctor (404 doctor_not_found)", r.status === 404 && r.body?.error === "doctor_not_found");
r = await fn("admin-doctors", admin.token, { action: "dance" });
check("unknown action refused (400)", r.status === 400);
r = await fn("admin-doctors", admin.token, { action: "verify", doctor_id: doctor.id });
check("admin verifies the doctor", r.status === 200 && r.body.verified === true, JSON.stringify(r.body));
let audit = await adminSelect("audit_log", `action=eq.doctor_verified&actor_id=eq.${admin.id}&select=detail`);
check("verification is in the audit log with the admin as actor", audit.some((a) => a.detail?.doctor_id === doctor.id), JSON.stringify(audit));

// hospital change keeps the verification; identity change removes it
r = await fn("doctor-profile", doctor.token, { ...good, hospital: "New Clinic" });
check("changing only the hospital keeps the verification", r.status === 200 && r.body.profile.verified === true && r.body.verification_reset === false);
r = await fn("doctor-profile", doctor.token, { ...good, hospital: "New Clinic", registration_number: `${good.registration_number}9` });
check("changing the registration number removes the verification", r.status === 200 && r.body.verification_reset === true && r.body.profile.verified === false, JSON.stringify(r.body));
audit = await adminSelect("audit_log", `action=eq.doctor_verification_reset&actor_id=eq.${doctor.id}&select=id`);
check("the reset is in the audit log", audit.length === 1);
r = await fn("admin-doctors", admin.token, { action: "verify", doctor_id: doctor.id });
check("admin verifies the new details", r.status === 200 && r.body.verified === true);

// ---------- dashboard
r = await fn("doctor-dashboard", doctor2.token, {});
check("unverified doctor: dashboard has no patient data", r.status === 200 && r.body.verified === false && r.body.patients.length === 0, JSON.stringify(r.body));
r = await fn("doctor-dashboard", patient.token, {});
check("a patient cannot open the doctor dashboard (403)", r.status === 403);
r = await fn("doctor-dashboard", doctor.token, {});
check("verified doctor without consent: no patients", r.status === 200 && r.body.verified === true && r.body.patients.length === 0, JSON.stringify(r.body));

const qr = await fn("create-consent-qr", patient.token, {});
r = await fn("redeem-consent-qr", doctor.token, { token: qr.body?.token });
check("doctor scans the patient's QR", r.status === 200 && r.body?.patient_id === patient.id, JSON.stringify(r.body));

r = await fn("doctor-dashboard", doctor.token, {});
const card = r.body?.patients?.[0];
const latestByTest = new Map();
for (const t of await adminSelect("test_results", `patient_id=eq.${patient.id}&select=test_name,value,ref_low,ref_high,test_date`)) {
  const cur = latestByTest.get(t.test_name);
  if (!cur || t.test_date > cur.test_date) latestByTest.set(t.test_name, t);
}
const expectOutside = [...latestByTest.values()].filter((t) => (t.ref_low != null && t.value < t.ref_low) || (t.ref_high != null && t.value > t.ref_high)).length;
check("dashboard lists the patient once (QR, 12 reports, first visit)", r.status === 200 && r.body.patients.length === 1 && card.patient_id === patient.id &&
  card.source === "qr" && card.reports === 12 && card.new_reports_since_last_visit === null && card.last_visit === null, JSON.stringify(card));
check("outside-range count matches the printed ranges", card?.outside_range === expectOutside && card.latest_values === latestByTest.size,
  `${card?.outside_range}/${card?.latest_values} vs ${expectOutside}/${latestByTest.size}`);
check("dashboard does not list a patient without consent", !r.body.patients.some((p) => p.patient_id === other.id));
audit = await adminSelect("audit_log", `action=eq.dashboard_summary&actor_id=eq.${doctor.id}&patient_id=eq.${patient.id}&select=id`);
check("dashboard summary is in the patient's access log", audit.length >= 1);

// ---------- notes
r = await fn("get-records", doctor.token, { patient_id: patient.id });
check("doctor record: first visit (last_visit null), no notes yet", r.status === 200 && r.body.last_visit === null &&
  Array.isArray(r.body.doctor_notes) && r.body.doctor_notes.length === 0, JSON.stringify({ lv: r.body?.last_visit, n: r.body?.doctor_notes }));
r = await fn("add-doctor-note", doctor.token, { patient_id: patient.id, note: "  Continue BP medicine. Repeat HbA1c after 3 months.  " });
const noteId = r.body?.id;
check("doctor adds a note", r.status === 200 && noteId && r.body.created_at, JSON.stringify(r.body));
r = await fn("add-doctor-note", doctor.token, { patient_id: patient.id, note: "x".repeat(1001) });
check("1001-character note refused (400 invalid_note)", r.status === 400 && r.body?.error === "invalid_note");
r = await fn("add-doctor-note", doctor.token, { patient_id: patient.id, note: "   " });
check("empty note refused (400 invalid_note)", r.status === 400 && r.body?.error === "invalid_note");
r = await fn("add-doctor-note", doctor.token, { patient_id: other.id, note: "hello" });
check("note without consent refused (403 no_consent)", r.status === 403 && r.body?.error === "no_consent", JSON.stringify(r.body));
r = await fn("add-doctor-note", doctor2.token, { patient_id: patient.id, note: "hello" });
check("unverified doctor cannot add a note (403 not_verified)", r.status === 403 && r.body?.error === "not_verified");
r = await fn("add-doctor-note", patient.token, { patient_id: patient.id, note: "hello" });
check("a patient cannot add a doctor note (403)", r.status === 403);
r = await fn("add-doctor-note", doctor.token, { patient_id: "x", note: "hello" });
check("bad patient_id refused (400)", r.status === 400);

r = await fn("get-records", patient.token, {});
const pn = r.body?.doctor_notes?.[0];
check("patient sees the note with the doctor's name, number and hospital", r.status === 200 && r.body.doctor_notes.length === 1 &&
  pn.note === "Continue BP medicine. Repeat HbA1c after 3 months." && pn.doctor_name === "Asha Rao" && pn.doctor_hospital === "New Clinic" &&
  pn.mine === false, JSON.stringify(pn));
check("the doctor's email and id are not in the patient's note", !JSON.stringify(r.body.doctor_notes).includes(doctor.email) &&
  !JSON.stringify(r.body.doctor_notes).includes(doctor.id));
check("patient's get-records has no last_visit field", !("last_visit" in r.body));
r = await fn("get-records", doctor.token, { patient_id: patient.id });
check("doctor sees own note marked as theirs", r.body?.doctor_notes?.[0]?.mine === true);
audit = await adminSelect("audit_log", `action=eq.note_added&actor_id=eq.${doctor.id}&patient_id=eq.${patient.id}&select=detail`);
check("the note is in the patient's access log", audit.length === 1 && audit[0].detail?.note_id === noteId, JSON.stringify(audit));

let blocked = false;
try { psql(`update public.doctor_notes set note = 'changed' where id = ${noteId};`); } catch { blocked = true; }
check("notes are append-only (an UPDATE is refused even for the database owner)", blocked);
const [still] = await adminSelect("doctor_notes", `id=eq.${noteId}&select=note`);
check("the note text is unchanged", still?.note === "Continue BP medicine. Repeat HbA1c after 3 months.");
const del = await fetch(`${API}/rest/v1/doctor_notes?id=eq.${noteId}`, {
  method: "DELETE", headers: { apikey: SERVICE, Authorization: `Bearer ${SERVICE}`, Prefer: "return=representation" },
});
const [stillThere] = await adminSelect("doctor_notes", `id=eq.${noteId}&select=id`);
check("the service role cannot delete a note", del.status >= 400 && stillThere?.id === noteId, `${del.status}`);

// family member: sees the record but not the doctor's notes
await fn("manage-family", patient.token, { action: "invite", email: child.email, can_upload: false });
const inv = (await fn("manage-family", child.token, { action: "list" })).body?.shared_with_me?.[0];
await fn("manage-family", child.token, { action: "accept", link_id: inv?.id, label: "Papa" });
r = await fn("get-records", child.token, { patient_id: patient.id });
check("family member's view has no doctor notes", r.status === 200 && r.body.viewer === "family" && r.body.doctor_notes.length === 0, JSON.stringify(r.body?.doctor_notes));

// ---------- list-grants shows the doctor's name to the patient
r = await fn("list-grants", patient.token, {});
const grant = r.body?.grants?.find((g) => g.doctor_id === doctor.id);
check("patient's access list shows the doctor's name", grant?.doctor_name === "Asha Rao", JSON.stringify(grant));

// ---------- second visit: last_visit and "new since last visit"
await fn("revoke-grant", patient.token, { grant_id: grant.id });
await sleep(1100);
const qr2 = await fn("create-consent-qr", patient.token, {});
r = await fn("redeem-consent-qr", doctor.token, { token: qr2.body?.token });
check("second visit: doctor scans a new QR", r.status === 200);
r = await fn("get-records", doctor.token, { patient_id: patient.id });
check("second visit: last_visit is the previous visit", r.status === 200 && typeof r.body.last_visit === "string" &&
  Date.parse(r.body.last_visit) < Date.now(), JSON.stringify(r.body?.last_visit));
r = await fn("doctor-dashboard", doctor.token, {});
check("dashboard: 0 new reports since the last visit", r.body?.patients?.[0]?.new_reports_since_last_visit === 0 &&
  r.body.patients[0].notes === 1, JSON.stringify(r.body?.patients?.[0]));

// ---------- withdrawing verification closes access at once
r = await fn("admin-doctors", admin.token, { action: "unverify", doctor_id: doctor.id });
check("admin withdraws the verification", r.status === 200 && r.body.verified === false);
r = await fn("get-records", doctor.token, { patient_id: patient.id });
check("withdrawn doctor cannot open the record (403 not_verified)", r.status === 403 && r.body?.error === "not_verified");
r = await fn("add-doctor-note", doctor.token, { patient_id: patient.id, note: "after withdrawal" });
check("withdrawn doctor cannot add a note (403 not_verified)", r.status === 403 && r.body?.error === "not_verified");

finish();
