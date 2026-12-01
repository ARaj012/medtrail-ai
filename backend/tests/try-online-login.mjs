// Try a REAL email OTP login on the ONLINE project, by hand, with your own email.
// Run from backend/ in YOUR terminal:   node tests/try-online-login.mjs
// It sends a code to the email you type, asks you for the code, logs in, shows that a
// patient record was created, and then (if you say yes) deletes that test account again.
import { execSync } from "node:child_process";
import { createInterface } from "node:readline/promises";

const REF = "kmotcjgskbwdovseyzcz";
const API = `https://${REF}.supabase.co`;
const keys = JSON.parse(execSync(`npx supabase projects api-keys --project-ref ${REF} -o json`,
  { encoding: "utf8", stdio: ["ignore", "pipe", "ignore"] }));
const ANON = keys.find((k) => k.name === "anon").api_key;
const SERVICE = keys.find((k) => k.name === "service_role").api_key;
const rl = createInterface({ input: process.stdin, output: process.stdout });

const email = (await rl.question("Your email address: ")).trim();
let r = await fetch(`${API}/auth/v1/otp`, { method: "POST", headers: { apikey: ANON, "Content-Type": "application/json" },
  body: JSON.stringify({ email, create_user: true }) });
if (!r.ok) {
  console.log(`Could not send the code (HTTP ${r.status}): ${(await r.text()).slice(0, 200)}`);
  process.exit(1);
}
console.log("Code sent. Check your inbox (and the Spam folder) for 'Your MedTrail login code'.");

const code = (await rl.question("Type the 6-digit code: ")).trim();
r = await fetch(`${API}/auth/v1/verify`, { method: "POST", headers: { apikey: ANON, "Content-Type": "application/json" },
  body: JSON.stringify({ type: "email", email, token: code }) });
const session = await r.json();
if (!r.ok || !session.access_token) {
  console.log(`Login FAILED (HTTP ${r.status}): ${session.msg ?? session.error_description ?? session.message ?? ""}`);
  process.exit(1);
}
const id = session.user.id;
const [row] = await (await fetch(`${API}/rest/v1/patients?id=eq.${id}&select=id`,
  { headers: { apikey: SERVICE, Authorization: `Bearer ${SERVICE}` } })).json();
console.log("LOGIN WORKS.", row ? "A patient record was created automatically." : "WARNING: no patient record found.");

const del = (await rl.question("Delete this test account again? (Y/n): ")).trim().toLowerCase();
if (del !== "n") {
  r = await fetch(`${API}/auth/v1/admin/users/${id}`, { method: "DELETE", headers: { apikey: SERVICE, Authorization: `Bearer ${SERVICE}` } });
  console.log(r.ok ? "Test account deleted." : `Delete failed (HTTP ${r.status}).`);
}
rl.close();
