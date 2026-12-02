import { useState } from "react";
import { HeartPulse } from "lucide-react";
import { supabase } from "./api.js";
import { ErrorBox } from "./ui.jsx";

// Email one-time code login. New accounts choose patient or doctor; the role is saved in the
// sign-up metadata and the backend trigger creates the matching patients/doctors row.
export default function Login() {
  const [step, setStep] = useState("email"); // email -> code
  const [email, setEmail] = useState("");
  const [role, setRole] = useState("patient");
  const [regNo, setRegNo] = useState("");
  const [hospital, setHospital] = useState("");
  const [code, setCode] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState(null);
  const [info, setInfo] = useState("");

  async function sendCode(e) {
    e?.preventDefault();
    setError(null);
    setInfo("");
    if (role === "doctor" && !regNo.trim()) {
      setError({ message: "Doctors must enter their registration number." });
      return;
    }
    setBusy(true);
    const data = { role };
    if (role === "doctor") {
      data.registration_number = regNo.trim();
      data.hospital = hospital.trim();
    }
    const { error } = await supabase.auth.signInWithOtp({
      email: email.trim(),
      options: { shouldCreateUser: true, data },
    });
    setBusy(false);
    if (error) return setError(error);
    setStep("code");
    setInfo(`We sent a 6-digit code to ${email.trim()}.`);
  }

  async function verify(e) {
    e.preventDefault();
    setError(null);
    setBusy(true);
    const { error } = await supabase.auth.verifyOtp({ email: email.trim(), token: code.trim(), type: "email" });
    setBusy(false);
    if (error) setError(error);
  }

  return (
    <section className="card narrow" aria-labelledby="login-title">
      <div className="login-hero">
        <span className="empty-icon" aria-hidden="true">
          <HeartPulse size={30} />
        </span>
        <h1 id="login-title">Log in or sign up</h1>
        <p>Your lab reports, trends and risk checks in one place. No password: we email you a 6-digit code.</p>
        <p className="small">Use synthetic test data only.</p>
      </div>

      {step === "email" ? (
        <form onSubmit={sendCode}>
          <label htmlFor="email">Email</label>
          <input
            id="email"
            type="email"
            autoComplete="email"
            required
            value={email}
            onChange={(e) => setEmail(e.target.value)}
          />

          <fieldset>
            <legend>I am a (only used when creating a new account)</legend>
            <label className="inline">
              <input type="radio" name="role" value="patient" checked={role === "patient"} onChange={() => setRole("patient")} />{" "}
              Patient
            </label>
            <label className="inline">
              <input type="radio" name="role" value="doctor" checked={role === "doctor"} onChange={() => setRole("doctor")} />{" "}
              Doctor
            </label>
          </fieldset>

          {role === "doctor" && (
            <>
              <label htmlFor="reg">Medical registration number</label>
              <input id="reg" value={regNo} onChange={(e) => setRegNo(e.target.value)} required />
              <label htmlFor="hospital">Hospital</label>
              <input id="hospital" value={hospital} onChange={(e) => setHospital(e.target.value)} />
              <p className="small muted">New doctor accounts must be verified before they can open records.</p>
            </>
          )}

          <button type="submit" disabled={busy}>
            {busy ? "Sending…" : "Send code"}
          </button>
        </form>
      ) : (
        <form onSubmit={verify}>
          {info && (
            <p className="ok" role="status">
              {info}
            </p>
          )}
          <label htmlFor="code">6-digit code</label>
          <input
            id="code"
            inputMode="numeric"
            autoComplete="one-time-code"
            pattern="[0-9]{6}"
            maxLength={6}
            required
            value={code}
            onChange={(e) => setCode(e.target.value.replace(/\D/g, ""))}
          />
          <div className="row">
            <button type="submit" disabled={busy || code.length !== 6}>
              {busy ? "Checking…" : "Log in"}
            </button>
            <button type="button" className="secondary" onClick={sendCode} disabled={busy}>
              Send a new code
            </button>
            <button
              type="button"
              className="secondary"
              onClick={() => {
                setStep("email");
                setCode("");
                setInfo("");
                setError(null);
              }}
            >
              Change email
            </button>
          </div>
        </form>
      )}
      <ErrorBox error={error} />
    </section>
  );
}
