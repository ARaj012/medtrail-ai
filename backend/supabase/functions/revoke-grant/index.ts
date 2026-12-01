// revoke-grant (owner: Member 3): a PATIENT ends a doctor's access at once
// (an active or unscanned QR consent, or an emergency session).
//
// Request  { "grant_id": "<uuid from list-grants>" }
// Response { "revoked": true }
// Errors:  400 invalid_input (grant_id), 401, 403, 404 grant_not_found (not yours or already revoked)
// Logged:  'grant_revoked'

import { handle, HttpError, json, readJson } from "../_shared/http.ts";
import { requireCaller } from "../_shared/auth.ts";
import { callDb, requireUuid } from "../_security/security.ts";

Deno.serve(handle(async (req) => {
  const caller = await requireCaller(req, ["patient"]);
  const grantId = requireUuid((await readJson(req)).grant_id, "grant_id");
  const ok = await callDb<boolean>("revoke_grant", { p_patient: caller.userId, p_grant: grantId });
  if (!ok) throw new HttpError(404, "grant_not_found", "No active grant with this grant_id in your account.");
  return json({ revoked: true });
}));
