import type { TFunction } from "i18next";
import { formatResetTime, hasSubscription } from "@/components/codex-limits-card";
import type { CodexLimitWindow, CodexLimitsResponse } from "@/lib/api";

export type ScreenEdge = "left" | "right" | "top" | "bottom";

export type ScreenEdgeDisplay =
  | { mode: "followActive" }
  | { mode: "all" }
  | { mode: "display"; id: string };

export type ScreenEdgeSettings = {
  enabled: boolean;
  edge: ScreenEdge;
  display: ScreenEdgeDisplay;
};

export type ScreenEdgeState = {
  settings: ScreenEdgeSettings;
  displays: { id: string; name: string }[];
  failed: boolean;
};

export type ScreenEdgeData = {
  unavailable: string;
  quotas: {
    label: string;
    remainingPercent: number | null;
    resetText: string;
  }[];
};

export function screenEdgeData(limits: CodexLimitsResponse | null, t: TFunction): ScreenEdgeData {
  const quotas: ScreenEdgeData["quotas"] = [];
  const addQuota = (kind: "5h" | "weekly" | "monthly", window: CodexLimitWindow | null | undefined) => {
    if (!window) return;
    const reset = window.resetsAt && Number.isFinite(Date.parse(window.resetsAt)) ? window.resetsAt : null;
    quotas.push({
      label: t(`tray.quota_${kind}`),
      remainingPercent: Number.isFinite(window.remainingPercent) ? window.remainingPercent : null,
      resetText: formatResetTime(reset, window.windowMinutes, t),
    });
  };

  if (hasSubscription(limits)) {
    addQuota("5h", limits?.session);
    addQuota("weekly", limits?.weekly);
  } else {
    addQuota("monthly", limits?.weekly ?? limits?.session);
  }
  return { quotas, unavailable: t("screen_edge.unavailable") };
}
