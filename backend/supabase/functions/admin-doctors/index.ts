// admin-doctors (owner: Member 2 / Member 3): MedTrail admins check and verify doctor accounts.
//
// Who:      any logged-in patient or doctor; everything except "status" needs a row in public.admins
//           (added with SQL by the project owner, never from the website).
// Request   { "action": "status" }                         -> { "is_admin": true|false }   (never refused)
//           { "action": "list" }                           -> { "doctors": [ { id, email, display_name,
//                                                              registration_number, council, hospital, verified,
//                                                              created_at, profile_updated_at } ] } pending first
//           { "action": "verify" | "unverify", "doctor_id" } -> { "doctor_id", "verified" }
// Rules:    an admin cannot verify themselves; verifying needs name, registration number and council.
//           Every change is in the audit log with the admin as actor (doctor_verified / doctor_unverified).
// Errors:   400 invalid_input, 401, 403 not_admin / self_verify, 404 doctor_not_found, 409 profile_incomplete

import { handle, HttpError, json, readJson } from "../_shared/http.ts";
import { requireCaller } from "../_shared/auth.ts";
import { callDb, requireUuid } from "../_security/security.ts";

Deno.serve(handle(async (req) => {
  const caller = await requireCaller(req, ["patient", "doctor"]);
  const body = await readJson(req);
  const action = body.action;

  if (action === "status") {
    return json({ is_admin: await callDb<boolean>("is_admin", { p_user: caller.userId }) === true });
  }
  if (action === "list") {
    return json({ doctors: await callDb<unknown[]>("admin_list_doctors", { p_admin: caller.userId }) ?? [] });
  }
  if (action === "verify" || action === "unverify") {
    const doctorId = requireUuid(body.doctor_id, "doctor_id");
    const verified = await callDb<boolean>("admin_set_doctor_verified", {
      p_admin: caller.userId, p_doctor: doctorId, p_verified: action === "verify",
    });
    return json({ doctor_id: doctorId, verified });
  }
  throw new HttpError(400, "invalid_input", "action must be status, list, verify or unverify.");
}));
