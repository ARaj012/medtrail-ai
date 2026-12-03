import { useMemo, useState } from "react";
import { ArrowDownRight, ArrowRight, ArrowUpRight, History } from "lucide-react";
import { RangeBadge, ReportLink, TestName, WordBadge, rangeText, rangeStatus } from "../ui.jsx";
import { groupTests } from "../shared/TestChart.jsx";

const DAY = 86400e3;
const fmt = (iso) => new Date(iso).toLocaleDateString(undefined, { day: "numeric", month: "short", year: "numeric" });

/** The start of the chosen period as a Date (or null = everything). */
function startOf(choice, lastVisit) {
  if (choice === "visit" && lastVisit) return new Date(lastVisit);
  const days = { d30: 30, d90: 90, d365: 365 }[choice];
  return days ? new Date(Date.now() - days * DAY) : null;
}

/** Doctor: what is new in the record since the previous visit (or a chosen period), with a filter for
 *  values outside the range PRINTED on the report. A plain comparison; the doctor decides what it means. */
export default function ChangesSince({ records }) {
  const lastVisit = records.last_visit ?? null;
  const [choice, setChoice] = useState(lastVisit ? "visit" : "d90");
  const [onlyOutside, setOnlyOutside] = useState(false);

  const view = useMemo(() => {
    const start = startOf(choice, lastVisit);
    const startDay = start ? start.toISOString().slice(0, 10) : null;
    // a report is new if it is dated in the period OR was added to MedTrail after the start
    const isNew = (r) => !start || (r.report_date && r.report_date >= startDay) || (r.created_at && new Date(r.created_at) > start);
    const reports = (records.reports ?? []).filter((r) => r.status === "confirmed" && isNew(r));
    const ids = new Set(reports.map((r) => r.report_id));
    const history = groupTests(records.test_results ?? []);
    const values = (records.test_results ?? [])
      .filter((t) => ids.has(t.report_id))
      .map((t) => {
        const list = history.get(t.test_name) ?? [];
        const prev = [...list].reverse().find((x) => x.test_date < t.test_date && !ids.has(x.report_id))
          ?? [...list].reverse().find((x) => x.test_date < t.test_date);
        const status = rangeStatus(t.value, t.ref_low, t.ref_high);
        return { ...t, prev, outside: status === "low" || status === "high" };
      })
      .sort((a, b) => Number(b.outside) - Number(a.outside) || String(b.test_date).localeCompare(String(a.test_date)) || a.test_name.localeCompare(b.test_name));
    const words = (records.qualitative_results ?? []).filter((q) => ids.has(q.report_id));
    return { reports, values, words, outside: values.filter((v) => v.outside).length };
  }, [records, choice, lastVisit]);

  const shown = onlyOutside ? view.values.filter((v) => v.outside) : view.values;

  return (
    <section className="card" aria-labelledby="chg-title">
      <h2 id="chg-title" className="section-title">
        <History size={20} aria-hidden="true" /> What changed
      </h2>
      <p className="small muted">
        {lastVisit
          ? `Your previous visit: ${fmt(lastVisit)} (your last view of this record before the current access).`
          : "First visit: you have not opened this record before, so the last 90 days are shown."}
      </p>

      <div className="row changes-controls">
        <label htmlFor="chg-since" className="inline-label">
          Show changes since
        </label>
        <select id="chg-since" className="select-auto" value={choice} onChange={(e) => setChoice(e.target.value)}>
          {lastVisit && <option value="visit">my previous visit ({fmt(lastVisit)})</option>}
          <option value="d30">the last 30 days</option>
          <option value="d90">the last 90 days</option>
          <option value="d365">the last 12 months</option>
          <option value="all">the beginning (everything)</option>
        </select>
        <label className="check">
          <input type="checkbox" checked={onlyOutside} onChange={(e) => setOnlyOutside(e.target.checked)} /> Only values outside the
          lab range
        </label>
      </div>

      <p className="changes-summary" role="status">
        <strong>{view.reports.length}</strong> new report{view.reports.length === 1 ? "" : "s"} ·{" "}
        <strong>{view.values.length}</strong> new value{view.values.length === 1 ? "" : "s"} ·{" "}
        <strong className={view.outside ? "warn-text" : undefined}>{view.outside}</strong> outside the printed lab range
        {view.words.length > 0 && (
          <>
            {" "}· <strong>{view.words.length}</strong> Positive/Negative test{view.words.length === 1 ? "" : "s"}
          </>
        )}
      </p>

      {view.reports.length === 0 ? (
        <p className="muted">Nothing new in this period.</p>
      ) : (
        <>
          {shown.length > 0 ? (
            <div className="table-wrap">
              <table>
                <thead>
                  <tr>
                    <th scope="col">Test</th>
                    <th scope="col">New value</th>
                    <th scope="col">Lab range</th>
                    <th scope="col">vs range</th>
                    <th scope="col">Before</th>
                    <th scope="col">Date</th>
                    <th scope="col">Report</th>
                  </tr>
                </thead>
                <tbody>
                  {shown.map((t) => (
                    <tr key={`${t.report_id}-${t.test_name}`} className={t.outside ? "row-flag" : undefined}>
                      <td>
                        <TestName name={t.test_name} lang="en" />
                      </td>
                      <td>
                        <strong>{t.value}</strong> {t.unit}
                      </td>
                      <td>{rangeText(t.ref_low, t.ref_high)}</td>
                      <td>
                        <RangeBadge value={t.value} low={t.ref_low} high={t.ref_high} />
                      </td>
                      <td>
                        <Trend now={Number(t.value)} prev={t.prev} />
                      </td>
                      <td>{t.test_date}</td>
                      <td>
                        <ReportLink id={t.report_id} />
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          ) : (
            <p className="muted">{onlyOutside ? "No new value is outside the printed lab range." : "The new reports have no numeric values."}</p>
          )}
          {view.words.length > 0 && !onlyOutside && (
            <ul className="word-list">
              {view.words.map((q) => (
                <li key={`${q.report_id}-${q.test_name}`}>
                  <TestName name={q.test_name} lang="en" /> <WordBadge result={q.result} lang="en" /> {q.detail && <span className="muted">({q.detail})</span>}{" "}
                  <span className="small muted">{q.test_date}</span>
                </li>
              ))}
            </ul>
          )}
        </>
      )}
      <p className="small muted">Compared with the range printed on each report. Not a diagnosis: the doctor decides.</p>
    </section>
  );
}

function Trend({ now, prev }) {
  if (!prev) return <span className="muted">first value</span>;
  const diff = now - Number(prev.value);
  const Icon = diff > 0 ? ArrowUpRight : diff < 0 ? ArrowDownRight : ArrowRight;
  const pct = Number(prev.value) !== 0 ? Math.round((diff / Math.abs(Number(prev.value))) * 100) : null;
  return (
    <span className="trend" title={`Previous: ${prev.value} on ${prev.test_date}`}>
      <Icon size={15} aria-hidden="true" /> {prev.value}
      <span className="muted small">
        {" "}
        ({diff > 0 ? "+" : ""}
        {Number(diff.toFixed(2))}
        {pct !== null && Math.abs(pct) < 1000 ? `, ${pct > 0 ? "+" : ""}${pct}%` : ""}) · {prev.test_date}
      </span>
    </span>
  );
}
