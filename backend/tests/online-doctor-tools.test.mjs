// LIVE test of the doctor tools on the online project (doctor-profile, admin-doctors, doctor-dashboard,
// add-doctor-note, get-records notes/last_visit, doctor-visits, symptoms, follow-ups, reminders dry run, doctor upload). Creates 3 SYNTHETIC accounts (@example.test, no email is
// sent) and deletes them at the end, together with their admins row, grants, notes and audit rows.
// Run from backend/:   node tests/online-doctor-tools.test.mjs
import { execSync } from "node:child_process";
import { randomBytes } from "node:crypto";

const REF = "kmotcjgskbwdovseyzcz";
const API = `https://${REF}.supabase.co`;
const keys = JSON.parse(execSync(`npx supabase projects api-keys --project-ref ${REF} -o json`, { encoding: "utf8", stdio: ["ignore", "pipe", "ignore"] }));
const ANON = keys.find((k) => k.name === "anon").api_key;
const SERVICE = keys.find((k) => k.name === "service_role").api_key;
const admin = { apikey: SERVICE, Authorization: `Bearer ${SERVICE}`, "Content-Type": "application/json" };

let passed = 0, failed = 0;
const check = (name, ok, detail = "") => {
  console.log(`${ok ? "PASS" : "FAIL"}  ${name}${ok ? "" : "  -> " + String(detail).slice(0, 300)}`);
  ok ? passed++ : failed++;
};
async function makeUser(role) {
  const email = `syn-${role}-${Date.now()}-${randomBytes(3).toString("hex")}@example.test`;
  const password = randomBytes(16).toString("hex");
  const meta = role === "doctor" ? { role: "doctor", registration_number: `SYN-${Date.now()}` } : {};
  let r = await fetch(`${API}/auth/v1/admin/users`, { method: "POST", headers: admin, body: JSON.stringify({ email, password, email_confirm: true, user_metadata: meta }) });
  if (!r.ok) throw new Error(`create user ${r.status}`);
  r = await fetch(`${API}/auth/v1/token?grant_type=password`, { method: "POST", headers: { apikey: ANON, "Content-Type": "application/json" }, body: JSON.stringify({ email, password }) });
  const s = await r.json();
  return { token: s.access_token, id: s.user.id, email };
}
async function fn(name, token, body) {
  const r = await fetch(`${API}/functions/v1/${name}`, { method: "POST",
    headers: { "Content-Type": "application/json", apikey: ANON, ...(token ? { Authorization: `Bearer ${token}` } : {}) }, body: JSON.stringify(body) });
  let json = null;
  try { json = await r.json(); } catch { /* empty */ }
  return { status: r.status, body: json };
}

