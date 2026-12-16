import { $, browser, expect } from "@wdio/globals";
import { mkdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";

describe("Date range picker", () => {
  const run = process.env.CODEX_USAGE_REFRESH_E2E === "1" ? it : it.skip;

  run("opens the presets without locking the page, even with many project charts", async () => {
    const sessions = join(process.env.CODEX_HOME!, "sessions");
    mkdirSync(sessions, { recursive: true });
    const days = Array.from({ length: 180 }, (_, index) => {
      const date = new Date();
      date.setDate(date.getDate() - 179 + index);
      return {
        timestamp: date.toISOString(),
        type: "event_msg",
        payload: {
          type: "token_count",
          info: { last_token_usage: { input_tokens: 100 + index, output_tokens: 10, total_tokens: 110 + index } },
        },
      };
    });
    for (let index = 0; index < 50; index++) {
      const cwd = `/range-test-${index}`;
      const entries = [
        { timestamp: days[0].timestamp, type: "session_meta", payload: { cwd } },
        { timestamp: days[0].timestamp, type: "turn_context", payload: { model: "gpt-5", cwd } },
        ...days,
      ];
      writeFileSync(join(sessions, `range-${index}.jsonl`), entries.map(entry => JSON.stringify(entry)).join("\n") + "\n");
    }
    await browser.tauri.execute(({ core }) => core.invoke("scan_usage"));
    await browser.execute(() => localStorage.setItem("language", "en"));
    await browser.refresh();
    await $("button=Rescan local logs").waitForEnabled({ timeout: 60_000 });
    const rangeButton = 'button[aria-label="Select time range"]';
    await $(rangeButton).execute(button => button.focus());
    await browser.keys("Enter");
    await $('[role="menu"]').$('div=Last 180 Days').click();
    await expect($(rangeButton)).toHaveText("Last 180 Days");

    for (const page of ["dashboard", "models", "daily", "projects"]) {
      await $(`[data-testid="${page}-nav-tab"]`).click();
      const trigger = $(rangeButton);
      await trigger.waitForDisplayed({ timeout: 30_000 });
      if (page === "projects") {
        await $('tbody tr:last-child [data-project-trend] svg.recharts-surface').waitForExist({ timeout: 30_000 });
      }
      await expect(trigger).toHaveAttribute("aria-expanded", "false");
      // The embedded driver's click omits the pointerdown used by Radix.
      const result = await trigger.execute(async (button) => {
        const start = performance.now();
        button.dispatchEvent(new PointerEvent("pointerdown", { bubbles: true, cancelable: true, pointerType: "mouse" }));
        do {
          await new Promise(requestAnimationFrame);
          if (performance.now() - start > 5000) throw new Error("Range menu did not appear");
        } while (!document.querySelector('[role="menuitemradio"]')?.getClientRects().length);
        await new Promise(requestAnimationFrame);
        return {
          ms: Math.round(performance.now() - start),
          locked: document.body.style.pointerEvents === "none" || document.body.hasAttribute("data-scroll-locked"),
        };
      }) as { ms: number; locked: boolean };
      console.log(`[range menu] ${page}: ${result.ms}ms`);
      await expect($('[role="menu"] [role="menuitemradio"][aria-checked="true"]')).toHaveText("Last 180 Days");
      expect(result.locked).toBe(false);
      expect(result.ms).toBeLessThan(500);
      await browser.keys("Escape");
      await expect(trigger).toBeFocused();
    }
  }).timeout(150_000);
});
