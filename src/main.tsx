import React from "react";
import ReactDOM from "react-dom/client";
import "./i18n";
import "./styles.css";
import { isTauri } from "@tauri-apps/api/core";

if (isTauri()) {
  if (navigator.platform.startsWith("Mac")) document.documentElement.dataset.platform = "macos";
  if (navigator.platform.startsWith("Win")) document.documentElement.dataset.platform = "windows";
}

async function renderApp() {
  if (import.meta.env.MODE === "e2e") {
    await import("@wdio/tauri-plugin");
  }

  const App = window.location.hash === "#tray"
    ? (await import("./components/tray-popover")).TrayPopover
    : window.location.hash === "#screen-edge"
      ? (await import("./components/screen-edge-overlay")).ScreenEdgeOverlay
      : (await import("./App")).default;

  ReactDOM.createRoot(document.getElementById("root")!).render(
    <React.StrictMode>
      <App />
    </React.StrictMode>,
  );
}

void renderApp();
