import { useCallback, useState } from "react";
import { CalendarCheck, Database, FileText, FolderOpen, LayoutDashboard, ListChecks, Printer, QrCode, Search, ShieldCheck, Sparkles, UserRound, Users } from "lucide-react";
import { call } from "../api.js";
import { Disclaimer, ErrorBox } from "../ui.jsx";
import { AppShell, EmptyState, PageHeader, Skeleton } from "../shell.jsx";
import RecordsView from "../shared/RecordsView.jsx";
import RecordTiles from "../shared/RecordTiles.jsx";
import TestChart from "../shared/TestChart.jsx";
import DuplicateCheck from "../shared/DuplicateCheck.jsx";
import PrintSummary from "../shared/PrintSummary.jsx";
import AnalysisView, { SummaryText } from "../shared/AnalysisView.jsx";
import DoctorConsent from "../security/DoctorConsent.jsx";
import NomineePanel from "../security/NomineePanel.jsx";
import DoctorNotes from "../shared/DoctorNotes.jsx";
import AdminDoctors, { useIsAdmin } from "../shared/AdminDoctors.jsx";
import DoctorDashboard from "./DoctorDashboard.jsx";
import DoctorProfile from "./DoctorProfile.jsx";
import ChangesSince from "./ChangesSince.jsx";
import DoctorVisits from "./DoctorVisits.jsx";
import MyData from "../shared/MyData.jsx";
import { DoctorFollowUp, DoctorSymptoms, DoctorUpload } from "./DoctorPatientTools.jsx";

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

const PAGES = {
  home: { label: "Dashboard", icon: LayoutDashboard, title: "Doctor dashboard", desc: "Patients you can open now, how long your access lasts, what is new and what is outside the lab range." },
  find: { label: "Find a patient", icon: QrCode, title: "Find a patient", desc: "Scan the patient's QR code, pick a patient you can open now, or type a patient ID." },
  record: { label: "Patient record", icon: FolderOpen, title: "Patient record", desc: "The open patient's results over time, latest analysis and full history." },
  summary: { label: "Doctor summary", icon: FileText, title: "Doctor summary", desc: "One printable A4 page with the open patient's latest values, history and risk estimates." },
  tests: { label: "Repeat-test check", icon: ListChecks, title: "Repeat-test check", desc: "Before ordering tests, see when the open patient last had each one." },
  visits: { label: "My visits", icon: CalendarCheck, title: "My visits and monthly report", desc: "Every patient you saw, by month: MedTrail visits are added automatically, walk-ins you count yourself. No names, no health data." },
  profile: { label: "My profile", icon: UserRound, title: "My profile and verification", desc: "Your registration details and whether an admin has verified them." },
  admin: { label: "Verify doctors", icon: ShieldCheck, title: "Verify doctors (admin)", desc: "Check doctors' registration details and verify their accounts." },
  mydata: { label: "My data", icon: Database, title: "My data", desc: "Download everything MedTrail keeps about you, or delete your doctor account." },
  contacts: { label: "Contacts", icon: Users, title: "I am an emergency contact", desc: "Approve or deny emergency requests for people who chose you as their contact." },
};
const NEED_PATIENT = "Open a patient's record first";

