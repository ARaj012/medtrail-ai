import { useState } from "react";
import { AlertOctagon, Download, FileDown, Trash2 } from "lucide-react";
import { call, supabase } from "../api.js";
import { ErrorBox } from "../ui.jsx";
import { pick, useLang } from "../i18n.jsx";

const T = {
  dlTitle: { en: "Download my data", hi: "मेरा डेटा डाउनलोड करें", kn: "ನನ್ನ ಡೇಟಾ ಡೌನ್‌ಲೋಡ್ ಮಾಡಿ" },
  dlText: {
    en: "One file (JSON) with everything MedTrail keeps about you, and links to your uploaded files. The links work for 1 hour.",
    hi: "MedTrail में आपके बारे में रखी हर जानकारी की एक फ़ाइल (JSON), और आपकी अपलोड की गई फ़ाइलों के लिंक। लिंक 1 घंटे तक चलते हैं।",
    kn: "MedTrail ನಿಮ್ಮ ಬಗ್ಗೆ ಇಟ್ಟಿರುವ ಎಲ್ಲದರ ಒಂದು ಫೈಲ್ (JSON), ಮತ್ತು ನಿಮ್ಮ ಅಪ್‌ಲೋಡ್ ಫೈಲ್‌ಗಳ ಲಿಂಕ್‌ಗಳು. ಲಿಂಕ್‌ಗಳು 1 ಗಂಟೆ ಕೆಲಸ ಮಾಡುತ್ತವೆ.",
  },
  dlBtn: { en: "Download my data", hi: "डेटा डाउनलोड करें", kn: "ಡೇಟಾ ಡೌನ್‌ಲೋಡ್" },
  files: { en: "Your uploaded files (links work for 1 hour)", hi: "आपकी अपलोड की गई फ़ाइलें (लिंक 1 घंटे तक)", kn: "ನಿಮ್ಮ ಅಪ್‌ಲೋಡ್ ಫೈಲ್‌ಗಳು (ಲಿಂಕ್ 1 ಗಂಟೆ)" },
  delTitle: { en: "Delete my account and all my data", hi: "मेरा खाता और सारा डेटा मिटाएँ", kn: "ನನ್ನ ಖಾತೆ ಮತ್ತು ಎಲ್ಲಾ ಡೇಟಾ ಅಳಿಸಿ" },
  delText: {
    en: "This removes your login, your records, reports, photos, notes, follow-ups and your access log. It cannot be undone: download your data first if you want a copy.",
    hi: "इससे आपका लॉगिन, रिकॉर्ड, रिपोर्ट, फ़ोटो, नोट्स, फ़ॉलो-अप और एक्सेस लॉग मिट जाएँगे। यह वापस नहीं होगा: कॉपी चाहिए तो पहले डेटा डाउनलोड करें।",
    kn: "ಇದು ನಿಮ್ಮ ಲಾಗಿನ್, ದಾಖಲೆಗಳು, ವರದಿಗಳು, ಫೋಟೋಗಳು, ಟಿಪ್ಪಣಿಗಳು, ಮರುಭೇಟಿಗಳು ಮತ್ತು ಪ್ರವೇಶ ದಾಖಲೆಯನ್ನು ಅಳಿಸುತ್ತದೆ. ಹಿಂತಿರುಗಿಸಲು ಆಗದು: ಪ್ರತಿ ಬೇಕಿದ್ದರೆ ಮೊದಲು ಡೌನ್‌ಲೋಡ್ ಮಾಡಿ.",
  },
  typeIt: { en: "Type DELETE to confirm", hi: "पुष्टि के लिए DELETE लिखें", kn: "ಖಚಿತಪಡಿಸಲು DELETE ಎಂದು ಬರೆಯಿರಿ" },
  delBtn: { en: "Delete my account forever", hi: "खाता हमेशा के लिए मिटाएँ", kn: "ಖಾತೆಯನ್ನು ಶಾಶ್ವತವಾಗಿ ಅಳಿಸಿ" },
};

