import { useCallback, useEffect, useMemo, useState } from "react";
import {
  AlertOctagon, AlertTriangle, Bandage, Brain, Camera, CheckCircle2, CircleDot, Droplets, ExternalLink, Flame, Footprints,
  HardHat, HelpCircle, Image as ImageIcon, MicOff, Phone, Save, Thermometer, Trash2, Wind,
} from "lucide-react";
import { ApiError, call, supabase } from "../api.js";
import { ErrorBox, localDate } from "../ui.jsx";
import { Skeleton, useToast } from "../shell.jsx";
import { pick, useLang } from "../i18n.jsx";
import content from "../content/symptoms.json";

const ICONS = { thermometer: Thermometer, brain: Brain, wind: Wind, "mic-off": MicOff, "circle-dot": CircleDot, droplets: Droplets,
  bandage: Bandage, flame: Flame, footprints: Footprints, "hard-hat": HardHat, "help-circle": HelpCircle };
const SYMPTOMS = content.symptoms;
const BY_KEY = Object.fromEntries(SYMPTOMS.map((s) => [s.key, s]));
const PHOTO_TYPES = ["image/jpeg", "image/png", "image/webp"];

const T = {
  pick: { en: "What is bothering you?", hi: "आपको क्या तकलीफ़ है?", kn: "ನಿಮಗೆ ಏನು ತೊಂದರೆ?" },
  intro: {
    en: "Write down how you feel. MedTrail checks for warning signs and shows self-care steps from the NHS and WHO. It does not diagnose and does not choose medicines.",
    hi: "जैसा महसूस हो रहा है लिखें। MedTrail खतरे के संकेत जाँचता है और NHS व WHO से घरेलू देखभाल के कदम दिखाता है। यह बीमारी नहीं बताता और दवा तय नहीं करता।",
    kn: "ನಿಮ್ಮ ಅನುಭವ ಬರೆಯಿರಿ. MedTrail ಅಪಾಯದ ಚಿಹ್ನೆಗಳನ್ನು ಪರಿಶೀಲಿಸಿ NHS ಮತ್ತು WHO ಆರೈಕೆ ಹಂತಗಳನ್ನು ತೋರಿಸುತ್ತದೆ. ಇದು ರೋಗ ನಿರ್ಣಯ ಮಾಡುವುದಿಲ್ಲ, ಔಷಧಿ ಆರಿಸುವುದಿಲ್ಲ.",
  },
  details: { en: "Details", hi: "विवरण", kn: "ವಿವರಗಳು" },
  where: { en: "Where?", hi: "कहाँ?", kn: "ಎಲ್ಲಿ?" },
  since: { en: "Since when?", hi: "कब से?", kn: "ಯಾವಾಗಿನಿಂದ?" },
  severity: { en: "How bad (1 = mild, 10 = worst)?", hi: "कितना तेज़ (1 = हल्का, 10 = सबसे ज़्यादा)?", kn: "ಎಷ್ಟು ತೀವ್ರ (1 = ಸೌಮ್ಯ, 10 = ಅತಿ ಹೆಚ್ಚು)?" },
  temp: { en: "Thermometer reading", hi: "थर्मामीटर रीडिंग", kn: "ಥರ್ಮಾಮೀಟರ್ ರೀಡಿಂಗ್" },
  photoThermo: { en: "Photo of the thermometer (optional, for your doctor)", hi: "थर्मामीटर की फ़ोटो (वैकल्पिक, डॉक्टर के लिए)", kn: "ಥರ್ಮಾಮೀಟರ್ ಫೋಟೋ (ಐಚ್ಛಿಕ, ವೈದ್ಯರಿಗಾಗಿ)" },
  photoInjury: { en: "Photo of the injury (optional, for your doctor)", hi: "चोट की फ़ोटो (वैकल्पिक, डॉक्टर के लिए)", kn: "ಗಾಯದ ಫೋಟೋ (ಐಚ್ಛಿಕ, ವೈದ್ಯರಿಗಾಗಿ)" },
  photoOther: { en: "Photo (optional, for your doctor)", hi: "फ़ोटो (वैकल्पिक, डॉक्टर के लिए)", kn: "ಫೋಟೋ (ಐಚ್ಛಿಕ, ವೈದ್ಯರಿಗಾಗಿ)" },
  photoNote: {
    en: "The photo is kept privately for you and a doctor you share your record with. MedTrail does not judge the photo: the questions below decide the advice.",
    hi: "फ़ोटो सिर्फ़ आपके और उस डॉक्टर के लिए सुरक्षित रहती है जिसे आप रिकॉर्ड दिखाते हैं। MedTrail फ़ोटो देखकर फ़ैसला नहीं करता: नीचे के सवाल सलाह तय करते हैं।",
    kn: "ಫೋಟೋ ನಿಮಗೆ ಮತ್ತು ನೀವು ದಾಖಲೆ ಹಂಚಿದ ವೈದ್ಯರಿಗೆ ಮಾತ್ರ. MedTrail ಫೋಟೋ ನೋಡಿ ನಿರ್ಧರಿಸುವುದಿಲ್ಲ: ಕೆಳಗಿನ ಪ್ರಶ್ನೆಗಳು ಸಲಹೆ ನಿರ್ಧರಿಸುತ್ತವೆ.",
  },
  notes: { en: "Anything else (optional)", hi: "और कुछ (वैकल्पिक)", kn: "ಇನ್ನೇನಾದರೂ (ಐಚ್ಛಿಕ)" },
  redQ: { en: "Do you have ANY of these? (emergency signs)", hi: "क्या इनमें से कोई है? (इमरजेंसी संकेत)", kn: "ಇವುಗಳಲ್ಲಿ ಯಾವುದಾದರೂ ಇದೆಯೇ? (ತುರ್ತು ಚಿಹ್ನೆಗಳು)" },
  amberQ: { en: "Or any of these? (see a doctor today)", hi: "या इनमें से कोई? (आज डॉक्टर को दिखाएँ)", kn: "ಅಥವಾ ಇವುಗಳಲ್ಲಿ ಯಾವುದಾದರೂ? (ಇಂದೇ ವೈದ್ಯರನ್ನು ನೋಡಿ)" },
  emergencyTitle: { en: "Get emergency help now", hi: "अभी इमरजेंसी मदद लें", kn: "ಈಗಲೇ ತುರ್ತು ಸಹಾಯ ಪಡೆಯಿರಿ" },
  urgentTitle: { en: "See a doctor today", hi: "आज ही डॉक्टर को दिखाएँ", kn: "ಇಂದೇ ವೈದ್ಯರನ್ನು ನೋಡಿ" },
  urgentText: {
    en: "Call or visit a doctor today. You can share your record with a QR code (Share with doctor), so they see this entry.",
    hi: "आज डॉक्टर को फ़ोन करें या मिलें। QR कोड (डॉक्टर से साझा करें) से रिकॉर्ड दिखा सकते हैं, ताकि वे यह एंट्री देखें।",
    kn: "ಇಂದೇ ವೈದ್ಯರಿಗೆ ಕರೆ ಮಾಡಿ ಅಥವಾ ಭೇಟಿ ನೀಡಿ. QR ಕೋಡ್ (ವೈದ್ಯರೊಂದಿಗೆ ಹಂಚಿ) ಮೂಲಕ ದಾಖಲೆ ತೋರಿಸಬಹುದು.",
  },
  okTitle: { en: "No warning signs ticked: self-care at home", hi: "कोई खतरे का संकेत नहीं: घर पर देखभाल", kn: "ಅಪಾಯದ ಚಿಹ್ನೆಗಳಿಲ್ಲ: ಮನೆಯಲ್ಲಿ ಆರೈಕೆ" },
  selfCare: { en: "What you can do", hi: "आप क्या कर सकते हैं", kn: "ನೀವು ಏನು ಮಾಡಬಹುದು" },
  meds: { en: "About medicines", hi: "दवाओं के बारे में", kn: "ಔಷಧಿಗಳ ಬಗ್ಗೆ" },
  dont: { en: "Do not", hi: "ये न करें", kn: "ಇದನ್ನು ಮಾಡಬೇಡಿ" },
  seeDoc: { en: "See a doctor if", hi: "डॉक्टर को दिखाएँ अगर", kn: "ಈ ಸಂದರ್ಭದಲ್ಲಿ ವೈದ್ಯರನ್ನು ನೋಡಿ" },
  sources: { en: "Sources", hi: "स्रोत", kn: "ಮೂಲಗಳು" },
  save: { en: "Save to my diary", hi: "मेरी डायरी में सेव करें", kn: "ನನ್ನ ದಿನಚರಿಗೆ ಉಳಿಸಿ" },
  diary: { en: "My symptom diary", hi: "मेरी तकलीफ़ डायरी", kn: "ನನ್ನ ಲಕ್ಷಣ ದಿನಚರಿ" },
  empty: { en: "Nothing written yet.", hi: "अभी कुछ नहीं लिखा।", kn: "ಇನ್ನೂ ಏನೂ ಬರೆದಿಲ್ಲ." },
  better: { en: "I am better", hi: "मैं ठीक हूँ", kn: "ನಾನು ಗುಣವಾಗಿದ್ದೇನೆ" },
  fevers: { en: "Temperature readings", hi: "तापमान रीडिंग", kn: "ತಾಪಮಾನ ರೀಡಿಂಗ್" },
  high: { en: "High temperature (38°C / 100.4°F or more)", hi: "तेज़ बुखार (38°C / 100.4°F या ज़्यादा)", kn: "ಹೆಚ್ಚಿನ ಜ್ವರ (38°C / 100.4°F ಅಥವಾ ಹೆಚ್ಚು)" },
  overDays: { en: "It has lasted longer than the usual limit.", hi: "यह सामान्य समय से ज़्यादा चल रहा है।", kn: "ಇದು ಸಾಮಾನ್ಯ ಅವಧಿಗಿಂತ ಹೆಚ್ಚು ಕಾಲ ಇದೆ." },
};
const TRIAGE_BADGE = { emergency: ["bad", { en: "Emergency", hi: "इमरजेंसी", kn: "ತುರ್ತು" }], urgent: ["warn", { en: "Doctor today", hi: "आज डॉक्टर", kn: "ಇಂದು ವೈದ್ಯರು" }],
  self_care: ["okb", { en: "Self-care", hi: "घरेलू देखभाल", kn: "ಮನೆ ಆರೈಕೆ" }] };

