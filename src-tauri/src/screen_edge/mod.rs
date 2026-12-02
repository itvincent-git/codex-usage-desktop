mod geometry;
mod panel;

use std::{
    cell::RefCell,
    collections::HashMap,
    fs,
    path::{Path, PathBuf},
    ptr::NonNull,
    time::{Duration, Instant},
};

use block2::RcBlock;
use objc2::{rc::Retained, runtime::AnyObject, sel, MainThreadMarker};
use objc2_app_kit::{
    NSApplicationDidChangeScreenParametersNotification, NSEvent, NSEventMask, NSEventModifierFlags,
    NSEventType, NSScreen,
};
use objc2_core_foundation::{CFRetained, CFUUID};
use objc2_foundation::{
    NSNotification, NSNotificationCenter, NSNumber, NSObjectProtocol, NSPoint, NSRect, NSRunLoop,
    NSRunLoopCommonModes, NSString, NSTimer,
};
use serde::{Deserialize, Serialize};
use tauri::{AppHandle, Emitter};

use geometry::{center, contains, project, rect, top, Edge, Layout};
use panel::{Panel, PopoverData};

const OPEN_DELAY: Duration = Duration::from_millis(300);
const CLOSE_DELAY: Duration = Duration::from_millis(450);
const ANIMATION_FRAME: Duration = Duration::from_nanos(1_000_000_000 / 60);
const STATE_EVENT: &str = "screen-edge-state-changed";

thread_local! {
    static FLEET: RefCell<Option<Fleet>> = const { RefCell::new(None) };
}

#[derive(Clone, Debug, Default, Deserialize, PartialEq, Serialize)]
#[serde(tag = "mode", content = "id", rename_all = "camelCase")]
enum DisplayMode {
    #[default]
    FollowActive,
    Display(String),
    All,
}

#[derive(Clone, Debug, Default, Deserialize, PartialEq, Serialize)]
#[serde(default, rename_all = "camelCase")]
struct Preferences {
    enabled: bool,
    intro_dismissed: bool,
    edge: Edge,
    display: DisplayMode,
    offsets: Offsets,
}

#[derive(Clone, Debug, Deserialize, PartialEq, Serialize)]
#[serde(default)]
struct Offsets {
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
    fn at(&mut self, edge: Edge) -> &mut f64 {
        match edge {
            Edge::Left => &mut self.left,
            Edge::Right => &mut self.right,
            Edge::Top => &mut self.top,
            Edge::Bottom => &mut self.bottom,
        }
    }

    fn ratio(&self, edge: Edge) -> f64 {
        match edge {
            Edge::Left => self.left,
            Edge::Right => self.right,
            Edge::Top => self.top,
            Edge::Bottom => self.bottom,
        }
        .clamp(0.0, 1.0)
    }
}

