import { useCallback, useEffect, useState } from "react";
import { BellRing, CalendarClock, CalendarPlus, Check, Mail, MailX, X } from "lucide-react";
import { call } from "../api.js";
import { ErrorBox, localDate } from "../ui.jsx";
import { Skeleton, useToast } from "../shell.jsx";
import { pick, useLang } from "../i18n.jsx";

const T = {
  next: { en: "Next doctor visit", hi: "अगली डॉक्टर विज़िट", kn: "ಮುಂದಿನ ವೈದ್ಯರ ಭೇಟಿ" },
  today: { en: "Today is your follow-up day", hi: "आज आपकी डॉक्टर विज़िट का दिन है", kn: "ಇಂದು ನಿಮ್ಮ ಮರುಭೇಟಿಯ ದಿನ" },
  tomorrow: { en: "Tomorrow", hi: "कल", kn: "ನಾಳೆ" },
  daysLeft: { en: "days left", hi: "दिन बाकी", kn: "ದಿನ ಬಾಕಿ" },
  dayLeft: { en: "day left", hi: "दिन बाकी", kn: "ದಿನ ಬಾಕಿ" },
  overdue: { en: "days overdue", hi: "दिन निकल गए", kn: "ದಿನ ಮೀರಿದೆ" },
  done: { en: "Visit done", hi: "विज़िट हो गई", kn: "ಭೇಟಿ ಆಯಿತು" },
  cancel: { en: "Cancel", hi: "रद्द करें", kn: "ರದ್ದು" },
  calendar: { en: "Add to phone calendar", hi: "फ़ोन कैलेंडर में जोड़ें", kn: "ಫೋನ್ ಕ್ಯಾಲೆಂಡರ್‌ಗೆ ಸೇರಿಸಿ" },
  emailOn: { en: "Email reminder on", hi: "ईमेल रिमाइंडर चालू", kn: "ಇಮೇಲ್ ಜ್ಞಾಪನೆ ಆನ್" },
  emailOff: { en: "Email reminder off", hi: "ईमेल रिमाइंडर बंद", kn: "ಇಮೇಲ್ ಜ್ಞಾಪನೆ ಆಫ್" },
  add: { en: "Add a follow-up yourself", hi: "खुद फ़ॉलो-अप जोड़ें", kn: "ನೀವೇ ಮರುಭೇಟಿ ಸೇರಿಸಿ" },
  addHint: {
    en: "If your doctor told you to come back (or wrote it on the prescription), save it here. Your doctor can also set it from their MedTrail when they open your record.",
    hi: "अगर डॉक्टर ने दोबारा आने को कहा (या पर्चे पर लिखा), तो यहाँ सेव करें। डॉक्टर आपका रिकॉर्ड खोलकर MedTrail से भी सेट कर सकते हैं।",
    kn: "ವೈದ್ಯರು ಮತ್ತೆ ಬರಲು ಹೇಳಿದ್ದರೆ (ಅಥವಾ ಚೀಟಿಯಲ್ಲಿ ಬರೆದಿದ್ದರೆ) ಇಲ್ಲಿ ಉಳಿಸಿ. ವೈದ್ಯರೂ ನಿಮ್ಮ ದಾಖಲೆ ತೆರೆದು MedTrail ನಿಂದ ಹೊಂದಿಸಬಹುದು.",
  },
  after: { en: "Come back after", hi: "इतने दिन बाद आएँ", kn: "ಎಷ್ಟು ದಿನದ ನಂತರ" },
  orDate: { en: "or on this date", hi: "या इस तारीख को", kn: "ಅಥವಾ ಈ ದಿನಾಂಕ" },
  reason: { en: "Reason (optional)", hi: "कारण (वैकल्पिक)", kn: "ಕಾರಣ (ಐಚ್ಛಿಕ)" },
  emailMe: { en: "Email me the day before and on the day", hi: "एक दिन पहले और उसी दिन मुझे ईमेल करें", kn: "ಹಿಂದಿನ ದಿನ ಮತ್ತು ಅದೇ ದಿನ ಇಮೇಲ್ ಮಾಡಿ" },
  save: { en: "Save follow-up", hi: "फ़ॉलो-अप सेव करें", kn: "ಮರುಭೇಟಿ ಉಳಿಸಿ" },
  list: { en: "All follow-ups", hi: "सभी फ़ॉलो-अप", kn: "ಎಲ್ಲಾ ಮರುಭೇಟಿಗಳು" },
  none: { en: "No follow-up visits yet.", hi: "अभी कोई फ़ॉलो-अप नहीं।", kn: "ಇನ್ನೂ ಯಾವುದೇ ಮರುಭೇಟಿ ಇಲ್ಲ." },
  setBy: { en: "Set by", hi: "किसने सेट किया", kn: "ಯಾರು ಹೊಂದಿಸಿದರು" },
  you: { en: "you", hi: "आप", kn: "ನೀವು" },
};

