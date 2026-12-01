import { Disclaimer, ReportLinks, TextWithSources, rangeText } from "../ui.jsx";

// Shows Member 5's analysis (analyze-record → `analysis`): ML risk estimates with SHAP reasons,
// trends over time, WHO rule-based screening and data notes. Display rules (ai-ml-service/docs/api.md §7):
// always the disclaimer; needs_more_data → its message; already_documented → the diagnosis, not the estimate;
// source report ids → links that open the file.

/** Finds every report_id inside a nested object (inputs_used, readings_used, …). */
function collectIds(obj, out = new Set()) {
  if (!obj || typeof obj !== "object") return out;
  if (Array.isArray(obj)) {
    obj.forEach((x) => collectIds(x, out));
    return out;
  }
  for (const [k, v] of Object.entries(obj)) {
    if ((k === "report_id" || k === "source_report_id") && v) out.add(String(v));
    else if ((k === "source_report_ids" || k === "sources") && Array.isArray(v)) v.forEach((x) => x && typeof x !== "object" && out.add(String(x)));
    else collectIds(v, out);
  }
  return out;
}

const LEVEL_CLASS = { Low: "okb", Moderate: "warn", High: "bad" };

/** SHAP contributions as small bars: which inputs raised or lowered this estimate. */
function Contributions({ explanation }) {
  const items = explanation?.contributions ?? [];
  if (!items.length) return null;
  return (
    <details className="shap">
      <summary className="small">What pushed this estimate up or down</summary>
      <ul>
        {items.map((c) => {
          const up = c.direction === "raises risk";
          return (
            <li key={c.name}>
              <span className="shap-name">
                {c.name} <span className="muted">({c.display_value ?? c.value})</span>
              </span>
              <span className="shap-bar" aria-hidden="true">
                <span className={up ? "up" : "down"} style={{ width: `${Math.max(4, Math.min(100, c.share_percent ?? 0))}%` }} />
              </span>
              <span className="small">
                {up ? "▲ raises" : "▼ lowers"} {c.share_percent != null ? `${Math.round(c.share_percent)}%` : ""}
              </span>
            </li>
          );
        })}
      </ul>
      <p className="small muted">
        {explanation.method}, compared with {explanation.compared_with ?? "the average patient in the training data"}.
      </p>
    </details>
  );
}

function RiskCard({ name, risk }) {
  const label = risk.label ?? name;

  if (risk.already_documented?.length) {
    return (
      <li className="risk documented">
        <h4>{label}</h4>
        <p>
          <span className="badge neutral">Already diagnosed</span>{" "}
          {risk.already_documented.map((d) => d.name).join(", ")} is already a documented diagnosis, so the estimate of
          undiagnosed risk is not shown.
        </p>
        {risk.documented_note && <p className="small muted">{risk.documented_note}</p>}
        <ReportLinks ids={[...collectIds(risk.already_documented)]} />
      </li>
    );
  }
  if (risk.status === "needs_more_data") {
    return (
      <li className="risk">
        <h4>{label}</h4>
        <p>
          <span className="badge neutral">Needs more data</span> {risk.message}
        </p>
        {risk.missing?.length > 0 && <p className="small muted">Missing: {[].concat(risk.missing).join(", ")}</p>}
      </li>
    );
  }
  if (risk.status !== "ok") {
    return (
      <li className="risk">
        <h4>{label}</h4>
        <p>
          <span className="badge neutral">Not available</span> {risk.message ?? "No estimate right now."}
        </p>
      </li>
    );
  }
  const pct = Math.round(risk.probability * 100);
  return (
    <li className="risk">
      <h4>{label}</h4>
      <p>
        <span className={`badge ${LEVEL_CLASS[risk.risk_level] ?? "neutral"}`}>{risk.risk_level} risk</span>{" "}
        <span className="small">estimated probability {pct}%</span>
      </p>
      <div className="meter" role="img" aria-label={`Estimated probability ${pct} percent (Low below 30, High from 60)`}>
        <span style={{ width: `${pct}%` }} className={LEVEL_CLASS[risk.risk_level] ?? ""} />
        <i style={{ left: "30%" }} />
        <i style={{ left: "60%" }} />
      </div>
      {risk.explanation?.summary && <p className="small">Why: {risk.explanation.summary}</p>}
      <Contributions explanation={risk.explanation} />
      <p className="small muted">
        {risk.model && `${risk.model}. `}
        {risk.note}
      </p>
      <ReportLinks ids={risk.source_report_ids?.length ? risk.source_report_ids : [...collectIds(risk.inputs_used)]} />
    </li>
  );
}

