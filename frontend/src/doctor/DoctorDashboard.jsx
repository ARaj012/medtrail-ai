import { useCallback, useEffect, useState } from "react";
import { AlertTriangle, BellRing, FolderOpen, QrCode, RefreshCw, Siren, Timer, UserRoundCheck, UsersRound } from "lucide-react";
import { call } from "../api.js";
import { ErrorBox } from "../ui.jsx";
import { EmptyState, Skeleton, Tile } from "../shell.jsx";
import { VerificationBadge } from "./DoctorProfile.jsx";

/** "3 h 20 min" until the given time (null when it has passed). */
export function timeLeft(iso, now = Date.now()) {
  const ms = Date.parse(iso) - now;
  if (!(ms > 0)) return null;
  const min = Math.floor(ms / 60000);
  if (min < 1) return "less than 1 min";
  const h = Math.floor(min / 60);
  return h ? `${h} h ${min % 60} min` : `${min} min`;
}

const shortId = (id) => id.slice(0, 8);
const dateOf = (d) => (d ? new Date(d.length === 10 ? `${d}T00:00:00` : d).toLocaleDateString(undefined, { day: "numeric", month: "short", year: "numeric" }) : "—");
const REQUEST = {
  waiting_for_nominee: ["warn", "Waiting for the emergency contact"],
  approved: ["okb", "Approved"],
  denied_or_ended: ["bad", "Denied or ended"],
  expired: ["neutral", "Expired"],
};

function greeting() {
  const h = new Date().getHours();
  return h < 12 ? "Good morning" : h < 17 ? "Good afternoon" : "Good evening";
}

/** Doctor home: verification, patients they may open now (time left, new reports, values outside the printed
 *  range), and their emergency requests. Every patient summary is written to that patient's access log. */
