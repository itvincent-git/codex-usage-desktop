// @vitest-environment jsdom

import { act, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { StrictMode } from "react";
import { listen } from "@tauri-apps/api/event";
import { afterEach, beforeEach, describe, expect, it, onTestFinished, vi } from "vitest";
import App from "./App";
import i18n from "./i18n";
import tauriConfig from "../src-tauri/tauri.conf.json";
import type { AccountList } from "./lib/codex-accounts";

const invokeMock = vi.hoisted(() => vi.fn());
const forecastInvokeMock = vi.hoisted(() => vi.fn());
const latestResetInvokeMock = vi.hoisted(() => vi.fn());
const resetHistoryInvokeMock = vi.hoisted(() => vi.fn());
const saveMock = vi.hoisted(() => vi.fn());
const openMock = vi.hoisted(() => vi.fn());
const autostartEnableMock = vi.hoisted(() => vi.fn());
const autostartDisableMock = vi.hoisted(() => vi.fn());
const autostartIsEnabledMock = vi.hoisted(() => vi.fn());
const updateTrayMock = vi.hoisted(() => vi.fn());
const setBackgroundRefreshIntervalMock = vi.hoisted(() => vi.fn());
const writeTextMock = vi.hoisted(() => vi.fn());
const eventListeners = vi.hoisted(() => new Map<string, Array<(event: { payload: any }) => void>>());

vi.mock("@tauri-apps/api/core", () => ({
  invoke: (command: string, ...args: any[]) => {
    if (command === "update_tray") {
      updateTrayMock(...args);
      return Promise.resolve();
    }
    if (command === "set_background_refresh_interval") {
      setBackgroundRefreshIntervalMock(...args);
      return Promise.resolve();
    }
    if (command === "fetch_codex_quota_forecast") {
      return forecastInvokeMock();
    }
    if (command === "fetch_latest_codex_reset") {
      return latestResetInvokeMock();
    }
    if (command === "fetch_codex_reset_history") {
      return resetHistoryInvokeMock(...args);
    }
    if (command === "refresh_usage_data") {
      return invokeMock("scan_usage").then(async (scan: any) => {
        const filesParsed = scan.metrics?.filesParsed ?? 0;
        const forceLimits = args[0]?.forceLimits === true;
        if (!forceLimits && filesParsed === 0) {
          return {
            scan,
            limits: null,
            limitsError: null,
            limitsSkipped: true,
            refreshedAt: scan.scannedAt,
          };
        }

        try {
          const limits = await invokeMock("fetch_codex_limits");
          return {
            scan,
            limits,
            limitsError: null,
            limitsSkipped: false,
            refreshedAt: scan.scannedAt,
          };
        } catch (error) {
          return {
            scan,
            limits: null,
            limitsError: error instanceof Error ? error.message : String(error),
            limitsSkipped: false,
            refreshedAt: scan.scannedAt,
          };
        }
      });
    }
    return invokeMock(command, ...args);
  },
}));

vi.mock("@tauri-apps/api/event", () => ({
  listen: vi.fn((event: string, callback: (event: { payload: any }) => void) => {
    const listeners = eventListeners.get(event) ?? [];
    listeners.push(callback);
    eventListeners.set(event, listeners);
    return Promise.resolve(() => {
      eventListeners.set(event, (eventListeners.get(event) ?? []).filter((listener) => listener !== callback));
    });
  }),
}));

vi.mock("@tauri-apps/plugin-dialog", () => ({
  open: openMock,
  save: saveMock,
}));

vi.mock("@tauri-apps/plugin-autostart", () => ({
  enable: autostartEnableMock,
  disable: autostartDisableMock,
  isEnabled: autostartIsEnabledMock,
}));

vi.mock("@tauri-apps/plugin-log", () => ({
  attachLogger: vi.fn(() => Promise.resolve(() => {})),
  LogLevel: {
    Trace: 0,
    Debug: 1,
    Info: 2,
    Warn: 3,
    Error: 4,
  },
}));

function overview(totalTokens = 1600) {
  return {
    range: "30d",
    days: 30,
    timezone: "UTC",
    startDate: "2026-05-13",
    endDate: "2026-06-11",
    updatedAt: "2026-06-11T00:00:00.000Z",
    daily: [],
    totals: {
      inputTokens: totalTokens,
      cachedInputTokens: 0,
      outputTokens: 0,
      totalTokens,
      costUSD: 0,
      avgTokensPerDay: totalTokens / 30,
      avgCostPerDay: 0,
      cacheHitRate: 0,
      costPerMillionTokens: 0,
    },
    models: [],
    projects: [],
  };
}

function scan(filesParsed: number) {
  return {
    importedDays: 1,
    scannedAt: "2026-06-11T00:00:00.000Z",
    timezone: "UTC",
    metrics: {
      totalMs: 1,
      pricingMs: 0,
      parseMs: 1,
      dbMs: 0,
      filesScanned: 1,
      filesParsed,
      filesReused: filesParsed > 0 ? 0 : 1,
      bytesRead: filesParsed > 0 ? 100 : 0,
    },
  };
}

function limits(remainingPercent = 80, resetsAt = "2026-06-11T05:00:00.000Z") {
  return {
    session: {
      usedPercent: 100 - remainingPercent,
      remainingPercent,
      windowMinutes: 300,
      resetsAt,
    },
    weekly: null,
    updatedAt: "2026-06-11T00:00:00.000Z",
    source: "cli-rpc",
  };
}

function setPageActive(active: boolean) {
  Object.defineProperty(document, "visibilityState", {
    configurable: true,
    get: () => (active ? "visible" : "hidden"),
  });
  vi.spyOn(document, "hasFocus").mockReturnValue(active);
}

function mockLoadedDashboard() {
  invokeMock.mockImplementation(async (command: string, args?: { range?: string }) => {
    if (command === "fetch_codex_limits") {
      return limits(80);
    }
    if (command === "scan_usage") {
      return scan(0);
    }
    if (command === "fetch_overview" && args?.range === "30d") {
      return overview();
    }
    if (command === "check_for_updates") {
      return { hasUpdate: false, currentVersion: "1.0.0", latestVersion: "1.0.0", latestTag: "v1.0.0", releaseName: null, releaseNotes: null, releaseUrl: "" };
    }
    throw new Error(`Unexpected invoke: ${command}`);
  });
}

describe("App", () => {
  afterEach(() => {
    vi.useRealTimers();
  });

  beforeEach(() => {
    Element.prototype.scrollIntoView = vi.fn();
    Element.prototype.hasPointerCapture = vi.fn(() => false);
    Element.prototype.setPointerCapture = vi.fn();
    Element.prototype.releasePointerCapture = vi.fn();
    localStorage.clear();
    invokeMock.mockReset();
    forecastInvokeMock.mockReset();
    forecastInvokeMock.mockRejectedValue(new Error("Forecast unavailable"));
    latestResetInvokeMock.mockReset();
    latestResetInvokeMock.mockRejectedValue(new Error("Reset status unavailable"));
    resetHistoryInvokeMock.mockReset();
    resetHistoryInvokeMock.mockRejectedValue(new Error("Reset history unavailable"));
    saveMock.mockReset();
    openMock.mockReset();
    autostartEnableMock.mockReset();
    autostartEnableMock.mockResolvedValue(undefined);
    autostartDisableMock.mockReset();
    autostartDisableMock.mockResolvedValue(undefined);
    autostartIsEnabledMock.mockReset();
    autostartIsEnabledMock.mockResolvedValue(false);
    updateTrayMock.mockReset();
    setBackgroundRefreshIntervalMock.mockReset();
    eventListeners.clear();
    document.body.style.overflow = "";
    vi.unstubAllGlobals();
    writeTextMock.mockReset();
    vi.stubGlobal("navigator", { language: "en-US", clipboard: { writeText: writeTextMock } });
    void i18n.changeLanguage("en");
  });

  it("shows the initial loading state while loading the cached overview", () => {
    invokeMock.mockImplementation(async (command: string, args?: { range?: string }) => {
      if (command === "fetch_overview" && args?.range === "30d") {
        return new Promise(() => {});
      }

      throw new Error(`Unexpected invoke: ${command}`);
    });

    render(<App />);

    expect(screen.getByRole("status", { name: "Preparing local cache" })).toBeInTheDocument();
    expect(screen.getByText("Preparing local cache")).toBeInTheDocument();
    expect(screen.getByText("Loading the cached dashboard snapshot.")).toBeInTheDocument();
    expect(screen.getByText("Reading sessions")).toBeInTheDocument();
    expect(screen.getByText("Aggregating tokens")).toBeInTheDocument();
    expect(screen.getByText("Estimating cost")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Settings" })).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Reset cache" })).not.toBeInTheDocument();
  });

  it("shows first-scan progress instead of zero totals and recovers through directory selection", async () => {
    let rejectScan!: (error: Error) => void;
    let selected = false;
    const firstScan = new Promise((_, reject) => { rejectScan = reject; });
    const empty = { ...overview(), updatedAt: null, models: [], projects: [], totals: { ...overview().totals, totalTokens: 0, costUSD: 0 } };
    invokeMock.mockImplementation(async (command: string) => {
      if (command === "fetch_overview") return selected ? overview() : empty;
      if (command === "scan_usage") return selected ? scan(1) : firstScan;
      if (command === "fetch_codex_limits") throw new Error("Offline");
      if (command === "check_for_updates") return { hasUpdate: false };
      if (command === "fetch_usage_diagnostics") return { codexHome: "/missing-codex", runtime: "native", status: "missingDirectory", filesFound: 0, cachedDays: 0, error: "Directory not found" };
      if (command === "configure_codex_home") { selected = true; return; }
      throw new Error(`Unexpected invoke: ${command}`);
    });
    render(<StrictMode><App /></StrictMode>);
    expect(await screen.findByText("Scanning local Codex logs")).toBeInTheDocument();
    expect(screen.queryByTestId("dashboard-hero")).not.toBeInTheDocument();
    expect(invokeMock.mock.calls.filter(([command]) => command === "scan_usage")).toHaveLength(1);
    await act(async () => { rejectScan(new Error("Directory not found")); });
    expect(await screen.findByText("Codex directory not found")).toBeInTheDocument();
    openMock.mockResolvedValueOnce(null);
    await userEvent.click(screen.getByRole("button", { name: "Choose Codex directory" }));
    expect(invokeMock).not.toHaveBeenCalledWith("configure_codex_home", expect.anything());
    openMock.mockResolvedValueOnce("/correct-codex");
    await userEvent.click(screen.getByRole("button", { name: "Choose Codex directory" }));
    await waitFor(() => expect(screen.queryByTestId("usage-recovery")).not.toBeInTheDocument());
    expect(invokeMock).toHaveBeenCalledWith("configure_codex_home", { home: "/correct-codex" });
    expect(screen.getByTestId("dashboard-hero")).toBeInTheDocument();
  });

  it("allows recovery after the first overview read fails", async () => {
    let recovered = false;
    invokeMock.mockImplementation(async (command: string) => {
      if (command === "fetch_overview") {
        if (!recovered) throw "Cache unavailable";
        return overview();
      }
      if (command === "scan_usage") {
        if (!recovered) throw new Error("Scan unavailable");
        return scan(1);
      }
      if (command === "fetch_usage_diagnostics") return { codexHome: "/codex", runtime: "native", status: "databaseError", filesFound: 1, cachedDays: 0, error: "Cache unavailable" };
      if (command === "fetch_codex_limits") return limits(80);
      if (command === "check_for_updates") return { hasUpdate: false };
      throw new Error(`Unexpected invoke: ${command}`);
    });
    render(<App />);
    expect(await screen.findByText("Usage cache cannot be read")).toBeInTheDocument();
    recovered = true;
    await userEvent.click(screen.getByRole("button", { name: "Retry scan" }));
    await waitFor(() => expect(screen.queryByTestId("usage-recovery")).not.toBeInTheDocument());
    expect(screen.getByTestId("dashboard-hero")).toBeInTheDocument();
    expect(eventListeners.get("background-refresh-failed")?.length).toBe(1);
  });

  it("renders scanned usage while the online quota request is still pending", async () => {
    let resolveLimits!: (value: ReturnType<typeof limits>) => void;
    const pendingLimits = new Promise((resolve) => { resolveLimits = resolve; });
    invokeMock.mockImplementation(async (command: string) => {
      if (command === "fetch_overview") return overview();
      if (command === "scan_usage") return scan(1);
      if (command === "fetch_codex_limits") return pendingLimits;
      if (command === "check_for_updates") return { hasUpdate: false };
      throw new Error(`Unexpected invoke: ${command}`);
    });
    render(<App />);
    await waitFor(() => expect(screen.getByRole("button", { name: "Rescan local logs" })).toBeEnabled());
    expect(screen.getByTestId("dashboard-hero")).toBeInTheDocument();
    expect(screen.queryByTestId("forecast-skeleton")).not.toBeInTheDocument();
    expect(screen.queryByTestId("latest-reset-skeleton")).not.toBeInTheDocument();
    await act(async () => { resolveLimits(limits(80)); });
  });

  it("ignores navigation during composition and handles the platform modifier without duplicate listeners", async () => {
    Object.defineProperty(navigator, "platform", { configurable: true, value: "MacIntel" });
    onTestFinished(() => { Reflect.deleteProperty(navigator, "platform"); });
    mockLoadedDashboard();
    render(<StrictMode><App /></StrictMode>);
    await waitFor(() => expect(screen.getByRole("button", { name: "Rescan local logs" })).toBeEnabled());
    for (const extra of [{ isComposing: true }, { repeat: true }, { altKey: true }, { shiftKey: true }]) {
      fireEvent.keyDown(window, { key: ",", metaKey: true, ...extra });
    }
    fireEvent.keyDown(window, { key: ",", ctrlKey: true });
    expect(screen.queryByRole("heading", { name: "Settings", level: 1 })).not.toBeInTheDocument();
    fireEvent.keyDown(window, { key: "L", metaKey: true, shiftKey: true });
    expect(screen.getByRole("button", { name: "Expand sidebar" })).toBeInTheDocument();
    fireEvent.keyDown(window, { key: ",", metaKey: true });
    expect(screen.getByRole("heading", { name: "Settings", level: 1 })).toBeInTheDocument();
    await userEvent.click(screen.getByRole("button", { name: "Back" }));
    expect(screen.getByRole("tab", { name: "Dashboard" })).toHaveAttribute("aria-selected", "true");
    await userEvent.click(screen.getByRole("button", { name: "Select time range" }));
    await userEvent.click(screen.getByRole("menuitem", { name: "Select Custom Range..." }));
    expect(screen.getByRole("dialog", { name: "Select Custom Range" })).toBeInTheDocument();
    await waitFor(() => expect(screen.getByRole("button", { name: "Close custom range modal" })).toHaveFocus());
    const scans = invokeMock.mock.calls.filter(([command]) => command === "scan_usage").length;
    fireEvent.keyDown(window, { key: "r", metaKey: true });
    fireEvent.keyDown(window, { key: "6", metaKey: true });
    expect(invokeMock.mock.calls.filter(([command]) => command === "scan_usage")).toHaveLength(scans);
    expect(screen.getByRole("tab", { name: "Dashboard" })).toHaveAttribute("aria-selected", "true");
    fireEvent.keyDown(window, { key: "Escape" });
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
    await waitFor(() => expect(screen.getByRole("button", { name: "Select time range" })).toHaveFocus());
  });

  it("restores the sidebar width and collapse state when the app remounts", async () => {
    mockLoadedDashboard();
    const user = userEvent.setup();
    const app = render(<StrictMode><App /></StrictMode>);
    const handle = screen.getByRole("separator", { name: "Resize sidebar" });
    expect(handle).toHaveAttribute("aria-valuenow", "240");
    fireEvent.keyDown(handle, { key: "ArrowRight" });
    expect(handle).toHaveAttribute("aria-valuenow", "248");
    await user.click(screen.getByRole("button", { name: "Collapse sidebar" }));
    app.unmount();

    const restored = render(<StrictMode><App /></StrictMode>);
    expect(screen.getByRole("button", { name: "Expand sidebar" })).toHaveAttribute("aria-expanded", "false");
    await user.click(screen.getByRole("button", { name: "Expand sidebar" }));
    expect(screen.getByRole("separator", { name: "Resize sidebar" })).toHaveAttribute("aria-valuenow", "248");
    restored.unmount();

    render(<StrictMode><App /></StrictMode>);
    expect(screen.getByRole("button", { name: "Collapse sidebar" })).toHaveAttribute("aria-expanded", "true");
    expect(screen.getByRole("separator", { name: "Resize sidebar" })).toHaveAttribute("aria-valuenow", "248");
  });

  it("checks for updates again after the app stays open for 24 hours", async () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date("2026-08-03T00:00:00.000Z"));
    localStorage.setItem("last_update_check_time", Date.now().toString());
    localStorage.setItem("last_update_check_result", JSON.stringify({
      hasUpdate: false,
      currentVersion: tauriConfig.version,
      latestVersion: tauriConfig.version,
      latestTag: `v${tauriConfig.version}`,
      releaseName: null,
      releaseNotes: null,
      releaseUrl: "",
    }));
    mockLoadedDashboard();

    render(<App />);

    await act(async () => {
      await vi.advanceTimersByTimeAsync(0);
    });
    expect(invokeMock).not.toHaveBeenCalledWith("check_for_updates");

    await act(async () => {
      await vi.advanceTimersByTimeAsync(24 * 60 * 60_000 - 1);
    });
    expect(invokeMock).not.toHaveBeenCalledWith("check_for_updates");

    await act(async () => {
      await vi.advanceTimersByTimeAsync(1);
    });
    expect(invokeMock).toHaveBeenCalledWith("check_for_updates");
  });

  it.each([
    { reason: "the success timestamp is silently lost", requestFails: false, writesThrow: false },
    { reason: "both timestamp writes throw", requestFails: false, writesThrow: true },
    { reason: "the request fails and its failure timestamp cannot be saved", requestFails: true, writesThrow: true },
  ])("waits an hour before retrying when $reason", async ({ requestFails, writesThrow }) => {
    vi.useFakeTimers();
    const lastSuccess = Date.parse("2026-12-02T21:14:54+08:00");
    const hour = 60 * 60_000;
    vi.setSystemTime(lastSuccess);
    const result = {
      hasUpdate: false,
      currentVersion: tauriConfig.version,
      latestVersion: tauriConfig.version,
      latestTag: `app-v${tauriConfig.version}`,
      releaseName: null,
      releaseNotes: null,
      releaseUrl: "",
    };
    localStorage.setItem("last_update_check_time", String(lastSuccess));
    localStorage.setItem("last_update_check_result", JSON.stringify(result));
    mockLoadedDashboard();
    const fallback = invokeMock.getMockImplementation()!;
    const check = vi.fn(async () => {
      if (requestFails) throw new Error("GitHub request failed after fetching the manifest");
      return result;
    });
    invokeMock.mockImplementation((command: string, ...args: any[]) =>
      command === "check_for_updates" ? check() : fallback(command, ...args),
    );
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    const setItem = Storage.prototype.setItem;
    const storage = vi.spyOn(Storage.prototype, "setItem").mockImplementation(function (this: Storage, key, value) {
      if (key === "last_update_check_time" || key === "last_update_check_failed_time") {
        if (writesThrow) throw new DOMException("Could not save update state", "QuotaExceededError");
        return;
      }
      setItem.call(this, key, value);
    });
    onTestFinished(() => {
      storage.mockRestore();
      warn.mockRestore();
    });

    render(<App />);
    const advance = async (ms: number) => {
      await act(async () => { await vi.advanceTimersByTimeAsync(ms); });
    };
    await advance(0);
    await advance(24 * hour - 1);
    expect(check).not.toHaveBeenCalled();
    await advance(1);
    expect(check).toHaveBeenCalledTimes(1);
    expect(localStorage.getItem("last_update_check_time")).toBe(String(lastSuccess));
    expect(localStorage.getItem("last_update_check_failed_time")).toBeNull();

    await advance(2_000);
    expect(check).toHaveBeenCalledTimes(1);
    await advance(hour - 2_001);
    expect(check).toHaveBeenCalledTimes(1);
    storage.mockRestore();
    check.mockResolvedValue(result);
    await advance(1);
    expect(check).toHaveBeenCalledTimes(2);
    expect(localStorage.getItem("last_update_check_time")).toBe(String(lastSuccess + 25 * hour));
  });

  it("prevents the default page context menu", () => {
    invokeMock.mockImplementation(async (command: string, args?: { range?: string }) => {
      if (command === "fetch_overview" && args?.range === "30d") {
        return new Promise(() => {});
      }

      throw new Error(`Unexpected invoke: ${command}`);
    });

    render(<App />);

    const event = new MouseEvent("contextmenu", { bubbles: true, cancelable: true });
    window.dispatchEvent(event);

    expect(event.defaultPrevented).toBe(true);
  });

  it("retranslates the completed scan message when the language changes", async () => {
    mockLoadedDashboard();

    render(<App />);
    await screen.findByText("Synced 1 days (1 cached, 0 parsed)");

    await act(async () => {
      await i18n.changeLanguage("zh");
    });

    expect(screen.getByText("已同步 1 天数据 (1 个缓存，0 个解析)")).toBeInTheDocument();
  });

  it("rescans after returning from the background but skips limits when files are unchanged", async () => {
    let now = 10_000;
    vi.spyOn(Date, "now").mockImplementation(() => now);
    setPageActive(true);

    invokeMock.mockImplementation(async (command: string, args?: { range?: string }) => {
      if (command === "fetch_codex_limits") {
        return limits(80);
      }
      if (command === "scan_usage") {
        return scan(0);
      }
      if (command === "fetch_overview" && args?.range === "30d") {
        return overview();
      }
      if (command === "check_for_updates") {
        return { hasUpdate: false, currentVersion: "1.0.0", latestVersion: "1.0.0", latestTag: "v1.0.0", releaseName: null, releaseNotes: null, releaseUrl: "" };
      }
      throw new Error(`Unexpected invoke: ${command}`);
    });

    render(<App />);
    await waitFor(() => expect(screen.getAllByText("1,600").length).toBeGreaterThan(0));

    setPageActive(false);
    window.dispatchEvent(new Event("blur"));
    now += 5 * 60_000 + 1;
    setPageActive(true);
    window.dispatchEvent(new Event("focus"));

    await waitFor(() => {
      expect(invokeMock.mock.calls.filter(([command]) => command === "scan_usage")).toHaveLength(2);
    });
    expect(invokeMock.mock.calls.filter(([command]) => command === "fetch_codex_limits")).toHaveLength(1);
  });

  it("refreshes expired limits after returning from the background even when files are unchanged", async () => {
    const initialNow = new Date("2026-06-11T00:00:00.000Z").getTime();
    let now = initialNow;
    let limitsFetchCount = 0;
    vi.spyOn(Date, "now").mockImplementation(() => now);
    setPageActive(true);

    invokeMock.mockImplementation(async (command: string, args?: { range?: string }) => {
      if (command === "fetch_codex_limits") {
        limitsFetchCount += 1;
        return limits(limitsFetchCount >= 2 ? 100 : 80, new Date(initialNow + 60_000).toISOString());
      }
      if (command === "scan_usage") {
        return scan(0);
      }
      if (command === "fetch_overview" && args?.range === "30d") {
        return overview();
      }
      if (command === "check_for_updates") {
        return { hasUpdate: false, currentVersion: "1.0.0", latestVersion: "1.0.0", latestTag: "v1.0.0", releaseName: null, releaseNotes: null, releaseUrl: "" };
      }
      throw new Error(`Unexpected invoke: ${command}`);
    });

    render(<App />);
    await waitFor(() => expect(screen.getAllByText("80%").length).toBeGreaterThan(0));

    setPageActive(false);
    window.dispatchEvent(new Event("blur"));
    now += 5 * 60_000 + 1;
    setPageActive(true);
    window.dispatchEvent(new Event("focus"));

    await waitFor(() => expect(screen.getAllByText("100%").length).toBeGreaterThan(0));
    expect(invokeMock.mock.calls.filter(([command]) => command === "scan_usage")).toHaveLength(2);
    expect(invokeMock.mock.calls.filter(([command]) => command === "fetch_codex_limits")).toHaveLength(2);
  });

  it("retries limits after a startup network error when returning from the background", async () => {
    let now = 10_000;
    let limitsFetchCount = 0;
    vi.spyOn(Date, "now").mockImplementation(() => now);
    setPageActive(true);

    invokeMock.mockImplementation(async (command: string, args?: { range?: string }) => {
      if (command === "fetch_codex_limits") {
        limitsFetchCount += 1;
        if (limitsFetchCount === 1) throw new Error("network offline");
        return limits(70);
      }
      if (command === "scan_usage") return scan(0);
      if (command === "fetch_overview" && args?.range === "30d") return overview();
      if (command === "check_for_updates") {
        return { hasUpdate: false, currentVersion: "1.0.0", latestVersion: "1.0.0", latestTag: "v1.0.0", releaseName: null, releaseNotes: null, releaseUrl: "" };
      }
      throw new Error(`Unexpected invoke: ${command}`);
    });

    render(<App />);
    await screen.findByText(/Unable to get Codex limits right now/);

    setPageActive(false);
    window.dispatchEvent(new Event("blur"));
    now += 5 * 60_000 + 1;
    setPageActive(true);
    window.dispatchEvent(new Event("focus"));

    await waitFor(() => expect(screen.getAllByText("70%").length).toBeGreaterThan(0));
    expect(invokeMock.mock.calls.filter(([command]) => command === "fetch_codex_limits")).toHaveLength(2);
  });

  it("updates overview and limits after a background resume scan finds changed files", async () => {
    let now = 10_000;
    let scanCount = 0;
    vi.spyOn(Date, "now").mockImplementation(() => now);
    setPageActive(true);

    invokeMock.mockImplementation(async (command: string, args?: { range?: string }) => {
      if (command === "fetch_codex_limits") {
        return limits(scanCount >= 2 ? 65 : 80);
      }
      if (command === "scan_usage") {
        scanCount += 1;
        return scan(scanCount >= 2 ? 1 : 0);
      }
      if (command === "fetch_overview" && args?.range === "30d") {
        return overview(scanCount >= 2 ? 2400 : 1600);
      }
      if (command === "check_for_updates") {
        return { hasUpdate: false, currentVersion: "1.0.0", latestVersion: "1.0.0", latestTag: "v1.0.0", releaseName: null, releaseNotes: null, releaseUrl: "" };
      }
      throw new Error(`Unexpected invoke: ${command}`);
    });

    render(<App />);
    await waitFor(() => expect(screen.getAllByText("1,600").length).toBeGreaterThan(0));

    setPageActive(false);
    window.dispatchEvent(new Event("blur"));
    now += 5 * 60_000 + 1;
    setPageActive(true);
    window.dispatchEvent(new Event("focus"));

    await waitFor(() => expect(screen.getAllByText("2,400").length).toBeGreaterThan(0));
    expect(invokeMock.mock.calls.filter(([command]) => command === "fetch_codex_limits")).toHaveLength(2);
  });

  it("forces limits refresh on manual rescan even when files are unchanged", async () => {
    invokeMock.mockImplementation(async (command: string, args?: { range?: string }) => {
      if (command === "fetch_codex_limits") {
        return limits(80);
      }
      if (command === "scan_usage") {
        return scan(0);
      }
      if (command === "fetch_overview" && args?.range === "30d") {
        return overview();
      }
      if (command === "check_for_updates") {
        return { hasUpdate: false, currentVersion: "1.0.0", latestVersion: "1.0.0", latestTag: "v1.0.0", releaseName: null, releaseNotes: null, releaseUrl: "" };
      }
      throw new Error(`Unexpected invoke: ${command}`);
    });

    render(<App />);
    await waitFor(() => expect(screen.getByRole("button", { name: "Rescan local logs" })).toBeEnabled());

    await userEvent.click(screen.getByRole("button", { name: "Rescan local logs" }));

    await waitFor(() => {
      expect(invokeMock.mock.calls.filter(([command]) => command === "fetch_codex_limits")).toHaveLength(2);
    });
  });

  it("starts an expired limit window once and applies the verified server response", async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    vi.setSystemTime(new Date("2026-09-10T00:00:00.000Z"));
    const expiredLimits = {
      ...limits(100, "2026-09-09T23:00:00.000Z"),
      membershipLevel: "plus",
    };
    const activeLimits = {
      ...limits(99, "2026-09-10T05:00:00.000Z"),
      membershipLevel: "plus",
    };
    let finishActivation: ((value: unknown) => void) | undefined;
    const activation = new Promise((resolve) => {
      finishActivation = resolve;
    });
    vi.spyOn(window, "confirm").mockReturnValue(true);
    invokeMock.mockImplementation(async (command: string, args?: { range?: string }) => {
      if (command === "fetch_codex_limits") return expiredLimits;
      if (command === "activate_codex_window") return activation;
      if (command === "scan_usage") return scan(0);
      if (command === "fetch_overview" && args?.range === "30d") return overview();
      if (command === "check_for_updates") {
        return { hasUpdate: false, currentVersion: "1.0.0", latestVersion: "1.0.0", latestTag: "v1.0.0", releaseName: null, releaseNotes: null, releaseUrl: "" };
      }
      throw new Error(`Unexpected invoke: ${command}`);
    });

    render(<App />);
    const activateButton = await screen.findByRole("button", { name: "Start limit window" });
    fireEvent.click(activateButton);
    fireEvent.click(activateButton);

    expect(invokeMock.mock.calls.filter(([command]) => command === "activate_codex_window")).toHaveLength(1);
    await act(async () => {
      finishActivation?.({ status: "started", limits: activeLimits });
    });
    expect(await screen.findByText("The new 5-hour window was started successfully.")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Start limit window" })).toBeDisabled();
  });

  it("shows string errors returned by a background rescan", async () => {
    invokeMock.mockImplementation(async (command: string, args?: { range?: string }) => {
      if (command === "fetch_codex_limits") {
        return limits(80);
      }
      if (command === "scan_usage") {
        return Promise.reject("cached quota schema mismatch");
      }
      if (command === "fetch_overview" && args?.range === "30d") {
        return overview();
      }
      if (command === "check_for_updates") {
        return { hasUpdate: false, currentVersion: "1.0.0", latestVersion: "1.0.0", latestTag: "v1.0.0", releaseName: null, releaseNotes: null, releaseUrl: "" };
      }
      throw new Error(`Unexpected invoke: ${command}`);
    });

    render(<App />);

    expect(await screen.findByText("cached quota schema mismatch")).toBeInTheDocument();
  });

  it("moves the reset data attribution from the dashboard to third-party settings", async () => {
    forecastInvokeMock.mockResolvedValue({
      updatedAt: "2026-06-25T09:00:19.499Z",
      lastResetAt: null,
      latestAlert: null,
      hasOfficialSignal: false,
      recentPosts: [],
      evidencePosts: null,
      evidenceStale: false,
      evidenceUpdatedAt: null,
    });

    invokeMock.mockImplementation(async (command: string, args?: { range?: string; url?: string }) => {
      if (command === "fetch_codex_limits") {
        return limits(80);
      }
      if (command === "scan_usage") {
        return scan(0);
      }
      if (command === "fetch_overview" && args?.range === "30d") {
        return overview();
      }
      if (command === "check_for_updates") {
        return { hasUpdate: false, currentVersion: "1.0.0", latestVersion: "1.0.0", latestTag: "v1.0.0", releaseName: null, releaseNotes: null, releaseUrl: "" };
      }
      if (command === "open_url") {
        return undefined;
      }
      throw new Error(`Unexpected invoke: ${command}`);
    });

    render(<App />);

    expect(await screen.findByTestId("global-reset-forecast")).toBeInTheDocument();
    expect(screen.queryByText(/codex-reset\.com/)).not.toBeInTheDocument();
    await userEvent.click(screen.getByRole("button", { name: "Settings" }));
    await userEvent.click(screen.getByRole("tab", { name: "Third Party" }));
    expect(screen.getByRole("tab", { name: "Third Party" })).toHaveAttribute("aria-selected", "true");
    const source = screen.getByRole("link", { name: "codex-reset.com" });
    expect(source).toHaveAttribute("href", "https://codex-reset.com/");
    expect(source.closest("p")).toHaveTextContent("Reset history, announcements and feed data are provided by codex-reset.com.");
    await userEvent.click(source);
    expect(invokeMock).toHaveBeenCalledWith("open_url", { url: "https://codex-reset.com/" });
  });

  it("opens ChatGPT Usage when reset credits are clicked", async () => {
    invokeMock.mockImplementation(async (command: string, args?: { range?: string; url?: string }) => {
      if (command === "fetch_codex_limits") {
        return {
          ...limits(80),
          weekly: {
            usedPercent: 45,
            remainingPercent: 55,
            windowMinutes: 10080,
            resetsAt: "2026-06-18T00:00:00.000Z",
          },
          resetCreditsAvailableCount: 0,
          resetCredits: [],
          membershipLevel: "plus",
        };
      }
      if (command === "scan_usage") {
        return scan(0);
      }
      if (command === "fetch_overview" && args?.range === "30d") {
        return overview();
      }
      if (command === "check_for_updates") {
        return { hasUpdate: false, currentVersion: "1.0.0", latestVersion: "1.0.0", latestTag: "v1.0.0", releaseName: null, releaseNotes: null, releaseUrl: "" };
      }
      if (command === "open_url") {
        return undefined;
      }
      throw new Error(`Unexpected invoke: ${command}`);
    });

    render(<App />);

    await userEvent.click(await screen.findByRole("button", { name: "Open reset credits in ChatGPT Usage" }));

    expect(invokeMock).toHaveBeenCalledWith("open_url", { url: "https://chatgpt.com/#settings/Usage" });
  });

  it("loads the last 30 day overview and switches to last 1 day", async () => {
    invokeMock.mockImplementation(async (command: string, args?: { range?: string }) => {
      if (command === "check_for_updates") return { hasUpdate: false };
      if (command === "scan_usage") {
        return { importedDays: 3, scannedAt: "2026-04-26T00:00:00.000Z", timezone: "UTC" };
      }

      if (command === "fetch_codex_limits") {
        return {
          session: {
            usedPercent: 20,
            remainingPercent: 80,
            windowMinutes: 300,
            resetsAt: "2026-04-26T05:00:00.000Z",
          },
          weekly: {
            usedPercent: 45,
            remainingPercent: 55,
            windowMinutes: 10080,
            resetsAt: "2026-04-30T00:00:00.000Z",
          },
          updatedAt: "2026-04-26T00:00:00.000Z",
          source: "cli-rpc",
          account: "user@example.com",
          membershipLevel: "team",
          workspaceName: "Elelive团队",
          subscriptionExpiresAt: "2026-06-12T08:22:29+00:00",
          subscriptionWillRenew: false,
        };
      }

      if (command === "fetch_overview" && args?.range === "30d") {
        return {
          range: "30d",
          days: 30,
          timezone: "UTC",
          startDate: "2026-03-28",
          endDate: "2026-04-26",
          updatedAt: "2026-04-26T00:00:00.000Z",
          daily: [
            {
              date: "2026-04-25",
              inputTokens: 0,
              cachedInputTokens: 0,
              outputTokens: 0,
              totalTokens: 0,
              costUSD: 0,
            },
            {
              date: "2026-04-24",
              inputTokens: 0,
              cachedInputTokens: 0,
              outputTokens: 0,
              totalTokens: 0,
              costUSD: 0,
            },
            {
              date: "2026-04-26",
              inputTokens: 1200,
              cachedInputTokens: 200,
              outputTokens: 400,
              totalTokens: 1600,
              costUSD: 0.005275,
            },
          ],
          totals: {
            inputTokens: 2600,
            cachedInputTokens: 400,
            outputTokens: 800,
            totalTokens: 3400,
            costUSD: 0.0088685,
            avgTokensPerDay: 113.3333333,
            avgCostPerDay: 0.0002956,
            cacheHitRate: 0.1538,
            costPerMillionTokens: 2.6083,
          },
          models: [
            {
              model: "gpt-5",
              inputTokens: 2600,
              cachedInputTokens: 400,
              outputTokens: 800,
              totalTokens: 3400,
              costUSD: 0.0088685,
              pricingStatus: "priced",
              inputCostPerMillionTokens: 1.25,
              cachedInputCostPerMillionTokens: 0.125,
              outputCostPerMillionTokens: 10,
              effectiveCostPerMillionTokens: 2.6083,
            },
          ],
          projects: [
            {
              project: "/Users/vincent/Documents/Develop/github/codex-usage-desktop",
              displayName: "codex-usage-desktop",
              inputTokens: 2600,
              cachedInputTokens: 400,
              outputTokens: 800,
              totalTokens: 3400,
              costUSD: 0.0088685,
            },
          ],
        };
      }

      if (command === "fetch_overview" && args?.range === "1d") {
        return {
            range: "1d",
            days: 1,
            timezone: "UTC",
            startDate: "2026-04-26",
            endDate: "2026-04-26",
            updatedAt: "2026-04-26T00:00:00.000Z",
            daily: [
              {
                date: "2026-04-26",
                inputTokens: 1200,
                cachedInputTokens: 200,
                outputTokens: 400,
                totalTokens: 1600,
                costUSD: 0.005275,
              },
            ],
            totals: {
              inputTokens: 1200,
              cachedInputTokens: 200,
              outputTokens: 400,
              totalTokens: 1600,
              costUSD: 0.005275,
              avgTokensPerDay: 1600,
              avgCostPerDay: 0.005275,
              cacheHitRate: 0.1666,
              costPerMillionTokens: 3.296875,
            },
            models: [
              {
                model: "gpt-5",
                inputTokens: 1200,
                cachedInputTokens: 200,
                outputTokens: 400,
                totalTokens: 1600,
                costUSD: 0.005275,
              },
            ],
            projects: [
              {
                project: "/Users/vincent/Documents/Develop/github/codex-usage-desktop",
                displayName: "codex-usage-desktop",
                inputTokens: 1200,
                cachedInputTokens: 200,
                outputTokens: 400,
                totalTokens: 1600,
                costUSD: 0.005275,
              },
            ],
        };
      }

      throw new Error(`Unexpected invoke: ${command}`);
    });

    render(<App />);

    await waitFor(() => expect(screen.getAllByText("3,400").length).toBeGreaterThan(0));
    expect(screen.queryByText("Codex Limits")).not.toBeInTheDocument();
    expect(screen.getByText("5-Hour Limit")).toBeInTheDocument();
    expect(screen.getByText("Weekly Limit")).toBeInTheDocument();
    expect(screen.getAllByText("80%").length).toBeGreaterThan(0);
    expect(screen.getAllByText("55%").length).toBeGreaterThan(0);
    expect(screen.getByText("user@example.com")).toBeInTheDocument();
    expect(screen.getByText("Elelive团队")).toBeInTheDocument();
    expect(screen.getByText("Business")).toBeInTheDocument();
    expect(screen.getByText(/Expires 2026-06-11 \(\d+ days? left\)/)).toBeInTheDocument();
    expect(screen.getByText("· Auto-renew off")).toBeInTheDocument();
    expect(screen.getByText("Total Token Trend")).toBeInTheDocument();
    expect(screen.getByText("Cost Trend")).toBeInTheDocument();
    const trendsCard = screen.getByTestId("usage-trends-card");
    expect(within(trendsCard as HTMLElement).getByText("Token Breakdown")).toBeInTheDocument();
    expect(within(trendsCard as HTMLElement).getByText("Avg / Day")).toBeInTheDocument();
    expect(within(trendsCard as HTMLElement).getByText("Cache Hit")).toBeInTheDocument();
    expect(within(trendsCard as HTMLElement).getByText("Cost / 1M")).toBeInTheDocument();
    expect(screen.queryByText("Cached Tokens")).not.toBeInTheDocument();
    expect(screen.queryByText("Avg Daily Cost")).not.toBeInTheDocument();
    expect(screen.queryByText("Peak Token")).not.toBeInTheDocument();
    expect(screen.queryByText("Peak Cost")).not.toBeInTheDocument();
    expect(screen.queryByRole("columnheader", { name: "Total Token" })).not.toBeInTheDocument();
    expect(screen.queryByRole("cell", { name: "gpt-5" })).not.toBeInTheDocument();

    const modelUsageTab = screen.getByRole("tab", { name: "Model" });
    await userEvent.click(modelUsageTab);

    expect(screen.getByRole("heading", { name: "Model Usage Details" })).toBeInTheDocument();
    expect(screen.getByText("Model comparison")).toBeInTheDocument();
    expect(screen.getAllByText("gpt-5").length).toBeGreaterThan(0);
    expect(screen.queryByRole("cell", { name: /codex-usage-desktop/ })).not.toBeInTheDocument();

    const projectUsageTab = screen.getByRole("tab", { name: "Project" });
    await userEvent.click(projectUsageTab);

    expect(screen.getByRole("heading", { name: "Project Usage Details" })).toBeInTheDocument();
    expect(screen.getByRole("columnheader", { name: "Tokens and cost" })).toBeInTheDocument();
    expect(screen.getByRole("cell", { name: /codex-usage-desktop/ })).toBeInTheDocument();

    // Click the Daily tab to show the DailyUsageTable
    const dailyTab = screen.getByRole("tab", { name: "Daily" });
    await userEvent.click(dailyTab);

    expect(screen.getAllByRole("heading", { name: "Daily Usage" })).toHaveLength(1);
    expect(screen.getAllByText("Compare daily token composition, scale, and cost, with sorting by field.")).toHaveLength(1);
    const latestDailyCell = screen.getByRole("cell", { name: /2026-04-26/ });
    const inactiveDailyCell = screen.getByRole("cell", { name: "2026-04-24 to 2026-04-25" });
    expect(latestDailyCell.compareDocumentPosition(inactiveDailyCell) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    expect(screen.getByText("No activity (2 days)")).toBeInTheDocument();

    await userEvent.click(screen.getByRole("row", { name: "View sessions for 2026-04-26" }));
    expect(screen.getByRole("tab", { name: "Sessions" })).toHaveAttribute("aria-selected", "true");

    await userEvent.click(dailyTab);

    // Switch back to Dashboard tab to perform range selection
    const dashboardTab = screen.getByRole("tab", { name: "Dashboard" });
    await userEvent.click(dashboardTab);

    await userEvent.click(screen.getByRole("button", { name: "Select time range" }));
    await userEvent.click(screen.getByRole("menuitemradio", { name: "Last 1 Day" }));

    await waitFor(() => {
      expect(invokeMock).toHaveBeenLastCalledWith("fetch_overview", { range: "1d" });
    });
    expect(invokeMock.mock.calls.filter(([command]) => command === "fetch_codex_limits")).toHaveLength(1);
  });

  it("shows a loading state while switching to last 90 days", async () => {
    let resolve90DayOverview: (value: unknown) => void = () => {};

    invokeMock.mockImplementation(async (command: string, args?: { range?: string }) => {
      if (command === "check_for_updates") return { hasUpdate: false };
      if (command === "scan_usage") {
        return { importedDays: 3, scannedAt: "2026-04-26T00:00:00.000Z", timezone: "UTC" };
      }

      if (command === "fetch_overview" && args?.range === "30d") {
        return {
          range: "30d",
          days: 30,
          timezone: "UTC",
          startDate: "2026-03-28",
          endDate: "2026-04-26",
          updatedAt: "2026-04-26T00:00:00.000Z",
          daily: [
            {
              date: "2026-04-26",
              inputTokens: 1200,
              cachedInputTokens: 200,
              outputTokens: 400,
              totalTokens: 1600,
              costUSD: 0.005275,
            },
          ],
          totals: {
            inputTokens: 2600,
            cachedInputTokens: 400,
            outputTokens: 800,
            totalTokens: 3400,
            costUSD: 0.0088685,
            avgTokensPerDay: 113.3333333,
            avgCostPerDay: 0.0002956,
            cacheHitRate: 0.1538,
            costPerMillionTokens: 2.6083,
          },
          models: [],
          projects: [],
        };
      }

      if (command === "fetch_overview" && args?.range === "90d") {
        return new Promise((resolve) => {
          resolve90DayOverview = resolve;
        });
      }

      throw new Error(`Unexpected invoke: ${command}`);
    });

    render(<App />);

    await waitFor(() => expect(screen.getAllByText("3,400").length).toBeGreaterThan(0));
    await userEvent.click(screen.getByRole("button", { name: "Select time range" }));
    await userEvent.click(screen.getByRole("menuitemradio", { name: "Last 90 Days" }));

    expect(screen.getByRole("status", { name: "Loading Last 90 Days" })).toBeInTheDocument();
    expect(screen.getByText("Loading usage and cost data for the selected window.")).toBeInTheDocument();

    resolve90DayOverview({
      range: "90d",
      days: 90,
      timezone: "UTC",
      startDate: "2026-01-27",
      endDate: "2026-04-26",
      updatedAt: "2026-04-26T00:00:00.000Z",
      daily: [],
      totals: {
        inputTokens: 0,
        cachedInputTokens: 0,
        outputTokens: 0,
        totalTokens: 0,
        costUSD: 0,
        avgTokensPerDay: 0,
        avgCostPerDay: 0,
        cacheHitRate: 0,
        costPerMillionTokens: 0,
      },
      models: [],
      projects: [],
    });

    await waitFor(() => expect(screen.queryByRole("status", { name: "Loading Last 90 Days" })).not.toBeInTheDocument());
  });

  it("loads monthly usage from the Monthly tab", async () => {
    invokeMock.mockImplementation(async (command: string, args?: { range?: string }) => {
      if (command === "check_for_updates") return { hasUpdate: false };
      if (command === "scan_usage") {
        return { importedDays: 3, scannedAt: "2026-05-11T00:00:00.000Z", timezone: "UTC" };
      }

      if (command === "fetch_overview" && args?.range === "30d") {
        return {
          range: "30d",
          days: 30,
          timezone: "UTC",
          startDate: "2026-04-12",
          endDate: "2026-05-11",
          updatedAt: "2026-05-11T00:00:00.000Z",
          daily: [
            {
              date: "2026-05-11",
              inputTokens: 1200,
              cachedInputTokens: 200,
              outputTokens: 400,
              totalTokens: 1600,
              costUSD: 0.005275,
            },
          ],
          totals: {
            inputTokens: 1200,
            cachedInputTokens: 200,
            outputTokens: 400,
            totalTokens: 1600,
            costUSD: 0.005275,
            avgTokensPerDay: 53.3333333,
            avgCostPerDay: 0.0001758,
            cacheHitRate: 0.1666,
            costPerMillionTokens: 3.296875,
          },
          models: [],
          projects: [],
        };
      }

      if (command === "fetch_monthly_usage") {
        return {
          timezone: "UTC",
          startMonth: "2025-06",
          endMonth: "2026-05",
          updatedAt: "2026-05-11T00:00:00.000Z",
          monthly: [
            {
              month: "2026-02",
              inputTokens: 0,
              cachedInputTokens: 0,
              outputTokens: 0,
              totalTokens: 0,
              costUSD: 0,
            },
            {
              month: "2026-03",
              inputTokens: 0,
              cachedInputTokens: 0,
              outputTokens: 0,
              totalTokens: 0,
              costUSD: 0,
            },
            {
              month: "2026-04",
              inputTokens: 0,
              cachedInputTokens: 0,
              outputTokens: 0,
              totalTokens: 0,
              costUSD: 0,
            },
            {
              month: "2026-05",
              inputTokens: 1200,
              cachedInputTokens: 200,
              outputTokens: 400,
              totalTokens: 1600,
              costUSD: 0.005275,
            },
          ],
        };
      }

      throw new Error(`Unexpected invoke: ${command}`);
    });

    render(<App />);

    await waitFor(() => expect(screen.getAllByText("1,600").length).toBeGreaterThan(0));
    expect(screen.queryByText("Monthly Usage Details")).not.toBeInTheDocument();
    expect(invokeMock).not.toHaveBeenCalledWith("fetch_monthly_usage");

    const tabLabels = screen.getAllByRole("tab").map((tab) => tab.textContent);
    expect(tabLabels.indexOf("Monthly")).toBe(tabLabels.indexOf("Daily") + 1);
    expect(tabLabels.indexOf("Project")).toBe(tabLabels.indexOf("Monthly") + 1);

    await userEvent.click(screen.getByRole("tab", { name: "Monthly" }));

    await waitFor(() => expect(invokeMock).toHaveBeenCalledWith("fetch_monthly_usage"));
    const monthlyTitle = screen.getByRole("heading", { name: "Monthly Usage Details" });
    expect(monthlyTitle.tagName).toBe("H2");
    expect(monthlyTitle.closest(".rounded-lg")).toBeNull();
    expect(screen.getByText("Natural-month totals from 2025-06 to 2026-05, using the UTC timezone.")).toBeInTheDocument();
    const latestMonthlyCell = screen.getByRole("cell", { name: "2026-05" });
    const inactiveMonthlyCell = screen.getByRole("cell", { name: "2026-02 to 2026-04" });
    expect(latestMonthlyCell.compareDocumentPosition(inactiveMonthlyCell) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    expect(screen.getByText("No usage (3 months)")).toBeInTheDocument();
    expect(screen.queryByRole("cell", { name: "2026-04" })).not.toBeInTheDocument();
    expect(screen.getByRole("columnheader", { name: "Token Composition" })).toBeInTheDocument();
    expect(screen.getAllByText("1,600").length).toBeGreaterThan(0);
    expect(screen.queryByTestId("usage-trends-card")).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Export" })).not.toBeInTheDocument();
  });

  it("keeps loaded sessions visible when returning to the Sessions tab", async () => {
    let sessionFetchCount = 0;

    invokeMock.mockImplementation(async (command: string, args?: { range?: string }) => {
      if (command === "scan_usage") {
        return scan(0);
      }
      if (command === "fetch_overview" && args?.range === "30d") {
        return overview();
      }
      if (command === "fetch_session_details") {
        sessionFetchCount += 1;
        return sessionFetchCount === 1 ? [] : new Promise(() => {});
      }
      if (command === "check_for_updates") {
        return { hasUpdate: false, currentVersion: "1.0.0", latestVersion: "1.0.0", latestTag: "v1.0.0", releaseName: null, releaseNotes: null, releaseUrl: "" };
      }

      throw new Error(`Unexpected invoke: ${command}`);
    });

    render(<App />);

    await waitFor(() => expect(screen.getAllByText("1,600").length).toBeGreaterThan(0));
    await userEvent.click(screen.getByRole("tab", { name: "Sessions" }));
    expect(await screen.findByText("No session logs match the current search filters.")).toBeInTheDocument();

    await userEvent.click(screen.getByRole("tab", { name: "Dashboard" }));
    await userEvent.click(screen.getByRole("tab", { name: "Sessions" }));

    expect(screen.queryByRole("status", { name: "Loading Session Details" })).not.toBeInTheDocument();
    expect(screen.getByText("No session logs match the current search filters.")).toBeInTheDocument();
    expect(sessionFetchCount).toBe(2);
  });

  it("opens project sessions in StrictMode and restores focus and project state", async () => {
    const focus = HTMLElement.prototype.focus;
    // jsdom does not prevent focusing inert elements like the native WebView does.
    const focusSpy = vi.spyOn(HTMLElement.prototype, "focus").mockImplementation(function (this: HTMLElement, options) {
      if (!this.closest("[inert]")) focus.call(this, options);
    });
    onTestFinished(() => focusSpy.mockRestore());
    const project = { project: "/repo/app", displayName: "app", inputTokens: 100, cachedInputTokens: 20, outputTokens: 40, totalTokens: 140, costUSD: 0.001 };
    const day = { date: "2026-06-11", inputTokens: 100, cachedInputTokens: 20, outputTokens: 40, reasoningOutputTokens: 0, totalTokens: 140, costUSD: 0.001, models: ["gpt-5"], projects: [project.project] };
    const row = {
      path: "/tmp/project-session.jsonl", sessionId: "project-session", threadName: "Project task",
      modifiedAtMs: Date.parse("2026-06-11T00:00:00Z"), sizeBytes: 1024,
      ...day, dailyUsage: [day, { ...day, date: "2026-06-10" }],
    };
    invokeMock.mockImplementation(async (command: string, args?: { date?: string }) => {
      if (command === "scan_usage") return scan(0);
      if (command === "fetch_overview") return { ...overview(), projects: [project] };
      if (command === "fetch_codex_limits") return limits(80);
      if (command === "check_for_updates") return { hasUpdate: false };
      if (command === "fetch_project_session_days") return {
        startDate: "2026-05-13", endDate: "2026-06-11", timezone: "UTC", totalSessions: 1, matchingSessions: 1,
        days: ["2026-06-11", "2026-06-10"].map((date) => ({ date, sessionCount: 1, totalTokens: 140, costUSD: 0.001 })), nextBefore: null,
      };
      if (command === "fetch_project_day_sessions") return [{ ...row, dailyUsage: row.dailyUsage.filter((day) => day.date === args?.date) }];
      if (command === "fetch_session_details") return [row];
      if (command === "fetch_project_analytics") return {
        project: project.project, displayName: "app", range: "30d", startDate: "2026-05-13", endDate: "2026-06-11", timezone: "UTC",
        summary: project, daily: [day], models: [],
      };
      if (command === "fetch_session_detail") throw new Error("Replay unavailable");
      throw new Error(`Unexpected invoke: ${command}`);
    });
    const user = userEvent.setup();
    render(<StrictMode><App /></StrictMode>);
    await user.click(await screen.findByRole("tab", { name: "Project" }));
    const trigger = await screen.findByRole("button", { name: "Open analytics for app" });
    fireEvent.click(trigger);
    const projectDialog = await screen.findByRole("dialog", { name: "app" });
    const background = trigger.closest("[inert]");
    expect(screen.getByRole("tab", { name: "Project" }).closest("[inert]")).toBeNull();
    expect(background).toHaveAttribute("aria-hidden", "true");
    expect(projectDialog.closest("[inert]")).toBeNull();
    const close = within(projectDialog).getByRole("button", { name: "Close project details" });
    expect(close).toHaveFocus();
    await user.tab();
    expect(within(projectDialog).getByRole("application")).toHaveFocus();
    await user.tab();
    const search = within(projectDialog).getByRole("textbox", { name: "Search project sessions" });
    expect(search).toHaveFocus();
    await user.type(search, "Project task");
    await waitFor(() => expect(invokeMock).toHaveBeenCalledWith("fetch_project_session_days", expect.objectContaining({ query: "Project task" })));
    await waitFor(() => expect(projectDialog.querySelector('#date-group-2026-06-10')).toBeInTheDocument());
    const olderGroup = projectDialog.querySelector('#date-group-2026-06-10')!;
    const collapse = within(olderGroup as HTMLElement).getAllByRole("button")[0];
    expect(collapse).toHaveAttribute("aria-expanded", "false");
    await user.click(collapse);
    await waitFor(() => expect(within(olderGroup as HTMLElement).getByText("Project task", { selector: "h3" })).toBeInTheDocument());
    await user.click(collapse);
    const card = within(projectDialog.querySelector<HTMLElement>("#date-group-2026-06-11")!).getByText("Project task", { selector: "h3" }).closest("article")!;
    collapse.focus();
    await user.tab();
    const loadMoreButton = within(projectDialog).getByRole("button", { name: "Load more days" });
    expect(loadMoreButton).toHaveFocus();
    await user.tab();
    const sessionsButton = within(projectDialog).getByRole("button", { name: "View in Sessions Tab" });
    expect(screen.getByRole("button", { name: "Collapse sidebar" })).toHaveFocus();
    await user.tab({ shift: true });
    expect(loadMoreButton).toHaveFocus();
    within(projectDialog).getByRole("button", { name: "Refresh project sessions" }).focus();
    await user.tab();
    expect(sessionsButton).toHaveFocus();
    await user.tab({ shift: true });
    // jsdom does not skip the inert background during native Tab traversal.
    screen.getByRole("button", { name: "Settings" }).focus();
    expect(screen.getByRole("button", { name: "Settings" })).toHaveFocus();
    await user.tab({ shift: true });
    expect(screen.getByRole("button", { name: "Check limits" })).toHaveFocus();
    await user.tab({ shift: true });
    expect(screen.getByRole("tab", { name: "Project" })).toHaveFocus();
    loadMoreButton.focus();
    await user.tab({ shift: true });
    expect(collapse).toHaveFocus();
    const scroll = within(projectDialog).getByTestId("project-modal-scroll");
    fireEvent.scroll(scroll, { target: { scrollTop: 250 } });
    fireEvent.click(card);
    await screen.findByRole("dialog", { name: "Project task" });
    const sessionTab = screen.getByRole("tab", { name: "Project task" });
    expect(sessionTab).toHaveFocus();
    await user.tab();
    expect(screen.getByRole("button", { name: "Close tab: Project task" })).toHaveFocus();
    await user.tab({ shift: true });
    expect(sessionTab).toHaveFocus();
    expect(invokeMock).toHaveBeenCalledWith("fetch_session_detail", { path: row.path });
    expect(projectDialog).toHaveAttribute("inert");
    expect(projectDialog).toHaveAttribute("aria-hidden", "true");
    await user.keyboard("{Escape}");
    expect(screen.queryByRole("dialog", { name: "Project task" })).not.toBeInTheDocument();
    expect(screen.getByRole("dialog", { name: "app" })).toBe(projectDialog);
    expect(card).toHaveFocus();
    expect(search).toHaveValue("Project task");
    expect(collapse).toHaveAttribute("aria-expanded", "false");
    expect(scroll.scrollTop).toBe(250);
    expect(invokeMock.mock.calls.filter(([command, args]) => command === "fetch_project_session_days" && args.query === "")).toHaveLength(1);
    await user.keyboard("{Escape}");
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
    expect(trigger).toHaveFocus();
    expect(background).not.toHaveAttribute("inert");
    expect(document.body.style.overflow).toBe("");
    await user.click(trigger);
    await user.click(await screen.findByRole("button", { name: "View in Sessions Tab" }));
    await waitFor(() => expect(screen.getByRole("tab", { name: "Sessions" })).toHaveAttribute("aria-selected", "true"));
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
    expect(await screen.findByText("Filtering by Project")).toBeInTheDocument();
  }, 15_000);

  it("updates the refreshed session without reloading the complete session list", async () => {
    mockLoadedDashboard();
    const fallback = invokeMock.getMockImplementation()!;
    const row = {
      path: "/tmp/refresh.jsonl", sessionId: "refresh.jsonl", threadName: "Refresh target",
      modifiedAtMs: Date.parse("2026-06-11T00:00:00Z"), sizeBytes: 100,
      inputTokens: 100, cachedInputTokens: 20, outputTokens: 40, reasoningOutputTokens: 0,
      totalTokens: 140, costUSD: 0.001, models: ["gpt-5"], projects: ["/repo/app"],
      dailyUsage: [{ date: "2026-06-11", inputTokens: 100, cachedInputTokens: 20,
        outputTokens: 40, reasoningOutputTokens: 0, totalTokens: 140, costUSD: 0.001,
        models: ["gpt-5"], projects: ["/repo/app"] }],
    };
    const updated = { ...row, threadName: "Refreshed target", totalTokens: 240,
      inputTokens: 200, dailyUsage: [{ ...row.dailyUsage[0], totalTokens: 240, inputTokens: 200 }] };
    const detail = {
      path: row.path, sessionId: row.sessionId, threadName: row.threadName,
      modifiedAtMs: row.modifiedAtMs, sizeBytes: row.sizeBytes, rawJsonl: "", agents: [], turns: [],
      summary: { startTime: null, endTime: null, durationMs: null, timeToFirstTokenMs: null,
        cwd: "/repo/app", projects: row.projects, models: row.models, cliVersion: null, git: {},
        inputTokens: 100, cachedInputTokens: 20, outputTokens: 40, reasoningOutputTokens: 0,
        totalTokens: 140, costUSD: 0.001, turnCount: 0, messageCount: 0, toolCallCount: 0,
        patchCount: 0, errorCount: 0 },
    };
    invokeMock.mockImplementation(async (command: string, args?: unknown) => {
      if (command === "fetch_session_details") return [row];
      if (command === "fetch_session_detail") return detail;
      if (command === "rescan_session") return {
        scan: scan(1), session: updated,
        detail: { ...detail, threadName: updated.threadName, summary: { ...detail.summary, totalTokens: 240, inputTokens: 200 } },
      };
      return fallback(command, args);
    });
    render(<App />);
    await waitFor(() => expect(screen.getByRole("button", { name: "Rescan local logs" })).toBeEnabled());
    await userEvent.click(screen.getByRole("tab", { name: "Sessions" }));
    await userEvent.click(await screen.findByText("Refresh target"));
    const refresh = await screen.findByRole("button", { name: "Refresh this session" });
    await waitFor(() => expect(refresh).toBeEnabled());
    const overviewRequests = invokeMock.mock.calls.filter(([command]) => command === "fetch_overview").length;
    await userEvent.click(refresh);
    await waitFor(() => expect(refresh).toHaveAttribute("aria-busy", "false"));
    expect(invokeMock.mock.calls.filter(([command]) => command === "fetch_session_details")).toHaveLength(1);
    expect(invokeMock.mock.calls.filter(([command]) => command === "fetch_overview")).toHaveLength(overviewRequests + 1);
    await userEvent.click(screen.getByRole("button", { name: "Close tab: Refreshed target" }));
    expect(screen.getByText("Refreshed target")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Open session Refreshed target" })).toHaveTextContent("240");
  });

  it("opens a session replay modal from a session row", async () => {
    const longToolOutput = `${"tool output preview ".repeat(160)}LONG_TOOL_OUTPUT_TAIL`;
    const longArguments = `first command\nsecond command\n${"argument preview ".repeat(30)}LONG_ARGUMENT_TAIL`;
    const execArguments = `const r = await tools.exec_command({cmd:${JSON.stringify(longArguments)},workdir:"/repo/app",yield_time_ms:10000,max_output_tokens:4000}); text(r.output);`;
    const batchExecArguments = 'const results = await Promise.allSettled([tools.exec_command({cmd:"pnpm test"}),tools.exec_command({cmd:"rtk rg missing src"})]); for (const result of results) text(result);';
    const batchExecOutput = JSON.stringify([
      { text: "Script completed\nWall time 0.3 seconds\nOutput:\n", type: "input_text" },
      { text: '{"status":"fulfilled","value":{"wall_time_seconds":0.2,"exit_code":0,"output":"tests passed"}}\n{"status":"fulfilled","value":{"wall_time_seconds":0.1,"exit_code":1,"output":""}}', type: "input_text" },
    ]);
    const webSearchArguments = 'const res = await tools.web__run({search_query:[{q:"first search query"},{q:"second search query"}],response_length:"short"}); text(res);';
    const webSearchOutput = JSON.stringify([
      { text: "Script completed\nWall time 1.25 seconds\nOutput:\n", type: "input_text" },
      { text: "First result\n--------------------------------------------------------------------------------\nSecond result\n--------------------------------------------------------------------------------\n{\"nested\":{\"visible\":true}}", type: "input_text" },
    ]);
    const directWebSearchOutput = JSON.stringify([{
      type: "text_result",
      title: "Codex Usage Desktop",
      url: "https://github.com/itvincent-git/codex-usage-desktop",
      domain: "github.com",
      snippet: "A local dashboard for Codex CLI token usage.",
      ref_id: "turn0search0",
    }]);
    const applyPatchArguments = 'const patch = "*** Begin Patch\\n*** Update File: /repo/app/src/example.ts\\n@@\\n-old\\n+new\\n*** End Patch";\ntext(await tools.apply_patch(patch));';
    const execOutput = JSON.stringify([
      { text: "Script completed\nWait time 1.25 seconds\nOutput:\n", type: "input_text" },
      { text: longToolOutput, type: "input_text" },
    ]);
    const rawJsonl = [
      JSON.stringify({ timestamp: "2026-06-11T00:00:00.000Z", type: "event_msg", payload: { type: "user_message", turn_id: "turn-1", text: "Replay this session" } }),
      `${"x".repeat(4100)}raw-only-marker`,
      JSON.stringify({ timestamp: "2026-06-11T00:00:01.000Z", type: "event_msg", payload: { type: "assistant_message", turn_id: "turn-1", text: "third-preview-line" } }),
    ].join("\n");

    invokeMock.mockImplementation(async (command: string, args?: { range?: string; path?: string }) => {
      if (command === "fetch_codex_limits") {
        return limits(80);
      }
      if (command === "scan_usage") {
        return scan(0);
      }
      if (command === "fetch_overview" && args?.range === "30d") {
        return overview();
      }
      if (command === "check_for_updates") {
        return { hasUpdate: false, currentVersion: "1.0.0", latestVersion: "1.0.0", latestTag: "v1.0.0", releaseName: null, releaseNotes: null, releaseUrl: "" };
      }
      if (command === "fetch_session_details") {
        return [
          {
            path: "/tmp/session-replay.jsonl",
            sessionId: "session-replay.jsonl",
            threadName: "Replay summary",
            modifiedAtMs: new Date("2026-06-11T00:00:02.000Z").getTime(),
            sizeBytes: rawJsonl.length,
            inputTokens: 100,
            cachedInputTokens: 20,
            outputTokens: 40,
            reasoningOutputTokens: 0,
            totalTokens: 140,
            costUSD: 0.001,
            models: ["gpt-5"],
            projects: ["/repo/app"],
            dailyUsage: [
              {
                date: "2026-06-11",
                inputTokens: 100,
                cachedInputTokens: 20,
                outputTokens: 40,
                reasoningOutputTokens: 0,
                totalTokens: 140,
                costUSD: 0.001,
                models: ["gpt-5"],
                projects: ["/repo/app"],
              },
            ],
          },
        ];
      }
      if (command === "fetch_session_detail" && args?.path === "/tmp/session-replay.jsonl") {
        return {
          path: "/tmp/session-replay.jsonl",
          sessionId: "session-replay.jsonl",
          threadName: "Updated replay summary",
          modifiedAtMs: new Date("2026-06-11T00:00:02.000Z").getTime(),
          sizeBytes: rawJsonl.length,
          rawJsonl,
          summary: {
            startTime: "2026-06-11T00:00:00.000Z",
            endTime: "2026-06-11T00:00:02.000Z",
            durationMs: 2000,
            timeToFirstTokenMs: 1000,
            cwd: "/repo/app",
            projects: ["/repo/app"],
            models: ["gpt-5"],
            cliVersion: "1.0.0",
            git: {},
            inputTokens: 100,
            cachedInputTokens: 20,
            outputTokens: 40,
            reasoningOutputTokens: 0,
            totalTokens: 140,
            costUSD: 0.001,
            turnCount: 1,
            messageCount: 1,
            toolCallCount: 4,
            patchCount: 2,
            errorCount: 1,
          },
          turns: [
            {
              turnId: "turn-1",
              startedAt: "2026-06-11T00:00:00.000Z",
              completedAt: "2026-06-11T00:00:02.000Z",
              durationMs: 2000,
              systemMessages: [
                { timestamp: "2026-06-11T00:00:00.000Z", kind: "base_instructions", text: "system-1\nsystem-2\nsystem-3\nSYSTEM_TAIL" },
              ],
              userMessages: [{ timestamp: "2026-06-11T00:00:00.000Z", kind: "user_message", text: "Replay this session\nuser-2\nuser-3\nuser-4\nuser-5\nuser-6\nuser-7\nuser-8\nuser-9\nuser-10\nUSER_TAIL" }],
              assistantMessages: [{ timestamp: "2026-06-11T00:00:00.000Z", kind: "assistant_message", text: "assistant-1\nassistant-2\nassistant-3\nassistant-4\nassistant-5\nassistant-6\nassistant-7\nassistant-8\nassistant-9\nassistant-10\nASSISTANT_TAIL" }],
              reasoningSummaries: [{ timestamp: "2026-06-11T00:00:00.250Z", kind: "reasoning", text: "Reasoning fixture" }],
              toolCalls: [
                {
                  callId: "call-1",
                  name: "exec",
                  status: "completed",
                  arguments: execArguments,
                  output: execOutput,
                  stderr: null,
                  startedAt: "2026-06-11T00:00:00.500Z",
                  completedAt: "2026-06-11T00:00:01.500Z",
                  durationMs: 1000,
                  isError: false,
                },
                {
                  callId: "call-direct-web-search",
                  name: "web_search",
                  status: "completed",
                  arguments: JSON.stringify({ q: "codex usage desktop" }),
                  output: directWebSearchOutput,
                  stderr: null,
                  startedAt: "2026-06-11T00:00:01.500Z",
                  completedAt: "2026-06-11T00:00:01.510Z",
                  durationMs: 10,
                  isError: false,
                },
                {
                  callId: "call-web-search",
                  name: "exec",
                  status: "completed",
                  arguments: webSearchArguments,
                  output: webSearchOutput,
                  stderr: null,
                  startedAt: "2026-06-11T00:00:01.500Z",
                  completedAt: "2026-06-11T00:00:01.510Z",
                  durationMs: 10,
                  isError: false,
                },
                {
                  callId: "call-wait",
                  name: "wait",
                  status: "completed",
                  arguments: JSON.stringify({ cell_id: "8", yield_time_ms: 1000, max_tokens: 30000 }),
                  output: JSON.stringify([
                    { text: "Wait completed\n", type: "input_text" },
                    { text: "Background task output", type: "input_text" },
                    { detail: "high", image_url: "data:image/png;base64,dGVzdA==", type: "input_image" },
                  ]),
                  stderr: null,
                  startedAt: "2026-06-11T00:00:01.500Z",
                  completedAt: "2026-06-11T00:00:01.510Z",
                  durationMs: 10,
                  isError: false,
                },
                {
                  callId: "call-apply-patch",
                  name: "functions.exec",
                  status: "completed",
                  arguments: applyPatchArguments,
                  output: JSON.stringify({}),
                  stderr: null,
                  startedAt: "2026-06-11T00:00:01.505Z",
                  completedAt: "2026-06-11T00:00:01.510Z",
                  durationMs: 5,
                  isError: false,
                },
                {
                  callId: "call-input",
                  name: "request_user_input",
                  status: "completed",
                  arguments: JSON.stringify({
                    questions: [{
                      header: "Display mode",
                      id: "display_mode",
                      question: "How should the session item be displayed?",
                      options: [
                        { label: "Option cards (Recommended)", description: "Show each choice as a readable option card." },
                        { label: "Raw JSON", description: "Keep showing the tool arguments as JSON." },
                      ],
                    }],
                  }),
                  output: JSON.stringify({ answers: { display_mode: { answers: ["Option cards (Recommended)"] } } }),
                  stderr: null,
                  startedAt: "2026-06-11T00:00:01.510Z",
                  completedAt: "2026-06-11T00:00:01.550Z",
                  durationMs: 40,
                  isError: false,
                },
              ],
              patchResults: [
                { callId: "patch-1", success: true, output: "PATCH_SUCCESS_OUTPUT", timestamp: "2026-06-11T00:00:01.600Z", isError: false },
                { callId: "patch-2", success: false, output: "PATCH_FAILURE_OUTPUT", timestamp: "2026-06-11T00:00:01.700Z", isError: true },
              ],
              tokenEvents: [
                {
                  timestamp: "2026-06-11T00:00:02.000Z",
                  model: "gpt-5",
                  inputTokens: 100,
                  cachedInputTokens: 20,
                  outputTokens: 40,
                  reasoningOutputTokens: 0,
                  totalTokens: 140,
                },
              ],
              errors: ["Replay error fixture"],
              items: [
                { kind: "message", timestamp: "2026-06-11T00:00:00.000Z", role: "system", source: "base_instructions", text: "system-1\nsystem-2\nsystem-3\nSYSTEM_TAIL" },
                { kind: "message", timestamp: "2026-06-11T00:00:00.000Z", role: "developer", source: "developer_message", text: "developer-1\ndeveloper-2\ndeveloper-3\nDEVELOPER_TAIL" },
                { kind: "message", timestamp: "2026-06-11T00:00:00.000Z", role: "user", source: "user_message", text: "Replay this session\nuser-2\nuser-3\nuser-4\nuser-5\nuser-6\nuser-7\nuser-8\nuser-9\nuser-10\nUSER_TAIL", rawJsonlLineNumbers: [1] },
                { kind: "message", timestamp: "2026-06-11T00:00:01.000Z", role: "assistant", source: "assistant_message", text: "assistant-1\nassistant-2\nassistant-3\nassistant-4\nassistant-5\nassistant-6\nassistant-7\nassistant-8\nassistant-9\nassistant-10\n**ASSISTANT_TAIL**\n\n| Feature | Status |\n| --- | --- |\n| Markdown | Ready |\n\n```typescript\nconst answer = 42;\n```\n\n$$\nE = mc^2\n$$" },
                { kind: "reasoning", timestamp: "2026-06-11T00:00:00.250Z", text: "Reasoning fixture" },
                {
                  kind: "toolCall",
                  callId: "call-direct-web-search",
                  name: "web_search",
                  status: "completed",
                  arguments: JSON.stringify({ q: "codex usage desktop" }),
                  output: directWebSearchOutput,
                  stderr: null,
                  startedAt: "2026-06-11T00:00:01.500Z",
                  completedAt: "2026-06-11T00:00:01.510Z",
                  durationMs: 10,
                  isError: false,
                },
                {
                  kind: "toolCall",
                  callId: "call-web-search",
                  name: "exec",
                  status: "completed",
                  arguments: webSearchArguments,
                  output: webSearchOutput,
                  stderr: null,
                  startedAt: "2026-06-11T00:00:01.500Z",
                  completedAt: "2026-06-11T00:00:01.510Z",
                  durationMs: 10,
                  isError: false,
                },
                {
                  kind: "toolCall",
                  callId: "call-1",
                  name: "exec",
                  status: "completed",
                  arguments: execArguments,
                  output: execOutput,
                  stderr: null,
                  startedAt: "2026-06-11T00:00:00.500Z",
                  completedAt: "2026-06-11T00:00:01.500Z",
                  durationMs: 1000,
                  isError: false,
                },
                {
                  kind: "tokenUsage",
                  timestamp: "2026-06-11T00:00:02.000Z",
                  model: "gpt-5",
                  inputTokens: 50_000,
                  cachedInputTokens: 400,
                  outputTokens: 384,
                  reasoningOutputTokens: 0,
                  totalTokens: 50_784,
                },
                {
                  kind: "tokenUsage",
                  timestamp: "2026-06-11T00:00:02.100Z",
                  model: "gpt-5",
                  inputTokens: 55_000,
                  cachedInputTokens: 500,
                  outputTokens: 1_500,
                  reasoningOutputTokens: 0,
                  totalTokens: 56_500,
                },
                {
                  kind: "toolCall",
                  callId: "call-batch",
                  name: "exec",
                  status: "completed",
                  arguments: batchExecArguments,
                  output: batchExecOutput,
                  stderr: null,
                  startedAt: "2026-06-11T00:00:01.500Z",
                  completedAt: "2026-06-11T00:00:01.800Z",
                  durationMs: 300,
                  isError: false,
                },
                {
                  kind: "toolCall",
                  callId: "call-running-tests",
                  name: "exec",
                  status: "running",
                  arguments: JSON.stringify({ cmd: "pnpm test src/App.test.tsx && pnpm typecheck" }),
                  output: "running test output\n› Sent: y\ncontinued test output",
                  stderr: null,
                  startedAt: "2026-06-11T00:00:01.500Z",
                  completedAt: null,
                  durationMs: 11000,
                  isError: false,
                },
                {
                  kind: "toolCall",
                  callId: "call-failed-tests",
                  name: "exec",
                  status: "failed",
                  arguments: JSON.stringify({ cmd: "pnpm test src/App.test.tsx" }),
                  output: "Script completed\nWall time 14.2 seconds\nOutput:\n2 tests failed",
                  stderr: null,
                  startedAt: "2026-06-11T00:00:01.500Z",
                  completedAt: "2026-06-11T00:00:15.700Z",
                  durationMs: 14200,
                  isError: true,
                },
                {
                  kind: "toolCall",
                  callId: "call-stopped-dev-server",
                  name: "exec",
                  status: "stopped",
                  arguments: JSON.stringify({ cmd: "pnpm tauri dev" }),
                  output: "shutting down\nProcess stopped with signal SIGTERM",
                  stderr: null,
                  startedAt: "2026-06-11T00:00:01.500Z",
                  completedAt: "2026-06-11T00:00:13.500Z",
                  durationMs: 12000,
                  isError: false,
                },
                {
                  kind: "toolCall",
                  callId: "call-wait",
                  name: "wait",
                  status: "completed",
                  arguments: JSON.stringify({ cell_id: "8", yield_time_ms: 1000, max_tokens: 30000 }),
                  output: JSON.stringify([
                    { text: "Wait completed\n", type: "input_text" },
                    { text: "Background task output", type: "input_text" },
                    { detail: "high", image_url: "data:image/png;base64,dGVzdA==", type: "input_image" },
                  ]),
                  stderr: null,
                  startedAt: "2026-06-11T00:00:01.500Z",
                  completedAt: "2026-06-11T00:00:01.510Z",
                  durationMs: 10,
                  isError: false,
                },
                {
                  kind: "toolCall",
                  callId: "call-apply-patch",
                  name: "functions.exec",
                  status: "completed",
                  arguments: applyPatchArguments,
                  output: JSON.stringify({}),
                  stderr: null,
                  startedAt: "2026-06-11T00:00:01.505Z",
                  completedAt: "2026-06-11T00:00:01.510Z",
                  durationMs: 5,
                  isError: false,
                },
                {
                  kind: "toolCall",
                  callId: "call-input",
                  name: "request_user_input",
                  status: "completed",
                  arguments: JSON.stringify({
                    questions: [{
                      header: "Display mode",
                      id: "display_mode",
                      question: "How should the session item be displayed?",
                      options: [
                        { label: "Option cards (Recommended)", description: "Show each choice as a readable option card." },
                        { label: "Raw JSON", description: "Keep showing the tool arguments as JSON." },
                      ],
                    }],
                  }),
                  output: JSON.stringify({ answers: { display_mode: { answers: ["Option cards (Recommended)"] } } }),
                  stderr: null,
                  startedAt: "2026-06-11T00:00:01.510Z",
                  completedAt: "2026-06-11T00:00:01.550Z",
                  durationMs: 40,
                  isError: false,
                },
                { kind: "patch", callId: "patch-1", success: true, output: "PATCH_SUCCESS_OUTPUT", timestamp: "2026-06-11T00:00:01.600Z", isError: false },
                { kind: "patch", callId: "patch-2", success: false, output: "PATCH_FAILURE_OUTPUT", timestamp: "2026-06-11T00:00:01.700Z", isError: true },
                { kind: "error", timestamp: "2026-06-11T00:00:01.800Z", text: "Replay error fixture" },
                { kind: "notice", timestamp: "2026-06-11T00:00:01.900Z", label: "Replay notice", text: "Notice fixture" },
              ],
            },
          ],
        };
      }
      if (command === "reveal_in_file_manager") return undefined;

      throw new Error(`Unexpected invoke: ${command}`);
    });

    render(<App />);
    await waitFor(() => expect(screen.getAllByText("1,600").length).toBeGreaterThan(0));

    await userEvent.click(screen.getByRole("tab", { name: "Sessions" }));
    await waitFor(() => expect(invokeMock).toHaveBeenCalledWith("fetch_session_details"));

    document.body.style.overflow = "auto";
    expect(await screen.findByText("Replay summary")).toBeInTheDocument();
    expect(screen.getByText("session-replay")).toBeInTheDocument();
    await userEvent.click(screen.getByText("Replay summary"));

    expect(await screen.findByRole("dialog", { name: "Updated replay summary" })).toBeInTheDocument();
    expect(screen.getByRole("tab", { name: "Replay summary" })).toHaveFocus();
    const detailHeader = screen.getByRole("dialog", { name: "Updated replay summary" }).querySelector("header")!;
    expect(detailHeader).toHaveClass("py-1.5");
    expect(screen.getByRole("button", { name: /Details/ })).toHaveAttribute("aria-expanded", "false");
    expect(within(detailHeader).queryByText("session-replay")).not.toBeInTheDocument();
    await userEvent.click(screen.getByRole("button", { name: /Details/ }));
    expect(screen.getByRole("button", { name: /Details/ })).toHaveAttribute("aria-expanded", "true");
    const detailSummary = screen.getByRole("region", { name: "Session summary" });
    const sessionIdButton = within(detailSummary).getByRole("button", { name: "Copy session ID" });
    expect(sessionIdButton).toHaveClass("border-zinc-300/70");
    await userEvent.click(sessionIdButton);
    expect(writeTextMock).toHaveBeenCalledWith("session-replay");
    expect(sessionIdButton).toHaveAccessibleName("Session ID copied");
    expect(within(detailSummary).getByRole("button", { name: "Copy project path: /repo/app" })).toHaveClass("border-blue-300/60");
    expect(within(detailSummary).getByText("gpt-5")).toHaveClass("border-emerald-300/60");
    expect(screen.getAllByText("session-replay").length).toBeGreaterThan(0);
    expect(screen.getByRole("dialog").closest("[inert]")).toBeNull();
    fireEvent.scroll(screen.getByTestId("session-detail-scroll"), { target: { scrollTop: 20 } });
    expect(detailHeader).toHaveClass("py-1");
    expect(screen.queryByRole("region", { name: "Session summary" })).not.toBeInTheDocument();
    expect(detailSummary.parentElement).toHaveAttribute("inert");
    fireEvent.scroll(screen.getByTestId("session-detail-scroll"), { target: { scrollTop: 0 } });
    expect(screen.getByRole("region", { name: "Session summary" })).toBeVisible();
    expect(detailSummary.parentElement).not.toHaveAttribute("inert");
    const turnButton = screen.getByRole("button", { name: /Turn turn-1/ });
    expect(turnButton.closest("section")).toHaveClass("rounded-xl", "border-2", "border-border/50");
    expect(turnButton).toHaveAttribute("aria-expanded", "true");
    expect(turnButton).toHaveTextContent("4 messages");
    expect(turnButton).toHaveTextContent("6 tools");
    expect(turnButton).toHaveTextContent("2 patches");
    expect(turnButton).toHaveTextContent("1 error");
    expect(turnButton).toHaveTextContent("1 token event");
    expect(turnButton).toHaveTextContent("Collapse");
    expect(screen.getByText("System prompt")).toBeInTheDocument();
    const systemButton = screen.getByRole("button", { name: /System prompt/ });
    const developerButton = screen.getByRole("button", { name: /Developer/ });
    const userButton = screen.getByRole("button", { name: /User/ });
    const assistantButton = screen.getByRole("button", { name: /Assistant/ });
    expect(systemButton).toHaveAttribute("aria-expanded", "false");
    expect(developerButton).toHaveAttribute("aria-expanded", "false");
    expect(userButton).toHaveAttribute("aria-expanded", "true");
    expect(assistantButton).toHaveAttribute("aria-expanded", "true");
    expect(systemButton).toHaveTextContent("Expand");
    expect(developerButton).toHaveTextContent("Expand");
    expect(userButton).toHaveTextContent("Collapse");
    expect(assistantButton).toHaveTextContent("Collapse");
    expect(systemButton.nextElementSibling).toHaveClass("line-clamp-3");
    expect(developerButton.nextElementSibling).toHaveClass("line-clamp-3");
    expect(systemButton.nextElementSibling).not.toHaveTextContent("SYSTEM_TAIL");
    expect(developerButton.nextElementSibling).not.toHaveTextContent("DEVELOPER_TAIL");
    expect(screen.getAllByText(/Replay this session/).length).toBeGreaterThan(0);
    expect(screen.queryByText(/LONG_TOOL_OUTPUT_TAIL/)).not.toBeInTheDocument();
    expect(screen.queryByText(/LONG_ARGUMENT_TAIL/)).not.toBeInTheDocument();
    expect(screen.queryByText(/raw-only-marker/)).not.toBeInTheDocument();

    const userItem = userButton.parentElement!;
    const rawJsonlButton = within(userItem).getByRole("button", { name: "View raw JSONL" });
    await userEvent.click(rawJsonlButton);
    expect(within(userItem).getByText(rawJsonl.split("\n")[0], { exact: true })).toBeInTheDocument();
    await userEvent.click(within(userItem).getByRole("button", { name: "Hide raw JSONL" }));
    expect(screen.queryByText(rawJsonl.split("\n")[0], { exact: true })).not.toBeInTheDocument();

    const assistantItem = assistantButton.parentElement!;
    await waitFor(
      () => expect(assistantItem.querySelector(".session-markdown")).toBeInTheDocument(),
      { timeout: 5_000 },
    );
    expect(within(assistantItem).getByText("ASSISTANT_TAIL").tagName).toBe("STRONG");
    expect(assistantItem.querySelector("table")).toBeInTheDocument();
    expect(assistantItem.querySelector("code.language-typescript.hljs .hljs-keyword")).toHaveTextContent("const");
    expect(assistantItem.querySelector(".katex-display")).toBeInTheDocument();

    const toolCallButton = screen.getByRole("button", { name: /Ran first command/ });
    const toolCall = toolCallButton.parentElement!;
    expect(toolCallButton).toHaveAttribute("aria-expanded", "false");
    expect(toolCallButton.querySelector('[title="Process exited successfully"]')).toHaveClass("text-emerald-700");
    expect(toolCall).toHaveTextContent("first command");
    expect(toolCall).toHaveTextContent("└ tool output preview");
    expect(toolCall).not.toHaveTextContent("Working directory: /repo/app");
    expect(toolCall).not.toHaveTextContent("Script completed");
    expect(toolCall).not.toHaveTextContent("Wall time");
    expect(toolCall).not.toHaveTextContent("Wait time");
    expect(toolCall).not.toHaveTextContent("yield time");
    expect(toolCall).not.toHaveTextContent("input_text");
    expect(toolCall).not.toHaveTextContent('"text"');
    const tokenMetadata = within(toolCallButton).getByTestId("token-metadata");
    expect(tokenMetadata).toHaveTextContent("56.5k (+5.7k) tokens");
    expect(tokenMetadata).toHaveClass("text-violet-500/80");
    expect(tokenMetadata).toHaveAttribute("title", expect.stringContaining(
      "Model: gpt-5\nInput (incl. cache): 55,000\nCached: 500\nOutput: 1,500\nReasoning: 0\nTotal tokens: 56,500\nTime:",
    ));
    expect(toolCall).not.toHaveTextContent("50.8k tokens");
    expect(toolCall).not.toHaveClass("border-fuchsia-300/70");
    await userEvent.click(toolCallButton);
    expect(toolCallButton).toHaveAttribute("aria-expanded", "true");
    expect(toolCallButton).toHaveTextContent("Collapse");
    expect(toolCall).toHaveTextContent("LONG_ARGUMENT_TAIL");
    expect(toolCall).toHaveTextContent("LONG_TOOL_OUTPUT_TAIL");
    await userEvent.click(toolCallButton);
    expect(toolCallButton).toHaveAttribute("aria-expanded", "false");
    expect(toolCall).not.toHaveTextContent("LONG_ARGUMENT_TAIL");
    expect(toolCall).not.toHaveTextContent("LONG_TOOL_OUTPUT_TAIL");
    const batchCall = screen.getByRole("button", { name: /Ran pnpm test$/ }).closest(".rounded-lg")! as HTMLElement;
    expect(batchCall).not.toHaveTextContent("Promise.allSettled");
    expect(within(batchCall).getByRole("button", { name: /Ran rtk rg missing src/ })).toBeInTheDocument();
    const batchSuccess = within(batchCall).getByRole("button", { name: "Output #1" });
    const batchFailure = within(batchCall).getByRole("button", { name: "Output #2" });
    expect(batchSuccess.parentElement).toHaveTextContent("tests passed");
    expect(batchSuccess.parentElement).not.toHaveTextContent("Exit code:");
    expect(batchSuccess.parentElement).not.toHaveTextContent("Wall time:");
    expect(batchFailure.parentElement).not.toHaveTextContent("Exit code:");
    expect(batchFailure.parentElement).not.toHaveTextContent("Wall time:");
    expect(batchFailure.querySelector(".text-error-foreground")).toBeInTheDocument();
    const runningActivity = screen.getByRole("button", { name: /Running pnpm test src\/App.test.tsx && pnpm typecheck/ });
    expect(runningActivity).toHaveAttribute("aria-expanded", "false");
    expect(runningActivity.parentElement).toHaveTextContent("running test output");
    await userEvent.click(runningActivity);
    expect(runningActivity.parentElement).toHaveTextContent("› Sent: y");
    const failedActivity = screen.getByRole("button", { name: /Ran pnpm test src\/App.test.tsx/ });
    expect(failedActivity).toHaveAttribute("aria-expanded", "false");
    expect(failedActivity.querySelector('[title="Process exited with an error"]')).toHaveClass("text-error-foreground");
    expect(failedActivity.parentElement).toHaveTextContent("└ 2 tests failed");
    const stoppedActivity = screen.getByRole("button", { name: /Stopped \(SIGTERM\) pnpm tauri dev/ });
    expect(stoppedActivity.parentElement).toHaveTextContent("└ shutting down");
    expect(stoppedActivity.parentElement).not.toHaveTextContent("Process stopped with signal");
    const webSearchButton = screen.getByRole("button", { name: /Searched the web for first search query/ });
    const webSearchCall = webSearchButton.parentElement!;
    expect(webSearchCall).toHaveTextContent("first search query");
    expect(webSearchCall).toHaveTextContent("second search query");
    expect(webSearchCall).toHaveClass("rounded-lg", "border", "border-cyan-300/70", "bg-cyan-50/70");
    expect(webSearchCall).not.toHaveTextContent("tools.web__run");
    expect(webSearchCall).not.toHaveTextContent("search_query");
    expect(webSearchCall).not.toHaveTextContent("--------------------------------------------------------------------------------");
    expect(webSearchCall).not.toHaveTextContent("First result");
    await userEvent.click(webSearchButton);
    expect(webSearchCall).toHaveTextContent("Search result 1");
    expect(webSearchCall).toHaveTextContent("First result");
    expect(webSearchCall).toHaveTextContent("Search result 2");
    expect(webSearchCall).toHaveTextContent("Second result");
    expect(webSearchCall).toHaveTextContent("Search result 3");
    expect(screen.getByText("Search result 3").nextElementSibling?.textContent).toBe('{\n  "nested": {\n    "visible": true\n  }\n}');
    const directWebSearchButton = screen.getByRole("button", { name: /Searched the web for codex usage desktop/ });
    expect(directWebSearchButton.parentElement).not.toHaveTextContent("A local dashboard for Codex CLI token usage.");
    await userEvent.click(directWebSearchButton);
    const directWebSearchLink = screen.getByRole("link", { name: "Codex Usage Desktop" });
    const directWebSearchCall = directWebSearchLink.closest("article")!.parentElement!.parentElement!;
    expect(directWebSearchLink).toHaveAttribute("href", "https://github.com/itvincent-git/codex-usage-desktop");
    expect(directWebSearchCall).toHaveTextContent("github.com");
    expect(directWebSearchCall).toHaveTextContent("A local dashboard for Codex CLI token usage.");
    expect(directWebSearchCall).not.toHaveTextContent('"ref_id"');
    expect(directWebSearchCall).not.toHaveTextContent('"type"');
    const waitCallButton = screen.getByRole("button", { name: /wait · completed/ });
    const waitCall = waitCallButton.parentElement!;
    expect(waitCall).toHaveTextContent("Process session8");
    expect(waitCall).toHaveTextContent("Wait interval (ms)1000");
    expect(waitCall).toHaveTextContent("Output token limit30000");
    expect(waitCall).not.toHaveTextContent("cell_id");
    expect(waitCall).not.toHaveTextContent("yield_time_ms");
    expect(waitCall).not.toHaveTextContent("max_tokens");
    expect(waitCall).toHaveTextContent("Wait completed");
    expect(waitCall).toHaveTextContent("Background task output");
    expect(waitCall).toHaveTextContent("1 output image");
    expect(waitCall).not.toHaveTextContent("input_text");
    expect(waitCall).not.toHaveTextContent('"text"');
    expect(within(waitCall).queryByRole("img")).not.toBeInTheDocument();
    await userEvent.click(waitCallButton);
    expect(within(waitCall).getByRole("img", { name: "Output image 1" })).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /write_stdin/ })).not.toBeInTheDocument();
    const applyPatchButton = screen.getByRole("button", { name: /Edited .*src\/example.ts/ });
    const applyPatchCall = applyPatchButton.parentElement!;
    expect(applyPatchCall).toHaveTextContent("Edited /repo/app/src/example.ts");
    expect(applyPatchCall).toHaveTextContent("+1");
    expect(applyPatchCall).toHaveTextContent("-1");
    expect(applyPatchCall).not.toHaveTextContent("*** Begin Patch");
    expect(applyPatchCall).not.toHaveTextContent("const patch =");
    expect(applyPatchCall).not.toHaveTextContent("\\n*** Update File");
    expect(applyPatchCall).not.toHaveTextContent("Output");
    expect(applyPatchCall).not.toHaveTextContent("{}");
    await userEvent.click(applyPatchButton);
    expect(applyPatchCall).toHaveTextContent("src/example.ts");
    expect(screen.getByText("+new").parentElement).toHaveClass("bg-green-500/15");
    expect(screen.getByText("-old").parentElement).toHaveClass("bg-red-500/15");
    expect(screen.getByText("User input request")).toBeInTheDocument();
    expect(screen.getByText("Display mode")).toBeInTheDocument();
    expect(screen.getByText("How should the session item be displayed?")).toBeInTheDocument();
    expect(screen.getByText("Option cards (Recommended)").closest("li")).toHaveClass("border-primary/50");
    expect(screen.getByText("Raw JSON").closest("li")).not.toHaveClass("border-primary/50");
    expect(screen.getByText("Show each choice as a readable option card.")).toBeInTheDocument();

    expect(screen.getByText("Reasoning summary")).toBeInTheDocument();
    const failedPatchButton = screen.getByRole("button", { name: /Patch failed/ });
    expect(screen.queryByRole("button", { name: /Patch result/ })).not.toBeInTheDocument();
    expect(failedPatchButton.parentElement).toHaveClass("border-error/40");
    expect(screen.queryByText("PATCH_SUCCESS_OUTPUT")).not.toBeInTheDocument();
    expect(screen.queryByText(/50,784 tokens/)).not.toBeInTheDocument();
    expect(screen.getByText("Replay error fixture").parentElement).toHaveClass("border-error/40");
    expect(screen.getByText(/Replay notice/).parentElement).toHaveClass("border-sky-300/70");

    await userEvent.click(systemButton);
    expect(systemButton).toHaveAttribute("aria-expanded", "true");
    expect(systemButton).toHaveTextContent("Collapse");
    expect(screen.getByText(/SYSTEM_TAIL/)).toBeInTheDocument();

    await userEvent.click(turnButton);
    expect(turnButton).toHaveAttribute("aria-expanded", "false");
    expect(turnButton).toHaveTextContent("Expand");
    expect(screen.queryByText(/LONG_TOOL_OUTPUT_TAIL/)).not.toBeInTheDocument();

    await userEvent.click(screen.getByRole("button", { name: "Raw JSONL" }));
    expect(screen.getByText("Raw JSONL preview")).toBeInTheDocument();
    expect(screen.queryByText(/raw-only-marker/)).not.toBeInTheDocument();
    expect(screen.getByText(/third-preview-line/)).toBeInTheDocument();

    const showFullButton = screen.getByRole("button", { name: "Show full JSONL" });
    const copyButton = screen.getByRole("button", { name: "Copy" });
    const revealButton = screen.getByRole("button", { name: "Show in File Manager" });
    expect(showFullButton.compareDocumentPosition(copyButton) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    expect(copyButton.compareDocumentPosition(revealButton) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();

    await userEvent.click(copyButton);
    expect(writeTextMock).toHaveBeenCalledWith(rawJsonl);
    await userEvent.click(revealButton);
    expect(invokeMock).toHaveBeenCalledWith("reveal_in_file_manager", { path: "/tmp/session-replay.jsonl" });

    await userEvent.click(showFullButton);
    expect(screen.getByText(/raw-only-marker/)).toBeInTheDocument();

    screen.getByRole("tab", { name: "Replay summary" }).focus();
    await userEvent.tab({ shift: true });
    expect(screen.getByRole("button", { name: "Back to list" })).toHaveFocus();
    await userEvent.keyboard("{Escape}");

    await waitFor(() => expect(screen.queryByRole("dialog", { name: "Updated replay summary" })).not.toBeInTheDocument());
    expect(document.body.style.overflow).toBe("auto");
    expect(screen.getByText("Replay summary")).toBeInTheDocument();
    expect(document.activeElement?.textContent).toContain("Replay summary");
  }, 30_000);

  it("bootstraps only once in strict mode", async () => {
    invokeMock.mockImplementation(async (command: string, args?: { range?: string }) => {
      if (command === "scan_usage") {
        await new Promise((resolve) => setTimeout(resolve, 10));
        return { importedDays: 3, scannedAt: "2026-04-26T00:00:00.000Z", timezone: "UTC" };
      }

      if (command === "fetch_overview" && args?.range === "30d") {
        await new Promise((resolve) => setTimeout(resolve, 10));
        return {
            range: "30d",
            days: 30,
            timezone: "UTC",
            startDate: "2026-03-28",
            endDate: "2026-04-26",
            updatedAt: "2026-04-26T00:00:00.000Z",
            daily: [
              {
                date: "2026-04-26",
                inputTokens: 1200,
                cachedInputTokens: 200,
                outputTokens: 400,
                totalTokens: 1600,
                costUSD: 0.005275,
              },
            ],
            totals: {
              inputTokens: 2600,
              cachedInputTokens: 400,
              outputTokens: 800,
              totalTokens: 3400,
              costUSD: 0.0088685,
              avgTokensPerDay: 485.7142857,
              avgCostPerDay: 0.0012669,
              cacheHitRate: 0.1538,
              costPerMillionTokens: 2.6083,
            },
            models: [
              {
                model: "gpt-5",
                inputTokens: 2600,
                cachedInputTokens: 400,
                outputTokens: 800,
                totalTokens: 3400,
                costUSD: 0.0088685,
              },
            ],
          };
      }

      if (command === "check_for_updates") {
        return {
          hasUpdate: false,
          currentVersion: "0.4.0",
          latestVersion: "0.4.0",
          latestTag: "v0.4.0",
          releaseName: null,
          releaseNotes: null,
          releaseUrl: "",
        };
      }

      throw new Error(`Unexpected invoke: ${command}`);
    });

    render(
      <StrictMode>
        <App />
      </StrictMode>,
    );

    await waitFor(() => expect(screen.getAllByText("3,400").length).toBeGreaterThan(0));

    await waitFor(() => expect(invokeMock).toHaveBeenCalledTimes(6));
    expect(latestResetInvokeMock).toHaveBeenCalledTimes(1);
    expect(resetHistoryInvokeMock).toHaveBeenCalledWith({ days: 30 });
    expect(resetHistoryInvokeMock).toHaveBeenCalledTimes(1);
    expect(invokeMock).toHaveBeenNthCalledWith(1, "fetch_codex_limits");
    expect(invokeMock).toHaveBeenNthCalledWith(2, "fetch_overview", { range: "30d" });
    expect(invokeMock.mock.calls.filter(([command]) => command === "list_codex_accounts")).toHaveLength(1);
    expect(invokeMock.mock.calls.filter(([command]) => command !== "list_codex_accounts").slice(2)).toEqual([
      ["scan_usage"],
      ["check_for_updates"],
      ["fetch_overview", { range: "30d" }],
    ]);
  });

  it("keeps the cached overview visible when the background scan fails", async () => {
    invokeMock.mockImplementation(async (command: string, args?: { range?: string }) => {
      if (command === "check_for_updates") return { hasUpdate: false };
      if (command === "fetch_overview" && args?.range === "30d") {
        return {
          range: "30d",
          days: 30,
          timezone: "UTC",
          startDate: "2026-03-28",
          endDate: "2026-04-26",
          updatedAt: "2026-04-26T00:00:00.000Z",
          daily: [],
          totals: {
            inputTokens: 2600,
            cachedInputTokens: 400,
            outputTokens: 800,
            totalTokens: 3400,
            costUSD: 0.0088685,
            avgTokensPerDay: 113.3333333,
            avgCostPerDay: 0.0002956,
            cacheHitRate: 0.1538,
            costPerMillionTokens: 2.6083,
          },
          models: [],
          projects: [],
        };
      }

      if (command === "scan_usage") {
        throw new Error("scan failed");
      }

      throw new Error(`Unexpected invoke: ${command}`);
    });

    render(<App />);

    await waitFor(() => expect(screen.getAllByText("3,400").length).toBeGreaterThan(0));
    await waitFor(() => expect(screen.getByText("scan failed")).toBeInTheDocument());
    expect(screen.getAllByText("3,400").length).toBeGreaterThan(0);
  });

  it("keeps the dashboard visible when Codex limits are unavailable", async () => {
    invokeMock.mockImplementation(async (command: string, args?: { range?: string }) => {
      if (command === "check_for_updates") return { hasUpdate: false };
      if (command === "fetch_codex_limits") {
        throw "Codex CLI not found. Set CODEX_CLI_PATH or install the codex command.";
      }

      if (command === "scan_usage") {
        return { importedDays: 3, scannedAt: "2026-04-26T00:00:00.000Z", timezone: "UTC" };
      }

      if (command === "fetch_overview" && args?.range === "30d") {
        return {
          range: "30d",
          days: 30,
          timezone: "UTC",
          startDate: "2026-03-28",
          endDate: "2026-04-26",
          updatedAt: "2026-04-26T00:00:00.000Z",
          daily: [],
          totals: {
            inputTokens: 2600,
            cachedInputTokens: 400,
            outputTokens: 800,
            totalTokens: 3400,
            costUSD: 0.0088685,
            avgTokensPerDay: 113.3333333,
            avgCostPerDay: 0.0002956,
            cacheHitRate: 0.1538,
            costPerMillionTokens: 2.6083,
          },
          models: [],
          projects: [],
        };
      }

      throw new Error(`Unexpected invoke: ${command}`);
    });

    render(<App />);

    await waitFor(() => expect(screen.getAllByText("3,400").length).toBeGreaterThan(0));
    expect(
      screen.getByText("Unable to get Codex limits right now. Please check your network and Codex login status, then try again."),
    ).toBeInTheDocument();
    expect(screen.queryByText("Data sync failed")).not.toBeInTheDocument();
  });

  it("shows reset countdowns for 5-hour and weekly limits in the tray", async () => {
    const now = new Date().getTime();
    vi.spyOn(Date, "now").mockReturnValue(now);
    const sessionReset = new Date(now + 3 * 60 * 60_000).toISOString();
    const weeklyReset = new Date(now + 4 * 24 * 60 * 60_000).toISOString();
    localStorage.setItem("tray_title_show", JSON.stringify({ limit5h: true, limitWeekly: true, tokens: false, cost: false }));
    localStorage.setItem("tray_menu_show", JSON.stringify({ limit5h: true, limitWeekly: true, tokens: false, cost: false }));

    invokeMock.mockImplementation(async (command: string, args?: { range?: string }) => {
      if (command === "fetch_codex_limits") {
        return {
          session: { usedPercent: 20, remainingPercent: 80, windowMinutes: 300, resetsAt: sessionReset },
          weekly: { usedPercent: 45, remainingPercent: 55, windowMinutes: 10080, resetsAt: weeklyReset },
          updatedAt: new Date().toISOString(),
          source: "cli-rpc",
          account: "user@example.com",
          membershipLevel: "pro",
          workspaceName: "Example Team",
        };
      }
      if (command === "scan_usage") {
        return scan(0);
      }
      if (command === "fetch_overview" && args?.range === "30d") {
        return overview();
      }
      if (command === "check_for_updates") {
        return { hasUpdate: false, currentVersion: "1.0.0", latestVersion: "1.0.0", latestTag: "v1.0.0", releaseName: null, releaseNotes: null, releaseUrl: "" };
      }
      throw new Error(`Unexpected invoke: ${command}`);
    });

    render(<App />);

    await waitFor(() => {
      const payload = updateTrayMock.mock.calls.at(-1)?.[0]?.payload;
      expect(payload?.title).toBe("⏱️ 80%/3h 🗓️ 55%/4d");
      expect(payload?.items.slice(0, 4)).toEqual([
        { id: "account", text: "Account: user@example.com", enabled: false },
        { id: "membership", text: "Plan: pro", enabled: false },
        { id: "workspace", text: "Workspace: Example Team", enabled: false },
        { id: "separator", text: "", enabled: false },
      ]);
      expect(payload?.items).toEqual(expect.arrayContaining([
        expect.objectContaining({ id: "status_5h", text: expect.stringContaining("3 hours left") }),
        expect.objectContaining({ id: "status_weekly", text: expect.stringContaining("4 days left") }),
      ]));
    });
  });

  it("omits the 5-hour limit from the menu bar when it is unavailable", async () => {
    const now = new Date().getTime();
    vi.spyOn(Date, "now").mockReturnValue(now);
    const weeklyReset = new Date(now + 4 * 24 * 60 * 60_000).toISOString();
    localStorage.setItem("tray_title_show", JSON.stringify({ limit5h: true, limitWeekly: true, tokens: false, cost: false }));
    localStorage.setItem("tray_menu_show", JSON.stringify({ limit5h: true, limitWeekly: true, tokens: false, cost: false }));

    invokeMock.mockImplementation(async (command: string, args?: { range?: string }) => {
      if (command === "fetch_codex_limits") {
        return {
          session: null,
          weekly: { usedPercent: 45, remainingPercent: 55, windowMinutes: 10080, resetsAt: weeklyReset },
          updatedAt: new Date().toISOString(),
          source: "cli-rpc",
          membershipLevel: "pro",
        };
      }
      if (command === "scan_usage") return scan(0);
      if (command === "fetch_overview" && args?.range === "30d") return overview();
      if (command === "check_for_updates") {
        return { hasUpdate: false, currentVersion: "1.0.0", latestVersion: "1.0.0", latestTag: "v1.0.0", releaseName: null, releaseNotes: null, releaseUrl: "" };
      }
      throw new Error(`Unexpected invoke: ${command}`);
    });

    render(<App />);

    await waitFor(() => {
      const payload = updateTrayMock.mock.calls.at(-1)?.[0]?.payload;
      expect(payload?.title).toBe("🗓️ 55%/4d");
      expect(payload?.items).toEqual(expect.arrayContaining([
        expect.objectContaining({ id: "status_weekly" }),
      ]));
      expect(payload?.items).not.toEqual(expect.arrayContaining([
        expect.objectContaining({ id: "status_5h" }),
      ]));
    });
  });

  it("ignores legacy tray title templates and preserves countdown units", async () => {
    const now = new Date().getTime();
    vi.spyOn(Date, "now").mockReturnValue(now);
    await i18n.changeLanguage("zh");
    localStorage.setItem("tray_title_show", JSON.stringify({ limit5h: true, limitWeekly: true, tokens: false, cost: false }));
    localStorage.setItem("tray_title_formats", JSON.stringify({
      limit5h: "5小时:{remaining} {reset}后重置",
      limitWeekly: "周: {remaining} {reset}后重置",
      separator: "；",
    }));
    localStorage.setItem("tray_countdown_units", JSON.stringify({
      minute: "min",
      hour: "hr",
      day: "days",
    }));

    invokeMock.mockImplementation(async (command: string, args?: { range?: string }) => {
      if (command === "fetch_codex_limits") {
        return {
          session: {
            usedPercent: 10,
            remainingPercent: 90,
            windowMinutes: 300,
            resetsAt: new Date(now + 4 * 60 * 60_000).toISOString(),
          },
          weekly: {
            usedPercent: 50,
            remainingPercent: 50,
            windowMinutes: 10080,
            resetsAt: new Date(now + 3 * 24 * 60 * 60_000).toISOString(),
          },
          updatedAt: new Date().toISOString(),
          source: "cli-rpc",
          membershipLevel: "pro",
        };
      }
      if (command === "scan_usage") return scan(0);
      if (command === "fetch_overview" && args?.range === "30d") return overview();
      if (command === "check_for_updates") {
        return { hasUpdate: false, currentVersion: "1.0.0", latestVersion: "1.0.0", latestTag: "v1.0.0", releaseName: null, releaseNotes: null, releaseUrl: "" };
      }
      throw new Error(`Unexpected invoke: ${command}`);
    });

    render(<App />);

    await waitFor(() => {
      expect(updateTrayMock).toHaveBeenCalledWith(expect.objectContaining({
        payload: expect.objectContaining({
          title: "⏱️ 90%/4hr 🗓️ 50%/3days",
        }),
      }));
    });
  });

  it("defaults the tray title to 5-hour and weekly limits", async () => {
    const now = new Date().getTime();
    vi.spyOn(Date, "now").mockReturnValue(now);
    const sessionReset = new Date(now + 3 * 60 * 60_000).toISOString();
    const weeklyReset = new Date(now + 4 * 24 * 60 * 60_000).toISOString();

    invokeMock.mockImplementation(async (command: string, args?: { range?: string }) => {
      if (command === "fetch_codex_limits") {
        return {
          session: { usedPercent: 20, remainingPercent: 80, windowMinutes: 300, resetsAt: sessionReset },
          weekly: { usedPercent: 45, remainingPercent: 55, windowMinutes: 10080, resetsAt: weeklyReset },
          updatedAt: new Date().toISOString(),
          source: "cli-rpc",
          membershipLevel: "pro",
        };
      }
      if (command === "scan_usage") {
        return scan(0);
      }
      if (command === "fetch_overview" && args?.range === "30d") {
        return overview();
      }
      if (command === "check_for_updates") {
        return { hasUpdate: false, currentVersion: "1.0.0", latestVersion: "1.0.0", latestTag: "v1.0.0", releaseName: null, releaseNotes: null, releaseUrl: "" };
      }
      throw new Error(`Unexpected invoke: ${command}`);
    });

    render(<App />);

    await waitFor(() => {
      expect(updateTrayMock).toHaveBeenCalledWith(expect.objectContaining({
        payload: expect.objectContaining({
          title: "⏱️ 80%/3h 🗓️ 55%/4d",
        }),
      }));
    });
  });

  it("refreshes expired limits for skipped native background refreshes and updates the tray", async () => {
    const initialNow = new Date("2026-06-11T06:00:00.000Z").getTime();
    vi.spyOn(Date, "now").mockReturnValue(initialNow);
    localStorage.setItem("tray_title_show", JSON.stringify({ limit5h: true, limitWeekly: false, tokens: false, cost: false }));
    localStorage.setItem("tray_menu_show", JSON.stringify({ limit5h: true, limitWeekly: false, tokens: false, cost: false }));

    let limitsFetchCount = 0;
    invokeMock.mockImplementation(async (command: string, args?: { range?: string }) => {
      if (command === "fetch_codex_limits") {
        limitsFetchCount += 1;
        return { ...limits(limitsFetchCount >= 2 ? 100 : 80, "2026-06-11T05:00:00.000Z"), membershipLevel: "pro" };
      }
      if (command === "scan_usage") {
        return scan(0);
      }
      if (command === "fetch_overview" && args?.range === "30d") {
        return overview();
      }
      if (command === "check_for_updates") {
        return { hasUpdate: false, currentVersion: "1.0.0", latestVersion: "1.0.0", latestTag: "v1.0.0", releaseName: null, releaseNotes: null, releaseUrl: "" };
      }
      throw new Error(`Unexpected invoke: ${command}`);
    });

    render(<App />);

    await waitFor(() => expect(eventListeners.get("background-refresh-completed")?.length).toBeGreaterThan(0));
    expect(eventListeners.get("background-refresh-completed")).toHaveLength(1);
    const listener = eventListeners.get("background-refresh-completed")?.[0];
    expect(listener).toBeDefined();

    await act(async () => {
      listener?.({
        payload: {
          scan: scan(0),
          limits: null,
          limitsError: null,
          limitsSkipped: true,
          refreshedAt: "2026-06-11T06:00:00.000Z",
        },
      });
      listener?.({
        payload: {
          scan: scan(0),
          limits: null,
          limitsError: null,
          limitsSkipped: true,
          refreshedAt: "2026-06-11T06:00:00.000Z",
        },
      });
    });

    await waitFor(() => {
      expect(invokeMock.mock.calls.filter(([command]) => command === "fetch_codex_limits")).toHaveLength(2);
      expect(eventListeners.get("background-refresh-completed")).toHaveLength(1);
      expect(updateTrayMock).toHaveBeenCalledWith(expect.objectContaining({
        payload: expect.objectContaining({
          title: "⏱️ 100%/soon",
          items: expect.arrayContaining([
            expect.objectContaining({ id: "status_5h", text: expect.stringContaining("100%") }),
          ]),
        }),
      }));
    });
  });

  it("retries limits after a startup network error on a native background refresh", async () => {
    let limitsFetchCount = 0;
    invokeMock.mockImplementation(async (command: string, args?: { range?: string }) => {
      if (command === "fetch_codex_limits") {
        limitsFetchCount += 1;
        if (limitsFetchCount === 1) throw new Error("network offline");
        return {
          ...limits(70),
          membershipLevel: "pro",
          weekly: { usedPercent: 45, remainingPercent: 55, windowMinutes: 10080, resetsAt: "2026-06-18T00:00:00.000Z" },
        };
      }
      if (command === "scan_usage") return scan(0);
      if (command === "fetch_overview" && args?.range === "30d") return overview();
      if (command === "check_for_updates") {
        return { hasUpdate: false, currentVersion: "1.0.0", latestVersion: "1.0.0", latestTag: "v1.0.0", releaseName: null, releaseNotes: null, releaseUrl: "" };
      }
      throw new Error(`Unexpected invoke: ${command}`);
    });

    render(<App />);
    await screen.findByText(/Unable to get Codex limits right now/);
    await waitFor(() => expect(eventListeners.get("background-refresh-completed")).toHaveLength(1));

    await act(async () => {
      eventListeners.get("background-refresh-completed")?.[0]?.({
        payload: {
          scan: scan(0),
          limits: null,
          limitsError: null,
          limitsSkipped: true,
          refreshedAt: "2026-06-11T00:00:00.000Z",
        },
      });
    });

    await waitFor(() => {
      expect(screen.getAllByText("70%").length).toBeGreaterThan(0);
      expect(screen.getAllByText("55%").length).toBeGreaterThan(0);
    });
    expect(invokeMock.mock.calls.filter(([command]) => command === "fetch_codex_limits")).toHaveLength(2);
  });

  it("unsubscribes when listener setup finishes after unmount", async () => {
    mockLoadedDashboard();
    let finishListening: (() => void) | undefined;
    vi.mocked(listen).mockImplementationOnce((event, callback) => {
      const listeners = eventListeners.get(event) ?? [];
      listeners.push(callback as (event: { payload: any }) => void);
      eventListeners.set(event, listeners);
      return new Promise((resolve) => {
        finishListening = () => resolve(() => {
          eventListeners.set(event, (eventListeners.get(event) ?? []).filter((listener) => listener !== callback));
        });
      });
    });

    const { unmount } = render(<App />);
    await waitFor(() => expect(finishListening).toBeDefined());
    unmount();

    await act(async () => finishListening?.());
    expect(eventListeners.get("background-refresh-completed")).toHaveLength(0);
  });

  it("resets the local cache and rebuilds usage data", async () => {
    const confirmMock = vi.fn(() => true);
    vi.stubGlobal("confirm", confirmMock);
    invokeMock.mockImplementation(async (command: string, args?: { range?: string }) => {
      if (command === "check_for_updates") return { hasUpdate: false };
      if (command === "reset_usage_state") {
        return undefined;
      }

      if (command === "scan_usage") {
        return {
          importedDays: 1,
          scannedAt: "2026-05-11T00:00:00.000Z",
          timezone: "UTC",
          metrics: {
            totalMs: 20,
            pricingMs: 1,
            parseMs: 10,
            dbMs: 3,
            filesScanned: 1,
            filesParsed: 1,
            filesReused: 0,
            bytesRead: 1024,
          },
        };
      }

      if (command === "fetch_overview" && args?.range === "30d") {
        return {
          range: "30d",
          days: 30,
          timezone: "UTC",
          startDate: "2026-04-12",
          endDate: "2026-05-11",
          updatedAt: "2026-05-11T00:00:00.000Z",
          daily: [
            {
              date: "2026-05-11",
              inputTokens: 1200,
              cachedInputTokens: 200,
              outputTokens: 400,
              totalTokens: 1600,
              costUSD: 0.005275,
            },
          ],
          totals: {
            inputTokens: 1200,
            cachedInputTokens: 200,
            outputTokens: 400,
            totalTokens: 1600,
            costUSD: 0.005275,
            avgTokensPerDay: 53.3333333,
            avgCostPerDay: 0.0001758,
            cacheHitRate: 0.1666,
            costPerMillionTokens: 3.296875,
          },
          models: [],
          projects: [],
        };
      }

      throw new Error(`Unexpected invoke: ${command}`);
    });

    render(<App />);

    await waitFor(() => expect(screen.getAllByText("1,600").length).toBeGreaterThan(0));
    await userEvent.click(screen.getByRole("button", { name: "Settings" }));

    expect(screen.getByText("Manage local app state and recovery actions.")).toBeInTheDocument();
    expect(screen.getByRole("tabpanel", { name: "Settings" })).toBeInTheDocument();
    expect(screen.getByText("Display Settings")).toBeInTheDocument();
    expect(screen.getByText("Menu Bar / System Tray Settings")).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Export" })).not.toBeInTheDocument();
    await userEvent.click(screen.getByRole("tab", { name: "Maintenance" }));
    expect(screen.getByRole("tab", { name: "Maintenance" })).toHaveAttribute("aria-selected", "true");
    expect(screen.getByText("Menu Bar / System Tray Settings")).toBeInTheDocument();
    expect(screen.getByText("Local cache")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Reset cache" })).toBeEnabled();
    await userEvent.click(screen.getByRole("button", { name: "Reset cache" }));

    await userEvent.click(screen.getByRole("button", { name: "Back" }));
    await waitFor(() => expect(screen.getByText("Reset local cache and rebuilt usage data from local Codex logs.")).toBeInTheDocument());
    expect(confirmMock).toHaveBeenCalledWith(expect.stringContaining("Source logs will not be deleted"));

    const calls = invokeMock.mock.calls.map(([command, args]) => [command, args]);
    const resetCallIndex = calls.findIndex(([command]) => command === "reset_usage_state");
    expect(resetCallIndex).toBeGreaterThan(-1);
    expect(calls[resetCallIndex + 1]).toEqual(["fetch_codex_limits", { force: true }]);
    expect(calls[resetCallIndex + 2]).toEqual(["scan_usage", undefined]);
    expect(calls[resetCallIndex + 3]).toEqual(["fetch_overview", { range: "30d" }]);
  });

  it("does not reset when confirmation is canceled", async () => {
    const confirmMock = vi.fn(() => false);
    vi.stubGlobal("confirm", confirmMock);
    invokeMock.mockImplementation(async (command: string, args?: { range?: string }) => {
      if (command === "check_for_updates") return { hasUpdate: false };
      if (command === "scan_usage") {
        return { importedDays: 1, scannedAt: "2026-05-11T00:00:00.000Z", timezone: "UTC" };
      }

      if (command === "fetch_overview" && args?.range === "30d") {
        return {
          range: "30d",
          days: 30,
          timezone: "UTC",
          startDate: "2026-04-12",
          endDate: "2026-05-11",
          updatedAt: "2026-05-11T00:00:00.000Z",
          daily: [],
          totals: {
            inputTokens: 0,
            cachedInputTokens: 0,
            outputTokens: 0,
            totalTokens: 0,
            costUSD: 0,
            avgTokensPerDay: 0,
            avgCostPerDay: 0,
            cacheHitRate: 0,
            costPerMillionTokens: 0,
          },
          models: [],
          projects: [],
        };
      }

      throw new Error(`Unexpected invoke: ${command}`);
    });

    render(<App />);

    await waitFor(() => expect(screen.getByRole("button", { name: "Settings" })).toBeInTheDocument());
    await userEvent.click(screen.getByRole("button", { name: "Settings" }));
    await userEvent.click(screen.getByRole("tab", { name: "Maintenance" }));
    await waitFor(() => expect(screen.getByRole("button", { name: "Reset cache" })).toBeEnabled());
    await userEvent.click(screen.getByRole("button", { name: "Reset cache" }));

    expect(confirmMock).toHaveBeenCalled();
    expect(invokeMock).not.toHaveBeenCalledWith("reset_usage_state");
  });

  it("exports the selected range to Excel", async () => {
    saveMock.mockResolvedValue("/tmp/codex-usage-30d.xlsx");
    invokeMock.mockImplementation(async (command: string, args?: { range?: string }) => {
      if (command === "check_for_updates") return { hasUpdate: false };
      if (command === "scan_usage") {
        return { importedDays: 3, scannedAt: "2026-04-26T00:00:00.000Z", timezone: "UTC" };
      }

      if (command === "fetch_overview" && args?.range === "30d") {
        return {
          range: "30d",
          days: 30,
          timezone: "UTC",
          startDate: "2026-03-28",
          endDate: "2026-04-26",
          updatedAt: "2026-04-26T00:00:00.000Z",
          daily: [
            {
              date: "2026-04-26",
              inputTokens: 1200,
              cachedInputTokens: 200,
              outputTokens: 400,
              totalTokens: 1600,
              costUSD: 0.005275,
            },
          ],
          totals: {
            inputTokens: 2600,
            cachedInputTokens: 400,
            outputTokens: 800,
            totalTokens: 3400,
            costUSD: 0.0088685,
            avgTokensPerDay: 113.3333333,
            avgCostPerDay: 0.0002956,
            cacheHitRate: 0.1538,
            costPerMillionTokens: 2.6083,
          },
          models: [
            {
              model: "gpt-5",
              inputTokens: 2600,
              cachedInputTokens: 400,
              outputTokens: 800,
              totalTokens: 3400,
              costUSD: 0.0088685,
            },
          ],
        };
      }

      if (command === "export_usage") {
        return {
          path: "/tmp/codex-usage-30d.xlsx",
          format: "xlsx",
          range: "30d",
          exportedAt: "2026-04-26T00:00:00.000Z",
        };
      }

      throw new Error(`Unexpected invoke: ${command}`);
    });

    render(<App />);

    await waitFor(() => expect(screen.getAllByText("3,400").length).toBeGreaterThan(0));
    await userEvent.click(screen.getByRole("button", { name: "Export" }));
    await userEvent.click(screen.getByRole("menuitem", { name: "Excel (.xlsx)" }));

    await waitFor(() => {
      expect(saveMock).toHaveBeenCalledWith({
        title: "Export Codex usage to Excel",
        defaultPath: "codex-usage-30d-2026-03-28_to_2026-04-26.xlsx",
        filters: [{ name: "Excel Workbook", extensions: ["xlsx"] }],
      });
      expect(invokeMock).toHaveBeenLastCalledWith("export_usage", {
        range: "30d",
        format: "xlsx",
        path: "/tmp/codex-usage-30d.xlsx",
      });
    });
  });

  it("does not export when the save dialog is canceled", async () => {
    saveMock.mockResolvedValue(null);
    invokeMock.mockImplementation(async (command: string, args?: { range?: string }) => {
      if (command === "check_for_updates") return { hasUpdate: false };
      if (command === "scan_usage") {
        return { importedDays: 3, scannedAt: "2026-04-26T00:00:00.000Z", timezone: "UTC" };
      }

      if (command === "fetch_overview" && args?.range === "30d") {
        return overview();
      }

      throw new Error(`Unexpected invoke: ${command}`);
    });

    render(<App />);

    await waitFor(() => expect(screen.getByRole("button", { name: "Export" })).toBeEnabled());
    await userEvent.click(screen.getByRole("button", { name: "Export" }));
    await userEvent.click(screen.getByRole("menuitem", { name: "Markdown (.md)" }));

    await waitFor(() => expect(saveMock).toHaveBeenCalled());
    expect(invokeMock).not.toHaveBeenCalledWith("export_usage", expect.anything());
  });

  it("dismisses the main update banner and shows the eye-catching upgrade button in the header", async () => {
    localStorage.clear();
    invokeMock.mockImplementation(async (command: string, args?: { range?: string; url?: string }) => {
      if (command === "scan_usage") {
        return { importedDays: 3, scannedAt: "2026-04-26T00:00:00.000Z", timezone: "UTC" };
      }

      if (command === "fetch_codex_limits") {
        return {
          session: { usedPercent: 20, remainingPercent: 80, windowMinutes: 300, resetsAt: "2026-04-26T05:00:00.000Z" },
          weekly: { usedPercent: 45, remainingPercent: 55, windowMinutes: 10080, resetsAt: "2026-04-30T00:00:00.000Z" },
          updatedAt: "2026-04-26T00:00:00.000Z",
          source: "cli-rpc",
        };
      }

      if (command === "fetch_overview" && args?.range === "30d") {
        return {
          range: "30d",
          days: 30,
          timezone: "UTC",
          startDate: "2026-03-28",
          endDate: "2026-04-26",
          updatedAt: "2026-04-26T00:00:00.000Z",
          daily: [],
          totals: {
            inputTokens: 2600,
            cachedInputTokens: 400,
            outputTokens: 800,
            totalTokens: 3400,
            costUSD: 0.0088685,
            avgTokensPerDay: 113.3333333,
            avgCostPerDay: 0.0002956,
            cacheHitRate: 0.1538,
            costPerMillionTokens: 2.6083,
          },
          models: [],
          projects: [],
        };
      }

      if (command === "check_for_updates") {
        return {
          hasUpdate: true,
          currentVersion: "0.4.0",
          latestVersion: "0.5.0",
          latestTag: "v0.5.0",
          releaseName: "Big Release",
          releaseNotes: "Feature details",
          releaseUrl: "https://github.com/test/release",
        };
      }

      if (command === "download_and_install_update") {
        return { version: "0.5.0" };
      }

      if (command === "restart_app") {
        return null;
      }

      throw new Error(`Unexpected invoke: ${command}`);
    });

    render(<App />);

    // Wait for the main update banner to be displayed
    await waitFor(() => expect(screen.getByText("New update available: v0.5.0")).toBeInTheDocument());

    // Click the X button to dismiss the banner
    const dismissButton = screen.getByRole("button", { name: "Dismiss update notification" });
    await userEvent.click(dismissButton);

    // Main update banner should disappear
    expect(screen.queryByText("New update available: v0.5.0")).not.toBeInTheDocument();

    // Check that the persistent dismiss tag was stored in localStorage
    expect(localStorage.getItem("dismissed_update_tag")).toBe("v0.5.0");

    // The small upgrade button in the header next to CODEX USAGE DESKTOP should appear
    const headerUpgradeButton = screen.getByRole("button", { name: "Upgrade v0.5.0" });
    expect(headerUpgradeButton).toBeInTheDocument();

    // Click the header upgrade button to download and install the update
    await userEvent.click(headerUpgradeButton);
    expect(invokeMock).toHaveBeenCalledWith("download_and_install_update");

    const restartButton = await screen.findByRole("button", { name: "Restart to update" });
    await userEvent.click(restartButton);
    expect(invokeMock).toHaveBeenCalledWith("restart_app");
  });

  it("shows download progress while installing an update", async () => {
    let finishDownload = (_value: { version: string }) => {};

    invokeMock.mockImplementation(async (command: string, args?: { range?: string }) => {
      if (command === "scan_usage") {
        return { importedDays: 3, scannedAt: "2026-04-26T00:00:00.000Z", timezone: "UTC" };
      }

      if (command === "fetch_codex_limits") {
        throw new Error("limits unavailable");
      }

      if (command === "fetch_overview") {
        return overview();
      }

      if (command === "check_for_updates") {
        return {
          hasUpdate: true,
          currentVersion: "0.4.0",
          latestVersion: "0.5.0",
          latestTag: "v0.5.0",
          releaseName: "Big Release",
          releaseNotes: "Feature details",
          releaseUrl: "https://github.com/test/release",
        };
      }

      if (command === "download_and_install_update") {
        return new Promise((resolve) => {
          finishDownload = resolve;
        });
      }

      throw new Error(`Unexpected invoke: ${command}`);
    });

    render(<App />);

    await waitFor(() => expect(screen.getByText("New update available: v0.5.0")).toBeInTheDocument());
    await waitFor(() => expect(eventListeners.get("update-download-progress")?.length).toBeGreaterThan(0));

    await userEvent.click(screen.getByRole("button", { name: "Upgrade Now" }));

    eventListeners.get("update-download-progress")?.forEach((listener) => {
      listener({ payload: { downloaded: 50, total: 100, finished: false } });
    });

    expect(await screen.findByRole("button", { name: "Downloading 50%" })).toBeDisabled();
    expect(screen.getByRole("progressbar")).toHaveAttribute("aria-valuenow", "50");

    finishDownload({ version: "0.5.0" });
    expect(await screen.findByRole("button", { name: "Restart to Update" })).toBeInTheDocument();
  });

  it("defaults to hiding the Logs tab, and shows it when toggled in Settings", async () => {
    localStorage.removeItem("show_logs_tab");

    invokeMock.mockImplementation(async (command: string, args?: { range?: string }) => {
      if (command === "scan_usage") {
        return { importedDays: 3, scannedAt: "2026-04-26T00:00:00.000Z", timezone: "UTC" };
      }

      if (command === "fetch_codex_limits") {
        return {
          session: { usedPercent: 20, remainingPercent: 80, windowMinutes: 300, resetsAt: "2026-04-26T05:00:00.000Z" },
          weekly: { usedPercent: 45, remainingPercent: 55, windowMinutes: 10080, resetsAt: "2026-04-30T00:00:00.000Z" },
          updatedAt: "2026-04-26T00:00:00.000Z",
          source: "cli-rpc",
        };
      }

      if (command === "fetch_overview" && args?.range === "30d") {
        return {
          range: "30d",
          days: 30,
          timezone: "UTC",
          startDate: "2026-03-28",
          endDate: "2026-04-26",
          updatedAt: "2026-04-26T00:00:00.000Z",
          daily: [],
          totals: {
            inputTokens: 0,
            cachedInputTokens: 0,
            outputTokens: 0,
            totalTokens: 0,
            costUSD: 0,
            avgTokensPerDay: 0,
            avgCostPerDay: 0,
            cacheHitRate: 0,
            costPerMillionTokens: 0,
          },
          models: [],
          projects: [],
        };
      }

      if (command === "check_for_updates") {
        return { hasUpdate: false, currentVersion: "0.4.0", latestVersion: "0.4.0", latestTag: "v0.4.0" };
      }

      throw new Error(`Unexpected invoke: ${command}`);
    });

    render(<App />);

    // Wait for the overview to render (proves app loaded)
    await waitFor(() => expect(screen.getByRole("button", { name: "Settings" })).toBeInTheDocument());

    // By default, the Logs tab should NOT be visible
    expect(screen.queryByRole("tab", { name: "Logs" })).not.toBeInTheDocument();

    // Click Settings
    const settingsTab = screen.getByRole("button", { name: "Settings" });
    await userEvent.click(settingsTab);

    expect(screen.getByText("Menu Bar / System Tray Settings")).toBeInTheDocument();
    expect(screen.getByText("Display Settings")).toBeInTheDocument();

    // Verify Display Settings card is rendered with "Show Logs Tab" toggle switch
    expect(screen.getByText("Language Settings")).toBeInTheDocument();
    expect(screen.getByText("Display Settings")).toBeInTheDocument();
    expect(screen.getByText("Launch at Login")).toBeInTheDocument();
    const toggleSwitch = screen.getByRole("button", { name: "Toggle Logs Tab" });
    expect(toggleSwitch).toBeInTheDocument();

    // Click toggle to enable Logs tab
    await userEvent.click(toggleSwitch);

    // Returning reveals the newly enabled Logs tab.
    await userEvent.click(screen.getByRole("button", { name: "Back" }));
    const logsTab = screen.getByRole("tab", { name: "Logs" });
    expect(logsTab).toBeInTheDocument();
    expect(localStorage.getItem("show_logs_tab")).toBe("true");

    // Click Logs tab to view it
    await userEvent.click(logsTab);
    expect(screen.getByText("Waiting for logs...")).toBeInTheDocument();

    // Go back to Settings and toggle it off
    await userEvent.click(screen.getByRole("button", { name: "Settings" }));
    await userEvent.click(screen.getByRole("tab", { name: "General" }));
    await userEvent.click(screen.getByRole("button", { name: "Toggle Logs Tab" }));

    // Logs tab should be hidden and settings should remain selected
    expect(screen.queryByRole("tab", { name: "Logs" })).not.toBeInTheDocument();
    expect(localStorage.getItem("show_logs_tab")).toBe("false");
    expect(screen.getByRole("heading", { name: "Settings", level: 1 })).toBeInTheDocument();
    await userEvent.click(screen.getByRole("button", { name: "Back" }));
    expect(screen.getByRole("tab", { name: "Dashboard" })).toHaveAttribute("aria-selected", "true");
  });

  it("switches to Korean in settings and saves the language preference", async () => {
    mockLoadedDashboard();
    render(<App />);

    await userEvent.click(await screen.findByRole("button", { name: "Settings" }));
    const languageSelect = screen.getAllByRole("combobox").find((element) => element.textContent === "English")!;
    await waitFor(() => expect(languageSelect).toBeEnabled());
    fireEvent.keyDown(languageSelect, { key: "ArrowDown" });
    await userEvent.click(await screen.findByRole("option", { name: "한국어" }));

    expect(await screen.findByRole("heading", { name: "설정", level: 1 })).toBeInTheDocument();
    expect(screen.getByText("언어 설정")).toBeInTheDocument();
    expect(screen.getByText("앱의 표시 언어를 변경합니다.")).toBeInTheDocument();
    expect(localStorage.getItem("language")).toBe("ko");
    expect(i18n.resolvedLanguage).toBe("ko");
    await userEvent.click(screen.getByRole("button", { name: "뒤로" }));
    expect(screen.getByRole("tab", { name: "대시보드" })).toHaveAttribute("aria-selected", "true");
    expect(screen.getByRole("button", { name: "설정" })).toBeInTheDocument();
  });

  it("shows launch at login as disabled when autostart is not enabled", async () => {
    mockLoadedDashboard();
    autostartIsEnabledMock.mockResolvedValue(false);

    render(<App />);

    await userEvent.click(await screen.findByRole("button", { name: "Settings" }));
    await userEvent.click(screen.getByRole("tab", { name: "General" }));

    const toggle = await screen.findByRole("button", { name: "Toggle Launch at Login" });
    await waitFor(() => expect(autostartIsEnabledMock).toHaveBeenCalled());
    expect(toggle).toHaveAttribute("aria-pressed", "false");
  });

  it.each([2, 3, 4, 15])("persists and applies the %i-minute dashboard auto-refresh interval", async (minutes) => {
    localStorage.setItem("auto_refresh_interval_minutes", String(minutes));
    mockLoadedDashboard();

    render(<App />);

    await userEvent.click(await screen.findByRole("button", { name: "Settings" }));
    await userEvent.click(screen.getByRole("tab", { name: "General" }));

    const intervalSelect = screen.getByRole("combobox", { name: "Dashboard Auto-refresh" });
    expect(intervalSelect).toHaveTextContent(`Every ${minutes} minutes`);
    await waitFor(() => expect(setBackgroundRefreshIntervalMock).toHaveBeenCalledWith({ minutes }));

    await userEvent.click(intervalSelect);
    await userEvent.click(await screen.findByRole("option", { name: "Every 30 minutes" }));

    expect(localStorage.getItem("auto_refresh_interval_minutes")).toBe("30");
    await waitFor(() => expect(setBackgroundRefreshIntervalMock).toHaveBeenLastCalledWith({ minutes: 30 }));

    await userEvent.click(intervalSelect);
    await userEvent.click(await screen.findByRole("option", { name: `Every ${minutes} minutes` }));

    expect(localStorage.getItem("auto_refresh_interval_minutes")).toBe(String(minutes));
    await waitFor(() => expect(setBackgroundRefreshIntervalMock).toHaveBeenLastCalledWith({ minutes }));
  });

  it("persists custom reset countdown units", async () => {
    mockLoadedDashboard();

    render(<App />);

    await userEvent.click(await screen.findByRole("button", { name: "Settings" }));
    fireEvent.change(screen.getByRole("textbox", { name: "Hour" }), { target: { value: " hours" } });

    expect(localStorage.getItem("tray_countdown_units")).toBe(JSON.stringify({
      minute: "m",
      hour: " hours",
      day: "d",
    }));
  });

  it("enables launch at login from Settings", async () => {
    mockLoadedDashboard();
    autostartIsEnabledMock.mockResolvedValue(false);

    render(<App />);

    await userEvent.click(await screen.findByRole("button", { name: "Settings" }));
    await userEvent.click(screen.getByRole("tab", { name: "General" }));
    const toggle = await screen.findByRole("button", { name: "Toggle Launch at Login" });

    await userEvent.click(toggle);

    await waitFor(() => expect(autostartEnableMock).toHaveBeenCalledTimes(1));
    expect(autostartDisableMock).not.toHaveBeenCalled();
    expect(toggle).toHaveAttribute("aria-pressed", "true");
  });

  it("disables launch at login from Settings", async () => {
    mockLoadedDashboard();
    autostartIsEnabledMock.mockResolvedValue(true);

    render(<App />);

    await userEvent.click(await screen.findByRole("button", { name: "Settings" }));
    await userEvent.click(screen.getByRole("tab", { name: "General" }));
    const toggle = await screen.findByRole("button", { name: "Toggle Launch at Login" });
    await waitFor(() => expect(toggle).toHaveAttribute("aria-pressed", "true"));

    await userEvent.click(toggle);

    await waitFor(() => expect(autostartDisableMock).toHaveBeenCalledTimes(1));
    expect(autostartEnableMock).not.toHaveBeenCalled();
    expect(toggle).toHaveAttribute("aria-pressed", "false");
  });

  it("rolls back launch at login when enabling fails", async () => {
    mockLoadedDashboard();
    autostartIsEnabledMock.mockResolvedValue(false);
    autostartEnableMock.mockRejectedValue(new Error("Autostart unavailable"));

    render(<App />);

    await userEvent.click(await screen.findByRole("button", { name: "Settings" }));
    await userEvent.click(screen.getByRole("tab", { name: "General" }));
    const toggle = await screen.findByRole("button", { name: "Toggle Launch at Login" });
    await userEvent.click(toggle);

    expect(await screen.findByText("Autostart unavailable")).toBeInTheDocument();
    expect(toggle).toHaveAttribute("aria-pressed", "false");
  });

  it("rolls back launch at login when disabling fails", async () => {
    mockLoadedDashboard();
    autostartIsEnabledMock.mockResolvedValue(true);
    autostartDisableMock.mockRejectedValue(new Error("Cannot disable autostart"));

    render(<App />);

    await userEvent.click(await screen.findByRole("button", { name: "Settings" }));
    await userEvent.click(screen.getByRole("tab", { name: "General" }));
    const toggle = await screen.findByRole("button", { name: "Toggle Launch at Login" });
    await waitFor(() => expect(toggle).toHaveAttribute("aria-pressed", "true"));
    await userEvent.click(toggle);

    expect(await screen.findByText("Cannot disable autostart")).toBeInTheDocument();
    expect(toggle).toHaveAttribute("aria-pressed", "true");
  });

  it("does not show update banner when cached latest version matches or is older than the current running version", async () => {
    localStorage.clear();
    // Cache says update is available, but the app version is already newer or equal to the cached latest version
    localStorage.setItem("last_update_check_result", JSON.stringify({
      hasUpdate: true,
      currentVersion: "0.4.0",
      latestVersion: tauriConfig.version,
      latestTag: `v${tauriConfig.version}`,
      releaseName: "Big Release",
      releaseNotes: "Details",
      releaseUrl: "https://url"
    }));
    localStorage.setItem("last_update_check_time", Date.now().toString());

    invokeMock.mockImplementation(async (command: string, args?: { range?: string }) => {
      if (command === "scan_usage") {
        return { importedDays: 3, scannedAt: "2026-04-26T00:00:00.000Z", timezone: "UTC" };
      }
      if (command === "fetch_codex_limits") {
        return {
          session: { usedPercent: 20, remainingPercent: 80, windowMinutes: 300, resetsAt: "2026-04-26T05:00:00.000Z" },
          weekly: { usedPercent: 45, remainingPercent: 55, windowMinutes: 10080, resetsAt: "2026-04-30T00:00:00.000Z" },
          updatedAt: "2026-04-26T00:00:00.000Z",
          source: "cli-rpc",
        };
      }
      if (command === "fetch_overview" && args?.range === "30d") {
        return {
          range: "30d",
          days: 30,
          timezone: "UTC",
          startDate: "2026-03-28",
          endDate: "2026-04-26",
          updatedAt: "2026-04-26T00:00:00.000Z",
          daily: [],
          totals: {
            inputTokens: 0,
            cachedInputTokens: 0,
            outputTokens: 0,
            totalTokens: 0,
            costUSD: 0,
            avgTokensPerDay: 0,
            avgCostPerDay: 0,
            cacheHitRate: 0,
            costPerMillionTokens: 0,
          },
          models: [],
          projects: [],
        };
      }
      throw new Error(`Unexpected invoke: ${command}`);
    });

    render(<App />);

    // Wait for the overview to load
    await waitFor(() => expect(screen.getByRole("button", { name: "Settings" })).toBeInTheDocument());

    // The update banner should NOT be in the document
    expect(screen.queryByText(/New update available/i)).not.toBeInTheDocument();
    
    // Check that the cached result in localStorage was corrected to hasUpdate = false
    const parsedCache = JSON.parse(localStorage.getItem("last_update_check_result") || "{}");
    expect(parsedCache.hasUpdate).toBe(false);
    expect(parsedCache.currentVersion).toBe(tauriConfig.version);
  });
  it("keeps saved account cards visible while reloading after navigation", async () => {
    mockLoadedDashboard();
    const fallback = invokeMock.getMockImplementation()!;
    const identity = { userId: "alice", workspaceId: "personal" };
    const saved: AccountList = { accounts: [{ id: "alice", identity, email: "alice@example.test", credentialVersion: 1, current: true, lastRefresh: null,
      status: { accountId: "alice", identity, credentialVersion: 1, data: limits(80), errors: {}, updatedAt: {}, needsLogin: false } }],
      environment: "/codex", authContext: "context-a", currentIdentity: identity, currentChatgpt: { email: "alice@example.test" }, switchError: null, recoveryConflict: false };
    let complete!: (value: AccountList) => void;
    let reads = 0;
    let reloading = false;
    invokeMock.mockImplementation(async (command: string, ...args: any[]) => {
      if (command === "list_codex_accounts") { reads++; return reloading ? new Promise<AccountList>((resolve) => { complete = resolve; }) : saved; }
      return fallback(command, ...args);
    });
    render(<StrictMode><App /></StrictMode>);
    await userEvent.click(screen.getByRole("tab", { name: "Accounts" }));
    await screen.findByRole("heading", { name: "alice@example.test" });
    reloading = true;
    await userEvent.click(screen.getByRole("tab", { name: "Dashboard" }));
    expect(screen.queryByRole("heading", { name: "alice@example.test" })).not.toBeInTheDocument();
    await userEvent.click(screen.getByRole("tab", { name: "Accounts" }));
    expect(reads).toBeGreaterThan(1);
    expect(screen.getByRole("heading", { name: "alice@example.test" })).toBeVisible();
    await act(async () => complete({ ...saved, accounts: [] }));
    expect(screen.queryByRole("heading", { name: "alice@example.test" })).not.toBeInTheDocument();
    expect(screen.getByText(i18n.t("accounts.empty"))).toBeVisible();
  });

  it("rejects late limits and background data after the native account changes", async () => {
    mockLoadedDashboard();
    const fallback = invokeMock.getMockImplementation()!;
    let completeA!: (value: ReturnType<typeof limits> & { authContext: string }) => void;
    const pendingA = new Promise((resolve) => { completeA = resolve; });
    let fetches = 0;
    invokeMock.mockImplementation(async (command: string, ...args: any[]) => {
      if (command === "fetch_codex_limits") {
        fetches++;
        return fetches === 1 ? pendingA : { ...limits(25), authContext: "context-b" };
      }
      if (command === "current_codex_auth_context") return "context-b";
      return fallback(command, ...args);
    });
    render(<App />);
    await waitFor(() => expect(eventListeners.get("codex-accounts-changed")?.length).toBe(2));
    await act(async () => { eventListeners.get("codex-accounts-changed")!.forEach((listener) => listener({ payload: null })); });
    await waitFor(() => expect(screen.getByTestId("limit-row-monthly")).toHaveTextContent("25%"));
    await act(async () => completeA({ ...limits(90), authContext: "context-a" }));
    expect(screen.getByTestId("limit-row-monthly")).toHaveTextContent("25%");
    await waitFor(() => expect(eventListeners.get("background-refresh-completed")?.length).toBe(1));
    await act(async () => { await eventListeners.get("background-refresh-completed")![0]({ payload: { scan: scan(0), limits: { ...limits(90), authContext: "context-a" }, limitsError: null, limitsSkipped: false } }); });
    expect(screen.getByTestId("limit-row-monthly")).toHaveTextContent("25%");
    expect(updateTrayMock.mock.calls.at(-1)?.[0].payload.popover.quotas[0].remainingPercent).toBe(25);
  });

});
