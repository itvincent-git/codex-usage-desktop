import { $, browser, expect } from "@wdio/globals";
import { readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";

describe("Codex administrator requirements", () => {
  const run = process.env.CODEX_USAGE_ACCOUNTS_TEST_URL ? it : it.skip;

  run("loads quota with model defaults and explains unsupported settings on refresh", async () => {
    const path = join(process.env.CODEX_HOME!, "requirements.toml");
    const defaults = readFileSync(path, "utf8");
    await browser.execute(() => {
      localStorage.setItem("language", "en");
      localStorage.setItem("sidebar_collapsed", "false");
    });
    await browser.refresh();
    const sidebar = $(".sidebar-limits");
    const refresh = sidebar.$('button[aria-label="Check limits"]');
    const quota = sidebar.$('[data-testid="limit-row-5-hour"]');
    const warning = sidebar.$('button[aria-label="Update failed"]');
    await refresh.waitForEnabled({ timeout: 90_000 });
    await expect(quota).toHaveText(expect.stringContaining("80%"));
    try {
      writeFileSync(path, 'gateway = "private-fixture-value"');
      await refresh.click();
      await warning.waitForDisplayed();
      await warning.click();
      const details = $('[role="dialog"][aria-label="Update failed"]');
      await expect(details).toHaveText(expect.stringContaining("Codex administrator settings"));
      await expect(details).not.toHaveText(expect.stringContaining("private-fixture-value"));
      await browser.keys("Escape");
      await details.waitForDisplayed({ reverse: true });
    } finally {
      writeFileSync(path, defaults);
    }
    await refresh.click();
    await refresh.waitForEnabled();
    await expect(warning).not.toExist();
    await expect(quota).toHaveText(expect.stringContaining("80%"));
  });
});
