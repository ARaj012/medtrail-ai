import { useCallback, useEffect, useState } from "react";
import { Droplet, HeartPulse, Info, Printer, Siren, UserRound } from "lucide-react";
import { call } from "../api.js";
import { ErrorBox } from "../ui.jsx";
import { Skeleton } from "../shell.jsx";

// Shortens a list to fit the small card, and SAYS how many were left out (never hides them silently).
// The "(disorder)"/"(finding)" tags are coding labels from the record system, not part of the name.
const tidy = (s) => String(s).replace(/\s*\((disorder|finding|situation)\)\s*$/i, "");
function list(items, max = 80) {
  if (!items.length) return "None recorded";
  const shown = [];
  let len = 0;
  for (const it of items.map(tidy)) {
    if (shown.length && len + it.length > max) break;
    shown.push(it.length > max ? `${it.slice(0, max - 1)}…` : it);
    len += it.length + 2;
  }
  const rest = items.length - shown.length;
  return shown.join(", ") + (rest ? ` +${rest} more` : "");
}

/** Wallet-size emergency card from get-records (+ the number of emergency contacts). Printed with @media print. */
export default function EmergencyCard({ userId, goTo }) {
  const [records, setRecords] = useState(null);
  const [contacts, setContacts] = useState(null);
  const [error, setError] = useState(null);

  const load = useCallback(async () => {
    setError(null);
    try {
      const [r, n] = await Promise.all([call("get-records", {}), call("manage-nominees", { action: "list" })]);
      setRecords(r);
      setContacts(n.nominees ?? []);
    } catch (e) {
      setError(e);
    }
  }, []);
  useEffect(() => {
    load();
  }, [load]);

  if (!records) return error ? <ErrorBox error={error} onRetry={load} /> : <Skeleton label="Loading your card…" lines={4} />;

  const p = records.profile ?? {};
  const allergies = (records.allergies ?? []).map((a) => (a.reaction ? `${a.substance} (${a.reaction})` : a.substance));
  const conditions = [...new Set((records.conditions ?? []).filter((c) => c.status === "active").map((c) => c.name))];
  const medicines = [...new Set((records.medications ?? []).filter((m) => m.status === "ongoing").map((m) => m.name))];
  const verified = contacts.filter((c) => c.verified).length;
  const emergencyOn = !!p.emergency_profile_on;

  return (
    <div className="card-grid">
      <div>
        <div className="print-cut">
          <article className="wallet" aria-label="Emergency health card">
            <div className="wallet-top">
              <span>
                <HeartPulse size={16} aria-hidden="true" /> MedTrail · Emergency card
              </span>
              <span className="wallet-blood">
                <Droplet size={14} aria-hidden="true" />
                <span style={{ opacity: 0.85 }}>Blood</span>
                <strong>{p.blood_group ?? "—"}</strong>
              </span>
            </div>
            <dl>
              <dt>Allergies</dt>
              <dd>{list(allergies)}</dd>
              <dt>Conditions</dt>
              <dd>{list(conditions)}</dd>
              <dt>Medicines</dt>
              <dd>{list(medicines, 70)}</dd>
              <dt>Emergency access</dt>
              <dd>
                {emergencyOn ? "ON" : "OFF"} · {contacts.length} contact{contacts.length === 1 ? "" : "s"} ({verified} confirmed)
              </dd>
            </dl>
            <div className="wallet-foot">
              <span>
                Patient ID <code>{userId}</code>
              </span>
              <span>Synthetic data</span>
            </div>
          </article>
        </div>
        <div className="row no-print">
          <button type="button" onClick={() => window.print()}>
            <Printer size={18} aria-hidden="true" /> Print card
          </button>
        </div>
      </div>

      <section className="card no-print" aria-labelledby="card-help">
        <h2 id="card-help" className="section-title">
          <Info size={20} aria-hidden="true" /> About this card
        </h2>
        <p>
          Print it, cut along the dashed line and keep it in your wallet. It shows only what is saved in MedTrail. Doctors
          can use the patient ID to ask for emergency access.
        </p>
        <ul className="plain-list">
          <li>
            Blood group: <strong>{p.blood_group ?? "not given"}</strong>{" "}
            {!p.blood_group && (
              <button type="button" className="secondary small-btn" onClick={() => goTo("profile")}>
                <UserRound size={14} aria-hidden="true" /> Add it in Profile
              </button>
            )}
          </li>
          <li>
            Allergies: <strong>{allergies.length}</strong>, active conditions: <strong>{conditions.length}</strong>, ongoing
            medicines: <strong>{medicines.length}</strong>
          </li>
          <li>
            Emergency access:{" "}
            <span className={`badge ${emergencyOn ? "okb" : "neutral"}`}>{emergencyOn ? "ON" : "OFF"}</span> with{" "}
            {contacts.length} contact(s), {verified} confirmed{" "}
            <button type="button" className="secondary small-btn" onClick={() => goTo("emergency")}>
              <Siren size={14} aria-hidden="true" /> Change
            </button>
          </li>
        </ul>
        <p className="small">
          Long lists end with “+N more”: the full lists are on the <strong>Doctor summary</strong> page.
        </p>
        <p className="small muted">Printing tip: choose “Actual size” (100%) so the card is 85.6 × 54 mm, like a bank card.</p>
      </section>
    </div>
  );
}
