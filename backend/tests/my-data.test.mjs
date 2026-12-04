// Local test: "Download my data" and "Delete my account" (my-data). Synthetic users only.
// Run from backend/:   node tests/my-data.test.mjs   (needs MEDTRAIL_DEMO_DATA=true in supabase/functions/.env)
import { execSync } from "node:child_process";
import { API, ANON, SERVICE, adminSelect, check, finish, fn, makeUser, uploadPdf } from "./helpers.mjs";

const psql = (sql) => execSync(`docker exec -i supabase_db_medtrail psql -U postgres -d postgres -v ON_ERROR_STOP=1 -q -t -A`,
  { input: sql, encoding: "utf8", stdio: ["pipe", "pipe", "pipe"] }).trim();
const PNG = Buffer.from("89504e470d0a1a0a0000000d4948445200000001000000010806000000" + "1f15c4890000000d49444154789c6300010000050001" + "0d0a2db40000000049454e44ae426082", "hex");
const count = (table, col, id) => Number(psql(`select count(*) from public.${table} where ${col} = '${id}';`));

const patient = await makeUser("patient");
const bystander = await makeUser("patient");   // must be untouched by the deletion
const child = await makeUser("patient");
const doctor = await makeUser("doctor");
psql(`select public.verify_doctor('${doctor.id}'); update public.doctors set display_name = 'Asha Rao' where id = '${doctor.id}';`);

// ---------- fill the patient's record from every side
await fn("load-demo-data", patient.token, {});
await fn("load-demo-data", bystander.token, {});
const up = await fn("create-upload", patient.token, { content_type: "application/pdf" });
await uploadPdf(up.body.file_path, up.body.upload_token);
const ph = await fn("manage-symptoms", patient.token, { action: "photo_upload", content_type: "image/png" });
await fetch(`${API}/storage/v1/object/upload/sign/symptom-photos/${ph.body.photo_path}?token=${ph.body.upload_token}`,
  { method: "PUT", headers: { apikey: ANON, "Content-Type": "image/png" }, body: PNG });
await fn("manage-symptoms", patient.token, { action: "add", symptom: "cut_wound", triage: "self_care", photo_path: ph.body.photo_path, photo_kind: "injury" });
await fn("manage-nominees", patient.token, { action: "add", email: "nominee@example.test" });
await fn("manage-family", patient.token, { action: "invite", email: child.email, can_upload: false });
const qr = await fn("create-consent-qr", patient.token, {});
await fn("redeem-consent-qr", doctor.token, { token: qr.body.token });
await fn("add-doctor-note", doctor.token, { patient_id: patient.id, note: "Synthetic note for the export test." });
await fn("manage-follow-ups", doctor.token, { action: "add", patient_id: patient.id, days: 7 });

// ---------- export
let r = await fn("my-data", patient.token, { action: "export" });
const ex = r.body;
check("patient downloads their data", r.status === 200 && ex.account?.id === patient.id && ex.account.email === patient.email && ex.account.role === "patient",
  JSON.stringify(r.body).slice(0, 200));
const d = ex?.data ?? {};
check("export has every part of the record", d.profile && d.reports?.length >= 13 && d.test_results?.length >= 49 && d.conditions?.length > 0 &&
  d.symptom_entries?.length === 1 && d.follow_ups?.length === 1 && d.nominees?.length === 1 && d.access_grants?.length >= 1 &&
  d.family_links_shared_by_me?.length === 1 && d.access_log?.length > 0 && d.doctor_notes?.length === 1, Object.keys(d).join(","));
check("doctor notes show the doctor's name, not their id or email",
  d.doctor_notes?.[0]?.doctor_name === "Asha Rao" && !("doctor_id" in (d.doctor_notes?.[0] ?? {})) && !JSON.stringify(d.doctor_notes).includes(doctor.email));
check("QR token hashes are not exported", d.access_grants?.every((g) => !("token_hash" in g)));
check("2 file links (report + photo), valid 1 hour", ex.files?.length === 2 && ex.links_valid_seconds === 3600 && ex.files.every((f) => f.signed_url.startsWith("http")),
  JSON.stringify(ex.files?.map((f) => f.kind)));
