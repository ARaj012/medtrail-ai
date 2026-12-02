import { Eye } from "lucide-react";
import { Disclaimer, GroupTag, rangeStatus, WordBadge } from "../ui.jsx";
import { groupOf, guidesFor, tidyName, tr } from "../content.js";
import { groupTests } from "../shared/TestChart.jsx";
import { LangSwitch, useLang } from "../i18n.jsx";
import { GuideCards, relevantConditions } from "./HealthGuides.jsx";

// "My health at a glance": plain words for a non-medical reader, built ONLY from get-records and the latest
// analysis. Labels are UI words; medical facts are the record's own names, values, printed ranges and the
// backend's alerts and summary. Never "you do NOT have X": absent things are "not in your records".

const T = {
  en: {
    title: "My health at a glance",
    intro: "In plain words, from your saved records and latest analysis.",
    now: "🩺 Conditions now", past: "✅ Past illnesses", watch: "⚠️ Tests to watch", fine: "✓ Tests that are fine",
    meds: "💊 Medicines", medsNow: "Now", medsStopped: "Stopped", allergies: "🚫 Allergies",
    discuss: "🗣 Points to discuss with your doctor", helps: "What may help: food and habits",
    none: "Not in your records", noneTests: "No test results in your records yet",
    since: "since", ended: "ended", high: "above the printed range", low: "below the printed range",
    rising: "rising", falling: "falling", fromTrends: "From your test trends:",
    needAnalysis: "Press “Analyse my records” below to get points from your test trends.",
    more: (n) => `+${n} more`,
  },
  hi: {
    title: "मेरी सेहत एक नज़र में",
    intro: "आपके सहेजे गए रिकॉर्ड और ताज़ा विश्लेषण से, आसान शब्दों में।",
    now: "🩺 अभी की बीमारियाँ", past: "✅ पुरानी बीमारियाँ (ठीक हो चुकी)", watch: "⚠️ ध्यान देने वाली जांचें",
    fine: "✓ ठीक जांचें", meds: "💊 दवाएँ", medsNow: "अभी", medsStopped: "बंद", allergies: "🚫 एलर्जी",
    discuss: "🗣 डॉक्टर से पूछने वाली बातें", helps: "क्या मदद कर सकता है: खाना और आदतें",
    none: "आपके रिकॉर्ड में नहीं है", noneTests: "आपके रिकॉर्ड में अभी कोई जांच नहीं है",
    since: "से", ended: "ठीक हुई", high: "छपी सीमा से ऊपर", low: "छपी सीमा से नीचे",
    rising: "बढ़ रहा है", falling: "घट रहा है", fromTrends: "आपकी जांचों के बदलाव से:",
    needAnalysis: "जांचों के बदलाव से बातें पाने के लिए नीचे “Analyse my records” दबाएं।",
    more: (n) => `+${n} और`,
  },
  kn: {
    title: "ನನ್ನ ಆರೋಗ್ಯ ಒಂದು ನೋಟದಲ್ಲಿ",
    intro: "ನಿಮ್ಮ ಉಳಿಸಿದ ದಾಖಲೆಗಳು ಮತ್ತು ಇತ್ತೀಚಿನ ವಿಶ್ಲೇಷಣೆಯಿಂದ, ಸರಳ ಪದಗಳಲ್ಲಿ.",
    now: "🩺 ಈಗಿನ ಕಾಯಿಲೆಗಳು", past: "✅ ಹಿಂದಿನ ಕಾಯಿಲೆಗಳು (ಗುಣವಾದವು)", watch: "⚠️ ಗಮನಿಸಬೇಕಾದ ಪರೀಕ್ಷೆಗಳು",
    fine: "✓ ಸರಿಯಾಗಿರುವ ಪರೀಕ್ಷೆಗಳು", meds: "💊 ಔಷಧಿಗಳು", medsNow: "ಈಗ", medsStopped: "ನಿಲ್ಲಿಸಿದವು", allergies: "🚫 ಅಲರ್ಜಿಗಳು",
    discuss: "🗣 ವೈದ್ಯರೊಂದಿಗೆ ಚರ್ಚಿಸಬೇಕಾದ ವಿಷಯಗಳು", helps: "ಏನು ಸಹಾಯ ಮಾಡಬಹುದು: ಆಹಾರ ಮತ್ತು ಅಭ್ಯಾಸಗಳು",
    none: "ನಿಮ್ಮ ದಾಖಲೆಗಳಲ್ಲಿ ಇಲ್ಲ", noneTests: "ನಿಮ್ಮ ದಾಖಲೆಗಳಲ್ಲಿ ಇನ್ನೂ ಯಾವುದೇ ಪರೀಕ್ಷೆ ಇಲ್ಲ",
    since: "ಇಂದ", ended: "ಗುಣವಾಯಿತು", high: "ಮುದ್ರಿತ ಮಿತಿಗಿಂತ ಹೆಚ್ಚು", low: "ಮುದ್ರಿತ ಮಿತಿಗಿಂತ ಕಡಿಮೆ",
    rising: "ಏರುತ್ತಿದೆ", falling: "ಇಳಿಯುತ್ತಿದೆ", fromTrends: "ನಿಮ್ಮ ಪರೀಕ್ಷೆಗಳ ಬದಲಾವಣೆಯಿಂದ:",
    needAnalysis: "ಪರೀಕ್ಷೆಗಳ ಬದಲಾವಣೆಯಿಂದ ಅಂಶಗಳನ್ನು ಪಡೆಯಲು ಕೆಳಗೆ “Analyse my records” ಒತ್ತಿ.",
    more: (n) => `+${n} ಇನ್ನಷ್ಟು`,
  },
};
// Positive/Negative tests box (the result word itself comes from the report)
const WORD_BOX = {
  en: { title: "🧪 Infection tests (Positive / Negative)", note: "Latest result of each test, as printed on your report." },
  hi: { title: "🧪 संक्रमण की जांच (पॉज़िटिव / नेगेटिव)", note: "हर जांच का सबसे नया नतीजा, जैसा रिपोर्ट पर छपा है।" },
  kn: { title: "🧪 ಸೋಂಕು ಪರೀಕ್ಷೆಗಳು (ಪಾಸಿಟಿವ್ / ನೆಗೆಟಿವ್)", note: "ಪ್ರತಿ ಪರೀಕ್ಷೆಯ ಇತ್ತೀಚಿನ ಫಲಿತಾಂಶ, ವರದಿಯಲ್ಲಿ ಮುದ್ರಿಸಿದಂತೆ." },
};

