import { useState } from "react";
import {
  BookOpen, CreditCard, FileText, HeartHandshake, LayoutDashboard, ListChecks, MessageCircleQuestion, ScrollText, Share2, Siren,
  CalendarClock, Database, ShieldCheck, Stethoscope, Thermometer, Upload, UserRound, Users,
} from "lucide-react";
import { AppShell, PageHeader } from "../shell.jsx";
import { pick, useLang } from "../i18n.jsx";
import Dashboard from "./Dashboard.jsx";
import ProfileForm from "./ProfileForm.jsx";
import UploadReport from "./UploadReport.jsx";
import VisitForm from "./VisitForm.jsx";
import EmergencyCard from "./EmergencyCard.jsx";
import DoctorSummaryPage from "./DoctorSummaryPage.jsx";
import HealthGuidesPage from "./HealthGuides.jsx";
import DoctorQuestionsPage from "./DoctorQuestions.jsx";
import FamilyPage from "./Family.jsx";
import FamilyRecords from "./FamilyRecords.jsx";
import DuplicateCheck from "../shared/DuplicateCheck.jsx";
import ShareAccess from "../security/ShareAccess.jsx";
import Emergency from "../security/Emergency.jsx";
import AuditLog from "../security/AuditLog.jsx";
import NomineePanel from "../security/NomineePanel.jsx";
import AdminDoctors, { useIsAdmin } from "../shared/AdminDoctors.jsx";
import Symptoms from "./Symptoms.jsx";
import FollowUps from "./FollowUps.jsx";
import MyData from "../shared/MyData.jsx";

