import { useCallback, useEffect, useRef, useState } from "react";
import { call } from "../api.js";
import { ErrorBox } from "../ui.jsx";
import { when } from "./ShareAccess.jsx";
import { cameraAvailable, decodeFile, decodeFrom } from "./qrScan.js";

const CAMERA_ERRORS = {
  NotAllowedError: "Camera permission was refused. Allow the camera in the browser, or use “Scan from a photo”.",
  NotFoundError: "No camera was found on this device. Use “Scan from a photo” or type the code.",
  NotReadableError: "The camera is busy in another app. Close it and try again.",
};

/** Live camera QR scanner: jsQR reads a frame every 250 ms (works in every modern browser over https/localhost). */
function Scanner({ onCode, onClose }) {
  const video = useRef(null);
  const [err, setErr] = useState("");
  const [ready, setReady] = useState(false);
  useEffect(() => {
    let stream;
    let timer;
    let stopped = false;
    (async () => {
      try {
        stream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: { ideal: "environment" } }, audio: false });
        if (stopped) return stream.getTracks().forEach((t) => t.stop());
        const v = video.current;
        v.srcObject = stream;
        await v.play();
        setReady(true);
        timer = setInterval(() => {
          if (v.readyState < 2) return;
          const text = decodeFrom(v, v.videoWidth, v.videoHeight);
          if (text) {
            clearInterval(timer);
            onCode(text);
          }
        }, 250);
      } catch (e) {
        setErr(CAMERA_ERRORS[e?.name] ?? "The camera could not be opened. Use “Scan from a photo” or type the code.");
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
      {ready && !err && (
        <p className="small muted" role="status">
          Point the camera at the patient's QR code…
        </p>
      )}
      {err && (
        <p className="inline-error" role="alert">
          {err}
        </p>
      )}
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
          <div className="row">
            {cameraAvailable() && (
              <button type="button" onClick={() => setScanning(true)} disabled={busy}>
                Scan with camera
              </button>
            )}
            <input
              id="qr-photo"
              className="sr-only"
              type="file"
              accept="image/*"
              onChange={async (e) => {
                const file = e.target.files?.[0];
                e.target.value = "";
                if (!file) return;
                setError(null);
                try {
                  const text = await decodeFile(file);
                  if (text) redeem(text);
                  else setError({ message: "No QR code was found in that photo. Take it closer and straight on, or type the code." });
                } catch {
                  setError({ message: "That file could not be read as an image." });
                }
              }}
            />
            <label className="button-like" htmlFor="qr-photo">
              Scan from a photo
            </label>
          </div>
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
