// Shared HTTP helpers for every MedTrail Edge Function.
// Rule: never log request bodies or patient data. Log only short error codes.

export const corsHeaders = {
  "Access-Control-Allow-Origin": "*", // auth is a Bearer token, not a cookie, so * is safe
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};

/** An error that becomes a clean JSON response: {"error": code, "message": ...}. */
export class HttpError extends Error {
  constructor(public status: number, public code: string, message: string) {
    super(message);
  }
}

export function json(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { ...corsHeaders, "Content-Type": "application/json" },
  });
}

/**
 * Wraps a handler: answers the browser's CORS pre-check, allows only POST,
 * turns HttpError into a JSON error, and hides unexpected errors (500, no details).
 */
export function handle(fn: (req: Request) => Promise<Response>) {
  return async (req: Request): Promise<Response> => {
    if (req.method === "OPTIONS") return new Response("ok", { headers: corsHeaders });
    if (req.method !== "POST") return json({ error: "method_not_allowed", message: "Use POST." }, 405);
    try {
      return await fn(req);
    } catch (err) {
      if (err instanceof HttpError) return json({ error: err.code, message: err.message }, err.status);
      console.error("internal_error", err instanceof Error ? err.name : "unknown"); // no patient data
      return json({ error: "internal_error", message: "Something went wrong. Please try again." }, 500);
    }
  };
}

/** Reads a JSON body; an empty or broken body becomes a 400. */
export async function readJson(req: Request): Promise<Record<string, unknown>> {
  try {
    const body = await req.json();
    if (body && typeof body === "object" && !Array.isArray(body)) return body as Record<string, unknown>;
  } catch { /* fall through */ }
  throw new HttpError(400, "invalid_json", "The request body must be a JSON object.");
}

const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;

/** Optional YYYY-MM-DD date. Returns null when missing. */
export function optionalDate(value: unknown, field: string): string | null {
  if (value === undefined || value === null || value === "") return null;
  if (typeof value !== "string" || !DATE_RE.test(value) || isNaN(Date.parse(value))) {
    throw new HttpError(400, "invalid_input", `${field} must be a date like 2026-10-20.`);
  }
  return value;
}

/** Optional short text, trimmed. Returns null when missing. */
export function optionalText(value: unknown, field: string, max = 200): string | null {
  if (value === undefined || value === null || value === "") return null;
  if (typeof value !== "string" || value.trim().length > max) {
    throw new HttpError(400, "invalid_input", `${field} must be text of at most ${max} characters.`);
  }
  return value.trim();
}
