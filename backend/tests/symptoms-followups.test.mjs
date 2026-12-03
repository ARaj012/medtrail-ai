// Local test: symptom diary (+ photos), follow-ups, reminder emails, doctor upload with consent. Synthetic users only.
// Run from backend/:   node tests/symptoms-followups.test.mjs
// Needs in supabase/functions/.env: SMTP_HOST=supabase_inbucket_medtrail, SMTP_PORT=1025, SMTP_SECURE=false,
// SMTP_FROM (the scheduler key is generated in the database; local Mailpit receives the emails at http://127.0.0.1:54324).
import { execSync } from "node:child_process";
import { API, ANON, adminSelect, check, finish, fn, makeUser, uploadPdf } from "./helpers.mjs";

const psql = (sql) => execSync(`docker exec -i supabase_db_medtrail psql -U postgres -d postgres -v ON_ERROR_STOP=1 -q -t -A`,
  { input: sql, encoding: "utf8", stdio: ["pipe", "pipe", "pipe"] }).trim();
const CRON = psql("select value from public.app_settings where name = 'reminder_cron_key';");
const india = (plus = 0) => new Date(Date.now() + 5.5 * 3600e3 + plus * 86400e3).toISOString().slice(0, 10);
const PNG = Buffer.from("89504e470d0a1a0a0000000d4948445200000001000000010806000000" + "1f15c4890000000d49444154789c6300010000050001" + "0d0a2db40000000049454e44ae426082", "hex");
const sym = (u, body) => fn("manage-symptoms", u.token, body);
const fu = (u, body) => fn("manage-follow-ups", u.token, body);
const reminders = (key, body = {}) => fetch(`${API}/functions/v1/send-reminders`, {
  method: "POST", headers: { "Content-Type": "application/json", apikey: ANON, ...(key ? { "x-cron-key": key } : {}) }, body: JSON.stringify(body),
}).then(async (r) => ({ status: r.status, body: await r.json().catch(() => null) }));
const putPhoto = (path, token) => fetch(`${API}/storage/v1/object/upload/sign/symptom-photos/${path}?token=${token}`,
  { method: "PUT", headers: { apikey: ANON, "Content-Type": "image/png" }, body: PNG });

const patient = await makeUser("patient");
const other = await makeUser("patient");
const child = await makeUser("patient");
const doctor = await makeUser("doctor");
const stranger = await makeUser("doctor");
psql(`select public.verify_doctor('${doctor.id}'); select public.verify_doctor('${stranger.id}');
      update public.doctors set display_name = 'Asha Rao', hospital = 'City Hospital' where id = '${doctor.id}';`);

// ---------- symptom diary
let r = await sym(patient, { action: "add", symptom: "fever", triage: "self_care", temperature_c: 38.4, severity: 6, started_on: india() });
const fever = r.body?.entry;
check("patient adds a fever entry", r.status === 200 && fever?.temperature_c == 38.4 && fever.has_photo === false, JSON.stringify(r.body));
r = await sym(patient, { action: "add", symptom: "malaria_guess", triage: "self_care" });
check("unknown symptom refused (400)", r.status === 400);
r = await sym(patient, { action: "add", symptom: "headache", triage: "self_care", flags: ["sudden_severe"] });
check("a ticked warning sign cannot be saved as self-care (400)", r.status === 400, JSON.stringify(r.body));
r = await sym(patient, { action: "add", symptom: "fever", triage: "self_care", temperature_c: 50 });
check("temperature outside 30-45 °C refused (400)", r.status === 400);
r = await sym(patient, { action: "add", symptom: "fever", triage: "self_care", started_on: "2099-01-01" });
check("start date in the future refused (400)", r.status === 400);
r = await sym(patient, { action: "add", symptom: "cut_wound", triage: "triage_x" });
check("bad triage value refused (400)", r.status === 400);

