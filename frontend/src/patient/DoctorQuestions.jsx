import { useCallback, useEffect, useState } from "react";
import { BellRing, ExternalLink, Info, MessageCircleQuestion, Printer } from "lucide-react";
import { call } from "../api.js";
import { ErrorBox, localDate, rangeStatus } from "../ui.jsx";
import { Skeleton } from "../shell.jsx";
import { groupOf, questionSets, questionsIntro, reminderRules, tidyName, tr } from "../content.js";
import { groupTests } from "../shared/TestChart.jsx";
import { LangSwitch, pick, useLang, WORDS } from "../i18n.jsx";
import { relevantConditions } from "./HealthGuides.jsx";

// "Questions for my doctor" + "When was each test last done". Built ONLY from the patient's own
// records and src/content/doctor-questions.json (cited). The code picks which set applies; every
// question and every interval comes from that file. Questions, never advice.

const T = {
  en: {
    remTitle: "When was each test last done?", qTitle: "Questions for my doctor", print: "Print",
    because: "Why this appears:", high: "above the printed range", low: "below the printed range", inRecords: "in your records",
    positive: "Positive", due: "Due now", next: "Next around", never: "Not in your records yet",
    lastDone: "Last done", group: "Test group", when: "When", none: "Nothing in your records points to a question set yet.",
    noTests: "No test results in your records yet.", cited: "Only HbA1c and cholesterol have a cited interval; other tests show only when they were last done.",
    askDoctor: "Your doctor decides how often you need each test.", sources: "Source:",
  },
  hi: {
    remTitle: "कौन सी जांच आख़िरी बार कब हुई?", qTitle: "डॉक्टर से पूछने के सवाल", print: "प्रिंट करें",
    because: "यह क्यों दिख रहा है:", high: "छपी सीमा से ऊपर", low: "छपी सीमा से नीचे", inRecords: "आपके रिकॉर्ड में",
    positive: "पॉज़िटिव", due: "अब करानी है", next: "अगली लगभग", never: "आपके रिकॉर्ड में अभी नहीं",
    lastDone: "आख़िरी बार", group: "जांच का समूह", when: "कब", none: "आपके रिकॉर्ड से अभी कोई सवाल-सूची नहीं बनती।",
    noTests: "आपके रिकॉर्ड में अभी कोई जांच नहीं है।", cited: "सिर्फ़ HbA1c और कोलेस्ट्रॉल का समय स्रोत के साथ दिया है; बाकी जांचों में सिर्फ़ आख़िरी तारीख़ दिखती है।",
    askDoctor: "कौन सी जांच कितनी बार करानी है, यह आपके डॉक्टर तय करते हैं।", sources: "स्रोत:",
  },
  kn: {
    remTitle: "ಪ್ರತಿ ಪರೀಕ್ಷೆ ಕೊನೆಯದಾಗಿ ಯಾವಾಗ ಆಯಿತು?", qTitle: "ನನ್ನ ವೈದ್ಯರಿಗೆ ಪ್ರಶ್ನೆಗಳು", print: "ಮುದ್ರಿಸಿ",
    because: "ಇದು ಏಕೆ ಕಾಣುತ್ತಿದೆ:", high: "ಮುದ್ರಿತ ಮಿತಿಗಿಂತ ಹೆಚ್ಚು", low: "ಮುದ್ರಿತ ಮಿತಿಗಿಂತ ಕಡಿಮೆ", inRecords: "ನಿಮ್ಮ ದಾಖಲೆಗಳಲ್ಲಿ",
    positive: "ಪಾಸಿಟಿವ್", due: "ಈಗ ಮಾಡಿಸಬೇಕು", next: "ಮುಂದಿನದು ಸುಮಾರು", never: "ನಿಮ್ಮ ದಾಖಲೆಗಳಲ್ಲಿ ಇನ್ನೂ ಇಲ್ಲ",
    lastDone: "ಕೊನೆಯದಾಗಿ", group: "ಪರೀಕ್ಷಾ ಗುಂಪು", when: "ಯಾವಾಗ", none: "ನಿಮ್ಮ ದಾಖಲೆಗಳಿಂದ ಇನ್ನೂ ಯಾವುದೇ ಪ್ರಶ್ನೆ ಪಟ್ಟಿ ಬರುವುದಿಲ್ಲ.",
    noTests: "ನಿಮ್ಮ ದಾಖಲೆಗಳಲ್ಲಿ ಇನ್ನೂ ಯಾವುದೇ ಪರೀಕ್ಷೆ ಇಲ್ಲ.", cited: "HbA1c ಮತ್ತು ಕೊಲೆಸ್ಟ್ರಾಲ್‌ಗೆ ಮಾತ್ರ ಮೂಲದೊಂದಿಗೆ ಅವಧಿ ಇದೆ; ಇತರ ಪರೀಕ್ಷೆಗಳಿಗೆ ಕೊನೆಯ ದಿನಾಂಕ ಮಾತ್ರ.",
    askDoctor: "ಯಾವ ಪರೀಕ್ಷೆ ಎಷ್ಟು ಬಾರಿ ಬೇಕು ಎಂದು ನಿಮ್ಮ ವೈದ್ಯರು ನಿರ್ಧರಿಸುತ್ತಾರೆ.", sources: "ಮೂಲ:",
  },
};