const STAYS = {
  patient: [
    "Your doctors' visit lists keep only a count of the visit (no code, no name).",
    "Other people's access logs keep what you did in THEIR record (for example as a family member).",
  ],
  doctor: [
    "Notes you wrote stay in your patients' records, without your name (their record is theirs).",
    "Your patients' access logs keep that a doctor viewed their record.",
  ],
};

/** DPDP Act 2023: right to access (download) and right to erasure (delete) for the logged-in user. */
export default function MyData({ role = "patient" }) {
  const [lang] = useLang();
  const [busy, setBusy] = useState(null);
  const [error, setError] = useState(null);
  const [files, setFiles] = useState(null);
  const [confirm, setConfirm] = useState("");

  async function download() {
    setBusy("export");
    setError(null);
    try {
      const data = await call("my-data", { action: "export" });
      const blob = new Blob([JSON.stringify(data, null, 2)], { type: "application/json" });
      const a = Object.assign(document.createElement("a"), { href: URL.createObjectURL(blob), download: `medtrail-my-data-${data.exported_at.slice(0, 10)}.json` });
      a.click();
      URL.revokeObjectURL(a.href);
      setFiles(data.files ?? []);
    } catch (err) {
      setError(err);
    } finally {
      setBusy(null);
    }
  }

  async function erase(e) {
    e.preventDefault();
    if (confirm !== "DELETE") return;
    if (!window.confirm("Last check: delete your MedTrail account and all your data forever? This cannot be undone.")) return;
    setBusy("delete");
    setError(null);
    try {
      await call("my-data", { action: "delete", confirm: "DELETE" });
      await supabase.auth.signOut();
      window.location.assign("/");
    } catch (err) {
      setError(err);
      setBusy(null);
    }
  }

  return (
    <>
      <section className="card" aria-labelledby="dl-title">
        <h2 id="dl-title" className="section-title">
          <Download size={20} aria-hidden="true" /> {pick(T.dlTitle, lang)}
        </h2>
        <p>{pick(T.dlText, lang)}</p>
        <button type="button" onClick={download} disabled={!!busy}>
          <FileDown size={18} aria-hidden="true" /> {busy === "export" ? "…" : pick(T.dlBtn, lang)}
        </button>
        {files && (
          files.length === 0 ? (
            <p className="small muted">No uploaded files.</p>
          ) : (
            <div>
              <h3 className="small">{pick(T.files, lang)}</h3>
              <ul className="file-links">
                {files.map((f) => (
                  <li key={f.signed_url}>
                    <a href={f.signed_url} target="_blank" rel="noreferrer noopener">
                      {f.name}
                    </a>{" "}
                    <span className="small muted">({f.kind})</span>
                  </li>
                ))}
              </ul>
            </div>
          )
        )}
      </section>

      <section className="card danger-card" aria-labelledby="del-title">
        <h2 id="del-title" className="section-title">
          <AlertOctagon size={20} aria-hidden="true" /> {pick(T.delTitle, lang)}
        </h2>
        <p>{pick(T.delText, lang)}</p>
        <details>
          <summary className="small">What is kept after deleting, and why</summary>
          <ul className="small">
            {STAYS[role].map((s) => (
              <li key={s}>{s}</li>
            ))}
            <li>One line without any name or id, saying that an account was deleted (to count deletions).</li>
          </ul>
        </details>
        <form onSubmit={erase} className="row del-form">
          <div className="grow">
            <label htmlFor="del-confirm">{pick(T.typeIt, lang)}</label>
            <input id="del-confirm" autoComplete="off" value={confirm} onChange={(e) => setConfirm(e.target.value)} placeholder="DELETE" />
          </div>
          <button type="submit" className="danger" disabled={confirm !== "DELETE" || !!busy}>
            <Trash2 size={18} aria-hidden="true" /> {busy === "delete" ? "…" : pick(T.delBtn, lang)}
          </button>
        </form>
      </section>
      <ErrorBox error={error} />
    </>
  );
}