/** Whole days from today (India/user local) to a YYYY-MM-DD date; negative = past. */
export function daysUntil(date) {
  return Math.round((Date.parse(`${date}T00:00:00`) - Date.parse(`${localDate()}T00:00:00`)) / 86400e3);
}
const nice = (d) => new Date(`${d}T00:00:00`).toLocaleDateString(undefined, { weekday: "short", day: "numeric", month: "short", year: "numeric" });
const doctorOf = (f) => (f.doctor_name ? `Dr. ${f.doctor_name}${f.doctor_hospital ? `, ${f.doctor_hospital}` : ""}` : f.set_by === "doctor" ? "your doctor" : null);

/** A calendar file with an all-day event and a reminder the evening before (works offline, no email needed). */
export function downloadIcs(f) {
  const d = f.due_date.replace(/-/g, "");
  const next = new Date(Date.parse(`${f.due_date}T00:00:00Z`) + 86400e3).toISOString().slice(0, 10).replace(/-/g, "");
  const who = doctorOf(f);
  const ics = [
    "BEGIN:VCALENDAR", "VERSION:2.0", "PRODID:-//MedTrail//Follow-up//EN", "BEGIN:VEVENT",
    `UID:${f.id}@medtrail`, `DTSTAMP:${new Date().toISOString().replace(/[-:]/g, "").slice(0, 15)}Z`,
    `DTSTART;VALUE=DATE:${d}`, `DTEND;VALUE=DATE:${next}`,
    `SUMMARY:Doctor follow-up visit${who ? ` (${who.replace(/[,;]/g, " ")})` : ""}`,
    "DESCRIPTION:Saved in MedTrail.",
    "BEGIN:VALARM", "ACTION:DISPLAY", "DESCRIPTION:Doctor follow-up visit tomorrow", "TRIGGER:-PT6H", "END:VALARM",
    "END:VEVENT", "END:VCALENDAR",
  ].join("\r\n");
  const a = Object.assign(document.createElement("a"), { href: URL.createObjectURL(new Blob([ics], { type: "text/calendar" })), download: `medtrail-follow-up-${f.due_date}.ics` });
  a.click();
  URL.revokeObjectURL(a.href);
}

/** Big countdown for the next pending follow-up (dashboard). Nothing when there is none. */
export function FollowUpCountdown({ followUps = [], goTo }) {
  const [lang] = useLang();
  const next = followUps.filter((f) => f.status === "pending").sort((a, b) => a.due_date.localeCompare(b.due_date))[0];
  if (!next) return null;
  const n = daysUntil(next.due_date);
  const who = doctorOf(next);
  return (
    <section className={`card countdown ${n <= 0 ? "is-today" : n <= 2 ? "is-soon" : ""}`} aria-labelledby="cd-title">
      <div className="countdown-num" aria-hidden="true">
        {n > 0 ? n : n === 0 ? "!" : Math.abs(n)}
      </div>
      <div>
        <h2 id="cd-title" className="section-title">
          <CalendarClock size={20} aria-hidden="true" /> {n === 0 ? pick(T.today, lang) : pick(T.next, lang)}
        </h2>
        <p>
          <strong>
            {n === 1 ? pick(T.tomorrow, lang) : n > 1 ? `${n} ${pick(T.daysLeft, lang)}` : n < 0 ? `${Math.abs(n)} ${pick(T.overdue, lang)}` : ""}
          </strong>{" "}
          {nice(next.due_date)}
          {who && ` · ${who}`}
        </p>
        {next.reason && <p className="small muted">{next.reason}</p>}
        <div className="row">
          <button type="button" className="secondary small-btn" onClick={() => downloadIcs(next)}>
            <CalendarPlus size={14} aria-hidden="true" /> {pick(T.calendar, lang)}
          </button>
          {goTo && (
            <button type="button" className="secondary small-btn" onClick={() => goTo("followups")}>
              <BellRing size={14} aria-hidden="true" /> {pick(T.list, lang)}
            </button>
          )}
        </div>
      </div>
    </section>
  );
}

