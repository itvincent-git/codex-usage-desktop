import { $, browser, expect } from "@wdio/globals";
import { appendFileSync, closeSync, mkdirSync, openSync, renameSync, writeFileSync, writeSync } from "node:fs";
import { join, relative } from "node:path";
import { zstdCompressSync } from "node:zlib";
import type { AccountList } from "../src/lib/codex-accounts";
import type { TrayPopoverData } from "../src/lib/tray-popover";
import { accountCredentials } from "./fixtures/codex-accounts";

function invoke<T>(name: string, args: Record<string, unknown> = {}) {
  return browser.execute((command, values) => {
    const runtime = (window as unknown as { __TAURI_INTERNALS__: { invoke: <R>(command: string, args: Record<string, unknown>) => Promise<R> } }).__TAURI_INTERNALS__;
    return runtime.invoke<T>(command, values);
  }, name, args);
}

async function control(values: Record<string, unknown> = {}) {
  const response = await fetch(`${process.env.CODEX_USAGE_ACCOUNTS_TEST_URL}/control`, {
    method: "POST", body: JSON.stringify(values),
  });
  return await response.json() as Record<string, number>;
}

const accountList = () => invoke<AccountList>("list_codex_accounts");
const line = (value: object) => JSON.stringify(value) + "\n";
const header = (user = "alice") => line({
  type: "session_meta",
  payload: { creator_user_id: user, creator_account_id: "shared-workspace", model_provider: "openai" },
});
const reset = Math.floor(Date.now() / 1000) + 14_400;
const quota = (minutes: number, used: number, timestamp = new Date().toISOString()) => line({
  timestamp, type: "event_msg", payload: {
    type: "token_count",
    rate_limits: { limit_id: "codex", plan_type: "plus", primary: { window_minutes: minutes, used_percent: used, resets_at: reset } },
  },
});
const archive = (data: string) => zstdCompressSync(Buffer.from(data));

