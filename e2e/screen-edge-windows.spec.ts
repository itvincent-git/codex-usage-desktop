import { edgeAccounts } from "./fixtures/screen-edge-accounts";
import { $, $$, browser, expect } from "@wdio/globals";
import { cleanupWdioSession, createTauriCapabilities, startWdioSession, withExecuteOptions } from "@wdio/tauri-service";
import { join } from "node:path";
import { availablePort } from "./fixtures/available-port";
import type { ScreenEdge, ScreenEdgeState } from "../src/lib/screen-edge";
import type { TrayPopoverData } from "../src/lib/tray-popover";

type Rect = [x: number, y: number, width: number, height: number];
type Point = { x: number; y: number };
type Action = { type: "inspect" } | ({ type: "move" | "hit" } & Point)
  | { type: "dragButton"; down: boolean } | { type: "animations"; enabled: boolean };
type Overlay = {
  id: string;
  label: string;
  work: Rect;
  frame: Rect;
  outline: Rect;
  capsule: Rect;
  card: Rect | null;
  animating: boolean;
  visible: boolean;
  focused: boolean;
  noActivate: boolean;
  topmost: boolean;
  hits: { inRegion: boolean; onWindow: boolean } | null;
};
type Inspection = { pid: number; state: ScreenEdgeState; dragging: boolean; animationsEnabled: boolean; overlays: Overlay[] };

const data: TrayPopoverData = {
  account: "screen-edge@example.com",
  workspace: "Windows E2E",
  membership: "plus",
  quotas: [
    { kind: "5h", label: "5-hour quota", remainingPercent: 72, usedText: "Used 28%", resetText: "Resets at 10:00" },
    { kind: "weekly", label: "Weekly quota", remainingPercent: 100, usedText: "Used 0%", resetText: "Resets Friday" },
  ],
  tokens: { value: "12.3K", exact: "12,345" },
  cost: "$0.12",
  labels: {
    remaining: "remaining", today: "Today’s usage", cost: "Estimated cost", unavailable: "Unavailable",
    showMain: "Show Main Window", enableScreenEdge: "Enable Screen Edge", quit: "Quit",
  },
};

async function inspect(action: Action = { type: "inspect" }, session = browser): Promise<Inspection> {
  return await session.tauri.execute(({ core }, action) => core.invoke("screen_edge_test", { action }), action) as Inspection;
}

async function overlay(): Promise<Overlay> {
  return (await inspect()).overlays[0]!;
}

function center([x, y, w, h]: Rect): Point {
  return { x: x + Math.floor(w / 2), y: y + Math.floor(h / 2) };
}

function touchesEdge(edge: ScreenEdge, [x, y, w, h]: Rect, [left, top, width, height]: Rect) {
  switch (edge) {
    case "left": return x === left;
    case "right": return x + w === left + width;
    case "top": return y === top;
    case "bottom": return y + h === top + height;
  }
}

async function traceMotion(label: string, pointer: Point, opening: boolean) {
  return browser.tauri.execute(async ({ core }, label, pointer, opening) => {
    const surface = document.querySelector(".screen-edge-surface");
    const card = document.querySelector(".screen-edge-card");
    const mark = document.querySelector(".screen-edge-mark");
    if (!surface || !card || !mark) throw new Error(`Screen Edge content is missing in ${location.href}`);
    const frames = [];
    await core.invoke("screen_edge_test", { action: { type: "move", ...pointer } });
    const deadline = performance.now() + 3_000;
    do {
      await new Promise(requestAnimationFrame);
      const result = await core.invoke("screen_edge_test", { action: { type: "inspect" } }) as Inspection;
      const overlay = result.overlays.find((window) => window.label === label)!;
      frames.push({
        overlay,
        path: getComputedStyle(surface).clipPath,
        cardOpacity: Number(getComputedStyle(card).opacity),
        markOpacity: Number(getComputedStyle(mark).opacity),
      });
      if (!overlay.animating && !!overlay.card === opening && frames.at(-1)!.cardOpacity === Number(opening)) break;
    } while (performance.now() < deadline);
    return frames;
  }, withExecuteOptions({ windowLabel: label }), label, pointer, opening);
}

async function choose(selector: string, label: string) {
  await $(selector).waitForEnabled();
  await $(selector).click();
  await $('[role="option"]').waitForDisplayed();
  for (const option of await $$('[role="option"]')) {
    if (await option.getText() === label) {
      await option.click();
      return;
    }
  }
  throw new Error(`Screen Edge option not found: ${label}`);
}

