// Local test: doctor visit log and monthly report (doctor-visits + the access_grants trigger). Synthetic users only.
// Run from backend/:   node tests/doctor-visits.test.mjs
import { execSync } from "node:child_process";
import { API, SERVICE, check, finish, fn, makeUser } from "./helpers.mjs";

const psql = (sql) => execSync(`docker exec -i supabase_db_medtrail psql -U postgres -d postgres -v ON_ERROR_STOP=1 -q -t -A`,
  { input: sql, encoding: "utf8", stdio: ["pipe", "pipe", "pipe"] }).trim();
const india = (d = new Date()) => new Date(d.getTime() + 5.5 * 3600e3).toISOString().slice(0, 10);
const today = india();
const month = today.slice(0, 7);
const visits = (u, body = {}) => fn("doctor-visits", u.token, { action: "month", ...body });

const p1 = await makeUser("patient");
const p2 = await makeUser("patient");
const doctor = await makeUser("doctor");
const doctor2 = await makeUser("doctor");
const unverified = await makeUser("doctor");
await fn("update-profile", p1.token, { age: 57, sex: "female" });
await fn("update-profile", p2.token, { age: 12, sex: "male" });
psql(`select public.verify_doctor('${doctor.id}'); select public.verify_doctor('${doctor2.id}');`);
const scan = async (patient, doc) => {
  const qr = await fn("create-consent-qr", patient.token, {});
  return fn("redeem-consent-qr", doc.token, { token: qr.body?.token });
};

// ---------- access rules
let r = await visits(unverified);
check("unverified doctor refused (403 not_verified)", r.status === 403 && r.body?.error === "not_verified");
r = await fn("doctor-visits", p1.token, { action: "month" });
check("a patient cannot use doctor-visits (403)", r.status === 403);
r = await visits(doctor);
check("new doctor: empty month, 12-month trend", r.status === 200 && r.body.month === month && r.body.visits.length === 0 &&
  r.body.trend.length === 12 && r.body.trend[11].month === month, JSON.stringify(r.body));
r = await visits(doctor, { month: "2026-13" });
check("bad month refused (400)", r.status === 400);
r = await fn("doctor-visits", doctor.token, { action: "dance" });
check("unknown action refused (400)", r.status === 400);

// ---------- MedTrail visits are recorded automatically
r = await scan(p1, doctor);
check("doctor scans patient 1's QR", r.status === 200);
r = await visits(doctor);
let v = r.body?.visits?.[0];
check("the scan created one visit (QR, age 57, female, new patient)", r.body?.visits?.length === 1 && v.source === "qr" &&
  v.age_at_visit === 57 && v.age_group === "41-60" && v.sex === "female" && v.visit_number === 1 && v.visit_date === today, JSON.stringify(r.body?.visits));
check("the patient code looks like MT-xxxxxx", /^MT-[0-9a-f]{6}$/.test(v?.patient_code ?? ""), v?.patient_code);
check("no patient id, email or health data in the answer", !JSON.stringify(r.body).includes(p1.id) && !JSON.stringify(r.body).includes(p1.email) &&
  !("patient_id" in (v ?? {})));
const code1 = v?.patient_code;

r = await scan(p1, doctor);
r = await visits(doctor);
check("a second scan the same day is the same visit", r.body?.visits?.length === 1, JSON.stringify(r.body?.visits));

await scan(p1, doctor2);
r = await visits(doctor2);
check("another doctor gets a different code for the same patient", r.body?.visits?.length === 1 && r.body.visits[0].patient_code !== code1,
  `${r.body?.visits?.[0]?.patient_code} vs ${code1}`);

// an earlier visit (3 days ago) makes today's visit the 2nd
psql(`insert into public.doctor_visits (doctor_id, patient_id, visit_date, source, age_at_visit, age_group, sex)
      values ('${doctor.id}', '${p1.id}', (now() at time zone 'Asia/Kolkata')::date - 40, 'qr', 57, '41-60', 'female');`);
r = await visits(doctor);
v = r.body?.visits?.find((x) => x.visit_date === today && x.patient_code === code1);
check("returning patient: today's visit is visit number 2", v?.visit_number === 2, JSON.stringify(r.body?.visits));

// age is kept as on the visit day
await fn("update-profile", p1.token, { age: 58 });
r = await visits(doctor);
check("a later profile change does not change a past visit's age", r.body?.visits?.find((x) => x.patient_code === code1)?.age_at_visit === 57);

// note written that day
await fn("add-doctor-note", doctor.token, { patient_id: p1.id, note: "Synthetic note." });
r = await visits(doctor);
check("note_written is true for the visit with a note", r.body?.visits?.find((x) => x.visit_date === today && x.patient_code === code1)?.note_written === true);

