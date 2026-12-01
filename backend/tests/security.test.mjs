// Local test of Member 3's security module: QR consent, revoke, nominees, break-the-glass, audit log.
// LOCAL STACK ONLY, synthetic users only. Emails go to the local Mailpit inbox (nothing is sent).
// Run from backend/:   node tests/security.test.mjs
import { execSync } from "node:child_process";
import { createHash, randomBytes } from "node:crypto";
import { adminSelect, ANON, API, check, finish, fn, makeUser, SERVICE } from "./helpers.mjs";

const MAILPIT = "http://127.0.0.1:54324";
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const psql = (sql) => execSync(`docker exec -i supabase_db_medtrail psql -U postgres -d postgres -v ON_ERROR_STOP=1 -q -t -A`,
  { input: sql, encoding: "utf8", stdio: ["pipe", "pipe", "pipe"] }).trim();
const psqlFails = (sql) => { try { psql(sql); return false; } catch { return true; } };
const tag = `${Date.now()}-${randomBytes(3).toString("hex")}`;

/** A synthetic user with a chosen email (for nominees), logged in with a throwaway password. */
async function makeUserWithEmail(email) {
  const password = randomBytes(12).toString("hex");
  let r = await fetch(`${API}/auth/v1/admin/users`, {
    method: "POST", headers: { apikey: SERVICE, Authorization: `Bearer ${SERVICE}`, "Content-Type": "application/json" },
    body: JSON.stringify({ email, password, email_confirm: true }),
  });
  if (!r.ok) throw new Error(`create user failed ${r.status}`);
  r = await fetch(`${API}/auth/v1/token?grant_type=password`, {
    method: "POST", headers: { apikey: ANON, "Content-Type": "application/json" }, body: JSON.stringify({ email, password }),
  });
  const s = await r.json();
  return { token: s.access_token, id: s.user.id };
}
async function readCode(email) {
  for (let i = 0; i < 20; i++) {
    const list = await (await fetch(`${MAILPIT}/api/v1/search?query=${encodeURIComponent(`to:"${email}"`)}`)).json();
    if (list.messages?.length) {
      const msg = await (await fetch(`${MAILPIT}/api/v1/message/${list.messages[0].ID}`)).json();
      return (msg.HTML ?? "").match(/>\s*(\d{6})\s*</)?.[1] ?? null;
    }
    await sleep(500);
  }
  return null;
}
const verifyDoctor = (id) => psql(`select public.verify_doctor('${id}');`);
const audit = (query) => adminSelect("audit_log", query);

const patient = await makeUser("patient");
const other = await makeUser("patient");
const doctor = await makeUser("doctor");
const doctor2 = await makeUser("doctor");
const unverified = await makeUser("doctor");
verifyDoctor(doctor.id);
verifyDoctor(doctor2.id);

// ---------- database: locked down
const rls = psql(`select string_agg(relname || '=' || relrowsecurity, ',' order by relname) from pg_class
  where relnamespace = 'public'::regnamespace and relname in ('access_grants','audit_log','nominees');`);
check("RLS is on for access_grants, audit_log, nominees", rls === "access_grants=true,audit_log=true,nominees=true", rls);
const exec = psql(`select bool_or(has_function_privilege(r, f, 'execute')) from unnest(array['anon','authenticated']) r,
  unnest(array['public.doctor_has_access(uuid,uuid)','public.log_access(uuid,uuid,text,jsonb)','public.verify_doctor(uuid,boolean)',
  'public.create_qr_grant(uuid,text)','public.redeem_qr_grant(uuid,text)','public.respond_break_glass(uuid,uuid,boolean)']) f;`);
check("website roles cannot call any security function", exec === "f", exec);
const sig = psql(`select string_agg(p.proname || ':' || p.prosecdef || ':' || coalesce(array_to_string(p.proconfig, ';'), ''), ',' order by p.proname)
  from pg_proc p where p.pronamespace = 'public'::regnamespace and p.proname in ('doctor_has_access','log_access');`);
check("doctor_has_access / log_access are security definer with empty search_path",
  sig === 'doctor_has_access:true:search_path="",log_access:true:search_path=""', sig);
let r0 = await fetch(`${API}/rest/v1/rpc/doctor_has_access`, { method: "POST",
  headers: { apikey: ANON, Authorization: `Bearer ${doctor.token}`, "Content-Type": "application/json" },
  body: JSON.stringify({ p_doctor: doctor.id, p_patient: patient.id }) });