/** Whole months from date a (YYYY-MM-DD) to date b. */
export function monthsBetween(a, b) {
  const [y1, m1, d1] = a.split("-").map(Number);
  const [y2, m2, d2] = b.split("-").map(Number);
  return Math.max(0, (y2 - y1) * 12 + (m2 - m1) - (d2 < d1 ? 1 : 0));
}

function addMonths(date, n) {
  const [y, m, d] = date.split("-").map(Number);
  const out = new Date(y, m - 1 + n, Math.min(d, 28));
  return localDate(out);
}

const norm = (s) => String(s ?? "").toLowerCase();

/** Question sets that apply, each with the reasons (from the patient's own records). */
export function matchQuestionSets(records) {
  const latest = [...groupTests(records.test_results ?? []).values()].map((l) => l[l.length - 1]);
  const status = new Map(latest.map((r) => [r.test_name, rangeStatus(r.value, r.ref_low, r.ref_high)]));
  const conds = relevantConditions(records.conditions ?? []);
  const words = new Map();
  for (const q of records.qualitative_results ?? []) if (!words.has(q.test_name)) words.set(q.test_name, q.result);

  const out = [];
  for (const set of questionSets) {
    const w = set.when ?? {};
    const why = [];
    if (w.any_outside_range) {
      for (const [n, s] of status) if (s === "high" || s === "low") why.push({ test: n, kind: s });
    }
    for (const n of w.tests_high ?? []) if (status.get(n) === "high") why.push({ test: n, kind: "high" });
    for (const n of w.tests_low ?? []) if (status.get(n) === "low") why.push({ test: n, kind: "low" });
    for (const c of conds) if ((w.conditions ?? []).some((m) => norm(c.name).includes(norm(m)))) why.push({ condition: tidyName(c.name) });
    for (const n of w.word_positive ?? []) if (words.get(n) === "positive") why.push({ test: n, kind: "positive" });
    if (why.length) out.push({ set, why: why.slice(0, 6) });
  }
  return out;
}

/** Cited reminders (HbA1c, cholesterol) and "last done" for every test group. */
export function testReminders(records, today = localDate()) {
  const tests = records.test_results ?? [];
  const lastOf = (names) => tests.filter((t) => names.includes(t.test_name)).reduce((m, t) => (t.test_date > m ? t.test_date : m), "");
  const profile = records.profile ?? {};
  const conds = records.conditions ?? [];
  const rules = [];
  for (const r of reminderRules) {
    const last = lastOf(r.tests);
    let months = r.months ?? null;
    if (r.applies?.min_age != null) {
      if (profile.age != null && profile.age < r.applies.min_age) continue;
      if (profile.age != null && Array.isArray(r.months_by_age)) {
        months = r.months_by_age.find((x) => profile.age <= x.max_age && (!x.sex || x.sex === profile.sex))?.months ?? null;
      } else months = null; // age unknown: show the cited text, no due date
    }
    if (r.applies?.conditions) {
      const hasCond = conds.some((c) => r.applies.conditions.some((m) => norm(c.name).includes(norm(m))));
      if (!hasCond && !(r.applies.or_has_test && last)) continue;
    }
    const ago = last ? monthsBetween(last, today) : null;
    rules.push({ rule: r, last, ago, months, due: last && months != null ? ago >= months : false, next: last && months != null ? addMonths(last, months) : null });
  }
  const groups = new Map();
  for (const t of tests) {
    const g = groupOf(t.test_name);
    const key = g ? g.id : t.test_name;
    const cur = groups.get(key);
    if (!cur || t.test_date > cur.date) groups.set(key, { group: g, name: t.test_name, date: t.test_date });
  }
  for (const q of records.qualitative_results ?? []) {
    const g = groupOf(q.test_name);
    const key = g ? g.id : q.test_name;
    const cur = groups.get(key);
    if (!cur || q.test_date > cur.date) groups.set(key, { group: g, name: q.test_name, date: q.test_date });
  }
  const lastDone = [...groups.values()].sort((a, b) => (a.date < b.date ? -1 : 1)).map((x) => ({ ...x, ago: monthsBetween(x.date, today) }));
  return { rules, lastDone };
}