const ARROW = { rising: "↗ rising", falling: "↘ falling", stable: "→ stable", mixed: "↕ mixed", not_enough_data: "too few results to tell" };
const RANGE = { high: ["above range", "bad"], low: ["below range", "bad"], near_high: ["near top", "warn"], near_low: ["near bottom", "warn"], normal: ["in range", "okb"] };

/** A tiny line chart of one test over time, with the reference range shaded. */
function Sparkline({ points, low, high }) {
  if (points.length < 2) return null;
  const W = 120;
  const H = 32;
  const vals = points.map((p) => p.value);
  let min = Math.min(...vals, low ?? Infinity);
  let max = Math.max(...vals, high ?? -Infinity);
  if (min === max) {
    min -= 1;
    max += 1;
  }
  const x = (i) => 4 + (i * (W - 8)) / (points.length - 1);
  const y = (v) => H - 4 - ((v - min) * (H - 8)) / (max - min);
  const band = low != null && high != null ? <rect x="0" width={W} y={y(high)} height={Math.max(1, y(low) - y(high))} className="spark-band" /> : null;
  return (
    <svg width={W} height={H} viewBox={`0 0 ${W} ${H}`} role="img" aria-label={`Values over time: ${vals.join(", ")}`}>
      {band}
      <polyline fill="none" className="spark-line" strokeWidth="2" points={points.map((p, i) => `${x(i)},${y(p.value)}`).join(" ")} />
      {points.map((p, i) => (
        <circle key={i} cx={x(i)} cy={y(p.value)} r="2.5" className="spark-dot" />
      ))}
    </svg>
  );
}