check("a logged-in doctor cannot call doctor_has_access directly", r0.status >= 400, `${r0.status}`);
r0 = await fetch(`${API}/rest/v1/access_grants?select=*`, { headers: { apikey: ANON, Authorization: `Bearer ${patient.token}` } });
check("a logged-in patient cannot read access_grants directly", r0.status >= 400 || (await r0.json()).length === 0, `${r0.status}`);
check("log_access raises on a bad action (never silent)", psqlFails(`select public.log_access('${patient.id}', '${patient.id}', 'Bad Action!', '{}');`));

// ---------- QR consent
let r = await fn("create-consent-qr", doctor.token, {});
check("a doctor cannot create a QR consent (403)", r.status === 403, `${r.status}`);
r = await fn("create-consent-qr", null, {});
check("not logged in -> 401", r.status === 401, `${r.status}`);
r = await fn("create-consent-qr", patient.token, {});
const qr = r.body ?? {};
const hours = (Date.parse(qr.expires_at) - Date.now()) / 3.6e6;
check("patient creates a QR consent: 43-char token, 24 h access", r.status === 200 && /^[A-Za-z0-9_-]{43}$/.test(qr.token ?? "") &&
  hours > 23.9 && hours <= 24, JSON.stringify(r.body));
const [stored] = await adminSelect("access_grants", `id=eq.${qr.grant_id}&select=*`);
check("only the SHA-256 hash of the token is stored", stored?.token_hash === createHash("sha256").update(qr.token).digest("hex") &&
  !JSON.stringify(stored).includes(qr.token), JSON.stringify(stored));
r = await fn("redeem-consent-qr", doctor.token, { token: "short" });
check("bad token -> 400 naming the field", r.status === 400 && /token/.test(r.body?.message ?? ""), JSON.stringify(r.body));
r = await fn("redeem-consent-qr", patient.token, { token: qr.token });
check("a patient cannot redeem a QR (403)", r.status === 403, `${r.status}`);
r = await fn("redeem-consent-qr", unverified.token, { token: qr.token });
check("an unverified doctor cannot redeem (403 not_verified)", r.status === 403 && r.body?.error === "not_verified", JSON.stringify(r.body));
r = await fn("get-records", doctor.token, { patient_id: patient.id });
check("before scanning, the doctor has no access (403)", r.status === 403, `${r.status}`);
r = await fn("redeem-consent-qr", doctor.token, { token: qr.token });
check("verified doctor redeems the QR", r.status === 200 && r.body?.patient_id === patient.id && r.body?.grant_id === qr.grant_id, JSON.stringify(r.body));
r = await fn("redeem-consent-qr", doctor2.token, { token: qr.token });
check("the same QR works only once (404 invalid_token)", r.status === 404 && r.body?.error === "invalid_token", JSON.stringify(r.body));
r = await fn("get-records", doctor.token, { patient_id: patient.id });
check("doctor with the grant sees the record", r.status === 200 && r.body?.viewer === "doctor", JSON.stringify(r.body).slice(0, 200));
r = await fn("get-records", doctor2.token, { patient_id: patient.id });
check("another doctor still has no access", r.status === 403, `${r.status}`);

const late = await fn("create-consent-qr", patient.token, {});
psql(`update public.access_grants set token_expires_at = now() - interval '1 minute' where id = '${late.body.grant_id}';`);
r = await fn("redeem-consent-qr", doctor2.token, { token: late.body.token });
check("a QR not scanned within 15 minutes is refused", r.status === 404, `${r.status}`);

r = await fn("list-grants", patient.token, {});
const mine = r.body?.grants ?? [];
check("patient lists grants: active one shows the doctor, no token hashes",
  r.status === 200 && mine.some((g) => g.id === qr.grant_id && g.status === "active" && g.doctor_id === doctor.id) &&
  mine.some((g) => g.id === late.body.grant_id && g.status === "expired") && !JSON.stringify(r.body).includes("token_hash"),
  JSON.stringify(r.body).slice(0, 300));
r = await fn("list-grants", doctor.token, {});
check("doctor lists only their active grants", r.status === 200 && r.body.grants.length === 1 && r.body.grants[0].patient_id === patient.id,
  JSON.stringify(r.body).slice(0, 300));
r = await fn("list-grants", other.token, {});
check("another patient sees none of these grants", r.status === 200 && r.body.grants.length === 0, JSON.stringify(r.body));

