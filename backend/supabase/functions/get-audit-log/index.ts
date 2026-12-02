// get-audit-log (owner: Member 3): a PATIENT sees who looked at, or changed access to, their record.
//
// Request  {}  or  { "limit": 50, "before": "<'at' of the last entry, for the next page>" }
//          limit 1-200, default 100
// Response { "entries": [ { id, at, action, actor_role ('you' | 'doctor' | 'family' | 'nominee' | 'system'),
//            actor_id, doctor_registration_number, doctor_hospital, detail } ] }  newest first
//   actions: view_records, view_file, check_duplicates, grant_created, grant_redeemed, grant_revoked,
//            nominee_added, nominee_removed, nominee_verified, break_glass_requested, break_glass
//            (approved), break_glass_denied, family_invited, family_accepted, family_declined, family_ended,
//            family_upload_changed, family_view_records, family_view_file, family_upload, family_read_report,
//            family_confirm_values. A family member's entries carry family_email (the member's email). Doctor views in an emergency session have detail.break_glass = true.
// Errors:  400 invalid_input (limit / before), 401, 403 (not a patient)

import { handle, HttpError, json, readJson } from "../_shared/http.ts";
import { adminClient, requireCaller } from "../_shared/auth.ts";

Deno.serve(handle(async (req) => {
  const caller = await requireCaller(req, ["patient"]);
  const body = await readJson(req).catch(() => ({} as Record<string, unknown>));
  const limit = body.limit ?? 100;
  if (typeof limit !== "number" || !Number.isInteger(limit) || limit < 1 || limit > 200) {
    throw new HttpError(400, "invalid_input", "limit must be a whole number 1-200.");
  }
  if (body.before !== undefined && (typeof body.before !== "string" || isNaN(Date.parse(body.before)))) {
    throw new HttpError(400, "invalid_input", "before must be a timestamp from a previous entry's 'at'.");
  }
  const db = adminClient();
  let q = db.from("audit_log").select("id, at, action, actor_id, detail")
    .eq("patient_id", caller.userId)
    .order("at", { ascending: false }).order("id", { ascending: false }).limit(limit);
  if (typeof body.before === "string") q = q.lt("at", body.before);
  const { data, error } = await q;
  if (error) throw new Error("audit_lookup_failed");
  const rows = data ?? [];

  const others = [...new Set(rows.map((r) => r.actor_id).filter((a) => a && a !== caller.userId))] as string[];
  const doctors = new Map<string, { registration_number: string | null; hospital: string | null }>();
  if (others.length) {
    const { data: ds, error: dErr } = await db.from("doctors").select("id, registration_number, hospital").in("id", others);
    if (dErr) throw new Error("doctors_lookup_failed");
    for (const d of ds ?? []) doctors.set(d.id, d);
  }

  // family members who acted on this record: show their email so the patient knows who it was
  const family = new Map<string, string>();
  const nonDoctors = others.filter((a) => !doctors.has(a));
  if (nonDoctors.length) {
    const { data: fs, error: fErr } = await db.from("family_links").select("member_id, member_email")
      .eq("patient_id", caller.userId).in("member_id", nonDoctors);
    if (fErr) throw new Error("family_lookup_failed");
    for (const f of fs ?? []) if (f.member_id) family.set(f.member_id, f.member_email);
  }

  return json({
    entries: rows.map((r) => {
      const doc = r.actor_id ? doctors.get(r.actor_id) : undefined;
      return {
        ...r,
        actor_role: r.actor_id === caller.userId ? "you" : doc ? "doctor" : r.actor_id && family.has(r.actor_id) ? "family"
          : r.actor_id ? "nominee" : "system",
        family_email: r.actor_id ? family.get(r.actor_id) ?? null : null,
        doctor_registration_number: doc?.registration_number ?? null,
        doctor_hospital: doc?.hospital ?? null,
      };
    }),
  });
}));
