// Plain-language content written by the team (no medical text is invented in the code):
//   src/content/test-groups.json    plain group names for tests ("Kidney test" / "किडनी की जांच")
//   src/content/health-guides.json  food and habit guides per condition, with sources
//   src/content/doctor-questions.json  questions to ask the doctor + cited test intervals
// Loaded with import.meta.glob so the website still builds and runs while a file is missing.
const files = import.meta.glob("./content/*.json", { eager: true, import: "default" });

const groupsFile = files["./content/test-groups.json"];
const guidesFile = files["./content/health-guides.json"];
const questionsFile = files["./content/doctor-questions.json"];

export const questionSets = Array.isArray(questionsFile?.sets) ? questionsFile.sets : [];
export const questionsIntro = questionsFile?.intro ?? null;
export const reminderRules = Array.isArray(questionsFile?.reminders?.rules) ? questionsFile.reminders.rules : [];

export const testGroups = Array.isArray(groupsFile?.groups) ? groupsFile.groups : [];
export const guidesAvailable = Array.isArray(guidesFile?.guides);
export const healthGuides = guidesAvailable ? guidesFile.guides : [];
export const guidesDisclaimer = guidesFile?.disclaimer ?? null;

const norm = (s) => String(s ?? "").trim().toLowerCase();
const byTest = new Map();
for (const g of testGroups) for (const t of g.tests ?? []) byTest.set(norm(t), g);

/** Names of the Positive/Negative tests (group "infection"), in the backend's order. */
export const wordTests = testGroups.find((g) => g.word_result)?.tests ?? [];

/** The plain group of a test ("Serum Creatinine" → { name: { en: "Kidney test", hi: … } }), or null. */
export function groupOf(testName) {
  return byTest.get(norm(testName)) ?? null;
}

/** Drops coding tags such as "(disorder)" from record-system names; the name itself is unchanged. */
export const tidyName = (s) => String(s ?? "").replace(/\s*\((disorder|finding|situation)\)\s*$/i, "");

/** Text in the chosen language, falling back to English. */
export function tr(obj, lang = "en") {
  if (obj == null) return "";
  if (typeof obj === "string") return obj;
  return obj[lang] ?? obj.en ?? "";
}

/** Health guides whose match words appear in the condition name (case-insensitive). */
export function guidesFor(conditionName) {
  const n = norm(conditionName);
  return healthGuides.filter((g) => (g.match ?? []).some((w) => w && n.includes(norm(w))));
}
