use std::{
    cell::RefCell,
    collections::{HashMap, HashSet},
    io,
    path::{Path, PathBuf},
    ptr::null_mut,
    time::{Duration, Instant},
};

use serde::Serialize;
use tauri::{AppHandle, Emitter, Monitor, WebviewUrl, WebviewWindow, WebviewWindowBuilder};
use windows_sys::Win32::{
    Foundation::{HWND, POINT, RECT},
    Graphics::Gdi::{
        CombineRgn, CreateRoundRectRgn, DeleteObject, GetMonitorInfoW, MonitorFromWindow,
        SetWindowRgn, HRGN, MONITORINFOEXW, MONITOR_DEFAULTTONULL, RGN_OR,
    },
    UI::{
        Input::KeyboardAndMouse::{GetAsyncKeyState, VK_LBUTTON, VK_MBUTTON, VK_MENU, VK_RBUTTON},
        WindowsAndMessaging::{
            GetCursorPos, GetForegroundWindow, KillTimer, SetTimer, SetWindowPos, ShowWindow,
            SWP_NOACTIVATE, SWP_NOZORDER, SW_SHOWNOACTIVATE,
        },
    },
};

use super::geometry::{center, project, rect, right, top, Edge, Layout, Point, Rect};
use super::settings::{
    emit_state, load, save, DisplayChoice, DisplayMode, Hover, Preferences, ScreenEdgeState,
    SettingsChange,
};

const POLL_INTERVAL_MS: u32 = 25;
const DISPLAY_REFRESH: Duration = Duration::from_millis(500);
const LAYOUT_EVENT: &str = "screen-edge-layout";
const CAPSULE_RADIUS: f64 = 10.0;
const CARD_RADIUS: f64 = 14.0;

thread_local! {
    static FLEET: RefCell<Option<Fleet>> = const { RefCell::new(None) };
}

#[derive(Clone, Debug, PartialEq)]
struct Screen {
    id: String,
    work: [i32; 4],
    scale: f64,
}

impl Screen {
    fn from_monitor(monitor: Monitor) -> Option<Self> {
        let work = monitor.work_area();
        if work.size.width == 0 || work.size.height == 0 {
            return None;
        }
        Some(Self {
            id: monitor.name()?.clone(),
            work: [
                work.position.x,
                work.position.y,
                work.position.x + work.size.width as i32,
                work.position.y + work.size.height as i32,
            ],
            scale: monitor.scale_factor(),
        })
    }

    // Shared layout uses a bottom-left origin. Win32 uses physical pixels from the top-left.
    fn bounds(&self) -> Rect {
        let [left, top, right, bottom] = self.work;
        rect(
            0.0,
            0.0,
            f64::from(right - left) / self.scale,
            f64::from(bottom - top) / self.scale,
        )
    }

    fn point(&self, point: POINT) -> Point {
        let [left, _, _, bottom] = self.work;
        Point::new(
            f64::from(point.x - left) / self.scale,
            f64::from(bottom - point.y) / self.scale,
        )
    }

    fn physical(&self, rect: Rect) -> RECT {
        let [left, _, _, bottom] = self.work;
        let pixels = |value: f64| (value * self.scale).round() as i32;
        RECT {
            left: left + pixels(rect.origin.x),
            top: bottom - pixels(top(rect)),
            right: left + pixels(right(rect)),
            bottom: bottom - pixels(rect.origin.y),
        }
    }
}

fn active_display() -> Option<String> {
    let mut info = MONITORINFOEXW::default();
    info.monitorInfo.cbSize = std::mem::size_of::<MONITORINFOEXW>() as u32;
    // The first field of MONITORINFOEXW is MONITORINFO. cbSize requests the device name as well.
    let found = unsafe {
        let monitor = MonitorFromWindow(GetForegroundWindow(), MONITOR_DEFAULTTONULL);
        !monitor.is_null()
            && GetMonitorInfoW(monitor, (&mut info as *mut MONITORINFOEXW).cast()) != 0
    };
    found.then(|| {
        String::from_utf16_lossy(&info.szDevice)
            .trim_end_matches('\0')
            .to_owned()
    })
}

