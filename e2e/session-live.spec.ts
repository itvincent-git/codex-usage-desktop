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
    await detail.$("button=Raw JSONL").click();
    await expect(detail).toHaveText(expect.stringContaining("Reply without quota"));
    await detail.$("button=Timeline").click();
    await browser.tauri.execute(({ core }) => core.invoke("plugin:window|hide", { label: "main" }));
    await browser.waitUntil(async () => !(await browser.tauri.execute(({ core }) => core.invoke("plugin:window|is_visible", { label: "main" }))));
    await browser.execute(async () => {
      const { event } = (window as unknown as { __TAURI__: typeof import("@tauri-apps/api") }).__TAURI__;
      await event.once("session-logs-changed", () => { document.body.dataset.hiddenLogChanged = "true"; });
    });
    appendFileSync(path, turn("three", "While hidden"));
    await browser.waitUntil(() => browser.execute(() => document.body.dataset.hiddenLogChanged === "true"));
    const hidden = await browser.tauri.execute(({ core }) => core.invoke("refresh_changed_sessions"));
    expect(hidden).toEqual({ updated: [], removed: [] });
    await browser.tauri.execute(({ core }) => core.invoke("tray_popover_action", { action: "leftClick" }));
    await expect(detail).toHaveText(expect.stringContaining("While hidden"), { wait: 8000 });
    await $("button=Back to list").click();
    await expect(card.$('[data-testid="session-turn-count"]')).toHaveText("3 turns");
    await expect(card.$('[data-testid="token-total"]')).toHaveText("330");
    appendFileSync(path, turn("four", "While tab inactive"));
    await expect(card.$('[data-testid="session-turn-count"]')).toHaveText("4 turns", { wait: 8000 });
    await card.click();
    await expect(detail).toHaveText(expect.stringContaining("While tab inactive"), { wait: 8000 });
  }).timeout(120_000);
});
