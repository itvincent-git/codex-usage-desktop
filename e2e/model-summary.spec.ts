import { $, browser, expect } from "@wdio/globals";
import { mkdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";

describe("model summary layout", () => {
  const run = process.env.CODEX_USAGE_REFRESH_E2E === "1" ? it : it.skip;
  const modelSamples = [
    { model: "gpt-5", input: 190_000_000, cached: 95_000_000, rate: "50.0%" },
    { model: "gpt-5.1", input: 190_000_000, cached: 0, rate: "0.0%" },
    { model: "gpt-5.2", input: 190_000_000, cached: 190_000_000, rate: "100.0%" },
    { model: "gpt-5.3-codex", input: 190_000_000, cached: 180_000_000, rate: "94.7%" },
    { model: "custom-model-with-a-long-name-and-unavailable-pricing", input: 0, cached: 0, rate: "0.0%" },
  ];
  let previousPreferences: Record<string, string | null>;

  before(async () => {
    if (process.env.CODEX_USAGE_REFRESH_E2E !== "1") return;
    const sessions = join(process.env.CODEX_HOME!, "sessions");
    mkdirSync(sessions, { recursive: true });
    const today = new Date();
    today.setHours(10, 0, 0, 0);
    const totalTokens = 193_700_000;
    for (const { model, input, cached } of modelSamples) {
      const date = new Date(today);
      if (model === "gpt-5.2") date.setDate(date.getDate() - 1);
      const timestamp = date.toISOString();
      const quota = (fiveHour: number, weekly: number) => ({
        primary: { window_minutes: 300, used_percent: fiveHour },
        secondary: { window_minutes: 10080, used_percent: weekly },
      });
      // Today's sessions observe the same quota window.
      const readings = model === "gpt-5.2" ? quota(80, 8) : quota(60, 6);
      const entries = [
        { type: "session_meta", payload: { cwd: "/model-summary" } },
        { type: "turn_context", payload: { model } },
        { type: "event_msg", payload: { type: "token_count", rate_limits: quota(0, 0) } },
        { timestamp: new Date(date.getTime() + 60_000).toISOString(), type: "event_msg", payload: { type: "token_count", rate_limits: readings, info: { last_token_usage: { input_tokens: input, cached_input_tokens: cached, output_tokens: totalTokens - input, total_tokens: totalTokens } } } },
      ];
      writeFileSync(join(sessions, `${model}.jsonl`), entries.map((entry) => JSON.stringify({ timestamp, ...entry })).join("\n"));
    }
    previousPreferences = await browser.execute(async () => {
      const keys = ["language", "sidebar_width", "sidebar_collapsed"];
      const previous = Object.fromEntries(keys.map((key) => [key, localStorage.getItem(key)]));
      localStorage.setItem("language", "en");
      localStorage.setItem("sidebar_width", "360");
      localStorage.setItem("sidebar_collapsed", "false");
      const runtime = (window as unknown as { __TAURI_INTERNALS__: { invoke: (command: string) => Promise<unknown> } }).__TAURI_INTERNALS__;
      await runtime.invoke("scan_usage");
      return previous;
    });
    await browser.refresh();
    await $("button=Rescan local logs").waitForEnabled({ timeout: 90_000 });
    await $('[data-testid="models-nav-tab"]').click();
    await $('[data-testid="model-summary"]').waitForDisplayed();
  });

  after(async () => {
    if (!previousPreferences) return;
    await browser.execute((preferences) => {
      for (const [key, value] of Object.entries(preferences)) {
        if (value === null) localStorage.removeItem(key);
        else localStorage.setItem(key, value);
      }
    }, previousPreferences);
    await browser.setWindowSize(1440, 960);
    await browser.refresh();
  });

  run("counts overlapping readings once and updates both quota averages when the range changes", async () => {
    const summary = $('[data-testid="model-quota-summary"]');
    const expectQuota = async (values: string[]) => {
      for (const [index, value] of values.entries()) {
        await expect(summary.$$("dd")[index]).toHaveText(value);
      }
    };
    const selectRange = async (label: string) => {
      await $('button[aria-label="Select time range"]').execute((element) => element.focus());
      await browser.keys("Enter");
      await $('[role="menu"]').waitForDisplayed();
      await $('[role="menu"]').$(`div=${label}`).click();
    };
    await expectQuota(["≈140.0%", "≈4.7%", "≈14.0%", "≈0.5%"]);
    await selectRange("Last 1 Day");
    await expectQuota(["≈60.0%", "≈60.0%", "≈6.0%", "≈6.0%"]);
    await selectRange("Last 2 Days");
    await expectQuota(["≈140.0%", "≈70.0%", "≈14.0%", "≈7.0%"]);
    await selectRange("Last 30 Days");
    await expectQuota(["≈140.0%", "≈4.7%", "≈14.0%", "≈0.5%"]);
  });

  run("keeps all five metrics compact and readable with the widest sidebar", async () => {
    for (const language of ["en", "zh"]) {
      await browser.execute((language) => localStorage.setItem("language", language), language);
      await browser.refresh();
      await $('[data-testid="models-nav-tab"]').click();
      const summary = $('[data-testid="model-summary"]');
      await summary.waitForDisplayed();
      for (const width of [1100, 1440]) {
        await browser.setWindowSize(width, 960);
        const layout = await browser.execute(() => {
          const element = document.querySelector('[data-testid="model-summary"]')!;
          const values = Array.from(element.querySelectorAll("dd"));
          const quota = document.querySelector('[data-testid="model-quota-summary"]')!;
          return {
            count: values.length,
            quotaOverflow: [quota, ...quota.querySelectorAll("dl, dt, dd")].some((item) => item.scrollWidth > item.clientWidth),
            height: element.getBoundingClientRect().height,
            rows: new Set(values.map((value) => Math.round(value.getBoundingClientRect().bottom))).size,
            overflow: Array.from(element.querySelectorAll("dt, dd")).some((item) => item.scrollWidth > item.clientWidth || item.scrollHeight > item.clientHeight),
          };
        });
        expect(layout.count).toBe(5);
        expect(layout.quotaOverflow).toBe(false);
        expect(layout.height).toBeLessThanOrEqual(100);
        expect(layout.rows).toBe(1);
        expect(layout.overflow).toBe(false);
        await expect(summary.$("dd")).toHaveText("5");
        await expect(summary).toHaveText(expect.stringContaining("968.5M"));
        await browser.saveScreenshot(`/tmp/codex-model-summary-${language}-${width}.png`);
      }
    }
  });

  run("shows each model's cache hit rate without horizontal scrolling", async () => {
    for (const language of ["en", "zh"]) {
      await browser.execute((language) => localStorage.setItem("language", language), language);
      await browser.refresh();
      await $('[data-testid="models-nav-tab"]').click();
      const row = $("tr[data-model-row]");
      await row.waitForExist();
      const cacheLabel = language === "en" ? "Cache hit rate" : "缓存命中率";
      for (const { model, rate } of modelSamples) {
        await expect($(`tr[data-model-row="${model}"]`)).toHaveText(expect.stringContaining(`${cacheLabel} ${rate}`));
      }
      for (const width of [1100, 1440, 1920]) {
        await browser.setWindowSize(width, 960);
        await row.scrollIntoView({ block: "center" });
        const layout = await browser.execute(() => {
          const table = document.querySelector("tr[data-model-row]")!.closest("table")!;
          const wrapper = table.parentElement!;
          return {
            rows: table.querySelectorAll("tbody tr").length,
            prices: table.querySelectorAll("[data-price-tone]").length,
            wrapperOverflow: wrapper.scrollWidth > wrapper.clientWidth,
            cellOverflow: Array.from(table.querySelectorAll("th, td")).some((cell) => cell.scrollWidth > cell.clientWidth),
            pageOverflow: document.documentElement.scrollWidth > document.documentElement.clientWidth,
          };
        });
        expect(layout).toEqual({ rows: 5, prices: 20, wrapperOverflow: false, cellOverflow: false, pageOverflow: false });
        await browser.saveScreenshot(`/tmp/codex-model-comparison-${language}-${width}.png`);
      }
    }
  });
});
