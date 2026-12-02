import { useEffect, useMemo, useRef, useState } from "react";
import { LineChart } from "lucide-react";
import { GroupTag, RangeBadge, rangeStatus, rangeText, ReportLink } from "../ui.jsx";
import { groupOf, tr } from "../content.js";

// One test over time as a plain SVG line chart. The green band is the reference range PRINTED on the
// newest report for that test; red dots are values outside it (a plain comparison, not a diagnosis).

function niceTicks(min, max, count = 5) {
  const span = max - min || 1;
  const raw = span / (count - 1);
  const mag = 10 ** Math.floor(Math.log10(raw));
  const step = [1, 2, 2.5, 5, 10].map((m) => m * mag).find((s) => s >= raw) ?? raw;
  const start = Math.floor(min / step) * step;
  const ticks = [];
  for (let v = start; v <= max + step * 0.001; v += step) ticks.push(Number(v.toFixed(6)));
  return ticks;
}

const fmtDate = (d) => {
  const t = new Date(`${d}T00:00:00`);
  return Number.isNaN(t.getTime()) ? String(d) : t.toLocaleDateString(undefined, { month: "short", year: "numeric" });
};

/** Groups get-records test_results by test name, oldest first. */
export function groupTests(testResults = []) {
  const map = new Map();
  for (const r of testResults) {
    const v = Number(r.value);
    if (!r.test_name || Number.isNaN(v)) continue;
    if (!map.has(r.test_name)) map.set(r.test_name, []);
    map.get(r.test_name).push({ ...r, value: v });
  }
  for (const list of map.values()) list.sort((a, b) => String(a.test_date).localeCompare(String(b.test_date)));
  return map;
}

/** Width of an element in CSS pixels, so the chart draws at real size (readable text on phones). */
function useWidth(fallback = 720) {
  const [width, setWidth] = useState(fallback);
  const ref = useRef(null);
  useEffect(() => {
    const el = ref.current;
    if (!el || typeof ResizeObserver === "undefined") return;
    const ro = new ResizeObserver(([entry]) => setWidth(Math.round(entry.contentRect.width)));
    ro.observe(el);
    return () => ro.disconnect();
  }, []);
  return [ref, width];
}

function Chart({ name, points }) {
  const [box, width] = useWidth();
  const W = Math.max(280, Math.min(900, width || 720));
  const H = W < 500 ? 230 : 280;
  const L = 46, R = 18, T = 22, B = 38;
  const latest = points[points.length - 1];
  const low = latest.ref_low != null ? Number(latest.ref_low) : null;
  const high = latest.ref_high != null ? Number(latest.ref_high) : null;
  const unit = latest.unit ?? "";

  const vals = points.map((p) => p.value);
  let lo = Math.min(...vals, ...(low != null ? [low] : []), ...(high != null ? [high] : []));
  let hi = Math.max(...vals, ...(low != null ? [low] : []), ...(high != null ? [high] : []));
  const pad = (hi - lo || Math.abs(hi) || 1) * 0.15;
  lo -= pad;
  hi += pad;
  const ticks = niceTicks(lo, hi);
  lo = Math.min(lo, ticks[0]);
  hi = Math.max(hi, ticks[ticks.length - 1]);

  const times = points.map((p) => new Date(`${p.test_date}T00:00:00`).getTime());
  const t0 = Math.min(...times), t1 = Math.max(...times);
  const x = (i) => (t1 === t0 ? L + (W - L - R) / 2 : L + ((times[i] - t0) * (W - L - R)) / (t1 - t0));
  const y = (v) => T + ((hi - v) * (H - T - B)) / (hi - lo);

  // in-range band (one-sided ranges shade towards the open side)
  let band = null;
  if (low != null || high != null) {
    const top = high != null ? y(high) : T;
    const bottom = low != null ? y(low) : H - B;
    band = (
      <g>
        <rect className="band" x={L} width={W - L - R} y={top} height={Math.max(1, bottom - top)} />
        {high != null && <line className="band-edge" x1={L} x2={W - R} y1={y(high)} y2={y(high)} />}
        {low != null && <line className="band-edge" x1={L} x2={W - R} y1={y(low)} y2={y(low)} />}
      </g>
    );
  }

  // label from the newest point backwards, skipping labels that would overlap (the dot keeps its tooltip)
  const spaced = (gap) => {
    const keep = points.map(() => false);
    let lastX = Infinity;
    for (let i = points.length - 1; i >= 0; i--) {
      if (lastX - x(i) >= gap) {
        keep[i] = true;
        lastX = x(i);
      }
    }
    return keep;
  };
  const showVal = spaced(34);
  const showDate = spaced(64);
  const outCount = points.filter((p) => rangeStatus(p.value, p.ref_low, p.ref_high) && rangeStatus(p.value, p.ref_low, p.ref_high) !== "normal").length;
  const aria = `${name}: ${points.length} result${points.length === 1 ? "" : "s"} from ${points[0].test_date} to ${latest.test_date}. Latest ${latest.value} ${unit}. Printed range ${rangeText(low, high)}. ${outCount} outside the range.`;

  return (
    <figure className="chart" style={{ margin: 0 }} ref={box}>
      <svg viewBox={`0 0 ${W} ${H}`} role="img" aria-label={aria}>
        {ticks.map((t) => (
          <g key={t}>
            <line className="grid-line" x1={L} x2={W - R} y1={y(t)} y2={y(t)} />
            <text className="tick" x={L - 8} y={y(t) + 4} textAnchor="end">
              {t}
            </text>
          </g>
        ))}
        {band}
        <line className="axis" x1={L} x2={W - R} y1={H - B} y2={H - B} />
        {points.length > 1 && <polyline className="line" points={points.map((p, i) => `${x(i)},${y(p.value)}`).join(" ")} />}
        {points.map((p, i) => {
          const s = rangeStatus(p.value, p.ref_low, p.ref_high);
          const out = s === "low" || s === "high";
          return (
            <g key={i}>
              <circle className={`dot ${out ? "out" : ""}`} cx={x(i)} cy={y(p.value)} r="5">
                <title>{`${p.test_date}: ${p.value} ${unit}${out ? ` (${s}, outside the printed range)` : ""}`}</title>
              </circle>
              {showVal[i] && (
                <text className="val" x={x(i)} y={y(p.value) - 10} textAnchor="middle">
                  {p.value}
                </text>
              )}
              {showDate[i] && (
                <text className="tick" x={x(i)} y={H - B + 18} textAnchor={points.length === 1 ? "middle" : i === 0 ? "start" : i === points.length - 1 ? "end" : "middle"}>
                  {fmtDate(p.test_date)}
                </text>
              )}
            </g>
          );
        })}
        <text className="tick" x={L} y={12}>
          {unit}
        </text>
      </svg>
      <figcaption className="legend">
        <span>
          <i className="swatch line" aria-hidden="true" /> {name} <GroupTag test={name} />
        </span>
        {band && (
          <span>
            <i className="swatch band" aria-hidden="true" /> Printed range {rangeText(low, high)} {unit}
          </span>
        )}
        <span>
          <i className="swatch out" aria-hidden="true" /> Outside the printed range
        </span>
      </figcaption>
    </figure>
  );
}

