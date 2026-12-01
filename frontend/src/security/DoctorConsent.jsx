import { useCallback, useEffect, useRef, useState } from "react";
import { call } from "../api.js";
import { ErrorBox } from "../ui.jsx";
import { when } from "./ShareAccess.jsx";

const canScan = typeof window !== "undefined" && "BarcodeDetector" in window && !!navigator.mediaDevices?.getUserMedia;

/** Camera QR scanner (browsers with BarcodeDetector, e.g. Chrome on Android). Otherwise paste the text code. */
function Scanner({ onCode, onClose }) {
  const video = useRef(null);
  const [err, setErr] = useState("");
  useEffect(() => {
    let stream;
    let timer;
    let stopped = false;
    (async () => {
      try {
        stream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: "environment" } });
        if (stopped) return;
        video.current.srcObject = stream;
        await video.current.play();
        const detector = new window.BarcodeDetector({ formats: ["qr_code"] });
        timer = setInterval(async () => {
          const codes = await detector.detect(video.current).catch(() => []);
          if (codes[0]?.rawValue) {
            clearInterval(timer);
            onCode(codes[0].rawValue);
          }
        }, 400);
      } catch {
        setErr("The camera could not be opened. Type the code instead.");
      }
    })();
    return () => {
      stopped = true;
      clearInterval(timer);
      stream?.getTracks().forEach((t) => t.stop());
    };
  }, [onCode]);
  return (
    <div className="scanner">
      <video ref={video} muted playsInline aria-label="Camera view for scanning the QR code" />
      {err && <p className="inline-error">{err}</p>}
      <button type="button" className="secondary" onClick={onClose}>
        Close camera
      </button>
    </div>
  );
}

/** Doctor: redeem a patient's QR (redeem-consent-qr), see active accesses (list-grants), ask for emergency access. */
export default function DoctorConsent({ onOpen, currentPatient }) {
  const [token, setToken] = useState("");
  const [scanning, setScanning] = useState(false);
  const [grants, setGrants] = useState([]);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState(null);
  const [info, setInfo] = useState("");
  const [bgPatient, setBgPatient] = useState("");
  const [reason, setReason] = useState("");
  const [bgError, setBgError] = useState(null);
  const [bgInfo, setBgInfo] = useState("");

  const loadGrants = useCallback(async () => {
    try {
      const data = await call("list-grants", {});
      setGrants(data.grants ?? []);
    } catch {
      setGrants([]); // e.g. not verified: the redeem box shows the real reason
    }
  }, []);
  useEffect(() => {
    loadGrants();
  }, [loadGrants]);

  const redeem = useCallback(
    async (value) => {
      setError(null);
      setInfo("");
      const t = value.trim();
      if (!t) return setError({ message: "Scan the QR code or type the code first." });
      setBusy(true);
      try {
        const data = await call("redeem-consent-qr", { token: t });
        setToken("");
        setInfo(`Access granted until ${when(data.expires_at)}.`);
        loadGrants();
        onOpen(data.patient_id);
      } catch (e) {
        setError(e);
      } finally {
        setBusy(false);
      }
    },
    [loadGrants, onOpen],
  );

  const onCode = useCallback(
    (code) => {
      setScanning(false);
      redeem(code);
    },
    [redeem],
  );

  async function breakGlass(e) {
    e.preventDefault();
    setBgError(null);
    setBgInfo("");
    setBusy(true);
    try {
      const data = await call("request-break-glass", { patient_id: bgPatient.trim(), reason: reason.trim() });
      setBgInfo(
        `Request sent to ${data.nominees_notified} emergency contact(s). They must answer before ${when(data.expires_at)}. ` +
          "When one approves, the patient appears under “Patients you can open now” (press Refresh).",
      );
      setReason("");
    } catch (err) {
      setBgError(err);
    } finally {
      setBusy(false);
    }
  }

  return (
    <>
      <section className="card" aria-labelledby="scan-title">
        <h2 id="scan-title">Scan the patient's consent QR</h2>
        <p className="muted small">The patient shows a QR code on their phone. It works once, within 15 minutes, and gives you 24 hours of access.</p>
        {scanning ? (
          <Scanner onCode={onCode} onClose={() => setScanning(false)} />
        ) : (
          canScan && (
            <button type="button" onClick={() => setScanning(true)} disabled={busy}>
              Scan with camera
            </button>
          )
        )}
        <form
          className="row"
          onSubmit={(e) => {
            e.preventDefault();
            redeem(token);
          }}
        >
          <label htmlFor="qr-token" className="sr-only">
            Code from the QR
          </label>
          <input id="qr-token" className="grow" autoComplete="off" placeholder="…or type / paste the code" value={token} onChange={(e) => setToken(e.target.value)} />
          <button type="submit" disabled={busy}>
            Use code
          </button>
        </form>
        {info && (
          <p className="ok" role="status">
            {info}
          </p>
        )}
        <ErrorBox error={error} />
      </section>

      <section className="card" aria-labelledby="mine-title">
        <h2 id="mine-title">Patients you can open now</h2>
        {grants.length === 0 ? (
          <p className="muted">None.</p>
        ) : (
          <ul className="plain-list">
            {grants.map((g) => (
              <li key={g.id}>
                <code>{g.patient_id}</code> · {g.source === "break_glass" ? <span className="badge bad">emergency</span> : "QR"} · until{" "}
                {when(g.expires_at)}{" "}
                <button type="button" className="secondary small-btn" onClick={() => onOpen(g.patient_id)} disabled={g.patient_id === currentPatient}>
                  Open
                </button>
              </li>
            ))}
          </ul>
        )}
        <button type="button" className="secondary" onClick={loadGrants}>
          Refresh
        </button>
      </section>

      <details className="card">
        <summary>
          <strong>Emergency access (break the glass)</strong>
        </summary>
        <p className="muted small">
          Only when the patient cannot show a QR code. Their emergency contact must approve within 30 minutes; you then
          have 4 hours of access. The patient sees this request and every view in their access log.
        </p>
        <form onSubmit={breakGlass}>
          <label htmlFor="bg-pid">Patient ID</label>
          <input id="bg-pid" required value={bgPatient} onChange={(e) => setBgPatient(e.target.value)} />
          <label htmlFor="bg-reason">Reason (5–500 characters)</label>
          <textarea id="bg-reason" rows={2} required minLength={5} maxLength={500} value={reason} onChange={(e) => setReason(e.target.value)} />
          <button type="submit" disabled={busy}>
            Request emergency access
          </button>
        </form>
        {bgInfo && (
          <p className="ok" role="status">
            {bgInfo}
          </p>
        )}
        <ErrorBox error={bgError} />
      </details>
    </>
  );
}
