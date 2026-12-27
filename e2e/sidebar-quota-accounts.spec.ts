import { $, browser, expect } from "@wdio/globals";
import { readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import type { AccountList, LoginTask } from "../src/lib/codex-accounts";
import type { TrayPopoverData } from "../src/lib/tray-popover";
import { accountCredentials } from "./fixtures/codex-accounts";

function invoke<T>(command: string, args: Record<string, unknown> = {}) {
  return browser.execute((name, values) => {
    const runtime = (window as unknown as { __TAURI_INTERNALS__: { invoke: <R>(command: string, args: Record<string, unknown>) => Promise<R> } }).__TAURI_INTERNALS__;
    return runtime.invoke<T>(name, values);
  }, command, args);
}

async function control(values: Record<string, unknown> = {}) {
  const result = await fetch(`${process.env.CODEX_USAGE_ACCOUNTS_TEST_URL}/control`, { method: "POST", body: JSON.stringify(values) });
  return await result.json() as Record<string, number>;
}

type HeldStatus = Window & { releaseQuotaStatus?: () => void };

async function holdNextStatus() {
  await browser.execute(() => {
    const runtime = (window as unknown as { __TAURI_INTERNALS__: { convertFileSrc: (path: string, protocol: string) => string } }).__TAURI_INTERNALS__;
    const statusUrl = runtime.convertFileSrc("fetch_codex_account_status", "ipc");
    const realFetch = window.fetch;
    // Let the native call finish, then hold its reply while newer credentials and quotas arrive.
    window.fetch = async (input, options) => {
      if (String(input) !== statusUrl) return realFetch(input, options);
      window.fetch = realFetch;
      const response = await realFetch(input, options);
      return new Promise((resolve) => { (window as HeldStatus).releaseQuotaStatus = () => {
        resolve(response);
        delete (window as HeldStatus).releaseQuotaStatus;
      }; });
    };
  });
}

const waitForHeldStatus = () => browser.waitUntil(() => browser.execute(() => !!(window as HeldStatus).releaseQuotaStatus));
const releaseStatus = () => browser.execute(() => (window as HeldStatus).releaseQuotaStatus?.());

async function login(accountId: string | null) {
  const task = await invoke<LoginTask>("start_codex_account_login", { deviceAuth: false, accountId });
  await browser.waitUntil(async () => {
    const result = await invoke<LoginTask>("get_codex_account_login", { taskId: task.id });
    if (result.state === "completed") return true;
    if (result.state !== "running") throw new Error(`Fixture login ${result.state} (${result.error})`);
    return false;
  });
}

describe("sidebar quota accounts", () => {
  const run = process.env.CODEX_USAGE_ACCOUNTS_TEST_URL ? it : it.skip;

  run("pages through account quotas without switching Codex sign-in", async () => {
    const aliceUsage = "alice:/backend-api/wham/usage";
    await browser.waitUntil(async () => {
      const { accounts } = await invoke<AccountList>("list_codex_accounts");
      return !!accounts.find(({ id }) => id === "alice")?.status?.updatedAt.limits;
    });
    expect((await control())[aliceUsage]).toBe(1);

    await browser.execute(() => {
      localStorage.setItem("language", "en");
      localStorage.setItem("sidebar_width", "160");
      localStorage.setItem("sidebar_collapsed", "false");
      localStorage.removeItem("tray_menu_show");
    });
    await browser.refresh();
    const sidebar = $(".sidebar-limits");
    const identity = sidebar.$("[aria-live=polite]");
    const previous = sidebar.$('button[aria-label="Previous quota account"]');
    const next = sidebar.$('button[aria-label="Next quota account"]');
    const refresh = sidebar.$('button[aria-label="Check limits"]');
    const picker = sidebar.$('button[aria-label^="View account quota"]');
    const switchButton = sidebar.$('button[aria-label="Switch Codex sign-in"]');
    const activate = sidebar.$('button[aria-label="Start limit window"]');
    const fiveHour = sidebar.$('[data-testid="limit-row-5-hour"]');
    const weekly = sidebar.$('[data-testid="limit-row-weekly"]');
    const monthly = sidebar.$('[data-testid="limit-row-monthly"]');
    const assertTrayQuota = async (user: string, remaining: number) => {
      await browser.waitUntil(async () => {
        const tray = await invoke<TrayPopoverData | null>("get_tray_popover");
        return tray?.account === `${user}@example.test`
          && tray.quotas.find(({ kind }) => kind === "5h")?.remainingPercent === remaining;
      }, { timeoutMsg: `Expected the tray to show ${remaining}% for ${user}` });
    };
    const assertAccount = async (user: string) => {
      await expect(identity.$(`span[title="${user}@example.test"]`)).toBeDisplayed();
    };
    const assertSwitchRow = async (user: string, current = false) => {
      const name = `${user}@example.test`;
      const row = await browser.execute((element, name) => {
        const header = element.parentElement!;
        const controls = header.querySelectorAll(`span[title="${name}"], button:not([aria-haspopup])`);
        const centers = Array.from(controls, (control) => {
          const rect = control.getBoundingClientRect();
          return rect.top + rect.height / 2;
        });
        return { text: header.textContent, controls: centers.length, offset: Math.max(...centers) - Math.min(...centers) };
      }, await identity, name);
      expect(row.controls).toBe(3);
      expect(row.offset).toBeLessThan(1);
      expect(row.text).toBe(current ? `${name}Current` : name);
    };
    const authPath = join(process.env.CODEX_HOME!, "auth.json");
    const configPath = join(process.env.CODEX_HOME!, "config.toml");
    const auth = readFileSync(authPath, "utf8");
    const config = readFileSync(configPath, "utf8");

    try {
      await next.waitForDisplayed({ timeout: 90_000 });
      await assertAccount("alice");
      await assertSwitchRow("alice", true);
      await expect(switchButton).not.toExist();
      await expect(identity).toHaveText(expect.stringContaining("Current"));
      await expect(fiveHour).toHaveText(expect.stringContaining("80%"));
      await assertTrayQuota("alice", 80);
      await expect(activate).toBeDisplayed();
      await expect($(".accounts-page")).not.toExist();

      await refresh.waitForEnabled();
      const initialAliceRequests = (await control())[aliceUsage];
      await $('[data-testid="accounts-nav-tab"]').click();
      const alice = $('[data-account-id="alice"]');
      const aliceMeter = alice.$('[role="meter"][aria-label="5-hour quota"]');
      const aliceRefresh = alice.$('button[aria-label="Refresh"]');
      await expect(aliceMeter).toHaveAttribute("aria-valuenow", "80");
      expect((await control())[aliceUsage]).toBe(initialAliceRequests);

      await control({ aliceUsedPercent: 35, holdAliceUsage: true });
      await refresh.click();
      await browser.waitUntil(async () => (await control())[aliceUsage] === initialAliceRequests + 1);
      await aliceRefresh.click();
      await expect(aliceRefresh).toBeDisabled();
      await control({ holdAliceUsage: false });
      await expect(fiveHour).toHaveText(expect.stringContaining("65%"));
      await assertTrayQuota("alice", 65);
      await expect(aliceMeter).toHaveAttribute("aria-valuenow", "65");
      expect((await control())[aliceUsage]).toBe(initialAliceRequests + 1);

      await control({ aliceUsedPercent: 20 });
      await aliceRefresh.click();
      await expect(aliceMeter).toHaveAttribute("aria-valuenow", "80");
      await expect(fiveHour).toHaveText(expect.stringContaining("80%"));
      await assertTrayQuota("alice", 80);
      expect((await control())[aliceUsage]).toBe(initialAliceRequests + 2);
      await $('[data-testid="dashboard-nav-tab"]').click();

      await previous.click();
      await assertAccount("archive");
      await expect(sidebar.$('button[aria-label="Sign in again"]')).toBeDisplayed();
      await expect(switchButton).not.toExist();
      await sidebar.$('button[aria-label="Sign in again"]').click();
      const loginDialog = $('[role="dialog"][aria-labelledby="account-add-title"]');
      await expect(loginDialog).toHaveText(expect.stringContaining("Sign in again"));
      await loginDialog.$('button[aria-label="Close"]').click();
      await $('[data-testid="dashboard-nav-tab"]').click();
      await expect(fiveHour).toHaveText(expect.stringContaining("62%"));
      await next.click();
      await assertAccount("alice");
      // The embedded driver omits the pointerdown event used by Radix.
      await picker.execute((button) => button.focus());
      await browser.keys("Enter");
      const menu = $('[role="menu"]');
      await menu.waitForDisplayed();
      await expect(menu).toHaveText(expect.stringContaining("Monthly quota 85%"));
      const bobOption = $('//*[@role="menuitem" and contains(., "bob@example.test")]');
      await expect(bobOption).toHaveText(expect.stringContaining("5-hour quota 25%"));
      await expect(bobOption).toHaveText(expect.stringContaining("Weekly quota 60%"));
      await bobOption.click();
      await assertAccount("bob");
      await expect(switchButton).toBeEnabled();
      const row = await browser.execute((query, change) => {
        const a = query.getBoundingClientRect();
        const b = change.getBoundingClientRect();
        return a.top === b.top && a.right <= b.left && b.right <= change.closest("section")!.getBoundingClientRect().right;
      }, await refresh, await switchButton);
      expect(row).toBe(true);
      expect(readFileSync(authPath, "utf8")).toBe(auth);
      await expect(fiveHour).toHaveText(expect.stringContaining("25%"));
      await expect(weekly).toHaveText(expect.stringContaining("60%"));
      await assertTrayQuota("alice", 80);
      await expect(activate).not.toExist();

      await $('button[aria-label="Collapse sidebar"]').click();
      await next.execute((button) => button.focus());
      await browser.keys("ArrowRight");
      await assertAccount("free");
      await assertSwitchRow("free");
      await expect(monthly).toHaveText(expect.stringContaining("85%"));
      expect(await sidebar.execute((element) => element.scrollWidth <= element.clientWidth)).toBe(true);
      await previous.click();
      await assertAccount("bob");
      await $('button[aria-label="Expand sidebar"]').click();

      const before = await control();
      await holdNextStatus();
      await refresh.click();
      await waitForHeldStatus();
      await expect(refresh).toBeDisabled();
      const after = await control();
      const bobUsage = "bob:/backend-api/wham/usage";
      expect(after[bobUsage]).toBe(before[bobUsage] + 1);
      for (const user of ["alice", "free", "archive"]) {
        const usage = `${user}:/backend-api/wham/usage`;
        expect(after[usage]).toBe(before[usage]);
      }

      await control({ bobUsedPercent: 45 });
      writeFileSync(process.env.CODEX_USAGE_ACCOUNTS_LOGIN_AUTH!, JSON.stringify(accountCredentials("bob")));
      await login("bob");
      await expect(fiveHour).toHaveText(expect.stringContaining("55%"));
      await expect(refresh).toBeEnabled();

      await $('[data-testid="accounts-nav-tab"]').click();
      const refreshAll = $(".accounts-page").$("button=Refresh all");
      await expect(refreshAll).toBeDisabled();
      await releaseStatus();
      await expect(refreshAll).toBeEnabled();
      await expect(fiveHour).toHaveText(expect.stringContaining("55%"));
      await $('[data-testid="dashboard-nav-tab"]').click();
      // A newer failed check still uses Bob's last successful limit after the old reply.
      await control({ limitRateLimited: true });
      await refresh.click();
      const warning = sidebar.$('button[aria-label="Update failed"]');
      await expect(warning).toBeDisplayed();
      await warning.click();
      await expect($('[role="dialog"][aria-label="Update failed"]')).toHaveText(expect.stringContaining("Last success:"));
      await browser.keys("Escape");
      await expect(fiveHour).toHaveText(expect.stringContaining("55%"));
      await assertTrayQuota("alice", 80);

      writeFileSync(process.env.CODEX_USAGE_ACCOUNTS_LOGIN_AUTH!, JSON.stringify(accountCredentials("charlie")));
      await login(null);
      await assertAccount("bob");
      expect((await control())["charlie:/backend-api/wham/usage"]).toBeUndefined();
      await next.click();
      await assertAccount("free");
      await next.click();
      await assertAccount("archive");
      await holdNextStatus();
      await next.click();
      await assertAccount("charlie");
      await waitForHeldStatus();
      await expect(sidebar).toHaveText(expect.stringContaining("Loading"));
      await releaseStatus();
      await expect(fiveHour).toHaveText(expect.stringContaining("25%"));

      const charlie = (await invoke<AccountList>("list_codex_accounts")).accounts.find((account) => account.email === "charlie@example.test")!;
      await invoke("remove_codex_account", { accountId: charlie.id });
      await assertAccount("alice");
      for (const id of ["alice", "bob", "free", "archive"]) await invoke("remove_codex_account", { accountId: id });
      await expect(picker).not.toExist();
      await expect(previous).not.toExist();
      await expect(next).not.toExist();
      await expect(identity).toHaveText(expect.stringContaining("alice@example.test"));
      await expect(identity.$('[title="Current"]')).toBeDisplayed();
      await expect(fiveHour).toHaveText(expect.stringContaining("80%"));
      expect(readFileSync(authPath, "utf8")).toBe(auth);
      expect(readFileSync(configPath, "utf8")).toBe(config);
    } finally {
      await control({ holdAliceUsage: false });
      await releaseStatus();
    }
  }).timeout(120_000);

  run("switches the previewed account from the sidebar and updates the tray", async () => {
    await browser.execute(() => {
      localStorage.setItem("language", "zh");
      localStorage.setItem("sidebar_width", "160");
      localStorage.setItem("sidebar_collapsed", "false");
      localStorage.removeItem("accounts_hide_restart_reminder:v1");
    });
    await browser.refresh();
    const sidebar = $(".sidebar-limits");
    await sidebar.$('span[title="alice@example.test"]').waitForDisplayed();
    writeFileSync(process.env.CODEX_USAGE_ACCOUNTS_LOGIN_AUTH!, JSON.stringify(accountCredentials("dave")));
    await login(null);
    const picker = sidebar.$('button[aria-label^="查看账号额度"]');
    await picker.waitForDisplayed();
    await picker.execute((button) => button.focus());
    await browser.keys("Enter");
    await $('[role="menu"]').waitForDisplayed();
    await $('//*[@role="menuitem" and contains(., "dave@example.test")]').click();
    const change = sidebar.$('button[aria-label="切换到此账号"]');
    await change.waitForEnabled();
    await expect(change).toHaveText("切换");
    await expect(sidebar.$('button[aria-label="查询限额"]')).toBeDisplayed();
    const authPath = join(process.env.CODEX_HOME!, "auth.json");
    expect(JSON.parse(readFileSync(authPath, "utf8"))).toEqual(accountCredentials("alice"));
    await change.click();
    await $('dialog[aria-labelledby="account-restart-title"]').$("button=我知道了").click();
    await expect(change).not.toExist();
    await expect(sidebar.$('[title="当前"]')).toBeDisplayed();
    await expect(sidebar.$('span[title="dave@example.test"]')).toBeDisplayed();
    expect(JSON.parse(readFileSync(authPath, "utf8"))).toEqual(accountCredentials("dave"));
    await browser.waitUntil(async () => (await invoke<TrayPopoverData | null>("get_tray_popover"))?.account === "dave@example.test");
  }).timeout(90_000);
});
