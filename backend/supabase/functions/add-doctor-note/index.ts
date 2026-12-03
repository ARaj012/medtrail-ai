// add-doctor-note (owner: Member 2): a doctor writes a visit note in a patient's record.
//
// Who:      a VERIFIED DOCTOR with the patient's ACTIVE consent (QR or approved emergency access).
// Request   { "patient_id": "<uuid>", "note": "BP medicine continue, HbA1c after 3 months" }  (1-1000 characters)
// Response  { "id", "created_at" }
// Rules:    notes are append-only (no edit, no delete); at most 20 per doctor per patient per day.
//           The note and its audit row ('note_added') are written in ONE transaction: no log, no note.
//           The patient sees the note in their record; other doctors see it only with their own consent.
// Errors:   400 invalid_input / invalid_note, 401, 403 not_allowed / not_verified / no_consent, 429 too_many_notes

import { handle, json, readJson } from "../_shared/http.ts";
import { requireCaller } from "../_shared/auth.ts";
import { callDb, requireUuid } from "../_security/security.ts";

Deno.serve(handle(async (req) => {
  const caller = await requireCaller(req, ["doctor"]);
  const body = await readJson(req);
  const patientId = requireUuid(body.patient_id, "patient_id");
  const rows = await callDb<{ id: number; created_at: string }[]>("add_doctor_note", {
    p_doctor: caller.userId, p_patient: patientId, p_note: typeof body.note === "string" ? body.note : "",
  });
  return json(rows[0]);
}));
