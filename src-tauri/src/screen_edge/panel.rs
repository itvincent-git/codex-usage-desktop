use std::cell::RefCell;

use objc2::{define_class, msg_send, rc::Retained, DefinedClass, MainThreadMarker, MainThreadOnly};
use objc2_app_kit::{
    NSBackingStoreType, NSBezierPath, NSColor, NSEvent, NSFont, NSLineBreakMode, NSPanel,
    NSStatusWindowLevel, NSTextAlignment, NSTextField, NSView, NSWindowCollectionBehavior,
    NSWindowStyleMask,
};
use objc2_foundation::{NSPoint, NSRect, NSString};

use super::geometry::{center, inset, rect, right, top, Layout, CAPSULE_RADIUS, CARD_RADIUS};
use super::ScreenEdgeData;

const CARD_PADDING: f64 = 12.0;
const ROW_HEIGHT: f64 = 53.0;

pub(super) fn card_height(data: &ScreenEdgeData) -> f64 {
    if data.quotas.is_empty() {
        44.0
    } else {
        CARD_PADDING + ROW_HEIGHT * data.quotas.len() as f64
    }
}

define_class!(
    #[unsafe(super(NSPanel))]
    #[thread_kind = MainThreadOnly]
    #[ivars = u32]
    struct EdgePanel;

    impl EdgePanel {
        #[unsafe(method(canBecomeKeyWindow))]
        fn can_become_key(&self) -> bool {
            false
        }

        #[unsafe(method(canBecomeMainWindow))]
        fn can_become_main(&self) -> bool {
            false
        }

        #[unsafe(method(sendEvent:))]
        fn send_event(&self, event: &NSEvent) {
            if super::panel_event(*self.ivars(), event) {
                return;
            }
            // Forward events that were not part of our drag to AppKit.
            unsafe { msg_send![super(self), sendEvent: event] }
        }
    }
);

#[derive(Default)]
struct Drawing {
    capsule: NSRect,
    card: Option<NSRect>,
    progress: Vec<(NSRect, Option<f64>)>,
    labels: Vec<Retained<NSTextField>>,
}

define_class!(
    #[unsafe(super(NSView))]
    #[thread_kind = MainThreadOnly]
    #[ivars = RefCell<Drawing>]
    struct EdgeView;

    impl EdgeView {
        #[unsafe(method(drawRect:))]
        fn draw(&self, _dirty: NSRect) {
            let drawing = self.ivars().borrow();
            let surface = NSColor::windowBackgroundColor().colorWithAlphaComponent(0.94);
            let accent = NSColor::colorWithSRGBRed_green_blue_alpha(0.39, 0.40, 0.95, 1.0);
            surface_shape(drawing.capsule, CAPSULE_RADIUS, &surface);
            let point = center(drawing.capsule);
            let vertical = drawing.capsule.size.height > drawing.capsule.size.width;
            let (width, height) = if vertical { (3.0, 22.0) } else { (22.0, 3.0) };
            fill(
                rect(point.x - width / 2.0, point.y - height / 2.0, width, height),
                1.5,
                &accent,
            );
            if let Some(card) = drawing.card {
                surface_shape(card, CARD_RADIUS, &surface);
            }
            for (track, remaining) in &drawing.progress {
                fill(*track, 2.0, &NSColor::quaternaryLabelColor());
                if let Some(percent) = remaining.filter(|percent| *percent > 0.0) {
                    let mut bar = *track;
                    bar.size.width *= percent / 100.0;
                    fill(bar, 2.0, &accent);
                }
            }
        }
    }
);

fn fill(frame: NSRect, radius: f64, color: &NSColor) {
    color.setFill();
    NSBezierPath::bezierPathWithRoundedRect_xRadius_yRadius(frame, radius, radius).fill();
}

fn surface_shape(frame: NSRect, radius: f64, color: &NSColor) {
    fill(frame, radius, color);
    let border = NSBezierPath::bezierPathWithRoundedRect_xRadius_yRadius(
        inset(frame, 0.5),
        radius - 0.5,
        radius - 0.5,
    );
    NSColor::quaternaryLabelColor().setStroke();
    border.setLineWidth(1.0);
    border.stroke();
}

fn label(
    view: &EdgeView,
    text: &str,
    frame: NSRect,
    font: &NSFont,
    color: &NSColor,
    alignment: NSTextAlignment,
) -> Retained<NSTextField> {
    let field = NSTextField::labelWithString(&NSString::from_str(text), view.mtm());
    field.setFrame(frame);
    field.setFont(Some(font));
    field.setTextColor(Some(color));
    field.setLineBreakMode(NSLineBreakMode::ByTruncatingTail);
    field.setAlignment(alignment);
    view.addSubview(&field);
    field
}

