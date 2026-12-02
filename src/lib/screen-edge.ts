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
  showIntro: boolean;
};