check("the export does not contain another patient's data", !JSON.stringify(ex).includes(bystander.id));
const dl = await fetch(ex.files.find((f) => f.kind === "report").signed_url);
check("the report link really downloads the file", dl.ok && (await dl.text()).startsWith("%PDF"));
let audit = await adminSelect("audit_log", `patient_id=eq.${patient.id}&action=eq.data_exported&select=id`);
check("the download is in the patient's access log", audit.length === 1);

r = await fn("my-data", doctor.token, { action: "export" });
check("doctor downloads their data (profile, notes written, visit log with codes only)", r.status === 200 && r.body.data.profile?.display_name === "Asha Rao" &&
  r.body.data.notes_written?.length === 1 && r.body.data.visit_log?.length === 1 && !JSON.stringify(r.body.data.visit_log).includes(patient.id),
  JSON.stringify(r.body).slice(0, 300));
r = await fn("my-data", null, { action: "export" });
check("not logged in -> 401", r.status === 401);
r = await fn("my-data", patient.token, { action: "dance" });
check("unknown action -> 400", r.status === 400);

// ---------- delete
r = await fn("my-data", patient.token, { action: "delete" });
check("delete without confirmation is refused (400 confirm_required)", r.status === 400 && r.body?.error === "confirm_required");
r = await fn("my-data", patient.token, { action: "delete", confirm: "delete" });
check("lower-case 'delete' is not enough (400)", r.status === 400);
check("nothing was deleted by the refused requests", count("reports", "patient_id", patient.id) >= 13);

const files = () => Number(psql(`select count(*) from storage.objects where bucket_id in ('reports', 'symptom-photos') and name like '${patient.id}/%';`));
check("before: the patient has 2 stored files", files() === 2, files());
r = await fn("my-data", patient.token, { action: "delete", confirm: "DELETE" });
check("patient deletes the account", r.status === 200 && r.body.deleted === true && r.body.files_removed === 2, JSON.stringify(r.body));
check("all stored files are gone", files() === 0);
const user = await fetch(`${API}/auth/v1/admin/users/${patient.id}`, { headers: { apikey: SERVICE, Authorization: `Bearer ${SERVICE}` } });
check("the login account is gone", user.status === 404, user.status);
const left = ["patients:id", "reports:patient_id", "test_results:patient_id", "qualitative_results:patient_id", "conditions:patient_id",
  "medications:patient_id", "summaries:patient_id", "symptom_entries:patient_id", "follow_ups:patient_id", "doctor_notes:patient_id",
  "nominees:patient_id", "access_grants:patient_id", "family_links:patient_id", "audit_log:patient_id"]
  .map((tc) => { const [t, c] = tc.split(":"); return [t, count(t, c, patient.id)]; }).filter(([, n]) => n > 0);
check("no row about the patient is left in any table", left.length === 0, JSON.stringify(left));
const visits = Number(psql(`select count(*) from public.doctor_visits where doctor_id = '${doctor.id}' and patient_id is null;`));
check("the doctor's visit stays only as a count (no patient link)", visits === 1, visits);
check("one anonymous 'account_erased' line was written", Number(psql(`select count(*) from public.audit_log where action = 'account_erased' and actor_id is null and patient_id is null and detail->>'role' = 'patient';`)) >= 1);
r = await fn("get-records", patient.token, {});
check("the old login token no longer works", r.status === 401 || r.status === 403, r.status);
r = await fn("get-records", bystander.token, {});
check("another patient's record is untouched", r.status === 200 && r.body.reports.length === 12);

// ---------- doctor deletes their account: their notes stay in the patient's record without them
const p2 = await makeUser("patient");
const qr2 = await fn("create-consent-qr", p2.token, {});
await fn("redeem-consent-qr", doctor.token, { token: qr2.body.token });
await fn("add-doctor-note", doctor.token, { patient_id: p2.id, note: "Note that must stay with the patient." });
r = await fn("my-data", doctor.token, { action: "delete", confirm: "DELETE" });
check("doctor deletes their account", r.status === 200 && r.body.deleted === true);
r = await fn("get-records", p2.token, {});
const kept = r.body?.doctor_notes?.[0];
check("the note stays in the patient's record, without the doctor", kept?.note === "Note that must stay with the patient." && kept.doctor_name === null, JSON.stringify(kept));
check("the doctor row is gone", count("doctors", "id", doctor.id) === 0);

finish();
