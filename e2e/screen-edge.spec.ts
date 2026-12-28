import { edgeAccounts } from "./fixtures/screen-edge-accounts";
import { $, $$, browser, expect } from "@wdio/globals";
import { cleanupWdioSession, createTauriCapabilities, startWdioSession } from "@wdio/tauri-service";
import { mkdir, readFile, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { availablePort } from "./fixtures/available-port";
import type { CodexLimitsResponse } from "../src/lib/api";
import type { ScreenEdgeState } from "../src/lib/screen-edge";
import type { TrayPopoverData } from "../src/lib/tray-popover";

type Rect = [x: number, y: number, width: number, height: number];
type Point = { x: number; y: number };
type Action =
  | { type: "inspect" }
  | { type: "showMain"; display: number }
  | ({ type: "pointer" | "dragMove" | "dragEnd" } & Point)
  | ({ type: "dragStart"; display: number } & Point);
type Inspection = {
  pid: number;
  state: ScreenEdgeState;
  overlays: {
    display: number;
    id: string;
    screen: Rect;
    panel: {
      frame: Rect;
      capsule: Rect;
      card: Rect | null;
      outline: Rect;
      drawnCard: Rect | null;
      cardOpacity: number;
      animating: boolean;
      reduceMotion: boolean;
      visible: boolean;
      onActiveSpace: boolean;
      key: boolean;
      canBecomeKey: boolean;
      opaque: boolean;
      ignoresMouse: boolean;
      labels: string[];
      truncatedLabels: string[];
      actions: { title: string; frame: Rect; hovered: boolean }[];
    };
  }[];
};

async function inspect(action: Action = { type: "inspect" }, session = browser): Promise<Inspection> {
  return await session.tauri.execute(({ core }, action) => core.invoke("screen_edge_test", { action }), action) as Inspection;
}

function center([x, y, width, height]: Rect): Point {
  return { x: x + width / 2, y: y + height / 2 };
}

async function choose(selector: string, value: string) {
  const select = $(selector);
  await select.waitForEnabled();
  await select.click();
  await $('[role="option"]').waitForDisplayed();
  for (const option of await $$('[role="option"]')) {
    if (await option.getText() === value) {
      await option.click();
      await $('[role="listbox"]').waitForExist({ reverse: true });
      return;
    }
  }
  throw new Error(`Screen Edge option not found: ${value}`);
}

async function reloadMain(session = browser) {
  await session.execute(() => { document.documentElement.dataset.reloading = "true"; });
  await session.refresh();
  await session.waitUntil(async () => {
    try { return await session.execute(() => !document.documentElement.dataset.reloading); }
    catch { return false; }
  }, { timeout: 90_000 });
  await session.$('button[aria-label="Settings"]').waitForDisplayed({ timeout: 90_000 });
}

describe("macOS Screen Edge", () => {
  it("remembers a dismissed dashboard introduction and offers activation in the menu bar", async function () {
    if (process.platform !== "darwin" || process.env.CODEX_USAGE_SCREEN_EDGE_E2E !== "1") this.skip();
    const introDataDir = join(process.env.CODEX_USAGE_TEST_DATA_DIR!, "intro-dismissal");
    await mkdir(introDataDir);
    const session = await startWdioSession(
      createTauriCapabilities("./src-tauri/target/debug/codex-usage-desktop", { driverProvider: "embedded", logLevel: "error" }),
      { embeddedPort: await availablePort(), logLevel: "error", env: { CODEX_USAGE_TEST_DATA_DIR: introDataDir } },
    );
    try {
      await session.switchToWindow("main");
      await session.execute(() => { localStorage.setItem("language", "en"); });
      await reloadMain(session);
      const intro = session.$('section[aria-labelledby="screen-edge-intro-title"]');
      await intro.waitForDisplayed({ timeout: 90_000 });
      expect((await inspect({ type: "inspect" }, session)).overlays).toHaveLength(0);
      await intro.$("button=Got it").click();
      await intro.waitForExist({ reverse: true });
      const preferences = JSON.parse(await readFile(join(introDataDir, "screen-edge.json"), "utf8"));
      expect(preferences).toMatchObject({ enabled: false, introDismissed: true });
      await reloadMain(session);
      expect((await inspect({ type: "inspect" }, session)).state.showIntro).toBe(false);
      await expect(intro).not.toExist();

      await session.tauri.execute(({ core }) => core.invoke("tray_popover_action", { action: "rightClick" }));
      await session.switchToWindow("tray");
      const enable = session.$("button=Enable Screen Edge");
      await enable.waitForEnabled();
      await enable.click();
      await session.waitUntil(async () => {
        const { state, overlays } = await inspect({ type: "inspect" }, session);
        return state.settings.enabled && overlays.length === 1;
      });
      await enable.waitForExist({ reverse: true });
    } finally {
      await cleanupWdioSession(session);
    }
  }).timeout(150_000);

  it("shows the menu bar data in a non-key panel and restores its dragged placement on launch", async function () {
    // The focused WDIO invocation sets up disposable app data for both launches.
    if (process.platform !== "darwin" || process.env.CODEX_USAGE_SCREEN_EDGE_E2E !== "1") this.skip();
    await browser.execute(() => {
      localStorage.setItem("language", "en");
      localStorage.setItem("tray_menu_show", JSON.stringify({ limit5h: true, limitWeekly: true, tokens: true, cost: true }));
    });
    await reloadMain();

    const settingsButton = $('button[aria-label="Settings"]');
    const refresh = $('button[aria-label="Check limits"]');
    const quota: CodexLimitsResponse = {
      session: { usedPercent: 28, remainingPercent: 72, windowMinutes: 300, resetsAt: new Date(Date.now() + 90 * 60_000).toISOString() },
      weekly: { usedPercent: 0, remainingPercent: 100, windowMinutes: 10_080, resetsAt: new Date(Date.now() + 6 * 86_400_000).toISOString() },
      account: "screen-edge@example.com",
      membershipLevel: "plus",
      workspaceName: "Test workspace",
      updatedAt: new Date().toISOString(),
      source: "screen-edge-e2e",
    };
    await browser.execute((quota) => {
      const state = window as unknown as {
        __TAURI_INTERNALS__: { convertFileSrc(path: string, protocol: string): string };
        screenEdgeQuota: CodexLimitsResponse;
        screenEdgeQuotaUsed: boolean;
      };
      state.screenEdgeQuota = quota;
      state.screenEdgeQuotaUsed = false;
      const endpoint = state.__TAURI_INTERNALS__.convertFileSrc("fetch_codex_limits", "ipc");
      const fetch = window.fetch.bind(window);
      window.fetch = async (input, options) => {
        if (String(input) === endpoint) {
          state.screenEdgeQuotaUsed = true;
          return new Response(JSON.stringify(state.screenEdgeQuota), {
            headers: { "Content-Type": "application/json", "Tauri-Response": "ok" },
          });
        }
        return fetch(input, options);
      };
    }, quota);
    await browser.waitUntil(async () => {
      await refresh.waitForEnabled();
      await refresh.click();
      await refresh.waitForEnabled();
      return browser.execute(() => (window as unknown as { screenEdgeQuotaUsed: boolean }).screenEdgeQuotaUsed);
    }, { timeout: 30_000 });
    const getPopover = async () => await browser.tauri.execute(({ core }) => core.invoke("get_tray_popover")) as TrayPopoverData;
    await browser.waitUntil(async () => (await getPopover())?.account === quota.account);
    const popover = await getPopover();

    const intro = $('[aria-labelledby="screen-edge-intro-title"]');
    await expect(intro).toBeDisplayed();
    expect((await inspect()).overlays).toHaveLength(0);
    await inspect({ type: "pointer", x: -100_000, y: -100_000 });
    await intro.$("button=Try it").click();
    await intro.waitForExist({ reverse: true });
    await settingsButton.click();
    const enabled = $("#screen-edge-enabled");
    const edge = $("#screen-edge-edge");
    await enabled.waitForEnabled();
    await expect(enabled).toBeSelected();
    const initial = await inspect();
    expect(initial.overlays).toHaveLength(1);
    const { panel, screen } = initial.overlays[0]!;
    expect(panel.visible).toBe(true);
    expect(panel.canBecomeKey).toBe(false);
    expect(panel.key).toBe(false);
    expect(panel.opaque).toBe(false);
    expect(panel.ignoresMouse).toBe(true);
    expect(panel.card).toBeNull();
    expect(panel.frame).toEqual(panel.capsule);
    expect(panel.capsule[0] + panel.capsule[2]).toBe(screen[0] + screen[2]);

    // The same point starts outside the collapsed outline and is covered as the panel grows.
    const hoverBand = { x: panel.capsule[0] - 9, y: center(panel.capsule).y };
    const waiting = (await inspect({ type: "pointer", ...hoverBand })).overlays[0]!.panel;
    expect(waiting.card).toBeNull();
    expect(waiting.ignoresMouse).toBe(true);
    await browser.waitUntil(async () => {
      const panel = (await inspect()).overlays[0]?.panel;
      return !!panel?.card && !panel.animating;
    });
    const expanded = (await inspect()).overlays[0]!.panel;
    expect(expanded.ignoresMouse).toBe(false);
    expect(expanded.card?.[2]).toBe(304);
    expect(expanded.outline[3]).toBeGreaterThan(panel.outline[3]);
    expect(expanded.outline[2]).toBeGreaterThan(panel.outline[2]);
    expect(expanded.outline[0] + expanded.outline[2]).toBe(screen[0] + screen[2]);
    expect(expanded.drawnCard).toEqual(expanded.card);
    expect(expanded.cardOpacity).toBe(1);
    for (const label of [
      "Codex Usage", quota.account, quota.workspaceName, "plus",
      "5-hour quota", "72%", "Used 28%", "Weekly quota", "100%", "Used 0%",
      ...popover.quotas.map(({ resetText }) => resetText),
      popover.labels.today, "Tokens", popover.tokens!.value, popover.labels.cost, popover.cost,
    ]) {
      expect(expanded.labels).toContain(label);
    }
    expect(expanded.truncatedLabels).not.toContain("100%");
    expect(expanded.actions.map(({ title }) => title)).toEqual(["Show Main Window", "Quit"]);
    expect(expanded.actions.every(({ hovered }) => !hovered)).toBe(true);
    for (const { title, frame } of expanded.actions) {
      const overButton = (await inspect({ type: "pointer", ...center(frame) })).overlays[0]!.panel;
      expect(overButton.actions.filter(({ hovered }) => hovered).map(({ title }) => title)).toEqual([title]);
    }
    const update = (popover: TrayPopoverData) => browser.tauri.execute(
      ({ core }, popover) => core.invoke("update_tray", { payload: { title: "Codex Usage", items: [], popover } }), popover,
    );
    await update({ ...popover, edgeAccounts });
    await browser.waitUntil(async () => (await inspect()).overlays[0]?.panel.labels.includes("backup"));
    const multi = (await inspect()).overlays[0]!.panel;
    expect(multi.card?.slice(2)).toEqual([304, 399]);
    for (const label of ["vincent", "82%", "0%", "14:30", "12/31 17:00", "2h30m", "3d5h"]) {
      expect(multi.labels).toContain(label);
      expect(multi.truncatedLabels).not.toContain(label);
    }
    const extra = ["fifth", "sixth", "seventh"].map(name => ({ ...edgeAccounts.rows[1]!, name }));
    await update({ ...popover, edgeAccounts: { ...edgeAccounts, count: "7 accounts", rows: [...edgeAccounts.rows, ...extra] } });
    await browser.waitUntil(async () => (await inspect()).overlays[0]?.panel.labels.includes("seventh"));
    expect((await inspect()).overlays[0]!.panel.card?.[3]).toBe(527);
    await update(popover);
    await browser.waitUntil(async () => (await inspect()).overlays[0]?.panel.labels.includes("Used 28%"));
    const [x, y] = expanded.outline;
    // The rounded corner stays click-through, and the surface covers the whole path to the bezel.
    const overCorner = (await inspect({ type: "pointer", x: x + 1, y: y + 1 })).overlays[0]!.panel;
    expect(overCorner.ignoresMouse).toBe(true);
    expect(overCorner.actions.every(({ hovered }) => !hovered)).toBe(true);
    for (const x of [center(expanded.card!).x, hoverBand.x, screen[0] + screen[2]]) {
      const joined = (await inspect({ type: "pointer", x, y: center(panel.capsule).y })).overlays[0]!.panel;
      expect(joined.ignoresMouse).toBe(false);
      expect(joined.outline).toEqual(expanded.outline);
    }

    const showCost = $("h4=Show in Dropdown Menu").$(`./../div/label[normalize-space(.)="Today's Cost"]/input`);
    await expect(showCost).toBeSelected();
    await showCost.click();
    await browser.waitUntil(async () => (await getPopover()).cost === null);
    await browser.waitUntil(async () => !(await inspect()).overlays[0]?.panel.labels.includes("Estimated cost"));
    expect((await inspect()).overlays[0]?.panel.labels).toContain("Tokens");

    await inspect({ type: "pointer", x: -100_000, y: -100_000 });
    if (!panel.reduceMotion) {
      await browser.waitUntil(async () => {
        const closing = (await inspect()).overlays[0]!.panel;
        return closing.animating && closing.cardOpacity > 0 && closing.cardOpacity < 1
          && closing.outline[2] > panel.outline[2] && closing.outline[2] < expanded.outline[2]
          && Math.abs(closing.outline[0] + closing.outline[2] - screen[0] - screen[2]) < 0.001
          && closing.ignoresMouse;
      }, { interval: 20, timeoutMsg: "The outline should fold into the bezel as its contents fade" });
    }
    await browser.waitUntil(async () => (await inspect()).overlays[0]?.panel.card === null);
    const collapsed = (await inspect()).overlays[0]!.panel;
    expect(collapsed.outline).toEqual(panel.capsule);
    expect(collapsed.frame).toEqual(panel.capsule);
    expect(collapsed.drawnCard).toBeNull();
    const overCapsule = await inspect({ type: "pointer", x: screen[0] + screen[2], y: center(panel.capsule).y });
    const opening = overCapsule.overlays[0]!.panel;
    expect(opening.card).not.toBeNull();
    if (!panel.reduceMotion) {
      expect(opening.animating).toBe(true);
      expect(opening.outline).toEqual(panel.capsule);
      expect(opening.cardOpacity).toBe(0);
      await browser.waitUntil(async () => {
        const moving = (await inspect()).overlays[0]!.panel;
        const [x, , width, height] = moving.outline;
        return moving.animating && moving.cardOpacity > 0 && moving.cardOpacity < 1
          && width > panel.outline[2] && width < expanded.outline[2] && height > panel.outline[3]
          && Math.abs(x + width - screen[0] - screen[2]) < 0.001;
      }, { interval: 20, timeoutMsg: "The outline should grow from the bezel as its contents appear" });
      await browser.waitUntil(async () => {
        const moving = (await inspect()).overlays[0]!.panel;
        return moving.animating && moving.outline[2] > expanded.outline[2];
      }, { interval: 20, timeoutMsg: "The contour should overshoot its expanded depth before settling" });
    }

    const reduced = {
      ...popover,
      quotas: [{ kind: "monthly", label: "Monthly quota", remainingPercent: 0, usedText: "Used 100%", resetText: "Resetting soon" }],
      tokens: null,
      cost: null,
    } satisfies TrayPopoverData;
    await browser.tauri.execute(({ core }, popover) => core.invoke("update_tray", { payload: { title: "Codex Usage", items: [], popover } }), reduced);
    const compact = (await inspect()).overlays[0]!.panel;
    expect(compact.labels).toEqual(expect.arrayContaining(["Monthly quota", "0%", "Used 100%", "Resetting soon"]));
    expect(compact.labels).not.toContain("Today’s usage");
    expect(compact.card![3]).toBeLessThan(expanded.card![3]);

    const isMainVisible = () => browser.tauri.execute(({ core }) => core.invoke("plugin:window|is_visible", { label: "main" }));
    await inspect({ type: "pointer", ...center(compact.card!) });
    await browser.waitUntil(async () => !(await inspect()).overlays[0]?.panel.animating);
    await browser.tauri.execute(({ core }) => core.invoke("plugin:window|hide", { label: "main" }));
    await browser.waitUntil(async () => !(await isMainVisible()));
    await inspect({ type: "showMain", display: initial.overlays[0]!.display });
    await browser.waitUntil(async () => !!(await isMainVisible()));
    expect((await inspect()).overlays[0]?.panel.card).toBeNull();
    await inspect({ type: "pointer", ...center(panel.capsule) });

    // The same window remains visible when the real main window enters a fullscreen space.
    const setFullscreen = (value: boolean) => browser.tauri.execute(
      ({ core }, value) => core.invoke("plugin:window|set_fullscreen", { label: "main", value }), value,
    );
    const isFullscreen = () => browser.tauri.execute(
      ({ core }) => core.invoke("plugin:window|is_fullscreen", { label: "main" }),
    );
    const normalSize = await browser.execute(() => [window.innerWidth, window.innerHeight]);
    await setFullscreen(true);
    try {
      await browser.waitUntil(async () => !!(await isFullscreen()) && !!(await inspect()).overlays[0]?.panel.onActiveSpace);
      expect((await inspect()).overlays[0]?.panel.key).toBe(false);
    } finally {
      await setFullscreen(false);
      // AppKit can report that fullscreen ended before the webview finishes resizing.
      await browser.waitUntil(async () => {
        if (await isFullscreen()) return false;
        const size = await browser.execute(() => [window.innerWidth, window.innerHeight]);
        return size[0] === normalSize[0] && size[1] === normalSize[1];
      }, { timeoutMsg: "The main webview should return to its pre-fullscreen size" });
    }

    await choose("#screen-edge-display", "All displays");
    await browser.waitUntil(async () => {
      const { state, overlays } = await inspect();
      return state.settings.display.mode === "all" && overlays.length === state.displays.length;
    });
    const all = await inspect();
    const anchor = all.overlays[0]!;
    await inspect({ type: "dragStart", display: anchor.display, ...center(anchor.panel.capsule) });
    const bottom = { x: anchor.screen[0] + 0.36 * anchor.screen[2], y: anchor.screen[1] + 2 };
    await inspect({ type: "dragMove", ...bottom });
    const moved = await inspect({ type: "dragEnd", ...bottom });
    expect(moved.state.settings.edge).toBe("bottom");
    await expect(edge).toHaveText("Bottom");
    expect(moved.overlays.every(({ panel, screen }) => panel.capsule[1] === screen[1])).toBe(true);
    const savedCapsule = moved.overlays[0]!.panel.capsule;
    await choose("#screen-edge-edge", "Left");
    await expect(edge).toHaveText("Left");
    await choose("#screen-edge-edge", "Bottom");
    await expect(edge).toHaveText("Bottom");
    expect((await inspect()).overlays[0]?.panel.capsule).toEqual(savedCapsule);

    await choose("#screen-edge-display", all.state.displays.find(({ id }) => id === anchor.id)!.name);
    await browser.waitUntil(async () => {
      const { state, overlays } = await inspect();
      return state.settings.display.mode === "display" && overlays.length === 1 && overlays[0]?.id === anchor.id;
    });
    const second = await startWdioSession(createTauriCapabilities("./src-tauri/target/debug/codex-usage-desktop", {
      driverProvider: "embedded",
      appArgs: ["--hidden"],
      logLevel: "error",
    }), { embeddedPort: await availablePort(), logLevel: "error" });
    try {
      const restored = await inspect({ type: "inspect" }, second);
      expect(restored.pid).not.toBe(initial.pid);
      expect(restored.state.settings).toMatchObject({ enabled: true, edge: "bottom", display: { id: anchor.id } });
      expect(restored.overlays[0]?.panel.capsule).toEqual(savedCapsule);
      expect(restored.overlays[0]?.panel.visible).toBe(true);
      const mainVisible = await second.tauri.execute(({ core }) => core.invoke("plugin:window|is_visible", { label: "main" }));
      expect(mainVisible).toBe(false);
    } finally {
      await cleanupWdioSession(second);
    }

    await enabled.waitForEnabled();
    await expect(enabled).toBeSelected();
    await enabled.click();
    await expect(enabled).not.toBeSelected();
    expect((await inspect()).overlays).toHaveLength(0);
    expect((await inspect()).state.showIntro).toBe(false);
  }).timeout(180_000);

  it("hides the empty monthly quota in Screen Edge and the menu bar for an API key", async function () {
    if (process.platform !== "darwin" || process.env.CODEX_USAGE_SCREEN_EDGE_E2E !== "1") this.skip();

    await browser.execute(() => {
      localStorage.setItem("language", "en");
      localStorage.setItem("tray_menu_show", JSON.stringify({ limit5h: true, limitWeekly: true, tokens: true, cost: true }));
    });
    await reloadMain();
    const getPopover = async () => await browser.tauri.execute(({ core }) => core.invoke("get_tray_popover")) as TrayPopoverData;
    await browser.waitUntil(async () => (await getPopover())?.quotas.some(
      ({ kind, remainingPercent }) => kind === "monthly" && remainingPercent === null,
    ));

    await writeFile(join(process.env.CODEX_HOME!, "auth.json"), JSON.stringify({
      auth_mode: "apikey",
      OPENAI_API_KEY: "fixture-screen-edge-api-key",
    }));
    await reloadMain();
    await browser.tauri.execute(({ core }) => core.invoke("set_screen_edge_settings", {
      change: { enabled: true, display: { mode: "followActive" }, edge: "right" },
    }));
    const { panel } = (await inspect()).overlays[0]!;
    await inspect({ type: "pointer", ...center(panel.capsule) });
    await browser.waitUntil(async () => {
      const labels = (await inspect()).overlays[0]?.panel.labels;
      return labels?.includes("Tokens") && !labels.includes("Monthly quota");
    }, { timeoutMsg: "Screen Edge still shows an empty monthly quota for an API key" });

    await browser.tauri.execute(({ core }) => core.invoke("tray_popover_action", { action: "rightClick" }));
    await browser.switchToWindow("tray");
    await expect($(".tray-today")).toBeDisplayed();
    await expect($('[data-quota="monthly"]')).not.toExist();
  }).timeout(180_000);
});
