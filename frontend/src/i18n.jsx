import { createContext, useCallback, useContext, useEffect, useState } from "react";

// Website language: English, Hindi or Kannada. Chosen once in the top bar and used by the menu, page
// titles, "My health at a glance", Health guides, Questions for my doctor, Family and the Positive /
// Negative labels. Forms and detailed tables stay in English. Kannada and Hindi text was written by
// the team; have native speakers review it before real use.
export const LANGS = [
  { id: "en", label: "English", short: "EN" },
  { id: "hi", label: "हिन्दी", short: "हि" },
  { id: "kn", label: "ಕನ್ನಡ", short: "ಕ" },
];
const IDS = LANGS.map((l) => l.id);

function readLang() {
  try {
    const v = localStorage.getItem("medtrail-lang");
    return IDS.includes(v) ? v : "en";
  } catch {
    return "en"; // private window: not remembered, English
  }
}

const LangContext = createContext(["en", () => {}]);

export function LangProvider({ children }) {
  const [lang, setLangState] = useState(readLang);
  const setLang = useCallback((v) => {
    if (!IDS.includes(v)) return;
    setLangState(v);
    try {
      localStorage.setItem("medtrail-lang", v);
    } catch {
      /* not remembered */
    }
  }, []);
  useEffect(() => {
    document.documentElement.lang = lang;
  }, [lang]);
  return <LangContext.Provider value={[lang, setLang]}>{children}</LangContext.Provider>;
}

/** [lang, setLang] for the whole website. */
export const useLang = () => useContext(LangContext);

/** Picks the text for the current language from {en, hi, kn}; falls back to English. */
export function pick(obj, lang) {
  if (obj == null) return "";
  if (typeof obj === "string" || typeof obj === "function") return obj;
  return obj[lang] ?? obj.en ?? "";
}

/** Compact language picker for the top bar. */
export function LangPicker() {
  const [lang, setLang] = useLang();
  return (
    <label className="lang-picker" title="Language / भाषा / ಭಾಷೆ">
      <span className="sr-only">Language</span>
      <select value={lang} onChange={(e) => setLang(e.target.value)} aria-label="Language / भाषा / ಭಾಷೆ">
        {LANGS.map((l) => (
          <option key={l.id} value={l.id} lang={l.id}>
            {l.label}
          </option>
        ))}
      </select>
    </label>
  );
}

/** Three buttons (English / हिन्दी / ಕನ್ನಡ) that change the website language. */
export function LangSwitch({ label = "Language" }) {
  const [lang, setLang] = useLang();
  return (
    <div className="segmented" role="group" aria-label={label}>
      {LANGS.map((l) => (
        <button key={l.id} type="button" aria-pressed={lang === l.id} onClick={() => setLang(l.id)} lang={l.id}>
          {l.label}
        </button>
      ))}
    </div>
  );
}

/** Small words used on several pages. */
export const WORDS = {
  positive: { en: "Positive", hi: "पॉज़िटिव", kn: "ಪಾಸಿಟಿವ್" },
  negative: { en: "Negative", hi: "नेगेटिव", kn: "ನೆಗೆಟಿವ್" },
  equivocal: { en: "Equivocal (unclear)", hi: "अस्पष्ट", kn: "ಅಸ್ಪಷ್ಟ" },
  sources: { en: "Sources:", hi: "स्रोत:", kn: "ಮೂಲಗಳು:" },
  monthsAgo: { en: (n) => (n === 0 ? "this month" : `${n} month${n === 1 ? "" : "s"} ago`), hi: (n) => (n === 0 ? "इसी महीने" : `${n} महीने पहले`), kn: (n) => (n === 0 ? "ಈ ತಿಂಗಳು" : `${n} ತಿಂಗಳ ಹಿಂದೆ`) },
};
