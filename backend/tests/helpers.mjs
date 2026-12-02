// Shared helpers for the local backend tests. LOCAL STACK ONLY, synthetic users only.
import { execSync } from "node:child_process";
import { randomBytes } from "node:crypto";

const status = JSON.parse(execSync("npx supabase status -o json", { encoding: "utf8", stdio: ["ignore", "pipe", "ignore"] }));
export const API = status.API_URL ?? "http://127.0.0.1:54321";
if (!/^http:\/\/(127\.0\.0\.1|localhost)/.test(API)) throw new Error("Refusing to run: not the local stack.");
export const SERVICE = status.SERVICE_ROLE_KEY ?? status.SECRET_KEY;
export const ANON = status.ANON_KEY ?? status.PUBLISHABLE_KEY;

let passed = 0, failed = 0;
export function check(name, ok, detail = "") {
  console.log(`${ok ? "PASS" : "FAIL"}  ${name}${ok ? "" : "  -> " + detail}`);
  ok ? passed++ : failed++;
}
export function finish() {
  console.log(`\n${passed} passed, ${failed} failed`);
  process.exit(failed ? 1 : 0);
}

/** Creates a synthetic user (patient or doctor) and returns its access token and id. */
export async function makeUser(role) {
  const email = `syn-${role}-${Date.now()}-${randomBytes(3).toString("hex")}@example.test`;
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
  return { token: s.access_token, id: s.user.id, email };
}

/** A small digital PDF holding these text lines (synthetic test reports; pdfplumber reads it exactly). */
export function textPdf(lines) {
  const esc = (s) => s.replace(/\\/g, "\\\\").replace(/\(/g, "\\(").replace(/\)/g, "\\)");
  const content = "BT /F1 12 Tf 50 750 Td " + lines.map((l) => `(${esc(l)}) Tj 0 -20 Td`).join(" ") + " ET";
  const objs = [
    "<< /Type /Catalog /Pages 2 0 R >>",
    "<< /Type /Pages /Kids [3 0 R] /Count 1 >>",
    "<< /Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] /Contents 4 0 R /Resources << /Font << /F1 5 0 R >> >> >>",
    `<< /Length ${content.length} >>\nstream\n${content}\nendstream`,
    "<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>",
  ];
  let out = "%PDF-1.4\n";
  const offsets = [];
  objs.forEach((o, i) => {
    offsets.push(out.length);
    out += `${i + 1} 0 obj\n${o}\nendobj\n`;
  });
  const xref = out.length;
  out += `xref\n0 ${objs.length + 1}\n0000000000 65535 f \n` + offsets.map((o) => `${String(o).padStart(10, "0")} 00000 n \n`).join("");
  out += `trailer\n<< /Size ${objs.length + 1} /Root 1 0 R >>\nstartxref\n${xref}\n%%EOF\n`;
  return Buffer.from(out, "latin1");
}

/** Calls an Edge Function; returns { status, body }. */
export async function fn(name, token, body) {
  const r = await fetch(`${API}/functions/v1/${name}`, {
    method: "POST",
    headers: { "Content-Type": "application/json", apikey: ANON, ...(token ? { Authorization: `Bearer ${token}` } : {}) },
    body: JSON.stringify(body),
  });
  let json = null;
  try { json = await r.json(); } catch { /* empty */ }
  return { status: r.status, body: json };
}

/** Uploads bytes with an upload token (same as uploadToSignedUrl in supabase-js). */
export function uploadFile(filePath, token, bytes, contentType) {
  return fetch(`${API}/storage/v1/object/upload/sign/reports/${filePath}?token=${token}`, {
    method: "PUT", headers: { apikey: ANON, "Content-Type": contentType }, body: bytes,
  });
}

/** Uploads a tiny synthetic PDF. */
export function uploadPdf(filePath, token) {
  return uploadFile(filePath, token, Buffer.from("%PDF-1.4\n% synthetic MedTrail test file\n%%EOF\n"), "application/pdf");
}

/** Admin read through the REST API (bypasses RLS) - for checking results only. */
export async function adminSelect(table, query) {
  const r = await fetch(`${API}/rest/v1/${table}?${query}`, { headers: { apikey: SERVICE, Authorization: `Bearer ${SERVICE}` } });
  return r.json();
}
