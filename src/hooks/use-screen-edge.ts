import { invoke } from "@tauri-apps/api/core";
import { listen } from "@tauri-apps/api/event";
import { useEffect, useState } from "react";
import type { ScreenEdgeSettings, ScreenEdgeState } from "@/lib/screen-edge";

export function useScreenEdge(active = true) {
  const [state, setState] = useState<ScreenEdgeState | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState(false);

  useEffect(() => {
    if (!active) return;
    let mounted = true;
    let receivedEvent = false;
    let unlisten: (() => void) | undefined;
    void (async () => {
      const cleanup = await listen<ScreenEdgeState>("screen-edge-state-changed", ({ payload }) => {
        if (!mounted) return;
        receivedEvent = true;
        setState(payload);
      });
      if (!mounted) {
        cleanup();
        return;
      }
      unlisten = cleanup;
      const snapshot = await invoke<ScreenEdgeState>("get_screen_edge_state");
      if (mounted && !receivedEvent) setState(snapshot);
    })().catch((error) => {
      console.warn("Failed to read Screen Edge settings", error);
      if (mounted) setError(true);
    });
    return () => {
      mounted = false;
      unlisten?.();
    };
  }, [active]);

  async function update(change: Partial<ScreenEdgeSettings> & { dismissIntro?: boolean }) {
    setBusy(true);
    setError(false);
    try {
      await invoke("set_screen_edge_settings", { change });
    } catch (error) {
      console.warn("Failed to save Screen Edge settings", error);
      setError(true);
    } finally {
      setBusy(false);
    }
  }

  return { state, busy, error, update };
}
