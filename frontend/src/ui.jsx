import { useState } from "react";
import { AlertTriangle } from "lucide-react";
import { getReportLink, supabase } from "./api.js";
import { FRIENDLY } from "./security/friendly.js";
import { groupOf, tr } from "./content.js";
import { pick, useLang, WORDS } from "./i18n.jsx";

/** A small plain-language group label after a test name ("Kidney test"); nothing for unknown tests. */
export function GroupTag({ test, lang: given }) {
  const [current] = useLang();
  const lang = given ?? current;
  const g = groupOf(test);
  if (!g) return null;
  return (
    <span className="group-tag" lang={lang}>
      {tr(g.name, lang)}
    </span>
  );
}

/** Test name followed by its plain group label. */
export function TestName({ name, lang }) {
  return (
    <>
      {name} <GroupTag test={name} lang={lang} />
    </>
  );
}

/** Positive (red) / Negative (green) / Equivocal (amber), exactly as printed on the report. */
export function WordBadge({ result, lang: given }) {
  const [current] = useLang();
  const lang = given ?? current;
  if (!result) return <span className="badge warn">?</span>;
  const cls = { positive: "bad", negative: "okb", equivocal: "warn" }[result] ?? "warn";
  return <span className={`badge ${cls}`}>{pick(WORDS[result], lang) || result}</span>;
}

export const DISCLAIMER = "Screening estimates, not diagnoses. The doctor decides.";

export function Disclaimer() {
  return (
    <p className="disclaimer" role="note">
      <AlertTriangle size={18} aria-hidden="true" />
      <strong>{DISCLAIMER}</strong>
    </p>
  );
}

/** Shows the backend's error message. */
export function ErrorBox({ error, onRetry }) {
  if (!error) return null;
  return (
    <div className="error" role="alert">
      {error.code && FRIENDLY[error.code] && (
        <p>
          <strong>{FRIENDLY[error.code]}</strong>
        </p>
      )}
      <p>{error.message || String(error)}</p>
      {error.code && (
        <p className="small">
          Code: {error.code}
          {error.status ? ` (HTTP ${error.status})` : ""}
        </p>
      )}
      {error.status === 401 ? (
        <button type="button" onClick={() => supabase.auth.signOut()}>
          Log in again
        </button>
      ) : (
        onRetry && (
          <button type="button" onClick={onRetry}>
            Try again
          </button>
        )
      )}
    </div>
  );
}

/**
 * A report id that opens the original file. Click 1 asks the backend for a 5-minute signed link
 * (get-report-file); a normal "Open file" link then appears, so no pop-up blocker gets in the way.
 */
export function ReportLink({ id }) {
  const [err, setErr] = useState(null);
  const [busy, setBusy] = useState(false);
  const [link, setLink] = useState(null);
  return (
    <span className="report-link">
      <button
        type="button"
        className="linklike"
        aria-label={`Get the file of report ${id}`}
        title="Get a link to the original report (works for 5 minutes)"
        disabled={busy}
        onClick={async () => {
          setErr(null);
          setBusy(true);
          try {
            const data = await getReportLink(id);
            setLink(data.signed_url);
            setTimeout(() => setLink(null), (data.expires_in ?? 300) * 1000 - 5000);
          } catch (e) {
            setErr(e);
          } finally {
            setBusy(false);
          }
        }}
      >
        {id}
      </button>
      {link && (
        <>
          {" "}
          <a className="open-file" href={link} target="_blank" rel="noopener noreferrer" aria-label={`Open file of report ${id} (new tab)`}>
            Open file ↗
          </a>
        </>
      )}
      {err && (
        <span className="inline-error" role="alert">
          {" "}
          ({err.message})
        </span>
      )}
    </span>
  );
}

export function ReportLinks({ ids }) {
  if (!ids?.length) return null;
  const unique = [...new Set(ids.filter(Boolean).map(String))];
  return (
    <span className="sources">
      Sources:{" "}
      {unique.map((id, i) => (
        <span key={id}>
          {i > 0 && ", "}
          {/^R-[0-9a-f]{12}$/.test(id) ? <ReportLink id={id} /> : id === "profile" ? "your profile" : id}
        </span>
      ))}
    </span>
  );
}

/** Shows text with "[R-xxxx]" references turned into report links. */
export function TextWithSources({ text }) {
  if (!text) return null;
  const parts = text.split(/(R-[0-9a-f]{12})/g);
  return (
    <>
      {parts.map((p, i) => (/^R-[0-9a-f]{12}$/.test(p) ? <ReportLink key={i} id={p} /> : <span key={i}>{p}</span>))}
    </>
  );
}

export function Spinner({ label }) {
  return (
    <p className="busy" role="status" aria-live="polite">
      <span className="spinner" aria-hidden="true" /> {label}
    </p>
  );
}

/** A date as YYYY-MM-DD in the user's OWN time zone (toISOString would give the UTC date, which in India
 *  is still "yesterday" between midnight and 5:30 AM). */
export function localDate(d = new Date()) {
  const pad = (n) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
}

export function rangeText(low, high) {
  if (low == null && high == null) return "—";
  if (low == null) return `< ${high}`;
  if (high == null) return `> ${low}`;
  return `${low} – ${high}`;
}

/** Low / Normal / High against the range PRINTED on the report (a plain comparison, not a diagnosis).
 *  Works with the editable strings of the confirm screen ("" means no range). */
export function rangeStatus(value, low, high) {
  const num = (x) => (x === null || x === undefined || String(x).trim() === "" ? null : Number(x));
  const v = num(value), lo = num(low), hi = num(high);
  if (v === null || Number.isNaN(v) || (lo === null && hi === null)) return null;
  if (lo !== null && v < lo) return "low";
  if (hi !== null && v > hi) return "high";
  return "normal";
}

export function RangeBadge({ value, low, high }) {
  const s = rangeStatus(value, low, high);
  if (!s) return <span className="badge neutral" title="No range printed on the report">no range</span>;
  const label = { low: "Low", normal: "Normal", high: "High" }[s];
  return (
    <span className={`badge ${s === "normal" ? "okb" : "bad"}`} title="Compared with the range printed on your report">
      {label}
    </span>
  );
}

export function outOfRange(r) {
  const v = Number(r.value);
  if (r.ref_low != null && v < Number(r.ref_low)) return "low";
  if (r.ref_high != null && v > Number(r.ref_high)) return "high";
  return null;
}
