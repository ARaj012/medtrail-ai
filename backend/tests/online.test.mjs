// ONLINE end-to-end test against the LIVE project (Supabase + Render). Synthetic data only.
// Creates 4 synthetic accounts (syn-...@example.test), runs the whole pipeline, then DELETES the
// accounts (cascade removes their rows) and their uploaded files.
// Run from backend/:   node tests/online.test.mjs
// Keys are read through the Supabase CLI into memory only; nothing secret is printed.
import { execSync } from "node:child_process";
import { randomBytes } from "node:crypto";
import { readFileSync } from "node:fs";
import { textPdf } from "./pdf.mjs";

const REF = "kmotcjgskbwdovseyzcz";
const API = `https://${REF}.supabase.co`;
const keys = JSON.parse(execSync(`npx supabase projects api-keys --project-ref ${REF} -o json`,
  { encoding: "utf8", stdio: ["ignore", "pipe", "ignore"] }));
const ANON = keys.find((k) => k.name === "anon").api_key;
const SERVICE = keys.find((k) => k.name === "service_role").api_key;
const GEN = "../ocr-service/test-data/generated";
const labels = JSON.parse(readFileSync(`${GEN}/labels.json`, "utf8"));
const A = JSON.parse(readFileSync("../ai-ml-service/datasets/synthetic_patients/patient_A_diabetes.json", "utf8"));

let passed = 0, failed = 0;
const check = (name, ok, detail = "") => {
  console.log(`${ok ? "PASS" : "FAIL"}  ${name}${ok ? "" : "  -> " + String(detail).slice(0, 300)}`);
  ok ? passed++ : failed++;
};
const admin = { apikey: SERVICE, Authorization: `Bearer ${SERVICE}` };
const secs = (t) => `${((Date.now() - t) / 1000).toFixed(1)} s`;

async function makeUser(role) {
  const email = `syn-${role}-${Date.now()}-${randomBytes(3).toString("hex")}@example.test`;
  const password = randomBytes(16).toString("hex");
  let r = await fetch(`${API}/auth/v1/admin/users`, { method: "POST", headers: { ...admin, "Content-Type": "application/json" },
    body: JSON.stringify({ email, password, email_confirm: true, user_metadata: role === "doctor" ? { role: "doctor" } : {} }) });
  if (!r.ok) throw new Error(`create user ${r.status}`);
  r = await fetch(`${API}/auth/v1/token?grant_type=password`, { method: "POST",
    headers: { apikey: ANON, "Content-Type": "application/json" }, body: JSON.stringify({ email, password }) });
  const s = await r.json();
  return { token: s.access_token, id: s.user.id, email };
}
async function fn(name, token, body) {
  const r = await fetch(`${API}/functions/v1/${name}`, { method: "POST",
    headers: { "Content-Type": "application/json", apikey: ANON, ...(token ? { Authorization: `Bearer ${token}` } : {}) },
    body: JSON.stringify(body) });
  let json = null;
  try { json = await r.json(); } catch { /* empty */ }
  return { status: r.status, body: json };
}
async function upload(token, file, contentType) {
  const r = await fn("create-upload", token, { content_type: contentType });
  const { report_id, file_path, upload_token } = r.body;
  const put = await fetch(`${API}/storage/v1/object/upload/sign/reports/${file_path}?token=${upload_token}`,
    { method: "PUT", headers: { apikey: ANON, "Content-Type": contentType }, body: readFileSync(`${GEN}/${file}`) });
  return { report_id, file_path, ok: r.status === 200 && put.ok };
}

