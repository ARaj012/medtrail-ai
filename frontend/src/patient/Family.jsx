import { useCallback, useEffect, useState } from "react";
import { HeartHandshake, Info, UserPlus } from "lucide-react";
import { call } from "../api.js";
import { ErrorBox } from "../ui.jsx";
import { Skeleton, useToast } from "../shell.jsx";
import { pick, useLang } from "../i18n.jsx";

// Family mode (manage-family). Two halves on one page:
//   1. "People who can see my records"   (I am the parent): invite, allow upload, remove
//   2. "Records I help with"             (I am the son / daughter): accept, open, leave
// The invited person needs their OWN MedTrail patient account with the invited email.

const T = {
  en: {
    mineTitle: "People who can see my records",
    mineIntro: "Invite a family member, for example your son or daughter. They need their own MedTrail account with this email. After they accept, they can see your records. Tick “may upload” if they may also add reports for you. You can remove them at any time; every view is in your Access log.",
    email: "Their email", mayUpload: "May also upload reports for me", invite: "Invite",
    noneMine: "No family member has access.", waiting: "Waiting for them to accept", active: "Can see your records",
    uploads: "may upload", viewOnly: "view only", allowUpload: "Allow upload", stopUpload: "Stop upload",
    remove: "Remove", withdraw: "Withdraw",
    theirsTitle: "Records I help with",
    theirsIntro: "When a family member invites you, the invitation appears here. You see their records only after you accept.",
    noneTheirs: "No one has invited you yet.", invitedBy: "Invitation from", label: "What do you call them? (e.g. Papa, Mummy, not a full name)",
    accept: "Accept", decline: "Decline", open: "Open records", leave: "Stop helping",
    confirmRemove: (e) => `Remove ${e}? They will no longer see your records.`,
    confirmLeave: (l) => `Stop helping ${l}? You will no longer see their records.`,
    invited: "Invitation saved. Tell them to log in to MedTrail and open the Family page.",
    tellThem: "No email is sent: tell them yourself to log in and open Family.",
  },
  hi: {
    mineTitle: "जो मेरे रिकॉर्ड देख सकते हैं",
    mineIntro: "परिवार के किसी सदस्य को जोड़ें, जैसे बेटा या बेटी। उनका इसी ईमेल से अपना MedTrail अकाउंट होना चाहिए। वे स्वीकार करें, तब वे आपके रिकॉर्ड देख सकेंगे। “रिपोर्ट अपलोड कर सकते हैं” पर टिक करें अगर वे आपके लिए रिपोर्ट भी जोड़ सकें। आप उन्हें कभी भी हटा सकते हैं; हर बार देखना आपके एक्सेस लॉग में दर्ज होता है।",
    email: "उनका ईमेल", mayUpload: "मेरे लिए रिपोर्ट अपलोड भी कर सकते हैं", invite: "न्योता भेजें",
    noneMine: "परिवार के किसी सदस्य के पास पहुंच नहीं है।", waiting: "उनके स्वीकार करने का इंतज़ार", active: "आपके रिकॉर्ड देख सकते हैं",
    uploads: "अपलोड कर सकते हैं", viewOnly: "सिर्फ़ देख सकते हैं", allowUpload: "अपलोड की अनुमति दें", stopUpload: "अपलोड बंद करें",
    remove: "हटाएँ", withdraw: "न्योता वापस लें",
    theirsTitle: "जिनके रिकॉर्ड में मैं मदद करता/करती हूँ",
    theirsIntro: "जब परिवार का कोई सदस्य आपको न्योता देता है, तो वह यहाँ दिखता है। स्वीकार करने के बाद ही आप उनके रिकॉर्ड देख सकते हैं।",
    noneTheirs: "अभी किसी ने आपको न्योता नहीं दिया।", invitedBy: "न्योता भेजने वाले", label: "आप उन्हें क्या कहते हैं? (जैसे पापा, मम्मी, पूरा नाम नहीं)",
    accept: "स्वीकार करें", decline: "मना करें", open: "रिकॉर्ड खोलें", leave: "मदद बंद करें",
    confirmRemove: (e) => `${e} को हटाएँ? वे अब आपके रिकॉर्ड नहीं देख सकेंगे।`,
    confirmLeave: (l) => `${l} की मदद बंद करें? आप अब उनके रिकॉर्ड नहीं देख सकेंगे।`,
    invited: "न्योता सहेजा गया। उन्हें MedTrail में लॉग इन करके Family पेज खोलने को कहें।",
    tellThem: "कोई ईमेल नहीं भेजा जाता: उन्हें खुद बताएं कि लॉग इन करके Family खोलें।",
  },
  kn: {
    mineTitle: "ನನ್ನ ದಾಖಲೆಗಳನ್ನು ನೋಡಬಹುದಾದವರು",
    mineIntro: "ಕುಟುಂಬದ ಸದಸ್ಯರನ್ನು ಆಹ್ವಾನಿಸಿ, ಉದಾಹರಣೆಗೆ ಮಗ ಅಥವಾ ಮಗಳು. ಅವರಿಗೆ ಇದೇ ಇಮೇಲ್‌ನಲ್ಲಿ ಸ್ವಂತ MedTrail ಖಾತೆ ಇರಬೇಕು. ಅವರು ಒಪ್ಪಿದ ನಂತರ ನಿಮ್ಮ ದಾಖಲೆಗಳನ್ನು ನೋಡಬಹುದು. ಅವರು ನಿಮಗಾಗಿ ವರದಿಗಳನ್ನು ಸೇರಿಸಬಹುದಾದರೆ “ಅಪ್‌ಲೋಡ್ ಮಾಡಬಹುದು” ಆಯ್ಕೆಮಾಡಿ. ಯಾವಾಗ ಬೇಕಾದರೂ ಅವರನ್ನು ತೆಗೆದುಹಾಕಬಹುದು; ಪ್ರತಿ ವೀಕ್ಷಣೆ ನಿಮ್ಮ ಪ್ರವೇಶ ದಾಖಲೆಯಲ್ಲಿ ಇರುತ್ತದೆ.",
    email: "ಅವರ ಇಮೇಲ್", mayUpload: "ನನಗಾಗಿ ವರದಿಗಳನ್ನು ಅಪ್‌ಲೋಡ್ ಕೂಡ ಮಾಡಬಹುದು", invite: "ಆಹ್ವಾನಿಸಿ",
    noneMine: "ಯಾವ ಕುಟುಂಬ ಸದಸ್ಯರಿಗೂ ಪ್ರವೇಶ ಇಲ್ಲ.", waiting: "ಅವರು ಒಪ್ಪುವುದಕ್ಕಾಗಿ ಕಾಯುತ್ತಿದೆ", active: "ನಿಮ್ಮ ದಾಖಲೆಗಳನ್ನು ನೋಡಬಹುದು",
    uploads: "ಅಪ್‌ಲೋಡ್ ಮಾಡಬಹುದು", viewOnly: "ನೋಡಲು ಮಾತ್ರ", allowUpload: "ಅಪ್‌ಲೋಡ್ ಅನುಮತಿಸಿ", stopUpload: "ಅಪ್‌ಲೋಡ್ ನಿಲ್ಲಿಸಿ",
    remove: "ತೆಗೆದುಹಾಕಿ", withdraw: "ಆಹ್ವಾನ ಹಿಂಪಡೆಯಿರಿ",
    theirsTitle: "ನಾನು ಸಹಾಯ ಮಾಡುವ ದಾಖಲೆಗಳು",
    theirsIntro: "ಕುಟುಂಬದ ಸದಸ್ಯರು ನಿಮ್ಮನ್ನು ಆಹ್ವಾನಿಸಿದಾಗ ಅದು ಇಲ್ಲಿ ಕಾಣುತ್ತದೆ. ಒಪ್ಪಿದ ನಂತರವೇ ಅವರ ದಾಖಲೆಗಳನ್ನು ನೋಡಬಹುದು.",
    noneTheirs: "ಇನ್ನೂ ಯಾರೂ ನಿಮ್ಮನ್ನು ಆಹ್ವಾನಿಸಿಲ್ಲ.", invitedBy: "ಆಹ್ವಾನ ಕಳುಹಿಸಿದವರು", label: "ನೀವು ಅವರನ್ನು ಏನೆಂದು ಕರೆಯುತ್ತೀರಿ? (ಉದಾ: ಅಪ್ಪ, ಅಮ್ಮ, ಪೂರ್ಣ ಹೆಸರಲ್ಲ)",
    accept: "ಒಪ್ಪಿ", decline: "ನಿರಾಕರಿಸಿ", open: "ದಾಖಲೆಗಳನ್ನು ತೆರೆಯಿರಿ", leave: "ಸಹಾಯ ನಿಲ್ಲಿಸಿ",
    confirmRemove: (e) => `${e} ಅವರನ್ನು ತೆಗೆದುಹಾಕಬೇಕೇ? ಅವರು ಇನ್ನು ನಿಮ್ಮ ದಾಖಲೆಗಳನ್ನು ನೋಡಲಾಗುವುದಿಲ್ಲ.`,
    confirmLeave: (l) => `${l} ಅವರಿಗೆ ಸಹಾಯ ನಿಲ್ಲಿಸಬೇಕೇ? ನೀವು ಇನ್ನು ಅವರ ದಾಖಲೆಗಳನ್ನು ನೋಡಲಾಗುವುದಿಲ್ಲ.`,
    invited: "ಆಹ್ವಾನ ಉಳಿಸಲಾಗಿದೆ. MedTrail‌ಗೆ ಲಾಗಿನ್ ಆಗಿ Family ಪುಟ ತೆರೆಯಲು ಅವರಿಗೆ ತಿಳಿಸಿ.",
    tellThem: "ಯಾವುದೇ ಇಮೇಲ್ ಕಳುಹಿಸುವುದಿಲ್ಲ: ಲಾಗಿನ್ ಆಗಿ Family ತೆರೆಯಲು ನೀವೇ ಅವರಿಗೆ ತಿಳಿಸಿ.",
  },
};

