import { $, browser, expect } from "@wdio/globals";
import { appendFileSync, mkdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";

describe("live session logs", () => {
  const run = process.env.CODEX_USAGE_REFRESH_E2E === "1" ? it : it.skip;

  run("shows new sessions and appended turns without quota records or a manual scan", async () => {
    await browser.execute(() => {
      localStorage.setItem("language", "en");
      localStorage.setItem("auto_refresh_interval_minutes", "60");
    });
    await browser.refresh();
    await $("button=Rescan local logs").waitForEnabled({ timeout: 90_000 });
    await $('[data-testid="sessions-nav-tab"]').click();
    const card = $('[data-testid="session-card"]:has(h3[title="Live session"])');
    await expect(card).not.toExist();

    const directory = join(process.env.CODEX_HOME!, "sessions");
    mkdirSync(directory, { recursive: true });
    const path = join(directory, "live.jsonl");
    const encode = (type: string, payload: object) => JSON.stringify({ timestamp: new Date().toISOString(), type, payload }) + "\n";
    const turn = (id: string, message: string) =>
      encode("event_msg", { type: "task_started", turn_id: id }) +
      encode("event_msg", { type: "user_message", message });
    writeFileSync(path, encode("session_meta", { cwd: "/live" }) +
      encode("turn_context", { model: "gpt-5", turn_id: "one" }) + turn("one", "Live session") +
      encode("event_msg", { type: "token_count", info: { last_token_usage: { input_tokens: 100, output_tokens: 10 } } }));
    await card.waitForDisplayed({ timeout: 8000 });
    await expect(card.$('[data-testid="session-turn-count"]')).toHaveText("1 turn");
    await expect(card.$('[data-testid="token-total"]')).toHaveText("110");
    await card.click();
    const detail = $('[aria-labelledby="session-detail-title"]');
    await detail.$('[aria-label="Session summary"]').waitForDisplayed();
    await expect(detail).not.toHaveText(expect.stringContaining("Live follow-up"));
    appendFileSync(path, turn("two", "Live follow-up"));
    await expect(detail).toHaveText(expect.stringContaining("Live follow-up"), { wait: 8000 });

    appendFileSync(path, encode("event_msg", { type: "agent_message", message: "Reply without quota" }) +
      encode("event_msg", { type: "token_count", info: { last_token_usage: { input_tokens: 200, output_tokens: 20 } } }));
    await expect(detail).toHaveText(expect.stringContaining("Reply without quota"), { wait: 8000 });
    await expect(detail).toHaveText(expect.stringContaining("Live follow-up"));
    await $("button=Back to list").click();
    await expect(card.$('[data-testid="session-turn-count"]')).toHaveText("2 turns");
    await expect(card.$('[data-testid="token-total"]')).toHaveText("330");
  }).timeout(120_000);
});
