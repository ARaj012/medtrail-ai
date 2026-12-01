// create-consent-qr (owner: Member 3): a PATIENT gives a doctor 24-hour access by showing a QR code.
//
// Request  {}
// Response { "token": "<43 characters>", "grant_id", "expires_at", "token_expires_at" }
//   Put the token in a QR code (as text, or inside a link to the doctor's scan page).
//   The QR must be scanned within 15 minutes (token_expires_at); access ends at expires_at (24 h).
//   The token is shown ONCE: only its SHA-256 hash is stored, so it cannot be shown again.
// Errors:  401, 403 (not a patient), 429 too_many_pending (5 unused QR codes)
// Logged:  'grant_created'

import { handle, json } from "../_shared/http.ts";
import { requireCaller } from "../_shared/auth.ts";
import { callDb, newToken, sha256Hex } from "../_security/security.ts";

Deno.serve(handle(async (req) => {
  const caller = await requireCaller(req, ["patient"]);
  const token = newToken();
  const rows = await callDb<{ grant_id: string; expires_at: string; token_expires_at: string }[]>(
    "create_qr_grant", { p_patient: caller.userId, p_token_hash: await sha256Hex(token) });
  const g = rows[0];
  return json({ token, grant_id: g.grant_id, expires_at: g.expires_at, token_expires_at: g.token_expires_at });
}));
