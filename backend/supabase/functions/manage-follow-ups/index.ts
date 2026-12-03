// manage-follow-ups (owner: Member 2): "come back after N days".
//
// Who:      DOCTOR with the patient's active consent sets a follow-up for that patient (logged 'follow_up_set');
//           PATIENT sees their follow-ups, notes their own, marks them done or cancels them;
//           FAMILY member with an active link can see them.
// Request   { "action": "list", "patient_id"? }  -> { "follow_ups": [ { id, due_date, reason, status, set_by,
//              email_reminder, doctor_name, doctor_hospital, mine (doctor: set by me), created_at } ] }
//           { "action": "add", "days"? | "due_date"?, "reason"?, "email_reminder"?, "patient_id" (doctor) }
//              -> { "follow_up" }   due date: today .. 365 days ahead (India time)
//           { "action": "done" | "cancel", "id", "patient_id"? }   patient: own; doctor: one they set
//           { "action": "set_email", "id", "email_reminder": bool }  patient only
// Reminder emails are sent by send-reminders (the day before and on the day) and contain no health details.
// Errors:   400 invalid_input, 401, 403 not_allowed / no_consent / not_verified / no_family_access, 404 not_found,
//           409 too_many_follow_ups (20 pending per patient)

import { handle, HttpError, json, readJson } from "../_shared/http.ts";
import { adminClient, requireCaller } from "../_shared/auth.ts";
import { resolvePatient } from "../_shared/patient-access.ts";

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const COLS = "id, patient_id, doctor_id, set_by, due_date, reason, status, email_reminder, created_at";
const todayIndia = () => new Date(Date.now() + 5.5 * 3600e3).toISOString().slice(0, 10);
const addDays = (d: string, n: number) => new Date(Date.parse(`${d}T00:00:00Z`) + n * 86400e3).toISOString().slice(0, 10);

Deno.serve(handle(async (req) => {
  const caller = await requireCaller(req, ["patient", "doctor"]);
  const body = await readJson(req);
  const db = adminClient();
  const action = body.action ?? "list";

  async function withNames(rows: Record<string, unknown>[]) {
    const ids = [...new Set(rows.map((r) => r.doctor_id).filter(Boolean))] as string[];
    const names = new Map<string, { display_name: string | null; hospital: string | null }>();
    if (ids.length) {
      const { data } = await db.from("doctors").select("id, display_name, hospital").in("id", ids);
      for (const d of data ?? []) names.set(d.id, d);
    }
    return rows.map(({ doctor_id, patient_id: _p, ...r }) => ({
      ...r,
      doctor_name: doctor_id ? names.get(doctor_id as string)?.display_name ?? null : null,
      doctor_hospital: doctor_id ? names.get(doctor_id as string)?.hospital ?? null : null,
      mine: caller.role === "doctor" && doctor_id === caller.userId,
    }));
  }

  if (action === "list") {
    const { patientId } = await resolvePatient(caller, body.patient_id, "view", "family_view_follow_ups");
    const { data, error } = await db.from("follow_ups").select(COLS).eq("patient_id", patientId)
      .order("due_date", { ascending: true }).limit(200);
    if (error) throw new Error("follow_ups_lookup_failed");
    return json({ follow_ups: await withNames(data ?? []) });
  }

  if (action === "add") {
    const today = todayIndia();
    let due: string;
    if (body.days !== undefined && body.days !== null && body.days !== "") {
      const n = Number(body.days);
      if (!Number.isInteger(n) || n < 1 || n > 365) throw new HttpError(400, "invalid_input", "days must be a whole number from 1 to 365.");
      due = addDays(today, n);
    } else if (typeof body.due_date === "string" && /^\d{4}-\d{2}-\d{2}$/.test(body.due_date) && !isNaN(Date.parse(body.due_date))) {
      due = body.due_date;
    } else {
      throw new HttpError(400, "invalid_input", "Send days (1-365) or due_date (YYYY-MM-DD).");
    }
    if (due < today || due > addDays(today, 365)) throw new HttpError(400, "invalid_input", "The date must be from today to one year ahead.");
    const reason = body.reason === undefined || body.reason === null ? null : String(body.reason).trim();
    if (reason !== null && reason.length > 200) throw new HttpError(400, "invalid_input", "reason: at most 200 characters.");
    if (body.email_reminder !== undefined && typeof body.email_reminder !== "boolean") {
      throw new HttpError(400, "invalid_input", "email_reminder must be true or false.");
    }

    let patientId = caller.userId;
    if (caller.role === "doctor") {
      ({ patientId } = await resolvePatient(caller, body.patient_id, "upload", "follow_up_set", { due_date: due }));
    } else if (body.patient_id !== undefined && body.patient_id !== caller.userId) {
      throw new HttpError(403, "not_allowed", "A patient can add follow-ups only to their own record.");
    }
    const { count } = await db.from("follow_ups").select("id", { count: "exact", head: true })
      .eq("patient_id", patientId).eq("status", "pending");
    if ((count ?? 0) >= 20) throw new HttpError(409, "too_many_follow_ups", "There are already 20 upcoming follow-ups.");

    const { data, error } = await db.from("follow_ups").insert({
      patient_id: patientId,
      doctor_id: caller.role === "doctor" ? caller.userId : null,
      set_by: caller.role,
      due_date: due,
      reason: reason || null,
      email_reminder: body.email_reminder ?? true,
    }).select(COLS).single();
    if (error || !data) throw new Error("follow_up_insert_failed");
    return json({ follow_up: (await withNames([data]))[0] });
  }

  if (action === "done" || action === "cancel" || action === "set_email") {
    if (typeof body.id !== "string" || !UUID_RE.test(body.id)) throw new HttpError(400, "invalid_input", "id is invalid.");
    let q = db.from("follow_ups").select(COLS).eq("id", body.id);
    if (caller.role === "patient") q = q.eq("patient_id", caller.userId);
    else q = q.eq("doctor_id", caller.userId);
    const { data: f } = await q.maybeSingle();
    if (!f || (caller.role === "doctor" && action !== "cancel")) throw new HttpError(404, "not_found", "Follow-up not found.");
    if (caller.role === "doctor") {
      await resolvePatient(caller, f.patient_id, "upload", "follow_up_cancelled", { follow_up_id: f.id });
    }
    const change: Record<string, unknown> = { updated_at: new Date().toISOString() };
    if (action === "set_email") {
      if (typeof body.email_reminder !== "boolean") throw new HttpError(400, "invalid_input", "email_reminder must be true or false.");
      change.email_reminder = body.email_reminder;
    } else {
      if (f.status !== "pending") throw new HttpError(409, "not_pending", "This follow-up is already done or cancelled.");
      change.status = action === "done" ? "done" : "cancelled";
    }
    const { data, error } = await db.from("follow_ups").update(change).eq("id", f.id).select(COLS).single();
    if (error || !data) throw new Error("follow_up_update_failed");
    return json({ follow_up: (await withNames([data]))[0] });
  }

  throw new HttpError(400, "invalid_input", "action must be list, add, done, cancel or set_email.");
}));
