import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import "@fontsource-variable/inter";
import App from "./App.jsx";
import { LangProvider } from "./i18n.jsx";
import { applySavedTheme } from "./shell.jsx";
import "./styles.css";

applySavedTheme();

createRoot(document.getElementById("root")).render(
  <StrictMode>
    <LangProvider>
      <App />
    </LangProvider>
  </StrictMode>,
);
