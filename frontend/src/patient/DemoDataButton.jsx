import { useState } from "react";
import { Database } from "lucide-react";
import { call } from "../api.js";
import { ErrorBox } from "../ui.jsx";
import { useToast } from "../shell.jsx";

export const DEMO_LABEL = "Fills this account with SYNTHETIC demo history (not real data).";

/** Calls load-demo-data (works only on an EMPTY patient account). onLoaded runs after success. */
export default function DemoDataButton({ onLoaded, secondary }) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState(null);
  const toast = useToast();

  async function load() {
    setError(null);
    setBusy(true);
    try {
      const r = await call("load-demo-data", {});
      toast(`Demo data added: ${r.reports} reports and ${r.test_results} test results (synthetic). Analysing now…`);
      onLoaded?.(r);
    } catch (e) {
      setError(e);
    } finally {
      setBusy(false);
    }
  }

  return (
    <div>
      <button type="button" className={secondary ? "secondary" : ""} onClick={load} disabled={busy} aria-describedby="demo-label">
        <Database size={18} aria-hidden="true" />
        {busy ? "Adding demo data…" : "Load demo data"}
      </button>
      <p id="demo-label" className="small muted" style={{ margin: "0.35rem 0 0" }}>
        {DEMO_LABEL}
      </p>
      <ErrorBox error={error} />
    </div>
  );
}
