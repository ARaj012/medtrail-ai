import { useCallback, useEffect, useState } from "react";
import { call } from "../api.js";
import { ErrorBox } from "../ui.jsx";
import { Skeleton } from "../shell.jsx";

// Patient: share the record with a doctor through a one-time QR code (the security module's create-consent-qr),
// see every access (list-grants) and end any of them (revoke-grant).

const STATUS = {
  waiting_for_scan: ["Waiting for scan", "warn"],
  waiting_for_nominee: ["Waiting for your emergency contact", "warn"],
  active: ["Active", "bad"],
  expired: ["Expired", "neutral"],
  revoked: ["Cancelled", "neutral"],
};

export const when = (iso) => (iso ? new Date(iso).toLocaleString() : "—");

function minutesLeft(iso) {
  const ms = new Date(iso).getTime() - Date.now();
  return ms > 0 ? Math.ceil(ms / 60000) : 0;
}

export default function ShareAccess() {
  const [qr, setQr] = useState(null); // { token, grant_id, expires_at, token_expires_at, image }
  const [grants, setGrants] = useState(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState(null);
  const [, tick] = useState(0);

  const load = useCallback(async () => {
    try {
      const data = await call("list-grants", {});
      setGrants(data.grants ?? []);
    } catch (e) {
      setError(e);
    }
  }, []);

  useEffect(() => {
    load();
    const t = setInterval(() => tick((n) => n + 1), 30000); // refresh "minutes left"
    return () => clearInterval(t);
  }, [load]);

  async function createQr() {
    setError(null);
    setBusy(true);
    try {
      const data = await call("create-consent-qr", {});
      const { default: QRCode } = await import("qrcode"); // loaded only when a QR is made
      const image = await QRCode.toDataURL(data.token, { width: 260, margin: 2, errorCorrectionLevel: "M" });
      setQr({ ...data, image });
      load();
    } catch (e) {
      setError(e);
    } finally {
      setBusy(false);
    }
  }

  async function revoke(grantId) {
    if (!window.confirm("End this access now? The doctor will no longer see your record.")) return;
    setError(null);
    try {
      await call("revoke-grant", { grant_id: grantId });
      if (qr?.grant_id === grantId) setQr(null);
      load();
    } catch (e) {
      setError(e);
    }
  }

  const qrLeft = qr ? minutesLeft(qr.token_expires_at) : 0;

  return (
    <>
      <section className="card" aria-labelledby="qr-title">
        <h2 id="qr-title">New one-time QR code</h2>
        <p className="muted">
          Show the doctor a QR code. It can be scanned <strong>once</strong>, within <strong>15 minutes</strong>, and
          gives that doctor access to your record for <strong>24 hours</strong>. You can end it at any time below.
        </p>
        <p className="small muted">
          The doctor&apos;s visit list keeps only the date, your age and your sex for this visit, never your name or your reports.
        </p>
        <button type="button" onClick={createQr} disabled={busy}>
          {busy ? "Creating…" : qr ? "Create a new QR code" : "Create QR code"}
        </button>
        {qr && (
          <div className="qr-box">
            {qrLeft > 0 ? (
              <>
                <img src={qr.image} width="260" height="260" alt="Consent QR code for your doctor to scan" />
                <p className="ok" role="status">
                  Scan within {qrLeft} minute(s). Access ends {when(qr.expires_at)}.
                </p>
                <details>
                  <summary>Doctor cannot scan? Show the code as text</summary>
                  <code className="token">{qr.token}</code>
                </details>
                <p className="small muted">This code is shown only once. Do not post it anywhere.</p>
              </>
            ) : (
              <p className="warn-text">This QR code has expired. Create a new one.</p>
            )}
          </div>
        )}
        <ErrorBox error={error} />
      </section>

      <section className="card" aria-labelledby="grants-title">
        <h2 id="grants-title">Who can see my record</h2>
        {!grants ? (
          <Skeleton label="Loading…" lines={3} />
        ) : grants.length === 0 ? (
          <p className="muted">Nobody yet.</p>
        ) : (
          <div className="table-wrap">
            <table>
              <thead>
                <tr>
                  <th scope="col">Status</th>
                  <th scope="col">How</th>
                  <th scope="col">Doctor</th>
                  <th scope="col">Created</th>
                  <th scope="col">Ends</th>
                  <th scope="col">
                    <span className="sr-only">Action</span>
                  </th>
                </tr>
              </thead>
              <tbody>
                {grants.map((g) => {
                  const [label, cls] = STATUS[g.status] ?? [g.status, "neutral"];
                  const open = ["waiting_for_scan", "waiting_for_nominee", "active"].includes(g.status);
                  return (
                    <tr key={g.id}>
                      <td>
                        <span className={`badge ${cls}`}>{label}</span>
                      </td>
                      <td>
                        {g.source === "break_glass" ? "Emergency" : "QR code"}
                        {g.reason && <div className="small muted">Reason: {g.reason}</div>}
                      </td>
                      <td>
                        {g.doctor_registration_number ? (
                          <>
                            {g.doctor_name && <div><strong>Dr. {g.doctor_name}</strong></div>}
                            Reg. no. {g.doctor_registration_number}
                            {g.doctor_hospital && <div className="small muted">{g.doctor_hospital}</div>}
                          </>
                        ) : (
                          <span className="muted">not scanned yet</span>
                        )}
                      </td>
                      <td>{when(g.created_at)}</td>
                      <td>{when(g.revoked_at ?? g.expires_at)}</td>
                      <td>
                        {open && (
                          <button type="button" className="secondary small-btn" onClick={() => revoke(g.id)}>
                            End access
                          </button>
                        )}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </section>
    </>
  );
}
