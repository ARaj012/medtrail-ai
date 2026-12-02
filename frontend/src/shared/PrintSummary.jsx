import { HeartPulse } from "lucide-react";
import { Disclaimer, RangeBadge, TestName, WordBadge, rangeStatus, rangeText } from "../ui.jsx";
import { groupTests } from "./TestChart.jsx";
import { collectIds } from "./AnalysisView.jsx";

// One A4 sheet for a doctor, built only from get-records (profile, test results, history, latest analysis).
// Nothing medical is written here: values, the printed ranges, plain Low/Normal/High, and the backend's risk output.

function riskLine(risk) {
  if (risk.already_documented?.length) return ["Already diagnosed: " + risk.already_documented.map((d) => d.name).join(", "), "neutral"];
  if (risk.status === "needs_more_data") return ["Needs more data" + (risk.message ? `: ${risk.message}` : ""), "neutral"];
  if (risk.status !== "ok") return ["Not available", "neutral"];
  const cls = { Low: "okb", Moderate: "warn", High: "bad" }[risk.risk_level] ?? "neutral";
  return [`${risk.risk_level} (${Math.round(risk.probability * 100)}%)`, cls];
}

export default function PrintSummary({ records, patientId }) {
  const p = records.profile ?? {};
  const latest = [...groupTests(records.test_results ?? []).values()].map((l) => l[l.length - 1]);
  const isOut = (t) => ["low", "high"].includes(rangeStatus(t.value, t.ref_low, t.ref_high));
  latest.sort((a, b) => Number(isOut(b)) - Number(isOut(a)) || a.test_name.localeCompare(b.test_name));

  // newest result of each Positive/Negative test (records come newest first)
  const words = (records.qualitative_results ?? []).filter(
    (q, i, all) => all.findIndex((x) => x.test_name === q.test_name) === i,
  );
  const conditions = (records.conditions ?? []).filter((c) => c.status === "active");
  const medicines = (records.medications ?? []).filter((m) => m.status === "ongoing");
  const allergies = records.allergies ?? [];
  const analysis = records.latest_summary?.analysis;
  const risks = Object.entries(analysis?.risks ?? {});
  const bmi = p.height_cm && p.weight_kg ? (p.weight_kg / (p.height_cm / 100) ** 2).toFixed(1) : null;

  const sourceIds = new Set([
    ...latest.map((t) => t.report_id),
    ...words.map((q) => q.report_id),
    ...conditions.map((c) => c.report_id),
    ...medicines.map((m) => m.report_id),
    ...allergies.map((a) => a.report_id),
    ...(records.latest_summary?.source_report_ids ?? []),
    ...collectIds(analysis?.risks ?? {}),
  ]);
  const ids = [...sourceIds].filter((x) => x && /^R-/.test(x)).sort();

  const facts = [
    ["Age", p.age],
    ["Sex", p.sex],
    ["Height", p.height_cm && `${p.height_cm} cm`],
    ["Weight", p.weight_kg && `${p.weight_kg} kg`],
    ["BMI (calculated)", bmi],
    ["Blood pressure", p.systolic_bp && `${p.systolic_bp}/${p.diastolic_bp ?? "?"} mmHg${p.bp_date ? ` (${p.bp_date})` : ""}`],
    ["Blood group", p.blood_group],
    ...(p.sex === "female" ? [["Pregnant", p.pregnant ? "Yes" : "No"]] : []),
  ];

  return (
    <article className="sheet" aria-label="Doctor summary">
      <header className="sheet-head">
        <div>
          <h2 style={{ display: "flex", alignItems: "center", gap: "0.4rem" }}>
            <HeartPulse size={22} aria-hidden="true" /> MedTrail · Doctor summary
          </h2>
          <div className="small muted">Patient ID {patientId ? <code>{patientId}</code> : "—"}</div>
        </div>
        <div className="small muted" style={{ textAlign: "right" }}>
          Printed {new Date().toLocaleDateString()}
          <br />
          Synthetic data only · from MedTrail records
        </div>
      </header>

      <h3>Profile</h3>
      <dl className="facts">
        {facts.map(([k, v]) => (
          <div key={k}>
            <dt>{k}</dt>
            <dd>{v ?? <span className="muted">not given</span>}</dd>
          </div>
        ))}
      </dl>

      <h3>Latest values ({latest.length} tests, outside the printed range first)</h3>
      {latest.length === 0 ? (
        <p className="muted">No confirmed test results.</p>
      ) : (
        <div className="table-wrap">
          <table>
            <thead>
              <tr>
                <th scope="col">Test</th>
                <th scope="col">Value</th>
                <th scope="col">Date</th>
                <th scope="col">Printed range</th>
                <th scope="col">Compared</th>
                <th scope="col">Report</th>
              </tr>
            </thead>
            <tbody>
              {latest.map((t) => (
                <tr key={t.test_name}>
                  <td>
                    <TestName name={t.test_name} lang="en" />
                  </td>
                  <td>
                    <strong>{t.value}</strong> {t.unit}
                  </td>
                  <td>{t.test_date}</td>
                  <td>{rangeText(t.ref_low, t.ref_high)}</td>
                  <td>
                    <RangeBadge value={t.value} low={t.ref_low} high={t.ref_high} />
                  </td>
                  <td className="small">{t.report_id}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {words.length > 0 && (
        <>
          <h3>Positive / Negative tests (latest of each, as printed)</h3>
          <div className="table-wrap">
            <table>
              <thead>
                <tr>
                  <th scope="col">Test</th>
                  <th scope="col">Result</th>
                  <th scope="col">Detail</th>
                  <th scope="col">Date</th>
                  <th scope="col">Report</th>
                </tr>
              </thead>
              <tbody>
                {words.map((q) => (
                  <tr key={q.test_name}>
                    <td>{q.test_name}</td>
                    <td>
                      <WordBadge result={q.result} lang="en" />
                    </td>
                    <td>{q.detail ?? "—"}</td>
                    <td>{q.test_date}</td>
                    <td className="small">{q.report_id}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </>
      )}

      <div className="cols">
        <section>
          <h3>Active conditions</h3>
          {conditions.length ? (
            <ul>
              {conditions.map((c, i) => (
                <li key={i}>
                  {c.name} <span className="muted small">since {c.onset_date}</span>
                </li>
              ))}
            </ul>
          ) : (
            <p className="muted">None recorded.</p>
          )}
        </section>
        <section>
          <h3>Ongoing medicines</h3>
          {medicines.length ? (
            <ul>
              {medicines.map((m, i) => (
                <li key={i}>
                  {m.name} <span className="muted small">from {m.start_date}</span>
                </li>
              ))}
            </ul>
          ) : (
            <p className="muted">None recorded.</p>
          )}
        </section>
        <section>
          <h3>Allergies</h3>
          {allergies.length ? (
            <ul>
              {allergies.map((a, i) => (
                <li key={i}>
                  {a.substance}
                  {a.reaction ? ` (${a.reaction})` : ""}
                </li>
              ))}
            </ul>
          ) : (
            <p className="muted">None recorded.</p>
          )}
        </section>
      </div>

      <h3>Risk estimates{records.latest_summary?.created_at ? ` (analysis of ${records.latest_summary.created_at.slice(0, 10)})` : ""}</h3>
      {risks.length === 0 ? (
        <p className="muted">No analysis yet.</p>
      ) : (
        <div>
          {risks.map(([k, r]) => {
            const [text, cls] = riskLine(r);
            return (
              <div className="risk-line" key={k}>
                <span>{r.label ?? k}</span>
                <span className={`badge ${cls}`} style={{ whiteSpace: "normal", textAlign: "right" }}>
                  {text}
                </span>
              </div>
            );
          })}
        </div>
      )}
      <Disclaimer />

      <p className="small muted" style={{ marginBottom: 0 }}>
        Source reports: {ids.length ? ids.join(", ") : "—"}
      </p>
    </article>
  );
}
