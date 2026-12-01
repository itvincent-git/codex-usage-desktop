import { invoke } from "@tauri-apps/api/core";
import { listen } from "@tauri-apps/api/event";
import { useEffect, useState } from "react";
import { useTranslation } from "react-i18next";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import type { ScreenEdge, ScreenEdgeSettings as Settings, ScreenEdgeState } from "@/lib/screen-edge";

const edges = ["right", "left", "top", "bottom"] as const;

export function ScreenEdgeSettings() {
  const { t } = useTranslation();
  const [state, setState] = useState<ScreenEdgeState | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState(false);

  useEffect(() => {
    let active = true;
    let receivedEvent = false;
    let unlisten: (() => void) | undefined;
    void (async () => {
      const cleanup = await listen<ScreenEdgeState>("screen-edge-state-changed", ({ payload }) => {
        if (!active) return;
        receivedEvent = true;
        setState(payload);
      });
      if (!active) {
        cleanup();
        return;
      }
      unlisten = cleanup;
      const snapshot = await invoke<ScreenEdgeState>("get_screen_edge_state");
      if (active && !receivedEvent) setState(snapshot);
    })().catch((error) => {
      console.warn("Failed to read Screen Edge settings", error);
      if (active) setError(true);
    });
    return () => {
      active = false;
      unlisten?.();
    };
  }, []);

  async function update(change: Partial<Settings>) {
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

  const settings = state?.settings;
  const display = settings?.display;
  const displays = state?.displays ?? [];
  return (
    <Card>
      <CardHeader>
        <CardTitle>{t("screen_edge.title")}</CardTitle>
        <CardDescription>{t("screen_edge.description")}</CardDescription>
      </CardHeader>
      <CardContent className="space-y-4">
        <label className="flex items-center gap-3 border-t border-border pt-5 text-sm text-foreground">
          <input
            id="screen-edge-enabled"
            type="checkbox"
            checked={settings?.enabled ?? false}
            disabled={!settings || busy}
            onChange={(event) => void update({ enabled: event.target.checked })}
            className="h-4 w-4 rounded border-border text-indigo-600 focus:ring-indigo-500 disabled:opacity-50"
          />
          {t("screen_edge.enabled")}
        </label>
        {settings?.enabled && (
          <>
            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
              <div className="grid min-w-0 gap-2 text-sm text-muted-foreground">
                <label htmlFor="screen-edge-edge">{t("screen_edge.edge")}</label>
                <Select value={settings.edge} disabled={busy} onValueChange={(value) => void update({ edge: value as ScreenEdge })}>
                  <SelectTrigger id="screen-edge-edge"><SelectValue /></SelectTrigger>
                  <SelectContent>
                    {edges.map((edge) => <SelectItem key={edge} value={edge}>{t(`screen_edge.${edge}`)}</SelectItem>)}
                  </SelectContent>
                </Select>
              </div>
              <div className="grid min-w-0 gap-2 text-sm text-muted-foreground">
                <label htmlFor="screen-edge-display">{t("screen_edge.display")}</label>
                <Select
                  value={display?.mode === "display" ? `display:${display.id}` : display?.mode}
                  disabled={busy}
                  onValueChange={(value) => {
                    void update({ display: value === "followActive" || value === "all"
                      ? { mode: value }
                      : { mode: "display", id: value.slice("display:".length) } });
                  }}
                >
                  <SelectTrigger id="screen-edge-display"><SelectValue /></SelectTrigger>
                  <SelectContent>
                    <SelectItem value="followActive">{t("screen_edge.follow_active")}</SelectItem>
                    <SelectItem value="all">{t("screen_edge.all_displays")}</SelectItem>
                    {displays.map((screen) => (
                      <SelectItem key={screen.id} value={`display:${screen.id}`}>{screen.name}</SelectItem>
                    ))}
                    {display?.mode === "display" && !displays.some((screen) => screen.id === display.id) && (
                      <SelectItem value={`display:${display.id}`}>{t("screen_edge.disconnected")}</SelectItem>
                    )}
                  </SelectContent>
                </Select>
              </div>
            </div>
            <p className="text-sm text-muted-foreground">{t("screen_edge.drag_hint")}</p>
          </>
        )}
        {(error || state?.failed) && (
          <p className="text-sm text-error-foreground dark:text-red-400" role="alert">
            {t(settings ? "screen_edge.save_error" : "screen_edge.load_error")}
          </p>
        )}
      </CardContent>
    </Card>
  );
}
