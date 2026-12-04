import { useCallback, useEffect, useState } from "react";
import { call } from "../api.js";
import { ErrorBox, ReportLink } from "../ui.jsx";
import { Skeleton } from "../shell.jsx";
import { when } from "./ShareAccess.jsx";

// Patient: who looked at my record and what changed (get-audit-log), newest first.
const ACTIONS = {
  view_records: "Viewed the record",
  view_file: "Opened a report file",
  check_duplicates: "Checked planned tests",
  grant_created: "QR code created",
  grant_redeemed: "QR code scanned (access started)",
  grant_revoked: "Access ended",
  nominee_added: "Emergency contact added",
  nominee_removed: "Emergency contact removed",
  nominee_verified: "Emergency contact verified",
  break_glass_requested: "Emergency access requested",
  break_glass: "Emergency access approved",
  break_glass_denied: "Emergency access denied",
  doctor_verified: "Doctor verified",
  doctor_unverified: "Doctor verification withdrawn",
  family_invited: "Family member invited",
  family_accepted: "Family member accepted the invitation",
  family_declined: "Family member declined the invitation",
  family_ended: "Family access ended",
  family_upload_changed: "Family member's upload permission changed",
  family_view_records: "Viewed the record (family)",
  family_view_file: "Opened a report file (family)",
  family_upload: "Started a report upload (family)",
  family_read_report: "Read an uploaded report (family)",
  family_confirm_values: "Saved report values (family)",
  note_added: "Doctor added a visit note",
  doctor_upload: "Doctor started a report upload",
  doctor_read_report: "Doctor read an uploaded report",
  doctor_confirm_values: "Doctor saved report values",
  doctor_view_symptoms: "Doctor viewed your symptom diary",
  doctor_view_symptom_photo: "Doctor opened a symptom photo",
  doctor_view_follow_ups: "Doctor viewed your follow-ups",
  family_view_symptoms: "Viewed the symptom diary (family)",
  family_view_symptom_photo: "Opened a symptom photo (family)",
  family_view_follow_ups: "Viewed the follow-ups (family)",
  follow_up_set: "Doctor set a follow-up visit",
  data_exported: "You downloaded your data",
  follow_up_cancelled: "Doctor cancelled a follow-up visit",
  dashboard_summary: "Doctor saw a short summary on their dashboard",
};
const WHO = { you: "You", doctor: "Doctor", family: "Family member", nominee: "Emergency contact", system: "MedTrail" };
const PAGE = 50;
const OWN_VIEWS = new Set(["view_records", "view_file", "check_duplicates"]);

export default function AuditLog() {
  const [entries, setEntries] = useState(null);
  const [more, setMore] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState(null);
  const [showOwn, setShowOwn] = useState(false);

  const load = useCallback(async (before) => {
    setError(null);
    setBusy(true);
    try {
      const body = { limit: PAGE };
      if (before) body.before = before;
      const data = await call("get-audit-log", body);
      const list = data.entries ?? [];
      setEntries((old) => (before ? [...(old ?? []), ...list] : list));
      setMore(list.length === PAGE);
    } catch (e) {
      setError(e);
    } finally {
      setBusy(false);
    }
  }, []);
  useEffect(() => {
    load();
  }, [load]);

  return (
    <section className="card" aria-labelledby="log-title">
      <h2 id="log-title">Recent activity</h2>
      <p className="muted">Every time someone opens your record, and every change to who may see it.</p>
      <label className="inline">
        <input type="checkbox" checked={showOwn} onChange={(e) => setShowOwn(e.target.checked)} /> Show my own views
      </label>
      {!entries ? (
        error ? null : <Skeleton label="Loading…" lines={3} />
      ) : entries.length === 0 ? (
        <p className="muted">Nothing yet.</p>
      ) : (
        <div className="table-wrap">
          <table>
            <thead>
              <tr>
                <th scope="col">When</th>
                <th scope="col">Who</th>
                <th scope="col">What</th>
              </tr>
            </thead>
            <tbody>
              {entries.filter((e) => showOwn || !(e.actor_role === "you" && OWN_VIEWS.has(e.action))).map((e) => (
                <tr key={e.id} className={e.detail?.break_glass ? "review" : ""}>
                  <td>{when(e.at)}</td>
                  <td>
                    {WHO[e.actor_role] ?? e.actor_role}
                    {e.family_email && <div className="small muted">{e.family_email}</div>}
                    {e.doctor_registration_number && (
                      <div className="small muted">
                        Reg. no. {e.doctor_registration_number}
                        {e.doctor_hospital ? ` · ${e.doctor_hospital}` : ""}
                      </div>
                    )}
                  </td>
                  <td>
                    {ACTIONS[e.action] ?? e.action}
                    {e.detail?.break_glass && <span className="badge bad">emergency</span>}
                    {e.detail?.report_id && (
                      <div className="small">
                        <ReportLink id={e.detail.report_id} />
                      </div>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      {more && (
        <button type="button" className="secondary" disabled={busy} onClick={() => load(entries[entries.length - 1].at)}>
          {busy ? "Loading…" : "Show older"}
        </button>
      )}
      <ErrorBox error={error} />
    </section>
  );
}
