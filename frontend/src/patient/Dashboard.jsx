import { useCallback, useEffect, useState } from "react";
import { call, supabase } from "../api.js";
import { ErrorBox, Spinner } from "../ui.jsx";
import RecordsView from "../shared/RecordsView.jsx";
import AnalysisView, { SummaryText } from "../shared/AnalysisView.jsx";

/** Analysis in two steps: analyze-record (fast, shown at once) then summarize-record (slow). */
function AnalysisPanel({ latest }) {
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
    setSummary(null);
    setStatus("analyzing");
    try {
      const a = await call("analyze-record", { language });
      setAnalysis(a.analysis);
      setSourceIds(a.source_report_ids ?? []);
      setSummaryId(a.summary_id);
      setSummaryLang(language);
      await summarize(a.summary_id);
    } catch (err) {
      setError(err);
      setStatus(analysis ? "failed" : "none");
    }
  }

  const busy = status === "analyzing" || status === "writing";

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
      {status === "analyzing" && <Spinner label="Calculating risk estimates…" />}
      {error && status !== "failed" && <ErrorBox error={error} />}

      {analysis && <AnalysisView analysis={analysis} sourceIds={sourceIds} />}

      {status === "writing" && <Spinner label="Your summary is being written (this can take up to 2 minutes)…" />}
      {(status === "failed" || status === "pending") && summaryId && (
        <div className="warnbox" role="alert">
          <p>{status === "failed" ? (error?.message ?? "The summary could not be written.") : "The summary has not been written yet."}</p>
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
      {!empty && <AnalysisPanel latest={records.latest_summary} />}
      <RecordsView records={records} />
      {userId && (
        <p className="small muted">
          Your patient ID (a doctor needs it together with your consent): <code>{userId}</code>
        </p>
      )}
    </>
  );
}
