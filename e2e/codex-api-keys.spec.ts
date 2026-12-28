import { $, browser, expect } from "@wdio/globals";
import { execFileSync } from "node:child_process";
import { readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import type { AccountList } from "../src/lib/codex-accounts";

async function accounts(): Promise<AccountList> {
  return browser.execute(async () => {
    const runtime = (window as unknown as { __TAURI_INTERNALS__: { invoke: <T>(command: string) => Promise<T> } }).__TAURI_INTERNALS__;
    return runtime.invoke<AccountList>("list_codex_accounts");
  });
}

describe("API Key accounts in the native app", () => {
  it("keeps profiles independent and only changes the default login after confirmation", async () => {
    await browser.execute(() => { localStorage.clear(); localStorage.setItem("language", "en"); });
    await browser.refresh();
    await $('[data-testid="accounts-nav-tab"]').waitForDisplayed({ timeout: 90_000 });
    await $('[data-testid="accounts-nav-tab"]').click();
    await $('[data-account-id="alice"]').waitForDisplayed();
    const home = process.env.CODEX_HOME!;
    const authPath = join(home, "auth.json");
    const configPath = join(home, "config.toml");
    const originalAuth = JSON.parse(readFileSync(authPath, "utf8"));
    const originalConfig = readFileSync(configPath, "utf8");
    for (const [name, key, url] of [
      ["Official API", "fixture-official-api-key", ""],
      ["Gateway API", "fixture-gateway-api-key", "http://localhost:12345/v1"],
    ]) {
      await $("button=Add account").click();
      const methods = $('[role="dialog"]');
      const chatgpt = methods.$('section[aria-labelledby="account-chatgpt-methods"]');
      await expect(chatgpt.$("button=Sign in with browser")).toBeDisplayed();
      await expect(chatgpt.$("button=Use device code")).toBeDisplayed();
      await expect(chatgpt.$("button=Add API Key")).not.toExist();
      await methods.$('section[aria-labelledby="account-api-method"]').$("button=Add API Key").click();
      const dialog = $('[role="dialog"]');
      const fields = dialog.$$("input");
      await expect(dialog.$("button=Save API Key")).toBeDisabled();
      await fields[0].setValue(name);
      await fields[1].setValue(key);
      await expect(fields[1]).toHaveAttribute("type", "password");
      if (url) {
        await fields[2].setValue(url);
        await fields[3].setValue("work");
      }
      await expect(dialog.$("button=Save API Key")).toBeEnabled();
      if (url) await browser.saveScreenshot("/tmp/codex-api-key-form.png");
      await dialog.$("button=Save API Key").click();
      await expect(dialog).not.toExist();
      const saved = (await accounts()).accounts.find((account) => account.email === name)!;
      expect(saved.authMode).toBe("apikey");
      expect(saved.current).toBe(false);
      expect(JSON.stringify(await accounts())).not.toContain(key);
      expect(JSON.parse(readFileSync(authPath, "utf8"))).toEqual(originalAuth);
      await browser.execute(() => {
        Object.defineProperty(navigator, "clipboard", { configurable: true, value: {
          writeText: async (text: string) => { document.body.dataset.copied = text; },
        } });
      });
      const card = $(`[data-account-id="${saved.id}"]`);
      await expect(card.$('[role="meter"]')).not.toExist();
      await expect(card.$('button[aria-label="Refresh"]')).not.toExist();
      await expect(card.$("button=Set as default")).toBeEnabled();
      await card.$("button=Copy CLI command").click();
      await expect(card.$("code")).toBeDisplayed();
      const command = await card.$("code").getText();
      if (url) expect(command).toBe("codex -p work");
      else expect(command).toMatch(/^codex -p api-[a-f0-9]{12}$/);
      expect(await browser.execute(() => document.body.dataset.copied)).toBe(command);
      const profilePath = join(home, command.slice(9) + ".config.toml");
      const profile = readFileSync(profilePath, "utf8");
      expect(profile).toContain(url || "https://api.openai.com/v1");
      expect(profile).toContain("--codex-api-key");
      expect(profile).toContain(saved.id);
      expect(profile).not.toContain(key);
      const binary = process.platform === "win32" ? "codex-usage-desktop.exe" : "codex-usage-desktop";
      expect(execFileSync(join("src-tauri", "target", "debug", binary),
        ["--codex-api-key", join(process.env.CODEX_USAGE_TEST_DATA_DIR!, "codex-accounts"), saved.id],
        { encoding: "utf8", timeout: 5000 })).toBe(key);
      if (url) {
        const moved = profile.replace(/^(command = .*)(codex-usage-desktop)/m, "$1previous/$2");
        expect(moved).not.toBe(profile);
        writeFileSync(profilePath, moved);
        await browser.execute(() => { delete document.body.dataset.copied; });
        await card.$("button=Copy CLI command").click();
        await expect($("body")).toHaveAttribute("data-copied", command);
        expect(readFileSync(profilePath, "utf8")).toBe(profile);

        // The embedded driver does not send the pointerdown event Radix needs.
        const more = card.$('button[aria-label="More"]');
        await more.execute((element) => element.focus());
        await browser.keys("Enter");
        await expect(more).toHaveAttribute("aria-expanded", "true");
        await $('//*[@role="menuitem" and normalize-space(.)="Edit profile name"]').click();
        await expect(dialog.$("input")).toHaveValue("work");
        await dialog.$("input").setValue("relay");
        await dialog.$("button=Save profile name").click();
        await expect(dialog).not.toExist();
        await expect(card.$("code")).not.toExist();
        await card.$("button=Copy CLI command").click();
        await expect(card.$("code")).toHaveText("codex -p relay");
        expect(readFileSync(join(home, "relay.config.toml"), "utf8")).toBe(profile);
        expect(readFileSync(join(home, "work.config.toml"), "utf8")).toBe(profile);
      }
      await expect($('[data-account-id="alice"]')).toHaveAttribute("aria-current", "true");
      await expect($('dialog[aria-labelledby="account-restart-title"]')).not.toExist();
      expect(JSON.parse(readFileSync(authPath, "utf8"))).toEqual(originalAuth);
      expect(readFileSync(configPath, "utf8")).toBe(originalConfig);

      const confirm = $('[role="alertdialog"]');
      const endpoint = url || "https://api.openai.com/v1";
      await card.$("button=Set as default").click();
      await expect(confirm).toHaveText(expect.stringContaining(endpoint));
      await expect(confirm).toHaveText(expect.stringContaining("/resume"));
      await confirm.$("button=Cancel").click();
      await expect(confirm).not.toExist();
      expect(JSON.parse(readFileSync(authPath, "utf8"))).toEqual(originalAuth);
      expect(readFileSync(configPath, "utf8")).toBe(originalConfig);

      await card.$("button=Set as default").click();
      await confirm.$("button=Set as default").click();
      await expect(card).toHaveAttribute("aria-current", "true");
      const restart = $('dialog[aria-labelledby="account-restart-title"]');
      await restart.$("button=Got it").click();
      await expect(card.$("button=Configured account")).toBeDisabled();
      await expect(card.$("button=Copy CLI command")).toBeEnabled();
      expect(JSON.parse(readFileSync(authPath, "utf8")).OPENAI_API_KEY).toBe(key);
      const config = readFileSync(configPath, "utf8");
      expect(config).toContain('model_provider = "openai"');
      expect(config).toContain(`openai_base_url = "${endpoint}"`);
      expect(config).not.toContain(key);
      const alice = $('[data-account-id="alice"]');
      await alice.$("button=Switch Codex sign-in").click();
      await expect(alice).toHaveAttribute("aria-current", "true");
      await restart.$("button=Got it").click();
      expect(JSON.parse(readFileSync(authPath, "utf8"))).toEqual(originalAuth);
      expect(readFileSync(configPath, "utf8")).toBe(originalConfig);
      expect(readFileSync(profilePath, "utf8")).toBe(profile);
    }
  });

  it("authenticates dev after re-adding the key without copying the command again", async () => {
    await browser.execute(() => { localStorage.setItem("language", "en"); });
    await browser.refresh();
    await $('[data-testid="accounts-nav-tab"]').waitForDisplayed({ timeout: 90_000 });
    await $('[data-testid="accounts-nav-tab"]').click();
    await $('[data-account-id="alice"]').waitForDisplayed();
    const path = join(process.env.CODEX_HOME!, "dev.config.toml");
    const addDev = async () => {
      await $("button=Add account").click();
      const dialog = $('[role="dialog"]');
      await dialog.$("button=Add API Key").click();
      const fields = dialog.$$("input");
      await fields[0].setValue("Dev");
      await fields[1].setValue("fixture-dev-key");
      await fields[3].setValue("dev");
      await dialog.$("button=Save API Key").click();
      await expect(dialog).not.toExist();
      const { id } = (await accounts()).accounts.find((account) => account.email === "Dev")!;
      return id;
    };
    const oldId = await addDev();
    const card = $(`[data-account-id="${oldId}"]`);
    await card.$("button=Copy CLI command").click();
    await expect(card.$("code")).toHaveText("codex -p dev");
    expect(readFileSync(path, "utf8")).toContain(oldId);
    const more = card.$('button[aria-label="More"]');
    await more.execute((element) => element.focus());
    await browser.keys("Enter");
    await expect(more).toHaveAttribute("aria-expanded", "true");
    await $('//*[@role="menuitem" and normalize-space(.)="Remove"]').click();
    await $('[role="alertdialog"]').$("button=Remove").click();
    await expect(card).not.toExist();
    const newId = await addDev();
    expect(newId).not.toBe(oldId);
    const profile = readFileSync(path, "utf8");
    expect(profile).not.toContain(oldId);
    expect(profile).toContain(newId);
    const command = JSON.parse(profile.match(/^command = (.*)$/m)![1]);
    const args = JSON.parse(profile.match(/^args = (.*)$/m)![1]);
    expect(execFileSync(command, args, { encoding: "utf8", timeout: 5000 })).toBe("fixture-dev-key");
  });

  it("clears an imported API endpoint without a configuration backup", async () => {
    const home = process.env.CODEX_HOME!;
    const authPath = join(home, "auth.json");
    const configPath = join(home, "config.toml");
    const originalAuth = JSON.parse(readFileSync(authPath, "utf8"));
    const originalConfig = readFileSync(configPath, "utf8");
    writeFileSync(authPath, JSON.stringify({ auth_mode: "apikey", OPENAI_API_KEY: "fixture-imported-key" }));
    writeFileSync(configPath, `model_provider='openai'\nopenai_base_url='https://gateway.example.test/v1'\n${originalConfig}`);
    await browser.refresh();
    await $('[data-testid="accounts-nav-tab"]').waitForDisplayed({ timeout: 90_000 });
    await $('[data-testid="accounts-nav-tab"]').click();
    const alice = $('[data-account-id="alice"]');
    await expect(alice).not.toHaveAttribute("aria-current", "true");
    await alice.$("button=Switch Codex sign-in").click();
    await expect(alice).toHaveAttribute("aria-current", "true");
    expect(JSON.parse(readFileSync(authPath, "utf8"))).toEqual(originalAuth);
    expect(readFileSync(configPath, "utf8")).toBe(originalConfig);
    await $('dialog[aria-labelledby="account-restart-title"]').$("button=Got it").click();
  });

  it("distinguishes ChatGPT sign-in and API Key setup in Chinese", async () => {
    await browser.execute(() => { localStorage.setItem("language", "zh"); });
    await browser.refresh();
    await $('[data-testid="accounts-nav-tab"]').waitForDisplayed({ timeout: 90_000 });
    await $('[data-testid="accounts-nav-tab"]').click();
    await $("button=添加账号").click();
    const dialog = $('[role="dialog"]');
    const chatgpt = dialog.$('section[aria-labelledby="account-chatgpt-methods"]');
    const apiKey = dialog.$('section[aria-labelledby="account-api-method"]');
    await expect(chatgpt.$("h3=ChatGPT 账号")).toBeDisplayed();
    await expect(chatgpt.$("button=在浏览器中登录")).toBeDisplayed();
    await expect(chatgpt.$("button=使用设备码登录").$("svg")).toHaveAttribute("class", expect.stringContaining("lucide-monitor-smartphone"));
    await expect(apiKey.$("h3=API Key")).toBeDisplayed();
    await expect(apiKey.$("button=添加 API Key").$("svg")).toHaveAttribute("class", expect.stringContaining("lucide-key-round"));
    await browser.saveScreenshot("/tmp/codex-add-account-methods-zh.png");
    await dialog.$('button[aria-label="关闭"]').click();
    await expect(dialog).not.toExist();
  });

});