const users = [];
try {
  const patient = await makeUser("patient"); users.push(patient);
  const doctor = await makeUser("doctor"); users.push(doctor);
  const boss = await makeUser("patient"); users.push(boss);
  const ins = await fetch(`${API}/rest/v1/admins`, { method: "POST", headers: { ...admin, Prefer: "return=minimal" }, body: JSON.stringify({ user_id: boss.id }) });
  check("test admin added", ins.ok, ins.status);

  let r = await fn("load-demo-data", patient.token, {});
  check("synthetic demo history loaded", r.status === 200 && r.body?.reports === 12, JSON.stringify(r.body));

  r = await fn("doctor-profile", doctor.token, { display_name: "Test Doctor", registration_number: `SYN ${Date.now() % 1e6}`, council: "Karnataka Medical Council", hospital: "Synthetic Hospital" });
  check("doctor saves profile", r.status === 200 && r.body.profile.verified === false, JSON.stringify(r.body));
  r = await fn("admin-doctors", patient.token, { action: "status" });
  check("normal patient is not admin", r.status === 200 && r.body.is_admin === false);
  r = await fn("admin-doctors", patient.token, { action: "list" });
  check("normal patient cannot list doctors (403)", r.status === 403);
  r = await fn("doctor-dashboard", doctor.token, {});
  check("unverified doctor: no patient data", r.status === 200 && r.body.verified === false && r.body.patients.length === 0);
  r = await fn("admin-doctors", boss.token, { action: "verify", doctor_id: doctor.id });
  check("admin verifies the doctor", r.status === 200 && r.body.verified === true, JSON.stringify(r.body));

  const qr = await fn("create-consent-qr", patient.token, {});
  r = await fn("redeem-consent-qr", doctor.token, { token: qr.body?.token });
  check("doctor scans the QR", r.status === 200 && r.body?.patient_id === patient.id, JSON.stringify(r.body));
  r = await fn("doctor-dashboard", doctor.token, {});
  const card = r.body?.patients?.[0];
  check("dashboard shows the patient (12 reports, first visit, outside-range count)", r.status === 200 && card?.patient_id === patient.id &&
    card.reports === 12 && card.new_reports_since_last_visit === null && Number.isInteger(card.outside_range), JSON.stringify(card));
  r = await fn("get-records", doctor.token, { patient_id: patient.id });
  check("doctor record has notes list and last_visit", r.status === 200 && Array.isArray(r.body.doctor_notes) && r.body.last_visit === null);
  r = await fn("add-doctor-note", doctor.token, { patient_id: patient.id, note: "Synthetic test note." });
  check("doctor adds a note", r.status === 200 && r.body?.id, JSON.stringify(r.body));
  r = await fn("get-records", patient.token, {});
  check("patient sees the note with the doctor's name", r.body?.doctor_notes?.[0]?.doctor_name === "Test Doctor" && r.body.doctor_notes[0].note === "Synthetic test note.",
    JSON.stringify(r.body?.doctor_notes));
  r = await fn("list-grants", patient.token, {});
  check("patient's access list shows the doctor's name", r.body?.grants?.some((g) => g.doctor_name === "Test Doctor"));
  r = await fn("doctor-visits", doctor.token, { action: "month" });
  const visit = r.body?.visits?.[0];
  check("the QR scan is in the doctor's visit log (no name, note written)", r.status === 200 && r.body.visits.length === 1 && visit.source === "qr" &&
    /^MT-[0-9a-f]{6}$/.test(visit.patient_code) && visit.note_written === true && !JSON.stringify(r.body).includes(patient.id), JSON.stringify(r.body?.visits));
  r = await fn("doctor-visits", doctor.token, { action: "add_walk_in", age_group: "18-40", sex: "male" });
  check("walk-in counted", r.status === 200 && Number.isInteger(r.body?.id), JSON.stringify(r.body));
  r = await fn("doctor-visits", doctor.token, { action: "month" });
  check("month summary: 2 visits (1 MedTrail + 1 walk-in), 12-month trend", r.body?.summary?.total === 2 && r.body.summary.medtrail === 1 &&
    r.body.summary.walk_in === 1 && r.body.trend?.length === 12, JSON.stringify(r.body?.summary));
  // symptom diary, follow-ups, reminders (dry run), doctor upload
  r = await fn("manage-symptoms", patient.token, { action: "add", symptom: "fever", triage: "self_care", temperature_c: 38.2, severity: 5 });
  check("patient saves a fever entry", r.status === 200 && r.body?.entry?.temperature_c == 38.2, JSON.stringify(r.body));
  r = await fn("manage-symptoms", patient.token, { action: "add", symptom: "headache", triage: "self_care", flags: ["sudden_severe"] });
  check("a warning sign cannot be saved as self-care (400)", r.status === 400);
  r = await fn("manage-symptoms", doctor.token, { action: "list", patient_id: patient.id });
  check("doctor with consent reads the symptom diary", r.status === 200 && r.body.entries.length === 1);
  r = await fn("manage-follow-ups", doctor.token, { action: "add", patient_id: patient.id, days: 1, reason: "Synthetic review" });
  check("doctor sets a follow-up for tomorrow", r.status === 200 && r.body?.follow_up?.set_by === "doctor", JSON.stringify(r.body));
  r = await fn("get-records", patient.token, {});
  check("patient's record has the diary and the follow-up", r.body?.symptom_entries?.length === 1 && r.body?.follow_ups?.[0]?.doctor_name === "Test Doctor");
  const cronKey = (await (await fetch(`${API}/rest/v1/app_settings?name=eq.reminder_cron_key&select=value`, { headers: admin })).json())[0]?.value;
  const rem = async (key, body) => { const x = await fetch(`${API}/functions/v1/send-reminders`, { method: "POST",
    headers: { "Content-Type": "application/json", ...(key ? { "x-cron-key": key } : {}) }, body: JSON.stringify(body) }); return { status: x.status, body: await x.json().catch(() => null) }; };
  r = await rem(null, {});
  check("send-reminders refuses calls without the scheduler key (401)", r.status === 401);
  r = await rem(cronKey, { dry_run: true });
  check("scheduler key works; dry run finds the follow-up due tomorrow", r.status === 200 && r.body.due_tomorrow >= 1 && r.body.sent === 0, JSON.stringify(r.body));
  r = await fn("create-upload", doctor.token, { content_type: "application/pdf", patient_id: patient.id });
  check("doctor with consent can start an upload for the patient", r.status === 200 && r.body?.file_path?.startsWith(patient.id), JSON.stringify(r.body));
  if (r.body?.report_id) await fetch(`${API}/rest/v1/reports?report_id=eq.${r.body.report_id}`, { method: "DELETE", headers: admin });
  // My data: download, then a throwaway patient deletes their own account
  r = await fn("my-data", patient.token, { action: "export" });
  check("patient downloads their data (reports, notes, symptoms, follow-ups)", r.status === 200 && r.body.account?.id === patient.id &&
    r.body.data?.reports?.length >= 12 && r.body.data?.doctor_notes?.length === 1 && r.body.data?.symptom_entries?.length === 1, JSON.stringify(r.body).slice(0, 200));
  const gone = await makeUser("patient");
  await fn("load-demo-data", gone.token, {});
  r = await fn("my-data", gone.token, { action: "delete" });
  check("delete without typing DELETE is refused (400)", r.status === 400);
  r = await fn("my-data", gone.token, { action: "delete", confirm: "DELETE" });
  const still = await (await fetch(`${API}/rest/v1/reports?patient_id=eq.${gone.id}&select=report_id`, { headers: admin })).json();
  const acct = await fetch(`${API}/auth/v1/admin/users/${gone.id}`, { headers: admin });
  check("throwaway patient deletes the account: login and all reports gone", r.status === 200 && r.body.deleted === true && still.length === 0 && acct.status === 404,
    `${r.status} ${still.length} ${acct.status}`);
  r = await fn("admin-doctors", boss.token, { action: "unverify", doctor_id: doctor.id });
  r = await fn("get-records", doctor.token, { patient_id: patient.id });
  check("after withdrawal the doctor is refused (403 not_verified)", r.status === 403 && r.body?.error === "not_verified");
} catch (err) {
  check("no unexpected error", false, err.message);
} finally {
  // doctor first (notes keep the text, doctor_id becomes NULL), then the patients (cascade removes notes and logs)
  for (const u of [...users].sort((a, b) => (a.email.includes("doctor") ? -1 : 1) - (b.email.includes("doctor") ? -1 : 1))) {
    const d = await fetch(`${API}/auth/v1/admin/users/${u.id}`, { method: "DELETE", headers: admin });
    check(`synthetic account deleted (${u.email.split("-")[1]})`, d.ok, d.status);
  }
  console.log(`\n${passed} passed, ${failed} failed`);
  process.exit(failed ? 1 : 0);
}
