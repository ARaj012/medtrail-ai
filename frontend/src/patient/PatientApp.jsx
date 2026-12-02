import { useState } from "react";
import {
  BookOpen, CreditCard, FileText, LayoutDashboard, ListChecks, ScrollText, Share2, Siren, Stethoscope, Upload, UserRound, Users,
} from "lucide-react";
import { AppShell, PageHeader } from "../shell.jsx";
import Dashboard from "./Dashboard.jsx";
import ProfileForm from "./ProfileForm.jsx";
import UploadReport from "./UploadReport.jsx";
import VisitForm from "./VisitForm.jsx";
import EmergencyCard from "./EmergencyCard.jsx";
import DoctorSummaryPage from "./DoctorSummaryPage.jsx";
import HealthGuidesPage from "./HealthGuides.jsx";
import DuplicateCheck from "../shared/DuplicateCheck.jsx";
import ShareAccess from "../security/ShareAccess.jsx";
import Emergency from "../security/Emergency.jsx";
import AuditLog from "../security/AuditLog.jsx";
import NomineePanel from "../security/NomineePanel.jsx";

// Every page: menu label, icon, page title and ONE sentence that says what the page is for.
export const PAGES = {
  dashboard: { label: "Dashboard", icon: LayoutDashboard, title: "My health dashboard", desc: "Your test results over time, risk estimates and the latest summary, all in one place." },
  upload: { label: "Upload", icon: Upload, title: "Upload a lab report", desc: "Add a PDF or photo of a lab report, check the values we read, then save them." },
  visit: { label: "Visits", icon: Stethoscope, title: "Add a doctor's visit", desc: "Type in conditions, medicines, allergies and blood pressure from a visit." },
  profile: { label: "Profile", icon: UserRound, title: "My health profile", desc: "Age, sex, height, weight, blood pressure and blood group, used by the risk estimates." },
  share: { label: "Share with doctor", icon: Share2, title: "Share with a doctor", desc: "Make a one-time QR code so a doctor can open your record for 24 hours." },
  emergency: { label: "Emergency", icon: Siren, title: "Emergency access", desc: "Choose whether a doctor may ask for access in an emergency, and who approves it." },
  contacts: { label: "Contacts", icon: Users, title: "I am an emergency contact", desc: "Approve or deny emergency requests for people who chose you as their contact." },
  log: { label: "Access log", icon: ScrollText, title: "Access log", desc: "See who opened your record and every change to who has access." },
  duplicates: { label: "Repeat-test check", icon: ListChecks, title: "Repeat-test check", desc: "Before new tests, see when each one was last done." },
  card: { label: "Emergency card", icon: CreditCard, title: "Emergency health card", desc: "A wallet-size card with your blood group, allergies, conditions and medicines to print." },
  guides: { label: "Health guides", icon: BookOpen, title: "Health guides", desc: "Food and habit tips that may help with the conditions in your records, with their sources." },
  summary: { label: "Doctor summary", icon: FileText, title: "Doctor summary", desc: "One printable A4 page with your latest values, history and risk estimates for a doctor." },
};

const GROUPS = [
  { title: "My health", ids: ["dashboard", "upload", "visit", "profile"] },
  { title: "Sharing and safety", ids: ["share", "emergency", "contacts", "log"] },
  { title: "Tools", ids: ["guides", "duplicates", "card", "summary"] },
].map((g) => ({ title: g.title, items: g.ids.map((id) => ({ id, ...PAGES[id] })) }));

export default function PatientApp({ email, userId }) {
  // `analyze` = run the analysis as soon as the dashboard has loaded (after demo data was added)
  const [nav, setNav] = useState({ page: "dashboard", analyze: false });
  const page = nav.page;
  const goTo = (p, opts = {}) => setNav({ page: p, analyze: !!opts.analyze });
  const meta = PAGES[page];

  return (
    <AppShell email={email} roleLabel="Patient" groups={GROUPS} current={page} onNavigate={(p) => goTo(p)}>
      <PageHeader icon={meta.icon} title={meta.title}>
        {meta.desc}
      </PageHeader>
      {page === "dashboard" && <Dashboard key={nav.analyze ? "a" : "d"} goTo={goTo} userId={userId} autoAnalyze={nav.analyze} />}
      {page === "profile" && <ProfileForm onDemoLoaded={() => goTo("dashboard", { analyze: true })} />}
      {page === "upload" && <UploadReport onDone={() => goTo("dashboard")} />}
      {page === "visit" && <VisitForm onDone={() => goTo("dashboard")} />}
      {page === "duplicates" && <DuplicateCheck />}
      {page === "share" && <ShareAccess />}
      {page === "emergency" && <Emergency />}
      {page === "log" && <AuditLog />}
      {page === "contacts" && <NomineePanel />}
      {page === "card" && <EmergencyCard userId={userId} goTo={goTo} />}
      {page === "summary" && <DoctorSummaryPage goTo={goTo} />}
      {page === "guides" && <HealthGuidesPage goTo={goTo} />}
    </AppShell>
  );
}
