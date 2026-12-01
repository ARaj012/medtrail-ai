// Builds a patient's history in the ML service's format (owner: Member 2).
// Format: ai-ml-service/docs/history_format.md  ("medtrail-history-0.1")
//
// Rules:
// - Only de-identified fields: the tables hold no names, phone numbers or addresses.
// - Every item carries the report_id of its source document.
// - Nothing is guessed. An item missing a date the format requires (condition onset,
//   medicine start, allergy recorded date) is LEFT OUT and a note says so. A report without
//   a date takes the date of its own test results; if it has none, it is left out.
// - The admin client bypasses RLS, so EVERY query filters by patient_id.

import type { SupabaseClient } from "npm:@supabase/supabase-js@2";
import { HttpError } from "./http.ts";

type Row = Record<string, unknown>;

export interface History {
  format_version: "medtrail-history-0.1";
  patient_id: string;
  synthetic: boolean;
  data_cleaning_notes: string[];
  profile: Row;
  reports: Row[];
  test_results: Row[];
  conditions: Row[];
  medications: Row[];
  allergies: Row[];
  bp_readings: Row[];
}

async function rows(db: SupabaseClient, table: string, columns: string, patientId: string): Promise<Row[]> {
  const { data, error } = await db.from(table).select(columns).eq("patient_id", patientId).limit(5000);
  if (error) throw new Error(`${table}_lookup_failed`);
  return (data ?? []) as Row[];
}

/** Keeps a number only if it fits the ML service's limits (otherwise null + note). */
function inRange(v: unknown, min: number, max: number, field: string, notes: string[]): number | null {
  if (typeof v !== "number") return null;
  if (v > min && v < max) return v;
  notes.push(`Profile ${field} ${v} is outside the accepted range and was not used.`);
  return null;
}

/**
 * The login id never leaves the database: the ML service gets a pseudonym, "MT-" + the first
 * 10 hex characters of SHA-256(user id). Stable for the same patient, not reversible.
 */
export async function pseudonym(patientId: string): Promise<string> {
  const hash = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(`medtrail:${patientId}`));
  return "MT-" + [...new Uint8Array(hash)].slice(0, 5).map((b) => b.toString(16).padStart(2, "0")).join("");
}

export async function buildHistory(db: SupabaseClient, patientId: string): Promise<History> {
  const notes: string[] = [];
  const alias = await pseudonym(patientId);

  const { data: p, error } = await db
    .from("patients")
    .select("age, sex, pregnant, height_cm, weight_kg, systolic_bp, diastolic_bp, bp_date")
    .eq("id", patientId)
    .single();
  if (error || !p) throw new Error("patient_lookup_failed");

  const [reports, tests, conditions, medications, allergies, bps] = await Promise.all([
    rows(db, "reports", "report_id, report_date, report_type, description, facility, status", patientId),
    rows(db, "test_results", "report_id, patient_id, test_name, value, unit, ref_low, ref_high, test_date, lab_name", patientId),
    rows(db, "conditions", "report_id, name, onset_date, end_date, status", patientId),
    rows(db, "medications", "report_id, name, start_date, stop_date, status", patientId),
    rows(db, "allergies", "report_id, substance, reaction, recorded_date", patientId),
    rows(db, "bp_readings", "report_id, systolic, diastolic, date", patientId),
  ]);

  // items with a missing required date are left out (never guessed)
  const keep = <T extends Row>(list: T[], field: string, what: string): T[] => {
    const ok = list.filter((r) => r[field]);
    if (ok.length < list.length) notes.push(`${list.length - ok.length} ${what} left out: no ${field.replace("_", " ")} recorded.`);
    return ok;
  };
  const conds = keep(conditions, "onset_date", "condition(s)");
  const meds = keep(medications, "start_date", "medicine(s)");
  const algs = keep(allergies, "recorded_date", "allergy record(s)");

  // reports: confirmed ones plus any report an item points to
  const used = new Set<string>([...tests, ...conds, ...meds, ...algs, ...bps].map((r) => String(r.report_id)));
  const firstTestDate = new Map<string, string>();
  for (const t of tests) {
    const id = String(t.report_id), d = String(t.test_date);
    if (!firstTestDate.has(id) || d < firstTestDate.get(id)!) firstTestDate.set(id, d);
  }
  const keptReports: Row[] = [];
  const dropped = new Set<string>();
  for (const r of reports) {
    const id = String(r.report_id);
    if (r.status !== "confirmed" && !used.has(id)) continue;
    const date = (r.report_date as string | null) ?? firstTestDate.get(id) ?? null;
    if (!date) {
      dropped.add(id);
      continue;
    }
    keptReports.push({
      report_id: id, report_date: date, report_type: r.report_type ?? "lab report",
      description: (r.description as string | null) ?? "", facility: (r.facility as string | null) ?? "",
    });
  }
  if (dropped.size) notes.push(`${dropped.size} report(s) left out: no date recorded.`);
  if (keptReports.length === 0) {
    throw new HttpError(409, "no_records", "Upload and confirm at least one report first.");
  }
  const fromKept = <T extends Row>(list: T[]) => list.filter((r) => !dropped.has(String(r.report_id)));

  const profile = {
    age: p.age, sex: p.sex, pregnant: p.pregnant ?? false,
    height_cm: inRange(p.height_cm === null ? null : Number(p.height_cm), 40, 250, "height", notes),
    weight_kg: inRange(p.weight_kg === null ? null : Number(p.weight_kg), 2, 400, "weight", notes),
    systolic_bp: p.systolic_bp, diastolic_bp: p.diastolic_bp, bp_date: p.bp_date,
  };

  return {
    format_version: "medtrail-history-0.1",
    patient_id: alias,
    // Project rule: only synthetic data is used in MedTrail. Set MEDTRAIL_SYNTHETIC_ONLY=false only
    // if the team ever changes that rule.
    synthetic: Deno.env.get("MEDTRAIL_SYNTHETIC_ONLY") !== "false",
    data_cleaning_notes: notes.slice(0, 50),
    profile,
    reports: keptReports,
    test_results: fromKept(tests).map((t) => ({ ...t, patient_id: alias, value: Number(t.value),
      ref_low: t.ref_low === null ? null : Number(t.ref_low), ref_high: t.ref_high === null ? null : Number(t.ref_high) })),
    conditions: fromKept(conds),
    medications: fromKept(meds),
    allergies: fromKept(algs),
    bp_readings: fromKept(bps).map((b) => ({ systolic: b.systolic, diastolic: b.diastolic, date: b.date, source: b.report_id })),
  };
}
