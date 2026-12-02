// load-demo-data (owner: Member 2): fills an EMPTY patient account with SYNTHETIC demo history,
// so the dashboard, charts, trends, risk estimates and summaries can be shown in a demo.
//
// Data: synthetic Patient B (Synthea-based, no real person), see demo-history.json `source`.
// Every date is shifted by the same number of days so the newest report is 30 days old
// (the order and the gaps between reports stay exactly as in the dataset).
// Every demo report's description starts with "[Synthetic demo]".
//
// Who:   a logged-in PATIENT whose account has NO reports yet.
// Only when the secret MEDTRAIL_DEMO_DATA=true (on for this college project; switch off for real use).
// Request  {}
// Response { "loaded": true, "reports": 12, "test_results": 49, "qualitative_results": 2, "conditions": 10,
//            "medications": 4, "allergies": 0, "bp_readings": 4, "shifted_days": n }
// Errors:  401, 403 not_allowed / demo_disabled, 409 already_has_records

import { handle, HttpError, json } from "../_shared/http.ts";
import { adminClient, requireCaller } from "../_shared/auth.ts";
import demo from "./demo-history.json" with { type: "json" };

type Row = Record<string, unknown>;
const DAY = 86_400_000;

Deno.serve(handle(async (req) => {
  const caller = await requireCaller(req, ["patient"]);
  if (Deno.env.get("MEDTRAIL_DEMO_DATA") !== "true") {
    throw new HttpError(403, "demo_disabled", "Demo data is switched off on this server.");
  }
  const db = adminClient();

  const { count, error: countError } = await db.from("reports").select("report_id", { count: "exact", head: true })
    .eq("patient_id", caller.userId);
  if (countError) throw new Error("report_count_failed");
  if ((count ?? 0) > 0) {
    throw new HttpError(409, "already_has_records", "Demo data can only be loaded into an empty account.");
  }

  // shift every date so the newest report is 30 days ago
  const latest = Math.max(...(demo.reports as Row[]).map((r) => Date.parse(String(r.report_date))));
  const target = Date.now() - 30 * DAY;
  const shiftDays = Math.round((target - latest) / DAY);
  const shift = (d: unknown) =>
    typeof d === "string" && /^\d{4}-\d{2}-\d{2}$/.test(d)
      ? new Date(Date.parse(d) + shiftDays * DAY).toISOString().slice(0, 10)
      : d ?? null;

  // 1. reports (new ids from the database)
  const { data: created, error: repError } = await db.from("reports").insert((demo.reports as Row[]).map((r) => ({
    patient_id: caller.userId, report_date: shift(r.report_date), report_type: r.report_type,
    description: `[Synthetic demo] ${r.description ?? ""}`.trim(), facility: r.facility, status: "confirmed",
  }))).select("report_id");
  if (repError || !created || created.length !== demo.reports.length) throw new Error("demo_reports_failed");
  const idMap = new Map((demo.reports as Row[]).map((r, i) => [String(r.report_id), created[i].report_id as string]));
  const own = (r: Row) => ({ patient_id: caller.userId, report_id: idMap.get(String(r.report_id)) });

  try {
    const steps: [string, Row[]][] = [
      ["test_results", (demo.test_results as Row[]).map((t) => ({ ...t, ...own(t), test_date: shift(t.test_date) }))],
      ["qualitative_results", ((demo.qualitative_results ?? []) as Row[]).map((q) => ({ ...own(q), test_name: q.test_name,
        result: q.result, detail: q.detail ?? null, test_date: shift(q.test_date), lab_name: q.lab_name ?? null }))],
      ["conditions", (demo.conditions as Row[]).map((c) => ({ ...own(c), name: c.name, onset_date: shift(c.onset_date),
        end_date: shift(c.end_date), status: c.status }))],
      ["medications", (demo.medications as Row[]).map((m) => ({ ...own(m), name: m.name, start_date: shift(m.start_date),
        stop_date: shift(m.stop_date), status: m.status }))],
      ["allergies", (demo.allergies as Row[]).map((a) => ({ ...own(a), substance: a.substance, reaction: a.reaction ?? null,
        recorded_date: shift(a.recorded_date) }))],
      ["bp_readings", (demo.bp_readings as Row[]).map((b) => ({ patient_id: caller.userId,
        report_id: idMap.get(String(b.source)), systolic: b.systolic, diastolic: b.diastolic, date: shift(b.date) }))],
    ];
    for (const [table, rows] of steps) {
      if (!rows.length) continue;
      const { error } = await db.from(table).insert(rows);
      if (error) throw new Error(`demo_${table}_failed`);
    }
    const p = demo.profile as Row;
    const { error: profError } = await db.from("patients").update({
      age: p.age, sex: p.sex, pregnant: p.pregnant ?? false, height_cm: p.height_cm, weight_kg: p.weight_kg,
      systolic_bp: p.systolic_bp, diastolic_bp: p.diastolic_bp, bp_date: shift(p.bp_date),
    }).eq("id", caller.userId);
    if (profError) throw new Error("demo_profile_failed");
  } catch (err) {
    // all or nothing: remove the demo reports again (their rows cascade)
    await db.from("reports").delete().in("report_id", [...idMap.values()]);
    throw err;
  }

  return json({
    loaded: true, reports: demo.reports.length, test_results: demo.test_results.length,
    qualitative_results: (demo.qualitative_results ?? []).length,
    conditions: demo.conditions.length, medications: demo.medications.length, allergies: demo.allergies.length,
    bp_readings: demo.bp_readings.length, shifted_days: shiftDays,
  });
}));
