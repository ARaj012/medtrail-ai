import { useCallback, useEffect, useState } from "react";
import { BadgeCheck, RefreshCw, ShieldOff } from "lucide-react";
import { call } from "../api.js";
import { ErrorBox } from "../ui.jsx";
import { Skeleton, Tile, useToast } from "../shell.jsx";

/** true when the logged-in user is a MedTrail admin (admin-doctors status; never refused). */
export function useIsAdmin() {
  const [isAdmin, setIsAdmin] = useState(false);
  useEffect(() => {
    let alive = true;
    call("admin-doctors", { action: "status" })
      .then((r) => alive && setIsAdmin(!!r?.is_admin))
      .catch(() => alive && setIsAdmin(false));
    return () => {
      alive = false;
    };
  }, []);
  return isAdmin;
}

const dateOf = (iso) => (iso ? new Date(iso).toLocaleDateString(undefined, { day: "numeric", month: "short", year: "numeric" }) : "—");

/** Admin: check doctors' registration details and verify (or withdraw) them. Every change is audited. */
export default function AdminDoctors() {
  const toast = useToast();
  const [doctors, setDoctors] = useState(null);
  const [filter, setFilter] = useState("pending");
  const [busyId, setBusyId] = useState(null);
  const [error, setError] = useState(null);

  const load = useCallback(async () => {
    setError(null);
    try {
      setDoctors((await call("admin-doctors", { action: "list" })).doctors ?? []);
    } catch (err) {
      setError(err);
    }
  }, []);
  useEffect(() => {
    load();
  }, [load]);

  async function setVerified(d, verify) {
    const name = d.display_name ? `Dr. ${d.display_name}` : d.email;
    const msg = verify
      ? `Verify ${name}?\n\nOnly if you found registration number ${d.registration_number} (${d.council}) in the official register and the name matches.`
      : `Withdraw the verification of ${name}?\n\nThey lose access to every patient record at once.`;
    if (!window.confirm(msg)) return;
    setBusyId(d.id);
    setError(null);
    try {
      await call("admin-doctors", { action: verify ? "verify" : "unverify", doctor_id: d.id });
      toast(verify ? `${name} is verified.` : `Verification of ${name} withdrawn.`);
      await load();
    } catch (err) {
      setError(err);
    } finally {
      setBusyId(null);
    }
  }

  if (!doctors) return error ? <ErrorBox error={error} onRetry={load} /> : <Skeleton label="Loading doctors…" tiles={3} lines={4} />;

  const complete = (d) => d.display_name && d.registration_number && d.council;
  const pending = doctors.filter((d) => !d.verified && complete(d));
  const incomplete = doctors.filter((d) => !d.verified && !complete(d));
  const verified = doctors.filter((d) => d.verified);
  const list = { pending, incomplete, verified, all: doctors }[filter];

  return (
    <>
      <ul className="tiles" style={{ listStyle: "none", padding: 0 }} aria-label="Doctor accounts">
        <li style={{ display: "contents" }}>
          <Tile icon={BadgeCheck} value={pending.length} label="Waiting for your check" tone={pending.length ? "bad" : ""} />
        </li>
        <li style={{ display: "contents" }}>
          <Tile icon={ShieldOff} value={incomplete.length} label="Details not filled in yet" />
        </li>
        <li style={{ display: "contents" }}>
          <Tile icon={BadgeCheck} value={verified.length} label="Verified doctors" />
        </li>
      </ul>

      <section className="card" aria-labelledby="adm-title">
        <h2 id="adm-title">Doctor accounts</h2>
        <p className="small muted">
          Before verifying, search the registration number in the official register (National Medical Commission&apos;s Indian Medical Register or the
          state council&apos;s register) and check that the name and council match. Every change is written to the audit log with your account.
        </p>
        <div className="row">
          <label htmlFor="adm-filter" className="inline-label">
            Show
          </label>
          <select id="adm-filter" className="select-auto" value={filter} onChange={(e) => setFilter(e.target.value)}>
            <option value="pending">Waiting for a check ({pending.length})</option>
            <option value="incomplete">Details missing ({incomplete.length})</option>
            <option value="verified">Verified ({verified.length})</option>
            <option value="all">All ({doctors.length})</option>
          </select>
          <span className="spacer" />
          <button type="button" className="secondary" onClick={load}>
            <RefreshCw size={16} aria-hidden="true" /> Refresh
          </button>
        </div>
        <ErrorBox error={error} />
        {list.length === 0 ? (
          <p className="muted">No doctors here.</p>
        ) : (
          <div className="table-wrap">
            <table>
              <thead>
                <tr>
                  <th scope="col">Name</th>
                  <th scope="col">Registration</th>
                  <th scope="col">Hospital</th>
                  <th scope="col">Email</th>
                  <th scope="col">Signed up / changed</th>
                  <th scope="col">Status</th>
                  <th scope="col">
                    <span className="sr-only">Action</span>
                  </th>
                </tr>
              </thead>
              <tbody>
                {list.map((d) => (
                  <tr key={d.id}>
                    <td>{d.display_name ?? <span className="muted">not given</span>}</td>
                    <td>
                      {d.registration_number ?? <span className="muted">—</span>}
                      <div className="small muted">{d.council ?? "council not given"}</div>
                    </td>
                    <td>{d.hospital ?? <span className="muted">—</span>}</td>
                    <td className="small">{d.email}</td>
                    <td className="small">
                      {dateOf(d.created_at)}
                      {d.profile_updated_at && <div className="muted">changed {dateOf(d.profile_updated_at)}</div>}
                    </td>
                    <td>
                      {d.verified ? <span className="badge okb">verified</span> : complete(d) ? <span className="badge warn">waiting</span> : <span className="badge neutral">incomplete</span>}
                    </td>
                    <td>
                      {d.verified ? (
                        <button type="button" className="secondary small-btn" disabled={busyId === d.id} onClick={() => setVerified(d, false)}>
                          Withdraw
                        </button>
                      ) : (
                        <button type="button" className="small-btn" disabled={busyId === d.id || !complete(d)} title={complete(d) ? undefined : "The doctor must fill in their details first"} onClick={() => setVerified(d, true)}>
                          Verify
                        </button>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>
    </>
  );
}