// Every page: menu label, icon, page title and ONE sentence that says what the page is for (en / hi / kn).
export const PAGES = {
  dashboard: {
    icon: LayoutDashboard,
    label: { en: "Dashboard", hi: "डैशबोर्ड", kn: "ಡ್ಯಾಶ್‌ಬೋರ್ಡ್" },
    title: { en: "My health dashboard", hi: "मेरा हेल्थ डैशबोर्ड", kn: "ನನ್ನ ಆರೋಗ್ಯ ಡ್ಯಾಶ್‌ಬೋರ್ಡ್" },
    desc: { en: "Your test results over time, risk estimates and the latest summary, all in one place.", hi: "समय के साथ आपकी जांचें, जोखिम अनुमान और ताज़ा सारांश, सब एक जगह।", kn: "ಕಾಲಕ್ರಮದಲ್ಲಿ ನಿಮ್ಮ ಪರೀಕ್ಷೆಗಳು, ಅಪಾಯದ ಅಂದಾಜು ಮತ್ತು ಇತ್ತೀಚಿನ ಸಾರಾಂಶ, ಎಲ್ಲವೂ ಒಂದೇ ಕಡೆ." },
  },
  symptoms: {
    icon: Thermometer,
    label: { en: "Symptoms", hi: "तकलीफ़", kn: "ಲಕ್ಷಣಗಳು" },
    title: { en: "What is bothering you today?", hi: "आज क्या तकलीफ़ है?", kn: "ಇಂದು ಏನು ತೊಂದರೆ?" },
    desc: { en: "Write down a fever, pain or injury: see warning signs, self-care steps and keep a diary for your doctor.", hi: "बुखार, दर्द या चोट लिखें: खतरे के संकेत, घरेलू देखभाल देखें और डॉक्टर के लिए डायरी रखें।", kn: "ಜ್ವರ, ನೋವು ಅಥವಾ ಗಾಯ ಬರೆಯಿರಿ: ಅಪಾಯದ ಚಿಹ್ನೆ, ಮನೆ ಆರೈಕೆ ನೋಡಿ, ವೈದ್ಯರಿಗಾಗಿ ದಿನಚರಿ ಇಡಿ." },
  },
  followups: {
    icon: CalendarClock,
    label: { en: "Follow-ups", hi: "फ़ॉलो-अप", kn: "ಮರುಭೇಟಿ" },
    title: { en: "Follow-up visits", hi: "फ़ॉलो-अप विज़िट", kn: "ಮರುಭೇಟಿಗಳು" },
    desc: { en: "When your doctor wants to see you again: countdown, email reminders and a calendar file.", hi: "डॉक्टर कब दोबारा देखना चाहते हैं: उलटी गिनती, ईमेल रिमाइंडर और कैलेंडर फ़ाइल।", kn: "ವೈದ್ಯರು ಮತ್ತೆ ಯಾವಾಗ ನೋಡಬೇಕು: ಕೌಂಟ್‌ಡೌನ್, ಇಮೇಲ್ ಜ್ಞಾಪನೆ ಮತ್ತು ಕ್ಯಾಲೆಂಡರ್ ಫೈಲ್." },
  },
  upload: {
    icon: Upload,
    label: { en: "Upload", hi: "अपलोड", kn: "ಅಪ್‌ಲೋಡ್" },
    title: { en: "Upload a lab report", hi: "लैब रिपोर्ट अपलोड करें", kn: "ಲ್ಯಾಬ್ ವರದಿ ಅಪ್‌ಲೋಡ್ ಮಾಡಿ" },
    desc: { en: "Add a PDF or photo of a lab report, check the values we read, then save them.", hi: "लैब रिपोर्ट का PDF या फ़ोटो जोड़ें, पढ़े गए मान जांचें, फिर सहेजें।", kn: "ಲ್ಯಾಬ್ ವರದಿಯ PDF ಅಥವಾ ಫೋಟೋ ಸೇರಿಸಿ, ಓದಿದ ಮೌಲ್ಯಗಳನ್ನು ಪರಿಶೀಲಿಸಿ, ನಂತರ ಉಳಿಸಿ." },
  },
  visit: {
    icon: Stethoscope,
    label: { en: "Visits", hi: "डॉक्टर विज़िट", kn: "ವೈದ್ಯರ ಭೇಟಿ" },
    title: { en: "Add a doctor's visit", hi: "डॉक्टर की विज़िट जोड़ें", kn: "ವೈದ್ಯರ ಭೇಟಿ ಸೇರಿಸಿ" },
    desc: { en: "Type in conditions, medicines, allergies and blood pressure from a visit.", hi: "विज़िट की बीमारियाँ, दवाएँ, एलर्जी और BP लिखें।", kn: "ಭೇಟಿಯ ಕಾಯಿಲೆಗಳು, ಔಷಧಿಗಳು, ಅಲರ್ಜಿಗಳು ಮತ್ತು ಬಿಪಿ ಬರೆಯಿರಿ." },
  },
  profile: {
    icon: UserRound,
    label: { en: "Profile", hi: "प्रोफ़ाइल", kn: "ಪ್ರೊಫೈಲ್" },
    title: { en: "My health profile", hi: "मेरी हेल्थ प्रोफ़ाइल", kn: "ನನ್ನ ಆರೋಗ್ಯ ಪ್ರೊಫೈಲ್" },
    desc: { en: "Age, sex, height, weight, blood pressure and blood group, used by the risk estimates.", hi: "उम्र, लिंग, लंबाई, वज़न, BP और ब्लड ग्रुप, जोखिम अनुमान के लिए।", kn: "ವಯಸ್ಸು, ಲಿಂಗ, ಎತ್ತರ, ತೂಕ, ಬಿಪಿ ಮತ್ತು ರಕ್ತದ ಗುಂಪು, ಅಪಾಯದ ಅಂದಾಜಿಗಾಗಿ." },
  },
  family: {
    icon: HeartHandshake,
    label: { en: "Family", hi: "परिवार", kn: "ಕುಟುಂಬ" },
    title: { en: "Family access", hi: "परिवार की पहुंच", kn: "ಕುಟುಂಬದ ಪ್ರವೇಶ" },
    desc: { en: "Let your son or daughter see (and if you allow, upload) your records, or help with a parent's records.", hi: "बेटे या बेटी को अपने रिकॉर्ड देखने (और अनुमति दें तो अपलोड करने) दें, या माता-पिता के रिकॉर्ड में मदद करें।", kn: "ಮಗ ಅಥವಾ ಮಗಳಿಗೆ ನಿಮ್ಮ ದಾಖಲೆಗಳನ್ನು ನೋಡಲು (ಅನುಮತಿಸಿದರೆ ಅಪ್‌ಲೋಡ್ ಮಾಡಲು) ಬಿಡಿ, ಅಥವಾ ತಂದೆ-ತಾಯಿಯ ದಾಖಲೆಗಳಿಗೆ ಸಹಾಯ ಮಾಡಿ." },
  },
  share: {
    icon: Share2,
    label: { en: "Share with doctor", hi: "डॉक्टर से साझा करें", kn: "ವೈದ್ಯರೊಂದಿಗೆ ಹಂಚಿ" },
    title: { en: "Share with a doctor", hi: "डॉक्टर से साझा करें", kn: "ವೈದ್ಯರೊಂದಿಗೆ ಹಂಚಿಕೊಳ್ಳಿ" },
    desc: { en: "Make a one-time QR code so a doctor can open your record for 24 hours.", hi: "एक बार का QR कोड बनाएं ताकि डॉक्टर 24 घंटे आपका रिकॉर्ड देख सकें।", kn: "ವೈದ್ಯರು 24 ಗಂಟೆ ನಿಮ್ಮ ದಾಖಲೆ ತೆರೆಯಲು ಒಂದು ಬಾರಿಯ QR ಕೋಡ್ ಮಾಡಿ." },
  },
  emergency: {
    icon: Siren,
    label: { en: "Emergency", hi: "इमरजेंसी", kn: "ತುರ್ತು" },
    title: { en: "Emergency access", hi: "इमरजेंसी पहुंच", kn: "ತುರ್ತು ಪ್ರವೇಶ" },
    desc: { en: "Choose whether a doctor may ask for access in an emergency, and who approves it.", hi: "चुनें कि इमरजेंसी में डॉक्टर पहुंच मांग सकें या नहीं, और कौन मंज़ूरी दे।", kn: "ತುರ್ತು ಸಂದರ್ಭದಲ್ಲಿ ವೈದ್ಯರು ಪ್ರವೇಶ ಕೇಳಬಹುದೇ, ಯಾರು ಅನುಮೋದಿಸುತ್ತಾರೆ ಎಂದು ಆರಿಸಿ." },
  },
  contacts: {
    icon: Users,
    label: { en: "Contacts", hi: "संपर्क", kn: "ಸಂಪರ್ಕಗಳು" },
    title: { en: "I am an emergency contact", hi: "मैं इमरजेंसी संपर्क हूँ", kn: "ನಾನು ತುರ್ತು ಸಂಪರ್ಕ" },
    desc: { en: "Approve or deny emergency requests for people who chose you as their contact.", hi: "जिन्होंने आपको संपर्क चुना है, उनके इमरजेंसी अनुरोध मंज़ूर या नामंज़ूर करें।", kn: "ನಿಮ್ಮನ್ನು ಸಂಪರ್ಕವಾಗಿ ಆರಿಸಿದವರ ತುರ್ತು ವಿನಂತಿಗಳನ್ನು ಒಪ್ಪಿ ಅಥವಾ ನಿರಾಕರಿಸಿ." },
  },
  log: {
    icon: ScrollText,
    label: { en: "Access log", hi: "एक्सेस लॉग", kn: "ಪ್ರವೇಶ ದಾಖಲೆ" },
    title: { en: "Access log", hi: "एक्सेस लॉग", kn: "ಪ್ರವೇಶ ದಾಖಲೆ" },
    desc: { en: "See who opened your record and every change to who has access.", hi: "किसने आपका रिकॉर्ड खोला और पहुंच में हर बदलाव देखें।", kn: "ನಿಮ್ಮ ದಾಖಲೆ ಯಾರು ತೆರೆದರು ಮತ್ತು ಪ್ರವೇಶದಲ್ಲಿನ ಪ್ರತಿ ಬದಲಾವಣೆ ನೋಡಿ." },
  },
  questions: {
    icon: MessageCircleQuestion,
    label: { en: "Questions & reminders", hi: "सवाल और याद", kn: "ಪ್ರಶ್ನೆಗಳು ಮತ್ತು ಜ್ಞಾಪನೆ" },
    title: { en: "Questions for my doctor", hi: "डॉक्टर से पूछने के सवाल", kn: "ನನ್ನ ವೈದ್ಯರಿಗೆ ಪ್ರಶ್ನೆಗಳು" },
    desc: { en: "When each test was last done, and questions to take to your next visit, picked from your records.", hi: "हर जांच आख़िरी बार कब हुई, और अगली विज़िट के लिए सवाल, आपके रिकॉर्ड से।", kn: "ಪ್ರತಿ ಪರೀಕ್ಷೆ ಕೊನೆಯದಾಗಿ ಯಾವಾಗ ಆಯಿತು, ಮತ್ತು ಮುಂದಿನ ಭೇಟಿಗೆ ಪ್ರಶ್ನೆಗಳು, ನಿಮ್ಮ ದಾಖಲೆಗಳಿಂದ." },
  },
  duplicates: {
    icon: ListChecks,
    label: { en: "Repeat-test check", hi: "दोबारा जांच चेक", kn: "ಪುನರಾವರ್ತಿತ ಪರೀಕ್ಷೆ ಪರಿಶೀಲನೆ" },
    title: { en: "Repeat-test check", hi: "दोबारा जांच चेक", kn: "ಪುನರಾವರ್ತಿತ ಪರೀಕ್ಷೆ ಪರಿಶೀಲನೆ" },
    desc: { en: "Before new tests, see when each one was last done.", hi: "नई जांच से पहले देखें कि हर जांच आख़िरी बार कब हुई।", kn: "ಹೊಸ ಪರೀಕ್ಷೆಗಳ ಮೊದಲು ಪ್ರತಿಯೊಂದು ಕೊನೆಯದಾಗಿ ಯಾವಾಗ ಆಯಿತು ಎಂದು ನೋಡಿ." },
  },
  card: {
    icon: CreditCard,
    label: { en: "Emergency card", hi: "इमरजेंसी कार्ड", kn: "ತುರ್ತು ಕಾರ್ಡ್" },
    title: { en: "Emergency health card", hi: "इमरजेंसी हेल्थ कार्ड", kn: "ತುರ್ತು ಆರೋಗ್ಯ ಕಾರ್ಡ್" },
    desc: { en: "A wallet-size card with your blood group, allergies, conditions and medicines to print.", hi: "ब्लड ग्रुप, एलर्जी, बीमारियाँ और दवाओं वाला बटुए के आकार का कार्ड, प्रिंट के लिए।", kn: "ರಕ್ತದ ಗುಂಪು, ಅಲರ್ಜಿ, ಕಾಯಿಲೆಗಳು ಮತ್ತು ಔಷಧಿಗಳಿರುವ ಪರ್ಸ್ ಗಾತ್ರದ ಕಾರ್ಡ್, ಮುದ್ರಿಸಲು." },
  },
  guides: {
    icon: BookOpen,
    label: { en: "Health guides", hi: "हेल्थ गाइड", kn: "ಆರೋಗ್ಯ ಮಾರ್ಗದರ್ಶಿ" },
    title: { en: "Health guides", hi: "हेल्थ गाइड", kn: "ಆರೋಗ್ಯ ಮಾರ್ಗದರ್ಶಿಗಳು" },
    desc: { en: "Food and habit tips that may help with the conditions in your records, with their sources.", hi: "आपके रिकॉर्ड की बीमारियों में मदद कर सकने वाले खाने और आदतों के सुझाव, स्रोतों के साथ।", kn: "ನಿಮ್ಮ ದಾಖಲೆಗಳ ಕಾಯಿಲೆಗಳಿಗೆ ಸಹಾಯ ಮಾಡಬಹುದಾದ ಆಹಾರ ಮತ್ತು ಅಭ್ಯಾಸ ಸಲಹೆಗಳು, ಮೂಲಗಳೊಂದಿಗೆ." },
  },
  mydata: {
    icon: Database,
    label: { en: "My data", hi: "मेरा डेटा", kn: "ನನ್ನ ಡೇಟಾ" },
    title: { en: "My data", hi: "मेरा डेटा", kn: "ನನ್ನ ಡೇಟಾ" },
    desc: { en: "Download everything MedTrail keeps about you, or delete your account and all your data.", hi: "MedTrail में आपकी सारी जानकारी डाउनलोड करें, या खाता और सारा डेटा मिटाएँ।", kn: "MedTrail ನಿಮ್ಮ ಬಗ್ಗೆ ಇಟ್ಟಿರುವುದನ್ನು ಡೌನ್‌ಲೋಡ್ ಮಾಡಿ, ಅಥವಾ ಖಾತೆ ಮತ್ತು ಎಲ್ಲಾ ಡೇಟಾ ಅಳಿಸಿ." },
  },
  admin: {
    icon: ShieldCheck,
    label: { en: "Verify doctors", hi: "डॉक्टर सत्यापन", kn: "ವೈದ್ಯರ ಪರಿಶೀಲನೆ" },
    title: { en: "Verify doctors (admin)", hi: "डॉक्टर सत्यापन (एडमिन)", kn: "ವೈದ್ಯರ ಪರಿಶೀಲನೆ (ಅಡ್ಮಿನ್)" },
    desc: { en: "Check doctors' registration details and verify their accounts.", hi: "डॉक्टरों का रजिस्ट्रेशन जांचें और उनके खाते सत्यापित करें।", kn: "ವೈದ್ಯರ ನೋಂದಣಿ ವಿವರ ಪರಿಶೀಲಿಸಿ ಮತ್ತು ಖಾತೆಗಳನ್ನು ದೃಢೀಕರಿಸಿ." },
  },
  summary: {
    icon: FileText,
    label: { en: "Doctor summary", hi: "डॉक्टर सारांश", kn: "ವೈದ್ಯರ ಸಾರಾಂಶ" },
    title: { en: "Doctor summary", hi: "डॉक्टर सारांश", kn: "ವೈದ್ಯರ ಸಾರಾಂಶ" },
    desc: { en: "One printable A4 page with your latest values, history and risk estimates for a doctor.", hi: "डॉक्टर के लिए आपके ताज़ा मान, इतिहास और जोखिम अनुमान वाला एक A4 पेज।", kn: "ವೈದ್ಯರಿಗಾಗಿ ನಿಮ್ಮ ಇತ್ತೀಚಿನ ಮೌಲ್ಯಗಳು, ಇತಿಹಾಸ ಮತ್ತು ಅಪಾಯದ ಅಂದಾಜಿನ ಒಂದು A4 ಪುಟ." },
  },
};

