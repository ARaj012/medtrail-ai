// Local test for the create-upload Edge Function. LOCAL STACK ONLY, synthetic users only.
// Run from backend/:   node tests/create-upload.test.mjs
// Needs: `npx supabase start` and `npx supabase functions serve` running.

import { execSync } from "node:child_process";
import { randomBytes } from "node:crypto";

const status = JSON.parse(execSync("npx supabase status -o json", { encoding: "utf8", stdio: ["ignore", "pipe", "ignore"] }));
const API = status.API_URL ?? "http://127.0.0.1:54321";
if (!/^http:\/\/(127\.0\.0\.1|localhost)/.test(API)) throw new Error("Refusing to run: not the local stack.");
const SERVICE = status.SERVICE_ROLE_KEY ?? status.SECRET_KEY;
const ANON = status.ANON_KEY ?? status.PUBLISHABLE_KEY;

let passed = 0, failed = 0;
function check(name, ok, detail = "") {
  console.log(`${ok ? "PASS" : "FAIL"}  ${name}${ok ? "" : "  -> " + detail}`);
  ok ? passed++ : failed++;
}

async function makeUser(role) {
  const email = `syn-${role}-${Date.now()}@example.test`;
  const password = randomBytes(12).toString("hex"); // throwaway, local only
  const meta = role === "doctor" ? { role: "doctor", registration_number: `SYN-${Date.now()}` } : {};
  let r = await fetch(`${API}/auth/v1/admin/users`, {
    method: "POST",
    headers: { apikey: SERVICE, Authorization: `Bearer ${SERVICE}`, "Content-Type": "application/json" },
    body: JSON.stringify({ email, password, email_confirm: true, user_metadata: meta }),
  });
  if (!r.ok) throw new Error(`create user failed ${r.status}`);
  r = await fetch(`${API}/auth/v1/token?grant_type=password`, {
    method: "POST",
    headers: { apikey: ANON, "Content-Type": "application/json" },
    body: JSON.stringify({ email, password }),
  });
  const s = await r.json();
  return { token: s.access_token, id: s.user.id };
}

const call = (token, body) =>
  fetch(`${API}/functions/v1/create-upload`, {
    method: "POST",
    headers: { "Content-Type": "application/json", apikey: ANON, ...(token ? { Authorization: `Bearer ${token}` } : {}) },
    body: JSON.stringify(body),
  });

const patient = await makeUser("patient");
const doctor = await makeUser("doctor");

// 1. Happy path
let r = await call(patient.token, { content_type: "application/pdf", report_date: "2026-10-20", facility: "City Diagnostics" });
let out = await r.json();
check("patient gets an upload link (200)", r.status === 200, JSON.stringify(out));
check("report_id looks like R-xxxxxxxxxxxx", /^R-[0-9a-f]{12}$/.test(out.report_id ?? ""), out.report_id);
check("file path is <patient_id>/<report_id>.pdf", out.file_path === `${patient.id}/${out.report_id}.pdf`, out.file_path);

// 2. Upload a tiny synthetic PDF with the upload token (same call as uploadToSignedUrl in supabase-js)
const pdf = Buffer.from("%PDF-1.4\n% synthetic MedTrail test file\n%%EOF\n");
const uploadUrl = `${API}/storage/v1/object/upload/sign/reports/${out.file_path}?token=${out.upload_token}`;
const put = () => fetch(uploadUrl, { method: "PUT", headers: { apikey: ANON, "Content-Type": "application/pdf" }, body: pdf });
r = await put();
check("file uploads with the upload token", r.ok, `${r.status} ${await r.text()}`);

// 3. The same token cannot be used to overwrite the file
r = await put();
check("upload token cannot overwrite the file", !r.ok, `${r.status}`);

// 4. The report row exists with the right owner and path
r = await fetch(`${API}/rest/v1/reports?report_id=eq.${out.report_id}&select=patient_id,file_path,status`, {
  headers: { apikey: SERVICE, Authorization: `Bearer ${SERVICE}` },
});
const [row] = await r.json();
check("reports row saved (owner, path, status=uploaded)",
  row?.patient_id === patient.id && row?.file_path === out.file_path && row?.status === "uploaded", JSON.stringify(row));

// 5. RLS: the patient cannot read reports directly yet (no policy until the security module adds one)
r = await fetch(`${API}/rest/v1/reports?select=report_id`, { headers: { apikey: ANON, Authorization: `Bearer ${patient.token}` } });
const direct = await r.json();
check("RLS blocks direct table reads (empty list)", Array.isArray(direct) && direct.length === 0, JSON.stringify(direct));

// 6. Rejections
r = await call(null, { content_type: "application/pdf" });
check("no login -> 401", r.status === 401, `${r.status}`);
r = await call("not-a-real-token", { content_type: "application/pdf" });
check("fake token -> 401", r.status === 401, `${r.status}`);
// Dec 2026: a doctor may upload only for a patient who gave consent (tests/symptoms-followups.test.mjs)
r = await call(doctor.token, { content_type: "application/pdf", patient_id: patient.id });
check("unverified doctor without consent cannot upload for a patient -> 403", r.status === 403, `${r.status}`);
r = await call(patient.token, { content_type: "text/html" });
check("wrong file type -> 400", r.status === 400, `${r.status}`);
r = await call(patient.token, { content_type: "image/png", report_date: "20-10-2026" });
check("bad date -> 400", r.status === 400, `${r.status}`);

console.log(`\n${passed} passed, ${failed} failed`);
process.exit(failed ? 1 : 0);
