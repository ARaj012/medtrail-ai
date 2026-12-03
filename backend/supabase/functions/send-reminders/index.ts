// send-reminders (owner: Member 2): follow-up reminder emails, run once a day by a scheduler.
//
// Who:      the scheduler only (pg_cron, migration 20261204000300): header "x-cron-key" must equal
//           app_settings.reminder_cron_key, a random value generated inside the database (no user login).
// What:     for every PENDING follow-up with email_reminder = true:
//             due TOMORROW (India time) and no "before" email yet -> "Your follow-up visit is tomorrow"
//             due TODAY and no "on the day" email yet            -> "Your follow-up visit is today"
//           The email has NO health details (no reason, no results): only the date, the doctor's name and a
//           link to MedTrail. Each email is sent once (reminded_before_at / reminded_on_at).
// Mail:     SMTP from secrets: SMTP_HOST, SMTP_PORT, SMTP_USER, SMTP_PASS (Gmail app password), SMTP_FROM,
//           SMTP_SECURE ("true" for port 465). Missing settings -> nothing is sent, answer says so.
//           Optional MEDTRAIL_SITE_URL for the link in the email.
// Request   POST {}  (optional { "dry_run": true } lists what would be sent, sends nothing)
// Response  { "today", "due_tomorrow", "due_today", "sent", "failed", "skipped" }
// Errors:   401 bad or missing x-cron-key

import { SMTPClient } from "https://deno.land/x/denomailer@1.6.0/mod.ts";
import { handle, HttpError, json } from "../_shared/http.ts";
import { adminClient } from "../_shared/auth.ts";

const todayIndia = () => new Date(Date.now() + 5.5 * 3600e3).toISOString().slice(0, 10);
const addDays = (d: string, n: number) => new Date(Date.parse(`${d}T00:00:00Z`) + n * 86400e3).toISOString().slice(0, 10);

/** Constant-time comparison, so the key cannot be guessed from response times. */
function sameKey(a: string, b: string): boolean {
  const x = new TextEncoder().encode(a), y = new TextEncoder().encode(b);
  let diff = x.length ^ y.length;
  for (let i = 0; i < Math.max(x.length, y.length); i++) diff |= (x[i] ?? 0) ^ (y[i] ?? 0);
  return diff === 0;
}

function niceDate(d: string): string {
  return new Date(`${d}T00:00:00Z`).toLocaleDateString("en-IN", { weekday: "long", day: "numeric", month: "long", year: "numeric", timeZone: "UTC" });
}

function message(kind: "before" | "on", due: string, doctor: string | null, site: string | null) {
  const when = kind === "on" ? "today" : "tomorrow";
  const whenHi = kind === "on" ? "aaj" : "kal";
  const who = doctor ? `with Dr. ${doctor}` : "with your doctor";
  const subject = `MedTrail: your follow-up visit is ${when} (${niceDate(due)})`;
  const link = site ? `\n\nOpen MedTrail: ${site}` : "";
  const text =
    `Hello,\n\nThis is a reminder that your follow-up visit ${who} is ${when}, ${niceDate(due)}.` +
    `\nAapka doctor ke paas wapas jaane ka din ${whenHi} hai.${link}` +
    `\n\nAfter the visit you can mark it as done in MedTrail (Follow-ups).` +
    `\n\nYou get this email because a follow-up was saved in your MedTrail record. You can turn reminders off on the Follow-ups page.` +
    `\n\nMedTrail (college project). This email has no medical details on purpose.`;
  return { subject, text };
}

Deno.serve(handle(async (req) => {
  const db = adminClient();
  const { data: setting } = await db.from("app_settings").select("value").eq("name", "reminder_cron_key").maybeSingle();
  const expected = setting?.value ?? "";
  const given = req.headers.get("x-cron-key") ?? "";
  if (expected.length < 32 || !sameKey(given, expected)) throw new HttpError(401, "not_allowed", "Missing or wrong scheduler key.");
  let dryRun = false;
  try {
    dryRun = (await req.json())?.dry_run === true;
  } catch { /* empty body */ }

  const today = todayIndia();
  const tomorrow = addDays(today, 1);
  const { data: rows, error } = await db.from("follow_ups")
    .select("id, patient_id, doctor_id, due_date, reminded_before_at, reminded_on_at")
    .eq("status", "pending").eq("email_reminder", true).in("due_date", [today, tomorrow]).limit(1000);
  if (error) throw new Error("follow_ups_lookup_failed");

  const jobs = (rows ?? []).flatMap((f) =>
    f.due_date === tomorrow && !f.reminded_before_at ? [{ f, kind: "before" as const }]
      : f.due_date === today && !f.reminded_on_at ? [{ f, kind: "on" as const }] : []);
  const result = { today, due_tomorrow: jobs.filter((j) => j.kind === "before").length, due_today: jobs.filter((j) => j.kind === "on").length,
    sent: 0, failed: 0, skipped: null as string | null };
  if (dryRun) return json({ ...result, skipped: "dry_run" });

  const host = Deno.env.get("SMTP_HOST"), from = Deno.env.get("SMTP_FROM");
  if (!host || !from) return json({ ...result, skipped: "smtp_not_configured" });
  const port = Number(Deno.env.get("SMTP_PORT") ?? "465");
  const tls = (Deno.env.get("SMTP_SECURE") ?? (port === 465 ? "true" : "false")) === "true";
  const user = Deno.env.get("SMTP_USER");
  // Deno-native SMTP (Deno.connectTls / Deno.connect). Port 465 with TLS for Gmail; plain only for the local test inbox.
  const client = new SMTPClient({
    connection: { hostname: host, port, tls, ...(user ? { auth: { username: user, password: Deno.env.get("SMTP_PASS") ?? "" } } : {}) },
    debug: { allowUnsecure: !tls, noStartTLS: !tls, log: false },
  });
  const site = Deno.env.get("MEDTRAIL_SITE_URL") ?? null;

  for (const { f, kind } of jobs) {
    try {
      const { data: u } = await db.auth.admin.getUserById(f.patient_id);
      const to = u?.user?.email;
      if (!to) { result.failed++; continue; }
      let doctor: string | null = null;
      if (f.doctor_id) {
        const { data: d } = await db.from("doctors").select("display_name").eq("id", f.doctor_id).maybeSingle();
        doctor = d?.display_name ?? null;
      }
      const { subject, text } = message(kind, f.due_date, doctor, site);
      await client.send({ from, to, subject, content: text });
      await db.from("follow_ups").update(kind === "before" ? { reminded_before_at: new Date().toISOString() } : { reminded_on_at: new Date().toISOString() })
        .eq("id", f.id);
      result.sent++;
    } catch (err) {
      result.failed++;
      // the SMTP server's reply (e.g. "535 Username and Password not accepted"), with any address masked
      const msg = (err instanceof Error ? err.message : String(err)).replace(/[\w.+-]+@[\w.-]+/g, "<address>").slice(0, 120);
      console.error("reminder_failed", err instanceof Error ? err.name : "unknown", (err as { code?: string })?.code ?? "", msg);
    }
  }
  try { await client.close(); } catch { /* already closed */ }
  return json(result);
}));