const users = [];
const files = [];
try {
  // wake the free Render services (they sleep after 15 min)
  let t = Date.now();
  const health = await Promise.all(["ocr", "ml"].map((s) =>
    fetch(`https://medtrail-${s}.onrender.com/health`, { signal: AbortSignal.timeout(120_000) }).then((r) => r.ok).catch(() => false)));
  check(`Render services awake (${secs(t)})`, health.every(Boolean), JSON.stringify(health));

  const patient = await makeUser("patient"); users.push(patient.id);
  const doctor = await makeUser("doctor"); users.push(doctor.id);
  check("2 synthetic accounts created", !!patient.token && !!doctor.token);

  // 1. Digital PDF through real OCR
  const rep = labels.find((l) => l.report_id === "A-R10");
  const up = await upload(patient.token, rep.files.digital, "application/pdf"); files.push(up.file_path);
  check("upload to private storage", up.ok);
  t = Date.now();
  let r = await fn("process-report", patient.token, { report_id: up.report_id });
  console.log(`      process-report (digital PDF) took ${secs(t)}`);
  const got = Object.fromEntries((r.body?.test_results ?? []).map((x) => [x.test_name, x]));
  check("online OCR reads the PDF (source=ocr)", r.status === 200 && r.body?.source === "ocr", JSON.stringify(r.body));
  check(`all ${rep.tests.length} values + units exact`, rep.tests.every((x) => got[x.test_name]?.value === x.value && got[x.test_name]?.unit === x.unit));
  check("no fake name / phone returned", !/synthetic patient|90000/i.test(JSON.stringify(r.body)));
  r = await fn("confirm-values", patient.token, { report_id: up.report_id, test_results: Object.values(got) });
  check("patient confirms -> saved", r.status === 200 && r.body?.saved === rep.tests.length, JSON.stringify(r.body));

  // file viewer: 5-minute link opens the exact uploaded file; others refused
  r = await fn("get-report-file", patient.token, { report_id: up.report_id });
  const viewed = r.body?.signed_url ? Buffer.from(await (await fetch(r.body.signed_url)).arrayBuffer()) : Buffer.alloc(0);
  check("file viewer link opens the uploaded PDF (expires in 300 s)",
    r.status === 200 && r.body?.expires_in === 300 && viewed.equals(readFileSync(`${GEN}/${rep.files.digital}`)), JSON.stringify(r.body));
  r = await fn("get-report-file", doctor.token, { report_id: up.report_id });
  check("doctor without consent cannot open the file (403)", r.status === 403, `${r.status}`);

  // 2. Phone photo
  const photo = labels.find((l) => l.report_id === "C-R12");
  const up2 = await upload(patient.token, photo.files.photo, "image/jpeg"); files.push(up2.file_path);
  t = Date.now();
  r = await fn("process-report", patient.token, { report_id: up2.report_id });
  console.log(`      process-report (phone photo) took ${secs(t)}`);
  check(`phone photo read: ${r.body?.test_results?.length ?? 0}/${photo.tests.length} tests`, r.status === 200 && (r.body?.test_results?.length ?? 0) >= photo.tests.length - 2, JSON.stringify(r.body));

  // 3. Duplicate check
  r = await fn("check-duplicates", patient.token, { planned_tests: ["HbA1c", "Serum Creatinine"] });
  check("duplicate checker finds the confirmed HbA1c", r.status === 200 && r.body?.results?.[0]?.latest_result?.report_id === up.report_id &&
    r.body?.note === "The doctor decides whether to reuse a result.", JSON.stringify(r.body));
  r = await fn("check-duplicates", doctor.token, { planned_tests: ["HbA1c"], patient_id: patient.id });
  check("doctor without consent refused (403)", r.status === 403, `${r.status}`);

  // 4. Profile (synthetic Patient A) and a typed-in visit, through the real functions
  const p = A.profile;
  r = await fn("update-profile", patient.token, { age: p.age, sex: p.sex, height_cm: p.height_cm, weight_kg: p.weight_kg,
    systolic_bp: p.systolic_bp, diastolic_bp: p.diastolic_bp, bp_date: p.bp_date });
  check("update-profile saves the profile", r.status === 200 && r.body?.profile?.age === p.age, JSON.stringify(r.body));
  const cond = A.conditions[0], med = A.medications[0];
  r = await fn("add-visit-record", patient.token, { report_date: cond.onset_date, description: "Synthetic visit",
    conditions: [{ name: cond.name, onset_date: cond.onset_date, end_date: cond.end_date, status: cond.status }],
    medications: [{ name: med.name, start_date: med.start_date, stop_date: med.stop_date, status: med.status }] });
  check("add-visit-record saves a diagnosis + medicine", r.status === 200 && r.body?.saved?.conditions === 1, JSON.stringify(r.body));
  r = await fn("get-records", patient.token, {});
  check("get-records: patient dashboard data", r.status === 200 && r.body?.reports?.length === 3 &&
    r.body?.test_results?.length === rep.tests.length && r.body?.medications?.length === 1, JSON.stringify(r.body).slice(0, 300));
  r = await fn("get-records", doctor.token, { patient_id: patient.id });
  check("get-records: doctor without consent refused", r.status === 403, `${r.status}`);

  // 4b. Security: QR consent -> doctor access -> audit log -> revoke
  await fetch(`${API}/rest/v1/rpc/verify_doctor`, { method: "POST", headers: { ...admin, "Content-Type": "application/json" },
    body: JSON.stringify({ p_doctor: doctor.id }) });
  r = await fn("create-consent-qr", patient.token, {});
  const qr = r.body ?? {};
  check("patient makes a 24-hour QR consent", r.status === 200 && typeof qr.token === "string", JSON.stringify(r.body));
  r = await fn("redeem-consent-qr", doctor.token, { token: qr.token });
  check("verified doctor redeems the QR", r.status === 200 && r.body?.patient_id === patient.id, JSON.stringify(r.body));
  r = await fn("redeem-consent-qr", doctor.token, { token: qr.token });
  check("the same QR cannot be used twice", r.status >= 400, `${r.status}`);
  r = await fn("get-records", doctor.token, { patient_id: patient.id });
  check("doctor WITH consent sees the records", r.status === 200 && r.body?.viewer === "doctor" && r.body?.test_results?.length === rep.tests.length, JSON.stringify(r.body).slice(0, 200));
  r = await fn("get-audit-log", patient.token, {});
  check("patient sees the doctor's view in the audit log",
    r.status === 200 && (r.body?.entries ?? []).some((e) => e.action === "view_records" && e.actor_role === "doctor"), JSON.stringify(r.body).slice(0, 300));
  r = await fn("revoke-grant", patient.token, { grant_id: qr.grant_id });
  check("patient revokes the consent", r.status === 200 && r.body?.revoked === true, JSON.stringify(r.body));
  r = await fn("get-records", doctor.token, { patient_id: patient.id });
  check("after revoking, the doctor is refused at once", r.status === 403, `${r.status}`);
  t = Date.now();
  r = await fn("analyze-record", patient.token, { language: "en" });
  console.log(`      analyze-record took ${secs(t)}`);
  const a = r.body?.analysis ?? {};
  check("analysis online: 4 risk estimates", r.status === 200 && ["diabetes", "kidney", "liver", "heart"].every((d) => d in (a.risks ?? {})), JSON.stringify(r.body));
  t = Date.now();
  r = await fn("summarize-record", patient.token, { summary_id: r.body?.summary_id });
  console.log(`      summarize-record took ${secs(t)}, grounding_status = ${r.body?.grounding_status}`);
  check("patient + doctor summaries saved online", r.status === 200 && r.body?.summary_status === "done" &&
    (r.body?.patient_summary?.length ?? 0) > 50 && (r.body?.doctor_summary?.length ?? 0) > 50, JSON.stringify(r.body));
  check("login id not inside the summaries", !JSON.stringify(r.body).includes(patient.id));

  // 4c. Demo data for an empty account (synthetic Patient B)
  const demoUser = await makeUser("patient"); users.push(demoUser.id);
  r = await fn("load-demo-data", demoUser.token, {});
  check("demo data loads online (12 reports, 49 results)", r.status === 200 && r.body?.reports === 12 && r.body?.test_results === 49, JSON.stringify(r.body));
  r = await fn("load-demo-data", demoUser.token, {});
  check("demo data refused for a non-empty account", r.status === 409, `${r.status}`);

  // 4d. Positive/Negative tests + family mode (the demo user is the parent, a new child account helps)
  const child = await makeUser("patient"); users.push(child.id);
  r = await fn("manage-family", demoUser.token, { action: "invite", email: child.email, can_upload: true });
  const linkId = r.body?.i_share?.[0]?.id;
  check("family: parent invites a child", r.status === 200 && !!linkId, JSON.stringify(r.body));
  r = await fn("get-records", child.token, { patient_id: demoUser.id });
  check("family: no access before accepting (403)", r.status === 403, `${r.status}`);
  r = await fn("manage-family", child.token, { action: "accept", link_id: linkId, label: "Papa" });
  check("family: child accepts", r.status === 200 && r.body?.shared_with_me?.[0]?.status === "active", JSON.stringify(r.body));
  r = await fn("get-records", child.token, { patient_id: demoUser.id });
  check("family: child sees the parent's records (with 2 demo Positive/Negative results)", r.status === 200 && r.body?.viewer === "family" &&
    r.body?.reports?.length === 12 && r.body?.qualitative_results?.length === 2, JSON.stringify(r.body).slice(0, 200));
  r = await fn("create-upload", child.token, { content_type: "application/pdf", patient_id: demoUser.id });
  const fam = r.body ?? {};
  if (fam.file_path) files.push(fam.file_path);
  await fetch(`${API}/storage/v1/object/upload/sign/reports/${fam.file_path}?token=${fam.upload_token}`, { method: "PUT",
    headers: { apikey: ANON, "Content-Type": "application/pdf" },
    body: textPdf(["SYNTHETIC TEST LAB", "Report Date: 20/11/2026", "Dengue NS1 Antigen   Positive", "Malaria Parasite (MP)   Not seen"]) });
  r = await fn("process-report", child.token, { report_id: fam.report_id, patient_id: demoUser.id });
  const w = Object.fromEntries((r.body?.qualitative_results ?? []).map((x) => [x.test_name, x.result]));
  check("online OCR 1.6 reads Positive/Negative words", r.status === 200 && w["Dengue NS1 Antigen"] === "positive" &&
    w["Malaria Parasite (Smear)"] === "negative", JSON.stringify(r.body));
  r = await fn("confirm-values", child.token, { report_id: fam.report_id, patient_id: demoUser.id, test_results: [],
    qualitative_results: (r.body?.qualitative_results ?? []).map(({ test_name, result, detail, test_date, lab_name }) => ({ test_name, result, detail, test_date, lab_name })) });
  check("family: child saves them in the parent's record", r.status === 200 && r.body?.qualitative_saved === 2, JSON.stringify(r.body));
  r = await fn("get-audit-log", demoUser.token, {});
  check("family: the parent's access log shows the child", (r.body?.entries ?? []).some((e) => e.actor_role === "family" && e.action === "family_confirm_values"),
    JSON.stringify(r.body).slice(0, 300));
  r = await fn("manage-family", demoUser.token, { action: "end", link_id: linkId });
  r = await fn("get-records", child.token, { patient_id: demoUser.id });
  check("family: after the parent ends it, access stops at once (403)", r.status === 403, `${r.status}`);

  // 5. Locked doors
  r = await fn("analyze-record", null, {});
  check("no login -> 401", r.status === 401, `${r.status}`);
  r = await fetch(`${API}/rest/v1/test_results?select=*`, { headers: { apikey: ANON, Authorization: `Bearer ${patient.token}` } });
  const direct = await r.json();
  check("RLS: direct table read returns nothing (until the security policies exist)", Array.isArray(direct) && direct.length === 0, JSON.stringify(direct));
} finally {
  // CLEAN-UP: files, then accounts (rows cascade)
  if (files.length) {
    const r = await fetch(`${API}/storage/v1/object/reports`, { method: "DELETE",
      headers: { ...admin, "Content-Type": "application/json" }, body: JSON.stringify({ prefixes: files.filter(Boolean) }) });
    check(`clean-up: ${files.length} uploaded file(s) deleted`, r.ok, `${r.status}`);
  }
  for (const id of users) {
    const r = await fetch(`${API}/auth/v1/admin/users/${id}`, { method: "DELETE", headers: admin });
    check("clean-up: synthetic account deleted", r.ok, `${r.status}`);
  }
  const left = await (await fetch(`${API}/rest/v1/reports?select=report_id&patient_id=in.(${users.join(",")})`, { headers: admin })).json();
  check("clean-up: no rows left behind", Array.isArray(left) && left.length === 0, JSON.stringify(left));
}
console.log(`\n${passed} passed, ${failed} failed`);
process.exit(failed ? 1 : 0);
