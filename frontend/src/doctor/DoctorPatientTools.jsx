import { useState } from "react";
import { CalendarPlus, Stethoscope, Upload, X } from "lucide-react";
import { call } from "../api.js";
import { ErrorBox, localDate } from "../ui.jsx";
import { useToast } from "../shell.jsx";
import { DiaryItem } from "../patient/Symptoms.jsx";
import { daysUntil } from "../patient/FollowUps.jsx";
import UploadReport from "../patient/UploadReport.jsx";

const nice = (d) => new Date(`${d}T00:00:00`).toLocaleDateString(undefined, { weekday: "short", day: "numeric", month: "short", year: "numeric" });

/** Doctor (with consent): set "come back after N days" for the open patient, and cancel ones they set. */
export function DoctorFollowUp({ patientId, followUps = [], onChange }) {
  const toast = useToast();
  const [days, setDays] = useState("7");
  const [date, setDate] = useState("");
  const [reason, setReason] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState(null);
  const pending = followUps.filter((f) => f.status === "pending");

  async function save(e) {
    e.preventDefault();
    setBusy(true);
    setError(null);
    try {
      const body = { action: "add", patient_id: patientId, reason: reason.trim() || null };
      if (date) body.due_date = date;
      else body.days = Number(days);
      const { follow_up } = await call("manage-follow-ups", body);
      toast(`Follow-up set for ${nice(follow_up.due_date)}. The patient sees a countdown and gets an email reminder.`);
      onChange?.([...followUps, follow_up]);
      setReason("");
      setDate("");
    } catch (err) {
      setError(err);
    } finally {
      setBusy(false);
    }
  }
  async function cancel(f) {
    if (!window.confirm(`Cancel the follow-up on ${nice(f.due_date)}?`)) return;
    try {
      const { follow_up } = await call("manage-follow-ups", { action: "cancel", id: f.id });
      onChange?.(followUps.map((x) => (x.id === f.id ? follow_up : x)));
    } catch (err) {
      setError(err);
    }
  }

  return (
    <section className="card" aria-labelledby="dfu-title">
      <h2 id="dfu-title" className="section-title">
        <CalendarPlus size={20} aria-hidden="true" /> Follow-up visit
      </h2>
      {pending.length > 0 && (
        <ul className="fu-list">
          {pending.map((f) => {
            const n = daysUntil(f.due_date);
            return (
              <li key={f.id} className="fu-item pending">
                <div className="fu-main">
                  <strong>{nice(f.due_date)}</strong>{" "}
                  <span className={`badge ${n <= 0 ? "bad" : "info"}`}>{n > 0 ? `in ${n} day${n === 1 ? "" : "s"}` : n === 0 ? "today" : `${-n} days overdue`}</span>
                  <div className="small muted">
                    {f.mine ? "Set by you" : f.set_by === "doctor" ? `Set by Dr. ${f.doctor_name ?? "another doctor"}` : "Noted by the patient"}
                    {f.reason && ` · ${f.reason}`}
                  </div>
                </div>
                {f.mine && (
                  <button type="button" className="secondary small-btn" onClick={() => cancel(f)}>
                    <X size={14} aria-hidden="true" /> Cancel
                  </button>
                )}
              </li>
            );
          })}
        </ul>
      )}
      <form onSubmit={save} className="form-grid">
        <div>
          <label htmlFor="dfu-days">Come back after (days)</label>
          <div className="row quick-days">
            {[3, 7, 10, 14, 30].map((d) => (
              <button key={d} type="button" className={`secondary small-btn ${Number(days) === d && !date ? "is-on" : ""}`} onClick={() => { setDays(String(d)); setDate(""); }}>
                {d}
              </button>
            ))}
            <input id="dfu-days" type="number" min={1} max={365} className="days-input" value={days} onChange={(e) => { setDays(e.target.value); setDate(""); }} />
          </div>
        </div>
        <div>
          <label htmlFor="dfu-date">or on this date</label>
          <input id="dfu-date" type="date" min={localDate()} value={date} onChange={(e) => setDate(e.target.value)} />
        </div>
        <div className="full">
          <label htmlFor="dfu-reason">Reason (optional, the patient sees it)</label>
          <input id="dfu-reason" maxLength={200} value={reason} onChange={(e) => setReason(e.target.value)} placeholder="e.g. Review BP and repeat HbA1c" />
        </div>
        <div className="full">
          <button type="submit" disabled={busy || (!days && !date)}>
            <CalendarPlus size={18} aria-hidden="true" /> {busy ? "Saving…" : "Set follow-up"}
          </button>
        </div>
      </form>
      <p className="small muted">The patient sees a countdown on their dashboard and gets an email the day before and on the day (if their email reminders are on). Logged in their access log.</p>
      <ErrorBox error={error} />
    </section>
  );
}

/** Doctor (with consent): the patient's symptom diary of the last 30 days, read only; photos open via a 5-minute link. */
export function DoctorSymptoms({ patientId, entries = [] }) {
  const [error, setError] = useState(null);
  const recent = entries.filter((e) => Date.parse(e.created_at) > Date.now() - 30 * 86400e3);
  if (recent.length === 0) return null;
  async function photo(id) {
    try {
      const { signed_url } = await call("manage-symptoms", { action: "photo_link", id, patient_id: patientId });
      window.open(signed_url, "_blank", "noopener");
    } catch (err) {
      setError(err);
    }
  }
  return (
    <section className="card" aria-labelledby="dsym-title">
      <h2 id="dsym-title" className="section-title">
        <Stethoscope size={20} aria-hidden="true" /> Patient&apos;s symptom diary (last 30 days)
      </h2>
      <p className="small muted">Written by the patient. The result shows which warning-sign questions they answered (NHS/WHO based), not a diagnosis.</p>
      <ul className="diary">
        {recent.map((e) => (
          <DiaryItem key={e.id} e={e} onPhoto={photo} />
        ))}
      </ul>
      <ErrorBox error={error} />
    </section>
  );
}

/** Doctor (with consent): upload a report into the patient's record (same reading and checking as the patient). */
export function DoctorUpload({ patientId, onDone }) {
  const [open, setOpen] = useState(false);
  return (
    <section className="card" aria-labelledby="dup-title">
      <h2 id="dup-title" className="section-title">
        <Upload size={20} aria-hidden="true" /> Add a report to this patient&apos;s record
      </h2>
      {!open ? (
        <>
          <p className="small muted">Upload a lab report (PDF or photo). You check the values before they are saved. The patient sees it with &quot;added by doctor&quot;, and it is in their access log.</p>
          <button type="button" className="secondary" onClick={() => setOpen(true)}>
            <Upload size={18} aria-hidden="true" /> Upload a report
          </button>
        </>
      ) : (
        <UploadReport patientId={patientId} forLabel="the patient" onDone={() => { setOpen(false); onDone?.(); }} />
      )}
    </section>
  );
}
