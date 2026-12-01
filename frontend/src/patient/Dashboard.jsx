import { useCallback, useEffect, useState } from "react";
import { call, supabase } from "../api.js";
import { ErrorBox, Spinner } from "../ui.jsx";
import RecordsView from "../shared/RecordsView.jsx";
import AnalysisView, { SummaryText } from "../shared/AnalysisView.jsx";

/** Analysis in two steps: analyze-record (fast, shown at once) then summarize-record (slow). */
function AnalysisPanel({ latest, newestReport }) {
  const [analyzeError, setAnalyzeError] = useState(null);
  const [analysedAt, setAnalysedAt] = useState(latest?.created_at ?? null);
  const [language, setLanguage] = useState(latest?.language ?? "en");
  const [summaryId, setSummaryId] = useState(latest?.id ?? null);
  const [analysis, setAnalysis] = useState(latest?.analysis ?? null);
  const [sourceIds, setSourceIds] = useState(latest?.source_report_ids ?? []);
  const [summary, setSummary] = useState(
    latest?.summary_status === "done"
      ? { patient_summary: latest.patient_summary, doctor_summary: latest.doctor_summary, grounding_status: latest.grounding_status }
      : null,
  );
  const [status, setStatus] = useState(latest ? latest.summary_status : "none"); // none|analyzing|pending|writing|done|failed
  const [error, setError] = useState(null);
  const [summaryLang, setSummaryLang] = useState(latest?.language ?? "en");

  async function summarize(id) {
    setError(null);
    setStatus("writing");
    try {
      const s = await call("summarize-record", { summary_id: id });
      setSummary(s);
      if (s.source_report_ids) setSourceIds(s.source_report_ids);
      setStatus("done");
    } catch (err) {
      setError(err);
      setStatus("failed");
    }
  }

  async function analyze() {
    setError(null);
    setAnalyzeError(null);
    const before = status;
    setStatus("analyzing");
    let a;
    try {
      a = await call("analyze-record", { language });
    } catch (err) {
      // step 1 failed: keep what was shown before and offer "Try again" for the analysis itself
      setAnalyzeError(err);
      setStatus(before === "analyzing" ? "none" : before);
      return;
    }
    setSummary(null);
    setAnalysis(a.analysis);
    setSourceIds(a.source_report_ids ?? []);
    setSummaryId(a.summary_id);
    setSummaryLang(language);
    setAnalysedAt(new Date().toISOString());
    await summarize(a.summary_id);
  }

  const busy = status === "analyzing" || status === "writing";
  const stale = analysedAt && newestReport && newestReport > analysedAt;

  return (
    <section className="card" aria-labelledby="an-title">
      <h2 id="an-title">My health analysis</h2>
      <div className="row">
        <label htmlFor="lang" className="inline">
          Summary language{" "}
          <select id="lang" value={language} onChange={(e) => setLanguage(e.target.value)} disabled={busy}>
            <option value="en">English</option>
            <option value="hi">हिन्दी (Hindi)</option>
          </select>
        </label>
        <button type="button" onClick={analyze} disabled={busy}>
          {analysis ? "Analyse again" : "Analyse my records"}
        </button>
      </div>
      {analysedAt && status !== "analyzing" && (
        <p className="small muted">
          Analysis from {new Date(analysedAt).toLocaleString()}.
          {stale && <strong className="warn-text"> You added records since then: press “Analyse again”.</strong>}
        </p>
      )}
      {status === "analyzing" && <Spinner label="Calculating risk estimates…" />}
      <ErrorBox error={analyzeError} onRetry={analyze} />

      {analysis && <AnalysisView analysis={analysis} sourceIds={sourceIds} />}

      {status === "writing" && <Spinner label="Your summary is being written (this can take up to 2 minutes)…" />}
      {status === "failed" && summaryId && (
        <div className="warnbox" role="alert">
          <p>
            <strong>The summary could not be written.</strong> Your risk estimates above are saved. Trying again is
            usually quick.
          </p>
          <ErrorBox error={error} onRetry={() => summarize(summaryId)} />
          {!error && (
            <button type="button" onClick={() => summarize(summaryId)}>
              Try again
            </button>
          )}
        </div>
      )}
      {status === "pending" && summaryId && (
        <div className="warnbox" role="status">
          <p>The summary for this analysis has not been written yet (the page may have been closed while it was being written).</p>
          <button type="button" onClick={() => summarize(summaryId)}>
            Try again
          </button>
        </div>
      )}
      {summary && status === "done" && (
        <>
          <SummaryText title={summaryLang === "hi" ? "आपके लिए सारांश (Summary for you)" : "Summary for you"} text={summary.patient_summary} grounding={summary.grounding_status} lang={summaryLang} />
          <details>
            <summary>Summary for your doctor (English)</summary>
            <SummaryText title="Doctor summary" text={summary.doctor_summary} lang="en" />
          </details>
        </>
      )}
    </section>
  );
}

export default function Dashboard({ goTo }) {
  const [records, setRecords] = useState(null);
  const [error, setError] = useState(null);
  const [userId, setUserId] = useState(null);

  useEffect(() => {
    supabase.auth.getSession().then(({ data }) => setUserId(data.session?.user?.id ?? null));
  }, []);

  const load = useCallback(async () => {
    setError(null);
    try {
      setRecords(await call("get-records", {}));
    } catch (e) {
      setError(e);
    }
  }, []);
  useEffect(() => {
    load();
  }, [load]);

  if (!records) return error ? <ErrorBox error={error} onRetry={load} /> : <Spinner label="Loading your records…" />;

  const empty = records.reports.length === 0;
  const p = records.profile ?? {};
  const missing = [
    ["age", "age"],
    ["sex", "sex"],
    ["height_cm", "height"],
    ["weight_kg", "weight"],
    ["systolic_bp", "blood pressure"],
  ]
    .filter(([k]) => p[k] == null)
    .map(([, label]) => label);
  return (
    <>
      <h1>My records</h1>
      {empty && (
        <section className="card">
          <p>Welcome! Start by filling in your profile, then upload a lab report.</p>
          <div className="row">
            <button type="button" onClick={() => goTo("profile")}>
              Fill in my profile
            </button>
            <button type="button" className="secondary" onClick={() => goTo("upload")}>
              Upload a report
            </button>
          </div>
        </section>
      )}
      {missing.length > 0 && (
        <p className="note">
          Your profile is missing: {missing.join(", ")}. Some risk estimates need these.{" "}
          <button type="button" className="linklike" onClick={() => goTo("profile")}>
            Complete my profile
          </button>
        </p>
      )}
      {!empty && (
        <AnalysisPanel
          latest={records.latest_summary}
          newestReport={records.reports.reduce((m, r) => (r.created_at > m ? r.created_at : m), "")}
        />
      )}
      <RecordsView records={records} />
      {userId && (
        <p className="small muted">
          Your patient ID (a doctor needs it together with your consent): <code>{userId}</code>
        </p>
      )}
    </>
  );
}
