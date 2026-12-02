import { useCallback, useEffect, useState } from "react";
import { invoke } from "@tauri-apps/api/core";
import { getCurrentWindow } from "@tauri-apps/api/window";
import type { ScreenEdge } from "@/lib/screen-edge";
import { TrayPopover } from "./tray-popover";
import "./screen-edge-overlay.css";

type Bounds = [left: number, top: number, width: number, height: number];
type OverlayLayout = {
  edge: ScreenEdge;
  path: string;
  mark: [left: number, top: number];
  accentOpacity: number;
  card: Bounds | null;
  cardOpacity: number;
};

function position([left, top, width, height]: Bounds) {
  return { left, top, width, height };
}

export function ScreenEdgeOverlay() {
  const [layout, setLayout] = useState<OverlayLayout | null>(null);

  useEffect(() => {
    let active = true;
    let receivedLayout = false;
    let unlisten: (() => void) | undefined;
    void (async () => {
      const cleanup = await getCurrentWindow().listen<OverlayLayout>("screen-edge-layout", ({ payload }) => {
        receivedLayout = true;
        if (active) setLayout(payload);
      });
      if (!active) {
        cleanup();
        return;
      }
      unlisten = cleanup;
      const initial = await invoke<OverlayLayout | null>("get_screen_edge_overlay");
      if (active && !receivedLayout) setLayout(initial);
    })().catch((error) => { if (active) console.warn("Failed to read Screen Edge layout", error); });
    return () => {
      active = false;
      unlisten?.();
    };
  }, []);

  const reportHeight = useCallback((height: number) => {
    void invoke("set_screen_edge_card_height", { height })
      .catch((error) => console.warn("Failed to size Screen Edge card", error));
  }, []);

  return (
    <div className="screen-edge-overlay" data-edge={layout?.edge}>
      <div className="screen-edge-surface tray-popover-windows" style={{ clipPath: layout ? `path("${layout.path}")` : "inset(100%)" }}>
        {layout && <div className="screen-edge-mark" aria-hidden="true" style={{ left: layout.mark[0], top: layout.mark[1], opacity: layout.accentOpacity }} />}
        <div
          className="screen-edge-card"
          inert={!layout?.card || layout.cardOpacity < 0.65}
          style={{ ...(layout?.card ? position(layout.card) : {}), opacity: layout?.cardOpacity ?? 0 }}
        >
          <TrayPopover onHeight={reportHeight} />
        </div>
      </div>
    </div>
  );
}
