import { afterEach, beforeEach, expect, it, vi } from "vitest";
import i18n from "@/i18n";
import type { CodexLimitsResponse } from "./api";
import { getCurrentCodexQuota, type AccountList, type CodexAccount } from "./codex-accounts";
import { screenEdgeAccounts } from "./screen-edge-accounts";
import { DEFAULT_TRAY_COUNTDOWN_UNITS } from "./tray-format";

const now = new Date(2026, 11, 28, 23, 0);
const updatedAt = now.toISOString();
const limits: CodexLimitsResponse = {
  session: { windowMinutes: 300, usedPercent: 18, remainingPercent: 82, resetsAt: new Date(2026, 11, 29, 1, 30).toISOString() },
  weekly: { windowMinutes: 10080, usedPercent: 55, remainingPercent: 45, resetsAt: new Date(2027, 0, 1, 4).toISOString() },
  source: "api", membershipLevel: "pro", updatedAt,
};
function saved(id: string): CodexAccount {
  const identity = { userId: id, workspaceId: "team" };
  return {
    id, identity, current: false, email: id + "@example.com", lastRefresh: updatedAt, credentialVersion: 1,
    status: { accountId: id, identity, credentialVersion: 1, data: limits, errors: {}, updatedAt: { limits: updatedAt }, needsLogin: false },
  };
}

function preview(accounts: CodexAccount[], show = { limit5h: true, limitWeekly: true }) {
  const list: AccountList = {
    accounts, currentChatgpt: { email: "live@example.com" }, currentIdentity: null, currentCredentialVersion: 1,
    authContext: null, environment: "test", switchError: null, recoveryConflict: false,
  };
  return screenEdgeAccounts(list, getCurrentCodexQuota(list, limits), show, DEFAULT_TRAY_COUNTDOWN_UNITS, i18n.getFixedT("en"));
}

beforeEach(() => { vi.useFakeTimers(); vi.setSystemTime(now); });
afterEach(() => { vi.useRealTimers(); });

it("keeps the original panel for one ChatGPT account or hidden quotas", () => {
  expect(preview([{ ...saved("key"), authMode: "apikey" }])).toBeUndefined();
  expect(preview([saved("extra")], { limit5h: false, limitWeekly: false })).toBeUndefined();
});

it("pins the active account once and includes dates across midnight and New Year", () => {
  const current = { ...saved("live"), current: true };
  const rows = preview([saved("extra"), current])!.rows;
  expect(rows.map(row => row.name)).toEqual(["live", "extra"]);
  expect(rows[0].meters).toEqual([
    { value: 82, reset: "12/29 01:30", countdown: "2h30m" },
    { value: 45, reset: "01/01 04:00", countdown: "3d5h" },
  ]);
});

it("distinguishes monthly, stale, missing and expired credentials alongside an unsaved account", () => {
  const monthly = saved("monthly");
  monthly.status!.data = { ...limits, membershipLevel: "free", weekly: null, session: { ...limits.session!, windowMinutes: 43200 } };
  const stale = saved("stale");
  stale.status!.errors.limits = "offline";
  const login = saved("login");
  login.status!.needsLogin = true;
  const rows = preview([monthly, stale, login, { ...saved("missing"), status: null }], { limit5h: false, limitWeekly: true })!.rows;
  expect(rows[0].meters).toEqual([{ value: 45, reset: "01/01 04:00", countdown: "3d5h" }]);
  expect(rows[1].meters).toEqual([{ value: 82, reset: "Monthly · 12/29 01:30", countdown: "2h30m" }]);
  expect(rows[2].meters[0]).toMatchObject({ value: 45, countdown: "Last data" });
  expect(rows[3].message).toBe("Sign in again");
  expect(rows[4].message).toBe("—");
});
