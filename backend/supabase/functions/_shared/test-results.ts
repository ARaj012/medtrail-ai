// Validation of test results against the frozen team data contract:
// {"report_id","patient_id","test_name","value","unit","ref_low","ref_high","test_date","lab_name"}
// The website sends only the editable fields; report_id and patient_id are ALWAYS set by
// the server, so a patient can never attach values to someone else's report.

import { HttpError } from "./http.ts";

export interface EditableResult {
  test_name: string;
  value: number;
  unit: string;
  ref_low: number | null;
  ref_high: number | null;
  test_date: string;
  lab_name: string | null;
}

const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;
const MAX_ROWS = 100;

function num(v: unknown, field: string, i: number, optional: boolean): number | null {
  if (optional && (v === null || v === undefined || v === "")) return null;
  const n = typeof v === "string" ? Number(v) : v;
  if (typeof n !== "number" || !Number.isFinite(n)) {
    throw new HttpError(400, "invalid_input", `Row ${i + 1}: ${field} must be a number.`);
  }
  return n;
}

function text(v: unknown, field: string, i: number, max: number, optional: boolean): string | null {
  if (optional && (v === null || v === undefined || v === "")) return null;
  if (typeof v !== "string" || !v.trim() || v.trim().length > max) {
    throw new HttpError(400, "invalid_input", `Row ${i + 1}: ${field} is required (at most ${max} characters).`);
  }
  return v.trim();
}

/** Checks a list of results and returns clean copies. Throws 400 with the row number on any problem. */
export function validateResults(rows: unknown): EditableResult[] {
  if (!Array.isArray(rows) || rows.length === 0) {
    throw new HttpError(400, "invalid_input", "test_results must be a non-empty list.");
  }
  if (rows.length > MAX_ROWS) throw new HttpError(400, "invalid_input", `At most ${MAX_ROWS} results per report.`);

  const today = new Date().toISOString().slice(0, 10);
  const seen = new Set<string>();
  return rows.map((raw, i) => {
    if (!raw || typeof raw !== "object") throw new HttpError(400, "invalid_input", `Row ${i + 1} is not an object.`);
    const r = raw as Record<string, unknown>;
    const out: EditableResult = {
      test_name: text(r.test_name, "test_name", i, 80, false)!,
      value: num(r.value, "value", i, false)!,
      unit: text(r.unit, "unit", i, 20, false)!,
      ref_low: num(r.ref_low, "ref_low", i, true),
      ref_high: num(r.ref_high, "ref_high", i, true),
      test_date: String(r.test_date ?? ""),
      lab_name: text(r.lab_name, "lab_name", i, 120, true),
    };
    if (!DATE_RE.test(out.test_date) || isNaN(Date.parse(out.test_date)) || out.test_date > today) {
      throw new HttpError(400, "invalid_input", `Row ${i + 1}: test_date must be a past date like 2026-10-20.`);
    }
    if (out.ref_low !== null && out.ref_high !== null && out.ref_low > out.ref_high) {
      throw new HttpError(400, "invalid_input", `Row ${i + 1}: ref_low cannot be above ref_high.`);
    }
    const key = out.test_name.toLowerCase();
    if (seen.has(key)) throw new HttpError(400, "invalid_input", `Row ${i + 1}: ${out.test_name} appears twice.`);
    seen.add(key);
    return out;
  });
}
