// Positive / Negative ("qualitative") test results (owner: Member 2).
// The SAME list of test names is used by the OCR service (ocr-service/app/qualitative.py) and the
// website (frontend/src/content/test-groups.json, group "infection"). Change all three together.

import { HttpError } from "./http.ts";

export const QUALITATIVE_TESTS = [
  "Malaria Parasite (Smear)", "Malaria Antigen", "Malaria Antigen (P. falciparum)", "Malaria Antigen (P. vivax)",
  "Dengue NS1 Antigen", "Dengue IgM", "Dengue IgG",
  "Widal Test", "Widal: S. Typhi O", "Widal: S. Typhi H", "Widal: S. Paratyphi AH", "Widal: S. Paratyphi BH",
  "Typhidot IgM", "Typhidot IgG", "Chikungunya IgM", "Leptospira IgM", "Scrub Typhus IgM", "HBsAg", "Anti-HCV",
];
export const RESULTS = ["positive", "negative", "equivocal"] as const;

export interface QualitativeRow {
  test_name: string;
  result: typeof RESULTS[number];
  detail: string | null;
  test_date: string;
  lab_name: string | null;
}

const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;
const BY_LOWER = new Map(QUALITATIVE_TESTS.map((n) => [n.toLowerCase(), n]));
// detail is a short printed extra only: a titre (1:160), a species, "weak" ... never free text with digits runs
const DETAIL_RE = /^[A-Za-z0-9 .:/()+\-]{1,60}$/;

/** Checks Positive/Negative rows; returns clean copies. Throws 400 naming the row on any problem. */
export function validateQualitative(rows: unknown): QualitativeRow[] {
  if (rows === undefined || rows === null) return [];
  if (!Array.isArray(rows) || rows.length > 30) {
    throw new HttpError(400, "invalid_input", "qualitative_results must be a list of at most 30.");
  }
  const today = new Date().toISOString().slice(0, 10);
  const seen = new Set<string>();
  return rows.map((raw, i) => {
    const w = `Positive/Negative row ${i + 1}`;
    if (!raw || typeof raw !== "object") throw new HttpError(400, "invalid_input", `${w} is not an object.`);
    const r = raw as Record<string, unknown>;
    const name = BY_LOWER.get(String(r.test_name ?? "").trim().toLowerCase());
    if (!name) throw new HttpError(400, "invalid_input", `${w}: choose a test from the list.`);
    if (!RESULTS.includes(r.result as typeof RESULTS[number])) {
      throw new HttpError(400, "invalid_input", `${w} (${name}): choose Positive, Negative or Equivocal.`);
    }
    let detail: string | null = null;
    if (r.detail !== undefined && r.detail !== null && String(r.detail).trim() !== "") {
      detail = String(r.detail).trim();
      if (!DETAIL_RE.test(detail) || /\d{5,}/.test(detail)) {
        throw new HttpError(400, "invalid_input", `${w} (${name}): the extra detail may hold only a short titre or note.`);
      }
    }
    const date = String(r.test_date ?? "");
    if (!DATE_RE.test(date) || isNaN(Date.parse(date)) || date > today) {
      throw new HttpError(400, "invalid_input", `${w} (${name}): the date must be a past date like 2026-10-20.`);
    }
    const lab = typeof r.lab_name === "string" && r.lab_name.trim() ? r.lab_name.trim().slice(0, 120) : null;
    if (seen.has(name)) throw new HttpError(400, "invalid_input", `${w}: ${name} appears twice.`);
    seen.add(name);
    return { test_name: name, result: r.result as QualitativeRow["result"], detail, test_date: date, lab_name: lab };
  });
}