const ARROW = { high: "↑", low: "↓", rising: "↑", falling: "↓" };
const SEV = { high: 0, moderate: 1, low: 2 };
const uniq = (xs) => [...new Set(xs)];

/** "Kidney test (Serum Creatinine)" or just the test name when it has no group. */
function plainTest(name, lang) {
  const g = groupOf(name);
  return g ? `${tr(g.name, lang)} (${name})` : name;
}

/** Bullets under the summary's "points to discuss" heading (English or Hindi). */
export function discussionPoints(summaryText) {
  if (!summaryText) return [];
  const lines = summaryText.split(/\n/);
  const start = lines.findIndex((l) => /discuss|डॉक्टर से (पूछ|बात|चर्चा)/i.test(l) && !/^\s*[-•]/.test(l));
  if (start < 0) return [];
  const out = [];
  for (const raw of lines.slice(start + 1)) {
    const l = raw.trim();
    if (!l) {
      if (out.length) break;
      continue;
    }
    if (!/^[-•]/.test(l)) break;
    const ids = uniq(l.match(/R-[0-9a-f]{12}/g) ?? []);
    out.push({ text: l.replace(/^[-•]\s*/, "").replace(/\s*\[[^\]]*R-[0-9a-f]{12}[^\]]*\]/g, "").trim(), ids });
  }
  return out;
}

function Ids({ ids }) {
  if (!ids?.length) return null;
  const list = uniq(ids.filter(Boolean));
  return (
    <span className="ids">
      {list.map((id, i) => (
        <span key={id}>
          <span>{i < list.length - 1 ? `${id},` : id}</span>{" "}
        </span>
      ))}
    </span>
  );
}

function Box({ title, tone, children }) {
  return (
    <section className={`glance-box ${tone ?? ""}`}>
      <h3>{title}</h3>
      {children}
    </section>
  );
}

