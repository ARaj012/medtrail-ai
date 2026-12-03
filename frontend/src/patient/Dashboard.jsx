import { useCallback, useEffect, useRef, useState } from "react";
import { HeartPulse, Info, Sparkles, Upload, UserRound } from "lucide-react";
import { call } from "../api.js";
import { ErrorBox, ReportLinks, Spinner } from "../ui.jsx";
import { EmptyState, Skeleton } from "../shell.jsx";
import RecordsView from "../shared/RecordsView.jsx";
import DoctorNotes from "../shared/DoctorNotes.jsx";
import { FollowUpCountdown } from "./FollowUps.jsx";
import RecordTiles from "../shared/RecordTiles.jsx";
import AnalysisView, { SummaryText } from "../shared/AnalysisView.jsx";
import TestChart from "../shared/TestChart.jsx";
import DemoDataButton from "./DemoDataButton.jsx";
import HealthGlance from "./HealthGlance.jsx";

/** Analysis in two steps: analyze-record (fast, shown at once) then summarize-record (slow). */
function AnalysisPanel({ latest, newestReport, autoAnalyze, onChange }) {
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
  const started = useRef(false);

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

  // after "Load demo data": analyse once, straight away
  useEffect(() => {
    if (autoAnalyze && !started.current) {
      started.current = true;
      analyze();
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [autoAnalyze]);

  // tell the dashboard (for "at a glance") what the newest analysis and summary are
  useEffect(() => {
    onChange?.({ analysis, summaryText: summary?.patient_summary ?? null, summaryLang });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [analysis, summary, summaryLang]);

  const busy = status === "analyzing" || status === "writing";
  const stale = analysedAt && newestReport && newestReport > analysedAt;
  const langName = { en: "English", hi: "Hindi" };

  return (
    <section className="card" aria-labelledby="an-title">
      <div className="chart-head">
        <h2 id="an-title" className="section-title">
          <Sparkles size={20} aria-hidden="true" /> My health analysis
        </h2>
        <div className="row" style={{ gap: "0.5rem" }}>
          <div className="segmented" role="group" aria-label="Summary language">
            <button type="button" aria-pressed={language === "en"} onClick={() => setLanguage("en")} disabled={busy}>
              English
            </button>
            <button type="button" aria-pressed={language === "hi"} onClick={() => setLanguage("hi")} disabled={busy} lang="hi">
              हिन्दी
            </button>
          </div>
          <button type="button" onClick={analyze} disabled={busy} style={{ marginTop: 0 }}>
            <Sparkles size={16} aria-hidden="true" />
            {analysis ? "Analyse again" : "Analyse my records"}
          </button>
        </div>
      </div>
      {analysedAt && status !== "analyzing" && (
        <p className="small muted">
          Analysis from {new Date(analysedAt).toLocaleString()}.
          {stale && <strong className="warn-text"> You added records since then: press “Analyse again”.</strong>}
        </p>
      )}
      {summary && status === "done" && language !== summaryLang && (
        <p className="callout small">
          <Info size={16} aria-hidden="true" />
          <span>
            This summary is in {langName[summaryLang]}. Press “Analyse again” to write it in {langName[language]}.
          </span>
        </p>
      )}
      {!analysis && status !== "analyzing" && !analyzeError && (
        <p className="muted">Press “Analyse my records” for risk estimates, trend alerts and a plain-language summary.</p>
      )}
      {status === "analyzing" && <Skeleton label="Calculating risk estimates…" lines={4} />}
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
          <SummaryText
            title={summaryLang === "hi" ? "आपके लिए सारांश (Latest summary for you)" : "Latest summary for you"}
            text={summary.patient_summary}
            grounding={summary.grounding_status}
            lang={summaryLang}
          />
          <p className="small">
            <ReportLinks ids={sourceIds} />
          </p>
          <details>
            <summary className="small">Summary for your doctor (English)</summary>
            <SummaryText title="Doctor summary" text={summary.doctor_summary} lang="en" />
          </details>
        </>
      )}
    </section>
  );
}

export default function Dashboard({ goTo, userId, autoAnalyze }) {
  const [records, setRecords] = useState(null);
  const [error, setError] = useState(null);
  const [runAnalysis, setRunAnalysis] = useState(!!autoAnalyze);
  const [current, setCurrent] = useState(null); // newest { analysis, summaryText, summaryLang } from the panel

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

  if (!records) return error ? <ErrorBox error={error} onRetry={load} /> : <Skeleton label="Loading your records…" tiles={6} block lines={3} />;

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

  const hasTests = (records.test_results ?? []).length > 0;

  return (
    <>
      {empty && (
        <EmptyState icon={HeartPulse} title="No health records yet" actions={null}>
          <p>Start by filling in your profile, then upload a lab report. Or try MedTrail first with demo data.</p>
          <div className="row" style={{ justifyContent: "center", alignItems: "flex-start" }}>
            <button type="button" onClick={() => goTo("upload")}>
              <Upload size={18} aria-hidden="true" /> Upload a report
            </button>
            <button type="button" className="secondary" onClick={() => goTo("profile")}>
              <UserRound size={18} aria-hidden="true" /> Fill in my profile
            </button>
          </div>
          <div style={{ marginTop: "1.25rem", display: "inline-block" }}>
            <DemoDataButton
              secondary
              onLoaded={async () => {
                await load();
                setRunAnalysis(true);
              }}
            />
          </div>
        </EmptyState>
      )}
      <FollowUpCountdown followUps={records.follow_ups ?? []} goTo={goTo} />
      {missing.length > 0 && (
        <div className="callout">
          <Info size={18} aria-hidden="true" />
          <p>
            Your profile is missing: {missing.join(", ")}. Some risk estimates need these.{" "}
            <button type="button" className="linklike" style={{ fontFamily: "inherit" }} onClick={() => goTo("profile")}>
              Complete my profile
            </button>
          </p>
        </div>
      )}
      {!empty && (
        <>
          <HealthGlance
            records={records}
            analysis={current?.analysis}
            summaryText={current?.summaryText}
            summaryLang={current?.summaryLang ?? records.latest_summary?.language}
          />
          <RecordTiles records={records} />
          {hasTests && <TestChart testResults={records.test_results} reports={records.reports} />}
          <AnalysisPanel
            key={runAnalysis ? "auto" : "manual"}
            latest={runAnalysis ? null : records.latest_summary}
            autoAnalyze={runAnalysis}
            onChange={setCurrent}
            newestReport={records.reports.reduce((m, r) => (r.created_at > m ? r.created_at : m), "")}
          />
        </>
      )}
      <DoctorNotes notes={records.doctor_notes ?? []} hideWhenEmpty />
      <RecordsView records={records} />
      {userId && (
        <p className="small muted">
          Your patient ID (a doctor needs it together with your consent): <code>{userId}</code>
        </p>
      )}
    </>
  );
}
