// request-break-glass (owner: Member 3): emergency access for a VERIFIED DOCTOR.
//
// Works only if the patient turned on emergency access (update-profile: emergency_profile_on = true)
// and has at least one VERIFIED nominee. Each verified nominee is emailed a MedTrail login code;
// the nominee logs in with it and approves or denies with nominee-respond. The request waits
// 30 minutes; once approved, the doctor sees the record (get-records) for 4 hours.
// Every step and every view is logged (views during the session carry "break_glass": true).
//
// Request  { "patient_id": "<uuid>", "reason": "Unconscious in ER, need allergy list" }  (5-500 chars)
// Response { "request_id", "expires_at", "nominees_notified": <number of emails sent> }
//          (nominee email addresses are never shown to the doctor)
// Errors:  400 invalid_input (patient_id) / invalid_reason, 401, 403 not_allowed / not_verified /
//          emergency_off, 404 patient_not_found, 409 no_nominee / already_pending / already_has_access
// Logged:  'break_glass_requested'

import { createClient } from "npm:@supabase/supabase-js@2";
import { handle, HttpError, json, readJson } from "../_shared/http.ts";
import { requireCaller } from "../_shared/auth.ts";
import { callDb, requireUuid } from "../_security/security.ts";

Deno.serve(handle(async (req) => {
  const caller = await requireCaller(req, ["doctor"]);
  const body = await readJson(req);
  const patientId = requireUuid(body.patient_id, "patient_id");
  if (typeof body.reason !== "string" || body.reason.trim().length < 5 || body.reason.length > 500) {
    throw new HttpError(400, "invalid_reason", "reason must be 5-500 characters.");
  }
  const rows = await callDb<{ request_id: string; expires_at: string; nominee_emails: string[] }[]>(
    "request_break_glass", { p_doctor: caller.userId, p_patient: patientId, p_reason: body.reason });
  const r = rows[0];

  // Email each verified nominee a login code (the normal MedTrail login email) with a public client.
  // A failure (e.g. the one-email-per-minute limit) is only counted: the nominee can also ask for
  // a code themselves on the MedTrail login page.
  const anonKey = Deno.env.get("SUPABASE_ANON_KEY") ?? "";
  let sent = 0;
  if (anonKey) {
    const pub = createClient(Deno.env.get("SUPABASE_URL")!, anonKey, {
      auth: { persistSession: false, autoRefreshToken: false },
    });
    for (const email of r.nominee_emails ?? []) {
      const { error } = await pub.auth.signInWithOtp({ email, options: { shouldCreateUser: true } });
      if (!error) sent++;
      else console.error("nominee_email_failed", error.status ?? "unknown"); // no address in logs
    }
  }
  return json({ request_id: r.request_id, expires_at: r.expires_at, nominees_notified: sent });
}));
