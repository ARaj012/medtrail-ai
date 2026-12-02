import { createContext, useCallback, useContext, useEffect, useRef, useState } from "react";
import { CheckCircle2, HeartPulse, LogOut, Menu, Moon, Sun, X, AlertTriangle } from "lucide-react";
import { supabase } from "./api.js";
import { LangPicker } from "./i18n.jsx";

/* ---------- Light / dark ---------- */
// Default follows the computer (prefers-color-scheme); the button stores the choice in this browser only.
function readTheme() {
  try {
    return localStorage.getItem("medtrail-theme");
  } catch {
    return null;
  }
}
function systemDark() {
  return window.matchMedia?.("(prefers-color-scheme: dark)").matches ?? false;
}
export function applySavedTheme() {
  const t = readTheme();
  if (t === "light" || t === "dark") document.documentElement.dataset.theme = t;
}

export function ThemeToggle() {
  const [dark, setDark] = useState(() => {
    const t = document.documentElement.dataset.theme;
    return t ? t === "dark" : systemDark();
  });
  return (
    <button
      type="button"
      className="icon-btn"
      aria-label={dark ? "Switch to light mode" : "Switch to dark mode"}
      title={dark ? "Light mode" : "Dark mode"}
      onClick={() => {
        const next = dark ? "light" : "dark";
        document.documentElement.dataset.theme = next;
        try {
          localStorage.setItem("medtrail-theme", next);
        } catch {
          /* private window: the choice just isn't remembered */
        }
        setDark(!dark);
      }}
    >
      {dark ? <Sun size={18} aria-hidden="true" /> : <Moon size={18} aria-hidden="true" />}
    </button>
  );
}

export function Brand() {
  return (
    <span className="brand">
      <span className="brand-mark" aria-hidden="true">
        <HeartPulse size={20} />
      </span>
      MedTrail
    </span>
  );
}

/* ---------- Toasts ---------- */
const ToastContext = createContext(() => {});
export const useToast = () => useContext(ToastContext);

export function ToastProvider({ children }) {
  const [toasts, setToasts] = useState([]);
  const nextId = useRef(1);
  const dismiss = useCallback((id) => setToasts((t) => t.filter((x) => x.id !== id)), []);
  const show = useCallback(
    (text, kind = "ok") => {
      const id = nextId.current++;
      setToasts((t) => [...t.slice(-2), { id, text, kind }]);
      setTimeout(() => dismiss(id), 5000);
    },
    [dismiss],
  );
  return (
    <ToastContext.Provider value={show}>
      {children}
      <div className="toasts" role="status" aria-live="polite">
        {toasts.map((t) => (
          <div key={t.id} className={`toast ${t.kind === "error" ? "error-toast" : ""}`}>
            {t.kind === "error" ? <AlertTriangle size={18} aria-hidden="true" /> : <CheckCircle2 size={18} aria-hidden="true" />}
            <p>{t.text}</p>
            <button type="button" aria-label="Close message" onClick={() => dismiss(t.id)}>
              <X size={16} aria-hidden="true" />
            </button>
          </div>
        ))}
      </div>
    </ToastContext.Provider>
  );
}