// ---------- expiry, unverify, revoke
psql(`update public.access_grants set expires_at = now() - interval '1 second' where id = '${qr.grant_id}';`);
r = await fn("get-records", doctor.token, { patient_id: patient.id });
check("an expired grant gives no access", r.status === 403 && r.body?.error === "no_consent", JSON.stringify(r.body));
psql(`update public.access_grants set expires_at = now() + interval '1 hour' where id = '${qr.grant_id}';`);
psql(`select public.verify_doctor('${doctor.id}', false);`);
r = await fn("get-records", doctor.token, { patient_id: patient.id });
check("a doctor whose verification is withdrawn loses access", r.status === 403, `${r.status}`);
verifyDoctor(doctor.id);
r = await fn("revoke-grant", patient.token, { grant_id: "nope" });
check("revoke with a bad grant_id -> 400 naming the field", r.status === 400 && /grant_id/.test(r.body?.message ?? ""), JSON.stringify(r.body));
r = await fn("revoke-grant", other.token, { grant_id: qr.grant_id });
check("another patient cannot revoke it (404)", r.status === 404, `${r.status}`);
r = await fn("get-records", doctor.token, { patient_id: patient.id });
check("...so the doctor still has access", r.status === 200, `${r.status}`);
r = await fn("revoke-grant", patient.token, { grant_id: qr.grant_id });
check("patient revokes the grant", r.status === 200 && r.body?.revoked === true, JSON.stringify(r.body));
r = await fn("get-records", doctor.token, { patient_id: patient.id });
check("after revoking, the doctor is refused at once", r.status === 403 && r.body?.error === "no_consent", JSON.stringify(r.body));
r = await fn("revoke-grant", patient.token, { grant_id: qr.grant_id });
check("revoking twice -> 404", r.status === 404, `${r.status}`);

// ---------- nominees
const nomineeEmail = `syn-nominee-${tag}@example.test`;
r = await fn("manage-nominees", patient.token, { action: "add", email: "not-an-email" });
check("bad nominee email -> 400", r.status === 400 && /email/.test(r.body?.message ?? ""), JSON.stringify(r.body));
r = await fn("manage-nominees", patient.token, { action: "add", email: nomineeEmail.toUpperCase() });
const nomineeId = r.body?.nominees?.[0]?.id;
check("patient adds a nominee (stored lower-case, not verified yet)", r.status === 200 && r.body.nominees.length === 1 &&
  r.body.nominees[0].email === nomineeEmail && r.body.nominees[0].verified === false, JSON.stringify(r.body));
r = await fn("manage-nominees", patient.token, { action: "add", email: nomineeEmail });
check("the same nominee twice -> 409", r.status === 409, `${r.status}`);
for (let i = 0; i < 2; i++) await fn("manage-nominees", patient.token, { action: "add", email: `syn-extra${i}-${tag}@example.test` });
r = await fn("manage-nominees", patient.token, { action: "add", email: `syn-extra9-${tag}@example.test` });
check("at most 3 nominees (409)", r.status === 409 && r.body?.error === "too_many_nominees", JSON.stringify(r.body));
r = await fn("manage-nominees", other.token, { action: "remove", nominee_id: nomineeId });
check("another patient cannot remove my nominee (404)", r.status === 404, `${r.status}`);
r = await fn("manage-nominees", doctor.token, { action: "list" });
check("a doctor cannot manage nominees (403)", r.status === 403, `${r.status}`);
r = await fn("manage-nominees", patient.token, { action: "fly" });
check("unknown action -> 400", r.status === 400, `${r.status}`);

// ---------- break-the-glass
r = await fn("request-break-glass", doctor.token, { patient_id: patient.id, reason: "Unconscious in ER, need allergies" });
check("refused while the patient's emergency access is off (403 emergency_off)", r.status === 403 && r.body?.error === "emergency_off", JSON.stringify(r.body));
await fn("update-profile", patient.token, { emergency_profile_on: true });
r = await fn("request-break-glass", doctor.token, { patient_id: patient.id, reason: "Unconscious in ER, need allergies" });
check("refused while no nominee is verified (409 no_nominee)", r.status === 409 && r.body?.error === "no_nominee", JSON.stringify(r.body));

const nominee = await makeUserWithEmail(nomineeEmail);   // the nominee logs in (email proven)
r = await fn("nominee-respond", nominee.token, { action: "confirm" });
check("nominee confirms by logging in with their email", r.status === 200 && r.body?.confirmed === 1, JSON.stringify(r.body));
r = await fn("manage-nominees", patient.token, {});
check("patient now sees the nominee as verified", r.body?.nominees?.find((n) => n.id === nomineeId)?.verified === true, JSON.stringify(r.body));

