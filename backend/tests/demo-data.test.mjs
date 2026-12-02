// Local test of load-demo-data. Synthetic data only.
// Run from backend/:   node tests/demo-data.test.mjs     (needs MEDTRAIL_DEMO_DATA=true in supabase/functions/.env)
import { adminSelect, check, finish, fn, makeUser } from "./helpers.mjs";

const patient = await makeUser("patient");
const other = await makeUser("patient");
const doctor = await makeUser("doctor");

let r = await fn("load-demo-data", patient.token, {});
check("demo data loads into an empty account (200)", r.status === 200 && r.body?.loaded === true &&
  r.body.reports === 12 && r.body.test_results === 49, JSON.stringify(r.body));

const reports = await adminSelect("reports", `patient_id=eq.${patient.id}&select=report_date,description,status&order=report_date.desc`);
const newest = new Date(reports[0]?.report_date);
const days = Math.round((Date.now() - newest) / 86_400_000);
check("12 confirmed reports, all labelled synthetic", reports.length === 12 &&
  reports.every((x) => x.status === "confirmed" && x.description.startsWith("[Synthetic demo]")));
check("newest report is about 30 days old", days >= 29 && days <= 31, `${days} days`);
const tests = await adminSelect("test_results", `patient_id=eq.${patient.id}&select=test_date,report_id`);
check("49 test results on this patient's reports", tests.length === 49);
const words = await adminSelect("qualitative_results", `patient_id=eq.${patient.id}&select=test_name,result,test_date`);
check("2 synthetic Positive/Negative results (both negative), dates shifted too", r.body.qualitative_results === 2 &&
  words.length === 2 && words.every((w) => w.result === "negative" && w.test_date > "2020-01-01"), JSON.stringify(words));
const [p] = await adminSelect("patients", `id=eq.${patient.id}&select=age,sex,blood_group`);
check("profile filled; blood group NOT invented", p?.age === 57 && p?.sex === "female" && p?.blood_group === null, JSON.stringify(p));

r = await fn("load-demo-data", patient.token, {});
check("second load refused (409 already_has_records)", r.status === 409 && r.body?.error === "already_has_records", JSON.stringify(r.body));
r = await fn("load-demo-data", doctor.token, {});
check("doctor cannot load demo data (403)", r.status === 403, `${r.status}`);
const otherReports = await adminSelect("reports", `patient_id=eq.${other.id}&select=report_id`);
check("other accounts untouched", otherReports.length === 0);

// the whole point: a full dashboard
r = await fn("analyze-record", patient.token, { language: "en" });
const a = r.body?.analysis ?? {};
check("analysis now has trend alerts and a documented kidney diagnosis",
  r.status === 200 && (a.trends?.alert_count ?? 0) > 0 && Array.isArray(a.risks?.kidney?.already_documented), JSON.stringify(a.trends).slice(0, 200));
r = await fn("check-duplicates", patient.token, { planned_tests: ["Serum Creatinine"] });
const d = r.body?.results?.[0];
check("repeat-test check sounds real (~30 days ago)", r.status === 200 && d?.days_since >= 29 && d?.days_since <= 31, JSON.stringify(d));

finish();
