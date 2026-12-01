// Calls to the team's Python services (OCR: Member 4, ML/AI: Member 5).
// Every call sends the shared secret in the X-Service-Key header, has a time limit,
// and never logs request or response bodies.

import { HttpError } from "./http.ts";

export type Service = "ocr" | "ml";

function baseUrl(service: Service): string {
  const name = service === "ocr" ? "OCR_SERVICE_URL" : "ML_SERVICE_URL";
  const url = Deno.env.get(name);
  if (!url) throw new HttpError(503, "service_not_configured", `The ${service.toUpperCase()} service is not configured.`);
  return url.replace(/\/+$/, "");
}

function serviceKey(): string {
  const key = Deno.env.get("MEDTRAIL_SERVICE_KEY");
  if (!key) throw new HttpError(503, "service_not_configured", "The service key is not configured.");
  return key;
}

/**
 * POST to a Python service and return its JSON.
 * body: a plain object (sent as JSON) or FormData (sent as multipart, for files).
 * Timeouts and service errors become 502/504 with a readable message.
 */
export async function callService(
  service: Service,
  path: string,
  body: Record<string, unknown> | FormData,
  timeoutMs: number,
): Promise<Record<string, unknown>> {
  const isForm = body instanceof FormData;
  let res: Response;
  try {
    res = await fetch(`${baseUrl(service)}${path}`, {
      method: "POST",
      headers: { "X-Service-Key": serviceKey(), ...(isForm ? {} : { "Content-Type": "application/json" }) },
      body: isForm ? body : JSON.stringify(body),
      signal: AbortSignal.timeout(timeoutMs),
    });
  } catch (err) {
    if (err instanceof DOMException && (err.name === "TimeoutError" || err.name === "AbortError")) {
      throw new HttpError(504, `${service}_timeout`, `The ${service.toUpperCase()} service took too long. Please try again.`);
    }
    throw new HttpError(502, `${service}_unreachable`, `The ${service.toUpperCase()} service is not reachable right now.`);
  }

  let data: Record<string, unknown> = {};
  try { data = await res.json(); } catch { /* non-JSON answer */ }

  if (!res.ok) {
    console.error(`${service}_error`, res.status); // status only, no body
    if (res.status === 422) {
      // Member 5's service returns {"error","message","details"}: safe to pass on (no patient data).
      throw new HttpError(422, `${service}_invalid_input`, String(data.message ?? "The service rejected the data."));
    }
    throw new HttpError(502, `${service}_failed`, `The ${service.toUpperCase()} service failed (HTTP ${res.status}).`);
  }
  return data;
}