r = await fn("request-break-glass", unverified.token, { patient_id: patient.id, reason: "Unconscious in ER, need allergies" });
check("an unverified doctor cannot ask for emergency access (403)", r.status === 403 && r.body?.error === "not_verified", JSON.stringify(r.body));
r = await fn("request-break-glass", doctor.token, { patient_id: patient.id, reason: "ER" });
check("too short a reason -> 400", r.status === 400 && /reason/.test(r.body?.message ?? ""), JSON.stringify(r.body));
r = await fn("request-break-glass", doctor.token, { patient_id: "x", reason: "Unconscious in ER, need allergies" });
check("bad patient_id -> 400 naming the field", r.status === 400 && /patient_id/.test(r.body?.message ?? ""), JSON.stringify(r.body));
r = await fn("request-break-glass", doctor.token, { patient_id: patient.id, reason: "Unconscious in ER, need allergies" });
const requestId = r.body?.request_id;
check("verified doctor asks; the nominee is emailed a code (address not shown)", r.status === 200 && !!requestId &&
  r.body.nominees_notified === 1 && !JSON.stringify(r.body).includes("@"), JSON.stringify(r.body));
r = await fn("request-break-glass", doctor.token, { patient_id: patient.id, reason: "Unconscious in ER, need allergies" });
check("a second request while one is pending -> 409", r.status === 409 && r.body?.error === "already_pending", JSON.stringify(r.body));
r = await fn("get-records", doctor.token, { patient_id: patient.id });
check("no access before the nominee approves", r.status === 403, `${r.status}`);

// the nominee logs in with the emailed code (as the website would)
const code = await readCode(nomineeEmail);
const v = await (await fetch(`${API}/auth/v1/verify`, { method: "POST", headers: { apikey: ANON, "Content-Type": "application/json" },
  body: JSON.stringify({ type: "email", email: nomineeEmail, token: code }) })).json();
check("the nominee's email holds a login code that works", !!code && !!v.access_token, JSON.stringify(v).slice(0, 120));
const nomineeToken = v.access_token ?? nominee.token;

r = await fn("nominee-respond", doctor.token, { action: "approve", request_id: requestId });
check("the requesting doctor cannot approve (403 not_nominee)", r.status === 403 && r.body?.error === "not_nominee", JSON.stringify(r.body));
r = await fn("nominee-respond", other.token, { action: "approve", request_id: requestId });
check("a stranger cannot approve (403 not_nominee)", r.status === 403, `${r.status}`);
r = await fn("nominee-respond", other.token, { action: "list" });
check("a stranger sees no requests", r.status === 200 && r.body.requests.length === 0, JSON.stringify(r.body));
r = await fn("nominee-respond", nomineeToken, { action: "list" });
check("the nominee sees the pending request with the doctor and reason", r.status === 200 && r.body.requests.length === 1 &&
  r.body.requests[0].request_id === requestId && r.body.requests[0].reason.startsWith("Unconscious"), JSON.stringify(r.body));
r = await fn("nominee-respond", nomineeToken, { action: "approve" });
check("approve without request_id -> 400 naming the field", r.status === 400 && /request_id/.test(r.body?.message ?? ""), JSON.stringify(r.body));
r = await fn("nominee-respond", nomineeToken, { action: "approve", request_id: requestId });
const bgHours = (Date.parse(r.body?.expires_at) - Date.now()) / 3.6e6;
check("the nominee approves: 4 hours of emergency access", r.status === 200 && r.body.approved === true && bgHours > 3.9 && bgHours <= 4, JSON.stringify(r.body));
r = await fn("nominee-respond", nomineeToken, { action: "deny", request_id: requestId });
check("an answered request cannot be answered again (409)", r.status === 409, `${r.status}`);
r = await fn("get-records", doctor.token, { patient_id: patient.id });
check("the emergency doctor now sees the record", r.status === 200 && r.body?.viewer === "doctor", JSON.stringify(r.body).slice(0, 200));
const bgView = await audit(`actor_id=eq.${doctor.id}&patient_id=eq.${patient.id}&action=eq.view_records&select=detail&order=at.desc&limit=1`);
check("that view is logged and marked break_glass", bgView[0]?.detail?.break_glass === true, JSON.stringify(bgView));
r = await fn("request-break-glass", doctor.token, { patient_id: patient.id, reason: "Unconscious in ER, need allergies" });
check("asking again while access is active -> 409", r.status === 409 && r.body?.error === "already_has_access", JSON.stringify(r.body));

