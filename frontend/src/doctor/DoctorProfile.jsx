import { useEffect, useState } from "react";
import { BadgeCheck, Clock, Save, ShieldCheck } from "lucide-react";
import { call } from "../api.js";
import { ErrorBox } from "../ui.jsx";
import { Skeleton, useToast } from "../shell.jsx";

// Suggestions only (free text is allowed): the national commission and some state councils.
const COUNCILS = [
  "National Medical Commission",
  "Karnataka Medical Council",
  "Maharashtra Medical Council",
  "Tamil Nadu Medical Council",
  "Delhi Medical Council",
  "Andhra Pradesh Medical Council",
  "Telangana State Medical Council",
  "West Bengal Medical Council",
  "Uttar Pradesh Medical Council",
  "Gujarat Medical Council",
  "Rajasthan Medical Council",
];

/** Verified / waiting badge used on the profile and the dashboard. */
export function VerificationBadge({ verified }) {
  return verified ? (
    <span className="badge okb">
      <BadgeCheck size={14} aria-hidden="true" /> Verified doctor
    </span>
  ) : (
    <span className="badge warn">
      <Clock size={14} aria-hidden="true" /> Waiting for verification
    </span>
  );
}

/** Doctor: own profile (name as registered, registration number, council, hospital) and verification status. */
export default function DoctorProfile({ onSaved }) {
  const toast = useToast();
  const [profile, setProfile] = useState(null);
  const [form, setForm] = useState({ display_name: "", registration_number: "", council: "", hospital: "" });
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState(null);
  const [loadError, setLoadError] = useState(null);

  async function load() {
    setLoadError(null);
    try {
      const { profile: p } = await call("doctor-profile", {});
      setProfile(p);
      setForm({
        display_name: p.display_name ?? "",
        registration_number: p.registration_number ?? "",
        council: p.council ?? "",
        hospital: p.hospital ?? "",
      });
    } catch (err) {
      setLoadError(err);
    }
  }
  useEffect(() => {
    load();
  }, []);

  if (!profile) return loadError ? <ErrorBox error={loadError} onRetry={load} /> : <Skeleton label="Loading your profile…" lines={4} />;

  const identityChanged =
    profile.verified &&
    (form.display_name.trim() !== (profile.display_name ?? "") ||
      form.registration_number.trim().toUpperCase() !== (profile.registration_number ?? "").toUpperCase() ||
      form.council.trim() !== (profile.council ?? ""));
  const complete = profile.display_name && profile.registration_number && profile.council;

  async function save(e) {
    e.preventDefault();
    if (identityChanged && !window.confirm("Changing your name, registration number or council removes your verification until an admin checks the new details. Continue?")) return;
    setBusy(true);
    setError(null);
    try {
      const r = await call("doctor-profile", form);
      setProfile(r.profile);
      toast(r.verification_reset ? "Saved. Your verification was removed until an admin checks the new details." : "Profile saved.", r.verification_reset ? "warn" : "ok");
      onSaved?.(r.profile);
    } catch (err) {
      setError(err);
    } finally {
      setBusy(false);
    }
  }

  const set = (k) => (e) => setForm({ ...form, [k]: e.target.value });

  return (
    <>
      <section className={`card verify-card ${profile.verified ? "is-ok" : "is-wait"}`} aria-labelledby="ver-title">
        <h2 id="ver-title" className="section-title">
          <ShieldCheck size={20} aria-hidden="true" /> Verification <VerificationBadge verified={profile.verified} />
        </h2>
        {profile.verified ? (
          <p>An admin checked your registration. You can open a patient's record when the patient gives consent (QR code or emergency access).</p>
        ) : (
          <>
            <p>
              Until an admin verifies you, you cannot open any patient's record. {complete ? "Your details are complete: an admin will check them." : "First fill in all the details below."}
            </p>
            <ol className="steps small">
              <li>You enter your name as registered, your registration number and the council that registered you.</li>
              <li>
                A MedTrail admin looks up the number in the official register of doctors (the National Medical Commission&apos;s Indian Medical
                Register, or your state council&apos;s register) and checks that the name matches.
              </li>
              <li>If it matches, the admin verifies your account. If you later change these details, the check is done again.</li>
            </ol>
          </>
        )}
      </section>

      <section className="card" aria-labelledby="prof-title">
        <h2 id="prof-title">My details</h2>
        <form onSubmit={save} className="form-grid">
          <div>
            <label htmlFor="dp-name">Name as in the medical register</label>
            <input id="dp-name" required minLength={2} maxLength={80} autoComplete="name" value={form.display_name} onChange={set("display_name")} placeholder="e.g. Asha Rao" />
          </div>
          <div>
            <label htmlFor="dp-reg">Medical registration number</label>
            <input id="dp-reg" required maxLength={30} pattern="[A-Za-z0-9][A-Za-z0-9/ .\-]{1,29}" value={form.registration_number} onChange={set("registration_number")} placeholder="e.g. KMC 123456" />
          </div>
          <div>
            <label htmlFor="dp-council">Council that registered you</label>
            <input id="dp-council" required minLength={2} maxLength={80} list="councils" value={form.council} onChange={set("council")} placeholder="e.g. Karnataka Medical Council" />
            <datalist id="councils">
              {COUNCILS.map((c) => (
                <option key={c} value={c} />
              ))}
            </datalist>
          </div>
          <div>
            <label htmlFor="dp-hosp">Hospital or clinic (optional)</label>
            <input id="dp-hosp" maxLength={120} value={form.hospital} onChange={set("hospital")} placeholder="e.g. City Hospital, Bengaluru" />
          </div>
          {identityChanged && (
            <p className="warn-text small full">Saving this removes your verification until an admin checks the new details.</p>
          )}
          <div className="full">
            <button type="submit" disabled={busy}>
              <Save size={18} aria-hidden="true" /> {busy ? "Saving…" : "Save details"}
            </button>
          </div>
        </form>
        <ErrorBox error={error} />
        <p className="small muted">
          Patients see your name, registration number and hospital next to your notes and in their list of doctors. Your email is never shown to patients.
        </p>
      </section>
    </>
  );
}