fn load(path: &Path) -> Preferences {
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

fn save(path: &Path, preferences: &Preferences) -> std::io::Result<()> {
    let temporary = path.with_extension(format!("{}.tmp", uuid::Uuid::new_v4()));
    let bytes = serde_json::to_vec(preferences)?;
    let result = fs::write(&temporary, bytes).and_then(|()| fs::rename(&temporary, path));
    if result.is_err() {
        let _ = fs::remove_file(temporary);
    }
    result
}

#[derive(Clone, Debug, PartialEq)]
struct Screen {
    number: u32,
    id: String,
    name: String,
    frame: NSRect,
    cutout: Option<NSRect>,
}

#[link(name = "CoreGraphics", kind = "framework")]
extern "C" {
    fn CGDisplayCreateUUIDFromDisplayID(display: u32) -> Option<NonNull<CFUUID>>;
}

fn display_number(screen: &NSScreen) -> Option<u32> {
    screen
        .deviceDescription()
        .objectForKey(&NSString::from_str("NSScreenNumber"))?
        .downcast::<NSNumber>()
        .ok()
        .map(|number| number.unsignedIntValue())
}

fn display_uuid(number: u32) -> Option<String> {
    // Core Graphics returns an owned UUID, which Core Foundation releases through CFRetained.
    let uuid = unsafe { CFRetained::from_raw(CGDisplayCreateUUIDFromDisplayID(number)?) };
    CFUUID::new_string(None, Some(&uuid)).map(|string| string.to_string())
}

fn screen_list(mtm: MainThreadMarker) -> Vec<Screen> {
    NSScreen::screens(mtm)
        .iter()
        .filter_map(|screen| {
            let number = display_number(&screen)?;
            let frame = screen.frame();
            let cutout = if screen.respondsToSelector(sel!(auxiliaryTopLeftArea)) {
                let left = screen.auxiliaryTopLeftArea();
                let right_area = screen.auxiliaryTopRightArea();
                let depth = left
                    .size
                    .height
                    .max(right_area.size.height)
                    .max(screen.safeAreaInsets().top);
                let width = frame.size.width - left.size.width - right_area.size.width;
                (depth > 0.0 && width > 0.0 && left.size.width > 0.0 && right_area.size.width > 0.0)
                    .then(|| {
                        rect(
                            frame.origin.x + left.size.width,
                            top(frame) - depth,
                            width,
                            depth,
                        )
                    })
            } else {
                None
            };
            Some(Screen {
                number,
                id: display_uuid(number).unwrap_or_else(|| format!("display-{number}")),
                name: if screen.respondsToSelector(sel!(localizedName)) {
                    screen.localizedName().to_string()
                } else {
                    format!("Display {number}")
                },
                frame,
                cutout,
            })
        })
        .collect()
}

fn selected_screens<'a>(
    screens: &'a [Screen],
    mode: &DisplayMode,
    active: Option<u32>,
) -> &'a [Screen] {
    let selected = match mode {
        DisplayMode::All => return screens,
        DisplayMode::Display(id) => screens.iter().find(|screen| &screen.id == id),
        DisplayMode::FollowActive => None,
    };
    selected
        .or_else(|| screens.iter().find(|screen| Some(screen.number) == active))
        .or_else(|| screens.first())
        .map_or(&[], std::slice::from_ref)
}

#[derive(Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub(crate) struct ScreenEdgeState {
    settings: Preferences,
    displays: Vec<DisplayChoice>,
    failed: bool,
    show_intro: bool,
}

