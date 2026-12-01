import { Disclaimer, ReportLinks, TextWithSources } from "../ui.jsx";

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

function RiskCard({ name, risk }) {
  const label = risk.label ?? name;
  const ids = [...collectIds(risk.inputs_used)];

  if (risk.already_documented?.length) {
    return (
      <li className="risk documented">
        <h4>{label}</h4>
        <p>
          <span className="badge neutral">Already diagnosed</span>{" "}
          {risk.already_documented.map((d) => d.name).join(", ")} is already a documented diagnosis, so no estimate is shown.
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
  return (
    <li className="risk">
      <h4>{label}</h4>
      <p>
        <span className={`badge ${LEVEL_CLASS[risk.risk_level] ?? "neutral"}`}>{risk.risk_level} risk</span>{" "}
        <span className="small">estimated probability {Math.round(risk.probability * 100)}%</span>
      </p>
      {risk.explanation?.summary && <p className="small">Why: {risk.explanation.summary}</p>}
      {risk.note && <p className="small muted">{risk.note}</p>}
      <ReportLinks ids={ids} />
    </li>
  );
}

/** Risk estimates, trend alerts and screening from analyze-record's `analysis`. */
export default function AnalysisView({ analysis, sourceIds }) {
  if (!analysis) return null;
  const risks = Object.entries(analysis.risks ?? {});
  const alerts = analysis.trends?.alerts ?? [];
  const screening = analysis.screening ?? {};
  return (
    <div className="analysis">
      <Disclaimer />
      <h3>Risk estimates</h3>
      {risks.length === 0 ? <p className="muted">No risk estimates.</p> : <ul className="risks">{risks.map(([k, r]) => <RiskCard key={k} name={k} risk={r} />)}</ul>}

      <h3>Trend alerts</h3>
      {alerts.length === 0 ? (
        <p className="muted">No worrying changes over time found.</p>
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

      <h3>Screening checks</h3>
      <ul className="alerts">
        {Object.entries(screening).map(([k, s]) => (
          <li key={k}>
            <strong>{k === "high_blood_pressure" ? "Blood pressure" : k === "anaemia" ? "Anaemia" : k}</strong>:{" "}
            <span className={`badge ${s.status === "flag" ? "bad" : s.status === "raised_once" ? "warn" : s.status === "normal" ? "okb" : "neutral"}`}>
              {String(s.status).replace(/_/g, " ")}
            </span>{" "}
            {s.reason} <ReportLinks ids={[...collectIds(s)]} />
          </li>
        ))}
      </ul>

      {analysis.data_notes?.length > 0 && (
        <details>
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
  passed: "Checked against your records ✓",
  passed_after_retry: "Checked against your records ✓",
  fallback_template: "Standard wording, checked against your records ✓",
  template_only: "Standard wording, checked against your records ✓",
};

export function SummaryText({ title, text, grounding, lang }) {
  if (!text) return null;
  return (
    <div className="summary" lang={lang}>
      <h3>{title}</h3>
      <div className="summary-text">
        {text.split(/\n+/).map((line, i) => (
          <p key={i}>
            <TextWithSources text={line} />
          </p>
        ))}
      </div>
      {grounding && <p className="small muted">{GROUNDING[grounding] ?? grounding}</p>}
    </div>
  );
}
