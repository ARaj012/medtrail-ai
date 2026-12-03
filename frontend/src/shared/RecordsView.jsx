import { ReportLink, TestName, WordBadge, outOfRange, rangeText } from "../ui.jsx";

const PROFILE_LABELS = [
  ["age", "Age"],
  ["sex", "Sex"],
  ["height_cm", "Height (cm)"],
  ["weight_kg", "Weight (kg)"],
  ["systolic_bp", "BP systolic"],
  ["diastolic_bp", "BP diastolic"],
  ["bp_date", "BP date"],
  ["blood_group", "Blood group"],
];

/** Profile, reports, test results and history from get-records (patient and doctor). */
export default function RecordsView({ records }) {
  const { profile, reports = [], test_results = [], qualitative_results = [], conditions = [], medications = [], allergies = [], bp_readings = [] } = records;
  return (
    <>
      <section className="card" aria-labelledby="sum-profile">
        <h2 id="sum-profile">Profile</h2>
        <dl className="facts">
          {PROFILE_LABELS.map(([k, label]) => (
            <div key={k}>
              <dt>{label}</dt>
              <dd>{profile?.[k] ?? <span className="muted">not given</span>}</dd>
            </div>
          ))}
          {profile?.height_cm && profile?.weight_kg && (
            <div>
              <dt>BMI (calculated)</dt>
              <dd>{(profile.weight_kg / (profile.height_cm / 100) ** 2).toFixed(1)}</dd>
            </div>
          )}
          <div>
            <dt>Emergency access</dt>
            <dd>{profile?.emergency_profile_on ? "On" : "Off"}</dd>
          </div>
          {profile?.sex === "female" && (
            <div>
              <dt>Pregnant</dt>
              <dd>{profile.pregnant ? "Yes" : "No"}</dd>
            </div>
          )}
        </dl>
      </section>

      <section className="card" aria-labelledby="sum-reports">
        <h2 id="sum-reports">Reports ({reports.length})</h2>
        {reports.length === 0 ? (
          <p className="muted">No reports yet.</p>
        ) : (
          <div className="table-wrap">
            <table>
              <thead>
                <tr>
                  <th scope="col">Report</th>
                  <th scope="col">Date</th>
                  <th scope="col">Type</th>
                  <th scope="col">Lab / clinic</th>
                  <th scope="col">Status</th>
                </tr>
              </thead>
              <tbody>
                {reports.map((r) => (
                  <tr key={r.report_id}>
                    <td>{r.has_file ? <ReportLink id={r.report_id} /> : <span title="Typed-in visit, no file">{r.report_id}</span>}</td>
                    <td>{r.report_date ?? "—"}</td>
                    <td>
                      {r.report_type ?? (r.has_file ? "lab report" : "visit")}
                      {r.added_by && r.added_by !== "patient" && <div className="small muted">added by {r.added_by}</div>}
                    </td>
                    <td>{r.facility ?? "—"}</td>
                    <td>
                      <span className={`badge ${r.status === "confirmed" ? "okb" : r.status === "failed" ? "bad" : "neutral"}`}>{r.status}</span>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>

      <section className="card" aria-labelledby="sum-tests">
        <h2 id="sum-tests">Test results ({test_results.length})</h2>
        {test_results.length === 0 ? (
          <p className="muted">No confirmed test results yet.</p>
        ) : (
          <div className="table-wrap">
            <table>
              <thead>
                <tr>
                  <th scope="col">Date</th>
                  <th scope="col">Test</th>
                  <th scope="col">Value</th>
                  <th scope="col">Reference</th>
                  <th scope="col">Report</th>
                </tr>
              </thead>
              <tbody>
                {test_results.map((t) => {
                  const flag = outOfRange(t);
                  return (
                    <tr key={t.report_id + t.test_name}>
                      <td>{t.test_date}</td>
                      <td>
                        <TestName name={t.test_name} />
                      </td>
                      <td className={flag ? "flag" : ""}>
                        {t.value} {t.unit} {flag && <span className="badge bad">{flag}</span>}
                      </td>
                      <td>{rangeText(t.ref_low, t.ref_high)}</td>
                      <td>
                        <ReportLink id={t.report_id} />
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </section>

      {qualitative_results.length > 0 && (
        <section className="card" aria-labelledby="sum-words">
          <h2 id="sum-words">Positive / Negative tests ({qualitative_results.length})</h2>
          <p className="small muted">Infection tests such as Malaria, Dengue or Widal, exactly as printed on the report.</p>
          <div className="table-wrap">
            <table>
              <thead>
                <tr>
                  <th scope="col">Date</th>
                  <th scope="col">Test</th>
                  <th scope="col">Result</th>
                  <th scope="col">Detail</th>
                  <th scope="col">Report</th>
                </tr>
              </thead>
              <tbody>
                {qualitative_results.map((q) => (
                  <tr key={q.report_id + q.test_name}>
                    <td>{q.test_date}</td>
                    <td>
                      <TestName name={q.test_name} />
                    </td>
                    <td>
                      <WordBadge result={q.result} />
                    </td>
                    <td>{q.detail ?? <span className="muted">—</span>}</td>
                    <td>
                      <ReportLink id={q.report_id} />
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>
      )}

      <section className="card" aria-labelledby="sum-history">
        <h2 id="sum-history">History</h2>
        <div className="history">
          <div>
            <h3>Conditions</h3>
            {conditions.length === 0 ? (
              <p className="muted small">None recorded.</p>
            ) : (
              <ul>
                {conditions.map((c, i) => (
                  <li key={i}>
                    <strong>{c.name}</strong> ({c.status}) since {c.onset_date}
                    {c.end_date ? ` until ${c.end_date}` : ""} · <ReportLink id={c.report_id} />
                  </li>
                ))}
              </ul>
            )}
          </div>
          <div>
            <h3>Medicines</h3>
            {medications.length === 0 ? (
              <p className="muted small">None recorded.</p>
            ) : (
              <ul>
                {medications.map((m, i) => (
                  <li key={i}>
                    <strong>{m.name}</strong> ({m.status}) from {m.start_date}
                    {m.stop_date ? ` to ${m.stop_date}` : ""} · <ReportLink id={m.report_id} />
                  </li>
                ))}
              </ul>
            )}
          </div>
          <div>
            <h3>Allergies</h3>
            {allergies.length === 0 ? (
              <p className="muted small">None recorded.</p>
            ) : (
              <ul>
                {allergies.map((a, i) => (
                  <li key={i}>
                    <strong>{a.substance}</strong>
                    {a.reaction ? ` (${a.reaction})` : ""} · {a.recorded_date} · <ReportLink id={a.report_id} />
                  </li>
                ))}
              </ul>
            )}
          </div>
          <div>
            <h3>Blood pressure</h3>
            {bp_readings.length === 0 ? (
              <p className="muted small">None recorded.</p>
            ) : (
              <ul>
                {bp_readings.map((b, i) => (
                  <li key={i}>
                    <strong>
                      {b.systolic}/{b.diastolic}
                    </strong>{" "}
                    mmHg on {b.date} · <ReportLink id={b.report_id} />
                  </li>
                ))}
              </ul>
            )}
          </div>
        </div>
      </section>
    </>
  );
}
