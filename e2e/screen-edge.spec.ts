import { $, $$, browser, expect } from "@wdio/globals";
import { cleanupWdioSession, createTauriCapabilities, startWdioSession } from "@wdio/tauri-service";
import { createServer } from "node:net";
import type { CodexLimitsResponse } from "../src/lib/api";
import type { ScreenEdgeState } from "../src/lib/screen-edge";

type Rect = [x: number, y: number, width: number, height: number];
type Point = { x: number; y: number };
type Action =
  | { type: "inspect" }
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
      visible: boolean;
      onActiveSpace: boolean;
      key: boolean;
      canBecomeKey: boolean;
      opaque: boolean;
      ignoresMouse: boolean;
      labels: string[];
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
      return;
    }
  }
  throw new Error(`Screen Edge option not found: ${value}`);
}

async function availablePort(): Promise<number> {
  const socket = createServer();
  const port = await new Promise<number>((resolve, reject) => {
    socket.once("error", reject);
    socket.listen(0, "127.0.0.1", () => {
      const address = socket.address();
      if (address && typeof address !== "string") resolve(address.port);
      else reject(new Error("Could not allocate a port for the second Tauri app"));
    });
  });
  await new Promise<void>((resolve, reject) => socket.close((error) => error ? reject(error) : resolve()));
  return port;
}

describe("macOS Screen Edge", () => {
  it("shows live quota in a non-key panel, moves around an edge, and restores its placement on launch", async function () {
    // The focused WDIO invocation sets up disposable app data for both launches.
    if (process.platform !== "darwin" || process.env.CODEX_USAGE_SCREEN_EDGE_E2E !== "1") this.skip();
    await browser.execute(() => localStorage.setItem("language", "en"));
    await browser.refresh();

    const settingsButton = $('button[aria-label="Settings"]');
    const refresh = $('button[aria-label="Check limits"]');
    await settingsButton.waitForDisplayed({ timeout: 90_000 });
    const quota: CodexLimitsResponse = {
      session: { usedPercent: 28, remainingPercent: 72, windowMinutes: 300, resetsAt: new Date(Date.now() + 90 * 60_000).toISOString() },
      weekly: { usedPercent: 4, remainingPercent: 96, windowMinutes: 10_080, resetsAt: new Date(Date.now() + 6 * 86_400_000).toISOString() },
      membershipLevel: "plus",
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

    await settingsButton.click();
    const enabled = $("#screen-edge-enabled");
    const edge = $("#screen-edge-edge");
    await enabled.waitForEnabled();
    expect((await inspect()).overlays).toHaveLength(0);
    await inspect({ type: "pointer", x: -100_000, y: -100_000 });
    await enabled.click();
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

    // In the hover band the panel expands after a short dwell and the gap remains click-through.
    const gap = { x: panel.capsule[0] - 3, y: center(panel.capsule).y };
    expect((await inspect({ type: "pointer", ...gap })).overlays[0]?.panel.card).toBeNull();
    await browser.waitUntil(async () => !!(await inspect()).overlays[0]?.panel.card);
    const expanded = (await inspect()).overlays[0]!.panel;
    expect(expanded.ignoresMouse).toBe(true);
    expect(expanded.labels).toEqual(expect.arrayContaining(["5-hour quota", "72%", "Weekly quota", "96%"]));
    expect(expanded.labels.some((label) => label.includes("left"))).toBe(true);
    const overCard = await inspect({ type: "pointer", ...center(expanded.card!) });
    expect(overCard.overlays[0]?.panel.ignoresMouse).toBe(false);
    await inspect({ type: "pointer", x: -100_000, y: -100_000 });
    await browser.waitUntil(async () => (await inspect()).overlays[0]?.panel.card === null);
    const overCapsule = await inspect({ type: "pointer", ...center(panel.capsule) });
    expect(overCapsule.overlays[0]?.panel.card).not.toBeNull();

    await browser.tauri.execute(({ core }) => core.invoke("update_tray", {
      payload: {
        title: "Codex Usage",
        items: [],
        screen_edge: {
          unavailable: "Quota unavailable",
          quotas: [{ label: "Monthly quota", remainingPercent: 0, resetText: "Resetting soon" }],
        },
      },
    }));
    expect((await inspect()).overlays[0]?.panel.labels).toEqual(["Monthly quota", "0%", "Resetting soon"]);

    // The same window remains visible when the real main window enters a fullscreen space.
    const setFullscreen = (value: boolean) => browser.tauri.execute(
      ({ core }, value) => core.invoke("plugin:window|set_fullscreen", { label: "main", value }), value,
    );
    const isFullscreen = () => browser.tauri.execute(
      ({ core }) => core.invoke("plugin:window|is_fullscreen", { label: "main" }),
    );
    await setFullscreen(true);
    try {
      await browser.waitUntil(async () => !!(await isFullscreen()) && !!(await inspect()).overlays[0]?.panel.onActiveSpace);
      expect((await inspect()).overlays[0]?.panel.key).toBe(false);
    } finally {
      await setFullscreen(false);
      await browser.waitUntil(async () => !(await isFullscreen()));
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
  }).timeout(180_000);
});
