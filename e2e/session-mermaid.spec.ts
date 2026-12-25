import { $, browser, expect } from "@wdio/globals";
import { mkdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";

describe("session diagrams", () => {
  const run = process.env.CODEX_USAGE_TEST_OPEN_FILE ? it : it.skip;

  run("renders Mermaid, preserves invalid code and switches to source and back", async () => {
    const home = process.env.CODEX_HOME!;
    const timestamp = new Date().toISOString();
    const sessions = join(home, "sessions", ...timestamp.slice(0, 10).split("-"));
    mkdirSync(sessions, { recursive: true });
    const id = "01977e3d-d9f6-72b7-93cf-f3f2f83c3978";
    const prompt = "Show a flowchart";
    const text = [
      "```mermaid\nflowchart TD\nA[开始] --> B[结束]\n```",
      "```mermaid\nflowchart TD\nA[broken\n```",
    ].join("\n\n");
    const entries = [
      { type: "session_meta", payload: { id, cwd: home } },
      { type: "turn_context", payload: { turn_id: "diagram", model: "gpt-5" } },
      { type: "event_msg", payload: { type: "task_started", turn_id: "diagram" } },
      { type: "response_item", payload: { type: "message", role: "user", content: [{ type: "input_text", text: prompt }] } },
      { type: "response_item", payload: { type: "message", role: "assistant", content: [{ type: "output_text", text }] } },
      { type: "event_msg", payload: { type: "token_count", info: { total_token_usage: { input_tokens: 100, output_tokens: 10, total_tokens: 110 } } } },
    ];
    writeFileSync(join(sessions, `rollout-${timestamp.slice(0, 19).replaceAll(":", "-")}-${id}.jsonl`),
      entries.map((entry) => JSON.stringify({ timestamp, ...entry })).join("\n"));

    await browser.execute(async () => {
      localStorage.setItem("language", "en");
      const runtime = (window as unknown as { __TAURI_INTERNALS__: { invoke: (command: string) => Promise<unknown> } }).__TAURI_INTERNALS__;
      await runtime.invoke("scan_usage");
    });
    await browser.refresh();
    const tab = $('[data-testid="sessions-nav-tab"]');
    await tab.waitForDisplayed({ timeout: 90_000 });
    await tab.click();
    const card = $(`[data-testid="session-card"]:has(h3[title="${prompt}"])`);
    await card.waitForDisplayed();
    await card.click();

    const dialog = $('[aria-labelledby="session-detail-title"]');
    const message = dialog.$('article[data-navigation-role="assistant"]');
    const diagram = message.$(".session-markdown img");
    await diagram.waitForDisplayed();
    await browser.waitUntil(() => diagram.execute((img) => img instanceof HTMLImageElement && img.naturalWidth > 0));
    await expect(message.$("pre code")).toHaveText(expect.stringContaining("A[broken"));

    const original = await diagram.getAttribute("src");
    const theme = await browser.execute(() => matchMedia("(prefers-color-scheme: dark)").matches ? "light" : "dark");
    try {
      await browser.tauri.execute(({ core }, value) => core.invoke("plugin:window|set_theme", { label: "main", value }), theme);
      await browser.waitUntil(async () => (await diagram.getAttribute("src")) !== original);
      await expect(diagram).toBeDisplayed();
    } finally {
      await browser.tauri.execute(({ core }) => core.invoke("plugin:window|set_theme", { label: "main", value: null }));
    }

    await message.$("button=Show raw Markdown").click();
    await expect(diagram).not.toExist();
    await expect(message.$("pre")).toHaveText(text);
    await message.$("button=Show rendered Markdown").click();
    await message.$(".session-markdown img").waitForDisplayed();
  }).timeout(150_000);
});