describe("live quota from session logs", () => {
  const run = process.env.CODEX_USAGE_ACCOUNTS_TEST_URL ? it : it.skip;

  run("merges both log formats into the sidebar, tray, and diagnostics log without requesting quota", async () => {
    await browser.execute(() => {
      localStorage.setItem("language", "en");
      localStorage.setItem("sidebar_width", "160");
      localStorage.setItem("sidebar_collapsed", "false");
      localStorage.setItem("show_logs_tab", "true");
    });
    await browser.refresh();

    const fiveHour = $('[data-testid="limit-row-5-hour"]');
    const weekly = $('[data-testid="limit-row-weekly"]');
    const settings = $('button[aria-label="Settings"]');
    const refresh = $('button[aria-label="Check limits"]');
    await settings.waitForEnabled({ timeout: 90_000 });
    await expect(fiveHour).toHaveText(expect.stringContaining("80%"));
    await expect(weekly).toHaveText(expect.stringContaining("60%"));
    await browser.waitUntil(async () => (await accountList()).accounts.every(({ status }) => !!status));
    await browser.waitUntil(async () => (await accountList()).localQuota?.enabled === true);
    await $("button=Rescan local logs").waitForEnabled();
    await refresh.waitForEnabled();
    await $('[data-testid="accounts-nav-tab"]').click();
    const alice = $('[data-account-id="alice"]');
    const aliceSession = alice.$('[data-quota="5h"]');
    const aliceWeekly = alice.$('[data-quota="weekly"]');
    await expect(aliceSession).toHaveAttribute("aria-valuenow", "80");
    await expect(aliceWeekly).toHaveAttribute("aria-valuenow", "60");
    const before = await control();

    const home = process.env.CODEX_HOME!;
    const nested = join(home, "sessions", "2026", "12", "08");
    const archives = join(home, "archived_sessions");
    mkdirSync(nested, { recursive: true });
    mkdirSync(archives, { recursive: true });
    const first = join(nested, "rollout-first.jsonl");
    const second = join(nested, "rollout-second.jsonl");
    const plain = header() + quota(300, 33);
    // The interactive CLI keeps its rollout open across turns.
    const writer = openSync(first, "w");
    try {
      writeSync(writer, plain);
      await browser.waitUntil(async () => (await fiveHour.getText()).includes("67%"), { timeout: 2_000, interval: 75 });
      await expect(weekly).toHaveText(expect.stringContaining("60%"));

      const partial = quota(10080, 48);
      writeFileSync(second, header() + partial.slice(0, -4));
      writeSync(writer, quota(300, 34));
      await browser.waitUntil(async () => (await fiveHour.getText()).includes("66%"), { timeout: 2_000, interval: 75 });
      await expect(weekly).toHaveText(expect.stringContaining("60%"));
      appendFileSync(second, partial.slice(-4));
    } finally {
      closeSync(writer);
    }
    await browser.waitUntil(async () => (await weekly.getText()).includes("52%"), { timeout: 2_000, interval: 75 });
    await expect(fiveHour).toHaveText(expect.stringContaining("66%"));

    await expect(aliceSession).toHaveAttribute("aria-valuenow", "66");
    await expect(aliceWeekly).toHaveAttribute("aria-valuenow", "52");

    const compressed = join(archives, "rollout-archived.jsonl.zst");
    const footer = archive("\n");
    writeFileSync(compressed, Buffer.concat([archive(header() + quota(300, 44)), footer.subarray(0, -1)]));
    appendFileSync(second, quota(10080, 49));
    await expect(weekly).toHaveText(expect.stringContaining("51%"));
    await expect(fiveHour).toHaveText(expect.stringContaining("66%"));
    appendFileSync(compressed, footer.subarray(-1));
    await browser.waitUntil(async () => (await fiveHour.getText()).includes("56%"), { timeout: 2_000, interval: 75 });

    writeFileSync(join(archives, "rollout-first.jsonl.zst"), archive(plain));
    writeFileSync(join(archives, "rollout-foreign.jsonl.zst"), archive(header("bob") + quota(300, 99)));
    writeFileSync(join(archives, "rollout-unattributed.jsonl.zst"), archive(quota(300, 98)));
    const incoming = join(archives, "incoming.tmp");
    writeFileSync(incoming, archive(header() + quota(10080, 53)));
    renameSync(incoming, compressed);
    await expect(weekly).toHaveText(expect.stringContaining("47%"));
    await expect(fiveHour).toHaveText(expect.stringContaining("56%"));
    await browser.waitUntil(async () => {
      const tray = await invoke<TrayPopoverData | null>("get_tray_popover");
      return tray?.quotas.some(({ kind, remainingPercent }) => kind === "5h" && remainingPercent === 56)
        && tray.quotas.some(({ kind, remainingPercent }) => kind === "weekly" && remainingPercent === 47);
    });
    const logEntry = (quota: string, path: string) => $(`span*=${quota} left · ${relative(home, path)}`);
    await $("#logs-nav-tab").click();
    await expect(logEntry("5-hour quota 67%", first)).toBeDisplayed();
    await expect(logEntry("weekly quota 52%", second)).toBeDisplayed();
    await expect(logEntry("weekly quota 47%", compressed)).toBeDisplayed();
    appendFileSync(first, quota(300, 43));
    await expect(logEntry("5-hour quota 57%", first)).toBeDisplayed();
    await $("#dashboard-nav-tab").click();
    expect(await control()).toEqual(before);

    const usage = "alice:/backend-api/wham/usage";
    await control({ aliceUsedPercent: 20, holdAliceUsage: true });
    try {
      await refresh.click();
      await browser.waitUntil(async () => (await control())[usage] === before[usage] + 1);
      appendFileSync(first, quota(300, 54));
      await expect(fiveHour).toHaveText(expect.stringContaining("46%"));
    } finally {
      await control({ holdAliceUsage: false });
    }
    await refresh.waitForEnabled();
    await expect(fiveHour).toHaveText(expect.stringContaining("46%"));
    await expect(weekly).toHaveText(expect.stringContaining("60%"));

    // The regular calibration timer can replace a log observation with a newer API result.
    await control({ aliceUsedPercent: 28 });
    await invoke("set_background_refresh_interval", { minutes: 1 });
    try {
      await browser.waitUntil(async () => (await fiveHour.getText()).includes("72%"), { timeout: 75_000, interval: 500 });
    } finally {
      await invoke("set_background_refresh_interval", { minutes: 5 });
    }

    // The same account under a different home must not inherit the first home's observation.
    appendFileSync(first, quota(300, 62));
    await expect(fiveHour).toHaveText(expect.stringContaining("38%"));
    const otherHome = join(home, "..", "other-home");
    mkdirSync(join(otherHome, "sessions"), { recursive: true });
    writeFileSync(join(otherHome, "auth.json"), JSON.stringify(accountCredentials("alice")));
    await invoke("configure_codex_home", { home: otherHome });
    await expect(fiveHour).toHaveText(expect.stringContaining("72%"));
    expect((await accountList()).localQuota?.enabled).toBe(true);
    writeFileSync(join(otherHome, "sessions", "rollout-other.jsonl"), header() + quota(300, 71));
    await expect(fiveHour).toHaveText(expect.stringContaining("29%"));

    await invoke("configure_codex_home", { home });
    await expect(fiveHour).toHaveText(expect.stringContaining("72%"));
    await browser.waitUntil(async () => (await accountList()).localQuota?.enabled === true);
    await refresh.waitForEnabled();
    appendFileSync(first, quota(300, 65));
    await expect(fiveHour).toHaveText(expect.stringContaining("35%"));
    await invoke("switch_codex_account", { accountId: "bob", expectedAuthContext: (await accountList()).authContext });
    await expect(fiveHour).toHaveText(expect.stringContaining("25%"));
    appendFileSync(first, quota(300, 95));
    writeFileSync(join(nested, "rollout-bob.jsonl"), header("bob") + quota(300, 58));
    await expect(fiveHour).toHaveText(expect.stringContaining("42%"));
    await invoke("switch_codex_account", { accountId: "alice", expectedAuthContext: (await accountList()).authContext });
    await expect(fiveHour).toHaveText(expect.stringContaining("72%"));
    appendFileSync(first, quota(300, 64));
    await expect(fiveHour).toHaveText(expect.stringContaining("36%"));
    await settings.click();
    await $("h4=Dashboard Auto-refresh").waitForDisplayed();
    await expect($("h4=Live quota from Codex logs")).not.toExist();
  }).timeout(180_000);
});