r = await sym(patient, { action: "photo_upload", content_type: "image/png" });
const up = r.body;
check("photo upload link created in the patient's folder", r.status === 200 && up?.photo_path?.startsWith(`${patient.id}/`) && up.upload_token, JSON.stringify(r.body));
const put = await putPhoto(up.photo_path, up.upload_token);
check("photo uploaded to the private bucket", put.ok, `${put.status}`);
r = await sym(patient, { action: "add", symptom: "cut_wound", triage: "urgent", flags: ["infected"], body_part: "hand", photo_path: up.photo_path, photo_kind: "injury" });
const cut = r.body?.entry;
check("injury entry with photo saved (urgent, hand)", r.status === 200 && cut?.has_photo === true && cut.triage === "urgent" && cut.body_part === "hand", JSON.stringify(r.body));
r = await sym(other, { action: "add", symptom: "cut_wound", triage: "self_care", photo_path: up.photo_path, photo_kind: "injury" });
check("another patient cannot attach my photo (400)", r.status === 400);
r = await sym(patient, { action: "add", symptom: "burn", triage: "self_care", photo_path: `${patient.id}/00000000-0000-4000-8000-000000000000.png`, photo_kind: "injury" });
check("a photo that was never uploaded is refused (400)", r.status === 400);
r = await sym(patient, { action: "photo_upload", content_type: "application/pdf" });
check("only images can be uploaded as symptom photos (400)", r.status === 400);

r = await sym(patient, { action: "list" });
check("patient lists 2 entries, newest first, no storage path", r.status === 200 && r.body.entries.length === 2 && r.body.entries[0].id === cut.id &&
  !JSON.stringify(r.body).includes("photo_path"), JSON.stringify(r.body).slice(0, 300));
r = await sym(patient, { action: "photo_link", id: cut.id });
check("patient opens own photo (5-minute link)", r.status === 200 && r.body.signed_url && r.body.expires_in === 300);
r = await sym(other, { action: "photo_link", id: cut.id });
check("another patient cannot open it (404)", r.status === 404);

// doctor without / with consent
r = await sym(doctor, { action: "list", patient_id: patient.id });
check("doctor without consent cannot read the diary (403)", r.status === 403 && r.body?.error === "no_consent", JSON.stringify(r.body));
const qr = await fn("create-consent-qr", patient.token, {});
await fn("redeem-consent-qr", doctor.token, { token: qr.body?.token });
r = await sym(doctor, { action: "list", patient_id: patient.id });
check("doctor with consent reads the diary", r.status === 200 && r.body.entries.length === 2);
r = await sym(doctor, { action: "photo_link", id: cut.id, patient_id: patient.id });
check("doctor with consent opens the photo", r.status === 200 && r.body.signed_url);
let audit = await adminSelect("audit_log", `patient_id=eq.${patient.id}&actor_id=eq.${doctor.id}&action=in.(doctor_view_symptoms,doctor_view_symptom_photo)&select=action`);
check("both doctor reads are in the patient's access log", audit.length === 2, JSON.stringify(audit));
r = await sym(doctor, { action: "add", symptom: "fever", triage: "self_care" });
check("a doctor cannot write in a patient's diary (403)", r.status === 403);
r = await sym(stranger, { action: "list", patient_id: patient.id });
check("another doctor without consent is refused (403)", r.status === 403);

// family member (view only)
await fn("manage-family", patient.token, { action: "invite", email: child.email, can_upload: false });
const inv = (await fn("manage-family", child.token, { action: "list" })).body?.shared_with_me?.[0];
await fn("manage-family", child.token, { action: "accept", link_id: inv?.id, label: "Papa" });
r = await sym(child, { action: "list", patient_id: patient.id });
check("family member can read the diary", r.status === 200 && r.body.entries.length === 2);

// resolve and delete
r = await sym(patient, { action: "resolve", id: fever.id });
check("patient marks the fever as better", r.status === 200);
r = await sym(other, { action: "delete", id: cut.id });
check("another patient cannot delete my entry (404)", r.status === 404);
r = await sym(patient, { action: "delete", id: cut.id });
const photoLeft = psql(`select count(*) from storage.objects where bucket_id = 'symptom-photos' and name = '${up.photo_path}';`);
check("deleting the entry removes its photo", r.status === 200 && photoLeft === "0", photoLeft);