#[derive(Clone, Copy, Serialize)]
pub(crate) struct OverlayLayout {
    edge: Edge,
    capsule: [f64; 4],
    card: Option<[f64; 4]>,
}

fn web_layout(layout: Layout) -> OverlayLayout {
    let relative = |rect: Rect| {
        [
            rect.origin.x - layout.frame.origin.x,
            top(layout.frame) - top(rect),
            rect.size.width,
            rect.size.height,
        ]
    };
    OverlayLayout {
        edge: layout.edge,
        capsule: relative(layout.capsule),
        card: layout.card.map(relative),
    }
}

struct Region(HRGN);

impl Region {
    fn rounded(screen: &Screen, frame: RECT, shape: Rect, radius: f64) -> io::Result<Self> {
        let shape = screen.physical(shape);
        let diameter = (2.0 * radius * screen.scale).round() as i32;
        // Win32 copies the coordinates into a new region owned by the caller.
        let region = unsafe {
            CreateRoundRectRgn(
                shape.left - frame.left,
                shape.top - frame.top,
                shape.right - frame.left,
                shape.bottom - frame.top,
                diameter,
                diameter,
            )
        };
        if region.is_null() {
            return Err(io::Error::last_os_error());
        }
        Ok(Self(region))
    }
}

impl Drop for Region {
    fn drop(&mut self) {
        // SetWindowRgn takes ownership on success. All other regions stay ours.
        unsafe { DeleteObject(self.0) };
    }
}

struct Panel {
    window: WebviewWindow,
    screen: Option<Screen>,
    layout: Option<Layout>,
    hover: Hover,
    card_height: f64,
}

impl Panel {
    fn new(window: WebviewWindow) -> Self {
        Self {
            window,
            screen: None,
            layout: None,
            hover: Hover::default(),
            card_height: 350.0,
        }
    }

    fn hwnd(&self) -> tauri::Result<HWND> {
        Ok(self.window.hwnd()?.0)
    }

    fn place(
        &mut self,
        screen: &Screen,
        edge: Edge,
        ratio: f64,
    ) -> Result<(), Box<dyn std::error::Error>> {
        let height = self.hover.expanded.then_some(self.card_height);
        let layout = Layout::new(screen.bounds(), None, edge, ratio, height);
        if self.screen.as_ref() == Some(screen) && self.layout == Some(layout) {
            return Ok(());
        }
        let frame = screen.physical(layout.frame);
        let hwnd = self.hwnd()?;
        // Position first so WebView2 uses the target monitor's DPI before we size the client area.
        self.window
            .set_position(tauri::PhysicalPosition::new(frame.left, frame.top))?;
        let capsule = Region::rounded(screen, frame, layout.capsule, CAPSULE_RADIUS)?;
        if let Some(card) = layout.card {
            let card = Region::rounded(screen, frame, card, CARD_RADIUS)?;
            if unsafe { CombineRgn(capsule.0, capsule.0, card.0, RGN_OR) } == 0 {
                return Err(io::Error::last_os_error().into());
            }
        }
        // A window region clips drawing and hit testing to the pill and card. Clicks in
        // the rest of the transparent window go to the desktop or the app underneath.
        unsafe {
            if SetWindowPos(
                hwnd,
                null_mut(),
                frame.left,
                frame.top,
                frame.right - frame.left,
                frame.bottom - frame.top,
                SWP_NOACTIVATE | SWP_NOZORDER,
            ) == 0
                || SetWindowRgn(hwnd, capsule.0, 1) == 0
            {
                return Err(io::Error::last_os_error().into());
            }
        }
        std::mem::forget(capsule);
        self.screen = Some(screen.clone());
        self.layout = Some(layout);
        self.window
            .emit_to(self.window.label(), LAYOUT_EVENT, web_layout(layout))?;
        if !self.window.is_visible()? {
            // Tauri's Windows show() can activate a newly created window.
            unsafe { ShowWindow(hwnd, SW_SHOWNOACTIVATE) };
        }
        Ok(())
    }
}

impl Drop for Panel {
    fn drop(&mut self) {
        if let Err(error) = self.window.destroy() {
            log::warn!("Failed to close Screen Edge window: {error}");
        }
    }
}