// ---------- walk-ins
r = await fn("doctor-visits", doctor.token, { action: "add_walk_in", age_group: "18-40", sex: "male" });
const walkId = r.body?.id;
check("walk-in counted", r.status === 200 && Number.isInteger(walkId), JSON.stringify(r.body));
r = await fn("doctor-visits", doctor.token, { action: "add_walk_in" });
check("walk-in without age or sex is fine", r.status === 200);
r = await fn("doctor-visits", doctor.token, { action: "add_walk_in", age_group: "20-30" });
check("bad age group refused (400 invalid_age_group)", r.status === 400 && r.body?.error === "invalid_age_group");
r = await fn("doctor-visits", doctor.token, { action: "add_walk_in", sex: "x" });
check("bad sex refused (400 invalid_sex)", r.status === 400 && r.body?.error === "invalid_sex");
r = await fn("doctor-visits", doctor.token, { action: "add_walk_in", visit_date: "2099-01-01" });
check("future date refused (400 invalid_date)", r.status === 400 && r.body?.error === "invalid_date");
r = await fn("doctor-visits", doctor.token, { action: "add_walk_in", name: "Ramesh", phone: "9876543210" });
check("extra fields like a name are ignored", r.status === 200);
const stored = psql(`select count(*) from public.doctor_visits where doctor_id = '${doctor.id}' and source = 'walk_in' and patient_id is null and age_at_visit is null;`);
check("walk-ins are stored without any patient link", stored === "3", stored);
r = await fn("doctor-visits", unverified.token, { action: "add_walk_in" });
check("unverified doctor cannot add walk-ins (403)", r.status === 403);

// ---------- month summary
r = await visits(doctor);
const s = r.body?.summary;
check("summary counts: 4 total = 1 MedTrail (QR) + 3 walk-in, 0 new / 1 returning", s?.total === 4 && s.medtrail === 1 && s.qr === 1 &&
  s.emergency === 0 && s.walk_in === 3 && s.new_patients === 0 && s.returning === 1 && s.notes_written === 1, JSON.stringify(s));
check("age groups and sex add up", s && Object.values(s.by_age_group).reduce((a, b) => a + b, 0) === 4 && s.by_age_group["41-60"] === 1 &&
  s.by_age_group["18-40"] === 1 && s.by_sex.female === 1 && s.by_sex.male === 1 && s.by_sex.unknown === 2, JSON.stringify(s));
const cur = r.body?.trend?.find((t) => t.month === month);
check("trend for this month matches (1 MedTrail + 3 walk-in)", cur?.medtrail === 1 && cur.walk_in === 3 && cur.total === 4, JSON.stringify(cur));
check("walk-ins added today are removable, MedTrail visits are not", r.body.visits.filter((x) => x.source === "walk_in").every((x) => x.removable) &&
  r.body.visits.filter((x) => x.source !== "walk_in").every((x) => !x.removable));

// ---------- remove a walk-in
r = await fn("doctor-visits", doctor2.token, { action: "remove_walk_in", id: walkId });
check("another doctor cannot remove my walk-in (404)", r.status === 404 && r.body?.error === "walk_in_not_found");
const medId = Number(psql(`select id from public.doctor_visits where doctor_id = '${doctor.id}' and source = 'qr' limit 1;`));
r = await fn("doctor-visits", doctor.token, { action: "remove_walk_in", id: medId });
check("a MedTrail visit cannot be removed (404)", r.status === 404);
r = await fn("doctor-visits", doctor.token, { action: "remove_walk_in", id: walkId });
check("doctor removes own walk-in", r.status === 200 && r.body.removed === true);
psql(`update public.doctor_visits set created_at = now() - interval '2 days' where doctor_id = '${doctor.id}' and source = 'walk_in';`);
const oldId = Number(psql(`select id from public.doctor_visits where doctor_id = '${doctor.id}' and source = 'walk_in' limit 1;`));
r = await fn("doctor-visits", doctor.token, { action: "remove_walk_in", id: oldId });
check("a walk-in older than 24 hours cannot be removed (404)", r.status === 404);

// ---------- emergency access is recorded when approved
psql(`update public.patients set emergency_profile_on = true where id = '${p2.id}';`);
const nominee = await makeUser("patient");
await fn("manage-nominees", p2.token, { action: "add", email: nominee.email });
psql(`update public.nominees set verified = true, verified_at = now() where patient_id = '${p2.id}';`);
r = await fn("request-break-glass", doctor.token, { patient_id: p2.id, reason: "Synthetic emergency test" });
check("emergency request sent", r.status === 200, JSON.stringify(r.body));
r = await visits(doctor);
check("a waiting emergency request is not a visit", !r.body.visits.some((x) => x.source === "break_glass"));
const reqId = psql(`select id from public.access_grants where patient_id = '${p2.id}' and source = 'break_glass' limit 1;`);
psql(`update public.access_grants set approved_at = now(), expires_at = now() + interval '4 hours' where id = '${reqId}';`);
r = await visits(doctor);
v = r.body.visits.find((x) => x.source === "break_glass");
check("approved emergency access is a visit (age group 0-17, male)", v?.age_group === "0-17" && v.sex === "male" && v.visit_number === 1, JSON.stringify(v));

// ---------- patient deletes their account: the count stays, the code goes
const del = await fetch(`${API}/auth/v1/admin/users/${p2.id}`, {
  method: "DELETE", headers: { apikey: SERVICE, Authorization: `Bearer ${SERVICE}` },
});
r = await visits(doctor);
v = r.body?.visits?.find((x) => x.source === "break_glass");
check("deleted patient: the visit stays without a code", del.ok && v && v.patient_code === null && v.visit_number === null && v.age_group === "0-17",
  `${del.status} ${JSON.stringify(v)}`);

finish();
