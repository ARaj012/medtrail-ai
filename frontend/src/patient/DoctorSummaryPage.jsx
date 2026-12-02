import { useCallback, useEffect, useState } from "react";
import { FileText, Printer, Upload } from "lucide-react";
import { call, supabase } from "../api.js";
import { ErrorBox } from "../ui.jsx";
import { EmptyState, Skeleton } from "../shell.jsx";
import PrintSummary from "../shared/PrintSummary.jsx";

/** Patient side: one printable A4 page to take to a doctor. */
export default function DoctorSummaryPage({ goTo }) {
  const [records, setRecords] = useState(null);
  const [patientId, setPatientId] = useState(null);
  const [error, setError] = useState(null);

  const load = useCallback(async () => {
    setError(null);
    try {
      const [{ data }, r] = await Promise.all([supabase.auth.getSession(), call("get-records", {})]);
      setPatientId(data.session?.user?.id ?? null);
      setRecords(r);
    } catch (e) {
      setError(e);
    }
  }, []);
  useEffect(() => {
    load();
  }, [load]);

  if (!records) return error ? <ErrorBox error={error} onRetry={load} /> : <Skeleton label="Preparing the summary…" block lines={4} />;

  if (records.reports.length === 0) {
    return (
      <EmptyState
        icon={FileText}
        title="Nothing to summarise yet"
        actions={
          <button type="button" onClick={() => goTo("upload")}>
            <Upload size={18} aria-hidden="true" /> Upload a report
          </button>
        }
      >
        <p>Upload a lab report or add a visit first. The summary is built only from your saved records.</p>
      </EmptyState>
    );
  }

  return (
    <>
      <div className="row no-print" style={{ marginBottom: "1rem" }}>
        <button type="button" onClick={() => window.print()} style={{ marginTop: 0 }}>
          <Printer size={18} aria-hidden="true" /> Print or save as PDF
        </button>
        <span className="small muted">Fits on one A4 page. Risk estimates come from your latest analysis on the Dashboard.</span>
      </div>
      <PrintSummary records={records} patientId={patientId} />
    </>
  );
}