fn on_shape(shape: Rect, radius: f64, point: Point) -> bool {
    if !super::geometry::contains(shape, point) {
        return false;
    }
    let radius = radius
        .min(shape.size.width / 2.0)
        .min(shape.size.height / 2.0);
    let anchor = center(shape);
    let dx = ((point.x - anchor.x).abs() - (shape.size.width / 2.0 - radius)).max(0.0);
    let dy = ((point.y - anchor.y).abs() - (shape.size.height / 2.0 - radius)).max(0.0);
    dx.hypot(dy) <= radius
}

struct Drag {
    source: String,
    offset: Point,
    placement: Option<(Edge, f64)>,
}

struct Fleet {
    app: AppHandle,
    path: PathBuf,
    preferences: Preferences,
    screens: Vec<Screen>,
    primary: Option<String>,
    active: Option<String>,
    panels: HashMap<String, Panel>,
    pending: HashSet<String>,
    next_label: u64,
    drag: Option<Drag>,
    left_down: bool,
    timer: usize,
    refresh_at: Instant,
    failed: bool,
}

impl Fleet {
    fn state(&self) -> ScreenEdgeState {
        self.preferences.state(
            self.screens
                .iter()
                .map(|screen| DisplayChoice {
                    id: screen.id.clone(),
                    name: screen
                        .id
                        .trim_start_matches(r"\\.\")
                        .replace("DISPLAY", "Display "),
                })
                .collect(),
            self.failed,
        )
    }

    fn save_preferences(&mut self, next: Preferences) -> Result<(), String> {
        let result = if next == self.preferences {
            Ok(())
        } else {
            save(&self.path, &next)
        };
        self.failed = result.is_err();
        if result.is_ok() {
            self.preferences = next;
        }
        emit_state(&self.app, &self.state());
        result.map_err(|error| error.to_string())
    }

    fn refresh_displays(&mut self) {
        let Ok(monitors) = self.app.available_monitors() else {
            return;
        };
        let screens: Vec<_> = monitors
            .into_iter()
            .filter_map(Screen::from_monitor)
            .collect();
        self.primary = self
            .app
            .primary_monitor()
            .ok()
            .flatten()
            .and_then(|monitor| monitor.name().cloned());
        if self.drag.is_none() {
            self.active = active_display();
        }
        if screens != self.screens {
            self.screens = screens;
            self.drag = None;
            emit_state(&self.app, &self.state());
        }
    }

    fn selected(&self) -> &[Screen] {
        if !self.preferences.enabled {
            return &[];
        }
        let specified = match &self.preferences.display {
            DisplayMode::All => return &self.screens,
            DisplayMode::Display(id) => Some(id),
            DisplayMode::FollowActive => None,
        };
        [specified, self.active.as_ref(), self.primary.as_ref()]
            .into_iter()
            .flatten()
            .find_map(|id| self.screens.iter().find(|screen| &screen.id == id))
            .or_else(|| self.screens.first())
            .map_or(&[], std::slice::from_ref)
    }

    fn reconcile(&mut self) {
        if self.preferences.enabled && self.timer == 0 {
            self.timer = unsafe { SetTimer(null_mut(), 0, POLL_INTERVAL_MS, Some(on_timer)) };
            if self.timer == 0 {
                self.report_failure(io::Error::last_os_error());
            }
        } else if !self.preferences.enabled {
            self.stop_timer();
            self.left_down = false;
        }
        let screens = self.selected().to_vec();
        self.panels
            .retain(|id, _| screens.iter().any(|screen| &screen.id == id));
        for screen in screens {
            if self.panels.contains_key(&screen.id) || !self.pending.insert(screen.id.clone()) {
                continue;
            }
            let app = self.app.clone();
            let label = format!("screen-edge-{}", self.next_label);
            self.next_label += 1;
            // WebView2 window creation from a synchronous IPC or window callback can deadlock.
            std::thread::spawn(move || {
                let result = WebviewWindowBuilder::new(
                    &app,
                    label,
                    WebviewUrl::App("index.html#screen-edge".into()),
                )
                .title("Codex Usage Screen Edge")
                .inner_size(60.0, 60.0)
                .visible(false)
                .focused(false)
                .focusable(false)
                .decorations(false)
                .transparent(true)
                .shadow(false)
                .resizable(false)
                .skip_taskbar(true)
                .always_on_top(true)
                .build()
                .map(Panel::new);
                let _ = app.run_on_main_thread(move || {
                    with_fleet(|fleet| {
                        fleet.pending.remove(&screen.id);
                        if !fleet
                            .selected()
                            .iter()
                            .any(|selected| selected.id == screen.id)
                        {
                            return;
                        }
                        match result {
                            Ok(panel) => {
                                fleet.panels.insert(screen.id, panel);
                                fleet.place_panels();
                            }
                            Err(error) => fleet.report_failure(error),
                        }
                    });
                });
            });
        }
        self.place_panels();
    }

    fn report_failure(&mut self, error: impl std::fmt::Display) {
        log::warn!("Failed to display Screen Edge: {error}");
        if !self.failed {
            self.failed = true;
            emit_state(&self.app, &self.state());
        }
    }

    fn place_panels(&mut self) {
        let edge = self.preferences.edge;
        let (edge, ratio) = self
            .drag
            .as_ref()
            .and_then(|drag| drag.placement)
            .unwrap_or((edge, self.preferences.offsets.ratio(edge)));
        let mut error = None;
        for screen in &self.screens {
            if let Some(panel) = self.panels.get_mut(&screen.id) {
                if let Err(failed) = panel.place(screen, edge, ratio) {
                    error = Some(failed);
                }
            }
        }
        if let Some(error) = error {
            self.report_failure(error);
        }
    }

    fn pointer(&mut self, cursor: POINT, left: bool, pressed: bool, alt: bool, now: Instant) {
        let new_press = left && !self.left_down;
        self.left_down = left;
        if new_press && alt {
            for screen in &self.screens {
                let Some(layout) = self.panels.get(&screen.id).and_then(|panel| panel.layout)
                else {
                    continue;
                };
                let point = screen.point(cursor);
                if on_shape(layout.capsule, CAPSULE_RADIUS, point) {
                    let anchor = center(layout.capsule);
                    self.drag = Some(Drag {
                        source: screen.id.clone(),
                        offset: Point::new(point.x - anchor.x, point.y - anchor.y),
                        placement: None,
                    });
                    for panel in self.panels.values_mut() {
                        panel.hover = Hover::default();
                    }
                    self.place_panels();
                    break;
                }
            }
        }
        if let Some(drag) = &mut self.drag {
            if let Some(screen) = self.screens.iter().find(|screen| screen.id == drag.source) {
                let point = screen.point(cursor);
                let anchor = Point::new(point.x - drag.offset.x, point.y - drag.offset.y);
                let edge = drag
                    .placement
                    .map_or(self.preferences.edge, |(edge, _)| edge);
                let placement = project(screen.bounds(), anchor, edge);
                let layout = self.panels[&screen.id].layout;
                if drag.placement.is_some()
                    || layout.is_some_and(|layout| {
                        let old = center(layout.capsule);
                        (old.x - anchor.x).hypot(old.y - anchor.y) >= 3.0
                    })
                {
                    drag.placement = Some(placement);
                }
            }
            if !left {
                if let Some((edge, ratio)) = self.drag.take().and_then(|drag| drag.placement) {
                    let mut next = self.preferences.clone();
                    next.edge = edge;
                    *next.offsets.at(edge) = ratio;
                    if let Err(error) = self.save_preferences(next) {
                        log::warn!("Failed to save Screen Edge position: {error}");
                    }
                }
            }
            self.place_panels();
            return;
        }
        let mut changed = false;
        for screen in &self.screens {
            let Some(panel) = self.panels.get_mut(&screen.id) else {
                continue;
            };
            let Some(layout) = panel.layout else { continue };
            let point = screen.point(cursor);
            let inside = super::geometry::contains(screen.bounds(), point);
            let nearby = inside && layout.near_capsule(point);
            let on_capsule = on_shape(layout.capsule, CAPSULE_RADIUS, point);
            let on_card = layout
                .card
                .is_some_and(|card| on_shape(card, CARD_RADIUS, point));
            let expanded = panel.hover.expanded;
            panel
                .hover
                .update(now, on_capsule, nearby, nearby || on_card, pressed);
            changed |= expanded != panel.hover.expanded;
        }
        if changed {
            self.place_panels();
        }
    }

    fn stop_timer(&mut self) {
        if self.timer != 0 {
            // The main thread owns the timer.
            unsafe { KillTimer(null_mut(), self.timer) };
            self.timer = 0;
        }
    }

    fn poll(&mut self) {
        let now = Instant::now();
        if now >= self.refresh_at {
            self.refresh_at = now + DISPLAY_REFRESH;
            let previous = self.selected().to_vec();
            self.refresh_displays();
            if self.selected() != previous {
                self.reconcile();
            }
        }
        let mut cursor = POINT::default();
        // These Win32 calls sample the interactive desktop without changing focus.
        if !self.panels.is_empty() && unsafe { GetCursorPos(&mut cursor) } != 0 {
            let down = |key: u16| unsafe { GetAsyncKeyState(i32::from(key)) < 0 };
            let left = down(VK_LBUTTON);
            self.pointer(
                cursor,
                left,
                left || down(VK_RBUTTON) || down(VK_MBUTTON),
                down(VK_MENU),
                now,
            );
        }
    }
}

impl Drop for Fleet {
    fn drop(&mut self) {
        self.stop_timer();
    }
}

unsafe extern "system" fn on_timer(_: HWND, _: u32, timer: usize, _: u32) {
    with_fleet(|fleet| {
        if fleet.timer == timer {
            fleet.poll();
        }
    });
}

fn with_fleet<T>(work: impl FnOnce(&mut Fleet) -> T) -> Option<T> {
    FLEET.with(|fleet| fleet.try_borrow_mut().ok()?.as_mut().map(work))
}

pub(crate) fn setup(app: AppHandle, app_data: &Path) {
    let path = app_data.join("screen-edge.json");
    let mut fleet = Fleet {
        app,
        preferences: load(&path),
        path,
        screens: Vec::new(),
        primary: None,
        active: None,
        panels: HashMap::new(),
        pending: HashSet::new(),
        next_label: 0,
        drag: None,
        left_down: false,
        timer: 0,
        refresh_at: Instant::now() + DISPLAY_REFRESH,
        failed: false,
    };
    fleet.refresh_displays();
    fleet.reconcile();
    FLEET.with(|slot| *slot.borrow_mut() = Some(fleet));
}

pub(crate) fn stop() {
    FLEET.with(|slot| {
        slot.borrow_mut().take();
    });
}

#[tauri::command]
pub(crate) fn get_screen_edge_state() -> Result<ScreenEdgeState, String> {
    with_fleet(|fleet| fleet.state()).ok_or_else(|| "Screen Edge is unavailable".into())
}

#[tauri::command]
pub(crate) fn set_screen_edge_settings(change: SettingsChange) -> Result<ScreenEdgeState, String> {
    with_fleet(|fleet| {
        fleet.save_preferences(fleet.preferences.apply(change))?;
        fleet.drag = None;
        fleet.refresh_displays();
        fleet.reconcile();
        Ok(fleet.state())
    })
    .ok_or_else(|| "Screen Edge is unavailable".to_string())?
}

#[tauri::command]
pub(crate) fn get_screen_edge_overlay(window: WebviewWindow) -> Option<OverlayLayout> {
    with_fleet(|fleet| {
        let panel = fleet
            .panels
            .values()
            .find(|panel| panel.window.label() == window.label())?;
        panel.layout.map(web_layout)
    })
    .flatten()
}

#[tauri::command]
pub(crate) fn set_screen_edge_card_height(window: WebviewWindow, height: f64) {
    with_fleet(|fleet| {
        if let Some(panel) = fleet
            .panels
            .values_mut()
            .find(|panel| panel.window.label() == window.label())
        {
            let height = height.ceil().clamp(1.0, 2_000.0);
            if panel.card_height != height {
                panel.card_height = height;
                fleet.place_panels();
            }
        }
    });
}

#[cfg(feature = "e2e")]
#[path = "windows_test.rs"]
mod tests;

#[cfg(feature = "e2e")]
pub(crate) use tests::*;
