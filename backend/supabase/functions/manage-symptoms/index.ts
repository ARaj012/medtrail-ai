// manage-symptoms (owner: Member 2): the patient's symptom diary ("What is bothering you today?").
//
// The advice (red flags, self-care) is in the website (frontend/src/content/symptoms.json, NHS / WHO sources);
// this function only stores what the patient entered and the result of the red-flag questions. Not a diagnosis.
//
// Who:      PATIENT (own diary). Reading also: family member with an active link, or verified doctor with
//           consent ("patient_id"); those reads are written to the patient's access log.
// Request   { "action": "list", "patient_id"? }                -> { "entries": [ ... newest first, has_photo ] }
//           { "action": "add", "symptom", "triage", "flags"?, "body_part"?, "severity"?, "started_on"?,
//             "temperature_c"?, "notes"?, "photo_path"?, "photo_kind"? }   -> { "entry" }
//           { "action": "photo_upload", "content_type" }       -> { "photo_path", "upload_token" }  then
//             supabase.storage.from("symptom-photos").uploadToSignedUrl(photo_path, upload_token, file)
//           { "action": "photo_link", "id", "patient_id"? }    -> { "signed_url", "expires_in" }  (5 minutes)
//           { "action": "resolve", "id" }  /  { "action": "delete", "id" }   (own entries; delete removes the photo)
// Errors:   400 invalid_input, 401, 403 not_allowed / no_family_access / no_consent / not_verified, 404 not_found

import { handle, HttpError, json, optionalDate, readJson } from "../_shared/http.ts";
import { adminClient, requireCaller } from "../_shared/auth.ts";
import { resolvePatient } from "../_shared/patient-access.ts";

export const SYMPTOMS = ["fever", "headache", "cough_cold", "sore_throat", "stomach_pain", "diarrhoea_vomiting",
  "cut_wound", "burn", "sprain", "head_injury", "other"];
const TRIAGE = ["emergency", "urgent", "self_care"];
const KINDS = ["thermometer", "injury", "other"];
const TYPES: Record<string, string> = { "image/jpeg": "jpg", "image/png": "png", "image/webp": "webp" };
const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const COLS = "id, symptom, body_part, severity, started_on, temperature_c, notes, triage, flags, photo_path, photo_kind, resolved_on, created_at";
const todayIndia = () => new Date(Date.now() + 5.5 * 3600e3).toISOString().slice(0, 10);

function text(v: unknown, field: string, max: number): string | null {
  if (v === undefined || v === null || v === "") return null;
  if (typeof v !== "string" || v.trim().length > max) throw new HttpError(400, "invalid_input", `${field}: at most ${max} characters.`);
  return v.trim() || null;
}
function num(v: unknown, field: string, lo: number, hi: number, integer = false): number | null {
  if (v === undefined || v === null || v === "") return null;
  const n = Number(v);
  if (!Number.isFinite(n) || n < lo || n > hi || (integer && !Number.isInteger(n))) {
    throw new HttpError(400, "invalid_input", `${field} must be a number from ${lo} to ${hi}.`);
  }
  return n;
}
const publicEntry = ({ photo_path, ...e }: Record<string, unknown>) => ({ ...e, has_photo: !!photo_path });

