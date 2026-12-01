import { useState } from "react";
import { call } from "../api.js";
import { ErrorBox, Spinner, ReportLink } from "../ui.jsx";

/** "Was this test done recently?" check (check-duplicates). Doctors pass the patient's id. */
export default function DuplicateCheck({ patientId }) {
  const [text, setText] = useState("HbA1c, Serum Creatinine, Hemoglobin");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState(null);
  const [answer, setAnswer] = useState(null);

  async function check(e) {
    e.preventDefault();
    setError(null);
    setAnswer(null);
    const planned = text
      .split(/[,\n]/)
      .map((t) => t.trim())
      .filter(Boolean);
    if (!planned.length) return setError({ message: "Type at least one test name." });
    setBusy(true);
    try {
      const body = { planned_tests: planned };
      if (patientId) body.patient_id = patientId;
      setAnswer(await call("check-duplicates", body));
    } catch (err) {
      setError(err);
    } finally {
      setBusy(false);
    }
  }

  return (
    <section className="card" aria-labelledby="dup-title">
      {patientId ? (
        <h2 id="dup-title">Planned tests: were they done recently?</h2>
      ) : (
        <h1 id="dup-title">Planned tests: were they done recently?</h1>
      )}
      <p className="muted small">MedTrail never decides a test is unnecessary. It only shows when each test was last done.</p>
      <form onSubmit={check}>
        <label htmlFor={`planned-${patientId ?? "me"}`}>Planned tests (separate with commas or new lines)</label>
        <textarea id={`planned-${patientId ?? "me"}`} rows={3} value={text} onChange={(e) => setText(e.target.value)} />
        <button type="submit" disabled={busy}>
          {busy ? "Checking…" : "Check"}
        </button>
      </form>
      {busy && <Spinner label="Checking previous results…" />}
      <ErrorBox error={error} />
      {answer && (
        <>
          <div className="table-wrap">
            <table>
              <thead>
                <tr>
                  <th scope="col">Planned test</th>
                  <th scope="col">Latest result</th>
                  <th scope="col">Days since</th>
                  <th scope="col">Still valid?</th>
                  <th scope="col">Message</th>
                </tr>
              </thead>
              <tbody>
                {(answer.results ?? []).map((r, i) => {
                  const lr = r.latest_result;
                  return (
                    <tr key={i}>
                      <td>
                        {r.planned_test}
                        {r.standard_name && r.standard_name !== r.planned_test && <div className="small muted">= {r.standard_name}</div>}
                      </td>
                      <td>
                        {lr ? (
                          <>
                            {lr.value} {lr.unit} on {lr.test_date}
                            {lr.report_id && (
                              <div className="small">
                                <ReportLink id={lr.report_id} />
                              </div>
                            )}
                          </>
                        ) : (
                          <span className="muted">none on record</span>
                        )}
                      </td>
                      <td>{r.days_since ?? "—"}</td>
                      <td>
                        {r.still_valid === true ? (
                          <span className="badge warn">still valid</span>
                        ) : r.still_valid === false ? (
                          <span className="badge okb">due</span>
                        ) : (
                          <span className="small muted">no reviewed rule</span>
                        )}
                      </td>
                      <td className="small">
                        {r.message}
                        {r.rule_source && (
                          <div className="muted">
                            Rule: {r.validity_days != null ? `valid ${r.validity_days} days, ` : ""}
                            {r.rule_source}
                          </div>
                        )}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
          {answer.note && <p className="disclaimer">{answer.note}</p>}
        </>
      )}
    </section>
  );
}
