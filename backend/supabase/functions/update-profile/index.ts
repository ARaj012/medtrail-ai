// update-profile (owner: Member 2): read or update the logged-in PATIENT's health profile.
//
// The ML service needs age, sex, height, weight and the latest blood pressure; without them it
// answers "needs_more_data" instead of a risk estimate.
//
// Request  {}                                   -> just returns the current profile
//          { "age": 51, "sex": "male", "pregnant": false, "height_cm": 173.1, "weight_kg": 101.4,
//            "systolic_bp": 145, "diastolic_bp": 101, "bp_date": "2026-10-20",
//            "blood_group": "B+", "emergency_profile_on": false }   any subset; null clears a field
// Response { "profile": { ...all fields... } }
// Errors:  400 invalid_input (field named), 401, 403 (doctors have no patient profile)
// No names, phone numbers or addresses are stored (there are no such fields).

import { handle, HttpError, json, readJson } from "../_shared/http.ts";
import { adminClient, requireCaller } from "../_shared/auth.ts";

const FIELDS = "age, sex, pregnant, height_cm, weight_kg, systolic_bp, diastolic_bp, bp_date, blood_group, emergency_profile_on";
const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;
const GROUPS = ["A+", "A-", "B+", "B-", "AB+", "AB-", "O+", "O-"];

type Check = (v: unknown) => boolean;
const num = (min: number, max: number, integer = false): Check => (v) =>
  typeof v === "number" && Number.isFinite(v) && v >= min && v <= max && (!integer || Number.isInteger(v));
const RULES: Record<string, [Check, string]> = {
  age: [num(0, 120, true), "a whole number 0-120"],
  sex: [(v) => v === "male" || v === "female", "'male' or 'female'"],
  pregnant: [(v) => typeof v === "boolean", "true or false"],
  height_cm: [num(30, 250), "a number 30-250"],
  weight_kg: [num(1, 400), "a number 1-400"],
  systolic_bp: [num(50, 300, true), "a whole number 50-300"],
  diastolic_bp: [num(20, 200, true), "a whole number 20-200"],
  bp_date: [(v) => typeof v === "string" && DATE_RE.test(v) && !isNaN(Date.parse(v)) &&
    v <= new Date().toISOString().slice(0, 10), "a past date like 2026-10-20"],
  blood_group: [(v) => typeof v === "string" && GROUPS.includes(v), GROUPS.join(", ")],
  emergency_profile_on: [(v) => typeof v === "boolean", "true or false"],
};
const NOT_NULL = new Set(["pregnant", "emergency_profile_on"]);

Deno.serve(handle(async (req) => {
  const caller = await requireCaller(req, ["patient"]);
  const body = await readJson(req);
  const db = adminClient();

  const update: Record<string, unknown> = {};
  for (const [key, value] of Object.entries(body)) {
    const rule = RULES[key];
    if (!rule) throw new HttpError(400, "invalid_input", `Unknown field '${key}'.`);
    if (value === null && !NOT_NULL.has(key)) {
      update[key] = null;
      continue;
    }
    if (!rule[0](value)) throw new HttpError(400, "invalid_input", `${key} must be ${rule[1]}.`);
    update[key] = value;
  }
  if ("pregnant" in update && update.pregnant === true && (update.sex ?? null) === "male") {
    throw new HttpError(400, "invalid_input", "pregnant cannot be true when sex is male.");
  }

  if (Object.keys(update).length) {
    const { error } = await db.from("patients").update(update).eq("id", caller.userId);
    if (error) {
      if (error.code === "23514") {
        throw new HttpError(400, "invalid_input", "Diastolic blood pressure must be lower than systolic.");
      }
      throw new Error("profile_update_failed");
    }
  }
  const { data, error } = await db.from("patients").select(FIELDS).eq("id", caller.userId).single();
  if (error || !data) throw new Error("profile_lookup_failed");
  return json({ profile: data });
}));
