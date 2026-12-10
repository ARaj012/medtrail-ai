// Shared helpers for the security module functions (consent, nominees, break-the-glass, audit).
// Rule: never log request bodies, tokens or emails. Log only short error codes.

import { HttpError } from "../_shared/http.ts";
import { adminClient } from "../_shared/auth.ts";

export const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** Required uuid field; 400 naming the field otherwise. */
export function requireUuid(value: unknown, field: string): string {
  if (typeof value !== "string" || !UUID_RE.test(value)) {
    throw new HttpError(400, "invalid_input", `${field} is missing or invalid.`);
  }
  return value.toLowerCase();
}

/** SHA-256 of a string as 64 hex characters. Only this hash of a QR token is ever stored. */
export async function sha256Hex(text: string): Promise<string> {
  const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(text));
  return Array.from(new Uint8Array(digest), (b) => b.toString(16).padStart(2, "0")).join("");
}

/** A random one-time token (32 bytes, base64url, 43 characters) to put in a QR code. */
export function newToken(): string {
  const bytes = crypto.getRandomValues(new Uint8Array(32));
  return btoa(String.fromCharCode(...bytes)).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}

// Short codes raised by the database functions -> clean answers for the website.
const DB_ERRORS: Record<string, [number, string]> = {
  not_verified: [403, "Your doctor account is not verified yet."],
  patient_not_found: [404, "Patient not found."],
  invalid_token: [404, "This QR code is not valid: it is unknown, already used, expired or revoked."],
  too_many_pending: [429, "You already have 5 unused QR codes. Wait 15 minutes or revoke one."],
  invalid_email: [400, "email must be a valid email address."],
  self_nominee: [400, "email: you cannot be your own nominee."],
  already_added: [409, "This nominee is already added."],
  too_many_nominees: [409, "You can have at most 3 nominees. Remove one first."],
  email_not_confirmed: [403, "Your email address is not confirmed. Log in with an email code first."],
  invalid_reason: [400, "reason must be 5-500 characters."],
  emergency_off: [403, "This patient has not turned on emergency access."],
  no_nominee: [409, "This patient has no verified nominee who could approve emergency access."],
  already_has_access: [409, "You already have access to this patient."],
  already_pending: [409, "You already have a pending emergency request for this patient."],
  not_nominee: [403, "You are not a verified nominee for this request."],
  request_not_pending: [409, "This request is no longer waiting (approved, denied or expired)."],
  invalid_input: [400, "approve must be true or false."],
  // doctor tools (doctor-profile, admin-doctors, add-doctor-note)
  not_a_doctor: [403, "Only a doctor account can do this."],
  invalid_name: [400, "Name: 2-80 characters, as in the medical register."],
  invalid_registration: [400, "Registration number: 2-30 letters, digits, spaces or / . -"],
  invalid_council: [400, "Council: 2-80 characters, e.g. Karnataka Medical Council."],
  invalid_hospital: [400, "Hospital: at most 120 characters."],
  registration_taken: [409, "Another doctor account already uses this registration number."],
  not_admin: [403, "Only a MedTrail admin can do this."],
  self_verify: [403, "You cannot verify your own doctor account."],
  doctor_not_found: [404, "Doctor not found."],
  profile_incomplete: [409, "This doctor has not filled in name, registration number and council yet."],
  no_consent: [403, "You need the patient's active consent to do this."],
  invalid_note: [400, "A note must be 1-1000 characters."],
  too_many_notes: [429, "At most 20 notes per patient per day."],
  // doctor visits (doctor-visits)
  invalid_date: [400, "visit_date must be a date in the last 365 days, not in the future."],
  invalid_age_group: [400, "age_group must be 0-17, 18-40, 41-60 or 61+."],
  invalid_sex: [400, "sex must be male or female."],
  too_many_walk_ins: [429, "At most 300 walk-in visits per day."],
  walk_in_not_found: [404, "This walk-in visit was not found (only your own, within 24 hours, can be removed)."],
};

/** Calls a security database function; known problems become HttpErrors, others a 500. */
export async function callDb<T>(fn: string, args: Record<string, unknown>): Promise<T> {
  const { data, error } = await adminClient().rpc(fn, args);
  if (error) {
    const known = DB_ERRORS[error.message];
    if (known) throw new HttpError(known[0], error.message, known[1]);
    throw new Error(`${fn}_failed`);
  }
  return data as T;
}

/**
 * Any logged-in user with a confirmed email (used by nominees, who may have no patient/doctor role
 * of their own meaning here). Returns id and email. 401 otherwise.
 */
export async function requireUser(req: Request): Promise<{ userId: string; email: string }> {
  const header = req.headers.get("Authorization") ?? "";
  const token = header.startsWith("Bearer ") ? header.slice(7).trim() : "";
  if (!token) throw new HttpError(401, "not_logged_in", "Please log in.");
  const { data, error } = await adminClient().auth.getUser(token);
  if (error || !data?.user?.email) throw new HttpError(401, "not_logged_in", "Your login has expired. Please log in again.");
  if (!data.user.email_confirmed_at) {
    throw new HttpError(403, "email_not_confirmed", "Your email address is not confirmed. Log in with an email code first.");
  }
  return { userId: data.user.id, email: data.user.email.toLowerCase() };
}
