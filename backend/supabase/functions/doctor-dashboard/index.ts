// doctor-dashboard (owner: Member 2): the doctor's home page in one call.
//
// Who:      a DOCTOR. An unverified doctor gets only their own profile (no patient data).
// Request   {}
// Response  { "verified": bool, "profile": { display_name, registration_number, council, hospital, verified },
//             "patients": [ {                      one per patient the doctor may open NOW
//                 patient_id, source ('qr'|'break_glass'), access_since, expires_at,
//                 age, sex, reports, last_report_date,
//                 latest_values, outside_range,     latest value of each test / how many are outside the
//                                                   range PRINTED on the report (a plain comparison, not a diagnosis)
//                 new_reports_since_last_visit,     reports added after the doctor's previous visit (null = first visit)
//                 last_visit, notes } ],
//             "requests": [ { patient_id, status ('waiting_for_nominee'|'approved'|'denied_or_ended'|'expired'),
//                 reason, created_at, expires_at } ]   emergency requests of the last 48 hours }
// Logging:  every patient summary shown is written to that patient's access log ('dashboard_summary').
//           If the log cannot be written, that patient's numbers are left out (summary_hidden: true).
// Errors:   401, 403 not_allowed

import { handle, json } from "../_shared/http.ts";
import { adminClient, requireCaller } from "../_shared/auth.ts";

interface Grant {
  patient_id: string; source: string; reason: string | null; created_at: string; approved_at: string | null;
  redeemed_at: string | null; expires_at: string; revoked: boolean;
}
interface Test { patient_id: string; test_name: string; value: number; ref_low: number | null; ref_high: number | null; test_date: string }

Deno.serve(handle(async (req) => {
  const caller = await requireCaller(req, ["doctor"]);
  const db = adminClient();
  const me = caller.userId;

  const { data: profile, error: pErr } = await db.from("doctors")
    .select("display_name, registration_number, council, hospital, verified").eq("id", me).single();
  if (pErr || !profile) throw new Error("doctor_lookup_failed");
  if (!profile.verified) return json({ verified: false, profile, patients: [], requests: [] });

  const now = new Date();
  const since48h = new Date(now.getTime() - 48 * 3600e3).toISOString();
  const { data: grantRows, error: gErr } = await db.from("access_grants")
    .select("patient_id, source, reason, created_at, approved_at, redeemed_at, expires_at, revoked")
    .eq("doctor_id", me)
    .or(`expires_at.gt.${now.toISOString()},created_at.gt.${since48h}`)
    .order("created_at", { ascending: false }).limit(300);
  if (gErr) throw new Error("grants_lookup_failed");
  const grants = (grantRows ?? []) as Grant[];

  // Emergency requests of the last 48 hours (the doctor's own).
  const requests = grants
    .filter((g) => g.source === "break_glass" && g.created_at > since48h)
    .map((g) => {
      const expired = Date.parse(g.expires_at) <= now.getTime();
      const status = g.revoked ? "denied_or_ended" : g.approved_at ? (expired ? "expired" : "approved") : expired ? "expired" : "waiting_for_nominee";
      return { patient_id: g.patient_id, status, reason: g.reason, created_at: g.created_at, expires_at: g.expires_at };
    });

  // Active access, one entry per patient (the one that lasts longest).
  const active = new Map<string, Grant>();
  for (const g of grants) {
    if (g.revoked || !g.approved_at || Date.parse(g.expires_at) <= now.getTime()) continue;
    if (g.source === "qr" && !g.redeemed_at) continue;
    const cur = active.get(g.patient_id);
    if (!cur || g.expires_at > cur.expires_at) active.set(g.patient_id, g);
  }
  const ids = [...active.keys()];
  if (!ids.length) return json({ verified: true, profile, patients: [], requests });

  const [pats, reps, tests, views, notes] = await Promise.all([
    db.from("patients").select("id, age, sex").in("id", ids),
    db.from("reports").select("patient_id, report_date, created_at, status").in("patient_id", ids).limit(5000),
    db.from("test_results").select("patient_id, test_name, value, ref_low, ref_high, test_date").in("patient_id", ids).limit(10000),
    db.from("audit_log").select("patient_id, at").eq("actor_id", me).eq("action", "view_records").in("patient_id", ids)
      .order("at", { ascending: false }).limit(5000),
    db.from("doctor_notes").select("patient_id").in("patient_id", ids).limit(5000),
  ]);
  for (const r of [pats, reps, tests, views, notes]) if (r.error) throw new Error("dashboard_lookup_failed");

  const patients = [];
  for (const id of ids) {
    const g = active.get(id)!;
    const accessSince = (g.source === "qr" ? g.redeemed_at : g.approved_at) ?? g.created_at;
    const entry: Record<string, unknown> = { patient_id: id, source: g.source, access_since: accessSince, expires_at: g.expires_at };

    const { error: logErr } = await db.rpc("log_access", {
      p_actor: me, p_patient: id, p_action: "dashboard_summary", p_detail: { via: "doctor-dashboard" },
    });
    if (logErr) {
      patients.push({ ...entry, summary_hidden: true });
      continue;
    }

    const p = (pats.data ?? []).find((x) => x.id === id);
    const myReports = (reps.data ?? []).filter((r) => r.patient_id === id && r.status === "confirmed");
    const latest = new Map<string, Test>();
    for (const t of (tests.data ?? []) as Test[]) {
      if (t.patient_id !== id) continue;
      const cur = latest.get(t.test_name);
      if (!cur || t.test_date > cur.test_date) latest.set(t.test_name, t);
    }
    const outside = [...latest.values()].filter((t) =>
      (t.ref_low != null && Number(t.value) < Number(t.ref_low)) || (t.ref_high != null && Number(t.value) > Number(t.ref_high))).length;
    // previous visit = the doctor's last record view BEFORE this access started
    const lastVisit = (views.data ?? []).find((v) => v.patient_id === id && v.at < accessSince)?.at ?? null;

    patients.push({
      ...entry,
      age: p?.age ?? null,
      sex: p?.sex ?? null,
      reports: myReports.length,
      last_report_date: myReports.reduce((m: string | null, r) => (r.report_date && (!m || r.report_date > m) ? r.report_date : m), null),
      latest_values: latest.size,
      outside_range: outside,
      last_visit: lastVisit,
      new_reports_since_last_visit: lastVisit ? myReports.filter((r) => r.created_at > lastVisit).length : null,
      notes: (notes.data ?? []).filter((n) => n.patient_id === id).length,
    });
  }
  patients.sort((a, b) => String(a.expires_at).localeCompare(String(b.expires_at)));
  return json({ verified: true, profile, patients, requests });
}));