function TrendTable({ tests }) {
  return (
    <div className="table-wrap">
      <table>
        <thead>
          <tr>
            <th scope="col">Test</th>
            <th scope="col">Latest</th>
            <th scope="col">Over time</th>
            <th scope="col">Range</th>
            <th scope="col">Direction</th>
          </tr>
        </thead>
        <tbody>
          {tests.map((t) => {
            const pts = [...(t.previous ?? []), t.latest].filter(Boolean).sort((a, b) => String(a.test_date).localeCompare(String(b.test_date)));
            const [rl, rc] = RANGE[t.range_status] ?? [t.range_status ?? "—", "neutral"];
            return (
              <tr key={t.test_name}>
                <td>
                  {t.test_name}
                  {t.alert && <span className={`badge ${t.severity === "high" ? "bad" : "warn"}`}>alert</span>}
                </td>
                <td>
                  {t.latest?.value} {t.unit}
                  <div className="small muted">{t.latest?.test_date}</div>
                </td>
                <td>
                  <Sparkline points={pts} low={t.reference_range?.low} high={t.reference_range?.high} />
                  {pts.length < 2 && <span className="small muted">1 result</span>}
                </td>
                <td>
                  <span className={`badge ${rc}`}>{rl}</span>
                  <div className="small muted">
                    {t.reference_range ? rangeText(t.reference_range.low, t.reference_range.high) : ""}
                  </div>
                </td>
                <td className="small">{ARROW[t.direction] ?? t.direction}</td>
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}

const SCREEN_LABEL = { high_blood_pressure: "Blood pressure", anaemia: "Anaemia" };
const SCREEN_CLASS = { flag: "bad", raised_once: "warn", normal: "okb" };

/** Risk estimates, trend alerts and screening from analyze-record's `analysis`. */
export default function AnalysisView({ analysis, sourceIds }) {
  if (!analysis) return null;
  const risks = Object.entries(analysis.risks ?? {});
  const alerts = analysis.trends?.alerts ?? [];
  const allTests = analysis.trends?.all_tests ?? [];
  const screening = analysis.screening ?? {};
  return (
    <div className="analysis">
      <Disclaimer />
      {analysis.notice && <p className="small muted">{analysis.notice}</p>}

      <h3>Risk estimates (ML)</h3>
      {risks.length === 0 ? (
        <p className="muted">No risk estimates.</p>
      ) : (
        <ul className="risks">
          {risks.map(([k, r]) => (
            <RiskCard key={k} name={k} risk={r} />
          ))}
        </ul>
      )}
      <p className="small muted">Low below 30%, Moderate 30–60%, High from 60%. Models are trained on small public datasets.</p>

      <h3>Changes over time</h3>
      {alerts.length === 0 ? (
        <p className="muted">No worrying changes found.</p>
      ) : (
        <ul className="alerts">
          {alerts.map((a, i) => (
            <li key={i}>
              {a.severity && <span className={`badge ${a.severity === "high" ? "bad" : a.severity === "moderate" ? "warn" : "neutral"}`}>{a.severity}</span>}{" "}
              <strong>{a.test_name}</strong>: <TextWithSources text={a.explanation} /> <ReportLinks ids={a.source_report_ids} />
            </li>
          ))}
        </ul>
      )}
      {allTests.length > 0 && (
        <details>
          <summary>
            All {allTests.length} tests over time{analysis.trends?.tests_analysed != null ? "" : ""}
          </summary>
          <TrendTable tests={allTests} />
          {analysis.trends?.disclaimer && <p className="small muted">{analysis.trends.disclaimer}</p>}
        </details>
      )}

      <h3>Screening checks (WHO rules)</h3>
      <ul className="alerts">
        {Object.entries(screening).map(([k, s]) => (
          <li key={k}>
            <strong>{SCREEN_LABEL[k] ?? k}</strong>:{" "}
            <span className={`badge ${SCREEN_CLASS[s.status] ?? "neutral"}`}>{String(s.status).replace(/_/g, " ")}</span> {s.reason}{" "}
            <ReportLinks ids={[...collectIds(s)]} />
            {s.rule && <div className="small muted">Rule: {s.rule}</div>}
          </li>
        ))}
      </ul>
      {Object.values(screening)[0]?.disclaimer && <p className="small muted">{Object.values(screening)[0].disclaimer}</p>}

      {analysis.data_notes?.length > 0 && (
        <details open>
          <summary>Notes about the data</summary>
          <ul className="small">
            {analysis.data_notes.map((n, i) => (
              <li key={i}>{typeof n === "string" ? n : JSON.stringify(n)}</li>
            ))}
          </ul>
        </details>
      )}
      <p className="small">
        <ReportLinks ids={sourceIds} />
      </p>
    </div>
  );
}

const GROUNDING = {
  passed: "Written by AI and checked against your records ✓",
  passed_after_retry: "Written by AI and checked against your records ✓",
  fallback_template: "Standard wording (AI not used), checked against your records ✓",
  template_only: "Standard wording, checked against your records ✓",
};

/** Section titles in the summaries: short lines that are not bullets and do not end like a sentence. */
function isHeading(line) {
  const t = line.trim();
  return t.length > 2 && t.length < 70 && !t.startsWith("-") && !t.startsWith("•") && !/[.।:\]]$/.test(t);
}

export function SummaryText({ title, text, grounding, lang }) {
  if (!text) return null;
  return (
    <div className="summary" lang={lang}>
      <h3>{title}</h3>
      <div className="summary-text">
        {text.split(/\n+/).map((line, i) =>
          isHeading(line) ? (
            <h4 key={i}>{line}</h4>
          ) : (
            <p key={i}>
              <TextWithSources text={line} />
            </p>
          ),
        )}
      </div>
      {grounding && <p className="small muted">{GROUNDING[grounding] ?? grounding}</p>}
    </div>
  );
}
