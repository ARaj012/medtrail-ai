import { useCallback, useEffect, useState } from "react";
import { call } from "../api.js";
import { ErrorBox } from "../ui.jsx";
import { Skeleton } from "../shell.jsx";
import { when } from "./ShareAccess.jsx";

// Patient: emergency ("break-the-glass") access. Turn it on (update-profile emergency_profile_on) and
// add up to 3 emergency contacts (manage-nominees). In an emergency a verified doctor asks; a verified
// contact approves; the doctor then gets 4 hours of access. Everything is in the access log.
export default function Emergency() {
  const [on, setOn] = useState(null);
  const [nominees, setNominees] = useState(null);
  const [email, setEmail] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState(null);

  const load = useCallback(async () => {
    setError(null);
    try {
      const [p, n] = await Promise.all([call("update-profile", {}), call("manage-nominees", { action: "list" })]);
      setOn(!!p.profile?.emergency_profile_on);
      setNominees(n.nominees ?? []);
    } catch (e) {
      setError(e);
    }
  }, []);
  useEffect(() => {
    load();
  }, [load]);

  async function run(fn) {
    setError(null);
    setBusy(true);
    try {
      await fn();
    } catch (e) {
      setError(e);
    } finally {
      setBusy(false);
    }
  }

  const toggle = () =>
    run(async () => {
      const p = await call("update-profile", { emergency_profile_on: !on });
      setOn(!!p.profile?.emergency_profile_on);
    });
  const add = (e) => {
    e.preventDefault();
    run(async () => {
      const n = await call("manage-nominees", { action: "add", email: email.trim() });
      setNominees(n.nominees ?? []);
      setEmail("");
    });
  };
  const remove = (id) =>
    run(async () => {
      const n = await call("manage-nominees", { action: "remove", nominee_id: id });
      setNominees(n.nominees ?? []);
    });

  if (on === null || nominees === null) return error ? <ErrorBox error={error} onRetry={load} /> : <Skeleton label="Loading…" lines={3} />;

  return (
    <section className="card" aria-labelledby="em-title">
      <h2 id="em-title">Emergency access switch</h2>
      <p className="muted">
        If you cannot show a QR code (for example in an emergency), a verified doctor can ask for access. One of your
        emergency contacts must approve it within 30 minutes; the doctor then sees your record for 4 hours. You see
        every view in your access log and can end it at any time.
      </p>
      <p>
        Emergency access is{" "}
        <span className={`badge ${on ? "okb" : "neutral"}`}>{on ? "ON" : "OFF"}</span>{" "}
        <button type="button" className="secondary" onClick={toggle} disabled={busy}>
          Turn {on ? "off" : "on"}
        </button>
      </p>

      <h2>Emergency contacts ({nominees.length}/3)</h2>
      {nominees.length === 0 ? (
        <p className="muted">None yet.</p>
      ) : (
        <ul className="plain-list">
          {nominees.map((n) => (
            <li key={n.id}>
              <strong>{n.email}</strong>{" "}
              {n.verified ? (
                <span className="badge okb">verified {when(n.verified_at)}</span>
              ) : (
                <span className="badge warn">not verified yet</span>
              )}{" "}
              <button type="button" className="secondary small-btn" onClick={() => remove(n.id)} disabled={busy} aria-label={`Remove ${n.email}`}>
                Remove
              </button>
            </li>
          ))}
        </ul>
      )}
      {nominees.some((n) => !n.verified) && (
        <p className="small note">
          To verify, your contact logs in to MedTrail with their own email (a 6-digit code) and presses “I am an
          emergency contact” on the <em>Contacts</em> page (under Sharing and safety).
        </p>
      )}
      {nominees.length < 3 && (
        <form onSubmit={add} className="row">
          <label htmlFor="nom-email" className="sr-only">
            Contact's email
          </label>
          <input id="nom-email" className="grow" type="email" required placeholder="Contact's email" value={email} onChange={(e) => setEmail(e.target.value)} />
          <button type="submit" disabled={busy}>
            Add contact
          </button>
        </form>
      )}
      <ErrorBox error={error} />
    </section>
  );
}