// ---------- follow-ups
r = await fu(stranger, { action: "add", patient_id: patient.id, days: 7 });
check("doctor without consent cannot set a follow-up (403)", r.status === 403);
r = await fu(doctor, { action: "add", patient_id: patient.id, days: 10, reason: "Review BP" });
const f10 = r.body?.follow_up;
check("doctor sets a follow-up in 10 days", r.status === 200 && f10?.due_date === india(10) && f10.set_by === "doctor" && f10.mine === true, JSON.stringify(r.body));
r = await fu(doctor, { action: "add", patient_id: patient.id, days: 0 });
check("0 days refused (400)", r.status === 400);
r = await fu(doctor, { action: "add", patient_id: patient.id, due_date: "2020-01-01" });
check("a date in the past refused (400)", r.status === 400);
audit = await adminSelect("audit_log", `patient_id=eq.${patient.id}&actor_id=eq.${doctor.id}&action=eq.follow_up_set&select=id`);
check("follow-up set is in the patient's access log", audit.length === 1);
r = await fu(patient, { action: "add", due_date: india(3), reason: "Dentist said come back", email_reminder: false });
const own = r.body?.follow_up;
check("patient notes their own follow-up", r.status === 200 && own?.set_by === "patient" && own.email_reminder === false);
r = await fu(patient, { action: "add", patient_id: other.id, days: 5 });
check("patient cannot add a follow-up to someone else (403)", r.status === 403);
r = await fu(patient, { action: "list" });
check("patient sees both, with the doctor's name", r.status === 200 && r.body.follow_ups.length === 2 &&
  r.body.follow_ups.find((x) => x.id === f10.id)?.doctor_name === "Asha Rao" && !JSON.stringify(r.body).includes(doctor.id), JSON.stringify(r.body));
r = await fu(child, { action: "list", patient_id: patient.id });
check("family member can see the follow-ups", r.status === 200 && r.body.follow_ups.length === 2);
r = await fu(child, { action: "add", patient_id: patient.id, days: 3 });
check("family member cannot add a follow-up for the parent (403)", r.status === 403);
r = await fu(patient, { action: "set_email", id: own.id, email_reminder: true });
check("patient turns the email reminder on", r.status === 200 && r.body.follow_up.email_reminder === true);
r = await fu(patient, { action: "done", id: own.id });
check("patient marks a follow-up as done", r.status === 200 && r.body.follow_up.status === "done");
r = await fu(patient, { action: "done", id: own.id });
check("done twice refused (409)", r.status === 409);
r = await fu(stranger, { action: "cancel", id: f10.id });
check("another doctor cannot cancel it (404)", r.status === 404);

r = await fn("get-records", patient.token, {});
check("get-records has the symptom diary and the follow-ups", r.status === 200 && r.body.symptom_entries.length === 1 &&
  r.body.follow_ups.length === 2 && r.body.follow_ups.some((x) => x.doctor_name === "Asha Rao"), JSON.stringify({ s: r.body?.symptom_entries?.length, f: r.body?.follow_ups?.length }));

// ---------- reminder emails (local Mailpit)
r = await reminders(null);
check("send-reminders without key refused (401)", r.status === 401);
r = await reminders("x".repeat(43));
check("send-reminders with a wrong key refused (401)", r.status === 401);
check("scheduler key is configured locally", !!CRON && CRON.length >= 32);
const fTomorrow = (await fu(doctor, { action: "add", patient_id: patient.id, days: 1, reason: "SECRET-REASON-TEXT" })).body?.follow_up;
psql(`insert into public.follow_ups (patient_id, doctor_id, set_by, due_date) values ('${patient.id}', '${doctor.id}', 'doctor', '${india()}');`);
r = await reminders(CRON, { dry_run: true });
check("dry run: at least 1 due tomorrow and 1 due today, nothing sent", r.status === 200 && r.body.due_tomorrow >= 1 && r.body.due_today >= 1 && r.body.sent === 0, JSON.stringify(r.body));
r = await reminders(CRON);
check("reminders sent (no failures)", r.status === 200 && r.body.sent >= 2 && r.body.failed === 0, JSON.stringify(r.body));
await new Promise((res) => setTimeout(res, 1500));
const box = await fetch(`http://127.0.0.1:54324/api/v1/search?query=${encodeURIComponent(`to:${patient.email}`)}`).then((x) => x.json());
const subjects = (box.messages ?? []).map((m) => m.Subject);
check("the patient got a 'tomorrow' and a 'today' email", subjects.some((s) => /is tomorrow/.test(s)) && subjects.some((s) => /is today/.test(s)), JSON.stringify(subjects));
const ids = (box.messages ?? []).map((m) => m.ID);
const bodies = await Promise.all(ids.map((id) => fetch(`http://127.0.0.1:54324/api/v1/message/${id}`).then((x) => x.json())));
check("the emails name the doctor and contain no health details", bodies.every((b) => !b.Text.includes("SECRET-REASON-TEXT")) &&
  bodies.some((b) => b.Text.includes("Dr. Asha Rao")), bodies.map((b) => b.Text.slice(0, 120)).join(" | "));
