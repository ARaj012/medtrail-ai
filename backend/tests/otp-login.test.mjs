// Local test of EMAIL OTP LOGIN, the way the website will do it. Synthetic addresses only.
// Emails are caught by the local Mailpit inbox (http://127.0.0.1:54324), nothing is really sent.
// Run from backend/:   node tests/otp-login.test.mjs
// Website code equivalent:
//   await supabase.auth.signInWithOtp({ email, options: { shouldCreateUser: true, data: { role: "doctor" } } })
//   await supabase.auth.verifyOtp({ email, token: "123456", type: "email" })
import { randomBytes } from "node:crypto";
import { adminSelect, ANON, API, check, finish, fn } from "./helpers.mjs";

const MAILPIT = "http://127.0.0.1:54324";
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

async function requestCode(email, data = {}) {
  return fetch(`${API}/auth/v1/otp`, {
    method: "POST", headers: { apikey: ANON, "Content-Type": "application/json" },
    body: JSON.stringify({ email, create_user: true, data }),
  });
}
async function readEmail(email) {
  for (let i = 0; i < 20; i++) {
    const list = await (await fetch(`${MAILPIT}/api/v1/search?query=${encodeURIComponent(`to:"${email}"`)}`)).json();
    if (list.messages?.length) {
      const msg = await (await fetch(`${MAILPIT}/api/v1/message/${list.messages[0].ID}`)).json();
      return msg;
    }
    await sleep(500);
  }
  return null;
}
async function verify(email, token) {
  const r = await fetch(`${API}/auth/v1/verify`, {
    method: "POST", headers: { apikey: ANON, "Content-Type": "application/json" },
    body: JSON.stringify({ type: "email", email, token }),
  });
  return { status: r.status, body: await r.json() };
}

const tag = `${Date.now()}-${randomBytes(3).toString("hex")}`;
const patientEmail = `syn-otp-patient-${tag}@example.test`;
const doctorEmail = `syn-otp-doctor-${tag}@example.test`;

// 1. New patient asks for a code
let r = await requestCode(patientEmail);
check("code requested (200)", r.status === 200, `${r.status} ${await r.text()}`);
let mail = await readEmail(patientEmail);
const code = (mail?.HTML ?? "").match(/>\s*(\d{6})\s*</)?.[1];
check("email arrives with subject 'Your MedTrail login code'", mail?.Subject === "Your MedTrail login code", mail?.Subject);
check("email holds a 6-digit code, not a link", !!code && !/token_hash|\/verify\?/.test(mail?.HTML ?? ""), (mail?.HTML ?? "").slice(0, 200));

// 2. Wrong code is refused, right code logs in
r = await verify(patientEmail, code === "000000" ? "111111" : "000000");
check("wrong code refused", r.status >= 400, `${r.status}`);
r = await verify(patientEmail, code);
const patientToken = r.body?.access_token;
check("right code gives a login session", r.status === 200 && !!patientToken, JSON.stringify(r.body).slice(0, 200));
const patientId = r.body?.user?.id;
const [prow] = await adminSelect("patients", `id=eq.${patientId}&select=id`);
check("a patients row was created automatically", prow?.id === patientId);

// 3. The same code cannot be used twice
r = await verify(patientEmail, code);
check("code works only once", r.status >= 400, `${r.status}`);

// 4. Asking for codes again and again within a minute is limited
const spamEmail = `syn-otp-spam-${tag}@example.test`;
await requestCode(spamEmail);
r = await requestCode(spamEmail);
check("second request within 60 s is limited (429)", r.status === 429, `${r.status}`);

// 5. The session works with the backend
r = await fn("create-upload", patientToken, { content_type: "application/pdf" });
check("OTP session can call create-upload", r.status === 200, JSON.stringify(r.body));

// 6. A doctor signs up the same way, with role metadata
r = await requestCode(doctorEmail, { role: "doctor", registration_number: `SYN-${tag}`, hospital: "Demo Hospital" });
mail = await readEmail(doctorEmail);
const dcode = (mail?.HTML ?? "").match(/>\s*(\d{6})\s*</)?.[1];
r = await verify(doctorEmail, dcode);
const doctorId = r.body?.user?.id;
const [drow] = await adminSelect("doctors", `id=eq.${doctorId}&select=id,verified,hospital`);
check("doctor login creates an UNVERIFIED doctors row", drow?.id === doctorId && drow?.verified === false && drow?.hospital === "Demo Hospital", JSON.stringify(drow));
const [notPatient] = await adminSelect("patients", `id=eq.${doctorId}&select=id`);
check("doctor is not also a patient", !notPatient);

// 7. Password sign-up cannot skip email proof
r = await fetch(`${API}/auth/v1/signup`, {
  method: "POST", headers: { apikey: ANON, "Content-Type": "application/json" },
  body: JSON.stringify({ email: `syn-pw-${tag}@example.test`, password: randomBytes(12).toString("hex") }),
});
const pw = await r.json();
check("password sign-up gets NO session until the email is confirmed", !pw.access_token, JSON.stringify(pw).slice(0, 200));

finish();
