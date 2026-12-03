import { useState } from "react";
import { NotebookPen, Send } from "lucide-react";
import { call } from "../api.js";
import { ErrorBox } from "../ui.jsx";
import { pick, useLang } from "../i18n.jsx";
import { useToast } from "../shell.jsx";

const MAX = 1000;
const T = {
  title: { en: "Doctor's visit notes", hi: "डॉक्टर के विज़िट नोट्स", kn: "ವೈದ್ಯರ ಭೇಟಿ ಟಿಪ್ಪಣಿಗಳು" },
  none: { en: "No notes from a doctor yet.", hi: "अभी डॉक्टर का कोई नोट नहीं है।", kn: "ಇನ್ನೂ ವೈದ್ಯರ ಯಾವುದೇ ಟಿಪ್ಪಣಿ ಇಲ್ಲ." },
  patientHint: {
    en: "Written by a doctor you shared your record with. Notes cannot be changed or deleted, and each one is in your access log.",
    hi: "जिस डॉक्टर के साथ आपने रिकॉर्ड साझा किया, उन्होंने लिखा। नोट बदले या मिटाए नहीं जा सकते, हर नोट आपके एक्सेस लॉग में है।",
    kn: "ನೀವು ದಾಖಲೆ ಹಂಚಿಕೊಂಡ ವೈದ್ಯರು ಬರೆದದ್ದು. ಟಿಪ್ಪಣಿಗಳನ್ನು ಬದಲಿಸಲು ಅಥವಾ ಅಳಿಸಲು ಆಗದು, ಪ್ರತಿಯೊಂದೂ ನಿಮ್ಮ ಪ್ರವೇಶ ದಾಖಲೆಯಲ್ಲಿದೆ.",
  },
};

function author(n) {
  if (n.mine) return "You";
  const parts = [n.doctor_name ? `Dr. ${n.doctor_name}` : "A doctor"];
  if (n.doctor_registration_number) parts.push(`Reg. ${n.doctor_registration_number}`);
  if (n.doctor_hospital) parts.push(n.doctor_hospital);
  return parts.join(" · ");
}

/** Visit notes from get-records. Patient: read only. Doctor with consent (patientId given): read and add. */
export default function DoctorNotes({ notes = [], patientId, onAdded, hideWhenEmpty = false }) {
  const [lang] = useLang();
  const toast = useToast();
  const [text, setText] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState(null);
  const canWrite = !!patientId;
  if (hideWhenEmpty && !canWrite && notes.length === 0) return null;

  async function add(e) {
    e.preventDefault();
    const note = text.trim();
    if (!note) return;
    setBusy(true);
    setError(null);
    try {
      const saved = await call("add-doctor-note", { patient_id: patientId, note });
      onAdded?.({ id: saved.id, created_at: saved.created_at, note, mine: true });
      setText("");
      toast("Note saved. The patient can see it, and it is in their access log.");
    } catch (err) {
      setError(err);
    } finally {
      setBusy(false);
    }
  }

  return (
    <section className="card" aria-labelledby="notes-title">
      <h2 id="notes-title" className="section-title">
        <NotebookPen size={20} aria-hidden="true" /> {canWrite ? "Visit notes" : pick(T.title, lang)} ({notes.length})
      </h2>
      {canWrite ? (
        <form onSubmit={add} className="note-form">
          <label htmlFor="note-text">New note (the patient will see it; notes cannot be edited or deleted later)</label>
          <textarea
            id="note-text"
            rows={3}
            maxLength={MAX}
            value={text}
            onChange={(e) => setText(e.target.value)}
            placeholder="e.g. Continue the BP medicine. Repeat HbA1c after 3 months."
          />
          <div className="row note-actions">
            <span className={`small ${text.length > MAX - 50 ? "warn-text" : "muted"}`}>
              {text.length} / {MAX}
            </span>
            <span className="spacer" />
            <button type="submit" disabled={busy || !text.trim()}>
              <Send size={16} aria-hidden="true" /> {busy ? "Saving…" : "Save note"}
            </button>
          </div>
          <ErrorBox error={error} />
        </form>
      ) : (
        <p className="small muted">{pick(T.patientHint, lang)}</p>
      )}
      {notes.length === 0 ? (
        <p className="muted">{canWrite ? "No notes yet for this patient." : pick(T.none, lang)}</p>
      ) : (
        <ol className="notes">
          {notes.map((n) => (
            <li key={n.id} className="note">
              <p className="note-meta small muted">
                <strong>{author(n)}</strong> · {new Date(n.created_at).toLocaleString()}
              </p>
              <p className="note-text">{n.note}</p>
            </li>
          ))}
        </ol>
      )}
    </section>
  );
}
