import { useState } from "react";
import { call } from "../api.js";
import { Info } from "lucide-react";
import { ErrorBox } from "../ui.jsx";

const today = () => new Date().toISOString().slice(0, 10);

const EMPTY = {
  conditions: { name: "", onset_date: "", end_date: "", status: "active" },
  medications: { name: "", start_date: "", stop_date: "", status: "ongoing" },
  allergies: { substance: "", reaction: "", recorded_date: "" },
  bp_readings: { systolic: "", diastolic: "", date: "" },
};

/** A list of small rows the patient can add to and remove from. */
function ItemList({ title, kind, items, setItems, fields, help }) {
  const update = (i, k, v) => setItems(items.map((it, j) => (j === i ? { ...it, [k]: v } : it)));
  return (
    <fieldset className="items">
      <legend>{title}</legend>
      {help}
      {items.length === 0 && <p className="small muted">None added.</p>}
      {items.map((it, i) => (
        <div className="item-row" key={i}>
          {fields.map(([k, label, type, options, placeholder]) => (
            <div key={k}>
              <label htmlFor={`${kind}-${i}-${k}`}>{label}</label>
              {options ? (
                <select id={`${kind}-${i}-${k}`} value={it[k]} onChange={(e) => update(i, k, e.target.value)}>
                  {options.map((o) => (
                    <option key={o}>{o}</option>
                  ))}
                </select>
              ) : (
                <input
                  id={`${kind}-${i}-${k}`}
                  type={type}
                  max={type === "date" ? today() : undefined}
                  placeholder={placeholder}
                  value={it[k]}
                  onChange={(e) => update(i, k, e.target.value)}
                />
              )}
            </div>
          ))}
          <button type="button" className="secondary small-btn" aria-label={`Remove ${title} ${i + 1}`} onClick={() => setItems(items.filter((_, j) => j !== i))}>
            ✕
          </button>
        </div>
      ))}
      <button type="button" className="secondary" onClick={() => setItems([...items, { ...EMPTY[kind] }])}>
        + Add
      </button>
    </fieldset>
  );
}

export default function VisitForm({ onDone }) {
  const [date, setDate] = useState(today());
  const [facility, setFacility] = useState("");
  const [description, setDescription] = useState("");
  const [conditions, setConditions] = useState([]);
  const [medications, setMedications] = useState([]);
  const [allergies, setAllergies] = useState([]);
  const [bps, setBps] = useState([]);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState(null);
  const [result, setResult] = useState(null);

  async function save(e) {
    e.preventDefault();
    setError(null);
    setBusy(true);
    const orNull = (v) => (v === "" ? null : v);
    try {
      const data = await call("add-visit-record", {
        report_date: date,
        facility: facility.trim() || null,
        description: description.trim() || null,
        conditions: conditions.map((c) => ({ ...c, end_date: orNull(c.end_date) })),
        medications: medications.map((m) => ({ ...m, stop_date: orNull(m.stop_date) })),
        allergies: allergies.map((a) => ({ ...a, reaction: orNull(a.reaction) })),
        bp_readings: bps.map((b) => ({ systolic: Number(b.systolic), diastolic: Number(b.diastolic), date: b.date })),
      });
      setResult(data);
    } catch (err) {
      setError(err);
    } finally {
      setBusy(false);
    }
  }

  if (result) {
    const s = result.saved ?? {};
    return (
      <section className="card">
        <h2>Visit saved ✓</h2>
        <p className="ok" role="status">
          Saved as {result.report_id}: {s.conditions ?? 0} condition(s), {s.medications ?? 0} medicine(s), {s.allergies ?? 0} allergy(ies),{" "}
          {s.bp_readings ?? 0} BP reading(s).
        </p>
        <button type="button" onClick={onDone}>
          Go to dashboard
        </button>
      </section>
    );
  }

  return (
    <section className="card" aria-labelledby="visit-title">
      <h2 id="visit-title">Visit details</h2>
      <p className="muted">
        Type in what a prescription or discharge summary says. Dates must be real dates; nothing is guessed. Do not type
        names or phone numbers.
      </p>
      <form onSubmit={save}>
        <div className="grid">
          <div>
            <label htmlFor="vdate">Visit date</label>
            <input id="vdate" type="date" max={today()} required value={date} onChange={(e) => setDate(e.target.value)} />
          </div>
          <div>
            <label htmlFor="vfac">Clinic / hospital (optional)</label>
            <input id="vfac" value={facility} onChange={(e) => setFacility(e.target.value)} />
          </div>
          <div className="span2">
            <label htmlFor="vdesc">Description (optional)</label>
            <input id="vdesc" value={description} onChange={(e) => setDescription(e.target.value)} />
          </div>
        </div>
        <ItemList
          title="Conditions (diagnoses)"
          kind="conditions"
          items={conditions}
          setItems={setConditions}
          help={
            <div className="callout small">
              <Info size={16} aria-hidden="true" />
              <div>
                <p>
                  You can record <strong>any illness</strong> the doctor wrote down, for example: Typhoid fever, Malaria,
                  Dengue, Viral fever, Type 2 diabetes.
                </p>
                <p style={{ marginTop: "0.3rem" }}>
                  When an illness is cured, give it an <strong>“Until” date</strong> and the status{" "}
                  <strong>resolved</strong>. Long-term illnesses stay <strong>active</strong>.
                </p>
              </div>
            </div>
          }
          fields={[
            ["name", "Name", "text", null, "e.g. Typhoid fever"],
            ["onset_date", "Since", "date"],
            ["end_date", "Until (optional)", "date"],
            ["status", "Status", null, ["active", "resolved"]],
          ]}
        />
        <ItemList
          title="Medicines"
          kind="medications"
          items={medications}
          setItems={setMedications}
          fields={[
            ["name", "Name and dose", "text"],
            ["start_date", "Started", "date"],
            ["stop_date", "Stopped (optional)", "date"],
            ["status", "Status", null, ["ongoing", "stopped"]],
          ]}
        />
        <ItemList
          title="Allergies"
          kind="allergies"
          items={allergies}
          setItems={setAllergies}
          fields={[
            ["substance", "Substance", "text"],
            ["reaction", "Reaction (optional)", "text"],
            ["recorded_date", "Recorded on", "date"],
          ]}
        />
        <ItemList
          title="Blood pressure readings"
          kind="bp_readings"
          items={bps}
          setItems={setBps}
          fields={[
            ["systolic", "Systolic", "number"],
            ["diastolic", "Diastolic", "number"],
            ["date", "Date", "date"],
          ]}
        />
        <button type="submit" disabled={busy}>
          {busy ? "Saving…" : "Save visit"}
        </button>
      </form>
      <ErrorBox error={error} />
    </section>
  );
}
