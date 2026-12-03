import { useCallback, useEffect, useState } from "react";
import { CalendarCheck, ChevronLeft, ChevronRight, Download, Footprints, Printer, Undo2, UserPlus, UsersRound } from "lucide-react";
import { call } from "../api.js";
import { ErrorBox, localDate } from "../ui.jsx";
import { Skeleton, Tile, useToast } from "../shell.jsx";

const SOURCE = { qr: ["info", "QR"], break_glass: ["bad", "Emergency"], walk_in: ["neutral", "Walk-in"] };
const AGE_GROUPS = ["0-17", "18-40", "41-60", "61+"];
const monthName = (m) => new Date(`${m}-01T00:00:00`).toLocaleDateString(undefined, { month: "long", year: "numeric" });
const shortMonth = (m) => new Date(`${m}-01T00:00:00`).toLocaleDateString(undefined, { month: "short" });
const shiftMonth = (m, by) => {
  const [y, mo] = m.split("-").map(Number);
  const d = new Date(Date.UTC(y, mo - 1 + by, 1));
  return `${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, "0")}`;
};
const ordinal = (n) => `${n}${["th", "st", "nd", "rd"][n % 100 > 10 && n % 100 < 14 ? 0 : n % 10 < 4 ? n % 10 : 0] ?? "th"}`;
const sexLabel = (s) => (s === "male" ? "Male" : s === "female" ? "Female" : "—");

/** CSV of the month's visit list (no names or health data exist to export). */
function downloadCsv(month, visits) {
  const head = ["date", "patient_code", "how", "age", "age_group", "sex", "visit_number", "note_written"];
  const lines = visits.map((v) =>
    [v.visit_date, v.patient_code ?? (v.source === "walk_in" ? "walk-in" : "deleted patient"), SOURCE[v.source]?.[1] ?? v.source,
      v.age_at_visit ?? "", v.age_group ?? "", v.sex ?? "", v.visit_number ?? "", v.note_written === null ? "" : v.note_written ? "yes" : "no"].join(","),
  );
  const blob = new Blob([[head.join(","), ...lines].join("\n")], { type: "text/csv" });
  const a = Object.assign(document.createElement("a"), { href: URL.createObjectURL(blob), download: `medtrail-visits-${month}.csv` });
  a.click();
  URL.revokeObjectURL(a.href);
}

