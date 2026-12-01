import { useCallback, useState } from "react";
import { call } from "../api.js";
import { Disclaimer, ErrorBox, Spinner } from "../ui.jsx";
import RecordsView from "../shared/RecordsView.jsx";
import DuplicateCheck from "../shared/DuplicateCheck.jsx";
import AnalysisView, { SummaryText } from "../shared/AnalysisView.jsx";
import DoctorConsent from "../security/DoctorConsent.jsx";
import NomineePanel from "../security/NomineePanel.jsx";

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export default function DoctorApp() {
  const [tab, setTab] = useState("patients");
  const [input, setInput] = useState("");
  const [patientId, setPatientId] = useState(null);
  const [records, setRecords] = useState(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState(null);

  const open = useCallback(async (id) => {
    setError(null);
    setRecords(null);
    if (!UUID_RE.test(id)) return setError({ message: "A patient ID looks like 1b4e28ba-2fa1-11d2-883f-0016d3cca427." });
    setBusy(true);
    setPatientId(id);
    setInput(id);
    try {
      setRecords(await call("get-records", { patient_id: id }));
      setTimeout(() => document.getElementById("record-start")?.scrollIntoView({ behavior: "smooth" }), 50);
    } catch (err) {
      setError(err);
    } finally {
      setBusy(false);
    }
  }, []);

  const latest = records?.latest_summary;

  return (
    <>
      <nav className="tabs" aria-label="Doctor sections">
        {[
          ["patients", "Patients"],
          ["nominee", "Emergency contact"],
        ].map(([id, label]) => (
          <button key={id} type="button" className={tab === id ? "tab active" : "tab"} aria-current={tab === id ? "page" : undefined} onClick={() => setTab(id)}>
            {label}
          </button>
        ))}
      </nav>

      {tab === "nominee" ? (
        <NomineePanel />
      ) : (
        <>
          <h1>Doctor view</h1>
          <DoctorConsent onOpen={open} currentPatient={records ? patientId : null} />
          <section className="card" aria-labelledby="find-title">
            <h2 id="find-title">Open a patient's record</h2>
            <form
              onSubmit={(e) => {
                e.preventDefault();
                open(input.trim());
              }}
              className="row"
            >
              <label htmlFor="pid" className="sr-only">
                Patient ID
              </label>
              <input id="pid" className="grow" placeholder="Patient ID" value={input} onChange={(e) => setInput(e.target.value)} />
              <button type="submit" disabled={busy}>
                Open record
              </button>
            </form>
            {busy && <Spinner label="Opening record…" />}
            <ErrorBox error={error} />
          </section>

          {records && (
            <>
              <p className="small muted" id="record-start">
                Viewing patient <code>{patientId}</code>. Every view is recorded in the patient's access log.
              </p>
              {latest?.analysis && (
                <section className="card" aria-labelledby="doc-an">
                  <h2 id="doc-an">Latest analysis ({latest.created_at?.slice(0, 10)})</h2>
                  <AnalysisView analysis={latest.analysis} sourceIds={latest.source_report_ids} />
                  <SummaryText title="Doctor summary" text={latest.doctor_summary} grounding={latest.grounding_status} lang="en" />
                </section>
              )}
              {!latest?.analysis && <Disclaimer />}
              <RecordsView records={records} />
            </>
          )}
          {patientId ? (
            <DuplicateCheck key={patientId} patientId={patientId} />
          ) : (
            <section className="card">
              <h2>Planned tests</h2>
              <p className="muted">Open a patient's record first (needs their consent) to check planned tests against their results.</p>
            </section>
          )}
        </>
      )}
    </>
  );
}
