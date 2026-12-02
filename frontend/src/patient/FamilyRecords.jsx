import { useCallback, useEffect, useState } from "react";
import { ArrowLeft, HeartHandshake, Upload } from "lucide-react";
import { call } from "../api.js";
import { ErrorBox } from "../ui.jsx";
import { Skeleton } from "../shell.jsx";
import { pick, useLang } from "../i18n.jsx";
import RecordsView from "../shared/RecordsView.jsx";
import RecordTiles from "../shared/RecordTiles.jsx";
import TestChart from "../shared/TestChart.jsx";
import HealthGlance from "./HealthGlance.jsx";
import UploadReport from "./UploadReport.jsx";
import { DoctorQuestions } from "./DoctorQuestions.jsx";

const T = {
  en: { viewing: (l) => `You are looking at ${l}'s records (family access).`, back: "Back to Family", upload: (l) => `Upload a report for ${l}`, records: "Records", questions: "Questions for the doctor", logged: "Each view is shown in their Access log." },
  hi: { viewing: (l) => `आप ${l} के रिकॉर्ड देख रहे हैं (परिवार की पहुंच)।`, back: "Family पर वापस", upload: (l) => `${l} के लिए रिपोर्ट अपलोड करें`, records: "रिकॉर्ड", questions: "डॉक्टर से सवाल", logged: "हर बार देखना उनके एक्सेस लॉग में दिखता है।" },
  kn: { viewing: (l) => `ನೀವು ${l} ಅವರ ದಾಖಲೆಗಳನ್ನು ನೋಡುತ್ತಿದ್ದೀರಿ (ಕುಟುಂಬದ ಪ್ರವೇಶ).`, back: "Family ಗೆ ಹಿಂತಿರುಗಿ", upload: (l) => `${l} ಅವರಿಗಾಗಿ ವರದಿ ಅಪ್‌ಲೋಡ್ ಮಾಡಿ`, records: "ದಾಖಲೆಗಳು", questions: "ವೈದ್ಯರಿಗೆ ಪ್ರಶ್ನೆಗಳು", logged: "ಪ್ರತಿ ವೀಕ್ಷಣೆ ಅವರ ಪ್ರವೇಶ ದಾಖಲೆಯಲ್ಲಿ ಕಾಣುತ್ತದೆ." },
};

/** A parent's records seen by a family member (get-records with patient_id; checked and logged by the server). */
export default function FamilyRecords({ who, onBack }) {
  const [lang] = useLang();
  const t = T[lang] ?? T.en;
  const [records, setRecords] = useState(null);
  const [error, setError] = useState(null);
  const [tab, setTab] = useState("records"); // records | questions | upload

  const load = useCallback(async () => {
    setError(null);
    try {
      setRecords(await call("get-records", { patient_id: who.patientId }));
    } catch (e) {
      setError(e);
    }
  }, [who.patientId]);
  useEffect(() => {
    load();
  }, [load]);

  const banner = (
    <div className="family-banner" role="status">
      <HeartHandshake size={20} aria-hidden="true" />
      <p style={{ margin: 0 }}>
        <strong>{t.viewing(who.label)}</strong> <span className="small">{t.logged}</span>
      </p>
      <button type="button" className="secondary small-btn" onClick={onBack}>
        <ArrowLeft size={16} aria-hidden="true" /> {t.back}
      </button>
    </div>
  );

  if (!records) {
    return (
      <>
        {banner}
        {error ? <ErrorBox error={error} onRetry={load} /> : <Skeleton label="Loading…" tiles={6} lines={3} />}
      </>
    );
  }

  return (
    <div lang={lang}>
      {banner}
      <div className="segmented" role="tablist" aria-label="Family view" style={{ marginBottom: "0.75rem" }}>
        <button type="button" role="tab" aria-selected={tab === "records"} aria-pressed={tab === "records"} onClick={() => setTab("records")}>
          {t.records}
        </button>
        <button type="button" role="tab" aria-selected={tab === "questions"} aria-pressed={tab === "questions"} onClick={() => setTab("questions")}>
          {t.questions}
        </button>
        {who.canUpload && (
          <button type="button" role="tab" aria-selected={tab === "upload"} aria-pressed={tab === "upload"} onClick={() => setTab("upload")}>
            <Upload size={16} aria-hidden="true" /> {pick({ en: "Upload", hi: "अपलोड", kn: "ಅಪ್‌ಲೋಡ್" }, lang)}
          </button>
        )}
      </div>
      {tab === "records" && (
        <>
          {records.reports.length > 0 && <HealthGlance records={records} analysis={records.latest_summary?.analysis} summaryText={records.latest_summary?.patient_summary} summaryLang={records.latest_summary?.language} canAnalyse={false} />}
          <RecordTiles records={records} />
          {(records.test_results ?? []).length > 0 && <TestChart testResults={records.test_results} reports={records.reports} />}
          <RecordsView records={records} />
        </>
      )}
      {tab === "questions" && <DoctorQuestions records={records} />}
      {tab === "upload" && who.canUpload && (
        <>
          <h2>{t.upload(who.label)}</h2>
          <UploadReport
            patientId={who.patientId}
            forLabel={who.label}
            onDone={() => {
              setRecords(null);
              setTab("records");
              load();
            }}
          />
        </>
      )}
    </div>
  );
}
