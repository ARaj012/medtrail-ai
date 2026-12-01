// nominee-respond (owner: Member 3): used by a NOMINEE after logging in with an email code.
// Any MedTrail account works (a nominee who logs in for the first time gets an empty patient
// account); what counts is that the login proves they own the nominee email address.
//
// Request  { "action": "confirm" }   "yes, I am the nominee for every patient who added my email"
//          -> { "confirmed": <how many patients> }
//          { "action": "list" }      pending emergency requests I can answer
//          -> { "requests": [ { request_id, patient_id, doctor_id, doctor_registration_number,
//                              doctor_hospital, reason, created_at, expires_at } ] }
//          { "action": "approve" | "deny", "request_id": "<uuid>" }
//          -> { "request_id", "approved": true | false, "expires_at" }   approved = 4 hours of access
// Errors:  400 invalid_input (action / request_id), 401, 403 not_nominee / email_not_confirmed,
//          409 request_not_pending
// Logged:  'nominee_verified', 'break_glass' (approved), 'break_glass_denied'

import { handle, HttpError, json, readJson } from "../_shared/http.ts";
import { callDb, requireUser, requireUuid } from "../_security/security.ts";

Deno.serve(handle(async (req) => {
  const user = await requireUser(req);
  const body = await readJson(req);
  switch (body.action) {
    case "confirm": {
      const n = await callDb<number>("confirm_nominee", { p_user: user.userId });
      return json({ confirmed: n });
    }
    case "list": {
      const rows = await callDb<unknown[]>("list_break_glass_requests", { p_user: user.userId });
      return json({ requests: rows ?? [] });
    }
    case "approve":
    case "deny": {
      const requestId = requireUuid(body.request_id, "request_id");
      const rows = await callDb<{ request_id: string; approved: boolean; expires_at: string }[]>(
        "respond_break_glass", { p_user: user.userId, p_request: requestId, p_approve: body.action === "approve" });
      const r = rows[0];
      return json({ request_id: r.request_id, approved: r.approved, expires_at: r.expires_at });
    }
    default:
      throw new HttpError(400, "invalid_input", "action must be 'confirm', 'list', 'approve' or 'deny'.");
  }
}));
