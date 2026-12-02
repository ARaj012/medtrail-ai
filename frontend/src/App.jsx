import { lazy, Suspense, useEffect, useState } from "react";
import { configMissing, supabase } from "./api.js";
import Login from "./Login.jsx";
import { Brand, Skeleton, ThemeToggle } from "./shell.jsx";
import { LangPicker } from "./i18n.jsx";

// Loaded only after login, so the login page stays small and fast.
const PatientApp = lazy(() => import("./patient/PatientApp.jsx"));
const DoctorApp = lazy(() => import("./doctor/DoctorApp.jsx"));

function SimpleTop() {
  return (
    <header className="topbar">
      <div className="topbar-inner">
        <Brand />
        <span className="spacer" />
        <LangPicker />
        <ThemeToggle />
      </div>
    </header>
  );
}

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
      <>
        <SimpleTop />
        <main className="container" style={{ paddingTop: "2rem" }}>
          <h1>MedTrail</h1>
          <div className="error" role="alert">
            <p>
              The website is not configured. Copy <code>.env.example</code> to <code>.env</code> and fill in
              VITE_SUPABASE_URL and VITE_SUPABASE_ANON_KEY, then restart <code>npm run dev</code>.
            </p>
          </div>
        </main>
      </>
    );
  }

  const skip = (
    <a className="skip" href="#main">
      Skip to content
    </a>
  );

  if (!session) {
    return (
      <>
        {skip}
        <SimpleTop />
        <main id="main" className="login-wrap">
          {session === undefined ? <p role="status">Loading…</p> : <Login />}
        </main>
        <footer className="footer small">MedTrail · college project · synthetic data only · Screening estimates, not diagnoses. The doctor decides.</footer>
      </>
    );
  }

  const doctor = session.user?.user_metadata?.role === "doctor";
  const props = { email: session.user.email, userId: session.user.id };
  return (
    <>
      {skip}
      <Suspense
        fallback={
          <>
            <SimpleTop />
            <main className="container" style={{ paddingTop: "1.5rem" }}>
              <Skeleton label="Loading MedTrail…" tiles={4} lines={3} />
            </main>
          </>
        }
      >
        {doctor ? <DoctorApp {...props} /> : <PatientApp {...props} />}
      </Suspense>
    </>
  );
}