Deno.serve(handle(async (req) => {
  const caller = await requireCaller(req, ["patient", "doctor"]);
  const body = await readJson(req);
  const db = adminClient();
  const action = body.action ?? "list";

  if (action === "list") {
    const { patientId } = await resolvePatient(caller, body.patient_id, "view", "family_view_symptoms");
    const { data, error } = await db.from("symptom_entries").select(COLS).eq("patient_id", patientId)
      .order("created_at", { ascending: false }).limit(300);
    if (error) throw new Error("symptoms_lookup_failed");
    return json({ entries: (data ?? []).map(publicEntry) });
  }

  if (action === "photo_link") {
    if (typeof body.id !== "string" || !UUID_RE.test(body.id)) throw new HttpError(400, "invalid_input", "id is invalid.");
    const { patientId } = await resolvePatient(caller, body.patient_id, "view", "family_view_symptom_photo", { entry_id: body.id });
    const { data: e } = await db.from("symptom_entries").select("photo_path").eq("id", body.id).eq("patient_id", patientId).maybeSingle();
    if (!e?.photo_path) throw new HttpError(404, "not_found", "No photo for this entry.");
    const { data: signed, error } = await db.storage.from("symptom-photos").createSignedUrl(e.photo_path, 300);
    if (error || !signed) throw new Error("signed_url_failed");
    return json({ signed_url: signed.signedUrl, expires_in: 300 });
  }

  // Everything below changes the diary: the patient only.
  if (caller.role !== "patient") throw new HttpError(403, "not_allowed", "Only the patient can change their symptom diary.");
  const me = caller.userId;

  if (action === "photo_upload") {
    const ext = TYPES[String(body.content_type)];
    if (!ext) throw new HttpError(400, "invalid_input", "content_type must be image/jpeg, image/png or image/webp.");
    const path = `${me}/${crypto.randomUUID()}.${ext}`;
    const { data: signed, error } = await db.storage.from("symptom-photos").createSignedUploadUrl(path);
    if (error || !signed) throw new Error("signed_upload_failed");
    return json({ photo_path: path, upload_token: signed.token });
  }

  if (action === "add") {
    if (!SYMPTOMS.includes(String(body.symptom))) throw new HttpError(400, "invalid_input", "symptom is not in the list.");
    if (!TRIAGE.includes(String(body.triage))) throw new HttpError(400, "invalid_input", "triage must be emergency, urgent or self_care.");
    const flags = body.flags ?? [];
    if (!Array.isArray(flags) || flags.length > 30 || flags.some((f) => typeof f !== "string" || !/^[a-z0-9_]{1,40}$/.test(f))) {
      throw new HttpError(400, "invalid_input", "flags must be a list of short keys.");
    }
    if (flags.length && body.triage === "self_care") {
      throw new HttpError(400, "invalid_input", "A warning sign was ticked, so the result cannot be self-care.");
    }
    const started = optionalDate(body.started_on, "started_on");
    if (started && started > todayIndia()) throw new HttpError(400, "invalid_input", "started_on cannot be in the future.");
    let photoPath: string | null = null, photoKind: string | null = null;
    if (body.photo_path !== undefined && body.photo_path !== null && body.photo_path !== "") {
      if (typeof body.photo_path !== "string" || !new RegExp(`^${me}/[0-9a-f-]{36}\\.(jpg|png|webp)$`).test(body.photo_path)) {
        throw new HttpError(400, "invalid_input", "photo_path is not one of your uploads.");
      }
      if (!KINDS.includes(String(body.photo_kind))) throw new HttpError(400, "invalid_input", "photo_kind must be thermometer, injury or other.");
      const folder = await db.storage.from("symptom-photos").list(me, { search: body.photo_path.split("/")[1] });
      if (!folder.data?.length) throw new HttpError(400, "invalid_input", "The photo was not uploaded.");
      photoPath = body.photo_path;
      photoKind = String(body.photo_kind);
    }
    const row = {
      patient_id: me,
      symptom: body.symptom,
      triage: body.triage,
      flags,
      body_part: text(body.body_part, "body_part", 40),
      severity: num(body.severity, "severity", 1, 10, true),
      started_on: started,
      temperature_c: num(body.temperature_c, "temperature_c", 30, 45),
      notes: text(body.notes, "notes", 500),
      photo_path: photoPath,
      photo_kind: photoKind,
    };
    const { data, error } = await db.from("symptom_entries").insert(row).select(COLS).single();
    if (error || !data) throw new Error("symptom_insert_failed");
    return json({ entry: publicEntry(data) });
  }

  if (action === "resolve" || action === "delete") {
    if (typeof body.id !== "string" || !UUID_RE.test(body.id)) throw new HttpError(400, "invalid_input", "id is invalid.");
    const { data: e } = await db.from("symptom_entries").select("id, photo_path").eq("id", body.id).eq("patient_id", me).maybeSingle();
    if (!e) throw new HttpError(404, "not_found", "Entry not found.");
    if (action === "resolve") {
      const { error } = await db.from("symptom_entries").update({ resolved_on: todayIndia() }).eq("id", e.id);
      if (error) throw new Error("symptom_update_failed");
      return json({ resolved: true });
    }
    if (e.photo_path) await db.storage.from("symptom-photos").remove([e.photo_path]);
    const { error } = await db.from("symptom_entries").delete().eq("id", e.id);
    if (error) throw new Error("symptom_delete_failed");
    return json({ deleted: true });
  }

  throw new HttpError(400, "invalid_input", "action must be list, add, photo_upload, photo_link, resolve or delete.");
}));