/* ---------- App shell: top bar + grouped sidebar (desktop) / drawer menu (phone) ---------- */
export function AppShell({ email, roleLabel, groups, current, onNavigate, children }) {
  const [open, setOpen] = useState(false);
  const menuBtn = useRef(null);
  const firstLink = useRef(null);

  useEffect(() => {
    if (!open) return;
    firstLink.current?.focus();
    const onKey = (e) => e.key === "Escape" && setOpen(false);
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [open]);

  function go(id) {
    onNavigate(id);
    if (open) {
      setOpen(false);
      menuBtn.current?.focus();
    }
    window.scrollTo({ top: 0 });
  }

  let first = true;
  return (
    <ToastProvider>
      <header className="topbar">
        <div className="topbar-inner">
          <button
            ref={menuBtn}
            type="button"
            className="icon-btn menu-btn"
            aria-label="Open menu"
            aria-expanded={open}
            aria-controls="sidebar"
            onClick={() => setOpen(true)}
          >
            <Menu size={20} aria-hidden="true" />
          </button>
          <Brand />
          <span className="spacer" />
          <div className="who">
            <span className="who-email" title={email}>
              {email}
            </span>
            <span className="role-chip">{roleLabel}</span>
            <LangPicker />
            <ThemeToggle />
            <button type="button" className="icon-btn" aria-label="Log out" title="Log out" onClick={() => supabase.auth.signOut()}>
              <LogOut size={18} aria-hidden="true" />
            </button>
          </div>
        </div>
      </header>
      <div className="shell">
        <div className={`drawer-backdrop ${open ? "open" : ""}`} onClick={() => setOpen(false)} aria-hidden="true" />
        <nav id="sidebar" className={`sidebar ${open ? "open" : ""}`} aria-label="Main menu">
          <div className="drawer-head">
            <Brand />
            <button type="button" className="icon-btn" aria-label="Close menu" onClick={() => setOpen(false)}>
              <X size={20} aria-hidden="true" />
            </button>
          </div>
          {groups.map((g) => (
            <div className="nav-group" key={g.title}>
              <p className="nav-group-title" id={`grp-${g.title.replace(/\W+/g, "-")}`}>
                {g.title}
              </p>
              <ul className="nav-list" aria-labelledby={`grp-${g.title.replace(/\W+/g, "-")}`}>
                {g.items.map((it) => {
                  const Icon = it.icon;
                  const ref = first ? firstLink : undefined;
                  first = false;
                  return (
                    <li key={it.id}>
                      <button
                        ref={ref}
                        type="button"
                        className="nav-item"
                        aria-current={current === it.id ? "page" : undefined}
                        disabled={it.disabled}
                        title={it.disabled ? it.disabledHint : undefined}
                        onClick={() => go(it.id)}
                      >
                        <Icon size={18} aria-hidden="true" />
                        {it.label}
                      </button>
                    </li>
                  );
                })}
              </ul>
            </div>
          ))}
        </nav>
        <main id="main" className="content" tabIndex={-1}>
          {children}
          <p className="footer small no-print">MedTrail · college project · synthetic data only · Screening estimates, not diagnoses. The doctor decides.</p>
        </main>
      </div>
    </ToastProvider>
  );
}

/* ---------- Page pieces ---------- */
export function PageHeader({ icon: Icon, title, children, actions }) {
  return (
    <header className="page-head">
      {Icon && (
        <span className="page-icon" aria-hidden="true">
          <Icon size={24} />
        </span>
      )}
      <div>
        <h1>{title}</h1>
        {children && <p>{children}</p>}
      </div>
      {actions && <div className="head-actions no-print">{actions}</div>}
    </header>
  );
}

export function EmptyState({ icon: Icon, title, children, actions, compact }) {
  return (
    <section className={`card empty ${compact ? "compact" : ""}`}>
      {Icon && (
        <span className="empty-icon" aria-hidden="true">
          <Icon size={30} />
        </span>
      )}
      <h2>{title}</h2>
      {children}
      {actions && <div className="row">{actions}</div>}
    </section>
  );
}

/** Grey shimmering placeholders while data loads (the label is for screen readers). */
export function Skeleton({ label = "Loading…", tiles = 0, lines = 3, block = false }) {
  return (
    <div role="status" aria-live="polite">
      <span className="sr-only">{label}</span>
      {tiles > 0 && (
        <div className="tiles" aria-hidden="true">
          {Array.from({ length: tiles }, (_, i) => (
            <span key={i} className="skeleton tile" />
          ))}
        </div>
      )}
      {block && (
        <div className="card" aria-hidden="true">
          <span className="skeleton line" style={{ width: "35%" }} />
          <span className="skeleton block" />
        </div>
      )}
      {lines > 0 && (
        <div className="card" aria-hidden="true">
          {Array.from({ length: lines }, (_, i) => (
            <span key={i} className="skeleton line" style={{ width: `${90 - i * 12}%` }} />
          ))}
        </div>
      )}
    </div>
  );
}

export function Tile({ icon: Icon, value, label, tone }) {
  return (
    <div className={`tile ${tone ?? ""}`}>
      <span className="tile-icon" aria-hidden="true">
        <Icon size={20} />
      </span>
      <div>
        <div className="tile-value" style={String(value).length > 7 ? { fontSize: "1.05rem" } : undefined}>
          {value}
        </div>
        <div className="tile-label">{label}</div>
      </div>
    </div>
  );
}
