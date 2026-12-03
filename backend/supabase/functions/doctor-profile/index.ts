// doctor-profile (owner: Member 2): a doctor reads or edits their own profile and sees their verification.
//
// Who:      a DOCTOR (own profile only).
// Request   {}  -> read only
//           { "display_name", "registration_number", "council", "hospital" }  -> save (all four sent;
//           hospital may be "")
// Response  { "profile": { display_name, registration_number, council, hospital, verified, profile_updated_at },
//             "verification_reset": true|false }   (only when saving)
// Rule:     changing the name, registration number or council of a VERIFIED doctor removes the
//           verification: an admin checks the new details again (logged as doctor_verification_reset).
// Errors:   400 invalid_name / invalid_registration / invalid_council / invalid_hospital,
//           401, 403 not_allowed, 409 registration_taken

import { handle, HttpError, json, readJson } from "../_shared/http.ts";
import { adminClient, requireCaller } from "../_shared/auth.ts";
import { callDb } from "../_security/security.ts";

const FIELDS = ["display_name", "registration_number", "council", "hospital"] as const;

Deno.serve(handle(async (req) => {
  const caller = await requireCaller(req, ["doctor"]);
  const body = await readJson(req).catch(() => ({} as Record<string, unknown>));
  const db = adminClient();

  let reset = false;
  if (FIELDS.some((f) => f in body)) {
    for (const f of FIELDS) {
      if (typeof body[f] !== "string" && !(f === "hospital" && (body[f] === undefined || body[f] === null))) {
        throw new HttpError(400, "invalid_input", `${f} must be text.`);
      }
    }
    const rows = await callDb<{ verification_reset: boolean }[]>("doctor_update_profile", {
      p_doctor: caller.userId,
      p_display_name: body.display_name,
      p_registration_number: body.registration_number,
      p_council: body.council,
      p_hospital: body.hospital ?? "",
    });
    reset = !!rows?.[0]?.verification_reset;
  }

  const { data, error } = await db.from("doctors")
    .select("display_name, registration_number, council, hospital, verified, profile_updated_at")
    .eq("id", caller.userId).single();
  if (error || !data) throw new Error("doctor_lookup_failed");
  return json({ profile: data, ...(FIELDS.some((f) => f in body) ? { verification_reset: reset } : {}) });
}));