export default function DoctorDashboard({ onOpen, goTo, opening }) {
  const [data, setData] = useState(null);
  const [error, setError] = useState(null);
  const [now, setNow] = useState(Date.now());

  const load = useCallback(async () => {
    setError(null);
    try {
      setData(await call("doctor-dashboard", {}));
      setNow(Date.now());
    } catch (err) {
      setError(err);
    }
  }, []);
  useEffect(() => {
    load();
  }, [load]);
  useEffect(() => {
    const t = setInterval(() => setNow(Date.now()), 30000);
    return () => clearInterval(t);
  }, []);

  if (!data) return error ? <ErrorBox error={error} onRetry={load} /> : <Skeleton label="Loading your dashboard…" tiles={4} lines={4} />;

  const { profile, patients, requests } = data;
  const name = profile.display_name ? `Dr. ${profile.display_name}` : "Doctor";
  const live = patients.filter((p) => Date.parse(p.expires_at) > now);
  const waiting = requests.filter((r) => r.status === "waiting_for_nominee" && Date.parse(r.expires_at) > now);
  const flagged = live.filter((p) => p.outside_range > 0);
  const endingSoon = live.filter((p) => Date.parse(p.expires_at) - now < 2 * 3600e3);
  const complete = profile.display_name && profile.registration_number && profile.council;

  return (
    <>
      <section className="card hello-card" aria-labelledby="hello">
        <div className="hello-row">
          <div>
            <h2 id="hello">
              {greeting()}, {name}
            </h2>
            <p className="muted small">
              {profile.registration_number ? `Reg. ${profile.registration_number}` : "Registration number not given"}
              {profile.council ? ` · ${profile.council}` : ""}
              {profile.hospital ? ` · ${profile.hospital}` : ""}
            </p>
          </div>
          <VerificationBadge verified={data.verified} />
        </div>
        <div className="row">
          <button type="button" onClick={() => goTo("find")} disabled={!data.verified}>
            <QrCode size={18} aria-hidden="true" /> Scan a patient&apos;s QR
          </button>
          <button type="button" className="secondary" onClick={load}>
            <RefreshCw size={16} aria-hidden="true" /> Refresh
          </button>
        </div>
      </section>

      {!data.verified ? (
        <EmptyState
          icon={UserRoundCheck}
          title="Your account is waiting for verification"
          actions={
            <button type="button" onClick={() => goTo("profile")}>
              <UserRoundCheck size={18} aria-hidden="true" /> {complete ? "Check my details" : "Fill in my details"}
            </button>
          }
        >
          <p>
            {complete
              ? "Your details are complete. A MedTrail admin checks your registration number in the official register and then verifies you."
              : "Add your name as registered, your registration number and your council. A MedTrail admin checks them and verifies you."}{" "}
            Until then you cannot open patient records.
          </p>
        </EmptyState>
      ) : (
        <>
          <ul className="tiles" style={{ listStyle: "none", padding: 0 }} aria-label="Today">
            <li style={{ display: "contents" }}>
              <Tile icon={UsersRound} value={live.length} label="Patients you can open now" />
            </li>
            <li style={{ display: "contents" }}>
              <Tile icon={AlertTriangle} value={flagged.length} label="Patients with latest values outside the lab range" tone={flagged.length ? "bad" : ""} />
            </li>
            <li style={{ display: "contents" }}>
              <Tile icon={Timer} value={endingSoon.length} label="Access ending within 2 hours" />
            </li>
            <li style={{ display: "contents" }}>
              <Tile icon={BellRing} value={waiting.length} label="Emergency requests waiting" />
            </li>
          </ul>

          <section className="card" aria-labelledby="my-patients">
            <h2 id="my-patients" className="section-title">
              <UsersRound size={20} aria-hidden="true" /> My patients now
            </h2>
            {live.length === 0 ? (
              <p className="muted">
                No patient has shared their record with you right now. Ask the patient to show their QR code (Share with doctor), then scan it.
              </p>
            ) : (
              <ul className="patient-cards">
                {live.map((p) => (
                  <li key={p.patient_id} className="patient-card">
                    <div className="pc-head">
                      <div>
                        <strong>
                          Patient <code>{shortId(p.patient_id)}</code>
                        </strong>
                        <div className="small muted">
                          {[p.age != null ? `${p.age} y` : null, p.sex].filter(Boolean).join(" · ") || "age/sex not given"}
                        </div>
                      </div>
                      {p.source === "break_glass" ? <span className="badge bad">emergency</span> : <span className="badge info">QR consent</span>}
                    </div>
                    {p.summary_hidden ? (
                      <p className="small muted">The summary could not be recorded in the access log, so it is not shown.</p>
                    ) : (
                      <div className="pc-tags">
                        {p.outside_range > 0 ? (
                          <span className="badge bad">
                            {p.outside_range} of {p.latest_values} latest values outside the lab range
                          </span>
                        ) : p.latest_values > 0 ? (
                          <span className="badge okb">latest values within the lab range</span>
                        ) : (
                          <span className="badge neutral">no test values</span>
                        )}
                        {p.new_reports_since_last_visit === null ? (
                          <span className="badge neutral">first visit</span>
                        ) : p.new_reports_since_last_visit > 0 ? (
                          <span className="badge warn">
                            {p.new_reports_since_last_visit} new report{p.new_reports_since_last_visit === 1 ? "" : "s"} since your last visit
                          </span>
                        ) : (
                          <span className="badge neutral">nothing new since your last visit</span>
                        )}
                        {p.notes > 0 && <span className="badge neutral">{p.notes} note{p.notes === 1 ? "" : "s"}</span>}
                      </div>
                    )}
                    <dl className="pc-facts small">
                      <div>
                        <dt>Reports</dt>
                        <dd>{p.reports ?? "—"}</dd>
                      </div>
                      <div>
                        <dt>Last report</dt>
                        <dd>{dateOf(p.last_report_date)}</dd>
                      </div>
                      <div>
                        <dt>Access left</dt>
                        <dd className={Date.parse(p.expires_at) - now < 2 * 3600e3 ? "warn-text" : undefined}>{timeLeft(p.expires_at, now) ?? "ended"}</dd>
                      </div>
                    </dl>
                    <button type="button" onClick={() => onOpen(p.patient_id)} disabled={opening}>
                      <FolderOpen size={18} aria-hidden="true" /> Open record
                    </button>
                  </li>
                ))}
              </ul>
            )}
          </section>

          <section className="card" aria-labelledby="my-requests">
            <h2 id="my-requests" className="section-title">
              <Siren size={20} aria-hidden="true" /> My emergency requests (last 48 hours)
            </h2>
            {requests.length === 0 ? (
              <p className="muted">None. Use emergency access only when a patient cannot show a QR code.</p>
            ) : (
              <div className="table-wrap">
                <table>
                  <thead>
                    <tr>
                      <th scope="col">Patient</th>
                      <th scope="col">Status</th>
                      <th scope="col">Reason</th>
                      <th scope="col">Asked</th>
                      <th scope="col">Ends</th>
                    </tr>
                  </thead>
                  <tbody>
                    {requests.map((r) => {
                      const [cls, label] = REQUEST[r.status] ?? ["neutral", r.status];
                      return (
                        <tr key={`${r.patient_id}-${r.created_at}`}>
                          <td>
                            <code>{shortId(r.patient_id)}</code>
                          </td>
                          <td>
                            <span className={`badge ${cls}`}>{label}</span>
                          </td>
                          <td className="small">{r.reason}</td>
                          <td className="small">{new Date(r.created_at).toLocaleString()}</td>
                          <td className="small">
                            {r.status === "waiting_for_nominee" || r.status === "approved" ? timeLeft(r.expires_at, now) ?? "ended" : "—"}
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            )}
          </section>
          <p className="small muted">
            Opening this dashboard is recorded in each listed patient&apos;s access log. &quot;Outside the lab range&quot; compares each value with the range printed on its
            report: it is not a diagnosis.
          </p>
        </>
      )}
      <ErrorBox error={error} />
    </>
  );
}