export default function TestChart({ testResults, reports = [] }) {
  const noFile = useMemo(() => new Set(reports.filter((r) => !r.has_file).map((r) => r.report_id)), [reports]);
  const groups = useMemo(() => groupTests(testResults), [testResults]);
  const names = useMemo(
    () => [...groups.keys()].sort((a, b) => groups.get(b).length - groups.get(a).length || a.localeCompare(b)),
    [groups],
  );
  const [chosen, setChosen] = useState(null);
  const name = chosen && groups.has(chosen) ? chosen : names[0];
  if (!name) return null;
  const points = groups.get(name);

  return (
    <section className="card" aria-labelledby="chart-title">
      <div className="chart-head">
        <h2 id="chart-title" className="section-title">
          <LineChart size={20} aria-hidden="true" /> Test results over time
        </h2>
        <label htmlFor="chart-test" className="sr-only">
          Choose a test
        </label>
        <select id="chart-test" value={name} onChange={(e) => setChosen(e.target.value)}>
          {names.map((n) => (
            <option key={n} value={n}>
              {n}{groupOf(n) ? ` · ${tr(groupOf(n).name)}` : ""} ({groups.get(n).length} result{groups.get(n).length === 1 ? "" : "s"})
            </option>
          ))}
        </select>
      </div>
      <Chart name={name} points={points} />
      {points.length === 1 && <p className="small muted">Only one result so far: add another report to see a trend.</p>}
      <details>
        <summary className="small">Show {name} as a table</summary>
        <div className="table-wrap">
          <table>
            <thead>
              <tr>
                <th scope="col">Date</th>
                <th scope="col">Value</th>
                <th scope="col">Printed range</th>
                <th scope="col">Compared</th>
                <th scope="col">Report</th>
              </tr>
            </thead>
            <tbody>
              {[...points].reverse().map((p, i) => (
                <tr key={i}>
                  <td>{p.test_date}</td>
                  <td>
                    {p.value} {p.unit}
                  </td>
                  <td>{rangeText(p.ref_low, p.ref_high)}</td>
                  <td>
                    <RangeBadge value={p.value} low={p.ref_low} high={p.ref_high} />
                  </td>
                  <td>
                    {noFile.has(p.report_id) ? <code title="Typed-in record, no file">{p.report_id}</code> : <ReportLink id={p.report_id} />}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </details>
    </section>
  );
}
