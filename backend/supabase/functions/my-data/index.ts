// my-data (owner: Member 2): "Download my data" and "Delete my account" (DPDP Act 2023: right to access and
// right to erasure of the data principal).
//
// Who:      the logged-in PATIENT or DOCTOR, for their OWN data only.
// Request   { "action": "export" }
// Response  { "exported_at", "account": { id, email, role, created_at }, "data": { ...every table about you },
//             "files": [ { kind, name, signed_url } ]  (links work for 1 hour) }
//           Patient: profile, reports, test results, Positive/Negative tests, conditions, medicines, allergies, BP,
//           analyses and summaries, doctors' notes about you, symptom diary, follow-ups, family links, emergency
//           contacts, who had access (grants) and your access log.
//           Doctor: profile, notes you wrote (patient shown only as MT-code), visit log, walk-in counts.
//           Logged as 'data_exported' in a patient's own access log.
// Request   { "action": "delete", "confirm": "DELETE" }
// Response  { "deleted": true, "files_removed": n }
//           Removes the uploaded files and photos, then the login account; the database removes everything linked
//           to it (foreign keys ON DELETE CASCADE), including the patient's own access log. What stays, by design:
//           - a doctor's notes stay in their patients' records without the doctor's id ("doctor account deleted"),
//           - visits in a doctor's visit log stay as counts without a patient code,
//           - other people's access logs keep the entries of what you did in THEIR record,
//           - one anonymous 'account_erased' line (role only, no id) so erasures can be counted.
// Errors:   400 invalid_input / confirm_required, 401, 403

import { handle, HttpError, json, readJson } from "../_shared/http.ts";
import { adminClient, requireCaller } from "../_shared/auth.ts";

const LINK_SECONDS = 3600;
// Locally, signed links use the Docker-internal host; MEDTRAIL_PUBLIC_API_URL (local .env only) makes them
// openable in the browser (same as get-report-file). Online it is not set and links are used as they are.
function publicLink(url: string): string {
  const base = Deno.env.get("MEDTRAIL_PUBLIC_API_URL");
  return base ? url.replace(new URL(url).origin, base.replace(/\/+$/, "")) : url;
}

Deno.serve(handle(async (req) => {
  const caller = await requireCaller(req, ["patient", "doctor"]);
  const body = await readJson(req);
  const db = adminClient();
  const me = caller.userId;

  const { data: userData, error: userError } = await db.auth.admin.getUserById(me);
  if (userError || !userData?.user) throw new Error("user_lookup_failed");
  const account = { id: me, email: userData.user.email, role: caller.role, created_at: userData.user.created_at };

  if (body.action === "export") {
    const data: Record<string, unknown> = {};
    const files: { kind: string; name: string; signed_url: string }[] = [];
    const all = async (table: string, column: string, select = "*") => {
      const { data: rows, error } = await db.from(table).select(select).eq(column, me).limit(10000);
      if (error) throw new Error(`export_${table}_failed`);
      return rows ?? [];
    };

    if (caller.role === "patient") {
      for (const t of ["reports", "test_results", "qualitative_results", "conditions", "medications", "allergies", "bp_readings",
        "summaries", "symptom_entries", "follow_ups", "nominees", "access_grants"]) {
        data[t] = await all(t, "patient_id");
      }
      const { data: profile } = await db.from("patients").select("*").eq("id", me).maybeSingle();
      data.profile = profile;
      // doctors' notes about you, with the doctor's name and registration number (never their email)
      const notes = (await all("doctor_notes", "patient_id", "id, note, created_at, doctor_id")) as { doctor_id: string | null }[];
      const ids = [...new Set(notes.map((n) => n.doctor_id).filter(Boolean))] as string[];
      const { data: docs } = ids.length
        ? await db.from("doctors").select("id, display_name, registration_number, hospital").in("id", ids)
        : { data: [] };
      const byId = new Map((docs ?? []).map((d) => [d.id, d]));
      data.doctor_notes = notes.map(({ doctor_id, ...n }) => {
        const d = doctor_id ? byId.get(doctor_id) : undefined;
        return { ...n, doctor_name: d?.display_name ?? null, doctor_registration_number: d?.registration_number ?? null, doctor_hospital: d?.hospital ?? null };
      });
      data.family_links_shared_by_me = await all("family_links", "patient_id");
      data.family_links_shared_with_me = await all("family_links", "member_id");
      data.access_log = await all("audit_log", "patient_id", "action, actor_id, detail, at");
      // QR token hashes are not useful to anyone: leave them out
      data.access_grants = (data.access_grants as Record<string, unknown>[]).map(({ token_hash: _t, ...g }) => g);

      for (const r of data.reports as { report_id: string; file_path: string | null }[]) {
        if (!r.file_path) continue;
        const { data: s } = await db.storage.from("reports").createSignedUrl(r.file_path, LINK_SECONDS);
        if (s) files.push({ kind: "report", name: `${r.report_id}.${r.file_path.split(".").pop()}`, signed_url: publicLink(s.signedUrl) });
      }
      for (const e of data.symptom_entries as { id: string; photo_path: string | null; photo_kind: string | null }[]) {
        if (!e.photo_path) continue;
        const { data: s } = await db.storage.from("symptom-photos").createSignedUrl(e.photo_path, LINK_SECONDS);
        if (s) files.push({ kind: `symptom photo (${e.photo_kind})`, name: e.photo_path.split("/").pop()!, signed_url: publicLink(s.signedUrl) });
      }
      await db.rpc("log_access", { p_actor: me, p_patient: me, p_action: "data_exported", p_detail: { files: files.length } });
    } else {
      const { data: profile } = await db.from("doctors").select("*").eq("id", me).maybeSingle();
      data.profile = profile;
      data.notes_written = await all("doctor_notes", "doctor_id", "id, note, created_at");
      const today = new Date(Date.now() + 5.5 * 3600e3).toISOString().slice(0, 10);
      const { data: visits, error } = await db.rpc("doctor_visit_rows", { p_doctor: me, p_from: "2000-01-01", p_to: today });
      if (error) throw new Error("export_visits_failed");
      data.visit_log = visits ?? [];
    }
    return json({ exported_at: new Date().toISOString(), account, data, files, links_valid_seconds: LINK_SECONDS });
  }

  if (body.action === "delete") {
    if (body.confirm !== "DELETE") {
      throw new HttpError(400, "confirm_required", 'To delete your account, send confirm: "DELETE".');
    }
    // 1. files first (storage is not covered by the database cascade)
    let removed = 0;
    for (const bucket of ["reports", "symptom-photos"]) {
      for (;;) {
        const { data: objs, error } = await db.storage.from(bucket).list(me, { limit: 1000 });
        if (error) throw new Error("file_list_failed");
        if (!objs?.length) break;
        const { error: rmError } = await db.storage.from(bucket).remove(objs.map((o) => `${me}/${o.name}`));
        if (rmError) throw new Error("file_remove_failed");
        removed += objs.length;
        if (objs.length < 1000) break;
      }
    }
    // 2. the login account: the database removes every row linked to it
    const { error: delError } = await db.auth.admin.deleteUser(me);
    if (delError) throw new Error("account_delete_failed");
    // 3. one anonymous line so erasures can be counted (no id, no email)
    await db.rpc("log_access", { p_actor: null, p_patient: null, p_action: "account_erased", p_detail: { role: caller.role } });
    return json({ deleted: true, files_removed: removed });
  }

  throw new HttpError(400, "invalid_input", "action must be export or delete.");
}));
