// redeem-consent-qr (owner: Member 3): a VERIFIED DOCTOR scans a patient's QR code.
//
// Request  { "token": "<the text from the QR code>" }
// Response { "patient_id", "grant_id", "expires_at" }   then call get-records with that patient_id
// Errors:  400 invalid_input (token), 401, 403 not_allowed (not a doctor) / not_verified,
//          404 invalid_token (unknown, already used, expired or revoked: one answer for all)
// Each token works ONCE. Logged: 'grant_redeemed'

import { handle, HttpError, json, readJson } from "../_shared/http.ts";
import { requireCaller } from "../_shared/auth.ts";
import { callDb, sha256Hex } from "../_security/security.ts";

const TOKEN_RE = /^[A-Za-z0-9_-]{43}$/;

Deno.serve(handle(async (req) => {
  const caller = await requireCaller(req, ["doctor"]);
  const body = await readJson(req);
  const token = typeof body.token === "string" ? body.token.trim() : "";
  if (!TOKEN_RE.test(token)) throw new HttpError(400, "invalid_input", "token is missing or invalid.");
  const rows = await callDb<{ grant_id: string; patient_id: string; expires_at: string }[]>(
    "redeem_qr_grant", { p_doctor: caller.userId, p_token_hash: await sha256Hex(token) });
  const g = rows[0];
  return json({ patient_id: g.patient_id, grant_id: g.grant_id, expires_at: g.expires_at });
}));
