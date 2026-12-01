// The ONLY way the website talks to the backend: Supabase (auth, Edge Functions, storage).
// Never call the Python services directly and never use the service-role key here.
import { createClient } from "@supabase/supabase-js";

const url = import.meta.env.VITE_SUPABASE_URL;
const anonKey = import.meta.env.VITE_SUPABASE_ANON_KEY;

export const configMissing = !url || !anonKey;

export const supabase = configMissing ? null : createClient(url, anonKey);

/** An error carrying the backend's {error, message}. */
export class ApiError extends Error {
  constructor(code, message, status) {
    super(message);
    this.code = code;
    this.status = status;
  }
}

/** Calls an Edge Function with the user's session. Throws ApiError with the backend's message. */
export async function call(name, body = {}) {
  const { data, error } = await supabase.functions.invoke(name, { body });
  if (!error) return data;
  const res = error.context;
  if (res && typeof res.json === "function") {
    let payload = null;
    try {
      payload = await res.clone().json();
    } catch {
      /* not JSON */
    }
    if (payload?.message) throw new ApiError(payload.error, payload.message, res.status);
    throw new ApiError("http_" + res.status, `The server answered ${res.status}. Please try again.`, res.status);
  }
  throw new ApiError("network", "Could not reach the server. Check your connection and try again.", 0);
}

/** Asks the backend for a 5-minute signed link to a report's file: { signed_url, expires_in, file_name }. */
export function getReportLink(reportId) {
  return call("get-report-file", { report_id: reportId });
}