describe("Windows Screen Edge", () => {
  let originalAnimations: boolean | undefined;
  after(async () => {
    if (originalAnimations !== undefined) await inspect({ type: "animations", enabled: originalAnimations });
  });

  it("morphs one interactive surface and restores its position after relaunch", async function () {
    if (process.platform !== "win32" || process.env.CODEX_USAGE_SCREEN_EDGE_E2E !== "1") this.skip();
    const settings = $('button[aria-label="Settings"]');
    const intro = $('[aria-labelledby="screen-edge-intro-title"]');
    await intro.waitForDisplayed({ timeout: 60_000 });
    expect((await inspect()).overlays).toHaveLength(0);
    await intro.$("button=Try it").click();
    await intro.waitForExist({ reverse: true });
    await settings.click();
    const enabled = $("#screen-edge-enabled");
    await expect(enabled).toBeSelected();
    await browser.waitUntil(async () => (await overlay())?.visible === true);

    const initial = await inspect();
    originalAnimations = initial.animationsEnabled;
    expect((await inspect({ type: "animations", enabled: true })).animationsEnabled).toBe(true);
    const first = initial.overlays[0]!;
    const [left, top, width, height] = first.work;
    const away = { x: left + Math.floor(width / 2), y: top + Math.floor(height / 2) };
    await inspect({ type: "move", ...away });
    await browser.waitUntil(async () => (await overlay()).card === null);
    expect(first).toMatchObject({ noActivate: true, topmost: true, focused: false });
    for (const edge of ["left", "top", "bottom", "right"] as const) {
      await choose("#screen-edge-edge", edge[0]!.toUpperCase() + edge.slice(1));
      await browser.waitUntil(async () => {
        const { capsule, work, outline } = await overlay();
        return touchesEdge(edge, capsule, work) && outline.every((value, index) => value === capsule[index]);
      }, { timeoutMsg: `Collapsed window must sit on the ${edge} work-area edge` });
    }
    await choose("#screen-edge-display", "All displays");
    await browser.waitUntil(async () => {
      const { state, overlays } = await inspect();
      return state.settings.display.mode === "all" && overlays.length === state.displays.length;
    });
    await choose("#screen-edge-display", initial.state.displays.find(({ id }) => first.id === id)!.name);
    await browser.waitUntil(async () => (await inspect()).state.settings.display.mode === "display");

    const update = (popover: TrayPopoverData) => browser.tauri.execute(
      ({ core }, popover) => core.invoke("update_tray", { payload: { title: "Codex Usage", items: [], popover } }),
      popover,
    );
    await update(data);
    const label = (await overlay()).label;
    await browser.switchToWindow(label);
    await browser.waitUntil(() => browser.execute((account) =>
      !!document.querySelector(".screen-edge-mark")
      && !!document.querySelector('main[aria-label="Codex Usage"]')?.textContent?.includes(account), data.account!,
    ));
    await browser.waitUntil(async () => (await overlay()).card === null);
    const collapsed = await overlay();
    const pill = center(collapsed.capsule);
    const background = await inspect({ type: "hit", x: collapsed.capsule[0], y: collapsed.capsule[1] });
    expect(background.overlays[0]!.hits).toEqual({ inRegion: false, onWindow: false });
    const opening = await traceMotion(collapsed.label, pill, true);
    const opened = opening.at(-1)!;
    const open = opened.overlay;
    expect(opened).toMatchObject({ cardOpacity: 1, markOpacity: 0, overlay: { animating: false } });
    expect(opening.some(({ overlay, cardOpacity }) => overlay.animating && cardOpacity > 0 && cardOpacity < 1)).toBe(true);
    const intermediate = opening.filter(({ overlay }) =>
      overlay.outline[2] > collapsed.outline[2] && overlay.outline[2] < open.outline[2],
    );
    expect(new Set(intermediate.map(({ path }) => path)).size).toBeGreaterThan(2);
    expect(opened.path).toMatch(/^path\(/);
    for (const { overlay: frame } of opening) {
      expect(touchesEdge("right", frame.outline, frame.work)).toBe(true);
      expect(frame.frame).toEqual(open.frame);
    }
    expect(open.card![0] + open.card![2]).toBeLessThan(open.work[0] + open.work[2]);
    expect(open.focused).toBe(false);
    const shoulder = { x: left + width - 5, y: open.card![1] + 30 };
    expect((await inspect({ type: "hit", ...shoulder })).overlays[0]!.hits).toEqual({ inRegion: true, onWindow: true });
    const card = center(open.card!);
    await inspect({ type: "move", ...card });
    expect((await inspect({ type: "hit", ...card })).overlays[0]!.hits).toEqual({ inRegion: true, onWindow: true });
    const blank = { x: open.frame[0] + 1, y: open.frame[1] + 1 };
    expect((await inspect({ type: "hit", ...blank })).overlays[0]!.hits).toEqual({ inRegion: false, onWindow: false });
    const usage = $('main[aria-label="Codex Usage"]');
    await expect(usage).toBeDisplayed();
    for (const value of [data.account!, data.workspace!, "72%", "100%", "12.3K", "$0.12"]) {
      await expect(usage).toHaveText(expect.stringContaining(value));
    }
    if (process.env.RUNNER_TEMP) await browser.saveScreenshot(join(process.env.RUNNER_TEMP, "screen-edge.png"));
    await update({ ...data, edgeAccounts });
    await expect(usage).toHaveText(expect.stringContaining("backup"));
    for (const value of ["vincent", "82%", "0%", "14:30", "12/31 17:00", "2h30m", "3d5h"]) {
      await expect(usage).toHaveText(expect.stringContaining(value));
    }
    await expect($$(".edge-meter")).toBeElementsArrayOfSize(8);
    await update({ ...data, quotas: [], tokens: null, cost: null });
    await expect(usage).not.toHaveText(expect.stringContaining("backup"));
    await browser.waitUntil(async () => !(await usage.getText()).includes("5-hour quota"));
    await expect($("button=Show Main Window")).toBeDisplayed();
    await browser.tauri.execute(({ core }) => core.invoke("plugin:window|hide", { label: "main" }));
    await $("button=Show Main Window").click();
    await browser.switchToWindow("main");
    await browser.waitUntil(async () => !!(await browser.tauri.execute(
      ({ core }) => core.invoke("plugin:window|is_visible", { label: "main" }),
    )));

    await browser.switchToWindow(open.label);
    const closing = await traceMotion(open.label, away, false);
    expect(closing.at(-1)).toMatchObject({
      cardOpacity: 0, markOpacity: 1, overlay: { animating: false, card: null, outline: collapsed.outline },
    });
    expect(closing.some(({ overlay, cardOpacity }) => overlay.animating && cardOpacity > 0 && cardOpacity < 1)).toBe(true);
    expect((await inspect({ type: "hit", ...shoulder })).overlays[0]!.hits).toEqual({ inRegion: false, onWindow: false });

    expect((await inspect({ type: "animations", enabled: false })).animationsEnabled).toBe(false);
    const reduced = await traceMotion(open.label, pill, true);
    expect(reduced.at(-1)).toMatchObject({ cardOpacity: 1, overlay: { animating: false } });
    expect(reduced.some(({ overlay, cardOpacity }) => overlay.animating || (cardOpacity > 0 && cardOpacity < 1))).toBe(false);
    await traceMotion(open.label, away, false);
    expect((await inspect({ type: "animations", enabled: true })).animationsEnabled).toBe(true);
    await browser.switchToWindow("main");

    await inspect({ type: "move", ...pill });
    await inspect({ type: "dragButton", down: true });
    try {
      await browser.waitUntil(async () => (await inspect()).dragging);
      await inspect({ type: "move", x: left + Math.round(width * 0.32), y: top + height - 2 });
      await browser.waitUntil(async () => {
        const { capsule, work } = await overlay();
        return touchesEdge("bottom", capsule, work);
      });
    } finally {
      await inspect({ type: "dragButton", down: false });
    }
    await expect($("#screen-edge-edge")).toHaveText("Bottom");
    await inspect({ type: "move", ...away });
    await browser.waitUntil(async () => (await overlay()).card === null);
    const saved = await overlay();

    const second = await startWdioSession(
      createTauriCapabilities("./src-tauri/target/debug/codex-usage-desktop.exe", { driverProvider: "embedded", appArgs: ["--hidden"] }),
      { embeddedPort: await availablePort(), logLevel: "error" },
    );
    try {
      await second.switchToWindow("main");
      await second.waitUntil(async () => (await inspect({ type: "inspect" }, second)).overlays[0]?.visible === true);
      const restored = await inspect({ type: "inspect" }, second);
      expect(restored.pid).not.toBe(initial.pid);
      expect(restored.state.settings).toMatchObject({ enabled: true, edge: "bottom", display: { mode: "display", id: saved.id } });
      expect(restored.overlays[0]?.capsule).toEqual(saved.capsule);
      expect(await second.tauri.execute(({ core }) => core.invoke("plugin:window|is_visible", { label: "main" }))).toBe(false);
    } finally {
      await cleanupWdioSession(second);
    }

    await enabled.click();
    await expect(enabled).not.toBeSelected();
    await browser.waitUntil(async () => (await inspect()).overlays.length === 0);
    await browser.waitUntil(async () => !(await browser.getWindowHandles()).includes(saved.label));
  }).timeout(180_000);
});