/** Patient: follow-up visits (set by a doctor or by the patient), email reminders and calendar files. */
export default function FollowUps() {
  const [lang] = useLang();
  const toast = useToast();
  const [items, setItems] = useState(null);
  const [error, setError] = useState(null);
  const [form, setForm] = useState({ days: "", due_date: "", reason: "", email_reminder: true });
  const [busy, setBusy] = useState(false);

  const load = useCallback(async () => {
    setError(null);
    try {
      setItems((await call("manage-follow-ups", { action: "list" })).follow_ups ?? []);
    } catch (err) {
      setError(err);
    }
  }, []);
  useEffect(() => {
    load();
  }, [load]);

  async function add(e) {
    e.preventDefault();
    setBusy(true);
    setError(null);
    try {
      const body = { action: "add", reason: form.reason.trim() || null, email_reminder: form.email_reminder };
      if (form.due_date) body.due_date = form.due_date;
      else body.days = Number(form.days);
      await call("manage-follow-ups", body);
      toast(pick({ en: "Follow-up saved.", hi: "फ़ॉलो-अप सेव हो गया।", kn: "ಮರುಭೇಟಿ ಉಳಿಸಲಾಗಿದೆ." }, lang));
      setForm({ days: "", due_date: "", reason: "", email_reminder: true });
      await load();
    } catch (err) {
      setError(err);
    } finally {
      setBusy(false);
    }
  }
  async function act(body) {
    setError(null);
    try {
      await call("manage-follow-ups", body);
      await load();
    } catch (err) {
      setError(err);
    }
  }

  if (!items) return error ? <ErrorBox error={error} onRetry={load} /> : <Skeleton label="Loading follow-ups…" lines={3} />;
  const pending = items.filter((f) => f.status === "pending");
  const past = items.filter((f) => f.status !== "pending").reverse();

  return (
    <>
      <FollowUpCountdown followUps={items} />

      <section className="card" aria-labelledby="fu-list">
        <h2 id="fu-list">{pick(T.list, lang)}</h2>
        {items.length === 0 ? (
          <p className="muted">{pick(T.none, lang)}</p>
        ) : (
          <ul className="fu-list">
            {[...pending, ...past].map((f) => {
              const n = daysUntil(f.due_date);
              return (
                <li key={f.id} className={`fu-item ${f.status}`}>
                  <div className="fu-main">
                    <strong>{nice(f.due_date)}</strong>{" "}
                    {f.status === "pending" ? (
                      <span className={`badge ${n <= 0 ? "bad" : n <= 2 ? "warn" : "info"}`}>
                        {n > 1 ? `${n} ${pick(T.daysLeft, lang)}` : n === 1 ? pick(T.tomorrow, lang) : n === 0 ? "today" : `${Math.abs(n)} ${pick(T.overdue, lang)}`}
                      </span>
                    ) : (
                      <span className="badge neutral">{f.status}</span>
                    )}
                    <div className="small muted">
                      {pick(T.setBy, lang)}: {f.set_by === "doctor" ? doctorOf(f) : pick(T.you, lang)}
                      {f.reason && ` · ${f.reason}`}
                    </div>
                  </div>
                  {f.status === "pending" && (
                    <div className="row fu-actions">
                      <button type="button" className="small-btn" onClick={() => act({ action: "done", id: f.id })}>
                        <Check size={14} aria-hidden="true" /> {pick(T.done, lang)}
                      </button>
                      <button type="button" className="secondary small-btn" onClick={() => downloadIcs(f)}>
                        <CalendarPlus size={14} aria-hidden="true" /> .ics
                      </button>
                      <button type="button" className="secondary small-btn" onClick={() => act({ action: "set_email", id: f.id, email_reminder: !f.email_reminder })}
                        title={pick(f.email_reminder ? T.emailOn : T.emailOff, lang)}>
                        {f.email_reminder ? <Mail size={14} aria-hidden="true" /> : <MailX size={14} aria-hidden="true" />} {pick(f.email_reminder ? T.emailOn : T.emailOff, lang)}
                      </button>
                      <button type="button" className="secondary small-btn" onClick={() => window.confirm("Cancel this follow-up?") && act({ action: "cancel", id: f.id })}>
                        <X size={14} aria-hidden="true" /> {pick(T.cancel, lang)}
                      </button>
                    </div>
                  )}
                </li>
              );
            })}
          </ul>
        )}
        <ErrorBox error={error} />
      </section>

      <section className="card" aria-labelledby="fu-add">
        <h2 id="fu-add">{pick(T.add, lang)}</h2>
        <p className="small muted">{pick(T.addHint, lang)}</p>
        <form onSubmit={add} className="form-grid">
          <div>
            <label htmlFor="fu-days">{pick(T.after, lang)}</label>
            <div className="row quick-days">
              {[3, 7, 10, 14, 30].map((d) => (
                <button key={d} type="button" className={`secondary small-btn ${Number(form.days) === d && !form.due_date ? "is-on" : ""}`}
                  onClick={() => setForm({ ...form, days: String(d), due_date: "" })}>
                  {d}
                </button>
              ))}
              <input id="fu-days" type="number" min={1} max={365} className="days-input" value={form.days} onChange={(e) => setForm({ ...form, days: e.target.value, due_date: "" })} />
            </div>
          </div>
          <div>
            <label htmlFor="fu-date">{pick(T.orDate, lang)}</label>
            <input id="fu-date" type="date" min={localDate()} value={form.due_date} onChange={(e) => setForm({ ...form, due_date: e.target.value, days: "" })} />
          </div>
          <div className="full">
            <label htmlFor="fu-reason">{pick(T.reason, lang)}</label>
            <input id="fu-reason" maxLength={200} value={form.reason} onChange={(e) => setForm({ ...form, reason: e.target.value })} />
          </div>
          <label className="check full">
            <input type="checkbox" checked={form.email_reminder} onChange={(e) => setForm({ ...form, email_reminder: e.target.checked })} /> {pick(T.emailMe, lang)}
          </label>
          <div className="full">
            <button type="submit" disabled={busy || (!form.days && !form.due_date)}>
              <CalendarPlus size={18} aria-hidden="true" /> {pick(T.save, lang)}
            </button>
          </div>
        </form>
      </section>
    </>
  );
}
