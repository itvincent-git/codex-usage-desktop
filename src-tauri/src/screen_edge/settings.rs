use std::{
    fs,
    path::Path,
    time::{Duration, Instant},
};

use serde::{Deserialize, Serialize};
use tauri::{AppHandle, Emitter};

use super::geometry::Edge;

pub(super) const OPEN_DELAY: Duration = Duration::from_millis(300);
pub(super) const CLOSE_DELAY: Duration = Duration::from_millis(450);
const STATE_EVENT: &str = "screen-edge-state-changed";

pub(super) fn emit_state(app: &AppHandle, state: &ScreenEdgeState) {
    for target in ["main", "tray"] {
        if let Err(error) = app.emit_to(target, STATE_EVENT, state) {
            log::warn!("Failed to notify Screen Edge settings: {error}");
        }
    }
}

#[derive(Clone, Debug, Default, Deserialize, PartialEq, Serialize)]
#[serde(tag = "mode", content = "id", rename_all = "camelCase")]
pub(super) enum DisplayMode {
    #[default]
    FollowActive,
    Display(String),
    All,
}

#[derive(Clone, Debug, Default, Deserialize, PartialEq, Serialize)]
#[serde(default, rename_all = "camelCase")]
pub(super) struct Preferences {
    pub(super) enabled: bool,
    pub(super) intro_dismissed: bool,
    pub(super) edge: Edge,
    pub(super) display: DisplayMode,
    pub(super) offsets: Offsets,
}

#[derive(Clone, Debug, Deserialize, PartialEq, Serialize)]
#[serde(default)]
pub(super) struct Offsets {
    left: f64,
    right: f64,
    top: f64,
    bottom: f64,
}

impl Default for Offsets {
    fn default() -> Self {
        Self {
            left: 0.5,
            right: 0.5,
            top: 0.5,
            bottom: 0.5,
        }
    }
}

impl Offsets {
    pub(super) fn at(&mut self, edge: Edge) -> &mut f64 {
        match edge {
            Edge::Left => &mut self.left,
            Edge::Right => &mut self.right,
            Edge::Top => &mut self.top,
            Edge::Bottom => &mut self.bottom,
        }
    }

    pub(super) fn ratio(&self, edge: Edge) -> f64 {
        match edge {
            Edge::Left => self.left,
            Edge::Right => self.right,
            Edge::Top => self.top,
            Edge::Bottom => self.bottom,
        }
        .clamp(0.0, 1.0)
    }
}

pub(super) fn load(path: &Path) -> Preferences {
    let result = match fs::read(path) {
        Ok(bytes) => serde_json::from_slice(&bytes).map_err(std::io::Error::from),
        Err(error) if error.kind() == std::io::ErrorKind::NotFound => {
            return Preferences::default()
        }
        Err(error) => Err(error),
    };
    result.unwrap_or_else(|error| {
        log::warn!("Failed to load Screen Edge preferences: {error}");
        Preferences::default()
    })
}

pub(super) fn save(path: &Path, preferences: &Preferences) -> std::io::Result<()> {
    let temporary = path.with_extension(format!("{}.tmp", uuid::Uuid::new_v4()));
    let bytes = serde_json::to_vec(preferences)?;
    let result = fs::write(&temporary, bytes).and_then(|()| fs::rename(&temporary, path));
    if result.is_err() {
        let _ = fs::remove_file(temporary);
    }
    result
}

#[derive(Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub(crate) struct ScreenEdgeState {
    pub(super) settings: Preferences,
    pub(super) displays: Vec<DisplayChoice>,
    pub(super) failed: bool,
    pub(super) show_intro: bool,
}

#[derive(Clone, Serialize)]
pub(super) struct DisplayChoice {
    pub(super) id: String,
    pub(super) name: String,
}

#[derive(Deserialize)]
#[serde(rename_all = "camelCase")]
pub(crate) struct SettingsChange {
    enabled: Option<bool>,
    edge: Option<Edge>,
    display: Option<DisplayMode>,
    #[serde(default)]
    dismiss_intro: bool,
}

#[derive(Default)]
pub(super) struct Hover {
    pub(super) expanded: bool,
    pub(super) deadline: Option<Instant>,
    blocked: bool,
}

impl Hover {
    pub(super) fn update(
        &mut self,
        now: Instant,
        on_surface: bool,
        nearby: bool,
        within: bool,
        pressed: bool,
    ) {
        if !nearby {
            self.blocked = false;
        } else if pressed && !self.expanded {
            self.blocked = true;
        }
        let delay = if self.expanded {
            (!within).then_some(CLOSE_DELAY)
        } else if on_surface && !pressed {
            self.expanded = true;
            None
        } else {
            (nearby && !self.blocked && !pressed).then_some(OPEN_DELAY)
        };
        if let Some(delay) = delay {
            let deadline = self.deadline.get_or_insert(now + delay);
            if now >= *deadline {
                self.expanded = !self.expanded;
                self.deadline = None;
            }
        } else {
            self.deadline = None;
        }
    }
}

impl Preferences {
    pub(super) fn apply(&self, change: SettingsChange) -> Self {
        let mut next = self.clone();
        if let Some(enabled) = change.enabled {
            next.enabled = enabled;
        }
        if let Some(edge) = change.edge {
            next.edge = edge;
        }
        if let Some(display) = change.display {
            next.display = display;
        }
        next.intro_dismissed |= change.dismiss_intro || next.enabled || self.enabled;
        next
    }

    pub(super) fn state(&self, displays: Vec<DisplayChoice>, failed: bool) -> ScreenEdgeState {
        ScreenEdgeState {
            settings: self.clone(),
            displays,
            failed,
            show_intro: !self.enabled && !self.intro_dismissed,
        }
    }
}
