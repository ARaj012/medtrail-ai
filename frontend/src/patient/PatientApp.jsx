import { useState } from "react";
import Dashboard from "./Dashboard.jsx";
import ProfileForm from "./ProfileForm.jsx";
import UploadReport from "./UploadReport.jsx";
import VisitForm from "./VisitForm.jsx";
import DuplicateCheck from "../shared/DuplicateCheck.jsx";
import ShareAccess from "../security/ShareAccess.jsx";
import Emergency from "../security/Emergency.jsx";
import AuditLog from "../security/AuditLog.jsx";
import NomineePanel from "../security/NomineePanel.jsx";

const TABS = [
  ["dashboard", "Dashboard"],
  ["profile", "My profile"],
  ["upload", "Upload report"],
  ["visit", "Add a visit"],
  ["duplicates", "Repeat-test check"],
  ["share", "Share with doctor"],
  ["emergency", "Emergency access"],
  ["log", "Access log"],
  ["nominee", "Emergency contact"],
];

export default function PatientApp() {
  const [tab, setTab] = useState("dashboard");
  return (
    <>
      <nav className="tabs" aria-label="Patient sections">
        {TABS.map(([id, label]) => (
          <button
            key={id}
            type="button"
            className={tab === id ? "tab active" : "tab"}
            aria-current={tab === id ? "page" : undefined}
            onClick={() => setTab(id)}
          >
            {label}
          </button>
        ))}
      </nav>
      {tab === "dashboard" && <Dashboard goTo={setTab} />}
      {tab === "profile" && <ProfileForm />}
      {tab === "upload" && <UploadReport onDone={() => setTab("dashboard")} />}
      {tab === "visit" && <VisitForm onDone={() => setTab("dashboard")} />}
      {tab === "duplicates" && <DuplicateCheck />}
      {tab === "share" && <ShareAccess />}
      {tab === "emergency" && <Emergency />}
      {tab === "log" && <AuditLog />}
      {tab === "nominee" && <NomineePanel />}
    </>
  );
}
