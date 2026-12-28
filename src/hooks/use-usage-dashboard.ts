import { screenEdgeAccounts } from "@/lib/screen-edge-accounts";
import { currentCodexAuthContext, getCurrentCodexQuota, retainLatestApiQuota, type AccountList } from "@/lib/codex-accounts";
import { useCodexForecast } from "@/hooks/use-codex-forecast";
import { open, save } from "@tauri-apps/plugin-dialog";
import { disable as disableAutostart, enable as enableAutostart, isEnabled as isAutostartEnabled } from "@tauri-apps/plugin-autostart";
import { listen } from "@tauri-apps/api/event";
import { useCallback, useEffect, useEffectEvent, useMemo, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import {
  activateCodexWindow,
  exportUsage,
  fetchCodexLimits,
  fetchLatestCodexReset,
  fetchCodexResetHistory,
  fetchMonthlyUsage,
  fetchOverview,
  resetUsageState,
  type CodexLimitsResponse,
  type CodexResetAnnouncement,
  type ExportFormat,
  type MonthlyUsageResponse,
  type OverviewResponse,
  type RangeKey,
  checkForUpdates,
  initializeUpdateChecks,
  downloadAndInstallUpdate,
  openUrl,
  restartApp,
  type UpdateCheckResponse,
  type UpdateDownloadProgress,
  fetchSessionDetails,
  refreshChangedSessions,
  type CodexLimitWindow,
  type CodexWindowActivationStatus,
  type SessionDetailRow,
  updateTray,
  type TrayMenuItemDto,
  type TrayMenuUpdate,
  scanUsage,
  fetchUsageDiagnostics,
  configureCodexHome,
  type UsageDiagnostics,
  setBackgroundRefreshInterval,
  type UsageRefreshResponse,
  type ScanResponse,
} from "@/lib/api";
import { formatCurrency, formatCurrencyShort, formatNumber } from "@/lib/formatters";
import type { TrayQuotaIndicator, TrayMetricIndicator } from "@/lib/tray-icon";
import type { TrayPopoverData } from "@/lib/tray-popover";
import type { DashboardView } from "@/components/dashboard-header";
import { getExportDialogOptions, getExportFileName, getRangeLabel } from "@/lib/usage-dashboard";
import tauriConfig from "../../src-tauri/tauri.conf.json";
import { formatResetTime, hasShortQuotaWindows, RECENT_RESET_OVERVIEW_DAYS } from "@/components/codex-limits-card";
import {
  DEFAULT_TRAY_COUNTDOWN_UNITS,
  TRAY_TITLE_TEMPLATES,
  formatCompactResetCountdown,
  formatTrayLimitTitle,
  formatTrayTokens,
  type TrayCountdownUnits,
} from "@/lib/tray-format";

export const AUTO_REFRESH_INTERVAL_OPTIONS = [1, 2, 3, 4, 5, 15, 30, 60] as const;
export type AutoRefreshIntervalMinutes = (typeof AUTO_REFRESH_INTERVAL_OPTIONS)[number];
const DEFAULT_AUTO_REFRESH_INTERVAL_MINUTES: AutoRefreshIntervalMinutes = 5;
const CHATGPT_USAGE_URL = "https://chatgpt.com/#settings/Usage";

function readLegacyUpdateCheck() {
  try {
    const readTimestamp = (key: string) => {
      const value = Number(localStorage.getItem(key));
      return Number.isSafeInteger(value) && value > 0 ? value : null;
    };
    return {
      successAtMs: readTimestamp("last_update_check_time"),
      failureAtMs: readTimestamp("last_update_check_failed_time"),
      resultJson: localStorage.getItem("last_update_check_result"),
    };
  } catch (error) {
    console.warn("Failed to read legacy update check state", error);
  }
}

function hasExpiredLimitWindow(window: CodexLimitWindow | null | undefined): boolean {
  if (!window?.resetsAt) return false;

  const resetTime = new Date(window.resetsAt).getTime();
  return Number.isFinite(resetTime) && resetTime <= Date.now();
}

function hasExpiredCodexLimitWindow(limits: CodexLimitsResponse | null): boolean {
  return hasExpiredLimitWindow(limits?.session) || hasExpiredLimitWindow(limits?.weekly);
}

export type UpdateInstallStatus = "idle" | "downloading" | "installed";

export type UpdateProgressState = {
  downloaded: number;
  total: number | null;
  percent: number | null;
  finished: boolean;
};

type ScanMessage = {
  key: string;
  values?: Record<string, string | number>;
};

const emptyUpdateProgress: UpdateProgressState = {
  downloaded: 0,
  total: null,
  percent: null,
  finished: false,
};

function toUpdateProgressState(progress: UpdateDownloadProgress): UpdateProgressState {
  const total = typeof progress.total === "number" && progress.total > 0 ? progress.total : null;
  const percent = total === null
    ? null
    : Math.max(0, Math.min(100, Math.round((progress.downloaded / total) * 100)));

  return {
    downloaded: progress.downloaded,
    total,
    percent,
    finished: progress.finished,
  };
}

export function useUsageDashboard(accountList: AccountList | null, keepSessionsCurrent = false, sessionSelected = false) {
  const { t, i18n } = useTranslation();
  const [view, setView] = useState<DashboardView>("dashboard");
  const [range, setRange] = useState<RangeKey>("30d");
  const [overview, setOverview] = useState<OverviewResponse | null>(null);
  const [monthlyUsage, setMonthlyUsage] = useState<MonthlyUsageResponse | null>(null);
  const [codexLimits, setCodexLimits] = useState<CodexLimitsResponse | null>(null);
  const currentQuota = useMemo(() => getCurrentCodexQuota(accountList, codexLimits), [accountList, codexLimits]);
  const trayLimits = currentQuota.limits;
  const isApiKeyAccount = !!accountList?.currentIdentity && !accountList.currentChatgpt;
  const [codexLimitsError, setCodexLimitsError] = useState<string | null>(null);
  const [isLimitsRefreshing, setIsLimitsRefreshing] = useState(false);
  const [isWindowActivating, setIsWindowActivating] = useState(false);
  const [windowActivationStatus, setWindowActivationStatus] = useState<CodexWindowActivationStatus | null>(null);
  const [windowActivationError, setWindowActivationError] = useState<string | null>(null);
  const forecast = useCodexForecast(view === "dashboard", i18n.language);
  const [isScanning, setIsScanning] = useState(true);
  const [hasScanned, setHasScanned] = useState(false);
  const [scanError, setScanError] = useState<string | null>(null);
  const [diagnostics, setDiagnostics] = useState<UsageDiagnostics | null>(null);
  const [diagnosticsError, setDiagnosticsError] = useState<string | null>(null);
  const [isLimitsLoading, setIsLimitsLoading] = useState(true);
  const [isResetLoading, setIsResetLoading] = useState(true);
  const [resetError, setResetError] = useState<string | null>(null);
  const [latestCodexReset, setLatestCodexReset] = useState<CodexResetAnnouncement | null>(null);
  const [recentCodexResets, setRecentCodexResets] = useState<CodexResetAnnouncement[] | null>(null);
  const [scanMessage, setScanMessage] = useState<ScanMessage>({ key: "hero.sync_logs_to_cache_desc" });
  const [error, setError] = useState<string | null>(null);
  const [bootstrapped, setBootstrapped] = useState(false);
  const [isLoading, setIsLoading] = useState(true);
  const [isMonthlyLoading, setIsMonthlyLoading] = useState(false);
  const [sessions, setSessions] = useState<SessionDetailRow[]>([]);
  const [hasLoadedSessions, setHasLoadedSessions] = useState(false);
  const [isSessionsLoading, setIsSessionsLoading] = useState(false);
  const [isRefreshing, setIsRefreshing] = useState(false);
  const [isResetting, setIsResetting] = useState(false);
  const [isExporting, setIsExporting] = useState<ExportFormat | null>(null);
  const [lastRescanDurationMs, setLastRescanDurationMs] = useState<number | null>(null);
  const [launchAtLogin, setLaunchAtLogin] = useState(false);
  const [launchAtLoginError, setLaunchAtLoginError] = useState<string | null>(null);
  const [isLaunchAtLoginUpdating, setIsLaunchAtLoginUpdating] = useState(false);
  
  const [updateInfo, setUpdateInfo] = useState<UpdateCheckResponse | null>(null);
  const [isUpdateChecking, setIsUpdateChecking] = useState(false);
  const [updateCheckError, setUpdateCheckError] = useState<string | null>(null);
  const [updateInstallStatus, setUpdateInstallStatus] = useState<UpdateInstallStatus>("idle");
  const [updateProgress, setUpdateProgress] = useState<UpdateProgressState>(emptyUpdateProgress);
  const [updateInstallError, setUpdateInstallError] = useState<string | null>(null);
  const [dismissedUpdateTag, setDismissedUpdateTag] = useState(() => localStorage.getItem("dismissed_update_tag"));
  const isUpdateDismissed = updateInfo?.latestTag === dismissedUpdateTag;
  const [trayClockMinute, setTrayClockMinute] = useState(() => Math.floor(Date.now() / 60_000));

  const [showSessionCredits, setShowSessionCreditsState] = useState(() => localStorage.getItem("show_session_credits") === "true");
  const setShowSessionCredits = (show: boolean) => {
    localStorage.setItem("show_session_credits", String(show));
    setShowSessionCreditsState(show);
  };

  const [showLogsTab, setShowLogsTabState] = useState(() => {
    return localStorage.getItem("show_logs_tab") === "true";
  });

  const [autoRefreshIntervalMinutes, setAutoRefreshIntervalMinutesState] = useState<AutoRefreshIntervalMinutes>(() => {
    const saved = Number(localStorage.getItem("auto_refresh_interval_minutes"));
    return AUTO_REFRESH_INTERVAL_OPTIONS.includes(saved as AutoRefreshIntervalMinutes)
      ? saved as AutoRefreshIntervalMinutes
      : DEFAULT_AUTO_REFRESH_INTERVAL_MINUTES;
  });

  const setShowLogsTab = (show: boolean) => {
    localStorage.setItem("show_logs_tab", show.toString());
    setShowLogsTabState(show);
    if (!show && view === "logs") {
      setView("dashboard");
    }
  };

  const setAutoRefreshIntervalMinutes = (minutes: AutoRefreshIntervalMinutes) => {
    localStorage.setItem("auto_refresh_interval_minutes", String(minutes));
    setAutoRefreshIntervalMinutesState(minutes);
  };

  useEffect(() => {
    void setBackgroundRefreshInterval(autoRefreshIntervalMinutes).catch((err) => {
      setError(errorMessage(err, "Failed to update the automatic refresh interval."));
    });
  }, [autoRefreshIntervalMinutes]);

  const [trayTitleShow, setTrayTitleShowState] = useState(() => {
    try {
      const saved = localStorage.getItem("tray_title_show");
      if (saved) return JSON.parse(saved);
    } catch (_) {}
    return { limit5h: true, limitWeekly: true, tokens: false, cost: false };
  });

  const [trayMenuShow, setTrayMenuShowState] = useState(() => {
    try {
      const saved = localStorage.getItem("tray_menu_show");
      if (saved) return JSON.parse(saved);
    } catch (_) {}
    return { limit5h: true, limitWeekly: true, tokens: true, cost: true };
  });

  const [trayCountdownUnits, setTrayCountdownUnitsState] = useState<TrayCountdownUnits>(() => {
    try {
      const saved = localStorage.getItem("tray_countdown_units");
      if (saved) return { ...DEFAULT_TRAY_COUNTDOWN_UNITS, ...JSON.parse(saved) };
    } catch (_) {}
    return DEFAULT_TRAY_COUNTDOWN_UNITS;
  });

  const handleTrayTitleShowChange = (key: "limit5h" | "limitWeekly" | "tokens" | "cost", value: boolean) => {
    const next = { ...trayTitleShow, [key]: value };
    localStorage.setItem("tray_title_show", JSON.stringify(next));
    setTrayTitleShowState(next);
  };

  const handleTrayMenuShowChange = (key: "limit5h" | "limitWeekly" | "tokens" | "cost", value: boolean) => {
    const next = { ...trayMenuShow, [key]: value };
    localStorage.setItem("tray_menu_show", JSON.stringify(next));
    setTrayMenuShowState(next);
  };

  const handleTrayCountdownUnitChange = (key: keyof TrayCountdownUnits, value: string) => {
    const next = { ...trayCountdownUnits, [key]: value };
    localStorage.setItem("tray_countdown_units", JSON.stringify(next));
    setTrayCountdownUnitsState(next);
  };

  useEffect(() => {
    if (!bootstrapped) return;

    const timer = window.setInterval(() => {
      setTrayClockMinute(Math.floor(Date.now() / 60_000));
    }, 60_000);

    return () => window.clearInterval(timer);
  }, [bootstrapped]);

  useEffect(() => {
    let cancelled = false;
    let unlisten: (() => void) | undefined;

    const loadUpdateInfo = async () => {
      try {
        const cleanup = await listen<UpdateCheckResponse>("update-check-completed", ({ payload }) => {
          if (!cancelled) setUpdateInfo(payload);
        });
        if (cancelled) {
          cleanup();
          return;
        }
        unlisten = cleanup;
      } catch (error) {
        console.warn("Failed to listen for update checks", error);
      }
      if (cancelled) return;

      const cached = await initializeUpdateChecks(readLegacyUpdateCheck());
      if (!cancelled && cached) {
        setUpdateInfo((current) => current ?? cached);
      }
    };
    void loadUpdateInfo().catch((error) => {
      console.warn("Failed to initialize update checks", error);
    });

    return () => {
      cancelled = true;
      unlisten?.();
    };
  }, []);

  useEffect(() => {
    let isMounted = true;
    let unlisten: (() => void) | null = null;

    void listen<UpdateDownloadProgress>("update-download-progress", (event) => {
      if (!isMounted) return;
      setUpdateProgress(toUpdateProgressState(event.payload));
    }).then((cleanup) => {
      if (isMounted) {
        unlisten = cleanup;
      } else {
        cleanup();
      }
    }).catch((err) => {
      console.warn("Failed to listen for update download progress", err);
    });

    return () => {
      isMounted = false;
      unlisten?.();
    };
  }, []);

  useEffect(() => {
    let isMounted = true;

    void isAutostartEnabled()
      .then((enabled) => {
        if (!isMounted) return;
        setLaunchAtLogin(enabled);
        setLaunchAtLoginError(null);
      })
      .catch((err) => {
        if (!isMounted) return;
        setLaunchAtLoginError(errorMessage(err, "Failed to read login item setting."));
      });

    return () => {
      isMounted = false;
    };
  }, []);

  const hasBootstrappedRef = useRef(false);
  const lastLimitsFetchTimeRef = useRef<number>(0);
  const limitsFetchInFlightRef = useRef(false);
  const limitsGeneration = useRef(0);
  const lastAutoScanTimeRef = useRef<number>(0);
  const manualRefreshInFlightRef = useRef(false);
  const scanInFlightRef = useRef<Promise<void> | null>(null);
  const windowActivationInFlightRef = useRef(false);

  const overviewGeneration = useRef(0);
  const sessionsGeneration = useRef(0);
  const localReloadGeneration = useRef(0);
  const currentRange = useRef(range);
  currentRange.current = range;

  const loadOverview = useEffectEvent(async (nextRange: RangeKey) => {
    const generation = ++overviewGeneration.current;
    const data = await fetchOverview(nextRange);
    if (generation !== overviewGeneration.current || nextRange !== currentRange.current) return;
    setOverview(data);
    setError(null);
    return data;
  });

  const loadMonthlyUsage = useEffectEvent(async () => {
    const data = await fetchMonthlyUsage();
    setMonthlyUsage(data);
    setError(null);
  });

  const deferredSessions = useRef(false);
  const loadSessions = useEffectEvent(async () => {
    deferredSessions.current = false;
    const generation = ++sessionsGeneration.current;
    const data = await fetchSessionDetails();
    if (generation !== sessionsGeneration.current) return;
    setSessions(data);
    setHasLoadedSessions(true);
    setError(null);
  });

  const watchSessions = bootstrapped && !isResetting && view !== "settings" && (view === "sessions" || sessionSelected);
  useEffect(() => {
    if (!watchSessions) return;
    let disposed = false;
    let timer: number | undefined;
    let running = false;
    let pending = false;

    // Batch bursts without postponing updates indefinitely during a long turn.
    function schedule() {
      if (disposed || document.visibilityState === "hidden") return;
      pending = true;
      if (running || timer !== undefined) return;
      timer = window.setTimeout(async () => {
        timer = undefined;
        if (document.visibilityState === "hidden") return;
        pending = false;
        running = true;
        try {
          const { updated, removed } = await refreshChangedSessions();
          if (disposed || (!updated.length && !removed.length)) return;
          const replaced = new Set([...removed, ...updated.map((row) => row.path)]);
          updated.sort((a, b) => b.modifiedAtMs - a.modifiedAtMs);
          setSessions((current) => {
            const merged: SessionDetailRow[] = [];
            let index = 0;
            for (const row of current) {
              if (replaced.has(row.path)) continue;
              while (index < updated.length && updated[index].modifiedAtMs >= row.modifiedAtMs) {
                merged.push(updated[index++]);
              }
              merged.push(row);
            }
            return merged.concat(updated.slice(index));
          });
        } catch (error) {
          console.warn("Could not refresh changed sessions", error);
        } finally {
          running = false;
          if (pending) schedule();
        }
      }, 750);
    }

    const subscription = listen("session-logs-changed", schedule);
    window.addEventListener("focus", schedule);
    document.addEventListener("visibilitychange", schedule);
    void subscription.then(schedule, (error) => console.warn("Could not watch session logs", error));
    return () => {
      disposed = true;
      window.clearTimeout(timer);
      window.removeEventListener("focus", schedule);
      document.removeEventListener("visibilitychange", schedule);
      void subscription.then((stop) => stop(), () => {});
    };
  }, [watchSessions]);

  const loadCodexLimits = useEffectEvent(async ({ force = false, bypassThrottle = force }: { force?: boolean; bypassThrottle?: boolean } = {}) => {
    if (limitsFetchInFlightRef.current) return;
    const now = Date.now();
    if (!bypassThrottle && now - lastLimitsFetchTimeRef.current < 5000) {
      return;
    }

    lastLimitsFetchTimeRef.current = now;
    limitsFetchInFlightRef.current = true;
    setIsLimitsLoading(true);
    const generation = ++limitsGeneration.current;

    try {
      const data = await fetchCodexLimits(force);
      if (generation !== limitsGeneration.current) return;
      if (data.authContext && data.authContext !== await currentCodexAuthContext()) return;
      if (generation !== limitsGeneration.current) return;
      setCodexLimits((previous) => retainLatestApiQuota(previous, data));
      setCodexLimitsError(null);
    } catch (limitsError) {
      if (generation !== limitsGeneration.current) return;
      setCodexLimitsError(errorMessage(limitsError, "Failed to load Codex limits."));
    } finally {
      if (generation === limitsGeneration.current) {
        limitsFetchInFlightRef.current = false;
        setIsLimitsLoading(false);
      }
    }
  });

  useEffect(() => {
    let cancelled = false;
    const listener = listen("codex-accounts-changed", () => {
      limitsGeneration.current++;
      limitsFetchInFlightRef.current = false;
      lastLimitsFetchTimeRef.current = 0;
      setCodexLimits(null);
      setCodexLimitsError(null);
      setWindowActivationStatus(null);
      setWindowActivationError(null);
      window.dispatchEvent(new Event("session-credits-identity-changed"));
      void loadCodexLimits({ bypassThrottle: true });
    });
    void listener.then((stop) => { if (cancelled) stop(); });
    return () => { cancelled = true; void listener.then((stop) => stop()); };
  }, []);

  const loadLatestCodexReset = useEffectEvent(async () => {
    setIsResetLoading(true);
    try {
      const data = await fetchLatestCodexReset();
      setLatestCodexReset(data);
      setResetError(null);
    } catch (error) {
      setResetError(errorMessage(error, "Failed to load reset history."));
    } finally {
      setIsResetLoading(false);
    }
  });

  const loadRecentCodexResets = useEffectEvent(async () => {
    try {
      const data = await fetchCodexResetHistory(RECENT_RESET_OVERVIEW_DAYS);
      setRecentCodexResets(data);
    } catch (_) {
      setRecentCodexResets(null);
    }
  });

  const loadDiagnostics = useEffectEvent(async () => {
    try {
      setDiagnostics(await fetchUsageDiagnostics());
      setDiagnosticsError(null);
    } catch (error) {
      setDiagnosticsError(errorMessage(error, "Failed to inspect the Codex directory."));
    }
  });

  const scanAndReloadOverview = useEffectEvent(async (startedAt: number, options?: { force?: boolean }) => {
    if (scanInFlightRef.current) {
      await scanInFlightRef.current;
      return;
    }

    const scanPromise = (async () => {
      setIsScanning(true);
      if (options?.force) void loadCodexLimits({ force: true });
      try {
        // Local usage must become visible even when the online quota request fails or is slow.
        const scan = await scanUsage();
        const filesReused = scan.metrics?.filesReused ?? 0;
        const filesParsed = scan.metrics?.filesParsed ?? 0;
        setScanMessage({ key: "hero.synced_message", values: { days: scan.importedDays, reused: filesReused, parsed: filesParsed } });
        const data = await loadOverview(currentRange.current);
        setScanError(null);
        if (!data || data.totals.totalTokens === 0) await loadDiagnostics();
        else setDiagnostics(null);
        if (view === "monthly") await loadMonthlyUsage();
        if (view === "sessions" || keepSessionsCurrent) await loadSessions();
        setLastRescanDurationMs(performance.now() - startedAt);
        if (!options?.force && filesParsed > 0) void loadCodexLimits({ bypassThrottle: true });
      } catch (error) {
        setScanError(errorMessage(error, "Local scan failed."));
        await loadDiagnostics();
        throw error;
      } finally {
        setHasScanned(true);
        setIsScanning(false);
      }
    })();

    scanInFlightRef.current = scanPromise;
    try {
      await scanPromise;
    } finally {
      scanInFlightRef.current = null;
    }
  });

  const runAutoRescan = useEffectEvent(async () => {
    if (isResetting) {
      return;
    }

    const now = Date.now();
    if (now - lastAutoScanTimeRef.current < autoRefreshIntervalMinutes * 60_000) {
      return;
    }

    lastAutoScanTimeRef.current = now;
    const startedAt = performance.now();
    try {
      await scanAndReloadOverview(startedAt, { force: codexLimitsError !== null || hasExpiredCodexLimitWindow(codexLimits) });
    } catch (scanError) {
      setError(errorMessage(scanError, "Background refresh failed."));
    }
  });

  const bootstrap = useEffectEvent(async () => {
    if (hasBootstrappedRef.current) {
      return;
    }

    hasBootstrappedRef.current = true;
    setIsLoading(true);

    try {
      // Do not block initial render on limits fetch
      void loadCodexLimits();
      void loadLatestCodexReset();
      void loadRecentCodexResets();
      await loadOverview(range);
    } catch (loadError) {
      setError(errorMessage(loadError, "Failed to load overview."));
    } finally {
      // Keep recovery actions and background events available after an initial read failure.
      setBootstrapped(true);
      setIsLoading(false);
    }

    const startedAt = performance.now();
    void scanAndReloadOverview(startedAt).catch((scanError: unknown) => {
      setError(errorMessage(scanError, "Background refresh failed."));
    });
  });

  const handleBackgroundRefreshCompleted = useEffectEvent(async (refresh: UsageRefreshResponse) => {
    const generation = limitsGeneration.current;
    const matches = !refresh.limits?.authContext || refresh.limits.authContext === await currentCodexAuthContext().catch(() => null);
    const limits = refresh.limits;
    if (limits && matches && generation === limitsGeneration.current) {
      setCodexLimits((previous) => retainLatestApiQuota(previous, limits));
      setCodexLimitsError(null);
      lastLimitsFetchTimeRef.current = Date.now();
    } else if (refresh.limitsError) {
      await loadCodexLimits({ bypassThrottle: true });
    } else if (refresh.limitsSkipped && (codexLimitsError !== null || hasExpiredCodexLimitWindow(codexLimits))) {
      await loadCodexLimits({ bypassThrottle: true });
    }

    setScanError(null);
    setHasScanned(true);
    lastAutoScanTimeRef.current = Date.now();
    const filesParsed = refresh.scan?.metrics?.filesParsed ?? 0;
    const isForeground = document.visibilityState === "visible" && (!refresh.windowHidden || document.hasFocus());
    // A scheduled scan may already have consumed the file changes in SQLite.
    // Pull the list once on return, even if the live delta is then empty.
    if (!isForeground && (view === "sessions" || keepSessionsCurrent)) deferredSessions.current = true;
    if (isForeground || filesParsed > 0) {
      const data = await loadOverview(range);
      if (data?.totals.totalTokens === 0) await loadDiagnostics();
      if (view === "monthly") {
        await loadMonthlyUsage();
      }
      if (isForeground && (view === "sessions" || keepSessionsCurrent)) {
        await loadSessions();
      }
    }
  });

  useEffect(() => {
    void bootstrap();
  }, [bootstrap]);

  // Re-fetch usage when the page/window regains focus after the configured refresh interval.
  useEffect(() => {
    if (!bootstrapped) return;

    let hiddenSince: number | null = null;

    function handleInactive() {
      if (hiddenSince === null) {
        hiddenSince = Date.now();
      }
    }

    function handleActive() {
      if (document.visibilityState === "visible" && deferredSessions.current) {
        void loadSessions().catch((error) => console.warn("Could not restore sessions", error));
      }
      if (document.visibilityState === "visible" && document.hasFocus()) {
        const inactiveDuration = hiddenSince;
        hiddenSince = null;
        if (inactiveDuration !== null && Date.now() - inactiveDuration >= autoRefreshIntervalMinutes * 60_000) {
          void runAutoRescan();
        }
      }
    }

    function handleVisibilityChange() {
      if (document.visibilityState === "hidden") {
        handleInactive();
      } else {
        handleActive();
      }
    }

    window.addEventListener("focus", handleActive);
    window.addEventListener("blur", handleInactive);
    document.addEventListener("visibilitychange", handleVisibilityChange);

    if (document.visibilityState === "hidden" || !document.hasFocus()) {
      hiddenSince = Date.now();
    }

    return () => {
      window.removeEventListener("focus", handleActive);
      window.removeEventListener("blur", handleInactive);
      document.removeEventListener("visibilitychange", handleVisibilityChange);
    };
  }, [bootstrapped, runAutoRescan]);

  // Listen for background refresh events emitted from the Rust backend
  useEffect(() => {
    if (!bootstrapped) return;

    let cancelled = false;
    let unlistenFn: (() => void) | null = null;
    let unlistenError: (() => void) | null = null;

    const setupListener = async () => {
      try {
        const stopErrors = await listen<string>("background-refresh-failed", (event) => {
          setScanError(event.payload);
          void loadDiagnostics();
        });
        if (cancelled) stopErrors();
        else unlistenError = stopErrors;
        const unsubscribe = await listen<UsageRefreshResponse>("background-refresh-completed", async (event) => {
          await handleBackgroundRefreshCompleted(event.payload);
          window.dispatchEvent(new Event("session-credits-revalidate"));
        });
        if (cancelled) {
          unsubscribe();
        } else {
          unlistenFn = unsubscribe;
        }
      } catch (err) {
        console.error("Failed to setup background refresh listener:", err);
      }
    };

    void setupListener();

    return () => {
      cancelled = true;
      unlistenFn?.();
      unlistenError?.();
    };
  }, [bootstrapped]);

  const lastTray = useRef<{ key: string; icon: string } | null>(null);
  // Update tray icon whenever limits, overview, translation, or tray settings change
  useEffect(() => {
    if (!bootstrapped) return;

    const tz = overview?.timezone;
    const todayStr = getTodayDateString(tz);
    const todayRow = overview?.daily?.find((d) => d.date === todayStr) || overview?.daily?.[overview.daily.length - 1];
    const todayTokens = todayRow ? todayRow.totalTokens : 0;
    const todayTokensLabel = formatTrayTokens(todayTokens);
    const todayCost = todayRow ? todayRow.costUSD : 0;

    const hasSub = hasShortQuotaWindows(trayLimits);
    const monthlyWindow = trayLimits?.weekly ?? trayLimits?.session;
    const showMonthlyMenuQuota = (trayMenuShow.limit5h || trayMenuShow.limitWeekly) && (!!monthlyWindow || !isApiKeyAccount);

    const titleParts: string[] = [];
    const indicators: TrayQuotaIndicator[] = [];
    const addIndicator = (window: CodexLimitWindow | null | undefined, kind: TrayQuotaIndicator["kind"]) => {
      indicators.push({
        kind,
        remainingPercent: window?.remainingPercent ?? null,
        countdown: formatCompactResetCountdown(window?.resetsAt ?? null, trayCountdownUnits),
      });
    };
    if (hasSub) {
      if (trayTitleShow.limit5h && trayLimits?.session) {
        titleParts.push(formatTrayLimitTitle(TRAY_TITLE_TEMPLATES.limit5h, trayLimits.session, trayCountdownUnits));
        addIndicator(trayLimits.session, "5h");
      }
      if (trayTitleShow.limitWeekly) {
        titleParts.push(formatTrayLimitTitle(TRAY_TITLE_TEMPLATES.limitWeekly, trayLimits?.weekly, trayCountdownUnits));
        addIndicator(trayLimits?.weekly, "weekly");
      }
    } else {
      if (trayTitleShow.limit5h || trayTitleShow.limitWeekly) {
        titleParts.push(formatTrayLimitTitle(TRAY_TITLE_TEMPLATES.limitMonthly, monthlyWindow, trayCountdownUnits));
        addIndicator(monthlyWindow, "monthly");
      }
    }

    const metrics: TrayMetricIndicator[] = [];
    if (trayTitleShow.tokens) metrics.push({ kind: "tokens", value: todayTokensLabel });
    if (trayTitleShow.cost) metrics.push({ kind: "cost", value: formatCurrencyShort(todayCost).replace(/^(?:US)?\$\s*/, "") });
    const extraParts: string[] = [];
    if (trayTitleShow.tokens) extraParts.push(`T: ${todayTokensLabel}`);
    if (trayTitleShow.cost) extraParts.push(formatCurrencyShort(todayCost));
    titleParts.push(...extraParts);
    const title = titleParts.join(" ");

    const items: TrayMenuItemDto[] = [];

    if (trayLimits?.account) {
      items.push({ id: "account", text: `${t("settings.menu_bar_account")}: ${trayLimits.account}`, enabled: false });
    }
    if (trayLimits?.membershipLevel) {
      items.push({ id: "membership", text: `${t("settings.menu_bar_membership")}: ${trayLimits.membershipLevel}`, enabled: false });
    }
    if (trayLimits?.workspaceName) {
      items.push({ id: "workspace", text: `${t("settings.menu_bar_workspace")}: ${trayLimits.workspaceName}`, enabled: false });
    }
    const accountItemCount = items.length;

    if (hasSub) {
      if (trayMenuShow.limit5h && trayLimits?.session) {
        const text = `${t("limits.window_5hour")}: ${Math.round(trayLimits.session.remainingPercent)}% ${t("limits.remaining")} (${t("limits.consumed")}: ${Math.round(trayLimits.session.usedPercent)}%); ${formatResetTime(trayLimits.session.resetsAt, trayLimits.session.windowMinutes, t)}`;
        items.push({ id: "status_5h", text, enabled: false });
      }

      if (trayMenuShow.limitWeekly) {
        const text = trayLimits?.weekly
          ? `${t("limits.window_weekly")}: ${Math.round(trayLimits.weekly.remainingPercent)}% ${t("limits.remaining")} (${t("limits.consumed")}: ${Math.round(trayLimits.weekly.usedPercent)}%); ${formatResetTime(trayLimits.weekly.resetsAt, trayLimits.weekly.windowMinutes, t)}`
          : `${t("limits.window_weekly")}: ${t("limits.unavailable")}`;
        items.push({ id: "status_weekly", text, enabled: false });
      }
    } else if (showMonthlyMenuQuota) {
      const text = monthlyWindow
        ? `${t("limits.window_monthly")}: ${Math.round(monthlyWindow.remainingPercent)}% ${t("limits.remaining")} (${t("limits.consumed")}: ${Math.round(monthlyWindow.usedPercent)}%)`
        : `${t("limits.window_monthly")}: ${t("limits.unavailable")}`;
      items.push({ id: "status_monthly", text, enabled: false });
    }

    if (items.length > accountItemCount && (trayMenuShow.tokens || trayMenuShow.cost)) {
      items.push({ id: "separator", text: "", enabled: false });
    }

    if (trayMenuShow.tokens) {
      const text = `${t("settings.menu_bar_opt_tokens")}: ${todayTokensLabel}`;
      items.push({ id: "status_tokens", text, enabled: false });
    }

    if (trayMenuShow.cost) {
      const text = `${t("settings.menu_bar_opt_cost")}: ${formatCurrency(todayCost)}`;
      items.push({ id: "status_cost", text, enabled: false });
    }

    if (accountItemCount > 0 && items.length > accountItemCount) {
      items.splice(accountItemCount, 0, { id: "separator", text: "", enabled: false });
    }

    const quotas: TrayPopoverData["quotas"] = [];
    const addQuota = (kind: TrayQuotaIndicator["kind"], window: CodexLimitWindow | null | undefined) => {
      const reset = window?.resetsAt ? new Date(window.resetsAt) : null;
      const validReset = reset && Number.isFinite(reset.getTime());
      const resetText = validReset
        ? reset.getTime() <= Date.now()
          ? t("limits.resetting_soon")
          : t("limits.sidebar_reset_at", { time: reset.toLocaleString(i18n.language, {
              ...(kind === "5h" ? {} : { month: "2-digit", day: "2-digit" } as const),
              hour: "2-digit", minute: "2-digit", hour12: false,
            }) })
        : t("limits.reset_unavailable");
      const countdown = formatCompactResetCountdown(window?.resetsAt ?? null, trayCountdownUnits);
      quotas.push({
        kind,
        label: t(`tray.quota_${kind}`),
        remainingPercent: window?.remainingPercent ?? null,
        usedText: window ? t("tray.used", { percent: Math.round(window.usedPercent) }) : t("limits.unavailable"),
        resetText: `${resetText}${validReset && countdown && countdown !== "soon" && kind === "5h" ? ` · ${countdown}` : ""}`,
      });
    };
    if (hasSub) {
      if (trayMenuShow.limit5h && trayLimits?.session) addQuota("5h", trayLimits.session);
      if (trayMenuShow.limitWeekly) addQuota("weekly", trayLimits?.weekly);
    } else if (showMonthlyMenuQuota) {
      addQuota("monthly", monthlyWindow);
    }

    const payload: TrayMenuUpdate = {
      title,
      items,
      indicators,
      metrics,
      popover: {
        edgeAccounts: screenEdgeAccounts(accountList, currentQuota, trayMenuShow, trayCountdownUnits, t),
        account: trayLimits?.account ?? null,
        membership: trayLimits?.membershipLevel ?? null,
        workspace: trayLimits?.workspaceName ?? null,
        quotas,
        tokens: trayMenuShow.tokens ? { value: todayTokensLabel, exact: formatNumber(todayTokens) } : null,
        cost: trayMenuShow.cost ? formatCurrency(todayCost) : null,
        labels: {
          remaining: t("limits.remaining"),
          today: t("tray.today"),
          cost: t("tray.estimated_cost"),
          unavailable: t("limits.unavailable"),
          showMain: t("settings.menu_bar_show_main"),
          enableScreenEdge: t("screen_edge.enable_action"),
          quit: t("settings.menu_bar_quit"),
        },
      },
      show_main_text: t("settings.menu_bar_show_main", { defaultValue: "Show Main Window" }),
      quit_text: t("settings.menu_bar_quit", { defaultValue: "Quit" }),
    };
    // Repeated quota samples can have new timestamps but identical tray content.
    const key = JSON.stringify(payload);
    if (lastTray.current?.key === key) return;
    const icon = JSON.stringify([title, indicators, metrics]);
    const keepIcon = lastTray.current?.icon === icon;
    lastTray.current = { key, icon };
    void updateTray(payload, keepIcon).catch((err) => {
      if (lastTray.current?.icon === icon) lastTray.current = null;
      console.warn("Failed to update tray", err);
    });
  }, [
    bootstrapped,
    accountList,
    currentQuota,
    trayLimits,
    isApiKeyAccount,
    overview,
    trayTitleShow,
    trayMenuShow,
    trayCountdownUnits,
    trayClockMinute,
    t,
  ]);

  async function handleViewChange(nextView: DashboardView) {
    setView(nextView);

    if (nextView === "monthly" && !monthlyUsage && bootstrapped) {
      setIsMonthlyLoading(true);
      try {
        await loadMonthlyUsage();
      } catch (monthlyError) {
        setError(monthlyError instanceof Error ? monthlyError.message : "Failed to load monthly usage.");
      } finally {
        setIsMonthlyLoading(false);
      }
    }

    if (nextView === "sessions" && bootstrapped) {
      if (!hasLoadedSessions) {
        setIsSessionsLoading(true);
      }
      try {
        await loadSessions();
      } catch (sessionsError) {
        setError(sessionsError instanceof Error ? sessionsError.message : "Failed to load sessions.");
      } finally {
        if (!hasLoadedSessions) {
          setIsSessionsLoading(false);
        }
      }
    }
  }

  async function handleRangeChange(nextRange: RangeKey) {
    setRange(nextRange);

    if (!bootstrapped) {
      return;
    }

    setIsLoading(true);

    try {
      const data = await loadOverview(nextRange);
      if (data?.totals.totalTokens === 0) await loadDiagnostics();
    } catch (rangeError) {
      setError(rangeError instanceof Error ? rangeError.message : "Failed to switch range.");
    } finally {
      setIsLoading(false);
    }
  }

  const handleLocalScanComplete = useCallback(async (scan: ScanResponse, updatedSession?: SessionDetailRow, previousPath?: string) => {
    if (updatedSession) setSessions((current) => current.map((session) => session.path === previousPath ? updatedSession : session)
      .sort((a, b) => b.modifiedAtMs - a.modifiedAtMs));
    const generation = ++localReloadGeneration.current;
    const overviewRequest = ++overviewGeneration.current;
    const sessionsRequest = ++sessionsGeneration.current;
    const nextRange = range;
    const [nextOverview, nextSessions, nextMonthly] = await Promise.all([
      fetchOverview(nextRange),
      (hasLoadedSessions || keepSessionsCurrent) && !updatedSession ? fetchSessionDetails() : Promise.resolve(null),
      monthlyUsage ? fetchMonthlyUsage() : Promise.resolve(null),
    ]);
    if (generation !== localReloadGeneration.current) return;
    if (overviewRequest === overviewGeneration.current && nextRange === currentRange.current) setOverview(nextOverview);
    if (nextSessions && sessionsRequest === sessionsGeneration.current) setSessions(nextSessions);
    if (nextMonthly) setMonthlyUsage(nextMonthly);
    setLastRescanDurationMs(scan.metrics?.totalMs ?? null);
    setError(null);
  }, [hasLoadedSessions, keepSessionsCurrent, monthlyUsage, range]);

  async function handlePricingRefreshed() {
    await loadOverview(range);
  }

  async function handleRefresh() {
    if (manualRefreshInFlightRef.current) return;
    manualRefreshInFlightRef.current = true;
    setIsRefreshing(true);
    const startedAt = performance.now();
    void forecast.refresh();

    try {
      await scanAndReloadOverview(startedAt, { force: true });
      await Promise.all([loadLatestCodexReset(), loadRecentCodexResets()]);
    } catch (refreshError) {
      setError(errorMessage(refreshError, "Refresh failed."));
    } finally {
      manualRefreshInFlightRef.current = false;
      setIsRefreshing(false);
    }
  }

  async function handleCodexHomeChange(chooseDirectory: boolean) {
    if (isRefreshing || isScanning) return;
    setIsRefreshing(true);
    try {
      const home = chooseDirectory
        ? await open({ directory: true, multiple: false, title: t("recovery.choose_directory") })
        : null;
      if (chooseDirectory && typeof home !== "string") return;
      await configureCodexHome(typeof home === "string" ? home : null);
      limitsGeneration.current++;
      limitsFetchInFlightRef.current = false;
      setCodexLimits(null);
      setCodexLimitsError(null);
      setMonthlyUsage(null);
      setSessions([]);
      setHasLoadedSessions(false);
      await loadDiagnostics();
      await scanAndReloadOverview(performance.now(), { force: true });
    } catch (error) {
      setScanError(errorMessage(error, "Failed to change Codex directory."));
    } finally {
      setIsRefreshing(false);
    }
  }

  async function handleLimitsRefresh() {
    setIsLimitsRefreshing(true);
    setWindowActivationStatus(null);
    setWindowActivationError(null);
    try {
      await loadCodexLimits({ force: true });
    } finally {
      setIsLimitsRefreshing(false);
    }
  }

  async function handleActivateCodexWindow() {
    if (windowActivationInFlightRef.current) {
      return;
    }
    const confirmed = window.confirm(t("limits.activate_confirm"));
    if (!confirmed) {
      return;
    }

    windowActivationInFlightRef.current = true;
    setIsWindowActivating(true);
    setWindowActivationStatus(null);
    setWindowActivationError(null);
    try {
      const generation = limitsGeneration.current;
      const response = await activateCodexWindow();
      if (generation !== limitsGeneration.current || (response.authContext && response.authContext !== await currentCodexAuthContext())) return;
      if (generation !== limitsGeneration.current) return;
      setWindowActivationStatus(response.status);
      const limits = response.limits;
      if (limits) {
        setCodexLimits((previous) => retainLatestApiQuota(previous, limits));
        setCodexLimitsError(null);
        lastLimitsFetchTimeRef.current = Date.now();
      } else {
        void loadCodexLimits({ force: true });
      }
    } catch (activationError) {
      setWindowActivationError(errorMessage(activationError, t("limits.activate_failed")));
    } finally {
      windowActivationInFlightRef.current = false;
      setIsWindowActivating(false);
    }
  }

  async function handleReset() {
    const confirmed = window.confirm(
      t("settings.reset_confirm", { defaultValue: "Reset cached usage and pricing data, then rebuild it from local Codex logs? Source logs will not be deleted." })
    );
    if (!confirmed) {
      return;
    }

    setIsResetting(true);
    setMonthlyUsage(null);
    setScanMessage({ key: "hero.resetting_message" });
    const startedAt = performance.now();

    try {
      await resetUsageState();
      await scanAndReloadOverview(startedAt, { force: true });
      setScanMessage({ key: "hero.reset_rebuilt_message" });
    } catch (resetError) {
      setError(resetError instanceof Error ? resetError.message : "Reset failed.");
    } finally {
      setIsResetting(false);
    }
  }

  async function handleExport(format: ExportFormat) {
    if (!overview || isLoading || isResetting) {
      return;
    }

    const selectedPath = await save(getExportDialogOptions(format, getExportFileName(range, overview, format), t));
    if (!selectedPath) {
      return;
    }

    setIsExporting(format);

    try {
      const exported = await exportUsage(range, format, selectedPath);
      setScanMessage({
        key: "hero.exported_message",
        values: { range: getRangeLabel(range, t), path: exported.path },
      });
      setError(null);
    } catch (exportError) {
      setError(exportError instanceof Error ? exportError.message : "Export failed.");
    } finally {
      setIsExporting(null);
    }
  }

  async function handleLaunchAtLoginChange(enabled: boolean) {
    const previous = launchAtLogin;
    setLaunchAtLogin(enabled);
    setLaunchAtLoginError(null);
    setIsLaunchAtLoginUpdating(true);

    try {
      if (enabled) {
        await enableAutostart();
      } else {
        await disableAutostart();
      }
    } catch (autostartError) {
      setLaunchAtLogin(previous);
      setLaunchAtLoginError(errorMessage(autostartError, "Failed to update login item setting."));
    } finally {
      setIsLaunchAtLoginUpdating(false);
    }
  }

  const handleDismissUpdate = () => {
    if (updateInfo) {
      localStorage.setItem("dismissed_update_tag", updateInfo.latestTag);
      setDismissedUpdateTag(updateInfo.latestTag);
    }
  };

  const handleManualUpdateCheck = async () => {
    setIsUpdateChecking(true);
    setUpdateCheckError(null);
    try {
      const info = await checkForUpdates();
      setUpdateInfo(info);

      if (info.hasUpdate) {
        setDismissedUpdateTag(null);
        setUpdateInstallStatus("idle");
        setUpdateInstallError(null);
      }
    } catch (e) {
      setUpdateCheckError(errorMessage(e, "Failed to check for updates."));
    } finally {
      setIsUpdateChecking(false);
    }
  };

  const handleUpgrade = async () => {
    if (updateInstallStatus === "installed") {
      try {
        await restartApp();
      } catch (e) {
        setUpdateInstallError(errorMessage(e, "Failed to restart the app."));
      }
      return;
    }

    if (!updateInfo?.hasUpdate || updateInstallStatus === "downloading") {
      return;
    }

    setUpdateInstallStatus("downloading");
    setUpdateProgress(emptyUpdateProgress);
    setUpdateInstallError(null);
    try {
      await downloadAndInstallUpdate();
      setUpdateProgress((progress) => ({ ...progress, percent: 100, finished: true }));
      setUpdateInstallStatus("installed");
    } catch (e) {
      setUpdateInstallStatus("idle");
      setUpdateProgress(emptyUpdateProgress);
      setUpdateInstallError(errorMessage(e, "Failed to download and install the update."));
    }
  };

  const handleOpenUpdateRelease = async () => {
    if (updateInfo?.releaseUrl) {
      try {
        await openUrl(updateInfo.releaseUrl);
      } catch (e) {
        console.error("Failed to open release URL", e);
      }
    }
  };

  const handleOpenResetCredits = async () => {
    try {
      await openUrl(CHATGPT_USAGE_URL);
    } catch (e) {
      console.error("Failed to open ChatGPT Usage URL", e);
    }
  };

  return {
    view,
    range,
    overview,
    monthlyUsage,
    codexLimits,
    currentQuota,
    codexLimitsError,
    isLimitsRefreshing,
    isWindowActivating,
    windowActivationStatus,
    windowActivationError,
    forecast,
    isScanning,
    hasScanned,
    scanError,
    diagnostics,
    diagnosticsError,
    isLimitsLoading,
    isResetLoading,
    resetError,
    handleCodexHomeChange,
    latestCodexReset,
    recentCodexResets,
    scanMessage: t(scanMessage.key, scanMessage.values),
    error,
    isLoading,
    isMonthlyLoading,
    isRefreshing,
    isResetting,
    isExporting,
    lastRescanDurationMs,
    updateInfo,
    isUpdateChecking,
    updateCheckError,
    updateInstallStatus,
    updateProgress,
    updateInstallError,
    isUpdateDismissed,
    launchAtLogin,
    launchAtLoginError,
    isLaunchAtLoginUpdating,
    showLogsTab,
    setShowLogsTab,
    showSessionCredits,
    setShowSessionCredits,
    autoRefreshIntervalMinutes,
    setAutoRefreshIntervalMinutes,
    sessions,
    isSessionsLoading,
    handleViewChange,
    handleRangeChange,
    handlePricingRefreshed,
    handleLocalScanComplete,
    handleRefresh,
    handleLimitsRefresh,
    handleActivateCodexWindow,
    handleReset,
    handleExport,
    handleDismissUpdate,
    handleManualUpdateCheck,
    handleUpgrade,
    handleOpenUpdateRelease,
    handleOpenResetCredits,
    handleLaunchAtLoginChange,
    trayTitleShow,
    handleTrayTitleShowChange,
    trayMenuShow,
    handleTrayMenuShowChange,
    trayCountdownUnits,
    handleTrayCountdownUnitChange,
  };
}

function getTodayDateString(tz?: string) {
  try {
    const options: Intl.DateTimeFormatOptions = {
      year: "numeric",
      month: "2-digit",
      day: "2-digit",
    };
    if (tz) {
      options.timeZone = tz;
    }
    const formatter = new Intl.DateTimeFormat("en-US", options);
    const parts = formatter.formatToParts(new Date());
    const year = parts.find((p) => p.type === "year")?.value;
    const month = parts.find((p) => p.type === "month")?.value;
    const day = parts.find((p) => p.type === "day")?.value;
    if (year && month && day) {
      return `${year}-${month}-${day}`;
    }
  } catch (_) {}
  return new Date().toLocaleDateString("sv-SE");
}

function errorMessage(error: unknown, fallback: string) {
  if (error instanceof Error) {
    return error.message;
  }
  if (typeof error === "string" && error.trim()) {
    return error;
  }

  return fallback;
}