/** Doctor: visit log (MedTrail visits recorded automatically, walk-ins as counts) and a printable monthly report. */
export default function DoctorVisits() {
  const toast = useToast();
  const [month, setMonth] = useState(() => localDate().slice(0, 7));
  const [data, setData] = useState(null);
  const [error, setError] = useState(null);
  const [walk, setWalk] = useState({ visit_date: localDate(), age_group: "", sex: "" });
  const [busy, setBusy] = useState(false);
  const [walkError, setWalkError] = useState(null);
  const thisMonth = localDate().slice(0, 7);
  const [doctorName, setDoctorName] = useState(null);
  useEffect(() => {
    call("doctor-profile", {})
      .then(({ profile }) => setDoctorName([profile.display_name && `Dr. ${profile.display_name}`, profile.registration_number && `Reg. ${profile.registration_number}`, profile.hospital].filter(Boolean).join(" · ")))
      .catch(() => {});
  }, []);

  const load = useCallback(async (m) => {
    setError(null);
    try {
      setData(await call("doctor-visits", { action: "month", month: m }));
    } catch (err) {
      setError(err);
    }
  }, []);
  useEffect(() => {
    load(month);
  }, [load, month]);

  async function addWalkIn(e) {
    e.preventDefault();
    setBusy(true);
    setWalkError(null);
    try {
      await call("doctor-visits", { action: "add_walk_in", ...walk });
      toast("Walk-in visit counted (no name or details stored).");
      setWalk((w) => ({ ...w, age_group: "", sex: "" }));
      const m = walk.visit_date.slice(0, 7);
      if (m === month) await load(month);
      else setMonth(m);
    } catch (err) {
      setWalkError(err);
    } finally {
      setBusy(false);
    }
  }

  async function removeWalkIn(id) {
    try {
      await call("doctor-visits", { action: "remove_walk_in", id });
      toast("Walk-in removed.");
      await load(month);
    } catch (err) {
      setError(err);
    }
  }

  return (
    <>
      <section className="card no-print" aria-labelledby="walk-title">
        <h2 id="walk-title" className="section-title">
          <Footprints size={20} aria-hidden="true" /> Count a walk-in patient
        </h2>
        <p className="small muted">
          For a patient who does not use MedTrail. Only a count is kept, with an optional age group and sex: never a name, phone number or health detail.
          MedTrail visits are added automatically when you scan a patient&apos;s QR code.
        </p>
        <form onSubmit={addWalkIn} className="row walk-form">
          <div>
            <label htmlFor="wi-date">Date</label>
            <input id="wi-date" type="date" max={localDate()} value={walk.visit_date} onChange={(e) => setWalk({ ...walk, visit_date: e.target.value })} required />
          </div>
          <div>
            <label htmlFor="wi-age">Age group (optional)</label>
            <select id="wi-age" value={walk.age_group} onChange={(e) => setWalk({ ...walk, age_group: e.target.value })}>
              <option value="">Not recorded</option>
              {AGE_GROUPS.map((g) => (
                <option key={g} value={g}>
                  {g} years
                </option>
              ))}
            </select>
          </div>
          <div>
            <label htmlFor="wi-sex">Sex (optional)</label>
            <select id="wi-sex" value={walk.sex} onChange={(e) => setWalk({ ...walk, sex: e.target.value })}>
              <option value="">Not recorded</option>
              <option value="male">Male</option>
              <option value="female">Female</option>
            </select>
          </div>
          <button type="submit" disabled={busy}>
            <UserPlus size={18} aria-hidden="true" /> {busy ? "Saving…" : "+1 walk-in"}
          </button>
        </form>
        <ErrorBox error={walkError} />
      </section>

      <div className="row month-bar no-print">
        <button type="button" className="secondary" onClick={() => setMonth(shiftMonth(month, -1))} aria-label="Previous month">
          <ChevronLeft size={18} aria-hidden="true" />
        </button>
        <label htmlFor="vm" className="sr-only">
          Month
        </label>
        <input id="vm" type="month" className="month-input" max={thisMonth} value={month} onChange={(e) => e.target.value && setMonth(e.target.value)} />
        <button type="button" className="secondary" onClick={() => setMonth(shiftMonth(month, 1))} disabled={month >= thisMonth} aria-label="Next month">
          <ChevronRight size={18} aria-hidden="true" />
        </button>
        <span className="spacer" />
        <button type="button" className="secondary" onClick={() => data && downloadCsv(month, data.visits)} disabled={!data?.visits?.length}>
          <Download size={16} aria-hidden="true" /> CSV
        </button>
        <button type="button" onClick={() => window.print()} disabled={!data}>
          <Printer size={16} aria-hidden="true" /> Print report
        </button>
      </div>

      {!data ? (
        error ? <ErrorBox error={error} onRetry={() => load(month)} /> : <Skeleton label="Loading visits…" tiles={4} lines={4} />
      ) : (
        <div className="visit-report">
          <header className="print-only report-head">
            <h1>Monthly visit report · {monthName(data.month)}</h1>
            <p>
              {doctorName ?? "Doctor"} · MedTrail · printed {new Date().toLocaleDateString()}
            </p>
          </header>
          <h2 className="report-month">{monthName(data.month)}</h2>

          <ul className="tiles" style={{ listStyle: "none", padding: 0 }} aria-label="Month summary">
            {[
              [UsersRound, data.summary.total, "Total visits"],
              [CalendarCheck, data.summary.medtrail, `MedTrail visits (QR ${data.summary.qr} · emergency ${data.summary.emergency})`],
              [Footprints, data.summary.walk_in, "Walk-in visits (without MedTrail)"],
              [UserPlus, `${data.summary.new_patients} / ${data.summary.returning}`, "New / returning MedTrail patients"],
            ].map(([icon, value, label]) => (
              <li key={label} style={{ display: "contents" }}>
                <Tile icon={icon} value={value} label={label} />
              </li>
            ))}
          </ul>

          <div className="report-grid">
            <section className="card" aria-labelledby="by-age">
              <h3 id="by-age">By age group</h3>
              <Bars rows={[...AGE_GROUPS.map((g) => [`${g} y`, data.summary.by_age_group[g]]), ["not recorded", data.summary.by_age_group.unknown]]} total={data.summary.total} />
            </section>
            <section className="card" aria-labelledby="by-sex">
              <h3 id="by-sex">By sex</h3>
              <Bars rows={[["Male", data.summary.by_sex.male], ["Female", data.summary.by_sex.female], ["not recorded", data.summary.by_sex.unknown]]} total={data.summary.total} />
              <p className="small muted">
                Notes written at {data.summary.notes_written} of {data.summary.medtrail} MedTrail visits.
              </p>
            </section>
          </div>

          <section className="card" aria-labelledby="trend-title">
            <h3 id="trend-title">Last 12 months</h3>
            <Trend trend={data.trend} current={data.month} />
          </section>

          <section className="card" aria-labelledby="list-title">
            <h3 id="list-title">Visits in {monthName(data.month)} ({data.visits.length})</h3>
            {data.visits.length === 0 ? (
              <p className="muted">No visits in this month.</p>
            ) : (
              <div className="table-wrap">
                <table>
                  <thead>
                    <tr>
                      <th scope="col">Date</th>
                      <th scope="col">Patient</th>
                      <th scope="col">How</th>
                      <th scope="col">Age</th>
                      <th scope="col">Sex</th>
                      <th scope="col">Visit</th>
                      <th scope="col">Note</th>
                      <th scope="col" className="no-print">
                        <span className="sr-only">Action</span>
                      </th>
                    </tr>
                  </thead>
                  <tbody>
                    {data.visits.map((v) => {
                      const [cls, label] = SOURCE[v.source] ?? ["neutral", v.source];
                      return (
                        <tr key={v.id}>
                          <td>{v.visit_date}</td>
                          <td>{v.patient_code ? <code>{v.patient_code}</code> : <span className="muted">{v.source === "walk_in" ? "walk-in" : "deleted patient"}</span>}</td>
                          <td>
                            <span className={`badge ${cls}`}>{label}</span>
                          </td>
                          <td>{v.age_at_visit ?? (v.age_group ? `${v.age_group} y` : "—")}</td>
                          <td>{sexLabel(v.sex)}</td>
                          <td>{v.visit_number ? (v.visit_number === 1 ? <span className="badge okb">new</span> : `${ordinal(v.visit_number)} visit`) : "—"}</td>
                          <td>{v.note_written === null ? "—" : v.note_written ? "✓" : ""}</td>
                          <td className="no-print">
                            {v.removable && (
                              <button type="button" className="secondary small-btn" onClick={() => removeWalkIn(v.id)}>
                                <Undo2 size={14} aria-hidden="true" /> Remove
                              </button>
                            )}
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            )}
            <p className="small muted">
              No names and no health data are kept in this list. A MedTrail patient&apos;s code (MT-…) is the same every time they visit you, differs
              for every doctor, and disappears if the patient deletes their account. Age and sex are as on the day of the visit.
            </p>
          </section>
        </div>
      )}
    </>
  );
}

function Bars({ rows, total }) {
  return (
    <ul className="hbars">
      {rows.map(([label, n]) => (
        <li key={label}>
          <span className="hbar-label">{label}</span>
          <span className="hbar-track" aria-hidden="true">
            <span className="hbar-fill" style={{ width: total ? `${(n / total) * 100}%` : 0 }} />
          </span>
          <span className="hbar-value">{n}</span>
        </li>
      ))}
    </ul>
  );
}

function Trend({ trend, current }) {
  const max = Math.max(1, ...trend.map((t) => t.total));
  return (
    <>
      <div className="vbars" role="img" aria-label={`Visits per month: ${trend.map((t) => `${shortMonth(t.month)} ${t.total}`).join(", ")}`}>
        {trend.map((t) => (
          <div key={t.month} className={`vbar ${t.month === current ? "is-current" : ""}`} title={`${monthName(t.month)}: ${t.medtrail} MedTrail, ${t.walk_in} walk-in`}>
            <span className="vbar-value">{t.total || ""}</span>
            <span className="vbar-stack">
              <span className="vbar-walk" style={{ height: `${(t.walk_in / max) * 100}%` }} />
              <span className="vbar-med" style={{ height: `${(t.medtrail / max) * 100}%` }} />
            </span>
            <span className="vbar-label">{shortMonth(t.month)}</span>
          </div>
        ))}
      </div>
      <p className="small muted legend">
        <span className="swatch med" /> MedTrail <span className="swatch walk" /> Walk-in
      </p>
    </>
  );
}