export default function HealthGlance({ records, analysis, summaryText, summaryLang, canAnalyse = true }) {
  const [lang] = useLang();
  const t = T[lang] ?? T.en;
  // newest result of each Positive/Negative test (records come newest first)
  const words = [];
  const seenWord = new Set();
  for (const q of records.qualitative_results ?? []) {
    if (!seenWord.has(q.test_name)) {
      seenWord.add(q.test_name);
      words.push(q);
    }
  }

  const conditions = records.conditions ?? [];
  const active = conditions.filter((c) => c.status === "active");
  const past = conditions.filter((c) => c.status === "resolved");
  const meds = records.medications ?? [];
  const medsNow = uniq(meds.filter((m) => m.status === "ongoing").map((m) => m.name));
  const medsStopped = uniq(meds.filter((m) => m.status === "stopped").map((m) => m.name));
  const allergies = records.allergies ?? [];

  // latest value of each test vs the printed range, plus trend alerts from the analysis
  const latest = [...groupTests(records.test_results ?? []).values()].map((l) => l[l.length - 1]);
  const alerts = [...(analysis?.trends?.alerts ?? [])].sort((a, b) => (SEV[a.severity] ?? 3) - (SEV[b.severity] ?? 3));
  const alertBy = new Map(alerts.map((a) => [a.test_name, a]));
  const directionOf = (name) => (analysis?.trends?.all_tests ?? []).find((x) => x.test_name === name)?.direction;
  const watch = [];
  const fine = [];
  for (const r of latest) {
    const s = rangeStatus(r.value, r.ref_low, r.ref_high);
    const alert = alertBy.get(r.test_name);
    if (s === "high" || s === "low" || alert) {
      const dir = directionOf(r.test_name);
      watch.push({ r, s, alert, arrow: ARROW[s] ?? ARROW[dir] ?? "" , dir });
    } else if (s === "normal") fine.push(r);
  }
  watch.sort((a, b) => (SEV[a.alert?.severity] ?? 3) - (SEV[b.alert?.severity] ?? 3));

  const summaryPoints = summaryLang === lang ? discussionPoints(summaryText) : [];
  const trendPoints = alerts.filter((a) => a.severity === "high" || a.severity === "moderate");

  const condLine = (c) => {
    return (
      <li key={c.name + c.onset_date}>
        <strong>{tidyName(c.name)}</strong>{" "}
        {guidesFor(c.name).map((g) => (
          <span key={g.id} className="group-tag" style={{ marginRight: "0.25rem" }}>
            {tr(g.title, lang)}
          </span>
        ))}
        <div className="small muted">
          {c.status === "resolved" && c.end_date ? `${t.ended} ${c.end_date}` : c.onset_date ? `${t.since} ${c.onset_date}` : ""}
          <Ids ids={[c.report_id]} />
        </div>
      </li>
    );
  };

  return (
    <section className="card" aria-labelledby="glance-title" lang={lang}>
      <div className="chart-head">
        <h2 id="glance-title" className="section-title" style={{ margin: 0 }}>
          <Eye size={20} aria-hidden="true" /> {t.title}
        </h2>
        <LangSwitch label="Language" />
      </div>
      <p className="small muted" style={{ margin: "0.3rem 0 0" }}>
        {t.intro}
      </p>

      <div className="glance-grid">
        <Box title={t.now}>{active.length ? <ul>{active.map(condLine)}</ul> : <p className="glance-empty">{t.none}</p>}</Box>
        <Box title={t.past}>{past.length ? <ul>{past.map(condLine)}</ul> : <p className="glance-empty">{t.none}</p>}</Box>

        <Box title={t.watch} tone="watch">
          {latest.length === 0 ? (
            <p className="glance-empty">{t.noneTests}</p>
          ) : watch.length === 0 ? (
            <p className="glance-empty">{t.none}</p>
          ) : (
            <ul>
              {watch.map(({ r, s, arrow, dir }) => (
                <li key={r.test_name}>
                  <strong>
                    {plainTest(r.test_name, lang)} {arrow}
                  </strong>
                  <div className="small muted">
                    {r.value} {r.unit}
                    {(s === "high" || s === "low") && ` · ${t[s]}`}
                    {(dir === "rising" || dir === "falling") && ` · ${t[dir]}`} · {r.test_date}
                    <Ids ids={[r.report_id]} />
                  </div>
                </li>
              ))}
            </ul>
          )}
        </Box>

        {words.length > 0 && (
          <Box title={WORD_BOX[lang]?.title ?? WORD_BOX.en.title} tone={words.some((w) => w.result === "positive") ? "watch" : "fine"}>
            <ul>
              {words.map((w) => (
                <li key={w.test_name}>
                  <strong>{w.test_name}</strong> <WordBadge result={w.result} />
                  <div className="small muted">
                    {w.detail ? `${w.detail} · ` : ""}
                    {w.test_date}
                    <Ids ids={[w.report_id]} />
                  </div>
                </li>
              ))}
            </ul>
            <p className="small muted" style={{ margin: "0.3rem 0 0" }}>
              {WORD_BOX[lang]?.note ?? WORD_BOX.en.note}
            </p>
          </Box>
        )}

        <Box title={t.fine} tone="fine">
          {fine.length === 0 ? (
            <p className="glance-empty">{latest.length ? t.none : t.noneTests}</p>
          ) : (
            <ul>
              {fine.map((r) => (
                <li key={r.test_name}>
                  {r.test_name} <GroupTag test={r.test_name} lang={lang} />{" "}
                  <span className="small muted">
                    {r.value} {r.unit}
                  </span>
                </li>
              ))}
            </ul>
          )}
        </Box>

        <Box title={t.meds}>
          {medsNow.length + medsStopped.length === 0 ? (
            <p className="glance-empty">{t.none}</p>
          ) : (
            <>
              <p className="small" style={{ margin: "0 0 0.2rem" }}>
                <strong>{t.medsNow}</strong>
              </p>
              {medsNow.length ? (
                <ul>
                  {medsNow.map((m) => (
                    <li key={m}>{m}</li>
                  ))}
                </ul>
              ) : (
                <p className="glance-empty">{t.none}</p>
              )}
              {medsStopped.length > 0 && (
                <>
                  <p className="small" style={{ margin: "0.5rem 0 0.2rem" }}>
                    <strong>{t.medsStopped}</strong>
                  </p>
                  <ul className="small muted">
                    {medsStopped.map((m) => (
                      <li key={m}>{m}</li>
                    ))}
                  </ul>
                </>
              )}
            </>
          )}
        </Box>

        <Box title={t.allergies}>
          {allergies.length ? (
            <ul>
              {allergies.map((a, i) => (
                <li key={i}>
                  <strong>{a.substance}</strong>
                  {a.reaction ? ` (${a.reaction})` : ""}
                  <Ids ids={[a.report_id]} />
                </li>
              ))}
            </ul>
          ) : (
            <p className="glance-empty">{t.none}</p>
          )}
        </Box>

        <Box title={t.discuss} tone="discuss">
          {!analysis ? (
            <p className="glance-empty">{canAnalyse ? t.needAnalysis : t.none}</p>
          ) : summaryPoints.length + trendPoints.length === 0 ? (
            <p className="glance-empty">{t.none}</p>
          ) : (
            <ul>
              {summaryPoints.map((p, i) => (
                <li key={`s${i}`}>
                  {p.text}
                  <Ids ids={p.ids} />
                </li>
              ))}
              {trendPoints.length > 0 && summaryPoints.length > 0 && (
                <li className="small muted" style={{ marginTop: "0.3rem" }}>
                  {t.fromTrends}
                </li>
              )}
              {trendPoints.map((a0, i) => {
                const a = { ...a0, direction: a0.direction ?? directionOf(a0.test_name) };
                return (
                <li key={`t${i}`}>
                  {lang === "en" ? (
                    <>
                      <strong>{plainTest(a.test_name, lang)}</strong>: {String(a.explanation ?? "").replace(/\s*\[[^\]]*\]/g, "")}
                    </>
                  ) : (
                    <>
                      <strong>{plainTest(a.test_name, lang)}</strong>
                      {a.direction === "rising" || a.direction === "falling" ? `: ${t[a.direction]}` : ""}
                    </>
                  )}
                  <Ids ids={a.source_report_ids} />
                </li>
                );
              })}
            </ul>
          )}
        </Box>
      </div>

      <h3 style={{ marginTop: "0.5rem" }}>{t.helps}</h3>
      <GuideCards conditions={relevantConditions(conditions)} lang={lang} />

      <Disclaimer />
    </section>
  );
}