#[derive(Clone, Serialize)]
struct DisplayChoice {
    id: String,
    name: String,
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
struct Hover {
    expanded: bool,
    deadline: Option<Instant>,
    blocked: bool,
}

impl Hover {
    fn update(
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

struct Overlay {
    panel: Panel,
    hover: Hover,
}

struct Drag {
    source: u32,
    start: NSPoint,
    grab_offset: NSPoint,
    placement: Option<(Edge, f64)>,
}

struct Fleet {
    app: AppHandle,
    path: PathBuf,
    preferences: Preferences,
    data: PopoverData,
    screens: Vec<Screen>,
    active: Option<u32>,
    overlays: HashMap<u32, Overlay>,
    drag: Option<Drag>,
    monitors: Vec<Retained<AnyObject>>,
    observer: Option<Retained<AnyObject>>,
    poll: Option<Retained<NSTimer>>,
    wake: Option<(Instant, Retained<NSTimer>)>,
    animation: Option<Retained<NSTimer>>,
    failed: bool,
    #[cfg(feature = "e2e")]
    test_pointer: Option<NSPoint>,
}

impl Fleet {
    fn state(&self) -> ScreenEdgeState {
        ScreenEdgeState {
            settings: self.preferences.clone(),
            displays: self
                .screens
                .iter()
                .map(|screen| DisplayChoice {
                    id: screen.id.clone(),
                    name: screen.name.clone(),
                })
                .collect(),
            failed: self.failed,
            show_intro: !self.preferences.enabled && !self.preferences.intro_dismissed,
        }
    }

    fn emit_state(&self) {
        let state = self.state();
        for target in ["main", "tray"] {
            if let Err(error) = self.app.emit_to(target, STATE_EVENT, &state) {
                log::warn!("Failed to notify Screen Edge settings: {error}");
            }
        }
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
        self.emit_state();
        result.map_err(|error| {
            log::warn!("Failed to save Screen Edge preferences: {error}");
            error.to_string()
        })
    }

    fn refresh_screens(&mut self, mtm: MainThreadMarker) {
        let next = screen_list(mtm);
        if self.screens != next {
            self.screens = next;
            self.drag = None;
            self.emit_state();
        }
        self.refresh_active(mtm);
        self.reconcile(mtm);
    }

    fn refresh_active(&mut self, mtm: MainThreadMarker) {
        let follows_active = match &self.preferences.display {
            DisplayMode::FollowActive => true,
            DisplayMode::Display(id) => !self.screens.iter().any(|screen| &screen.id == id),
            DisplayMode::All => false,
        };
        if self.drag.is_none() && follows_active {
            self.active = NSScreen::mainScreen(mtm)
                .as_deref()
                .and_then(display_number);
        }
    }

    fn reconcile(&mut self, mtm: MainThreadMarker) {
        if !self.preferences.enabled {
            self.stop_pointer_tracking();
            self.overlays.clear();
            self.drag = None;
            return;
        }
        self.start_pointer_tracking();
        let selected = selected_screens(&self.screens, &self.preferences.display, self.active);
        self.overlays
            .retain(|number, _| selected.iter().any(|screen| screen.number == *number));
        let (edge, ratio) = self.placement();
        for screen in selected {
            let overlay = self.overlays.entry(screen.number).or_insert_with(|| {
                let layout = Layout::new(screen.frame, screen.cutout, edge, ratio, None);
                Overlay {
                    panel: Panel::new(mtm, self.app.clone(), screen.number, layout),
                    hover: Hover::default(),
                }
            });
            let height = overlay
                .hover
                .expanded
                .then(|| panel::card_height(&self.data));
            let layout = Layout::new(screen.frame, screen.cutout, edge, ratio, height);
            if overlay.panel.layout != layout {
                overlay.panel.render(layout, &self.data);
            }
        }
    }

    fn placement(&self) -> (Edge, f64) {
        let edge = self.preferences.edge;
        self.drag
            .as_ref()
            .and_then(|drag| drag.placement)
            .unwrap_or((edge, self.preferences.offsets.ratio(edge)))
    }

    fn set_data(&mut self, data: PopoverData) {
        if data == self.data {
            return;
        }
        self.data = data;
        let (edge, ratio) = self.placement();
        for screen in &self.screens {
            if let Some(overlay) = self
                .overlays
                .get_mut(&screen.number)
                .filter(|overlay| overlay.hover.expanded)
            {
                let layout = Layout::new(
                    screen.frame,
                    screen.cutout,
                    edge,
                    ratio,
                    Some(panel::card_height(&self.data)),
                );
                overlay.panel.render_data(layout, &self.data);
            }
        }
    }

    fn pointer(&mut self, point: NSPoint, pressed: bool, now: Instant) {
        let (edge, ratio) = self.placement();
        let mut next_wake = None;
        for screen in &self.screens {
            let Some(overlay) = self.overlays.get_mut(&screen.number) else {
                continue;
            };
            overlay.panel.advance(now);
            let dragging = self
                .drag
                .as_ref()
                .is_some_and(|drag| drag.source == screen.number);
            if self.drag.is_none() {
                let layout = overlay.panel.layout;
                let inside = contains(screen.frame, point);
                let expanded = overlay.hover.expanded;
                let on_surface = inside && overlay.panel.on_surface(point);
                let nearby = inside && layout.near_capsule(point);
                overlay
                    .hover
                    .update(now, on_surface, nearby, nearby || on_surface, pressed);
                if overlay.hover.expanded != expanded {
                    let height = overlay
                        .hover
                        .expanded
                        .then(|| panel::card_height(&self.data));
                    let layout = Layout::new(screen.frame, screen.cutout, edge, ratio, height);
                    overlay.panel.transition(layout, &self.data, now);
                }
                if let Some(deadline) = overlay.hover.deadline {
                    next_wake =
                        Some(next_wake.map_or(deadline, |wake: Instant| wake.min(deadline)));
                }
            }
            overlay.panel.update_mouse(point, dragging);
        }
        if self.wake.as_ref().map(|(deadline, _)| *deadline) != next_wake {
            if let Some((_, timer)) = self.wake.take() {
                timer.invalidate();
            }
            self.wake = next_wake.map(|deadline| {
                let timer = timer(deadline.saturating_duration_since(now), false, || {
                    sample_pointer(false, false)
                });
                (deadline, timer)
            });
        }
        if self
            .overlays
            .values()
            .any(|overlay| overlay.panel.is_animating())
        {
            self.animation.get_or_insert_with(|| {
                timer(ANIMATION_FRAME, true, || sample_pointer(false, false))
            });
        } else if let Some(timer) = self.animation.take() {
            timer.invalidate();
        }
    }

    fn current_pointer(&mut self, pressed: bool) {
        #[cfg(feature = "e2e")]
        if let Some(point) = self.test_pointer {
            self.pointer(point, pressed, Instant::now());
            return;
        }
        self.pointer(
            NSEvent::mouseLocation(),
            pressed || NSEvent::pressedMouseButtons() != 0,
            Instant::now(),
        );
    }

    fn start_pointer_tracking(&mut self) {
        if self.poll.is_some() {
            return;
        }
        let movement = NSEventMask::MouseMoved
            | NSEventMask::LeftMouseDragged
            | NSEventMask::RightMouseDragged
            | NSEventMask::OtherMouseDragged;
        let press =
            NSEventMask::LeftMouseDown | NSEventMask::RightMouseDown | NSEventMask::OtherMouseDown;
        let local = RcBlock::new(move |event: NonNull<NSEvent>| {
            // AppKit guarantees the event remains live until this callback returns.
            let kind = unsafe { event.as_ref() }.r#type();
            sample_pointer(false, is_mouse_down(kind));
            event.as_ptr()
        });
        let global = RcBlock::new(move |event: NonNull<NSEvent>| {
            // AppKit guarantees the event remains live until this callback returns.
            let kind = unsafe { event.as_ref() }.r#type();
            sample_pointer(false, is_mouse_down(kind));
        });
        // The local monitor returns the original event so AppKit can still dispatch it.
        self.monitors.extend(unsafe {
            NSEvent::addLocalMonitorForEventsMatchingMask_handler(movement | press, &local)
        });
        self.monitors
            .extend(NSEvent::addGlobalMonitorForEventsMatchingMask_handler(
                movement | press,
                &global,
            ));
        self.poll = Some(timer(OPEN_DELAY, true, || sample_pointer(true, false)));
    }

    fn stop_pointer_tracking(&mut self) {
        for observer in self.monitors.drain(..) {
            // AppKit created these tokens when the corresponding monitors were registered.
            unsafe { NSEvent::removeMonitor(&observer) };
        }
        if let Some((_, timer)) = self.wake.take() {
            timer.invalidate();
        }
        if let Some(timer) = self.poll.take() {
            timer.invalidate();
        }
        if let Some(timer) = self.animation.take() {
            timer.invalidate();
        }
    }

    fn begin_drag(&mut self, mtm: MainThreadMarker, source: u32, point: NSPoint) -> bool {
        let Some(overlay) = self.overlays.get(&source) else {
            return false;
        };
        if !overlay.panel.on_capsule(point) {
            return false;
        }
        let anchor = center(overlay.panel.layout.capsule);
        self.drag = Some(Drag {
            source,
            start: point,
            grab_offset: NSPoint::new(point.x - anchor.x, point.y - anchor.y),
            placement: None,
        });
        for overlay in self.overlays.values_mut() {
            overlay.hover = Hover::default();
        }
        self.reconcile(mtm);
        self.pointer(point, true, Instant::now());
        true
    }

    fn move_drag(&mut self, mtm: MainThreadMarker, point: NSPoint) {
        let Some(drag) = &mut self.drag else { return };
        if drag.placement.is_none() && (point.x - drag.start.x).hypot(point.y - drag.start.y) < 3.0
        {
            return;
        }
        if let Some(screen) = self
            .screens
            .iter()
            .find(|screen| screen.number == drag.source)
        {
            let edge = drag
                .placement
                .map_or(self.preferences.edge, |(edge, _)| edge);
            let anchor = NSPoint::new(point.x - drag.grab_offset.x, point.y - drag.grab_offset.y);
            drag.placement = Some(project(screen.frame, anchor, edge));
            self.reconcile(mtm);
            self.pointer(point, true, Instant::now());
        }
    }

    fn finish_drag(&mut self, mtm: MainThreadMarker, point: NSPoint) {
        self.move_drag(mtm, point);
        if let Some((edge, ratio)) = self.drag.take().and_then(|drag| drag.placement) {
            let mut next = self.preferences.clone();
            next.edge = edge;
            *next.offsets.at(edge) = ratio;
            let _ = self.save_preferences(next);
        }
        self.refresh_active(mtm);
        self.reconcile(mtm);
        self.pointer(point, false, Instant::now());
    }
}

impl Drop for Fleet {
    fn drop(&mut self) {
        self.stop_pointer_tracking();
        if let Some(observer) = self.observer.take() {
            // This token belongs to the default notification center.
            unsafe { NSNotificationCenter::defaultCenter().removeObserver(&observer) };
        }
    }
}

fn timer(
    delay: Duration,
    repeats: bool,
    handler: impl Fn() + Send + Sync + 'static,
) -> Retained<NSTimer> {
    let block = RcBlock::new(move |_| handler());
    // The callback captures only a sendable handler. The timer runs on the main run loop.
    unsafe {
        let timer =
            NSTimer::timerWithTimeInterval_repeats_block(delay.as_secs_f64(), repeats, &block);
        NSRunLoop::mainRunLoop().addTimer_forMode(&timer, NSRunLoopCommonModes);
        timer
    }
}

fn with_fleet<T>(work: impl FnOnce(&mut Fleet, MainThreadMarker) -> T) -> Option<T> {
    let mtm = MainThreadMarker::new()?;
    FLEET.with(|fleet| {
        fleet
            .try_borrow_mut()
            .ok()?
            .as_mut()
            .map(|fleet| work(fleet, mtm))
    })
}

fn sample_pointer(poll: bool, pressed: bool) {
    with_fleet(|fleet, mtm| {
        if poll {
            let active = fleet.active;
            fleet.refresh_active(mtm);
            if active != fleet.active {
                fleet.reconcile(mtm);
            }
        }
        fleet.current_pointer(pressed);
    });
}

fn is_mouse_down(kind: NSEventType) -> bool {
    matches!(
        kind,
        NSEventType::LeftMouseDown | NSEventType::RightMouseDown | NSEventType::OtherMouseDown
    )
}

fn panel_event(source: u32, event: &NSEvent) -> bool {
    let kind = event.r#type();
    if !matches!(
        kind,
        NSEventType::LeftMouseDown | NSEventType::LeftMouseDragged | NSEventType::LeftMouseUp
    ) {
        return false;
    }
    with_fleet(|fleet, mtm| {
        let point = NSEvent::mouseLocation();
        if kind == NSEventType::LeftMouseDown {
            return event.modifierFlags().contains(NSEventModifierFlags::Option)
                && fleet.begin_drag(mtm, source, point);
        }
        if !fleet
            .drag
            .as_ref()
            .is_some_and(|drag| drag.source == source)
        {
            return false;
        }
        if kind == NSEventType::LeftMouseUp {
            fleet.finish_drag(mtm, point);
        } else {
            fleet.move_drag(mtm, point);
        }
        true
    })
    .unwrap_or(false)
}

pub(crate) fn setup(app: AppHandle, app_data: &Path) {
    let mtm = MainThreadMarker::new().expect("Tauri setup runs on the AppKit main thread");
    let path = app_data.join("screen-edge.json");
    let changed = RcBlock::new(|_: NonNull<NSNotification>| {
        with_fleet(|fleet, mtm| {
            fleet.refresh_screens(mtm);
            fleet.current_pointer(false);
        });
    });
    // AppKit delivers its screen-configuration notification on the main thread.
    let observer = unsafe {
        NSNotificationCenter::defaultCenter().addObserverForName_object_queue_usingBlock(
            Some(NSApplicationDidChangeScreenParametersNotification),
            None,
            None,
            &changed,
        )
    };
    let mut fleet = Fleet {
        app,
        preferences: load(&path),
        path,
        data: PopoverData::default(),
        screens: screen_list(mtm),
        active: None,
        overlays: HashMap::new(),
        drag: None,
        monitors: Vec::new(),
        observer: Some(observer.into()),
        poll: None,
        wake: None,
        animation: None,
        failed: false,
        #[cfg(feature = "e2e")]
        test_pointer: None,
    };
    fleet.refresh_active(mtm);
    fleet.reconcile(mtm);
    fleet.current_pointer(false);
    FLEET.with(|state| *state.borrow_mut() = Some(fleet));
}

pub(crate) fn stop() {
    FLEET.with(|state| {
        state.borrow_mut().take();
    });
}

pub(crate) fn update(data: &serde_json::Value) {
    let Ok(data) = PopoverData::deserialize(data) else {
        return;
    };
    with_fleet(|fleet, _| {
        fleet.set_data(data);
        if fleet.preferences.enabled {
            fleet.current_pointer(false);
        }
    });
}

fn show_main(app: &AppHandle) {
    with_fleet(|fleet, mtm| {
        for overlay in fleet.overlays.values_mut() {
            overlay.hover = Hover::default();
        }
        fleet.reconcile(mtm);
    });
    if let Err(error) = crate::tray_popover::tray_popover_action(
        app.clone(),
        crate::tray_popover::TrayPopoverAction::ShowMain,
    ) {
        log::warn!("Failed to show main window: {error}");
    }
}

#[tauri::command]
pub(crate) fn get_screen_edge_state() -> Result<ScreenEdgeState, String> {
    with_fleet(|fleet, _| fleet.state()).ok_or_else(|| "Screen Edge is unavailable".into())
}

#[tauri::command]
pub(crate) fn set_screen_edge_settings(change: SettingsChange) -> Result<ScreenEdgeState, String> {
    with_fleet(|fleet, mtm| {
        let mut next = fleet.preferences.clone();
        if let Some(enabled) = change.enabled {
            next.enabled = enabled;
        }
        if let Some(edge) = change.edge {
            next.edge = edge;
        }
        if let Some(display) = change.display {
            next.display = display;
        }
        next.intro_dismissed |= change.dismiss_intro || next.enabled || fleet.preferences.enabled;
        fleet.save_preferences(next)?;
        fleet.drag = None;
        fleet.refresh_active(mtm);
        fleet.reconcile(mtm);
        fleet.current_pointer(false);
        Ok(fleet.state())
    })
    .ok_or_else(|| "Screen Edge is unavailable".to_string())?
}

#[cfg(feature = "e2e")]
fn rect_values(frame: NSRect) -> [f64; 4] {
    [
        frame.origin.x,
        frame.origin.y,
        frame.size.width,
        frame.size.height,
    ]
}

#[cfg(feature = "e2e")]
#[derive(Deserialize)]
#[serde(tag = "type", rename_all = "camelCase")]
pub(crate) enum TestAction {
    Inspect,
    Pointer { x: f64, y: f64 },
    DragStart { display: u32, x: f64, y: f64 },
    DragMove { x: f64, y: f64 },
    DragEnd { x: f64, y: f64 },
    ShowMain { display: u32 },
}

#[cfg(feature = "e2e")]
#[tauri::command]
pub(crate) fn screen_edge_test(action: TestAction) -> Result<serde_json::Value, String> {
    if let TestAction::ShowMain { display } = action {
        let button = with_fleet(|fleet, _| fleet.overlays.get(&display)?.panel.show_main_button())
            .flatten()
            .ok_or("Show Main Window button could not be clicked")?;
        // Dispatch after releasing the fleet borrow because the action collapses the panels.
        unsafe { button.performClick(None) };
    }
    with_fleet(|fleet, mtm| {
        match action {
            TestAction::Inspect | TestAction::ShowMain { .. } => {}
            TestAction::Pointer { x, y } => {
                fleet.test_pointer = Some(NSPoint::new(x, y));
                fleet.current_pointer(false);
            }
            TestAction::DragStart { display, x, y } => {
                if !fleet.begin_drag(mtm, display, NSPoint::new(x, y)) {
                    return Err("Test drag must start on the capsule".into());
                }
            }
            TestAction::DragMove { x, y } => fleet.move_drag(mtm, NSPoint::new(x, y)),
            TestAction::DragEnd { x, y } => fleet.finish_drag(mtm, NSPoint::new(x, y)),
        }
        Ok(serde_json::json!({
            "pid": std::process::id(),
            "state": fleet.state(),
            "overlays": fleet.screens.iter().filter_map(|screen| {
                let overlay = fleet.overlays.get(&screen.number)?;
                Some(serde_json::json!({
                    "display": screen.number,
                    "id": screen.id,
                    "screen": rect_values(screen.frame),
                    "panel": overlay.panel.inspection(),
                }))
            }).collect::<Vec<_>>(),
        }))
    })
    .ok_or_else(|| "Screen Edge is unavailable".to_string())?
}

#[cfg(test)]
mod tests {
    use super::*;

    fn screen(number: u32, id: &str) -> Screen {
        Screen {
            number,
            id: id.into(),
            name: id.into(),
            frame: rect(0.0, 0.0, 1400.0, 900.0),
            cutout: None,
        }
    }

    #[test]
    fn restores_the_preferred_uuid_when_a_display_is_reconnected() {
        let main = screen(1, "main");
        let other = screen(2, "other");
        let screens = [main.clone(), other.clone()];
        let mode = DisplayMode::Display("other".into());
        assert_eq!(selected_screens(&screens, &mode, Some(1)), &[other.clone()]);
        assert_eq!(selected_screens(&screens[..1], &mode, Some(2)), &[main]);
        let reconnected = [screens[0].clone(), screen(3, "other")];
        assert_eq!(
            selected_screens(&reconnected, &mode, Some(1)),
            &reconnected[1..]
        );
        assert_eq!(
            selected_screens(&screens, &DisplayMode::FollowActive, Some(2)),
            &[other]
        );
        assert_eq!(
            selected_screens(&screens, &DisplayMode::All, None),
            &screens
        );
    }

    #[test]
    fn persists_each_edges_position_independently() {
        let dir = std::env::temp_dir().join(format!("codex-screen-edge-{}", uuid::Uuid::new_v4()));
        fs::create_dir(&dir).unwrap();
        let path = dir.join("screen-edge.json");
        assert_eq!(load(&path), Preferences::default());

        let mut preferences = Preferences {
            enabled: true,
            edge: Edge::Top,
            display: DisplayMode::Display("monitor".into()),
            ..Preferences::default()
        };
        *preferences.offsets.at(Edge::Right) = 0.29;
        *preferences.offsets.at(Edge::Top) = 0.71;
        save(&path, &preferences).unwrap();
        let mut next = load(&path);
        assert_eq!(next, preferences);
        next.edge = Edge::Right;
        save(&path, &next).unwrap();
        assert_eq!(load(&path).offsets.ratio(Edge::Right), 0.29);
        assert_eq!(load(&path).offsets.ratio(Edge::Top), 0.71);
        fs::remove_dir_all(dir).unwrap();
    }

    #[test]
    fn hover_dwell_closes_after_leaving_and_cancels_clicks_in_the_band() {
        let time = Instant::now();
        let mut hover = Hover::default();
        hover.update(time, false, true, true, false);
        assert!(!hover.expanded);
        hover.update(time + OPEN_DELAY, false, true, true, true);
        hover.update(time + OPEN_DELAY * 2, false, true, true, false);
        assert!(!hover.expanded);
        hover.update(time + OPEN_DELAY * 3, true, true, true, false);
        assert!(hover.expanded);

        let leave = time + OPEN_DELAY * 4;
        hover.update(leave, false, false, false, false);
        hover.update(leave + CLOSE_DELAY / 2, false, false, true, false);
        assert!(hover.expanded);
        hover.update(leave + CLOSE_DELAY, false, false, false, false);
        hover.update(leave + CLOSE_DELAY * 2, false, false, false, false);
        assert!(!hover.expanded);
    }
}
