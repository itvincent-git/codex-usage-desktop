import { $, browser, expect } from "@wdio/globals";
import { copyFileSync, existsSync, mkdirSync, readFileSync, realpathSync, symlinkSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { pathToFileURL } from "node:url";

describe("session file links", () => {
  const run = process.env.CODEX_USAGE_TEST_OPEN_FILE ? it : it.skip;

  run("previews images, opens supported files and reveals other session links", async () => {
    const home = process.env.CODEX_HOME!;
    const opened = process.env.CODEX_USAGE_TEST_OPEN_FILE!;
    const cwd = join(home, "My project");
    const screenshot = join(home, "staff view.png");
    const video = join(home, "Codex-Usage-Desktop-30s-EN.mp4");
    const archive = join(cwd, "sample.ZIP");
    const revealOnly = ["run.command", "unknown.xyz", "README", "Demo.app"];
    const manual = join(cwd, "docs", "ads.md");
    mkdirSync(join(cwd, "docs"), { recursive: true });
    mkdirSync(join(cwd, "work"));
    copyFileSync("src-tauri/icons/icon.png", join(cwd, "work", "audit_C-view.png"));
    writeFileSync(screenshot, "");
    writeFileSync(video, "");
    writeFileSync(archive, "");
    for (const name of revealOnly) {
      if (name.endsWith(".app")) mkdirSync(join(cwd, name));
      else writeFileSync(join(cwd, name), "");
    }
    if (process.platform !== "win32") {
      symlinkSync("run.command", join(cwd, "alias.zip"));
      revealOnly.push("alias.zip");
    }
    writeFileSync(manual, "# Ads");

    const timestamp = new Date().toISOString();
    const sessions = join(home, "sessions", ...timestamp.slice(0, 10).split("-"));
    mkdirSync(sessions, { recursive: true });
    const id = "01977e3d-d9f6-72b7-93cf-f3f2f83c3977";
    const prompt = "Show the ads manual";
    const text = `[Screenshot](<${screenshot.replaceAll("\\", "/")}>) · [Manual](docs/ads.md) · [Expired](gone.png)

[播放 MP4（17 MB）](<${video.replaceAll("\\", "/")}>)

[Archive](sample.ZIP) · ${revealOnly.map((name) => `[${name}](${name})`).join(" · ")}

![镜头01审核预览](./work/audit_C-view.png)`;
    const entries = [
      { type: "session_meta", payload: { id, cwd } },
      { type: "turn_context", payload: { turn_id: "links", model: "gpt-5" } },
      { type: "event_msg", payload: { type: "task_started", turn_id: "links" } },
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
    const preview = dialog.$('img[alt="镜头01审核预览"]');
    await preview.waitForExist();
    await browser.waitUntil(() => preview.execute((img) => img instanceof HTMLImageElement && img.complete && img.naturalWidth > 0));
    await expect(preview).toBeDisplayed();
    expect(existsSync(opened)).toBe(false);
    for (const [label, file] of [["Screenshot", screenshot], ["Manual", manual], ["播放 MP4（17 MB）", video], ["Archive", archive]]) {
      const link = dialog.$(`a=${label}`);
      await link.waitForDisplayed();
      await expect(link).toHaveAttribute("href", pathToFileURL(file).href);
      await link.click();
      await browser.waitUntil(() => existsSync(opened) && readFileSync(opened, "utf8").replace(/^\\\\\?\\/, "") === realpathSync(file));
    }
    const revealed = opened + ".revealed";
    expect(existsSync(revealed)).toBe(false);
    for (const name of revealOnly) {
      await dialog.$(`a=${name}`).click();
      await browser.waitUntil(() => existsSync(revealed) && readFileSync(revealed, "utf8") === realpathSync(join(cwd, name)));
    }
    await dialog.$("a=Expired").click();
    await expect(dialog.$('[role="alert"]')).toHaveText(expect.stringContaining("gone.png"));
  }).timeout(150_000);
});
