import { useCallback, useEffect, useState } from "react";
import { call } from "../api.js";
import { ErrorBox } from "../ui.jsx";
import { when } from "./ShareAccess.jsx";

// Any logged-in user who was named as an emergency contact (nominee-respond):
// confirm once, then approve or deny a doctor's emergency request within 30 minutes.
export default function NomineePanel() {
  const [requests, setRequests] = useState(null);
  const [info, setInfo] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState(null);

  const load = useCallback(async () => {
    setError(null);
    try {
      const data = await call("nominee-respond", { action: "list" });
      setRequests(data.requests ?? []);
    } catch (e) {
      if (e.code === "not_nominee") setRequests([]);
      else setError(e);
    }
  }, []);
  useEffect(() => {
    load();
  }, [load]);

  async function confirm() {
    setError(null);
    setInfo("");
    setBusy(true);
    try {
      const data = await call("nominee-respond", { action: "confirm" });
      setInfo(`Thank you. You are now a verified emergency contact for ${data.confirmed} patient(s).`);
      load();
    } catch (e) {
      setError(e);
    } finally {
      setBusy(false);
    }
  }

  async function answer(requestId, action) {
    if (action === "approve" && !window.confirm("Give this doctor 4 hours of access to the patient's record?")) return;
    setError(null);
    setInfo("");
    setBusy(true);
    try {
      const data = await call("nominee-respond", { action, request_id: requestId });
      setInfo(data.approved ? `Approved. The doctor has access until ${when(data.expires_at)}.` : "Denied. The doctor has no access.");
      load();
    } catch (e) {
      setError(e);
    } finally {
      setBusy(false);
    }
  }

  return (
    <section className="card" aria-labelledby="nom-title">
      <h2 id="nom-title">Confirm you are a contact</h2>
      <p className="muted">
        If a patient added your email as their emergency contact, confirm it here once. When a doctor asks for
        emergency access, the request appears below and you can approve or deny it.
      </p>
      <button type="button" onClick={confirm} disabled={busy}>
        I am an emergency contact
      </button>
      {info && (
        <p className="ok" role="status">
          {info}
        </p>
      )}
      <h2>Requests waiting for your answer</h2>
      {requests === null ? (
        <p className="muted">Loading…</p>
      ) : requests.length === 0 ? (
        <p className="muted">None.</p>
      ) : (
        <ul className="plain-list">
          {requests.map((r) => (
            <li key={r.request_id} className="risk">
              <p>
                <strong>Doctor</strong> reg. no. {r.doctor_registration_number ?? "—"}
                {r.doctor_hospital ? `, ${r.doctor_hospital}` : ""}
              </p>
              <p>Reason: {r.reason}</p>
              <p className="small muted">
                Asked {when(r.created_at)} · answer before {when(r.expires_at)}
              </p>
              <div className="row">
                <button type="button" onClick={() => answer(r.request_id, "approve")} disabled={busy}>
                  Approve (4 hours)
                </button>
                <button type="button" className="secondary" onClick={() => answer(r.request_id, "deny")} disabled={busy}>
                  Deny
                </button>
              </div>
            </li>
          ))}
        </ul>
      )}
      <button type="button" className="secondary" onClick={load} disabled={busy}>
        Refresh
      </button>
      <ErrorBox error={error} />
    </section>
  );
}
