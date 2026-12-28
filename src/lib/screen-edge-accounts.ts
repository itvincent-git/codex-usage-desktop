import type { TFunction } from "i18next";
import { hasShortQuotaWindows } from "@/components/codex-limits-card";
import type { CodexLimitWindow } from "./api";
import { getAccountQuota, type AccountList, type getCurrentCodexQuota } from "./codex-accounts";
import { formatQuotaResetTime } from "./quota-reset-time";
import { formatCompactResetCountdown, type TrayCountdownUnits } from "./tray-format";

export function screenEdgeAccounts(
  list: AccountList | null, current: ReturnType<typeof getCurrentCodexQuota>,
  show: { limit5h: boolean; limitWeekly: boolean }, units: TrayCountdownUnits, t: TFunction,
) {
  if (!list || (!show.limit5h && !show.limitWeekly)) return;
  const accounts = list.accounts.filter(a => a.authMode !== "apikey").map(a => ({
    current: a.current, email: a.email ?? a.identity.userId, workspace: a.identity.workspaceId,
    version: a.credentialVersion, quota: a.current ? current : getAccountQuota(a),
  }));
  if (list.currentChatgpt && !accounts.some(a => a.current)) {
    accounts.unshift({
      current: true, email: list.currentChatgpt.email ?? current.limits?.account ?? "ChatGPT",
      workspace: list.currentIdentity?.workspaceId ?? "", version: 0, quota: current,
    });
  }
  if (accounts.length < 2) return;
  accounts.sort((a, b) => Number(b.current) - Number(a.current));
  const now = Date.now();
  const rows = accounts.map(a => {
    const { limits, status } = a.quota;
    const short = hasShortQuotaWindows(limits) || limits?.session?.windowMinutes === 300 || limits?.weekly?.windowMinutes === 10080;
    const monthly = !short && !!(limits?.weekly ?? limits?.session);
    const cached = !a.current || (!current.showLive && limits?.source !== "local");
    const stale = cached && status && (status.credentialVersion < a.version || status.errors.limits ||
      (status.updatedAt.limits && now - Date.parse(status.updatedAt.limits) > 600_000));
    const meter = (win: CodexLimitWindow | null | undefined, includeDate: boolean) => {
      const countdown = formatCompactResetCountdown(win?.resetsAt ?? null, units, now);
      const expired = countdown === "soon";
      const reset = win?.resetsAt && countdown
        ? formatQuotaResetTime(win.resetsAt, includeDate || new Date(win.resetsAt).toDateString() !== new Date(now).toDateString())
        : "—";
      return {
        value: win && !expired ? Math.max(0, Math.min(100, Math.round(win.remainingPercent))) : null,
        reset,
        countdown: stale ? t("accounts.last_data") : expired ? "0m" : countdown ?? "—",
      };
    };
    const meters = [];
    if (monthly) meters.push(meter(limits?.weekly ?? limits?.session, true));
    else {
      if (show.limit5h) meters.push(meter(limits?.session, false));
      if (show.limitWeekly) meters.push(meter(limits?.weekly, true));
    }
    const prefix = a.email.split("@")[0];
    const duplicate = accounts.some(b => b !== a && b.email === a.email);
    const samePrefix = accounts.some(b => b !== a && b.email.split("@")[0] === prefix);
    const name = duplicate ? limits?.workspaceName || a.workspace : samePrefix ? a.email : prefix;
    const plan = limits?.membershipLevel;
    return {
      name: name || a.email,
      tooltip: [a.email, limits?.workspaceName || (duplicate && a.workspace)].filter(Boolean).join(" · "),
      current: a.current,
      detail: [plan && plan[0].toUpperCase() + plan.slice(1), a.current && t("limits.current_account")].filter(Boolean).join(" · "),
      message: cached && status?.needsLogin ? t("accounts.relogin") : !limits ? "—" : "",
      monthly, meters,
    };
  });
  const columns = [];
  if (rows.every(row => row.monthly)) columns.push(t("screen_edge.monthly"));
  else {
    if (show.limit5h) columns.push(t("screen_edge.five_hour"));
    if (show.limitWeekly) columns.push(t("screen_edge.weekly"));
    for (const row of rows) if (row.monthly) row.meters[0].reset = t("screen_edge.monthly") + " · " + row.meters[0].reset;
  }
  return { count: t("screen_edge.accounts", { count: rows.length }), account: t("common.accounts"), columns, rows };
}

export type EdgeAccounts = NonNullable<ReturnType<typeof screenEdgeAccounts>>;
