// manage-nominees (owner: Member 3): a PATIENT manages emergency contacts (max 3).
// A nominee can approve break-the-glass emergency access only after they VERIFY their email:
// they log in to MedTrail with an email code (any account type) and call nominee-respond
// with { "action": "confirm" }.
//
// Request  { "action": "list" }                          (default)
//          { "action": "add", "email": "someone@example.com" }
//          { "action": "remove", "nominee_id": "<uuid>" }
// Response { "nominees": [ { id, email, verified, verified_at, created_at } ] }  (after the change)
// Errors:  400 invalid_input / invalid_email / self_nominee, 401, 403, 404 nominee_not_found,
//          409 already_added / too_many_nominees
// Logged:  'nominee_added', 'nominee_removed'

import { handle, HttpError, json, readJson } from "../_shared/http.ts";
import { adminClient, requireCaller } from "../_shared/auth.ts";
import { callDb, requireUuid } from "../_security/security.ts";

Deno.serve(handle(async (req) => {
  const caller = await requireCaller(req, ["patient"]);
  const body = await readJson(req).catch(() => ({} as Record<string, unknown>));
  const action = body.action ?? "list";

  if (action === "add") {
    if (typeof body.email !== "string" || body.email.length > 254) {
      throw new HttpError(400, "invalid_email", "email must be a valid email address.");
    }
    await callDb("add_nominee", { p_patient: caller.userId, p_email: body.email });
  } else if (action === "remove") {
    const id = requireUuid(body.nominee_id, "nominee_id");
    const ok = await callDb<boolean>("remove_nominee", { p_patient: caller.userId, p_nominee: id });
    if (!ok) throw new HttpError(404, "nominee_not_found", "No nominee with this nominee_id in your account.");
  } else if (action !== "list") {
    throw new HttpError(400, "invalid_input", "action must be 'list', 'add' or 'remove'.");
  }

  const { data, error } = await adminClient().from("nominees")
    .select("id, email, verified, verified_at, created_at").eq("patient_id", caller.userId).order("created_at");
  if (error) throw new Error("nominees_lookup_failed");
  return json({ nominees: data ?? [] });
}));
