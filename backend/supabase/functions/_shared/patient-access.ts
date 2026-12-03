// Whose record is this request about? (owner: Member 2)
//
// A patient normally works on their OWN record. In family mode a patient may also send
// "patient_id" of a parent who invited them and whose invitation they accepted:
//   view   -> needs an ACTIVE family link (family_has_access)
//   upload -> needs an ACTIVE link with can_upload = true
// Every family action is written to the parent's access log; if it cannot be logged the
// request is refused (same rule as for doctors).
// A DOCTOR must always send "patient_id": they need to be verified and have the patient's ACTIVE
// consent (QR or approved emergency access); the action is logged as doctor_* (family_* renamed).

import { HttpError } from "./http.ts";
import { adminClient, type Caller } from "./auth.ts";

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export interface PatientAccess {
  patientId: string;
  via: "self" | "family" | "doctor";
}

/** The patient this request is about: the caller, or a family member's parent after the access check. */
export async function resolvePatient(
  caller: Caller,
  requested: unknown,
  need: "view" | "upload",
  action: string,
  detail: Record<string, unknown> = {},
): Promise<PatientAccess> {
  if (caller.role === "doctor") return await resolveForDoctor(caller, requested, action, detail);
  if (requested === undefined || requested === null || requested === "" || requested === caller.userId) {
    return { patientId: caller.userId, via: "self" };
  }
  if (caller.role !== "patient" || typeof requested !== "string" || !UUID_RE.test(requested)) {
    throw new HttpError(400, "invalid_input", "patient_id is invalid.");
  }
  const db = adminClient();
  const { data: allowed, error } = await db.rpc("family_has_access", {
    p_member: caller.userId, p_patient: requested.toLowerCase(), p_need_upload: need === "upload",
  });
  if (error || allowed !== true) {
    throw new HttpError(403, "no_family_access", need === "upload"
      ? "You are not allowed to upload for this person. They can allow it on their Family page."
      : "You do not have family access to this record.");
  }
  const { error: logError } = await db.rpc("log_access", {
    p_actor: caller.userId, p_patient: requested.toLowerCase(), p_action: action, p_detail: { ...detail, via: "family" },
  });
  if (logError) throw new HttpError(403, "audit_unavailable", "This action cannot be recorded in the access log, so it is not allowed.");
  return { patientId: requested.toLowerCase(), via: "family" };
}

/** Doctor: verified + active consent + logged (doctor_* action), or refused. */
async function resolveForDoctor(caller: Caller, requested: unknown, action: string, detail: Record<string, unknown>): Promise<PatientAccess> {
  if (typeof requested !== "string" || !UUID_RE.test(requested)) {
    throw new HttpError(400, "invalid_input", "patient_id is missing or invalid.");
  }
  const patientId = requested.toLowerCase();
  const db = adminClient();
  const { data: doctor } = await db.from("doctors").select("verified").eq("id", caller.userId).single();
  if (!doctor?.verified) throw new HttpError(403, "not_verified", "Your doctor account is not verified yet.");
  const { data: allowed, error } = await db.rpc("doctor_has_access", { p_doctor: caller.userId, p_patient: patientId });
  if (error || allowed !== true) throw new HttpError(403, "no_consent", "You need the patient's active consent to do this.");
  const { error: logError } = await db.rpc("log_access", {
    p_actor: caller.userId, p_patient: patientId, p_action: action.replace(/^family_/, "doctor_"), p_detail: { ...detail, via: "doctor" },
  });
  if (logError) throw new HttpError(403, "audit_unavailable", "This action cannot be recorded in the access log, so it is not allowed.");
  return { patientId, via: "doctor" };
}
