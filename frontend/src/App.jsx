import { lazy, Suspense, useEffect, useState } from "react";
import { configMissing, supabase } from "./api.js";
import Login from "./Login.jsx";

// Loaded only after login, so the login page stays small and fast.
const PatientApp = lazy(() => import("./patient/PatientApp.jsx"));
const DoctorApp = lazy(() => import("./doctor/DoctorApp.jsx"));

export default function App() {
  const [session, setSession] = useState(undefined); // undefined = still loading

  useEffect(() => {
    if (configMissing) return;
    supabase.auth.getSession().then(({ data }) => setSession(data.session));
    const { data } = supabase.auth.onAuthStateChange((_event, s) => setSession(s));
    return () => data.subscription.unsubscribe();
  }, []);

  if (configMissing) {
    return (
      <main className="container">
        <h1>MedTrail</h1>
        <div className="error" role="alert">
          <p>
            The website is not configured. Copy <code>.env.example</code> to <code>.env</code> and fill in
            VITE_SUPABASE_URL and VITE_SUPABASE_ANON_KEY, then restart <code>npm run dev</code>.
          </p>
        </div>
      </main>
    );
  }

  const role = session?.user?.user_metadata?.role === "doctor" ? "doctor" : "patient";

  return (
    <>
      <a className="skip" href="#main">
        Skip to content
      </a>
      <header className="topbar">
        <div className="container topbar-inner">
          <span className="brand">
            <span aria-hidden="true">✚</span> MedTrail
          </span>
          {session && (
            <div className="who">
              <span className="small">
                {session.user.email} · {role === "doctor" ? "Doctor" : "Patient"}
              </span>
              <button type="button" className="secondary" onClick={() => supabase.auth.signOut()}>
                Log out
              </button>
            </div>
          )}
        </div>
      </header>
      <main id="main" className="container">
        {session === undefined ? (
          <p role="status">Loading…</p>
        ) : !session ? (
          <Login />
        ) : (
          <Suspense fallback={<p role="status">Loading…</p>}>{role === "doctor" ? <DoctorApp /> : <PatientApp />}</Suspense>
        )}
      </main>
      <footer className="container footer small">
        MedTrail · college project · synthetic data only · Screening estimates, not diagnoses. The doctor decides.
      </footer>
    </>
  );
}