impl EdgeView {
    fn render(&self, layout: Layout, data: &ScreenEdgeData) {
        let local = |mut rect: NSRect| {
            rect.origin.x -= layout.frame.origin.x;
            rect.origin.y -= layout.frame.origin.y;
            rect
        };
        let mut drawing = self.ivars().borrow_mut();
        for label in drawing.labels.drain(..) {
            label.removeFromSuperview();
        }
        drawing.capsule = local(layout.capsule);
        drawing.card = layout.card.map(local);
        drawing.progress.clear();
        if let Some(card) = drawing.card {
            let x = card.origin.x + CARD_PADDING;
            let width = (card.size.width - 2.0 * CARD_PADDING).max(0.0);
            let primary = NSColor::labelColor();
            let secondary = NSColor::secondaryLabelColor();
            let title_font = NSFont::systemFontOfSize_weight(13.0, 0.3);
            let value_font = NSFont::monospacedDigitSystemFontOfSize_weight(13.0, 0.3);
            let reset_font = NSFont::systemFontOfSize(11.0);
            if data.quotas.is_empty() {
                drawing.labels.push(label(
                    self,
                    &data.unavailable,
                    rect(x, center(card).y - 8.0, width, 16.0),
                    &title_font,
                    &secondary,
                    NSTextAlignment::Center,
                ));
            }
            for (index, quota) in data.quotas.iter().enumerate() {
                let y = top(card) - CARD_PADDING - ROW_HEIGHT * index as f64;
                let value_width = 48.0_f64.min(width);
                drawing.labels.push(label(
                    self,
                    &quota.label,
                    rect(x, y - 16.0, width - value_width, 16.0),
                    &title_font,
                    &primary,
                    NSTextAlignment::Left,
                ));
                let remaining = quota
                    .remaining_percent
                    .map(|percent| percent.clamp(0.0, 100.0));
                let value = remaining
                    .map_or_else(|| "—".into(), |percent| format!("{:.0}%", percent.round()));
                drawing.labels.push(label(
                    self,
                    &value,
                    rect(
                        right(card) - CARD_PADDING - value_width,
                        y - 16.0,
                        value_width,
                        16.0,
                    ),
                    &value_font,
                    &primary,
                    NSTextAlignment::Right,
                ));
                drawing
                    .progress
                    .push((rect(x, y - 25.0, width, 4.0), remaining));
                drawing.labels.push(label(
                    self,
                    &quota.reset_text,
                    rect(x, y - 45.0, width, 15.0),
                    &reset_font,
                    &secondary,
                    NSTextAlignment::Left,
                ));
            }
        }
        drop(drawing);
        self.setNeedsDisplay(true);
    }
}

pub(super) struct Panel {
    native: Retained<EdgePanel>,
    view: Retained<EdgeView>,
    pub(super) layout: Layout,
}

impl Panel {
    pub(super) fn new(
        mtm: MainThreadMarker,
        display: u32,
        layout: Layout,
        data: &ScreenEdgeData,
    ) -> Self {
        // Initialize the nonactivating style at creation so WindowServer never activates the app on click.
        let native: Retained<EdgePanel> = unsafe {
            msg_send![
                super(EdgePanel::alloc(mtm).set_ivars(display)),
                initWithContentRect: layout.frame,
                styleMask: NSWindowStyleMask::Borderless | NSWindowStyleMask::NonactivatingPanel,
                backing: NSBackingStoreType::Buffered,
                defer: false
            ]
        };
        let view: Retained<EdgeView> = unsafe {
            msg_send![
                super(EdgeView::alloc(mtm).set_ivars(RefCell::default())),
                initWithFrame: NSRect::new(NSPoint::ZERO, layout.frame.size)
            ]
        };
        native.setBackgroundColor(Some(&NSColor::clearColor()));
        native.setOpaque(false);
        native.setHasShadow(false);
        native.setHidesOnDeactivate(false);
        native.setAcceptsMouseMovedEvents(true);
        native.setExcludedFromWindowsMenu(true);
        native.setBecomesKeyOnlyIfNeeded(true);
        native.setMovable(false);
        native.setLevel(NSStatusWindowLevel);
        native.setCollectionBehavior(
            NSWindowCollectionBehavior::CanJoinAllSpaces
                | NSWindowCollectionBehavior::Stationary
                | NSWindowCollectionBehavior::FullScreenAuxiliary,
        );
        // Rust owns the panel through a retained reference until it calls close.
        unsafe { native.setReleasedWhenClosed(false) };
        native.setIgnoresMouseEvents(true);
        native.setContentView(Some(&view));
        view.render(layout, data);
        native.orderFrontRegardless();
        Self {
            native,
            view,
            layout,
        }
    }

    pub(super) fn render(&mut self, layout: Layout, data: &ScreenEdgeData) {
        self.native.setFrame_display(layout.frame, false);
        self.layout = layout;
        self.view.render(layout, data);
    }

    pub(super) fn update_mouse(&self, point: NSPoint, dragging: bool) {
        let ignore = !dragging && !self.layout.catches_click(point);
        if self.native.ignoresMouseEvents() != ignore {
            self.native.setIgnoresMouseEvents(ignore);
        }
    }

    #[cfg(feature = "e2e")]
    pub(super) fn inspection(&self) -> serde_json::Value {
        let frame = self.native.frame();
        let drawing = self.view.ivars().borrow();
        serde_json::json!({
            "frame": super::rect_values(frame),
            "capsule": super::rect_values(self.layout.capsule),
            "card": self.layout.card.map(super::rect_values),
            "visible": self.native.isVisible(),
            "onActiveSpace": self.native.isOnActiveSpace(),
            "canBecomeKey": self.native.canBecomeKeyWindow(),
            "key": self.native.isKeyWindow(),
            "opaque": self.native.isOpaque(),
            "ignoresMouse": self.native.ignoresMouseEvents(),
            "labels": drawing.labels.iter().map(|label| label.stringValue().to_string()).collect::<Vec<_>>(),
        })
    }
}

impl Drop for Panel {
    fn drop(&mut self) {
        self.native.orderOut(None);
        self.native.close();
    }
}