r = await reminders(CRON);
const again = (await fetch(`http://127.0.0.1:54324/api/v1/search?query=${encodeURIComponent(`to:${patient.email}`)}`).then((x) => x.json())).messages?.length;
check("running again sends nothing new to this patient", r.status === 200 && again === ids.length, `${again} vs ${ids.length}`);
const [row] = await adminSelect("follow_ups", `id=eq.${fTomorrow.id}&select=reminded_before_at`);
check("the 'tomorrow' email is recorded on the follow-up", !!row?.reminded_before_at);

// the real scheduler path: pg_cron's function -> pg_net -> send-reminders (needs app_settings.functions_url)
const p2 = await makeUser("patient");
psql(`insert into public.follow_ups (patient_id, set_by, due_date) values ('${p2.id}', 'patient', '${india()}');`);
const reqId = psql("select public.run_follow_up_reminders();");
let resp = "";
for (let i = 0; i < 20 && !resp; i++) {
  await new Promise((res) => setTimeout(res, 1000));
  resp = psql(`select status_code from net._http_response where id = ${Number(reqId)};`);
}
await new Promise((res) => setTimeout(res, 1000));
const box2 = await fetch(`http://127.0.0.1:54324/api/v1/search?query=${encodeURIComponent(`to:${p2.email}`)}`).then((x) => x.json());
check("database scheduler calls send-reminders (200) and the email arrives", resp === "200" && (box2.messages ?? []).some((m) => /is today/.test(m.Subject)),
  `${reqId} ${resp} ${JSON.stringify((box2.messages ?? []).map((m) => m.Subject))}`);
const job = psql("select schedule from cron.job where jobname = 'medtrail-follow-up-reminders';");
check("the daily job is scheduled for 02:30 UTC (08:00 India time)", job === "30 2 * * *", job);

// ---------- doctor uploads a report with consent
r = await fn("create-upload", doctor.token, { content_type: "application/pdf", patient_id: patient.id });
const rep = r.body;
check("doctor with consent creates an upload for the patient", r.status === 200 && rep?.file_path?.startsWith(`${patient.id}/`), JSON.stringify(r.body));
const putPdf = await uploadPdf(rep.file_path, rep.upload_token);
const [repRow] = await adminSelect("reports", `report_id=eq.${rep.report_id}&select=patient_id,added_by,added_by_doctor`);
check("the report is in the patient's record, marked as added by the doctor", putPdf.ok && repRow?.patient_id === patient.id &&
  repRow.added_by === "doctor" && repRow.added_by_doctor === doctor.id, JSON.stringify(repRow));
r = await fn("create-upload", stranger.token, { content_type: "application/pdf", patient_id: patient.id });
check("doctor without consent cannot upload (403)", r.status === 403);
r = await fn("create-upload", doctor.token, { content_type: "application/pdf" });
check("doctor upload without patient_id refused (400)", r.status === 400);
audit = await adminSelect("audit_log", `patient_id=eq.${patient.id}&actor_id=eq.${doctor.id}&action=eq.doctor_upload&select=id`);
check("doctor upload is in the patient's access log", audit.length === 1);
r = await fn("get-records", patient.token, {});
check("patient sees the report as added by doctor", r.body?.reports?.find((x) => x.report_id === rep.report_id)?.added_by === "doctor");

finish();
