// Login check shared by every MedTrail Edge Function.
//
// 1. Read the user's access token from "Authorization: Bearer <token>".
// 2. Ask Supabase Auth who it belongs to (a fake or expired token is rejected here).
// 3. Look up the role with public.user_role(): 'patient' or 'doctor'.
// The admin client uses the secret key and bypasses RLS, so EVERY query made with it
// must filter by the caller's id. It never leaves the server.

import { createClient, type SupabaseClient } from "npm:@supabase/supabase-js@2";
import { HttpError } from "./http.ts";

export type Role = "patient" | "doctor";
export interface Caller {
  userId: string;
  role: Role;
}

function secretKey(): string {
  // New key system first (SUPABASE_SECRET_KEYS = {"default": "sb_secret_..."}),
  // then the legacy service_role key (works until the end of 2026).
  const keys = Deno.env.get("SUPABASE_SECRET_KEYS");
  if (keys) {
    try {
      const k = JSON.parse(keys)["default"];
      if (k) return k;
    } catch { /* fall back */ }
  }
  const legacy = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");
  if (legacy) return legacy;
  throw new Error("missing_secret_key");
}

let admin: SupabaseClient | null = null;

/** Server-only client with full access. Never return it or its key to the website. */
export function adminClient(): SupabaseClient {
  if (!admin) {
    admin = createClient(Deno.env.get("SUPABASE_URL")!, secretKey(), {
      auth: { persistSession: false, autoRefreshToken: false },
    });
  }
  return admin;
}

/** Checks the login and returns who is calling. Throws 401 / 403 otherwise. */
export async function requireCaller(req: Request, allowed: Role[]): Promise<Caller> {
  const header = req.headers.get("Authorization") ?? "";
  const token = header.startsWith("Bearer ") ? header.slice(7).trim() : "";
  if (!token) throw new HttpError(401, "not_logged_in", "Please log in.");

  const db = adminClient();
  const { data, error } = await db.auth.getUser(token);
  if (error || !data?.user) throw new HttpError(401, "not_logged_in", "Your login has expired. Please log in again.");

  const { data: role, error: roleError } = await db.rpc("user_role", { uid: data.user.id });
  if (roleError) throw new Error("role_lookup_failed");
  if (!role || !allowed.includes(role as Role)) {
    throw new HttpError(403, "not_allowed", "Your account type cannot do this.");
  }
  return { userId: data.user.id, role: role as Role };
}