export default function DoctorApp({ email }) {
  const [page, setPage] = useState("home");
  const isAdmin = useIsAdmin();
  const [input, setInput] = useState("");
  const [patientId, setPatientId] = useState(null);
  const [records, setRecords] = useState(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState(null);

  const open = useCallback(async (id) => {
    setError(null);
    if (!UUID_RE.test(id)) return setError({ message: "A patient ID looks like 1b4e28ba-2fa1-11d2-883f-0016d3cca427." });
    setBusy(true);
    setInput(id);
    try {
      const r = await call("get-records", { patient_id: id });
      setPatientId(id);
      setRecords(r);
      setPage("record");
      window.scrollTo({ top: 0 });
    } catch (err) {
      setError(err);
    } finally {
      setBusy(false);
    }
  }, []);

  const groups = [
    { title: "Patients", items: ["home", "visits", "find", "record", "summary"].map((id) => ({ id, ...PAGES[id], disabled: ["record", "summary"].includes(id) && !records, disabledHint: NEED_PATIENT })) },
    { title: "Tools", items: [{ id: "tests", ...PAGES.tests, disabled: !records, disabledHint: NEED_PATIENT }] },
    { title: "Account and safety", items: [{ id: "profile", ...PAGES.profile }, { id: "contacts", ...PAGES.contacts }, { id: "mydata", ...PAGES.mydata }] },
    ...(isAdmin ? [{ title: "Admin", items: [{ id: "admin", ...PAGES.admin }] }] : []),
  ];
  const meta = PAGES[page];
  const latest = records?.latest_summary;
  const patientBar = records && (
    <p className="callout small">
      <FolderOpen size={16} aria-hidden="true" />
      <span>
        Patient <code>{patientId}</code>. Every view is recorded in the patient's access log.
      </span>
    </p>
  );

  return (
    <AppShell email={email} roleLabel="Doctor" groups={groups} current={page} onNavigate={setPage}>
      <PageHeader
        icon={meta.icon}
        title={meta.title}
        actions={
          page === "record" && records ? (
            <button type="button" className="secondary" onClick={() => setPage("summary")}>
              <Printer size={18} aria-hidden="true" /> Doctor summary
            </button>
          ) : page === "summary" && records ? (
            <button type="button" onClick={() => window.print()}>
              <Printer size={18} aria-hidden="true" /> Print or save as PDF
            </button>
          ) : null
        }
      >
        {meta.desc}
      </PageHeader>

      {page === "contacts" && <NomineePanel />}
      {page === "profile" && <DoctorProfile />}
      {page === "visits" && <DoctorVisits />}
      {page === "mydata" && <MyData role="doctor" />}
      {page === "admin" && isAdmin && <AdminDoctors />}
      {page === "home" && (
        <>
          <DoctorDashboard onOpen={open} goTo={setPage} opening={busy} />
          <ErrorBox error={error} />
        </>
      )}

      {page === "find" && (
        <>
          <DoctorConsent onOpen={open} currentPatient={records ? patientId : null} />
          <section className="card" aria-labelledby="find-title">
            <h2 id="find-title" className="section-title">
              <Search size={20} aria-hidden="true" /> Open by patient ID
            </h2>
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
                <FolderOpen size={18} aria-hidden="true" /> Open record
              </button>
            </form>
            {busy && <Skeleton label="Opening record…" lines={2} />}
            <ErrorBox error={error} />
          </section>
        </>
      )}

      {["record", "summary", "tests"].includes(page) && !records && (
        <EmptyState
          icon={FolderOpen}
          title="No patient open"
          actions={
            <button type="button" onClick={() => setPage("find")}>
              <QrCode size={18} aria-hidden="true" /> Find a patient
            </button>
          }
        >
          <p>Scan the patient's QR code or type their ID first. You need their consent.</p>
        </EmptyState>
      )}

      {page === "record" && records && (
        <>
          {patientBar}
          <RecordTiles records={records} />
          <ChangesSince key={`changes-${patientId}`} records={records} />
          <DoctorNotes
            notes={records.doctor_notes ?? []}
            patientId={patientId}
            onAdded={(n) => setRecords((r) => ({ ...r, doctor_notes: [n, ...(r.doctor_notes ?? [])] }))}
          />
          <DoctorFollowUp patientId={patientId} followUps={records.follow_ups ?? []} onChange={(list) => setRecords((r) => ({ ...r, follow_ups: list }))} />
          <DoctorSymptoms patientId={patientId} entries={records.symptom_entries ?? []} />
          <DoctorUpload patientId={patientId} onDone={() => open(patientId)} />
          {(records.test_results ?? []).length > 0 && <TestChart key={patientId} testResults={records.test_results} reports={records.reports} />}
          {latest?.analysis ? (
            <section className="card" aria-labelledby="doc-an">
              <h2 id="doc-an" className="section-title">
                <Sparkles size={20} aria-hidden="true" /> Latest analysis ({latest.created_at?.slice(0, 10)})
              </h2>
              <AnalysisView analysis={latest.analysis} sourceIds={latest.source_report_ids} />
              <SummaryText title="Doctor summary" text={latest.doctor_summary} grounding={latest.grounding_status} lang="en" />
            </section>
          ) : (
            <section className="card">
              <h2 className="section-title">
                <Sparkles size={20} aria-hidden="true" /> Latest analysis
              </h2>
              <p className="muted">The patient has not run an analysis yet.</p>
              <Disclaimer />
            </section>
          )}
          <RecordsView records={records} />
        </>
      )}

      {page === "summary" && records && <PrintSummary records={records} patientId={patientId} />}

      {page === "tests" && records && (
        <>
          {patientBar}
          <DuplicateCheck key={patientId} patientId={patientId} />
        </>
      )}
    </AppShell>
  );
}