const fToC = (f) => Math.round(((f - 32) * 5) / 9 * 10) / 10;
const cToF = (c) => Math.round((c * 9 / 5 + 32) * 10) / 10;
const daysSince = (d) => (d ? Math.floor((Date.parse(`${localDate()}T00:00:00`) - Date.parse(`${d}T00:00:00`)) / 86400e3) : 0);

/** Result of the questions: emergency > urgent (sign or too many days) > self-care. Advice only from symptoms.json. */
export function triageOf(symptom, flags, startedOn) {
  const red = symptom.emergency.filter((e) => flags.includes(e.id));
  const amber = (symptom.urgent ?? []).filter((e) => flags.includes(e.id));
  const overDays = !!symptom.days_limit && daysSince(startedOn) > symptom.days_limit;
  return { level: red.length ? "emergency" : amber.length || overDays ? "urgent" : "self_care", red, amber, overDays };
}

/** Patient: "What is bothering you today?" diary with warning signs and self-care (NHS / WHO), plus photos for the doctor. */
export default function Symptoms({ goTo }) {
  const [lang] = useLang();
  const toast = useToast();
  const [entries, setEntries] = useState(null);
  const [loadError, setLoadError] = useState(null);
  const [key, setKey] = useState(null);
  const [form, setForm] = useState(null);
  const [flags, setFlags] = useState([]);
  const [photo, setPhoto] = useState(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState(null);

  const load = useCallback(async () => {
    setLoadError(null);
    try {
      setEntries((await call("manage-symptoms", { action: "list" })).entries ?? []);
    } catch (err) {
      setLoadError(err);
    }
  }, []);
  useEffect(() => {
    load();
  }, [load]);

  function choose(k) {
    setKey(k);
    setForm({ body_part: "", started_on: localDate(), severity: 5, temp: "", unit: "C", notes: "" });
    setFlags([]);
    setPhoto(null);
    setError(null);
    setTimeout(() => document.getElementById("sym-form")?.scrollIntoView({ behavior: "smooth", block: "start" }), 0);
  }
  const s = key ? BY_KEY[key] : null;
  const tempC = form?.temp === "" || form?.temp == null ? null : form.unit === "F" ? fToC(Number(form.temp)) : Number(form.temp);
  const tempOk = tempC === null || (tempC >= 30 && tempC <= 45);
  const result = useMemo(() => (s ? triageOf(s, flags, form?.started_on) : null), [s, flags, form?.started_on]);

  function toggle(id) {
    setFlags((f) => (f.includes(id) ? f.filter((x) => x !== id) : [...f, id]));
  }

  async function save(e) {
    e.preventDefault();
    if (!tempOk) return setError({ message: "The temperature must be between 30 and 45 °C (86 to 113 °F)." });
    setBusy(true);
    setError(null);
    try {
      let photo_path = null;
      if (photo) {
        if (!PHOTO_TYPES.includes(photo.type)) throw new ApiError("invalid_input", "The photo must be a JPEG, PNG or WebP image.");
        if (photo.size > 5 * 1024 * 1024) throw new ApiError("invalid_input", "The photo must be smaller than 5 MB.");
        const up = await call("manage-symptoms", { action: "photo_upload", content_type: photo.type });
        const { error: upErr } = await supabase.storage.from("symptom-photos").uploadToSignedUrl(up.photo_path, up.upload_token, photo, { contentType: photo.type });
        if (upErr) throw new ApiError("upload_failed", "The photo could not be uploaded: " + upErr.message);
        photo_path = up.photo_path;
      }
      await call("manage-symptoms", {
        action: "add",
        symptom: key,
        triage: result.level,
        flags: [...flags, ...(result.overDays ? ["over_days"] : [])].filter((f) => f !== "over_days" || result.level !== "self_care"),
        body_part: s.asks_body_part && form.body_part ? form.body_part : null,
        started_on: form.started_on || null,
        severity: Number(form.severity),
        temperature_c: s.asks_temperature ? tempC : null,
        notes: form.notes.trim() || null,
        photo_path,
        photo_kind: photo_path ? s.photo ?? "other" : null,
      });
      toast(pick({ en: "Saved in your symptom diary.", hi: "आपकी डायरी में सेव हो गया।", kn: "ನಿಮ್ಮ ದಿನಚರಿಯಲ್ಲಿ ಉಳಿಸಲಾಗಿದೆ." }, lang));
      setKey(null);
      setForm(null);
      await load();
    } catch (err) {
      setError(err);
    } finally {
      setBusy(false);
    }
  }

  return (
    <>
      <p className="callout small">
        <Phone size={16} aria-hidden="true" />
        <span>
          <strong>{pick(content.emergency_numbers, lang)}</strong> {pick(T.intro, lang)}
        </span>
      </p>

      <section className="card" aria-labelledby="sym-pick">
        <h2 id="sym-pick">{pick(T.pick, lang)}</h2>
        <div className="symptom-grid">
          {SYMPTOMS.map((x) => {
            const Icon = ICONS[x.icon] ?? HelpCircle;
            return (
              <button key={x.key} type="button" className={`symptom-btn ${key === x.key ? "is-on" : ""}`} aria-pressed={key === x.key} onClick={() => choose(x.key)}>
                <Icon size={22} aria-hidden="true" />
                <span lang={lang}>{pick(x.name, lang)}</span>
              </button>
            );
          })}
        </div>
      </section>

      {s && form && (
        <form id="sym-form" onSubmit={save}>
          <section className="card" aria-labelledby="sym-details">
            <h2 id="sym-details">
              {pick(s.name, lang)}: {pick(T.details, lang)}
            </h2>
            <div className="form-grid">
              {s.asks_body_part && (
                <div>
                  <label htmlFor="sym-part">{pick(T.where, lang)}</label>
                  <select id="sym-part" value={form.body_part} onChange={(e) => setForm({ ...form, body_part: e.target.value })}>
                    <option value="">—</option>
                    {content.body_parts.map((b) => (
                      <option key={b.id} value={b.id}>
                        {pick(b, lang)}
                      </option>
                    ))}
                  </select>
                </div>
              )}
              <div>
                <label htmlFor="sym-since">{pick(T.since, lang)}</label>
                <input id="sym-since" type="date" max={localDate()} value={form.started_on} onChange={(e) => setForm({ ...form, started_on: e.target.value })} />
              </div>
              <div>
                <label htmlFor="sym-sev">
                  {pick(T.severity, lang)} <strong>{form.severity}</strong>
                </label>
                <input id="sym-sev" type="range" min={1} max={10} value={form.severity} onChange={(e) => setForm({ ...form, severity: e.target.value })} />
              </div>
              {s.asks_temperature && (
                <div>
                  <label htmlFor="sym-temp">{pick(T.temp, lang)}</label>
                  <div className="row temp-row">
                    <input id="sym-temp" type="number" inputMode="decimal" step="0.1" min={form.unit === "C" ? 30 : 86} max={form.unit === "C" ? 45 : 113}
                      placeholder={form.unit === "C" ? "e.g. 38.2" : "e.g. 100.8"} value={form.temp} onChange={(e) => setForm({ ...form, temp: e.target.value })} />
                    <select aria-label="Unit" className="unit-select" value={form.unit}
                      onChange={(e) => setForm({ ...form, unit: e.target.value, temp: form.temp === "" ? "" : String(e.target.value === "F" ? cToF(Number(form.temp)) : fToC(Number(form.temp))) })}>
                      <option value="C">°C</option>
                      <option value="F">°F</option>
                    </select>
                  </div>
                  {tempC !== null && tempOk && tempC >= (s.high_temp_c ?? 38) && <p className="warn-text small">{pick(T.high, lang)}</p>}
                  {!tempOk && <p className="warn-text small">30–45 °C (86–113 °F)</p>}
                </div>
              )}
              {s.photo && (
                <div className="full">
                  <label htmlFor="sym-photo">
                    <Camera size={16} aria-hidden="true" /> {pick(s.photo === "thermometer" ? T.photoThermo : s.photo === "injury" ? T.photoInjury : T.photoOther, lang)}
                  </label>
                  <input id="sym-photo" type="file" accept="image/jpeg,image/png,image/webp" capture="environment" onChange={(e) => setPhoto(e.target.files?.[0] ?? null)} />
                  {photo && <img className="photo-preview" src={URL.createObjectURL(photo)} alt="Selected photo preview" />}
                  <p className="small muted">{pick(T.photoNote, lang)}</p>
                </div>
              )}
              <div className="full">
                <label htmlFor="sym-notes">{pick(T.notes, lang)}</label>
                <textarea id="sym-notes" rows={2} maxLength={500} value={form.notes} onChange={(e) => setForm({ ...form, notes: e.target.value })} />
              </div>
            </div>
          </section>

          <section className="card flag-card red" aria-labelledby="sym-red">
            <h2 id="sym-red" className="section-title">
              <AlertOctagon size={20} aria-hidden="true" /> {pick(T.redQ, lang)}
            </h2>
            <FlagList items={s.emergency} flags={flags} toggle={toggle} lang={lang} />
          </section>
          {(s.urgent ?? []).length > 0 && (
            <section className="card flag-card amber" aria-labelledby="sym-amber">
              <h2 id="sym-amber" className="section-title">
                <AlertTriangle size={20} aria-hidden="true" /> {pick(T.amberQ, lang)}
              </h2>
              <FlagList items={s.urgent} flags={flags} toggle={toggle} lang={lang} />
            </section>
          )}

          <Advice s={s} result={result} lang={lang} goTo={goTo} />

          <div className="row">
            <button type="submit" disabled={busy}>
              <Save size={18} aria-hidden="true" /> {busy ? "…" : pick(T.save, lang)}
            </button>
          </div>
          <ErrorBox error={error} />
        </form>
      )}

      <Diary entries={entries} loadError={loadError} reload={load} lang={lang} />
    </>
  );
}

function FlagList({ items, flags, toggle, lang }) {
  return (
    <ul className="flag-list">
      {items.map((f) => (
        <li key={f.id}>
          <label className="check">
            <input type="checkbox" checked={flags.includes(f.id)} onChange={() => toggle(f.id)} /> <span lang={lang}>{pick(f, lang)}</span>
          </label>
        </li>
      ))}
    </ul>
  );
}

function Advice({ s, result, lang, goTo }) {
  const list = (title, items, cls) =>
    items?.length ? (
      <div className={`advice-block ${cls ?? ""}`}>
        <h3>{pick(title, lang)}</h3>
        <ul>
          {items.map((it, i) => (
            <li key={i} lang={lang}>
              {pick(it, lang)}
            </li>
          ))}
        </ul>
      </div>
    ) : null;

  return (
    <section className={`card advice advice-${result.level}`} aria-live="polite" aria-labelledby="sym-result">
      {result.level === "emergency" ? (
        <>
          <h2 id="sym-result" className="section-title">
            <AlertOctagon size={22} aria-hidden="true" /> {pick(T.emergencyTitle, lang)}
          </h2>
          <p className="big-number">
            <a href="tel:112">112</a> · <a href="tel:108">108</a>
          </p>
          <p lang={lang}>{pick(content.emergency_numbers, lang)}</p>
          <ul>
            {result.red.map((r) => (
              <li key={r.id}>{pick(r, lang)}</li>
            ))}
          </ul>
          {list(T.dont, s.do_not, "dont")}
        </>
      ) : (
        <>
          <h2 id="sym-result" className="section-title">
            {result.level === "urgent" ? <AlertTriangle size={22} aria-hidden="true" /> : <CheckCircle2 size={22} aria-hidden="true" />}{" "}
            {pick(result.level === "urgent" ? T.urgentTitle : T.okTitle, lang)}
          </h2>
          {result.level === "urgent" && (
            <>
              <p lang={lang}>{pick(T.urgentText, lang)}</p>
              <ul>
                {result.amber.map((r) => (
                  <li key={r.id}>{pick(r, lang)}</li>
                ))}
                {result.overDays && <li>{s.days_text ? pick(s.days_text, lang) : pick(T.overDays, lang)}</li>}
              </ul>
              <button type="button" className="secondary" onClick={() => goTo?.("share")}>
                QR · {pick({ en: "Share with doctor", hi: "डॉक्टर से साझा करें", kn: "ವೈದ್ಯರೊಂದಿಗೆ ಹಂಚಿ" }, lang)}
              </button>
            </>
          )}
          {list(T.selfCare, s.self_care)}
          {list(T.meds, [...(s.medicines ?? []), content.medicine_rule], "meds")}
          {list(T.dont, s.do_not, "dont")}
          {list(T.seeDoc, [...(s.see_doctor ?? []), ...(s.days_text ? [s.days_text] : [])])}
          {s.notes?.length > 0 && list({ en: "Good to know", hi: "जानने योग्य", kn: "ತಿಳಿದಿರಬೇಕಾದದ್ದು" }, s.notes)}
          <p className="small muted" lang={lang}>{pick(content.children_rule, lang)}</p>
        </>
      )}
      <p className="small muted sources">
        {pick(T.sources, lang)}:{" "}
        {s.sources.map((src, i) => (
          <span key={src.url}>
            {i > 0 && " · "}
            <a href={src.url} target="_blank" rel="noreferrer noopener">
              {src.name} <ExternalLink size={12} aria-hidden="true" />
            </a>
          </span>
        ))}
        . Not a diagnosis: a doctor decides.
      </p>
    </section>
  );
}

function Diary({ entries, loadError, reload, lang }) {
  const toast = useToast();
  const [error, setError] = useState(null);
  if (!entries) return loadError ? <ErrorBox error={loadError} onRetry={reload} /> : <Skeleton label="Loading diary…" lines={3} />;
  const temps = entries.filter((e) => e.temperature_c != null).slice(0, 14).reverse();

  async function act(action, id) {
    if (action === "delete" && !window.confirm("Delete this entry (and its photo)?")) return;
    setError(null);
    try {
      await call("manage-symptoms", { action, id });
      if (action === "resolve") toast(pick({ en: "Marked as better.", hi: "ठीक होने का निशान लगाया।", kn: "ಗುಣವಾಗಿದೆ ಎಂದು ಗುರುತಿಸಲಾಗಿದೆ." }, lang));
      await reload();
    } catch (err) {
      setError(err);
    }
  }
  async function viewPhoto(id) {
    try {
      const { signed_url } = await call("manage-symptoms", { action: "photo_link", id });
      window.open(signed_url, "_blank", "noopener");
    } catch (err) {
      setError(err);
    }
  }

  return (
    <section className="card" aria-labelledby="sym-diary">
      <h2 id="sym-diary">{pick(T.diary, lang)}</h2>
      {temps.length > 1 && (
        <div className="temp-strip" aria-label={pick(T.fevers, lang)}>
          <h3 className="small">{pick(T.fevers, lang)}</h3>
          <div className="temp-bars">
            {temps.map((e) => (
              <div key={e.id} className={`temp-bar ${e.temperature_c >= 38 ? "hot" : ""}`} title={`${e.temperature_c} °C · ${new Date(e.created_at).toLocaleString()}`}>
                <span className="temp-val">{e.temperature_c}</span>
                <span className="temp-fill" style={{ height: `${Math.max(8, ((e.temperature_c - 35) / 6) * 100)}%` }} />
                <span className="temp-day">{new Date(e.created_at).toLocaleDateString(undefined, { day: "numeric", month: "short" })}</span>
              </div>
            ))}
          </div>
        </div>
      )}
      {entries.length === 0 ? (
        <p className="muted">{pick(T.empty, lang)}</p>
      ) : (
        <ul className="diary">
          {entries.map((e) => (
            <DiaryItem key={e.id} e={e} lang={lang} onAct={act} onPhoto={viewPhoto} />
          ))}
        </ul>
      )}
      <ErrorBox error={error} />
    </section>
  );
}

/** One diary line (also used read-only for doctors and family). */
export function DiaryItem({ e, lang = "en", onAct, onPhoto }) {
  const s = BY_KEY[e.symptom];
  const [cls, label] = TRIAGE_BADGE[e.triage] ?? ["neutral", { en: e.triage }];
  const part = e.body_part ? content.body_parts.find((b) => b.id === e.body_part) : null;
  return (
    <li className={`diary-item ${e.resolved_on ? "is-resolved" : ""}`}>
      <div className="diary-head">
        <strong lang={lang}>{s ? pick(s.name, lang) : e.symptom}</strong>
        {part && <span className="muted"> · {pick(part, lang)}</span>}
        <span className={`badge ${cls}`}>{pick(label, lang)}</span>
        {e.resolved_on && <span className="badge neutral">✓ {e.resolved_on}</span>}
      </div>
      <p className="small muted">
        {new Date(e.created_at).toLocaleString()}
        {e.started_on && ` · since ${e.started_on}`}
        {e.severity && ` · ${e.severity}/10`}
        {e.temperature_c != null && ` · ${e.temperature_c} °C (${cToF(Number(e.temperature_c))} °F)`}
      </p>
      {e.notes && <p className="diary-notes">{e.notes}</p>}
      <div className="row diary-actions">
        {e.has_photo && onPhoto && (
          <button type="button" className="secondary small-btn" onClick={() => onPhoto(e.id)}>
            <ImageIcon size={14} aria-hidden="true" /> {e.photo_kind === "thermometer" ? "Thermometer photo" : "Photo"}
          </button>
        )}
        {onAct && !e.resolved_on && (
          <button type="button" className="secondary small-btn" onClick={() => onAct("resolve", e.id)}>
            <CheckCircle2 size={14} aria-hidden="true" /> {pick(T.better, lang)}
          </button>
        )}
        {onAct && (
          <button type="button" className="secondary small-btn" onClick={() => onAct("delete", e.id)} aria-label="Delete entry">
            <Trash2 size={14} aria-hidden="true" />
          </button>
        )}
      </div>
    </li>
  );
}