function Sources({ items, label }) {
  if (!items?.length) return null;
  return (
    <p className="guide-sources">
      {label}{" "}
      {items.map((s, i) => (
        <span key={s.url}>
          {i > 0 && " · "}
          <a href={s.url} target="_blank" rel="noopener noreferrer">
            {s.title} <ExternalLink size={12} aria-hidden="true" />
          </a>
        </span>
      ))}
    </p>
  );
}

/** Questions + reminders for one record (own or a family member's). */
export function DoctorQuestions({ records }) {
  const [lang] = useLang();
  const t = T[lang] ?? T.en;
  const matched = matchQuestionSets(records);
  const { rules, lastDone } = testReminders(records);
  const ago = WORDS.monthsAgo[lang] ?? WORDS.monthsAgo.en;
  const reason = (w) =>
    w.condition ? `${w.condition} (${t.inRecords})` : `${w.test}: ${w.kind === "positive" ? t.positive : t[w.kind]}`;

  return (
    <div lang={lang}>
      <section className="card" aria-labelledby="rem-title">
        <div className="chart-head">
          <h2 id="rem-title" className="section-title" style={{ margin: 0 }}>
            <BellRing size={20} aria-hidden="true" /> {t.remTitle}
          </h2>
          <div className="row no-print" style={{ margin: 0 }}>
            <LangSwitch />
            <button type="button" className="secondary" onClick={() => window.print()}>
              <Printer size={16} aria-hidden="true" /> {t.print}
            </button>
          </div>
        </div>
        {rules.map(({ rule, last, ago: n, due, next }) => (
          <div key={rule.id} className={`reminder ${due ? "due" : ""}`}>
            <p style={{ margin: 0 }}>
              <strong>{rule.tests[0] === "HbA1c" ? "HbA1c" : pick({ en: "Cholesterol", hi: "कोलेस्ट्रॉल", kn: "ಕೊಲೆಸ್ಟ್ರಾಲ್" }, lang)}</strong>
              {": "}
              {last ? `${t.lastDone} ${last} (${ago(n)})` : t.never}
              {due && <span className="badge bad" style={{ marginLeft: "0.4rem" }}>{t.due}</span>}
              {!due && next && <span className="small muted"> · {t.next} {next}</span>}
            </p>
            <p className="small" style={{ margin: "0.3rem 0 0" }}>{pick(rule.text, lang)}</p>
            <Sources items={[rule.source]} label={t.sources} />
          </div>
        ))}
        {lastDone.length === 0 ? (
          <p className="muted">{t.noTests}</p>
        ) : (
          <div className="table-wrap">
            <table>
              <thead>
                <tr>
                  <th scope="col">{t.group}</th>
                  <th scope="col">{t.lastDone}</th>
                  <th scope="col">{t.when}</th>
                </tr>
              </thead>
              <tbody>
                {lastDone.map((x) => (
                  <tr key={x.group?.id ?? x.name}>
                    <td>{x.group ? tr(x.group.name, lang) : x.name}</td>
                    <td>{x.date}</td>
                    <td>{ago(x.ago)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
        <p className="small muted">
          {t.cited} {t.askDoctor}
        </p>
      </section>

      <section className="card" aria-labelledby="q-title">
        <h2 id="q-title" className="section-title">
          <MessageCircleQuestion size={20} aria-hidden="true" /> {t.qTitle}
        </h2>
        {questionsIntro && (
          <p className="callout small">
            <Info size={16} aria-hidden="true" />
            <span>{pick(questionsIntro, lang)}</span>
          </p>
        )}
        {matched.length === 0 ? (
          <p className="muted">{t.none}</p>
        ) : (
          matched.map(({ set, why }) => (
            <article key={set.id} className="guide qset">
              <h3>{pick(set.title, lang)}</h3>
              <p className="small muted">
                {t.because} {why.map(reason).join(" · ")}
              </p>
              <ol>
                {(set.questions?.[lang] ?? set.questions?.en ?? []).map((q, i) => (
                  <li key={i}>{q}</li>
                ))}
              </ol>
              <Sources items={set.sources} label={t.sources} />
            </article>
          ))
        )}
      </section>
    </div>
  );
}

/** The "Questions for my doctor" page (own records). */
export default function DoctorQuestionsPage() {
  const [records, setRecords] = useState(null);
  const [error, setError] = useState(null);
  const load = useCallback(async () => {
    setError(null);
    try {
      setRecords(await call("get-records", {}));
    } catch (e) {
      setError(e);
    }
  }, []);
  useEffect(() => {
    load();
  }, [load]);
  if (!records) return error ? <ErrorBox error={error} onRetry={load} /> : <Skeleton label="Loading…" lines={5} />;
  return <DoctorQuestions records={records} />;
}
