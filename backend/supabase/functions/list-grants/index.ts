// list-grants (owner: Member 3): who can see my record? / whose record can I see?
//
// PATIENT: Request {}  Response { "grants": [ { id, patient_id, source ('qr'|'break_glass'), status,
//          doctor_id, doctor_registration_number, doctor_hospital, doctor_name, reason, created_at, redeemed_at,
//          approved_at, expires_at, revoked_at, scan_before (qr only) } ] }  newest first, max 200.
//          status: 'waiting_for_scan' | 'waiting_for_nominee' | 'active' | 'expired' | 'revoked'
// DOCTOR:  Request {}  Response { "grants": [...] }  only the doctor's ACTIVE grants (the patients
//          they may open now with get-records).
// Errors:  401, 403
// Token hashes are never returned.

import { handle, json } from "../_shared/http.ts";
import { adminClient, requireCaller } from "../_shared/auth.ts";

interface Row {
  id: string; patient_id: string; doctor_id: string | null; source: string; reason: string | null;
  created_at: string; redeemed_at: string | null; approved_at: string | null; expires_at: string;
  revoked: boolean; revoked_at: string | null; token_expires_at: string | null;
}

function statusOf(g: Row, now: number): string {
  if (g.revoked) return "revoked";
  if (Date.parse(g.expires_at) <= now) return "expired";
  if (g.source === "break_glass" && !g.approved_at) return "waiting_for_nominee";
  if (g.source === "qr" && !g.doctor_id) {
    return g.token_expires_at && Date.parse(g.token_expires_at) > now ? "waiting_for_scan" : "expired";
  }
  return "active";
}

Deno.serve(handle(async (req) => {
  const caller = await requireCaller(req, ["patient", "doctor"]);
  const db = adminClient();
  const cols = "id, patient_id, doctor_id, source, reason, created_at, redeemed_at, approved_at, expires_at, revoked, revoked_at, token_expires_at";
  let q = db.from("access_grants").select(cols).order("created_at", { ascending: false }).limit(200);
  q = caller.role === "patient"
    ? q.eq("patient_id", caller.userId)
    : q.eq("doctor_id", caller.userId).eq("revoked", false).not("approved_at", "is", null)
      .gt("expires_at", new Date().toISOString());
  const { data, error } = await q;
  if (error) throw new Error("grants_lookup_failed");
  const rows = (data ?? []) as Row[];

  const doctorIds = [...new Set(rows.map((g) => g.doctor_id).filter((d): d is string => !!d))];
  const doctors = new Map<string, { registration_number: string | null; hospital: string | null; display_name: string | null }>();
  if (doctorIds.length) {
    const { data: ds, error: dErr } = await db.from("doctors").select("id, registration_number, hospital, display_name").in("id", doctorIds);
    if (dErr) throw new Error("doctors_lookup_failed");
    for (const d of ds ?? []) doctors.set(d.id, d);
  }

  const now = Date.now();
  return json({
    grants: rows.map((g) => {
      const { revoked: _revoked, token_expires_at, ...rest } = g;
      const doc = g.doctor_id ? doctors.get(g.doctor_id) : undefined;
      return {
        ...rest,
        status: statusOf(g, now),
        doctor_registration_number: doc?.registration_number ?? null,
        doctor_hospital: doc?.hospital ?? null,
        doctor_name: doc?.display_name ?? null,
        ...(g.source === "qr" ? { scan_before: token_expires_at } : {}),
      };
    }),
  });
}));
