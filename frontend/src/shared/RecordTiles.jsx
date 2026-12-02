import { AlertTriangle, CalendarDays, ClipboardList, FileText, Pill, TestTube } from "lucide-react";
import { rangeStatus } from "../ui.jsx";
import { Tile } from "../shell.jsx";
import { groupTests } from "./TestChart.jsx";

/** Six summary tiles from get-records (patient dashboard and doctor record view). */
export default function RecordTiles({ records }) {
  const latest = [...groupTests(records.test_results ?? []).values()].map((l) => l[l.length - 1]);
  const outside = latest.filter((t) => ["low", "high"].includes(rangeStatus(t.value, t.ref_low, t.ref_high))).length;
  const activeConditions = (records.conditions ?? []).filter((c) => c.status === "active").length;
  const ongoingMeds = (records.medications ?? []).filter((m) => m.status === "ongoing").length;
  const lastReport = (records.reports ?? []).reduce((m, r) => (r.report_date && r.report_date > m ? r.report_date : m), "");
  const tiles = [
    [FileText, (records.reports ?? []).length, "Reports"],
    [TestTube, (records.test_results ?? []).length, "Test results"],
    [AlertTriangle, `${outside} / ${latest.length}`, "Latest values outside the printed range", outside ? "bad" : ""],
    [ClipboardList, activeConditions, "Active conditions"],
    [Pill, ongoingMeds, "Ongoing medicines"],
    [CalendarDays, lastReport ? new Date(`${lastReport}T00:00:00`).toLocaleDateString(undefined, { day: "numeric", month: "short", year: "numeric" }) : "—", "Last report date"],
  ];
  return (
    <ul className="tiles" aria-label="Record summary" style={{ listStyle: "none", padding: 0 }}>
      {tiles.map(([icon, value, label, tone]) => (
        <li key={label} style={{ display: "contents" }}>
          <Tile icon={icon} value={value} label={label} tone={tone} />
        </li>
      ))}
    </ul>
  );
}
