// doctor-visits (owner: Member 2): a doctor's visit log and monthly report.
//
// Who:      a VERIFIED DOCTOR (own visits only). Unverified: 403 not_verified.
// MedTrail visits are recorded automatically when access starts (QR scanned / emergency approved) and keep only
// date, how the patient came, age and sex on that day, and a per-doctor code (MT-xxxxxx). No names, no health data.
// Walk-ins (patients without MedTrail) are counts: date, optional age group and sex.
//
// Request   { "action": "month", "month": "2026-12" }   (month optional: current month, India time)
// Response  { "month", "visits": [ { id, visit_date, source ('qr'|'break_glass'|'walk_in'), patient_code
//               (null for walk-ins and deleted patients), age_at_visit, age_group, sex, visit_number, note_written,
//               removable (walk-in added in the last 24 h) } ],
//             "summary": { total, medtrail, qr, emergency, walk_in, new_patients, returning, notes_written,
//               by_age_group: {"0-17","18-40","41-60","61+","unknown"}, by_sex: {male, female, unknown} },
//             "trend": [ { month, medtrail, walk_in, total } ]  the 12 months ending with `month` }
// Request   { "action": "add_walk_in", "visit_date"?: "2026-12-04", "age_group"?: "18-40", "sex"?: "female" }
// Response  { "id" }
// Request   { "action": "remove_walk_in", "id": 123 }   own walk-in, within 24 hours
// Response  { "removed": true }
// Errors:   400 invalid_input / invalid_date / invalid_age_group / invalid_sex, 401, 403 not_allowed / not_verified,
//           404 walk_in_not_found, 429 too_many_walk_ins

import { handle, HttpError, json, readJson } from "../_shared/http.ts";
import { adminClient, requireCaller } from "../_shared/auth.ts";
import { callDb } from "../_security/security.ts";

interface Visit {
  id: number; visit_date: string; source: string; patient_code: string | null; age_at_visit: number | null;
  age_group: string | null; sex: string | null; visit_number: number | null; note_written: boolean | null; created_at: string;
}

const MONTH_RE = /^(\d{4})-(0[1-9]|1[0-2])$/;
const todayIndia = () => new Date(Date.now() + 5.5 * 3600e3).toISOString().slice(0, 10);
const monthKey = (y: number, m: number) => `${y}-${String(m).padStart(2, "0")}`;
const lastDay = (y: number, m: number) => new Date(Date.UTC(y, m, 0)).getUTCDate();

Deno.serve(handle(async (req) => {
  const caller = await requireCaller(req, ["doctor"]);
  const body = await readJson(req);
  const { data: doctor, error: dErr } = await adminClient().from("doctors").select("verified").eq("id", caller.userId).single();
  if (dErr || !doctor) throw new Error("doctor_lookup_failed");
  if (!doctor.verified) throw new HttpError(403, "not_verified", "Your doctor account is not verified yet.");

  if (body.action === "add_walk_in") {
    const date = body.visit_date ?? todayIndia();
    if (typeof date !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(date) || isNaN(Date.parse(date))) {
      throw new HttpError(400, "invalid_date", "visit_date must be a date like 2026-12-04.");
    }
    const id = await callDb<number>("add_walk_in", {
      p_doctor: caller.userId, p_date: date,
      p_age_group: body.age_group || null, p_sex: body.sex || null,
    });
    return json({ id });
  }

  if (body.action === "remove_walk_in") {
    if (!Number.isInteger(body.id)) throw new HttpError(400, "invalid_input", "id must be a number.");
    await callDb("remove_walk_in", { p_doctor: caller.userId, p_id: body.id });
    return json({ removed: true });
  }

  if (body.action !== "month") throw new HttpError(400, "invalid_input", "action must be month, add_walk_in or remove_walk_in.");

  const month = body.month === undefined || body.month === null || body.month === "" ? todayIndia().slice(0, 7) : body.month;
  const m = typeof month === "string" ? MONTH_RE.exec(month) : null;
  if (!m) throw new HttpError(400, "invalid_input", "month must look like 2026-12.");
  const y = Number(m[1]), mo = Number(m[2]);

  // 12 months ending with the chosen month
  const months: string[] = [];
  for (let i = 11; i >= 0; i--) {
    const d = new Date(Date.UTC(y, mo - 1 - i, 1));
    months.push(monthKey(d.getUTCFullYear(), d.getUTCMonth() + 1));
  }
  const from = `${months[0]}-01`;
  const to = `${month}-${String(lastDay(y, mo)).padStart(2, "0")}`;
  const rows = (await callDb<Visit[]>("doctor_visit_rows", { p_doctor: caller.userId, p_from: from, p_to: to })) ?? [];

  const visits = rows.filter((v) => v.visit_date.startsWith(month));
  const cutoff = Date.now() - 24 * 3600e3;
  const ages: Record<string, number> = { "0-17": 0, "18-40": 0, "41-60": 0, "61+": 0, unknown: 0 };
  const sexes: Record<string, number> = { male: 0, female: 0, unknown: 0 };
  for (const v of visits) {
    ages[v.age_group ?? "unknown"]++;
    sexes[v.sex ?? "unknown"]++;
  }
  const medtrail = visits.filter((v) => v.source !== "walk_in");
  const summary = {
    total: visits.length,
    medtrail: medtrail.length,
    qr: visits.filter((v) => v.source === "qr").length,
    emergency: visits.filter((v) => v.source === "break_glass").length,
    walk_in: visits.filter((v) => v.source === "walk_in").length,
    new_patients: medtrail.filter((v) => v.visit_number === 1).length,
    returning: medtrail.filter((v) => (v.visit_number ?? 0) > 1).length,
    notes_written: medtrail.filter((v) => v.note_written).length,
    by_age_group: ages,
    by_sex: sexes,
  };
  const trend = months.map((k) => {
    const inMonth = rows.filter((v) => v.visit_date.startsWith(k));
    const walk = inMonth.filter((v) => v.source === "walk_in").length;
    return { month: k, medtrail: inMonth.length - walk, walk_in: walk, total: inMonth.length };
  });

  return json({
    month,
    visits: visits.map(({ created_at, ...v }) => ({ ...v, removable: v.source === "walk_in" && Date.parse(created_at) > cutoff })),
    summary,
    trend,
  });
}));
