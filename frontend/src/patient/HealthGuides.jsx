import { useCallback, useEffect, useState } from "react";
import { BookOpen, ExternalLink, Info } from "lucide-react";
import { call } from "../api.js";
import { ErrorBox } from "../ui.jsx";
import { EmptyState, Skeleton } from "../shell.jsx";
import { guidesAvailable, guidesDisclaimer, guidesFor, healthGuides, tidyName, tr } from "../content.js";

// Food and habit guides from src/content/health-guides.json (written by the team, with sources).
// The code only picks which guide matches a condition name; every sentence shown comes from that file.

const L = {
  en: {
    eat_more: "Eat more", limit: "Limit", habits: "Helpful habits", see_doctor_if: "See a doctor soon if",
    for: "Matches in your records:", sources: "Sources:", none: "No guide matches the conditions in your records yet.",
    missing: "Health guides are not available on this website yet.",
  },
  hi: {
    eat_more: "ज़्यादा खाएं", limit: "कम करें", habits: "अच्छी आदतें", see_doctor_if: "जल्दी डॉक्टर को दिखाएं अगर",
    for: "आपके रिकॉर्ड में:", sources: "स्रोत:", none: "आपके रिकॉर्ड की बीमारियों के लिए अभी कोई गाइड नहीं है।",
    missing: "इस वेबसाइट पर अभी हेल्थ गाइड उपलब्ध नहीं हैं।",
  },
};
const SECTIONS = ["eat_more", "limit", "habits", "see_doctor_if"];

/** Active conditions, plus resolved ones that ended in the last 12 months. */
export function relevantConditions(conditions = []) {
  const yearAgo = new Date(Date.now() - 365 * 86400000).toISOString().slice(0, 10);
  return conditions.filter((c) => c.status === "active" || (c.status === "resolved" && c.end_date && c.end_date >= yearAgo));
}

/** Matching guides, each with the condition names it matched. */
export function matchGuides(conditions, lang = "en") {
  const found = new Map();
  for (const c of conditions) {
    for (const g of guidesFor(c.name)) {
      if (!found.has(g.id)) found.set(g.id, { guide: g, names: new Set() });
      const ended = c.status === "resolved" && c.end_date ? ` (${lang === "hi" ? "ठीक हुई" : "ended"} ${c.end_date})` : "";
      found.get(g.id).names.add(tidyName(c.name) + ended);
    }
  }
  return [...found.values()];
}

export function GuideDisclaimer({ lang }) {
  if (!guidesDisclaimer) return null;
  return (
    <p className="callout small" lang={lang}>
      <Info size={16} aria-hidden="true" />
      <span>{tr(guidesDisclaimer, lang)}</span>
    </p>
  );
}

function Guide({ guide, names, lang, open }) {
  const t = L[lang] ?? L.en;
  const body = (
    <>
      <p className="for">
        {t.for} {[...names].join(", ")}
      </p>
      <div className="guide-cols">
        {SECTIONS.map((k) => {
          const items = guide[k]?.[lang] ?? guide[k]?.en ?? [];
          if (!items.length) return null;
          return (
            <div key={k}>
              <h4>{t[k]}</h4>
              <ul>
                {items.map((x, i) => (
                  <li key={i}>{x}</li>
                ))}
              </ul>
            </div>
          );
        })}
      </div>
      <GuideDisclaimer lang={lang} />
      {guide.sources?.length > 0 && (
        <p className="guide-sources">
          {t.sources}{" "}
          {guide.sources.map((s, i) => (
            <span key={i}>
              {i > 0 && " · "}
              <a href={s.url} target="_blank" rel="noopener noreferrer">
                {s.name} <ExternalLink size={12} aria-hidden="true" />
              </a>
            </span>
          ))}
        </p>
      )}
    </>
  );
  return (
    <article className="guide" lang={lang}>
      {open ? (
        <>
          <h3>{tr(guide.title, lang)}</h3>
          {body}
        </>
      ) : (
        <details>
          <summary>
            <strong>{tr(guide.title, lang)}</strong>
          </summary>
          {body}
        </details>
      )}
    </article>
  );
}

/** Guide cards for these conditions. `open` shows them expanded (Health guides page). */
export function GuideCards({ conditions, lang = "en", open = false }) {
  const t = L[lang] ?? L.en;
  if (!guidesAvailable) return <p className="glance-empty">{t.missing}</p>;
  const matched = matchGuides(conditions, lang);
  return (
    <>
      {matched.length === 0 ? (
        <p className="glance-empty">{t.none}</p>
      ) : (
        matched.map(({ guide, names }) => <Guide key={guide.id} guide={guide} names={names} lang={lang} open={open} />)
      )}
    </>
  );
}

/** The "Health guides" page. */
export default function HealthGuidesPage({ goTo }) {
  const [records, setRecords] = useState(null);
  const [error, setError] = useState(null);
  const [lang, setLang] = useState("en");

  const load = useCallback(async () => {
    setError(null);
    try {
      const r = await call("get-records", {});
      setRecords(r);
      if (r.latest_summary?.language === "hi") setLang("hi");
    } catch (e) {
      setError(e);
    }
  }, []);
  useEffect(() => {
    load();
  }, [load]);

  if (!records) return error ? <ErrorBox error={error} onRetry={load} /> : <Skeleton label="Loading guides…" lines={4} />;
  const conditions = relevantConditions(records.conditions ?? []);
  if (conditions.length === 0) {
    return (
      <EmptyState
        icon={BookOpen}
        title="No conditions in your records"
        actions={
          <button type="button" onClick={() => goTo("visit")}>
            Add a doctor's visit
          </button>
        }
      >
        <p>Guides appear here for conditions in your records (current ones, and ones that ended in the last 12 months).</p>
      </EmptyState>
    );
  }
  if (guidesAvailable && matchGuides(conditions).length === 0) {
    return (
      <EmptyState
        icon={BookOpen}
        title="No guide for your conditions yet"
        actions={
          <button type="button" className="secondary" onClick={() => goTo("dashboard")}>
            Back to my dashboard
          </button>
        }
      >
        <p>
          MedTrail has guides for {healthGuides.length} common conditions. None of them matches what is in your records:{" "}
          <strong>{[...new Set(conditions.map((c) => tidyName(c.name)))].join(", ")}</strong>.
        </p>
        <p>Ask your doctor or a dietitian which foods and habits may help you.</p>
      </EmptyState>
    );
  }
  return (
    <section className="card">
      <div className="chart-head">
        <h2 style={{ margin: 0 }}>{lang === "hi" ? "क्या मदद कर सकता है: खाना और आदतें" : "What may help: food and habits"}</h2>
        <LangSwitch lang={lang} setLang={setLang} />
      </div>
      <GuideCards conditions={conditions} lang={lang} open />
    </section>
  );
}

export function LangSwitch({ lang, setLang, label = "Language" }) {
  return (
    <div className="segmented" role="group" aria-label={label}>
      <button type="button" aria-pressed={lang === "en"} onClick={() => setLang("en")}>
        English
      </button>
      <button type="button" aria-pressed={lang === "hi"} onClick={() => setLang("hi")} lang="hi">
        हिन्दी
      </button>
    </div>
  );
}
