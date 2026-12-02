import { useEffect, useState } from "react";
import { call } from "../api.js";
import { ErrorBox } from "../ui.jsx";
import { Skeleton, useToast } from "../shell.jsx";
import DemoDataButton from "./DemoDataButton.jsx";

const NUMBER_FIELDS = ["age", "height_cm", "weight_kg", "systolic_bp", "diastolic_bp"];
const GROUPS = ["A+", "A-", "B+", "B-", "AB+", "AB-", "O+", "O-"];

function toForm(p) {
  const f = {};
  for (const k of [...NUMBER_FIELDS, "sex", "bp_date", "blood_group"]) f[k] = p?.[k] ?? "";
  f.pregnant = !!p?.pregnant;
  f.emergency_profile_on = !!p?.emergency_profile_on;
  return f;
}

export default function ProfileForm({ onDemoLoaded }) {
  const toast = useToast();
  const [form, setForm] = useState(null);
  const [error, setError] = useState(null);
  const [saving, setSaving] = useState(false);
  const [saved, setSaved] = useState(false);

  async function load() {
    setError(null);
    try {
      const data = await call("update-profile", {});
      setForm(toForm(data.profile));
    } catch (e) {
      setError(e);
    }
  }
  useEffect(() => {
    load();
  }, []);

  const set = (k) => (e) => {
    setSaved(false);
    setForm({ ...form, [k]: e.target.type === "checkbox" ? e.target.checked : e.target.value });
  };

  async function save(e) {
    e.preventDefault();
    setError(null);
    setSaved(false);
    const body = {};
    for (const k of NUMBER_FIELDS) body[k] = form[k] === "" ? null : Number(form[k]);
    body.sex = form.sex || null;
    body.bp_date = form.bp_date || null;
    body.blood_group = form.blood_group || null;
    body.pregnant = form.sex === "male" ? false : form.pregnant;
    body.emergency_profile_on = form.emergency_profile_on;
    setSaving(true);
    try {
      const data = await call("update-profile", body);
      setForm(toForm(data.profile));
      setSaved(true);
      toast("Profile saved.");
    } catch (e) {
      setError(e);
    } finally {
      setSaving(false);
    }
  }

  if (!form) return error ? <ErrorBox error={error} onRetry={load} /> : <Skeleton label="Loading your profile…" lines={5} />;

  return (
    <>
    <section className="card" aria-labelledby="profile-title">
      <h2 id="profile-title">Your details</h2>
      <p className="muted">
        Age, sex, height, weight and blood pressure are needed for the risk estimates. We never store your name,
        phone number or address.
      </p>
      <form onSubmit={save} className="grid">
        <div>
          <label htmlFor="age">Age (years)</label>
          <input id="age" type="number" min="0" max="120" step="1" value={form.age} onChange={set("age")} />
        </div>
        <div>
          <label htmlFor="sex">Sex</label>
          <select id="sex" value={form.sex} onChange={set("sex")}>
            <option value="">— choose —</option>
            <option value="female">Female</option>
            <option value="male">Male</option>
          </select>
        </div>
        <div>
          <label htmlFor="height">Height (cm)</label>
          <input id="height" type="number" min="30" max="250" step="0.1" value={form.height_cm} onChange={set("height_cm")} />
        </div>
        <div>
          <label htmlFor="weight">Weight (kg)</label>
          <input id="weight" type="number" min="1" max="400" step="0.1" value={form.weight_kg} onChange={set("weight_kg")} />
        </div>
        <div>
          <label htmlFor="sys">Latest BP: systolic (top number)</label>
          <input id="sys" type="number" min="50" max="300" step="1" value={form.systolic_bp} onChange={set("systolic_bp")} />
        </div>
        <div>
          <label htmlFor="dia">Latest BP: diastolic (bottom number)</label>
          <input id="dia" type="number" min="20" max="200" step="1" value={form.diastolic_bp} onChange={set("diastolic_bp")} />
        </div>
        <div>
          <label htmlFor="bpdate">BP measured on</label>
          <input id="bpdate" type="date" value={form.bp_date} onChange={set("bp_date")} />
        </div>
        <div>
          <label htmlFor="bg">Blood group</label>
          <select id="bg" value={form.blood_group} onChange={set("blood_group")}>
            <option value="">— choose —</option>
            {GROUPS.map((g) => (
              <option key={g}>{g}</option>
            ))}
          </select>
        </div>
        {form.sex === "female" && (
          <label className="inline span2">
            <input type="checkbox" checked={form.pregnant} onChange={set("pregnant")} /> I am pregnant
          </label>
        )}
        <label className="inline span2">
          <input type="checkbox" checked={form.emergency_profile_on} onChange={set("emergency_profile_on")} /> Emergency
          profile on
        </label>
        <div className="span2 row">
          <button type="submit" disabled={saving}>
            {saving ? "Saving…" : "Save profile"}
          </button>
          {saved && (
            <span className="ok" role="status">
              Saved ✓
            </span>
          )}
        </div>
      </form>
      <ErrorBox error={error} />
    </section>
    <section className="card" aria-labelledby="demo-title">
      <h2 id="demo-title">Demo</h2>
      <p className="muted">
        Want to see MedTrail with a longer history? This works only while your account has no reports yet. Afterwards the
        dashboard analyses the demo history straight away.
      </p>
      <DemoDataButton onLoaded={onDemoLoaded} secondary />
    </section>
    </>
  );
}