const GROUPS = [
  { title: { en: "My health", hi: "मेरी सेहत", kn: "ನನ್ನ ಆರೋಗ್ಯ" }, ids: ["dashboard", "symptoms", "followups", "upload", "visit", "profile"] },
  { title: { en: "Family, sharing and safety", hi: "परिवार, साझा और सुरक्षा", kn: "ಕುಟುಂಬ, ಹಂಚಿಕೆ ಮತ್ತು ಸುರಕ್ಷತೆ" }, ids: ["family", "share", "emergency", "contacts", "log", "mydata"] },
  { title: { en: "Tools", hi: "टूल", kn: "ಸಾಧನಗಳು" }, ids: ["questions", "guides", "duplicates", "card", "summary"] },
];

export default function PatientApp({ email, userId }) {
  const [lang] = useLang();
  // `analyze` = run the analysis as soon as the dashboard has loaded (after demo data was added)
  const [nav, setNav] = useState({ page: "dashboard", analyze: false });
  // family mode: the parent whose records are open ({ patientId, label, canUpload }), or null
  const [viewing, setViewing] = useState(null);
  const page = nav.page;
  const goTo = (p, opts = {}) => {
    setViewing(null);
    setNav({ page: p, analyze: !!opts.analyze });
  };
  const isAdmin = useIsAdmin();
  const meta = PAGES[page];
  const groups = [...GROUPS, ...(isAdmin ? [{ title: { en: "Admin", hi: "एडमिन", kn: "ಅಡ್ಮಿನ್" }, ids: ["admin"] }] : [])].map((g) => ({
    title: pick(g.title, lang),
    items: g.ids.map((id) => ({ id, icon: PAGES[id].icon, label: pick(PAGES[id].label, lang) })),
  }));

  return (
    <AppShell email={email} roleLabel={pick({ en: "Patient", hi: "मरीज़", kn: "ರೋಗಿ" }, lang)} groups={groups} current={page} onNavigate={(p) => goTo(p)}>
      <PageHeader icon={meta.icon} title={pick(meta.title, lang)}>
        {pick(meta.desc, lang)}
      </PageHeader>
      {page === "dashboard" && <Dashboard key={nav.analyze ? "a" : "d"} goTo={goTo} userId={userId} autoAnalyze={nav.analyze} />}
      {page === "profile" && <ProfileForm onDemoLoaded={() => goTo("dashboard", { analyze: true })} />}
      {page === "upload" && <UploadReport onDone={() => goTo("dashboard")} />}
      {page === "visit" && <VisitForm onDone={() => goTo("dashboard")} />}
      {page === "family" &&
        (viewing ? (
          <FamilyRecords key={viewing.patientId} who={viewing} onBack={() => setViewing(null)} />
        ) : (
          <FamilyPage onOpen={setViewing} />
        ))}
      {page === "questions" && <DoctorQuestionsPage />}
      {page === "duplicates" && <DuplicateCheck />}
      {page === "share" && <ShareAccess />}
      {page === "emergency" && <Emergency />}
      {page === "log" && <AuditLog />}
      {page === "contacts" && <NomineePanel />}
      {page === "card" && <EmergencyCard userId={userId} goTo={goTo} />}
      {page === "summary" && <DoctorSummaryPage goTo={goTo} />}
      {page === "guides" && <HealthGuidesPage goTo={goTo} />}
      {page === "admin" && isAdmin && <AdminDoctors />}
      {page === "symptoms" && <Symptoms goTo={goTo} />}
      {page === "followups" && <FollowUps />}
      {page === "mydata" && <MyData role="patient" />}
    </AppShell>
  );
}