// a second doctor's request is denied
r = await fn("request-break-glass", doctor2.token, { patient_id: patient.id, reason: "Car accident, need blood group" });
const req2 = r.body?.request_id;
r = await fn("nominee-respond", nomineeToken, { action: "deny", request_id: req2 });
check("the nominee denies the second request", r.status === 200 && r.body.approved === false, JSON.stringify(r.body));
r = await fn("get-records", doctor2.token, { patient_id: patient.id });
check("the denied doctor has no access", r.status === 403, `${r.status}`);

// the patient ends the emergency session
r = await fn("list-grants", patient.token, {});
const bg = r.body?.grants?.find((g) => g.id === requestId);
check("patient sees the emergency grant (active) and the denied one (revoked)", bg?.source === "break_glass" && bg?.status === "active" &&
  r.body.grants.find((g) => g.id === req2)?.status === "revoked", JSON.stringify(r.body).slice(0, 300));
r = await fn("revoke-grant", patient.token, { grant_id: requestId });
r = await fn("get-records", doctor.token, { patient_id: patient.id });
check("patient can end the emergency session at once", r.status === 403, `${r.status}`);

// ---------- audit log
r = await fn("get-audit-log", patient.token, { limit: 200 });
const entries = r.body?.entries ?? [];
const acts = new Set(entries.map((e) => e.action));
const need = ["grant_created", "grant_redeemed", "grant_revoked", "view_records", "nominee_added", "nominee_verified",
  "break_glass_requested", "break_glass", "break_glass_denied"];
check("patient's audit log shows every kind of event", r.status === 200 && need.every((a) => acts.has(a)),
  `missing: ${need.filter((a) => !acts.has(a)).join(",")}`);
check("audit entries name the actor role (you / doctor / nominee)", entries.some((e) => e.actor_role === "you") &&
  entries.some((e) => e.actor_role === "doctor" && e.doctor_registration_number) &&
  entries.some((e) => e.actor_role === "nominee" && e.action === "break_glass"), JSON.stringify(entries.slice(0, 3)));
check("newest first", entries.every((e, i) => i === 0 || entries[i - 1].at >= e.at));
r = await fn("get-audit-log", patient.token, { limit: 2 });
const page2 = await fn("get-audit-log", patient.token, { limit: 2, before: r.body.entries[1].at });
check("paging with limit/before works", r.body.entries.length === 2 && page2.status === 200 && page2.body.entries.every((e) => e.at < r.body.entries[1].at));
r = await fn("get-audit-log", patient.token, { limit: 999 });
check("limit out of range -> 400 naming the field", r.status === 400 && /limit/.test(r.body?.message ?? ""), JSON.stringify(r.body));
r = await fn("get-audit-log", other.token, {});
check("another patient sees none of these entries", r.status === 200 && !r.body.entries.some((e) => e.actor_id === doctor.id));
r = await fn("get-audit-log", doctor.token, {});
check("a doctor cannot read a patient's audit log (403)", r.status === 403, `${r.status}`);

const anyRow = (await audit(`patient_id=eq.${patient.id}&select=id&limit=1`))[0].id;
check("audit_log rows cannot be changed (even by the database owner)", psqlFails(`update public.audit_log set action = 'x' where id = ${anyRow};`));
check("audit_log rows cannot be deleted", psqlFails(`delete from public.audit_log where id = ${anyRow};`));
r0 = await fetch(`${API}/rest/v1/audit_log?id=eq.${anyRow}`, { method: "DELETE", headers: { apikey: SERVICE, Authorization: `Bearer ${SERVICE}` } });
check("not even the service role can delete audit rows", r0.status >= 400 && (await audit(`id=eq.${anyRow}&select=id`)).length === 1, `${r0.status}`);

// ---------- erasure: deleting a patient removes their grants, nominees and audit rows
const gone = await makeUser("patient");
await fn("create-consent-qr", gone.token, {});
await fetch(`${API}/auth/v1/admin/users/${gone.id}`, { method: "DELETE", headers: { apikey: SERVICE, Authorization: `Bearer ${SERVICE}` } });
const left = psql(`select (select count(*) from public.access_grants where patient_id = '${gone.id}') + (select count(*) from public.audit_log where patient_id = '${gone.id}');`);
check("deleting a patient also deletes their grants and audit rows (cascade)", left === "0", left);

finish();