export default function FamilyPage({ onOpen }) {
  const [lang] = useLang();
  const t = T[lang] ?? T.en;
  const toast = useToast();
  const [data, setData] = useState(null);
  const [error, setError] = useState(null);
  const [busy, setBusy] = useState(false);
  const [email, setEmail] = useState("");
  const [canUpload, setCanUpload] = useState(false);
  const [labels, setLabels] = useState({});

  const act = useCallback(async (body, okText) => {
    setError(null);
    setBusy(true);
    try {
      setData(await call("manage-family", body));
      if (okText) toast(okText);
      return true;
    } catch (e) {
      setError(e);
      return false;
    } finally {
      setBusy(false);
    }
  }, [toast]);

  useEffect(() => {
    act({ action: "list" });
  }, [act]);

  if (!data) return error ? <ErrorBox error={error} onRetry={() => act({ action: "list" })} /> : <Skeleton label="Loading…" lines={4} />;

  async function invite(e) {
    e.preventDefault();
    if (await act({ action: "invite", email: email.trim(), can_upload: canUpload }, t.invited)) {
      setEmail("");
      setCanUpload(false);
    }
  }

  return (
    <div lang={lang}>
      <section className="card" aria-labelledby="fam-mine">
        <h2 id="fam-mine" className="section-title">
          <UserPlus size={20} aria-hidden="true" /> {t.mineTitle}
        </h2>
        <p className="small muted">{t.mineIntro}</p>
        <form className="grid" onSubmit={invite}>
          <div>
            <label htmlFor="fam-email">{t.email}</label>
            <input id="fam-email" type="email" required maxLength={254} value={email} onChange={(e) => setEmail(e.target.value)} autoComplete="off" />
          </div>
          <div style={{ display: "flex", alignItems: "end", gap: "0.5rem" }}>
            <input id="fam-up" type="checkbox" checked={canUpload} onChange={(e) => setCanUpload(e.target.checked)} style={{ width: "auto" }} />
            <label htmlFor="fam-up" style={{ margin: 0 }}>
              {t.mayUpload}
            </label>
          </div>
          <div className="span2">
            <button type="submit" disabled={busy}>
              {t.invite}
            </button>{" "}
            <span className="small muted">{t.tellThem}</span>
          </div>
        </form>
        {data.i_share.length === 0 ? (
          <p className="muted">{t.noneMine}</p>
        ) : (
          <ul className="fam-list">
            {data.i_share.map((m) => (
              <li key={m.id}>
                <div>
                  <strong>{m.other_email}</strong>
                  <div className="small muted">
                    {m.status === "pending" ? t.waiting : t.active} · {m.can_upload ? t.uploads : t.viewOnly}
                  </div>
                </div>
                <div className="row" style={{ margin: 0 }}>
                  <button type="button" className="secondary small-btn" disabled={busy}
                    onClick={() => act({ action: "set_upload", link_id: m.id, can_upload: !m.can_upload })}>
                    {m.can_upload ? t.stopUpload : t.allowUpload}
                  </button>
                  <button type="button" className="secondary small-btn" disabled={busy}
                    onClick={() => window.confirm(t.confirmRemove(m.other_email)) && act({ action: "end", link_id: m.id })}>
                    {m.status === "pending" ? t.withdraw : t.remove}
                  </button>
                </div>
              </li>
            ))}
          </ul>
        )}
      </section>

      <section className="card" aria-labelledby="fam-theirs">
        <h2 id="fam-theirs" className="section-title">
          <HeartHandshake size={20} aria-hidden="true" /> {t.theirsTitle}
        </h2>
        <p className="small muted">{t.theirsIntro}</p>
        {data.shared_with_me.length === 0 ? (
          <p className="muted">{t.noneTheirs}</p>
        ) : (
          <ul className="fam-list">
            {data.shared_with_me.map((m) =>
              m.status === "pending" ? (
                <li key={m.id}>
                  <div style={{ flex: 1 }}>
                    <strong>
                      {t.invitedBy}: {m.other_email}
                    </strong>
                    <label htmlFor={`fam-l-${m.id}`} className="small" style={{ marginTop: "0.4rem" }}>
                      {t.label}
                    </label>
                    <input id={`fam-l-${m.id}`} maxLength={30} value={labels[m.id] ?? ""} onChange={(e) => setLabels({ ...labels, [m.id]: e.target.value })} />
                  </div>
                  <div className="row" style={{ margin: 0 }}>
                    <button type="button" className="small-btn" disabled={busy || !(labels[m.id] ?? "").trim()}
                      onClick={() => act({ action: "accept", link_id: m.id, label: labels[m.id].trim() })}>
                      {t.accept}
                    </button>
                    <button type="button" className="secondary small-btn" disabled={busy} onClick={() => act({ action: "decline", link_id: m.id })}>
                      {t.decline}
                    </button>
                  </div>
                </li>
              ) : (
                <li key={m.id}>
                  <div>
                    <strong>{m.label}</strong> <span className="small muted">({m.other_email})</span>
                    <div className="small muted">{m.can_upload ? t.uploads : t.viewOnly}</div>
                  </div>
                  <div className="row" style={{ margin: 0 }}>
                    <button type="button" className="small-btn" onClick={() => onOpen({ patientId: m.patient_id, label: m.label, canUpload: m.can_upload })}>
                      {t.open}
                    </button>
                    <button type="button" className="secondary small-btn" disabled={busy}
                      onClick={() => window.confirm(t.confirmLeave(m.label)) && act({ action: "end", link_id: m.id })}>
                      {t.leave}
                    </button>
                  </div>
                </li>
              ),
            )}
          </ul>
        )}
      </section>
      <p className="callout small">
        <Info size={16} aria-hidden="true" />
        <span>{pick({ en: "Family access never includes your doctor-sharing QR codes, emergency settings or account.", hi: "परिवार की पहुंच में आपके डॉक्टर वाले QR कोड, इमरजेंसी सेटिंग या अकाउंट शामिल नहीं हैं।", kn: "ಕುಟುಂಬದ ಪ್ರವೇಶದಲ್ಲಿ ನಿಮ್ಮ ವೈದ್ಯರ QR ಕೋಡ್, ತುರ್ತು ಸೆಟ್ಟಿಂಗ್‌ಗಳು ಅಥವಾ ಖಾತೆ ಸೇರಿಲ್ಲ." }, lang)}</span>
      </p>
      <ErrorBox error={error} />
    </div>
  );
}
